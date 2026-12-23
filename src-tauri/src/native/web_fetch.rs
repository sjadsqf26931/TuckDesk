use std::io::Cursor;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, Ordering};

use image::codecs::png::{CompressionType, FilterType as PngFilterType, PngEncoder};
use image::{DynamicImage, ExtendedColorType, ImageEncoder, ImageFormat, ImageReader};

use crate::storage::blob_store::BlobStore;

pub const MAX_IMAGE_DOWNLOAD_BYTES: usize = 15 * 1024 * 1024; // 15 MB safety cap
pub const IMAGE_ACCEPT_HEADER: &str =
    "image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,*/*;q=0.5";
const MAX_IMAGE_DIMENSION: u32 = 16_384;
const MAX_IMAGE_PIXELS: u64 = 64_000_000;
const THUMBNAIL_MAX_EDGE: u32 = 480;

#[derive(Debug, Clone)]
pub struct StoredImage {
    pub blob_hash: String,
    pub thumbnail_blob_hash: Option<String>,
    pub mime_type: String,
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone)]
pub struct PageMeta {
    pub title: Option<String>,
    pub icon_url: Option<String>,
}

fn format_to_mime(fmt: ImageFormat) -> &'static str {
    match fmt {
        ImageFormat::Png => "image/png",
        ImageFormat::Jpeg => "image/jpeg",
        ImageFormat::WebP => "image/webp",
        ImageFormat::Gif => "image/gif",
        ImageFormat::Bmp => "image/bmp",
        ImageFormat::Ico => "image/x-icon",
        _ => "image/png",
    }
}

fn encode_rgba_fast_png(rgba: &image::RgbaImage) -> Result<Vec<u8>, String> {
    let mut png_bytes = Vec::new();
    let encoder =
        PngEncoder::new_with_quality(&mut png_bytes, CompressionType::Fast, PngFilterType::Sub);
    encoder
        .write_image(
            rgba.as_raw(),
            rgba.width(),
            rgba.height(),
            ExtendedColorType::Rgba8,
        )
        .map_err(|e| format!("PNG 编码失败: {e}"))?;
    Ok(png_bytes)
}

fn looks_like_svg(bytes: &[u8]) -> bool {
    let prefix_len = bytes.len().min(1024);
    let head = String::from_utf8_lossy(&bytes[..prefix_len]);
    let trimmed = head.trim_start_matches('\u{feff}').trim_start();
    let lower = trimmed.to_ascii_lowercase();
    lower.starts_with("<svg")
        || (lower.starts_with("<?xml") && lower.contains("<svg"))
        || (lower.starts_with("<!--") && lower.contains("<svg"))
        || (lower.starts_with("<!doctype svg") && lower.contains("<svg"))
}

fn rasterize_svg_to_rgba(bytes: &[u8]) -> Result<image::RgbaImage, String> {
    let mut opt = resvg::usvg::Options::default();
    opt.fontdb_mut().load_system_fonts();

    let tree = resvg::usvg::Tree::from_data(bytes, &opt)
        .map_err(|e| format!("SVG 解析失败: {e}"))?;
    let size = tree.size();
    let orig_w = size.width().max(1.0);
    let orig_h = size.height().max(1.0);

    // Render crisply up to 1600px on the longest edge (at least 2x for small SVGs)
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

    image::RgbaImage::from_raw(out_w, out_h, rgba_raw)
        .ok_or_else(|| "SVG 像素转换失败".to_string())
}

