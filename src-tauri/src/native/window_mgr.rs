use std::fs;
use std::path::Path;
use image::codecs::png::{CompressionType, FilterType as PngFilterType, PngEncoder};
use image::{DynamicImage, ExtendedColorType, ImageEncoder, RgbaImage};
use serde::{Deserialize, Serialize};

use crate::native::coords::WorkspaceRectPx;
use crate::storage::blob_store::BlobStore;

/// Strong window identity used before restoring any hidden window to prevent
/// PID/HWND reuse collisions.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowIdentity {
    pub hwnd: isize,
    pub pid: u32,
    /// Stored as decimal string to avoid 53-bit JS Number precision loss across IPC/JSON.
    pub process_creation_time: String,
    pub exe_path: String,
    pub class_name: String,
    pub normal_position: WorkspaceRectPx,
    pub show_cmd: u32,
    pub flags: u32,
}

/// Pre-drag window placement snapshot captured before the user drags a window to the stash beacon,
/// so restoring it later returns it to its original position rather than beside the beacon.
#[derive(Debug, Clone, Copy)]
pub struct SavedPlacement {
    pub normal_position: WorkspaceRectPx,
    pub show_cmd: u32,
    pub flags: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StashedWindowResult {
    pub identity: WindowIdentity,
    pub title: String,
    pub thumbnail_hash: Option<String>,
    pub preview_data_url: Option<String>,
    pub icon_data_url: Option<String>,
}

fn load_journal(journal_path: &Path) -> Vec<WindowIdentity> {
    fs::read_to_string(journal_path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_journal_atomic(journal_path: &Path, items: &[WindowIdentity]) -> Result<(), String> {
    if let Some(parent) = journal_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = journal_path.with_extension("json.tmp");
    let data = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
    fs::write(&tmp, data).map_err(|e| e.to_string())?;
    fs::rename(&tmp, journal_path).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn read_process_identity(pid: u32) -> Result<(u64, String), String> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::{CloseHandle, FILETIME};
    use windows::Win32::System::Threading::{
        GetProcessTimes, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
            .map_err(|_| "该软件为管理员或系统受保护进程，普通权限下无法收纳".to_string())?;

        let mut creation = FILETIME::default();
        let mut exit = FILETIME::default();
        let mut kernel = FILETIME::default();
        let mut user = FILETIME::default();
        let ctime = if GetProcessTimes(handle, &mut creation, &mut exit, &mut kernel, &mut user)
            .is_ok()
        {
            ((creation.dwHighDateTime as u64) << 32) | (creation.dwLowDateTime as u64)
        } else {
            0
        };

        let mut buf = vec![0u16; 512];
        let mut len = buf.len() as u32;
        let exe = if QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok()
        {
            String::from_utf16_lossy(&buf[..len as usize])
        } else {
            String::new()
        };

        let _ = CloseHandle(handle);
        Ok((ctime, exe))
    }
}

#[cfg(target_os = "windows")]
fn grab_window_pixels(hwnd: windows::Win32::Foundation::HWND) -> Option<RgbaImage> {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC,
        GetDIBits, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS,
        SRCCOPY,
    };
    use windows::Win32::Storage::Xps::{PrintWindow, PRINT_WINDOW_FLAGS};
    use windows::Win32::UI::WindowsAndMessaging::GetWindowRect;

    unsafe {
        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return None;
        }
        let width = (rect.right - rect.left).max(1) as u32;
        let height = (rect.bottom - rect.top).max(1) as u32;
        if width < 16 || height < 16 {
            return None;
        }

        let hdc_screen = GetDC(hwnd);
        if hdc_screen.is_invalid() {
            return None;
        }
        let hdc_mem = CreateCompatibleDC(hdc_screen);
        let hbm = CreateCompatibleBitmap(hdc_screen, width as i32, height as i32);
        let old = SelectObject(hdc_mem, hbm);

        let printed = PrintWindow(hwnd, hdc_mem, PRINT_WINDOW_FLAGS(2)).as_bool();
        if !printed {
            let _ = BitBlt(
                hdc_mem,
                0,
                0,
                width as i32,
                height as i32,
                hdc_screen,
                0,
                0,
                SRCCOPY,
            );
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width as i32,
                biHeight: -(height as i32),
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut pixels = vec![0u8; (width * height * 4) as usize];
        let lines = GetDIBits(
            hdc_mem,
            hbm,
            0,
            height,
            Some(pixels.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        );

        SelectObject(hdc_mem, old);
        let _ = DeleteObject(hbm);
        let _ = DeleteDC(hdc_mem);
        ReleaseDC(hwnd, hdc_screen);

        if lines == 0 {
            return None;
        }

        for px in pixels.chunks_exact_mut(4) {
            px.swap(0, 2);
            px[3] = 255;
        }

        RgbaImage::from_raw(width, height, pixels)
    }
}

pub fn encode_thumbnail(rgba: RgbaImage, blob_store: &BlobStore) -> Option<String> {
    let width = rgba.width();
    let height = rgba.height();
    let img = if width > 1600 {
        let new_h = ((height as f64 / width as f64) * 1600.0).round() as u32;
        DynamicImage::ImageRgba8(rgba).resize(
            1600,
            new_h.max(1),
            image::imageops::FilterType::Triangle,
        )
    } else {
        DynamicImage::ImageRgba8(rgba)
    };

    let rgb = img.to_rgb8();
    let mut png_bytes = Vec::new();
    let encoder =
        PngEncoder::new_with_quality(&mut png_bytes, CompressionType::Fast, PngFilterType::Sub);
    if encoder
        .write_image(
            rgb.as_raw(),
            rgb.width(),
            rgb.height(),
            ExtendedColorType::Rgb8,
        )
        .is_err()
    {
        return None;
    }

    blob_store.put(&png_bytes, "png").ok().map(|(h, _)| h)
}

/// Stash a specific top-level HWND (used by both Alt+Shift+S and 1/16 edge-peek drag-to-stash):
/// 1. Resolve root owner HWND (filter desktop, taskbar, self, and elevated UIPI windows)
/// 2. Capture strong identity + WINDOWPLACEMENT + live PrintWindow screenshot
/// 3. Persist recovery record BEFORE hiding
/// 4. Hide window and VERIFY !IsWindowVisible(hwnd) — if UIPI blocked SW_HIDE,
///    rollback journal immediately and return a clear error.
#[cfg(target_os = "windows")]
pub fn stash_specific_hwnd(
    raw_hwnd: isize,
    pre_drag_placement: Option<SavedPlacement>,
    blob_store: &BlobStore,
    journal_path: &Path,
) -> Result<StashedWindowResult, String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetAncestor, GetClassNameW, GetWindowPlacement, GetWindowTextW, GetWindowThreadProcessId,
        IsWindowVisible, ShowWindow, GA_ROOT, GA_ROOTOWNER, SW_HIDE, SW_SHOWMAXIMIZED,
        SW_SHOWNORMAL, WINDOWPLACEMENT,
    };

    unsafe {
        let raw = HWND(raw_hwnd as *mut _);
        if raw.0.is_null() {
            return Err("未检测到目标窗口".to_string());
        }
        let root_owner = GetAncestor(raw, GA_ROOTOWNER);
        let hwnd = if !root_owner.0.is_null() && IsWindowVisible(root_owner).as_bool() {
            root_owner
        } else {
            GetAncestor(raw, GA_ROOT)
        };

        if hwnd.0.is_null() || !IsWindowVisible(hwnd).as_bool() {
            return Err("目标不是可收纳的可见顶层窗口".to_string());
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 || pid == std::process::id() {
            return Err("不能收纳 SideTray 自身窗口".to_string());
        }

        let mut class_buf = [0u16; 256];
        let class_len = GetClassNameW(hwnd, &mut class_buf);
        let class_name = String::from_utf16_lossy(&class_buf[..class_len as usize]);

        const BLOCKED_CLASSES: &[&str] = &[
            "Progman",
            "WorkerW",
            "Shell_TrayWnd",
            "Shell_SecondaryTrayWnd",
            "NotifyIconOverflowWindow",
            "Windows.UI.Core.CoreWindow",
        ];
        if BLOCKED_CLASSES.contains(&class_name.as_str()) {
            return Err("系统桌面或任务栏窗口不可收纳".to_string());
        }

        // Pre-check process access (elevated processes fail OpenProcess under UIPI)
        let (process_creation_time, exe_path) = read_process_identity(pid)?;

        let mut title_buf = [0u16; 512];
        let title_len = GetWindowTextW(hwnd, &mut title_buf);
        let title = String::from_utf16_lossy(&title_buf[..title_len as usize]);
        let title = if title.trim().is_empty() {
            class_name.clone()
        } else {
            title
        };

        let (normal_position, saved_show_cmd, saved_flags) = if let Some(pre) = pre_drag_placement {
            let cmd = if pre.show_cmd == SW_SHOWMAXIMIZED.0 as u32 {
                SW_SHOWMAXIMIZED.0 as u32
            } else {
                SW_SHOWNORMAL.0 as u32
            };
            (pre.normal_position, cmd, pre.flags)
        } else {
            let mut wp = WINDOWPLACEMENT {
                length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
                ..Default::default()
            };
            GetWindowPlacement(hwnd, &mut wp)
                .map_err(|e| format!("GetWindowPlacement failed: {e}"))?;

            // Normalize showCmd so we never record SW_HIDE (0) as the restore command
            let cmd = if wp.showCmd == SW_SHOWMAXIMIZED.0 as u32 {
                SW_SHOWMAXIMIZED.0 as u32
            } else {
                SW_SHOWNORMAL.0 as u32
            };

            let pos = WorkspaceRectPx {
                x: wp.rcNormalPosition.left,
                y: wp.rcNormalPosition.top,
                width: (wp.rcNormalPosition.right - wp.rcNormalPosition.left).max(1) as u32,
                height: (wp.rcNormalPosition.bottom - wp.rcNormalPosition.top).max(1) as u32,
            };
            (pos, cmd, wp.flags.0)
        };

        let identity = WindowIdentity {
            hwnd: hwnd.0 as isize,
            pid,
            process_creation_time: process_creation_time.to_string(),
            exe_path,
            class_name,
            normal_position,
            show_cmd: saved_show_cmd,
            flags: saved_flags,
        };

        // 1. Grab raw pixels quickly BEFORE hiding the window (no PNG encode yet)
        let grabbed_rgba = grab_window_pixels(hwnd);

        // 2. Persist recovery record atomically BEFORE calling SW_HIDE
        let mut journal = load_journal(journal_path);
        journal.retain(|item| item.hwnd != identity.hwnd);
        journal.push(identity.clone());
        save_journal_atomic(journal_path, &journal)?;

        // 3. Hide window immediately so user gets instant feedback, then VERIFY !IsWindowVisible
        let _ = ShowWindow(hwnd, SW_HIDE);

        if IsWindowVisible(hwnd).as_bool() {
            // UIPI / elevated process rejected SW_HIDE — rollback immediately without encoding
            remove_from_journal(journal_path, identity.hwnd);
            return Err(format!(
                "无法收纳「{}」：该窗口以管理员权限运行，TuckDesk 现以普通权限运行（以支持浏览器拖拽）",
                title
            ));
        }

        // 4. Encode thumbnail AFTER window is already hidden (fast Triangle + Fast PNG, no base64)
        let thumbnail_hash = grabbed_rgba.and_then(|rgba| encode_thumbnail(rgba, blob_store));
        let icon_data_url =
            crate::native::file_icon::extract_exe_icon_data_url_cached(&identity.exe_path);

        Ok(StashedWindowResult {
            identity,
            title,
            thumbnail_hash,
            preview_data_url: None,
            icon_data_url,
        })
    }
}

#[cfg(not(target_os = "windows"))]
pub fn stash_specific_hwnd(
    _raw_hwnd: isize,
    _pre_drag_placement: Option<SavedPlacement>,
    _blob_store: &BlobStore,
    _journal_path: &Path,
) -> Result<StashedWindowResult, String> {
    Err("Window stashing is only supported on Windows".to_string())
}

/// Stash the top-level window currently under the mouse cursor.
#[cfg(target_os = "windows")]
pub fn stash_window_under_cursor(
    blob_store: &BlobStore,
    journal_path: &Path,
) -> Result<StashedWindowResult, String> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, WindowFromPoint};

