use base64::Engine as _;
use image::{DynamicImage, ImageFormat, RgbaImage};
use serde::{Deserialize, Serialize};
use xcap::Monitor;

use crate::native::coords::ScreenRectPx;
use crate::storage::blob_store::BlobStore;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowSnapRect {
    pub title: String,
    pub rect: ScreenRectPx,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapturedFrameMeta {
    pub monitor_id: String,
    pub rect: ScreenRectPx,
    pub scale_factor: f64,
    pub preview_data_url: String,
    pub window_rects: Vec<WindowSnapRect>,
}

pub struct PendingCapture {
    pub monitor_id: String,
    pub rect: ScreenRectPx,
    pub scale_factor: f64,
    pub image: RgbaImage,
    pub meta: CapturedFrameMeta,
}

#[cfg(target_os = "windows")]
fn collect_visible_window_rects(monitor_rect: ScreenRectPx) -> Vec<WindowSnapRect> {
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, RECT};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetClassNameW, GetWindowRect, GetWindowTextW, GetWindowThreadProcessId,
        IsIconic, IsWindowVisible,
    };

    struct EnumCtx {
        self_pid: u32,
        mon: ScreenRectPx,
        results: Vec<WindowSnapRect>,
    }

    unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let ctx = &mut *(lparam.0 as *mut EnumCtx);

        if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
            return BOOL(1);
        }

        let mut pid: u32 = 0;
        let _ = GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 || pid == ctx.self_pid {
            return BOOL(1);
        }

        // Skip cloaked UWP/background windows
        let mut cloaked: u32 = 0;
        let _ = DwmGetWindowAttribute(
            hwnd,
            DWMWA_CLOAKED,
            &mut cloaked as *mut _ as *mut _,
            std::mem::size_of_val(&cloaked) as u32,
        );
        if cloaked != 0 {
            return BOOL(1);
        }

        let mut class_buf = [0u16; 128];
        let clen = GetClassNameW(hwnd, &mut class_buf);
        let cls = String::from_utf16_lossy(&class_buf[..clen as usize]);
        if matches!(
            cls.as_str(),
            "Progman"
                | "WorkerW"
                | "Shell_TrayWnd"
                | "Shell_SecondaryTrayWnd"
                | "Windows.UI.Core.CoreWindow"
                | "ApplicationFrameWindow"
        ) && cls != "ApplicationFrameWindow"
        {
            return BOOL(1);
        }

        let mut title_buf = [0u16; 256];
        let tlen = GetWindowTextW(hwnd, &mut title_buf);
        let title = String::from_utf16_lossy(&title_buf[..tlen as usize]).trim().to_string();
        if title.is_empty() {
            return BOOL(1);
        }

        let mut rect = RECT::default();
        let got_dwm = DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS,
            &mut rect as *mut _ as *mut _,
            std::mem::size_of_val(&rect) as u32,
        )
        .is_ok();
        if !got_dwm && GetWindowRect(hwnd, &mut rect).is_err() {
            return BOOL(1);
        }

        // Clip to monitor bounds and convert to monitor-relative physical pixels
        let left = rect.left.max(ctx.mon.x) - ctx.mon.x;
        let top = rect.top.max(ctx.mon.y) - ctx.mon.y;
        let right = rect.right.min(ctx.mon.x + ctx.mon.width as i32) - ctx.mon.x;
        let bottom = rect.bottom.min(ctx.mon.y + ctx.mon.height as i32) - ctx.mon.y;

        let w = right - left;
        let h = bottom - top;
        if w < 40 || h < 40 {
            return BOOL(1);
        }

        ctx.results.push(WindowSnapRect {
            title,
            rect: ScreenRectPx {
                x: left,
                y: top,
                width: w as u32,
                height: h as u32,
            },
        });

        BOOL(1)
    }

    let mut ctx = EnumCtx {
        self_pid: std::process::id(),
        mon: monitor_rect,
        results: Vec::new(),
    };
    unsafe {
        let _ = EnumWindows(Some(enum_proc), LPARAM(&mut ctx as *mut _ as isize));
    }
    ctx.results
}

#[cfg(not(target_os = "windows"))]
fn collect_visible_window_rects(_monitor_rect: ScreenRectPx) -> Vec<WindowSnapRect> {
    Vec::new()
}

