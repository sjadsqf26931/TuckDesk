//! Unified, extensible image decoding & transcoding pipeline for TuckDesk.
//!
//! Converts any supported web/desktop image format into a validated RGBA buffer
//! (which `web_fetch::decode_and_store_image_with_thumb` then encodes into fast PNG
//! + optional thumbnail in `BlobStore`).
//!
//! Registered decoder tiers (tried in priority order):
//! 1. `SvgDecoder`       — vector SVG/XML rasterized safely via `resvg` + system fonts.
//! 2. `RustImageDecoder` — pure-Rust `image` crate (PNG, JPEG, WebP, GIF, BMP, ICO, TIFF, TGA, QOI, PNM).
//! 3. `WicNativeDecoder` — Windows Imaging Component (AVIF, HEIC/HEIF, JXR, RAW, OS-installed codecs).

use std::io::Cursor;

use image::{ImageFormat, ImageReader, RgbaImage};

pub const MAX_IMAGE_DIMENSION: u32 = 16_384;
pub const MAX_IMAGE_PIXELS: u64 = 64_000_000;

#[derive(Debug, Clone)]
pub struct DecodedImage {
    pub rgba: RgbaImage,
    pub mime_type: String,
    pub decoder_name: &'static str,
}

/// Pluggable decoder interface: add new formats by implementing this trait and
/// appending an instance to `BUILTIN_DECODERS`.
pub trait ImageDecoder: Send + Sync {
    fn name(&self) -> &'static str;
    fn can_decode(&self, bytes: &[u8]) -> bool;
    fn decode_rgba(&self, bytes: &[u8]) -> Result<DecodedImage, String>;
}

pub fn validate_dimensions(width: u32, height: u32) -> Result<(), String> {
    if width == 0
        || height == 0
        || width > MAX_IMAGE_DIMENSION
        || height > MAX_IMAGE_DIMENSION
        || (width as u64).saturating_mul(height as u64) > MAX_IMAGE_PIXELS
    {
        return Err(format!("图片尺寸超出安全限制 ({width}x{height})"));
    }
    Ok(())
}

pub fn looks_like_svg(bytes: &[u8]) -> bool {
    let prefix_len = bytes.len().min(1024);
    let head = String::from_utf8_lossy(&bytes[..prefix_len]);
    let trimmed = head.trim_start_matches('\u{feff}').trim_start();
    let lower = trimmed.to_ascii_lowercase();
    lower.starts_with("<svg")
        || (lower.starts_with("<?xml") && lower.contains("<svg"))
        || (lower.starts_with("<!--") && lower.contains("<svg"))
        || (lower.starts_with("<!doctype svg") && lower.contains("<svg"))
}

/// Sniff MIME type from magic bytes (including ISO BMFF containers like AVIF / HEIC).
pub fn sniff_mime_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" {
        let brand = &bytes[8..12];
        if brand == b"avif" || brand == b"avis" {
            return Some("image/avif");
        }
        if brand == b"heic"
            || brand == b"heix"
            || brand == b"hevc"
            || brand == b"hevx"
            || brand == b"mif1"
            || brand == b"msf1"
        {
            return Some("image/heic");
        }
        // Scan compatible brands inside the ftyp box (up to first 64 bytes)
        let box_end = bytes.len().min(64);
        let mut pos = 16;
        while pos + 4 <= box_end {
            let b = &bytes[pos..pos + 4];
            if b == b"avif" || b == b"avis" {
                return Some("image/avif");
            }
            if b == b"heic" || b == b"heix" || b == b"hevc" {
                return Some("image/heic");
            }
            pos += 4;
        }
    }
    if bytes.len() >= 8 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" {
        return Some("image/png");
    }
    if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        return Some("image/jpeg");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.len() >= 6 && (&bytes[0..6] == b"GIF87a" || &bytes[0..6] == b"GIF89a") {
        return Some("image/gif");
    }
    if bytes.len() >= 2 && &bytes[0..2] == b"BM" {
        return Some("image/bmp");
    }
    if bytes.len() >= 4 && &bytes[0..4] == b"\x00\x00\x01\x00" {
        return Some("image/x-icon");
    }
    if bytes.len() >= 4
        && (&bytes[0..4] == b"II*\x00" || &bytes[0..4] == b"MM\x00*")
    {
        return Some("image/tiff");
    }
    if bytes.len() >= 4 && &bytes[0..4] == b"qoif" {
        return Some("image/qoi");
    }
    if (bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0x0A)
        || (bytes.len() >= 12 && &bytes[0..12] == b"\x00\x00\x00\x0CJXL \r\n\x87\n")
    {
        return Some("image/jxl");
    }
    if looks_like_svg(bytes) {
        return Some("image/svg+xml");
    }
    None
}