    unsafe {
        let mut pt = POINT::default();
        GetCursorPos(&mut pt).map_err(|e| format!("GetCursorPos failed: {e}"))?;

        let raw = WindowFromPoint(pt);
        if raw.0.is_null() {
            return Err("未检测到光标下的窗口".to_string());
        }
        stash_specific_hwnd(raw.0 as isize, None, blob_store, journal_path)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn stash_window_under_cursor(
    _blob_store: &BlobStore,
    _journal_path: &Path,
) -> Result<StashedWindowResult, String> {
    Err("Window stashing is only supported on Windows".to_string())
}

/// Restore a previously stashed window after validating strong identity
/// (HWND + PID + ProcessCreationTime + ClassName), then force it visible & foreground.
#[cfg(target_os = "windows")]
pub fn restore_stashed_window(
    identity: &WindowIdentity,
    journal_path: &Path,
) -> Result<(), String> {
    use windows::Win32::Foundation::{HWND, LPARAM, RECT, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetClassNameW, GetWindowThreadProcessId, IsIconic, IsWindow,
        IsWindowVisible, PostMessageW, SetForegroundWindow, SetWindowPlacement, SetWindowPos,
        ShowWindow, ShowWindowAsync, HWND_NOTOPMOST, HWND_TOPMOST, SC_RESTORE, SHOW_WINDOW_CMD,
        SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_RESTORE, SW_SHOW, SW_SHOWMAXIMIZED,
        SW_SHOWNORMAL, WINDOWPLACEMENT, WINDOWPLACEMENT_FLAGS, WM_SYSCOMMAND,
    };

    unsafe {
        let hwnd = HWND(identity.hwnd as *mut _);
        if !IsWindow(hwnd).as_bool() {
            remove_from_journal(journal_path, identity.hwnd);
            return Err("目标窗口已关闭，无法恢复".to_string());
        }

        // Strong identity verification to prevent PID/HWND reuse collisions
        let mut current_pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut current_pid));
        if current_pid != identity.pid {
            remove_from_journal(journal_path, identity.hwnd);
            return Err("窗口 PID 已变更，已拒绝恢复以避免误操作".to_string());
        }

        let mut class_buf = [0u16; 256];
        let class_len = GetClassNameW(hwnd, &mut class_buf);
        let current_class = String::from_utf16_lossy(&class_buf[..class_len as usize]);
        if current_class != identity.class_name {
            remove_from_journal(journal_path, identity.hwnd);
            return Err("窗口类名不匹配，已拒绝恢复".to_string());
        }

        if !identity.process_creation_time.is_empty() && identity.process_creation_time != "0" {
            if let Ok((cur_ctime, _)) = read_process_identity(current_pid) {
                let cur_str = cur_ctime.to_string();
                if cur_ctime != 0 && cur_str != identity.process_creation_time {
                    remove_from_journal(journal_path, identity.hwnd);
                    return Err("进程创建时间不匹配（PID 已复用），已拒绝恢复".to_string());
                }
            }
        }

        let restore_cmd = if identity.show_cmd == SW_SHOWMAXIMIZED.0 as u32 {
            SW_SHOWMAXIMIZED
        } else {
            SW_SHOWNORMAL
        };

        // 1. First make the hidden window visible again
        let _ = ShowWindow(hwnd, SW_SHOW);
        let _ = ShowWindow(hwnd, restore_cmd);

        // 2. Restore exact saved workspace rect & maximized/normal state
        let wp = WINDOWPLACEMENT {
            length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
            flags: WINDOWPLACEMENT_FLAGS(identity.flags),
            showCmd: restore_cmd.0 as u32,
            rcNormalPosition: RECT {
                left: identity.normal_position.x,
                top: identity.normal_position.y,
                right: identity.normal_position.x + identity.normal_position.width as i32,
                bottom: identity.normal_position.y + identity.normal_position.height as i32,
            },
            ..Default::default()
        };
        let _ = SetWindowPlacement(hwnd, &wp);

        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
            let _ = PostMessageW(hwnd, WM_SYSCOMMAND, WPARAM(SC_RESTORE as usize), LPARAM(0));
        }