/// Step 1 of Capture Pipeline:
/// Capture the monitor currently under the user's cursor (falling back to primary monitor)
/// BEFORE displaying Capture Overlay so overlay UI is never baked into the captured frame.
pub fn capture_primary_monitor() -> Result<(PendingCapture, CapturedFrameMeta), String> {
    let cursor_monitor = {
        #[cfg(target_os = "windows")]
        {
            use windows::Win32::Foundation::POINT;
            use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
            let mut pt = POINT::default();
            if unsafe { GetCursorPos(&mut pt) }.is_ok() {
                Monitor::from_point(pt.x, pt.y).ok()
            } else {
                None
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            None::<Monitor>
        }
    };

    let monitor = match cursor_monitor {
        Some(m) => m,
        None => {
            let monitors =
                Monitor::all().map_err(|e| format!("Failed to enumerate monitors: {e}"))?;
            monitors
                .into_iter()
                .find(|m| m.is_primary().unwrap_or(false))
                .or_else(|| Monitor::all().ok()?.into_iter().next())
                .ok_or_else(|| "No monitor available for capture".to_string())?
        }
    };

    let image = monitor
        .capture_image()
        .map_err(|e| format!("Failed to capture monitor: {e}"))?;

    let rect = ScreenRectPx {
        x: monitor.x().unwrap_or(0),
        y: monitor.y().unwrap_or(0),
        width: image.width(),
        height: image.height(),
    };
    let scale_factor = monitor.scale_factor().unwrap_or(1.0) as f64;
    let monitor_id = monitor.name().unwrap_or_else(|_| "primary".to_string());

    let mut png_bytes = Vec::new();
    {
        use image::codecs::png::{CompressionType, FilterType as PngFilterType, PngEncoder};
        use image::{ExtendedColorType, ImageEncoder};
        let encoder =
            PngEncoder::new_with_quality(&mut png_bytes, CompressionType::Fast, PngFilterType::Sub);
        encoder
            .write_image(
                image.as_raw(),
                image.width(),
                image.height(),
                ExtendedColorType::Rgba8,
            )
            .map_err(|e| format!("Failed to encode preview PNG: {e}"))?;
    }

    let preview_data_url = format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&png_bytes)
    );

    let window_rects = collect_visible_window_rects(rect);

    let meta = CapturedFrameMeta {
        monitor_id: monitor_id.clone(),
        rect,
        scale_factor,
        preview_data_url,
        window_rects,
    };

    Ok((
        PendingCapture {
            monitor_id,
            rect,
            scale_factor,
            image,
            meta: meta.clone(),
        },
        meta,
    ))
}

/// Step 2 of Capture Pipeline:
/// Crop user selection in physical pixels, deduplicate into BlobStore via SHA-256,
/// and return (blob_hash, width, height).
pub fn crop_and_store(
    pending: &PendingCapture,
    region: ScreenRectPx,
    blob_store: &BlobStore,
) -> Result<(String, u32, u32), String> {
    use image::codecs::png::{CompressionType, FilterType as PngFilterType, PngEncoder};
    use image::{ExtendedColorType, ImageEncoder};

    let max_w = pending.image.width();
    let max_h = pending.image.height();

    let x = region.x.max(0) as u32;
    let y = region.y.max(0) as u32;
    let w = region.width.min(max_w.saturating_sub(x)).max(1);
    let h = region.height.min(max_h.saturating_sub(y)).max(1);

    let cropped = DynamicImage::ImageRgba8(pending.image.clone())
        .crop_imm(x, y, w, h)
        .to_rgba8();
    let mut png_bytes = Vec::new();
    let encoder =
        PngEncoder::new_with_quality(&mut png_bytes, CompressionType::Fast, PngFilterType::Sub);
    encoder
        .write_image(
            cropped.as_raw(),
            cropped.width(),
            cropped.height(),
            ExtendedColorType::Rgba8,
        )
        .map_err(|e| format!("Failed to encode cropped PNG: {e}"))?;

    let (hash, _path) = blob_store
        .put(&png_bytes, "png")
        .map_err(|e| format!("Failed to store blob: {e}"))?;

    Ok((hash, w, h))
}

/// Alternative commit path when the user drew annotations (rect / ellipse / arrow / pen / mosaic)
/// on the Capture Overlay canvas: decode the composited PNG bytes and store via BlobStore.
pub fn store_annotated_png(
    png_base64: &str,
    blob_store: &BlobStore,
) -> Result<(String, u32, u32), String> {
    let raw_b64 = png_base64
        .strip_prefix("data:image/png;base64,")
        .unwrap_or(png_base64);
    let png_bytes = base64::engine::general_purpose::STANDARD
        .decode(raw_b64)
        .map_err(|e| format!("Failed to decode annotated PNG: {e}"))?;

    let decoded = image::load_from_memory_with_format(&png_bytes, ImageFormat::Png)
        .map_err(|e| format!("Invalid annotated PNG: {e}"))?;
    let w = decoded.width().max(1);
    let h = decoded.height().max(1);

    let (hash, _path) = blob_store
        .put(&png_bytes, "png")
        .map_err(|e| format!("Failed to store annotated blob: {e}"))?;

    Ok((hash, w, h))
}