/// Detect animated image containers (GIF / animated WebP) that should be stored verbatim
/// in `BlobStore` so WebView2 renders them with full animation in both drawer and desktop stickers.
pub fn detect_animated_passthrough(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    // GIF87a / GIF89a: preserve native .gif
    if bytes.len() >= 6 && (&bytes[0..6] == b"GIF87a" || &bytes[0..6] == b"GIF89a") {
        return Some(("gif", "image/gif"));
    }

    // Animated WebP: RIFF....WEBP with VP8X animation flag (bit 1 = 0x02) or ANIM chunk
    if bytes.len() >= 30 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        if &bytes[12..16] == b"VP8X" && (bytes[20] & 0x02) != 0 {
            return Some(("webp", "image/webp"));
        }
        // Scan first few RIFF chunks for ANIM
        let mut pos = 12usize;
        let limit = bytes.len().min(4096);
        while pos + 8 <= limit {
            let chunk_id = &bytes[pos..pos + 4];
            if chunk_id == b"ANIM" {
                return Some(("webp", "image/webp"));
            }
            let chunk_len = u32::from_le_bytes([
                bytes[pos + 4],
                bytes[pos + 5],
                bytes[pos + 6],
                bytes[pos + 7],
            ]) as usize;
            let padded = chunk_len + (chunk_len & 1);
            pos = match pos.checked_add(8).and_then(|p| p.checked_add(padded)) {
                Some(next) if next > pos => next,
                _ => break,
            };
        }
    }

    None
}

fn format_to_mime(fmt: ImageFormat) -> &'static str {
    match fmt {
        ImageFormat::Png => "image/png",
        ImageFormat::Jpeg => "image/jpeg",
        ImageFormat::WebP => "image/webp",
        ImageFormat::Gif => "image/gif",
        ImageFormat::Bmp => "image/bmp",
        ImageFormat::Ico => "image/x-icon",
        ImageFormat::Tiff => "image/tiff",
        ImageFormat::Tga => "image/x-tga",
        ImageFormat::Qoi => "image/qoi",
        ImageFormat::Pnm => "image/x-portable-anymap",
        _ => "image/png",
    }
}

// ---------------------------------------------------------------------------
// Tier 1: SVG Vector Decoder (resvg)
// ---------------------------------------------------------------------------
struct SvgDecoder;

impl ImageDecoder for SvgDecoder {
    fn name(&self) -> &'static str {
        "svg-resvg"
    }

    fn can_decode(&self, bytes: &[u8]) -> bool {
        looks_like_svg(bytes)
    }

    fn decode_rgba(&self, bytes: &[u8]) -> Result<DecodedImage, String> {
        let mut opt = resvg::usvg::Options::default();
        opt.fontdb_mut().load_system_fonts();

        let tree = resvg::usvg::Tree::from_data(bytes, &opt)
            .map_err(|e| format!("SVG 解析失败: {e}"))?;
        let size = tree.size();
        let orig_w = size.width().max(1.0);
        let orig_h = size.height().max(1.0);

        let target_scale = if orig_w.max(orig_h) < 400.0 {
            2.0_f32
        } else {
            (1600.0_f32 / orig_w.max(orig_h)).min(1.0)
        };
        let out_w = ((orig_w * target_scale).round() as u32).clamp(1, 1600);
        let out_h = ((orig_h * target_scale).round() as u32).clamp(1, 1600);

        let mut pixmap = resvg::tiny_skia::Pixmap::new(out_w, out_h)
            .ok_or_else(|| "创建 SVG 渲染画布失败".to_string())?;
        let sx = out_w as f32 / orig_w;
        let sy = out_h as f32 / orig_h;
        let transform = resvg::tiny_skia::Transform::from_scale(sx, sy);
        resvg::render(&tree, transform, &mut pixmap.as_mut());

        // tiny-skia uses premultiplied RGBA; un-premultiply cleanly for PNG storage
        let mut rgba_raw = pixmap.take();
        for px in rgba_raw.chunks_exact_mut(4) {
            let a = px[3];
            if a > 0 && a < 255 {
                let af = a as f32 / 255.0;
                px[0] = ((px[0] as f32 / af).min(255.0)) as u8;
                px[1] = ((px[1] as f32 / af).min(255.0)) as u8;
                px[2] = ((px[2] as f32 / af).min(255.0)) as u8;
            }
        }

        let rgba = RgbaImage::from_raw(out_w, out_h, rgba_raw)
            .ok_or_else(|| "SVG 像素转换失败".to_string())?;
        Ok(DecodedImage {
            rgba,
            mime_type: "image/svg+xml".to_string(),
            decoder_name: self.name(),
        })
    }
}