/// Decodes arbitrary image bytes (PNG, JPEG, WebP, GIF, BMP, ICO, SVG) after verifying magic bytes
/// and dimensions against decompression bombs, stores full-res PNG in BlobStore (SHA-256 dedup),
/// and generates a lightweight thumbnail only when the image exceeds 480px.
pub fn decode_and_store_image_with_thumb(
    bytes: &[u8],
    blob_store: &BlobStore,
) -> Result<StoredImage, String> {
    if bytes.is_empty() {
        return Err("图片数据为空".to_string());
    }
    if bytes.len() > MAX_IMAGE_DOWNLOAD_BYTES {
        return Err("图片体积超过 15MB 限制".to_string());
    }

    let (rgba, mime_type) = if looks_like_svg(bytes) {
        let rendered = rasterize_svg_to_rgba(bytes)?;
        (rendered, "image/svg+xml".to_string())
    } else {
        let reader = ImageReader::new(Cursor::new(bytes))
            .with_guessed_format()
            .map_err(|e| format!("无法识别图片格式: {e}"))?;
        let detected_fmt = reader
            .format()
            .ok_or_else(|| "无法识别真实图片格式（可能受防盗链拦截或非图片内容）".to_string())?;
        let mime = format_to_mime(detected_fmt).to_string();

        let (dim_w, dim_h) = reader
            .into_dimensions()
            .map_err(|e| format!("无法读取图片尺寸（可能受防盗链拦截或非图片内容）: {e}"))?;
        if dim_w == 0
            || dim_h == 0
            || dim_w > MAX_IMAGE_DIMENSION
            || dim_h > MAX_IMAGE_DIMENSION
            || (dim_w as u64).saturating_mul(dim_h as u64) > MAX_IMAGE_PIXELS
        {
            return Err(format!("图片尺寸超出安全限制 ({dim_w}x{dim_h})"));
        }

        let img = image::load_from_memory_with_format(bytes, detected_fmt)
            .map_err(|e| format!("无法解码图片格式（可能受防盗链拦截或非图片内容）: {e}"))?;
        (img.to_rgba8(), mime)
    };

    let width = rgba.width();
    let height = rgba.height();
    if width == 0 || height == 0 {
        return Err("图片尺寸无效".to_string());
    }

    let png_bytes = encode_rgba_fast_png(&rgba)?;
    let (blob_hash, _) = blob_store
        .put(&png_bytes, "png")
        .map_err(|e| format!("保存图片缓存失败: {e}"))?;

    let thumbnail_blob_hash = if width > THUMBNAIL_MAX_EDGE || height > THUMBNAIL_MAX_EDGE {
        let thumb_rgba = DynamicImage::ImageRgba8(rgba)
            .thumbnail(THUMBNAIL_MAX_EDGE, THUMBNAIL_MAX_EDGE)
            .to_rgba8();
        encode_rgba_fast_png(&thumb_rgba)
            .ok()
            .and_then(|tb| blob_store.put(&tb, "png").ok())
            .map(|(h, _)| h)
            .filter(|h| h != &blob_hash)
    } else {
        None
    };

    Ok(StoredImage {
        blob_hash,
        thumbnail_blob_hash,
        mime_type,
        width,
        height,
    })
}

/// Decodes arbitrary image bytes (PNG, JPEG, WebP, GIF, BMP, ICO) after verifying dimensions
/// against decompression bombs, re-encodes as fast PNG, stores into BlobStore (SHA-256 dedup),
/// and returns `(hash, width, height)`.
pub fn decode_and_store_image(
    bytes: &[u8],
    blob_store: &BlobStore,
) -> Result<(String, u32, u32), String> {
    let stored = decode_and_store_image_with_thumb(bytes, blob_store)?;
    Ok((stored.blob_hash, stored.width, stored.height))
}

fn normalize_http_url(url: &str) -> String {
    let trimmed = url.trim();
    if trimmed.starts_with("//") {
        format!("https:{trimmed}")
    } else {
        trimmed.to_string()
    }
}

fn parse_http_url(url: &str) -> Result<(bool, String, u16, String), String> {
    let normalized = normalize_http_url(url);
    let (is_https, rest) = if let Some(r) = normalized.strip_prefix("https://") {
        (true, r)
    } else if let Some(r) = normalized.strip_prefix("http://") {
        (false, r)
    } else {
        return Err("仅支持 http:// 或 https:// 链接".to_string());
    };

    let (host_port, path) = match rest.find('/') {
        Some(idx) => (&rest[..idx], &rest[idx..]),
        None => (rest, "/"),
    };

    let (host, port) = if let Some(colon) = host_port.rfind(':') {
        if !host_port.ends_with(']') {
            let p = host_port[colon + 1..]
                .parse::<u16>()
                .unwrap_or(if is_https { 443 } else { 80 });
            (&host_port[..colon], p)
        } else {
            (host_port, if is_https { 443 } else { 80 })
        }
    } else {
        (host_port, if is_https { 443 } else { 80 })
    };

    if host.is_empty() {
        return Err("链接缺少域名".to_string());
    }

    Ok((is_https, host.to_string(), port, path.to_string()))
}