        // Fallback via ShowWindowAsync if the target UI thread was busy
        if !IsWindowVisible(hwnd).as_bool() {
            let _ = ShowWindowAsync(hwnd, SW_SHOW);
            let _ = ShowWindowAsync(hwnd, SHOW_WINDOW_CMD(restore_cmd.0));
            let _ = PostMessageW(hwnd, WM_SYSCOMMAND, WPARAM(SC_RESTORE as usize), LPARAM(0));
        }

        // 3. Reliably raise above other windows (bypassing background focus lock)
        let _ = SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
        );
        let _ = SetWindowPos(
            hwnd,
            HWND_NOTOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
        );
        let _ = BringWindowToTop(hwnd);
        let _ = SetForegroundWindow(hwnd);

        remove_from_journal(journal_path, identity.hwnd);
        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
pub fn restore_stashed_window(
    _identity: &WindowIdentity,
    _journal_path: &Path,
) -> Result<(), String> {
    Ok(())
}

/// Live state of a previously stashed window on the OS desktop.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WindowLiveState {
    /// Window still exists with matching identity and remains hidden in the drawer.
    StillHidden,
    /// Window still exists with matching identity, but became visible on its own
    /// (e.g., via its own notification/tray popup).
    EscapedVisible,
    /// Window was closed, or its HWND/PID/class/process creation time no longer matches.
    ClosedOrChanged,
}