// ---------------------------------------------------------------------------
// Tier 2: Pure-Rust Raster Decoder (`image` crate)
// ---------------------------------------------------------------------------
struct RustImageDecoder;

impl ImageDecoder for RustImageDecoder {
    fn name(&self) -> &'static str {
        "rust-image"
    }

    fn can_decode(&self, bytes: &[u8]) -> bool {
        ImageReader::new(Cursor::new(bytes))
            .with_guessed_format()
            .ok()
            .and_then(|r| r.format())
            .is_some()
    }

    fn decode_rgba(&self, bytes: &[u8]) -> Result<DecodedImage, String> {
        let reader = ImageReader::new(Cursor::new(bytes))
            .with_guessed_format()
            .map_err(|e| format!("无法识别图片格式: {e}"))?;
        let detected_fmt = reader
            .format()
            .ok_or_else(|| "无法识别图片格式".to_string())?;
        let mime = format_to_mime(detected_fmt).to_string();

        let (dim_w, dim_h) = reader
            .into_dimensions()
            .map_err(|e| format!("无法读取图片尺寸: {e}"))?;
        validate_dimensions(dim_w, dim_h)?;

        let img = image::load_from_memory_with_format(bytes, detected_fmt)
            .map_err(|e| format!("图片解码失败: {e}"))?;
        Ok(DecodedImage {
            rgba: img.to_rgba8(),
            mime_type: mime,
            decoder_name: self.name(),
        })
    }
}

// ---------------------------------------------------------------------------
// Tier 3: Windows Imaging Component (WIC) Native Fallback Decoder
// Handles AVIF, HEIC/HEIF, JPEG XR, Camera RAW, and any OS-installed codec.
// ---------------------------------------------------------------------------
#[cfg(target_os = "windows")]
struct WicNativeDecoder;