fn is_blocked_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, _, _] = ip.octets();
    // Note: intentionally allow 198.18.0.0/15 (Clash/TUN fake-ip range)
    let is_cgnat = a == 100 && (64..=127).contains(&b);
    ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || ip.is_multicast()
        || is_cgnat
}

fn is_blocked_ipv6(ip: Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_blocked_ipv4(v4);
    }
    let seg0 = ip.segments()[0];
    let is_unique_local = (seg0 & 0xfe00) == 0xfc00; // fc00::/7
    let is_link_local = (seg0 & 0xffc0) == 0xfe80; // fe80::/10
    ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() || is_unique_local || is_link_local
}

fn is_blocked_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_blocked_ipv4(v4),
        IpAddr::V6(v6) => is_blocked_ipv6(v6),
    }
}

/// Validates that a remote HTTP target is not localhost or a private/link-local address (SSRF guard).
/// If DNS resolution fails locally, allows the request through because a system proxy may resolve it.
fn validate_public_target(host: &str, port: u16) -> Result<(), String> {
    let bare = host
        .trim()
        .trim_start_matches('[')
        .trim_end_matches(']')
        .trim_end_matches('.')
        .to_ascii_lowercase();

    if bare.is_empty() || bare == "localhost" || bare.ends_with(".localhost") {
        return Err("已拦截本机地址访问".to_string());
    }

    if let Ok(ip) = bare.parse::<IpAddr>() {
        if is_blocked_ip(ip) {
            return Err("已拦截内网或保留地址访问".to_string());
        }
        return Ok(());
    }

    if let Ok(addrs) = (bare.as_str(), port).to_socket_addrs() {
        for addr in addrs {
            if is_blocked_ip(addr.ip()) {
                return Err("已拦截解析到内网地址的请求".to_string());
            }
        }
    }

    Ok(())
}

fn resolve_relative_url(base_url: &str, location: &str) -> Option<String> {
    let loc = location.trim();
    if loc.is_empty() {
        return None;
    }
    if loc.starts_with("http://") || loc.starts_with("https://") {
        return Some(loc.to_string());
    }
    if loc.starts_with("//") {
        let scheme = if base_url.starts_with("http://") {
            "http:"
        } else {
            "https:"
        };
        return Some(format!("{scheme}{loc}"));
    }

    let (is_https, host, port, base_path) = parse_http_url(base_url).ok()?;
    let scheme = if is_https { "https" } else { "http" };
    let default_port = if is_https { 443 } else { 80 };
    let origin = if port == default_port {
        format!("{scheme}://{host}")
    } else {
        format!("{scheme}://{host}:{port}")
    };

    if loc.starts_with('/') {
        return Some(format!("{origin}{loc}"));
    }

    let clean_base = base_path
        .split('#')
        .next()
        .unwrap_or(&base_path)
        .split('?')
        .next()
        .unwrap_or(&base_path);
    let dir = match clean_base.rfind('/') {
        Some(idx) => &clean_base[..=idx],
        None => "/",
    };
    Some(format!("{origin}{dir}{loc}"))
}