/// Inspect whether a stashed window is still hidden, escaped back to visible, or closed/reused.
#[cfg(target_os = "windows")]
pub fn inspect_window_live_state(identity: &WindowIdentity) -> WindowLiveState {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetWindowThreadProcessId, IsWindow, IsWindowVisible,
    };

    unsafe {
        let hwnd = HWND(identity.hwnd as *mut _);
        if hwnd.0.is_null() || !IsWindow(hwnd).as_bool() {
            return WindowLiveState::ClosedOrChanged;
        }

        let mut current_pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut current_pid));
        if current_pid == 0 || current_pid != identity.pid {
            return WindowLiveState::ClosedOrChanged;
        }

        let mut class_buf = [0u16; 256];
        let class_len = GetClassNameW(hwnd, &mut class_buf);
        let current_class = String::from_utf16_lossy(&class_buf[..class_len as usize]);
        if current_class != identity.class_name {
            return WindowLiveState::ClosedOrChanged;
        }

        if !identity.process_creation_time.is_empty() && identity.process_creation_time != "0" {
            if let Ok((cur_ctime, _)) = read_process_identity(current_pid) {
                if cur_ctime != 0 && cur_ctime.to_string() != identity.process_creation_time {
                    return WindowLiveState::ClosedOrChanged;
                }
            }
        }

        if IsWindowVisible(hwnd).as_bool() {
            WindowLiveState::EscapedVisible
        } else {
            WindowLiveState::StillHidden
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn inspect_window_live_state(_identity: &WindowIdentity) -> WindowLiveState {
    WindowLiveState::ClosedOrChanged
}

/// Gracefully close a stashed window via WM_CLOSE after strong identity verification.
/// Returns `Ok(true)` if the window is already gone or closed cleanly; returns `Ok(false)`
/// if the window stayed alive (e.g., showing an unsaved-changes dialog or minimizing to tray),
/// in which case it is made visible so it does not remain invisibly stuck.
#[cfg(target_os = "windows")]
pub fn close_stashed_window(
    identity: &WindowIdentity,
    journal_path: &Path,
) -> Result<bool, String> {
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        IsWindow, PostMessageW, SetForegroundWindow, ShowWindow, SW_SHOW, WM_CLOSE,
    };

    if inspect_window_live_state(identity) == WindowLiveState::ClosedOrChanged {
        remove_from_journal(journal_path, identity.hwnd);
        return Ok(true);
    }

    unsafe {
        let hwnd = HWND(identity.hwnd as *mut _);
        let _ = PostMessageW(hwnd, WM_CLOSE, WPARAM(0), LPARAM(0));
        std::thread::sleep(std::time::Duration::from_millis(180));

        let closed = !IsWindow(hwnd).as_bool();
        if !closed {
            // App may be showing a "Save changes?" prompt or intercepting close; reveal it so user isn't stuck.
            let _ = ShowWindow(hwnd, SW_SHOW);
            let _ = SetForegroundWindow(hwnd);
        }
        remove_from_journal(journal_path, identity.hwnd);
        Ok(closed)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn close_stashed_window(
    _identity: &WindowIdentity,
    _journal_path: &Path,
) -> Result<bool, String> {
    Ok(true)
}

/// Look up the authoritative WindowIdentity from the local recovery journal by HWND,
/// falling back to the provided identity if not found.
pub fn find_in_journal(journal_path: &Path, hwnd: isize) -> Option<WindowIdentity> {
    load_journal(journal_path)
        .into_iter()
        .find(|item| item.hwnd == hwnd)
}

pub(crate) fn remove_from_journal(journal_path: &Path, hwnd: isize) {
    let mut journal = load_journal(journal_path);
    journal.retain(|item| item.hwnd != hwnd);
    let _ = save_journal_atomic(journal_path, &journal);
}

/// Safety net: restore every hidden window recorded in the recovery journal.
pub fn restore_all_from_journal(journal_path: &Path) -> usize {
    let items = load_journal(journal_path);
    let mut restored = 0;
    for item in &items {
        if restore_stashed_window(item, journal_path).is_ok() {
            restored += 1;
        }
    }
    let _ = save_journal_atomic(journal_path, &[]);
    restored
}