#[cfg(target_os = "windows")]
impl ImageDecoder for WicNativeDecoder {
    fn name(&self) -> &'static str {
        "windows-wic"
    }

    fn can_decode(&self, bytes: &[u8]) -> bool {
        // Attempt WIC for any non-empty binary payload that earlier tiers could not decode
        bytes.len() >= 8
    }

    fn decode_rgba(&self, bytes: &[u8]) -> Result<DecodedImage, String> {
        use windows::Win32::Graphics::Imaging::{
            CLSID_WICImagingFactory, GUID_WICPixelFormat32bppRGBA, IWICImagingFactory,
            WICBitmapDitherTypeNone, WICBitmapPaletteTypeCustom, WICDecodeMetadataCacheOnDemand,
        };
        use windows::Win32::System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_INPROC_SERVER,
            COINIT_MULTITHREADED,
        };

        unsafe {
            let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
            let should_uninit = hr.is_ok();

            let result = (|| -> Result<DecodedImage, String> {
                let factory: IWICImagingFactory =
                    CoCreateInstance(&CLSID_WICImagingFactory, None, CLSCTX_INPROC_SERVER)
                        .map_err(|e| format!("WIC 初始化失败: {e}"))?;

                let stream = factory
                    .CreateStream()
                    .map_err(|e| format!("WIC CreateStream 失败: {e}"))?;
                stream
                    .InitializeFromMemory(bytes)
                    .map_err(|e| format!("WIC InitializeFromMemory 失败: {e}"))?;

                let decoder = factory
                    .CreateDecoderFromStream(
                        &stream,
                        std::ptr::null(),
                        WICDecodeMetadataCacheOnDemand,
                    )
                    .map_err(|e| format!("WIC 无法解码该图片格式: {e}"))?;

                let frame = decoder
                    .GetFrame(0)
                    .map_err(|e| format!("WIC GetFrame 失败: {e}"))?;

                let mut width: u32 = 0;
                let mut height: u32 = 0;
                frame
                    .GetSize(&mut width, &mut height)
                    .map_err(|e| format!("WIC GetSize 失败: {e}"))?;
                validate_dimensions(width, height)?;

                let converter = factory
                    .CreateFormatConverter()
                    .map_err(|e| format!("WIC CreateFormatConverter 失败: {e}"))?;
                converter
                    .Initialize(
                        &frame,
                        &GUID_WICPixelFormat32bppRGBA,
                        WICBitmapDitherTypeNone,
                        None,
                        0.0,
                        WICBitmapPaletteTypeCustom,
                    )
                    .map_err(|e| format!("WIC 像素格式转换失败: {e}"))?;

                let stride = width
                    .checked_mul(4)
                    .ok_or_else(|| "图片步长溢出".to_string())?;
                let total_bytes = (stride as usize)
                    .checked_mul(height as usize)
                    .ok_or_else(|| "图片缓冲区大小溢出".to_string())?;
                let mut buf = vec![0u8; total_bytes];
                converter
                    .CopyPixels(std::ptr::null(), stride, &mut buf)
                    .map_err(|e| format!("WIC CopyPixels 失败: {e}"))?;

                let rgba = RgbaImage::from_raw(width, height, buf)
                    .ok_or_else(|| "WIC 像素缓冲区构造失败".to_string())?;
                let mime = sniff_mime_type(bytes).unwrap_or("image/png").to_string();
                Ok(DecodedImage {
                    rgba,
                    mime_type: mime,
                    decoder_name: self.name(),
                })
            })();

            if should_uninit {
                CoUninitialize();
            }
            result
        }
    }
}

/// Run the unified image decoding pipeline across all registered decoders.
pub fn decode_any_image_to_rgba(bytes: &[u8]) -> Result<DecodedImage, String> {
    static SVG: SvgDecoder = SvgDecoder;
    static RUST: RustImageDecoder = RustImageDecoder;
    #[cfg(target_os = "windows")]
    static WIC: WicNativeDecoder = WicNativeDecoder;

    #[cfg(target_os = "windows")]
    let decoders: [&dyn ImageDecoder; 3] = [&SVG, &RUST, &WIC];
    #[cfg(not(target_os = "windows"))]
    let decoders: [&dyn ImageDecoder; 2] = [&SVG, &RUST];

    let mut last_err: Option<String> = None;
    for decoder in decoders {
        if !decoder.can_decode(bytes) {
            continue;
        }
        match decoder.decode_rgba(bytes) {
            Ok(decoded) => return Ok(decoded),
            Err(err) => {
                last_err = Some(format!("[{}] {}", decoder.name(), err));
            }
        }
    }

    match sniff_mime_type(bytes) {
        Some("image/avif") => Err(
            "AVIF 图片解码失败（系统未安装 AV1 扩展且无法回退，可尝试右键打开原图）".to_string(),
        ),
        Some("image/heic") => Err(
            "HEIC 图片解码失败（系统未安装 HEIF 图像扩展，可尝试右键打开原图）".to_string(),
        ),
        Some(mime) => Err(format!(
            "不支持的图片格式 {mime}（{}）",
            last_err.unwrap_or_else(|| "解码器均无法处理".to_string())
        )),
        None => Err(
            "无法识别真实图片格式（可能受防盗链拦截或非图片内容）".to_string(),
        ),
    }
}