/// Fetches a remote HTTP(S) URL with SSRF validation on every redirect hop (max 6 hops),
/// custom `Accept` header, optional `Referer`, optional cancellation flag, optional image MIME
/// pre-check, and strict `max_bytes` cap.
#[cfg(target_os = "windows")]
pub fn fetch_url_bytes_cancellable(
    url: &str,
    referer: Option<&str>,
    accept: &str,
    max_bytes: usize,
    require_image_mime: bool,
    cancel: Option<&AtomicBool>,
) -> Result<Vec<u8>, String> {
    use windows::core::{w, PCWSTR};
    use windows::Win32::Networking::WinHttp::{
        WinHttpAddRequestHeaders, WinHttpCloseHandle, WinHttpConnect, WinHttpOpen,
        WinHttpOpenRequest, WinHttpQueryDataAvailable, WinHttpQueryHeaders, WinHttpReadData,
        WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetOption, WinHttpSetTimeouts,
        WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_ADDREQ_FLAG_ADD,
        WINHTTP_ADDREQ_FLAG_REPLACE, WINHTTP_FLAG_SECURE, WINHTTP_OPEN_REQUEST_FLAGS,
        WINHTTP_OPTION_REDIRECT_POLICY, WINHTTP_OPTION_REDIRECT_POLICY_NEVER,
        WINHTTP_QUERY_CONTENT_TYPE, WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_LOCATION,
        WINHTTP_QUERY_STATUS_CODE,
    };

    const MAX_REDIRECTS: usize = 6;
    let is_cancelled = || cancel.map(|c| c.load(Ordering::SeqCst)).unwrap_or(false);
    if is_cancelled() {
        return Err("已取消下载".to_string());
    }

    let mut current_url = normalize_http_url(url);

    unsafe {
        let session = WinHttpOpen(
            w!("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        );
        if session.is_null() {
            return Err("WinHTTP 会话初始化失败".to_string());
        }

        let _ = WinHttpSetTimeouts(session, 5000, 5000, 6000, 10000);
        // Disable automatic redirects so every redirect hop is re-validated against SSRF
        let never_redir = WINHTTP_OPTION_REDIRECT_POLICY_NEVER.to_le_bytes();
        let _ = WinHttpSetOption(
            Some(session),
            WINHTTP_OPTION_REDIRECT_POLICY,
            Some(&never_redir),
        );

        let mut result: Result<Vec<u8>, String> = Err("重定向次数过多".to_string());

        for _hop in 0..=MAX_REDIRECTS {
            if is_cancelled() {
                result = Err("已取消下载".to_string());
                break;
            }
            let (is_https, host, port, path) = match parse_http_url(&current_url) {
                Ok(v) => v,
                Err(e) => {
                    result = Err(e);
                    break;
                }
            };
            if let Err(e) = validate_public_target(&host, port) {
                result = Err(e);
                break;
            }

            let host_w: Vec<u16> = host.encode_utf16().chain(std::iter::once(0)).collect();
            let path_w: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();

            let connect = WinHttpConnect(session, PCWSTR(host_w.as_ptr()), port, 0);
            if connect.is_null() {
                result = Err(format!("无法连接服务器: {host}"));
                break;
            }

            let flags = if is_https {
                WINHTTP_FLAG_SECURE
            } else {
                WINHTTP_OPEN_REQUEST_FLAGS(0)
            };
            let request = WinHttpOpenRequest(
                connect,
                w!("GET"),
                PCWSTR(path_w.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                std::ptr::null(),
                flags,
            );
            if request.is_null() {
                let _ = WinHttpCloseHandle(connect);
                result = Err("创建 HTTP 请求失败".to_string());
                break;
            }

            if let Some(ref_url) = referer.filter(|s| !s.trim().is_empty()) {
                let header = format!("Referer: {}\r\n", ref_url.trim());
                let header_w: Vec<u16> = header.encode_utf16().collect();
                let _ = WinHttpAddRequestHeaders(
                    request,
                    &header_w,
                    WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE,
                );
            }

            let accept_hdr = format!("Accept: {accept}\r\n");
            let accept_w: Vec<u16> = accept_hdr.encode_utf16().collect();
            let _ = WinHttpAddRequestHeaders(
                request,
                &accept_w,
                WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE,
            );

            let sent = WinHttpSendRequest(request, None, None, 0, 0, 0).is_ok();
            let received = sent && WinHttpReceiveResponse(request, std::ptr::null_mut()).is_ok();
            if !received {
                let _ = WinHttpCloseHandle(request);
                let _ = WinHttpCloseHandle(connect);
                result = Err("网络请求超时或被拒绝".to_string());
                break;
            }

            let mut status_code: u32 = 0;
            let mut status_len = std::mem::size_of::<u32>() as u32;
            let _ = WinHttpQueryHeaders(
                request,
                WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                PCWSTR::null(),
                Some(&mut status_code as *mut _ as *mut _),
                &mut status_len,
                std::ptr::null_mut(),
            );

            if matches!(status_code, 301 | 302 | 303 | 307 | 308) {
                let mut loc_buf = vec![0u16; 4096];
                let mut loc_bytes = (loc_buf.len() * 2) as u32;
                let loc_ok = WinHttpQueryHeaders(
                    request,
                    WINHTTP_QUERY_LOCATION,
                    PCWSTR::null(),
                    Some(loc_buf.as_mut_ptr() as *mut _),
                    &mut loc_bytes,
                    std::ptr::null_mut(),
                )
                .is_ok();
                let _ = WinHttpCloseHandle(request);
                let _ = WinHttpCloseHandle(connect);

                if !loc_ok || loc_bytes == 0 {
                    result = Err("重定向缺少 Location 头".to_string());
                    break;
                }
                let u16_len = (loc_bytes as usize / 2).min(loc_buf.len());
                let raw_loc = String::from_utf16_lossy(&loc_buf[..u16_len])
                    .trim_end_matches('\0')
                    .to_string();
                let Some(next_url) = resolve_relative_url(&current_url, &raw_loc) else {
                    result = Err("无法解析重定向地址".to_string());
                    break;
                };
                current_url = next_url;
                continue;
            }

            if status_code >= 400 {
                let _ = WinHttpCloseHandle(request);
                let _ = WinHttpCloseHandle(connect);
                result = Err(format!(
                    "服务器返回 HTTP {status_code}（可能存在防盗链或需要登录权限）"
                ));
                break;
            }

            // Early Content-Type check when fetching images to avoid downloading HTML error pages
            if require_image_mime {
                let mut ct_buf = vec![0u16; 256];
                let mut ct_bytes = (ct_buf.len() * 2) as u32;
                if WinHttpQueryHeaders(
                    request,
                    WINHTTP_QUERY_CONTENT_TYPE,
                    PCWSTR::null(),
                    Some(ct_buf.as_mut_ptr() as *mut _),
                    &mut ct_bytes,
                    std::ptr::null_mut(),
                )
                .is_ok()
                    && ct_bytes > 0
                {
                    let u16_len = (ct_bytes as usize / 2).min(ct_buf.len());
                    let ct = String::from_utf16_lossy(&ct_buf[..u16_len])
                        .trim_end_matches('\0')
                        .to_ascii_lowercase();
                    let path_is_svg = current_url
                        .split('?')
                        .next()
                        .unwrap_or(&current_url)
                        .split('#')
                        .next()
                        .unwrap_or(&current_url)
                        .to_ascii_lowercase()
                        .ends_with(".svg");
                    if ct.starts_with("text/html")
                        || ct.starts_with("application/xhtml")
                        || ct.starts_with("application/json")
                        || (ct.starts_with("text/plain") && !path_is_svg)
                    {
                        let _ = WinHttpCloseHandle(request);
                        let _ = WinHttpCloseHandle(connect);
                        result = Err(format!("服务器返回非图片内容 ({ct})"));
                        break;
                    }
                }
            }

            let mut out = Vec::new();
            let mut overflowed = false;
            let mut cancelled_mid = false;
            loop {
                if is_cancelled() {
                    cancelled_mid = true;
                    break;
                }
                let mut avail: u32 = 0;
                if WinHttpQueryDataAvailable(request, &mut avail).is_err() || avail == 0 {
                    break;
                }
                if out.len() + avail as usize > max_bytes {
                    overflowed = true;
                    break;
                }
                let chunk_len = avail.min(65536) as usize;
                let mut buf = vec![0u8; chunk_len];
                let mut read: u32 = 0;
                if WinHttpReadData(
                    request,
                    buf.as_mut_ptr() as *mut _,
                    chunk_len as u32,
                    &mut read,
                )
                .is_err()
                    || read == 0
                {
                    break;
                }
                out.extend_from_slice(&buf[..read as usize]);
            }

            let _ = WinHttpCloseHandle(request);
            let _ = WinHttpCloseHandle(connect);

            if cancelled_mid {
                result = Err("已取消下载".to_string());
            } else if overflowed {
                result = Err("响应体积超过 15MB 限制".to_string());
            } else if out.is_empty() {
                result = Err("未收到有效数据".to_string());
            } else {
                result = Ok(out);
            }
            break;
        }

        let _ = WinHttpCloseHandle(session);
        result
    }
}

#[cfg(not(target_os = "windows"))]
pub fn fetch_url_bytes_cancellable(
    _url: &str,
    _referer: Option<&str>,
    _accept: &str,
    _max_bytes: usize,
    _require_image_mime: bool,
    _cancel: Option<&AtomicBool>,
) -> Result<Vec<u8>, String> {
    Err("仅支持 Windows".to_string())
}

pub fn fetch_url_bytes(
    url: &str,
    referer: Option<&str>,
    accept: &str,
    max_bytes: usize,
) -> Result<Vec<u8>, String> {
    fetch_url_bytes_cancellable(url, referer, accept, max_bytes, false, None)
}

/// Fetches a remote HTTP(S) image using Windows native WinHTTP with automatic Referer fallback
/// and cooperative cancellation:
/// 1) provided page Referer, 2) no Referer, 3) image host origin Referer.
#[cfg(target_os = "windows")]
pub fn fetch_remote_image_bytes_cancellable(
    url: &str,
    referer: Option<&str>,
    cancel: Option<&AtomicBool>,
) -> Result<Vec<u8>, String> {
    let is_cancelled = || cancel.map(|c| c.load(Ordering::SeqCst)).unwrap_or(false);
    let normalized = normalize_http_url(url);

    if let Some(ref_url) = referer.filter(|s| !s.trim().is_empty()) {
        if is_cancelled() {
            return Err("已取消下载".to_string());
        }
        if let Ok(bytes) = fetch_url_bytes_cancellable(
            &normalized,
            Some(ref_url),
            IMAGE_ACCEPT_HEADER,
            MAX_IMAGE_DOWNLOAD_BYTES,
            true,
            cancel,
        ) {
            return Ok(bytes);
        }
    }

    if is_cancelled() {
        return Err("已取消下载".to_string());
    }

    let last_err = match fetch_url_bytes_cancellable(
        &normalized,
        None,
        IMAGE_ACCEPT_HEADER,
        MAX_IMAGE_DOWNLOAD_BYTES,
        true,
        cancel,
    ) {
        Ok(bytes) => return Ok(bytes),
        Err(e) => e,
    };

    if is_cancelled() {
        return Err("已取消下载".to_string());
    }

    if let Ok((is_https, host, _, _)) = parse_http_url(&normalized) {
        let origin_ref = format!("{}://{}/", if is_https { "https" } else { "http" }, host);
        if let Ok(bytes) = fetch_url_bytes_cancellable(
            &normalized,
            Some(&origin_ref),
            IMAGE_ACCEPT_HEADER,
            MAX_IMAGE_DOWNLOAD_BYTES,
            true,
            cancel,
        ) {
            return Ok(bytes);
        }
    }

    Err(last_err)
}

#[cfg(not(target_os = "windows"))]
pub fn fetch_remote_image_bytes_cancellable(
    _url: &str,
    _referer: Option<&str>,
    _cancel: Option<&AtomicBool>,
) -> Result<Vec<u8>, String> {
    Err("仅支持 Windows".to_string())
}

pub fn fetch_remote_image_bytes(url: &str, referer: Option<&str>) -> Result<Vec<u8>, String> {
    fetch_remote_image_bytes_cancellable(url, referer, None)
}

fn decode_basic_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
}

fn clean_title_text(raw: &str) -> Option<String> {
    let decoded = decode_basic_entities(raw);
    let collapsed: String = decoded.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim();
    if trimmed.is_empty() {
        return None;
    }
    let truncated: String = trimmed.chars().take(60).collect();
    Some(truncated)
}

fn extract_tag_attr(tag: &str, attr: &str) -> Option<String> {
    let lower = tag.to_ascii_lowercase();
    let dq = format!("{attr}=\"");
    if let Some(pos) = lower.find(&dq) {
        let start = pos + dq.len();
        if let Some(end_rel) = tag[start..].find('"') {
            return Some(decode_basic_entities(tag[start..start + end_rel].trim()));
        }
    }
    let sq = format!("{attr}='");
    if let Some(pos) = lower.find(&sq) {
        let start = pos + sq.len();
        if let Some(end_rel) = tag[start..].find('\'') {
            return Some(decode_basic_entities(tag[start..start + end_rel].trim()));
        }
    }
    None
}

/// Fetches lightweight HTML metadata (page title + favicon URL) for bookmark enrichment.
pub fn fetch_page_meta(url: &str) -> Result<PageMeta, String> {
    let normalized = normalize_http_url(url);
    let raw = fetch_url_bytes(
        &normalized,
        None,
        "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        512 * 1024,
    )?;
    let html = String::from_utf8_lossy(&raw);
    let lower = html.to_ascii_lowercase();

    // Skip title extraction if page explicitly declares GBK/GB2312/GB18030 to avoid mojibake
    let head_prefix = &lower[..lower.len().min(4096)];
    let is_gb_charset = head_prefix.contains("charset=gbk")
        || head_prefix.contains("charset=\"gbk\"")
        || head_prefix.contains("charset=gb2312")
        || head_prefix.contains("charset=\"gb2312\"")
        || head_prefix.contains("charset=gb18030")
        || head_prefix.contains("charset=\"gb18030\"");

    let mut title: Option<String> = None;
    if !is_gb_charset {
        // 1. Prefer og:title
        let mut cursor = 0usize;
        while let Some(rel) = lower[cursor..].find("<meta") {
            let start = cursor + rel;
            let Some(end_rel) = html[start..].find('>') else {
                break;
            };
            let tag = &html[start..start + end_rel + 1];
            let prop = extract_tag_attr(tag, "property")
                .or_else(|| extract_tag_attr(tag, "name"))
                .map(|s| s.to_ascii_lowercase());
            if prop.as_deref() == Some("og:title") {
                if let Some(content) = extract_tag_attr(tag, "content") {
                    title = clean_title_text(&content);
                    if title.is_some() {
                        break;
                    }
                }
            }
            cursor = start + end_rel + 1;
        }

        // 2. Fallback to <title>...</title>
        if title.is_none() {
            if let Some(t_start) = lower.find("<title") {
                if let Some(gt_rel) = html[t_start..].find('>') {
                    let body_start = t_start + gt_rel + 1;
                    if let Some(t_end_rel) = lower[body_start..].find("</title>") {
                        title = clean_title_text(&html[body_start..body_start + t_end_rel]);
                    }
                }
            }
        }
    }

    // Parse <link rel="...icon..." href="...">
    let mut icon_url: Option<String> = None;
    let mut cursor = 0usize;
    while let Some(rel) = lower[cursor..].find("<link") {
        let start = cursor + rel;
        let Some(end_rel) = html[start..].find('>') else {
            break;
        };
        let tag = &html[start..start + end_rel + 1];
        if let Some(rel_attr) = extract_tag_attr(tag, "rel") {
            if rel_attr.to_ascii_lowercase().contains("icon") {
                if let Some(href) = extract_tag_attr(tag, "href") {
                    if let Some(resolved) = resolve_relative_url(&normalized, &href) {
                        icon_url = Some(resolved);
                        break;
                    }
                }
            }
        }
        cursor = start + end_rel + 1;
    }

    if icon_url.is_none() {
        icon_url = resolve_relative_url(&normalized, "/favicon.ico");
    }

    Ok(PageMeta { title, icon_url })
}

/// Reads an image directly from the Windows native clipboard (PNG registered format or CF_DIB).
/// This guarantees images copied from WeChat, QQ, browsers, or screenshot tools always become
/// real image cards instead of falling back to HTML links.
#[cfg(target_os = "windows")]
pub fn read_clipboard_image_bytes() -> Option<Vec<u8>> {
    use windows::core::w;
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::DataExchange::{
        CloseClipboard, GetClipboardData, OpenClipboard, RegisterClipboardFormatW,
    };
    use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};

    const CF_DIB: u32 = 8;

    unsafe {
        if OpenClipboard(None).is_err() {
            return None;
        }

        let mut result: Option<Vec<u8>> = None;

        // 1. Prefer native PNG clipboard format if present (preserves alpha & exact bytes)
        let cf_png = RegisterClipboardFormatW(w!("PNG"));
        if cf_png != 0 {
            if let Ok(handle) = GetClipboardData(cf_png) {
                let hglobal = HGLOBAL(handle.0);
                let size = GlobalSize(hglobal);
                if size > 16 && size <= MAX_IMAGE_DOWNLOAD_BYTES {
                    let ptr = GlobalLock(hglobal) as *const u8;
                    if !ptr.is_null() {
                        let slice = std::slice::from_raw_parts(ptr, size);
                        result = Some(slice.to_vec());
                        let _ = GlobalUnlock(hglobal);
                    }
                }
            }
        }

        // 2. Fallback to standard Windows CF_DIB (prepend 14-byte BITMAPFILEHEADER -> valid BMP)
        if result.is_none() {
            if let Ok(handle) = GetClipboardData(CF_DIB) {
                let hglobal = HGLOBAL(handle.0);
                let dib_size = GlobalSize(hglobal);
                if dib_size >= 40 && dib_size <= MAX_IMAGE_DOWNLOAD_BYTES {
                    let ptr = GlobalLock(hglobal) as *const u8;
                    if !ptr.is_null() {
                        let dib = std::slice::from_raw_parts(ptr, dib_size);
                        let header_size = u32::from_le_bytes([dib[0], dib[1], dib[2], dib[3]]);
                        let bpp = u16::from_le_bytes([dib[14], dib[15]]);
                        let compression =
                            u32::from_le_bytes([dib[16], dib[17], dib[18], dib[19]]);
                        let clr_used = u32::from_le_bytes([dib[32], dib[33], dib[34], dib[35]]);

                        let palette_bytes = if bpp <= 8 {
                            let entries = if clr_used > 0 { clr_used } else { 1u32 << bpp };
                            entries * 4
                        } else if compression == 3 && header_size == 40 {
                            12
                        } else {
                            clr_used * 4
                        };

                        let pixel_offset =
                            14u32.saturating_add(header_size).saturating_add(palette_bytes);
                        let file_size = 14u32.saturating_add(dib_size as u32);

                        let mut bmp = Vec::with_capacity(14 + dib_size);
                        bmp.extend_from_slice(b"BM");
                        bmp.extend_from_slice(&file_size.to_le_bytes());
                        bmp.extend_from_slice(&0u32.to_le_bytes());
                        bmp.extend_from_slice(&pixel_offset.to_le_bytes());
                        bmp.extend_from_slice(dib);

                        result = Some(bmp);
                        let _ = GlobalUnlock(hglobal);
                    }
                }
            }
        }

        let _ = CloseClipboard();
        result
    }
}

#[cfg(not(target_os = "windows"))]
pub fn read_clipboard_image_bytes() -> Option<Vec<u8>> {
    None
}

/// Safely opens an http/https URL in the user's default browser.
#[cfg(target_os = "windows")]
pub fn open_http_url(url: &str) -> Result<(), String> {
    use windows::core::{w, PCWSTR};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let trimmed = normalize_http_url(url);
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("仅支持打开 http:// 或 https:// 链接".to_string());
    }
    let wide: Vec<u16> = trimmed.encode_utf16().chain(std::iter::once(0)).collect();
    let res = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            PCWSTR(wide.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if (res.0 as isize) <= 32 {
        return Err(format!("无法打开链接: {trimmed}"));
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn open_http_url(_url: &str) -> Result<(), String> {
    Err("仅支持 Windows".to_string())
}
