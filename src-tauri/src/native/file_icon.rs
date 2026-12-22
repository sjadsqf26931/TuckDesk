use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};

/// Process-lifetime in-memory cache of extracted executable icons (32x32 PNG data URLs, ~1-2KB each)
/// keyed by lowercased exe path, so repeated stashes of the same app cost 0ms.
pub fn extract_exe_icon_data_url_cached(exe_path: &str) -> Option<String> {
    let trimmed = exe_path.trim();
    if trimmed.is_empty() {
        return None;
    }
    static CACHE: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    let key = trimmed.to_lowercase();

    if let Ok(guard) = cache.lock() {
        if let Some(hit) = guard.get(&key) {
            return hit.clone();
        }
    }

    let extracted = extract_file_icon_data_url(trimmed);
    if let Ok(mut guard) = cache.lock() {
        if guard.len() > 256 {
            guard.clear();
        }
        guard.insert(key, extracted.clone());
    }
    extracted
}

/// Extracts the native Windows shell icon (32x32 / large icon with alpha) for any file,
/// shortcut (.lnk), executable, or folder, returning a `data:image/png;base64,...` URL.
#[cfg(target_os = "windows")]
pub fn extract_file_icon_data_url(path: &str) -> Option<String> {
    use std::io::Cursor;
    use base64::Engine as _;
    use image::{DynamicImage, ImageFormat, RgbaImage};
    use windows::core::PCWSTR;
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetObjectW, SelectObject, BITMAP,
        BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
    };
    use windows::Win32::Storage::FileSystem::FILE_FLAGS_AND_ATTRIBUTES;
    use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON};
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, ICONINFO};

    let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
    let mut sfi = SHFILEINFOW::default();

    unsafe {
        let res = SHGetFileInfoW(
            PCWSTR(wide.as_ptr()),
            FILE_FLAGS_AND_ATTRIBUTES(0),
            Some(&mut sfi),
            std::mem::size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON,
        );
        if res == 0 || sfi.hIcon.is_invalid() {
            return None;
        }

        let mut icon_info = ICONINFO::default();
        if GetIconInfo(sfi.hIcon, &mut icon_info).is_err() {
            let _ = DestroyIcon(sfi.hIcon);
            return None;
        }

        let color_bmp = icon_info.hbmColor;
        let mask_bmp = icon_info.hbmMask;
        let mut bm = BITMAP::default();
        let got_obj = if !color_bmp.is_invalid() {
            GetObjectW(
                color_bmp,
                std::mem::size_of::<BITMAP>() as i32,
                Some(&mut bm as *mut _ as *mut _),
            ) != 0
        } else {
            false
        };

        let result = if got_obj && bm.bmWidth > 0 && bm.bmHeight > 0 {
            let w = bm.bmWidth as u32;
            let h = bm.bmHeight as u32;
            let hdc = CreateCompatibleDC(None);
            let old = SelectObject(hdc, color_bmp);

            let mut bmi = BITMAPINFO {
                bmiHeader: BITMAPINFOHEADER {
                    biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                    biWidth: w as i32,
                    biHeight: -(h as i32),
                    biPlanes: 1,
                    biBitCount: 32,
                    biCompression: BI_RGB.0,
                    ..Default::default()
                },
                ..Default::default()
            };

            let mut pixels = vec![0u8; (w * h * 4) as usize];
            let lines = GetDIBits(
                hdc,
                color_bmp,
                0,
                h,
                Some(pixels.as_mut_ptr() as *mut _),
                &mut bmi,
                DIB_RGB_COLORS,
            );

            SelectObject(hdc, old);
            let _ = DeleteDC(hdc);

            if lines > 0 {
                let mut has_alpha = false;
                for px in pixels.chunks_exact_mut(4) {
                    px.swap(0, 2); // BGRA -> RGBA
                    if px[3] != 0 {
                        has_alpha = true;
                    }
                }
                if !has_alpha {
                    // Fallback for legacy 24-bit icons without alpha channel
                    for px in pixels.chunks_exact_mut(4) {
                        if px[0] != 0 || px[1] != 0 || px[2] != 0 {
                            px[3] = 255;
                        }
                    }
                }

                if let Some(rgba) = RgbaImage::from_raw(w, h, pixels) {
                    let mut png_bytes = Vec::new();
                    if DynamicImage::ImageRgba8(rgba)
                        .write_to(&mut Cursor::new(&mut png_bytes), ImageFormat::Png)
                        .is_ok()
                    {
                        Some(format!(
                            "data:image/png;base64,{}",
                            base64::engine::general_purpose::STANDARD.encode(&png_bytes)
                        ))
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            }
        } else {
            None
        };

        if !color_bmp.is_invalid() {
            let _ = DeleteObject(color_bmp);
        }
        if !mask_bmp.is_invalid() {
            let _ = DeleteObject(mask_bmp);
        }
        let _ = DestroyIcon(sfi.hIcon);
        result
    }
}

#[cfg(not(target_os = "windows"))]
pub fn extract_file_icon_data_url(_path: &str) -> Option<String> {
    None
}

/// Opens a file, folder, shortcut, or executable using the Windows shell default action.
#[cfg(target_os = "windows")]
pub fn open_file_or_shell(path: &str) -> Result<(), String> {
    use windows::core::{w, PCWSTR};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    if !Path::new(path).exists() {
        return Err(format!("找不到目标文件或路径：{path}"));
    }
    let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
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
        return Err(format!("打开文件失败：{path}"));
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn open_file_or_shell(_path: &str) -> Result<(), String> {
    Err("仅支持 Windows".to_string())
}

/// Opens Windows Explorer with the specified file selected.
#[cfg(target_os = "windows")]
pub fn reveal_in_explorer(path: &str) -> Result<(), String> {
    if !Path::new(path).exists() {
        return Err(format!("找不到目标文件：{path}"));
    }
    std::process::Command::new("explorer.exe")
        .arg(format!("/select,{path}"))
        .spawn()
        .map_err(|e| format!("打开资源管理器失败: {e}"))?;
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn reveal_in_explorer(_path: &str) -> Result<(), String> {
    Err("仅支持 Windows".to_string())
}

/// Reads file paths copied via Ctrl+C in Windows Explorer (CF_HDROP clipboard format).
/// Works reliably across UAC integrity levels (even when running elevated).
#[cfg(target_os = "windows")]
pub fn read_clipboard_file_paths() -> Vec<String> {
    use windows::Win32::System::DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard};
    use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};

    const CF_HDROP: u32 = 15;
    let mut paths = Vec::new();

    unsafe {
        if OpenClipboard(None).is_err() {
            return paths;
        }
        if let Ok(handle) = GetClipboardData(CF_HDROP) {
            let hdrop = HDROP(handle.0);
            let count = DragQueryFileW(hdrop, 0xFFFF_FFFF, None);
            for i in 0..count {
                let len = DragQueryFileW(hdrop, i, None);
                if len > 0 {
                    let mut buf = vec![0u16; (len + 1) as usize];
                    let written = DragQueryFileW(hdrop, i, Some(&mut buf));
                    if written > 0 {
                        let s = String::from_utf16_lossy(&buf[..written as usize]);
                        if !s.is_empty() {
                            paths.push(s);
                        }
                    }
                }
            }
        }
        let _ = CloseClipboard();
    }
    paths
}

#[cfg(not(target_os = "windows"))]
pub fn read_clipboard_file_paths() -> Vec<String> {
    Vec::new()
}