/// Write an RGBA image directly to the Windows clipboard as a universal 32-bit bottom-up CF_DIB
/// so it can be pasted directly into WeChat, QQ, browsers, Word, Paint, etc.
#[cfg(target_os = "windows")]
pub fn copy_rgba_to_clipboard(img: &RgbaImage) -> Result<(), String> {
    use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND};
    use windows::Win32::Graphics::Gdi::{BITMAPINFOHEADER, BI_RGB};
    use windows::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE,
    };
    use windows::Win32::System::Ole::CF_DIB;

    let width = img.width();
    let height = img.height();
    if width == 0 || height == 0 {
        return Err("截图尺寸无效".to_string());
    }

    let header_size = std::mem::size_of::<BITMAPINFOHEADER>();
    let pixel_bytes = (width as usize)
        .checked_mul(height as usize)
        .and_then(|n| n.checked_mul(4))
        .ok_or_else(|| "截图尺寸超出内存限制".to_string())?;
    let total_size = header_size + pixel_bytes;

    let header = BITMAPINFOHEADER {
        biSize: header_size as u32,
        biWidth: width as i32,
        biHeight: height as i32, // positive = bottom-up DIB
        biPlanes: 1,
        biBitCount: 32,
        biCompression: BI_RGB.0,
        biSizeImage: pixel_bytes as u32,
        biXPelsPerMeter: 0,
        biYPelsPerMeter: 0,
        biClrUsed: 0,
        biClrImportant: 0,
    };

    unsafe {
        let hglobal: HGLOBAL = GlobalAlloc(GMEM_MOVEABLE, total_size)
            .map_err(|e| format!("GlobalAlloc 失败: {e}"))?;
        let ptr = GlobalLock(hglobal) as *mut u8;
        if ptr.is_null() {
            let _ = GlobalFree(hglobal);
            return Err("GlobalLock 失败".to_string());
        }

        std::ptr::copy_nonoverlapping(
            &header as *const BITMAPINFOHEADER as *const u8,
            ptr,
            header_size,
        );

        let mut dst = ptr.add(header_size);
        // Write bottom-up BGRA rows
        for y in (0..height).rev() {
            for x in 0..width {
                let px = img.get_pixel(x, y).0;
                *dst = px[2]; // B
                *dst.add(1) = px[1]; // G
                *dst.add(2) = px[0]; // R
                *dst.add(3) = 255; // A (opaque screenshot)
                dst = dst.add(4);
            }
        }

        let _ = GlobalUnlock(hglobal);

        let mut opened = false;
        for _ in 0..4 {
            if OpenClipboard(HWND::default()).is_ok() {
                opened = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(15));
        }
        if !opened {
            let _ = GlobalFree(hglobal);
            return Err("无法打开系统剪贴板".to_string());
        }

        let _ = EmptyClipboard();
        let set_res = SetClipboardData(CF_DIB.0 as u32, HANDLE(hglobal.0));
        let _ = CloseClipboard();

        if set_res.is_err() {
            let _ = GlobalFree(hglobal);
            return Err("写入系统剪贴板失败".to_string());
        }
    }

    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn copy_rgba_to_clipboard(_img: &RgbaImage) -> Result<(), String> {
    Err("仅支持 Windows 剪贴板".to_string())
}

/// Crop the pending capture (or decode the annotated PNG) and write directly to the OS clipboard.
pub fn copy_region_to_clipboard(
    pending: &PendingCapture,
    region: ScreenRectPx,
    annotated_png_base64: Option<&str>,
) -> Result<(), String> {
    if let Some(b64) = annotated_png_base64.filter(|s| !s.is_empty()) {
        let raw_b64 = b64.strip_prefix("data:image/png;base64,").unwrap_or(b64);
        let png_bytes = base64::engine::general_purpose::STANDARD
            .decode(raw_b64)
            .map_err(|e| format!("Failed to decode annotated PNG: {e}"))?;
        let decoded = image::load_from_memory_with_format(&png_bytes, ImageFormat::Png)
            .map_err(|e| format!("Invalid annotated PNG: {e}"))?;
        return copy_rgba_to_clipboard(&decoded.to_rgba8());
    }

    let max_w = pending.image.width();
    let max_h = pending.image.height();
    let x = region.x.max(0) as u32;
    let y = region.y.max(0) as u32;
    let w = region.width.min(max_w.saturating_sub(x)).max(1);
    let h = region.height.min(max_h.saturating_sub(y)).max(1);

    let cropped = DynamicImage::ImageRgba8(pending.image.clone())
        .crop_imm(x, y, w, h)
        .to_rgba8();
    copy_rgba_to_clipboard(&cropped)
}
