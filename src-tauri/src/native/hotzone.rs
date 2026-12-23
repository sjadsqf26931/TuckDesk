use std::collections::HashMap;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex, OnceLock,
};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

use crate::core::edge_fsm::EdgeSide;
use crate::core::guard::{should_silence, SilenceGuardConfig, SystemNotificationState};
use crate::native::coords::WorkspaceRectPx;
use crate::native::window_mgr::SavedPlacement;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MonitorRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl MonitorRect {
    pub fn width(self) -> i32 {
        (self.right - self.left).max(640)
    }

    pub fn height(self) -> i32 {
        (self.bottom - self.top).max(480)
    }

    pub fn contains(self, x: i32, y: i32) -> bool {
        x >= self.left && x < self.right && y >= self.top && y < self.bottom
    }
}

fn active_monitor_slot() -> &'static Mutex<Option<MonitorRect>> {
    static SLOT: OnceLock<Mutex<Option<MonitorRect>>> = OnceLock::new();
    SLOT.get_or_init(|| Mutex::new(None))
}

#[cfg(target_os = "windows")]
pub fn enumerate_monitors() -> Vec<MonitorRect> {
    use windows::Win32::Foundation::{BOOL, LPARAM, RECT};
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};

    unsafe extern "system" fn enum_cb(
        hmon: HMONITOR,
        _hdc: HDC,
        _lprc: *mut RECT,
        lparam: LPARAM,
    ) -> BOOL {
        let list = &mut *(lparam.0 as *mut Vec<MonitorRect>);
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetMonitorInfoW(hmon, &mut info).as_bool() {
            let r = info.rcMonitor;
            if r.right > r.left && r.bottom > r.top {
                list.push(MonitorRect {
                    left: r.left,
                    top: r.top,
                    right: r.right,
                    bottom: r.bottom,
                });
            }
        }
        BOOL(1)
    }

    let mut monitors = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(
            HDC::default(),
            None,
            Some(enum_cb),
            LPARAM(&mut monitors as *mut _ as isize),
        );
    }

    if monitors.is_empty() {
        let w = unsafe { GetSystemMetrics(SM_CXSCREEN) }.max(1280);
        let h = unsafe { GetSystemMetrics(SM_CYSCREEN) }.max(720);
        monitors.push(MonitorRect {
            left: 0,
            top: 0,
            right: w,
            bottom: h,
        });
    }
    monitors
}

#[cfg(not(target_os = "windows"))]
pub fn enumerate_monitors() -> Vec<MonitorRect> {
    vec![MonitorRect {
        left: 0,
        top: 0,
        right: 1920,
        bottom: 1080,
    }]
}

/// Returns true iff `mon`'s `side` edge is a true outer desktop boundary (no other monitor
/// sits beyond it on that side at the same vertical band).
/// Correctly handles 1-2, 2-1, 1/2, 2/1, 1-2-3, 3-2-1, and mixed-resolution L-shapes.
fn has_exposed_outer_edge(
    mon: MonitorRect,
    side: EdgeSide,
    all: &[MonitorRect],
    y_hint: Option<i32>,
) -> bool {
    for &other in all {
        if other == mon {
            continue;
        }
        let vertically_adjacent = match y_hint {
            Some(y) => y >= other.top && y < other.bottom,
            None => other.top < mon.bottom && other.bottom > mon.top,
        };
        if !vertically_adjacent {
            continue;
        }
        match side {
            EdgeSide::Right => {
                if other.left >= mon.right - 4 {
                    return false;
                }
            }
            EdgeSide::Left => {
                if other.right <= mon.left + 4 {
                    return false;
                }
            }
        }
    }
    true
}

#[cfg(target_os = "windows")]
fn current_cursor_pos() -> Option<(i32, i32)> {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
    let mut pt = POINT::default();
    if unsafe { GetCursorPos(&mut pt) }.is_ok() {
        Some((pt.x, pt.y))
    } else {
        None
    }
}

#[cfg(not(target_os = "windows"))]
fn current_cursor_pos() -> Option<(i32, i32)> {
    None
}

/// Picks the outermost monitor for `side`.
/// - In vertical stacks (1 above 2 / 2 above 1), both monitors have exposed outer edges,
///   so whichever monitor the cursor is currently on is selected.
/// - In horizontal chains (1-2, 2-1, 1-2-3, 3-2-1), always selects the globally leftmost
///   monitor for `Left` or globally rightmost monitor for `Right` (never an inner seam).
pub fn resolve_drawer_monitor(side: EdgeSide, cursor: Option<(i32, i32)>) -> MonitorRect {
    let all = enumerate_monitors();

    if let Some((cx, cy)) = cursor {
        if let Some(&cur) = all.iter().find(|m| m.contains(cx, cy)) {
            if has_exposed_outer_edge(cur, side, &all, Some(cy)) {
                return cur;
            }
        }
    }

    match side {
        EdgeSide::Right => all
            .iter()
            .copied()
            .max_by_key(|m| (m.right, -m.top.abs()))
            .unwrap(),
        EdgeSide::Left => all
            .iter()
            .copied()
            .min_by_key(|m| (m.left, m.top.abs()))
            .unwrap(),
    }
}

#[cfg(target_os = "windows")]
pub fn query_system_notification_state() -> SystemNotificationState {
    use windows::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_ACCEPTS_NOTIFICATIONS, QUNS_BUSY,
        QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
    };

    unsafe {
        match SHQueryUserNotificationState() {
            Ok(state) if state == QUNS_RUNNING_D3D_FULL_SCREEN => {
                SystemNotificationState::RunningD3dFullScreen
            }
            Ok(state) if state == QUNS_BUSY => SystemNotificationState::Busy,
            Ok(state) if state == QUNS_PRESENTATION_MODE => {
                SystemNotificationState::PresentationMode
            }
            Ok(state) if state == QUNS_ACCEPTS_NOTIFICATIONS => {
                SystemNotificationState::AcceptsNotifications
            }
            _ => SystemNotificationState::Unknown,
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn query_system_notification_state() -> SystemNotificationState {
    SystemNotificationState::AcceptsNotifications
}

/// Detects borderless fullscreen games/videos on the target monitor.
#[cfg(target_os = "windows")]
fn is_foreground_borderless_fullscreen(mon: MonitorRect) -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId,
    };

    unsafe {
        let fg = GetForegroundWindow();
        if fg.is_invalid() {
            return false;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(fg, Some(&mut pid));
        if pid == std::process::id() {
            return false;
        }

        let mut class_buf = [0u16; 128];
        let len = GetClassNameW(fg, &mut class_buf);
        let cls = String::from_utf16_lossy(&class_buf[..len as usize]);
        if matches!(
            cls.as_str(),
            "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
        ) {
            return false;
        }

        let mut rect = RECT::default();
        if GetWindowRect(fg, &mut rect).is_err() {
            return false;
        }
        rect.left <= mon.left
            && rect.top <= mon.top
            && rect.right >= mon.right
            && rect.bottom >= mon.bottom
    }
}

#[derive(Debug, Clone, Copy)]
pub struct DrawerGeometry {
    pub screen_x: i32,
    pub screen_y: i32,
    pub screen_w: i32,
    pub screen_h: i32,
    pub drawer_w: i32,
    pub open_x: i32,
    pub closed_x: i32,
}

pub const MIN_DRAWER_RATIO: f64 = 1.0 / 3.0;
pub const MAX_DRAWER_RATIO: f64 = 2.0 / 3.0;

#[derive(Debug, Clone)]
pub enum EdgeDropAction {
    StashWindow(isize, Option<SavedPlacement>),
    UnpinSticker(String),
}

pub fn clamp_drawer_ratio(ratio: f64) -> f64 {
    if !ratio.is_finite() {
        return MIN_DRAWER_RATIO;
    }
    ratio.clamp(MIN_DRAWER_RATIO, MAX_DRAWER_RATIO)
}

pub fn compute_drawer_geometry_for_monitor(
    mon: MonitorRect,
    side: EdgeSide,
    width_ratio: f64,
) -> DrawerGeometry {
    let screen_w = mon.width();
    let screen_h = mon.height();
    let clamped = clamp_drawer_ratio(width_ratio);
    let drawer_w = (screen_w as f64 * clamped).round() as i32;

    let (open_x, closed_x) = match side {
        EdgeSide::Left => (mon.left, mon.left - drawer_w - 4),
        EdgeSide::Right => (mon.right - drawer_w, mon.right + 4),
    };

    DrawerGeometry {
        screen_x: mon.left,
        screen_y: mon.top,
        screen_w,
        screen_h,
        drawer_w,
        open_x,
        closed_x,
    }
}

/// Resize the open drawer live to follow the physical cursor while pulling the exterior knob.
/// Returns the new clamped width ratio in [1/3, 2/3].
#[cfg(target_os = "windows")]
pub fn resize_drawer_to_cursor(app: &AppHandle, side: EdgeSide) -> Option<f64> {
    use windows::Win32::Foundation::{HWND, POINT};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetCursorPos, SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW,
    };

    let win = app.get_webview_window("drawer")?;
    let raw_hwnd = win.hwnd().ok()?;
    let hwnd = HWND(raw_hwnd.0);

    let mut pt = POINT::default();
    if unsafe { GetCursorPos(&mut pt) }.is_err() {
        return None;
    }

    let mon = active_monitor_slot()
        .lock()
        .ok()
        .and_then(|s| *s)
        .unwrap_or_else(|| resolve_drawer_monitor(side, Some((pt.x, pt.y))));

    let screen_w = mon.width();
    let screen_h = mon.height();

    // Offset by ~12px so the exterior knob stays centered directly under the pointer
    let desired_w = match side {
        EdgeSide::Right => (mon.right - pt.x + 12) as f64,
        EdgeSide::Left => (pt.x - mon.left + 12) as f64,
    };
    let ratio = clamp_drawer_ratio(desired_w / screen_w as f64);
    let drawer_w = (screen_w as f64 * ratio).round() as i32;
    let open_x = match side {
        EdgeSide::Left => mon.left,
        EdgeSide::Right => mon.right - drawer_w,
    };

    unsafe {
        let _ = SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            open_x,
            mon.top,
            drawer_w,
            screen_h,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
    }

    Some(ratio)
}

#[cfg(not(target_os = "windows"))]
pub fn resize_drawer_to_cursor(_app: &AppHandle, _side: EdgeSide) -> Option<f64> {
    None
}

/// Smoothly slide the drawer HWND in or out from the outermost screen edge using Win32 SetWindowPos.
#[cfg(target_os = "windows")]
pub fn slide_drawer_window(
    app: &AppHandle,
    side: EdgeSide,
    width_ratio: f64,
    open: bool,
    instant: bool,
) {
    use windows::Win32::Foundation::{HWND, RECT};
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_DONOTROUND,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowRect, IsWindowVisible, SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW,
    };

    let Some(win) = app.get_webview_window("drawer") else {
        return;
    };
    let Ok(raw_hwnd) = win.hwnd() else {
        return;
    };
    let hwnd = HWND(raw_hwnd.0);

    // Strip Windows 11 automatic DWM border stroke & rounded corner mask around transparent regions
    unsafe {
        let corner = DWMWCP_DONOTROUND;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner as *const _ as *const _,
            std::mem::size_of_val(&corner) as u32,
        );
        let no_border: u32 = 0xFFFFFFFE;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &no_border as *const _ as *const _,
            std::mem::size_of_val(&no_border) as u32,
        );
    }

    let mon = if open || instant {
        let target = resolve_drawer_monitor(side, current_cursor_pos());
        if let Ok(mut slot) = active_monitor_slot().lock() {
            *slot = Some(target);
        }
        target
    } else {
        active_monitor_slot()
            .lock()
            .ok()
            .and_then(|s| *s)
            .unwrap_or_else(|| resolve_drawer_monitor(side, current_cursor_pos()))
    };

    let geo = compute_drawer_geometry_for_monitor(mon, side, width_ratio);

    let (mut start_x, target_x) = if open {
        (geo.closed_x, geo.open_x)
    } else {
        (geo.open_x, geo.closed_x)
    };

    let mut already_peeking = false;
    if open && !instant {
        unsafe {
            if IsWindowVisible(hwnd).as_bool() {
                let mut cur_rect = RECT::default();
                if GetWindowRect(hwnd, &mut cur_rect).is_ok() {
                    let lo = geo.closed_x.min(geo.open_x);
                    let hi = geo.closed_x.max(geo.open_x);
                    if cur_rect.left > lo && cur_rect.left < hi {
                        start_x = cur_rect.left;
                        already_peeking = true;
                    }
                }
            }
        }
    }

    if open && !already_peeking {
        // Place cleanly off-screen BEFORE showing to prevent any 1-frame flash at old position
        unsafe {
            let _ = SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                start_x,
                geo.screen_y,
                geo.drawer_w,
                geo.screen_h,
                SWP_NOACTIVATE,
            );
        }
        let _ = win.show();
    }

    if instant {
        unsafe {
            let _ = SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                target_x,
                geo.screen_y,
                geo.drawer_w,
                geo.screen_h,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
        if !open {
            let _ = win.hide();
        }
        return;
    }

    let duration = Duration::from_millis(160);
    let started = Instant::now();
    loop {
        let elapsed = started.elapsed();
        let t = (elapsed.as_secs_f64() / duration.as_secs_f64()).min(1.0);
        let eased = if open {
            1.0 - (1.0 - t).powi(3)
        } else {
            t * t * t
        };
        let cur_x = (start_x as f64 + (target_x - start_x) as f64 * eased).round() as i32;
        unsafe {
            let _ = SetWindowPos(
                hwnd,
                HWND_TOPMOST,
                cur_x,
                geo.screen_y,
                geo.drawer_w,
                geo.screen_h,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }
        if t >= 1.0 {
            break;
        }
        thread::sleep(Duration::from_millis(8));
    }

    if open {
        let _ = win.set_focus();
    } else {
        let _ = win.hide();
    }
}

#[cfg(not(target_os = "windows"))]
pub fn slide_drawer_window(
    _app: &AppHandle,
    _side: EdgeSide,
    _width_ratio: f64,
    _open: bool,
    _instant: bool,
) {
}

#[derive(Debug, Clone, Copy)]
pub struct BeaconRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl BeaconRect {
    pub fn contains_padded(self, x: i32, y: i32, pad: i32) -> bool {
        x >= self.left - pad
            && x <= self.right + pad
            && y >= self.top - pad
            && y <= self.bottom + pad
    }
}

#[derive(Debug, Clone, serde::Serialize)]
struct BeaconStatePayload {
    visible: bool,
    side: EdgeSide,
    hovered: bool,
    target_kind: &'static str,
}

/// Shows the floating dynamic stash beacon inset from the screen outer edge (avoiding Windows
/// Aero Snap half-screen zones) without stealing focus from the window currently being dragged.
#[cfg(target_os = "windows")]
pub fn show_stash_beacon(
    app: &AppHandle,
    side: EdgeSide,
    mon: MonitorRect,
    anchor_y: i32,
    target_kind: &'static str,
    flush_to_edge: bool,
) -> Option<BeaconRect> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_DONOTROUND,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW,
    };

    let win = app.get_webview_window("stash-beacon")?;
    let raw_hwnd = win.hwnd().ok()?;
    let hwnd = HWND(raw_hwnd.0);

    unsafe {
        let corner = DWMWCP_DONOTROUND;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner as *const _ as *const _,
            std::mem::size_of_val(&corner) as u32,
        );
        let no_border: u32 = 0xFFFFFFFE;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &no_border as *const _ as *const _,
            std::mem::size_of_val(&no_border) as u32,
        );
    }

    let scale = win.scale_factor().unwrap_or(1.0).clamp(1.0, 3.0);
    let beacon_w = (132.0 * scale).round() as i32;
    let beacon_h = (184.0 * scale).round() as i32;
    // Keep a safe 26 DIP inset for window/sticker drags (avoids Windows Aero Snap),
    // but flush to the screen edge (0 inset) for web/file drags so the beacon appears
    // directly under the cursor at the edge.
    let edge_inset = if flush_to_edge {
        0
    } else {
        (26.0 * scale).round() as i32
    };

    let x = match side {
        EdgeSide::Right => mon.right - edge_inset - beacon_w,
        EdgeSide::Left => mon.left + edge_inset,
    };
    let min_y = mon.top + (84.0 * scale).round() as i32;
    let max_y = (mon.bottom - beacon_h - (84.0 * scale).round() as i32).max(min_y);
    let y = (anchor_y - beacon_h / 2).clamp(min_y, max_y);

    let _ = app.emit(
        "sidetray://beacon-state",
        BeaconStatePayload {
            visible: true,
            side,
            hovered: false,
            target_kind,
        },
    );

    unsafe {
        let _ = SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            x,
            y,
            beacon_w,
            beacon_h,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
    }

    Some(BeaconRect {
        left: x,
        top: y,
        right: x + beacon_w,
        bottom: y + beacon_h,
    })
}

#[cfg(not(target_os = "windows"))]
pub fn show_stash_beacon(
    _app: &AppHandle,
    _side: EdgeSide,
    _mon: MonitorRect,
    _anchor_y: i32,
    _target_kind: &'static str,
    _flush_to_edge: bool,
) -> Option<BeaconRect> {
    None
}

#[cfg(target_os = "windows")]
pub fn hide_stash_beacon(app: &AppHandle, side: EdgeSide) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};

    let _ = app.emit(
        "sidetray://beacon-state",
        BeaconStatePayload {
            visible: false,
            side,
            hovered: false,
            target_kind: "window",
        },
    );
    if let Some(win) = app.get_webview_window("stash-beacon") {
        if let Ok(raw) = win.hwnd() {
            unsafe {
                let _ = ShowWindow(HWND(raw.0), SW_HIDE);
            }
        }
        let _ = win.hide();
    }
}

#[cfg(not(target_os = "windows"))]
pub fn hide_stash_beacon(app: &AppHandle, side: EdgeSide) {
    let _ = app.emit(
        "sidetray://beacon-state",
        BeaconStatePayload {
            visible: false,
            side,
            hovered: false,
            target_kind: "window",
        },
    );
    if let Some(win) = app.get_webview_window("stash-beacon") {
        let _ = win.hide();
    }
}

#[cfg(target_os = "windows")]
fn is_stash_beacon_visible(app: &AppHandle) -> bool {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::IsWindowVisible;

    let Some(win) = app.get_webview_window("stash-beacon") else {
        return false;
    };
    let Ok(raw) = win.hwnd() else {
        return false;
    };
    unsafe { IsWindowVisible(HWND(raw.0)).as_bool() }
}

#[cfg(target_os = "windows")]
#[derive(Debug, Clone)]
enum DraggedTarget {
    ThirdPartyWindow(isize),
    OwnSticker(String),
    FileDrag,
    WebDrag,
}

#[cfg(target_os = "windows")]
impl DraggedTarget {
    fn kind_str(&self) -> &'static str {
        match self {
            DraggedTarget::ThirdPartyWindow(_) => "window",
            DraggedTarget::OwnSticker(_) => "sticker",
            DraggedTarget::FileDrag => "file",
            DraggedTarget::WebDrag => "web",
        }
    }
}

#[cfg(target_os = "windows")]
fn query_foreground_window_placement() -> Option<(isize, SavedPlacement)> {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowPlacement, WINDOWPLACEMENT,
    };

    unsafe {
        let fg = GetForegroundWindow();
        if fg.is_invalid() {
            return None;
        }
        let mut wp = WINDOWPLACEMENT {
            length: std::mem::size_of::<WINDOWPLACEMENT>() as u32,
            ..Default::default()
        };
        if GetWindowPlacement(fg, &mut wp).is_err() {
            return None;
        }
        Some((
            fg.0 as isize,
            SavedPlacement {
                normal_position: WorkspaceRectPx {
                    x: wp.rcNormalPosition.left,
                    y: wp.rcNormalPosition.top,
                    width: (wp.rcNormalPosition.right - wp.rcNormalPosition.left).max(1) as u32,
                    height: (wp.rcNormalPosition.bottom - wp.rcNormalPosition.top).max(1) as u32,
                },
                show_cmd: wp.showCmd,
                flags: wp.flags.0,
            },
        ))
    }
}

#[cfg(target_os = "windows")]
fn query_foreground_window_rect() -> Option<(isize, i32, i32, i32, i32)> {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowRect};

    unsafe {
        let fg = GetForegroundWindow();
        if fg.is_invalid() {
            return None;
        }
        let mut rect = RECT::default();
        if GetWindowRect(fg, &mut rect).is_err() {
            return None;
        }
        Some((
            fg.0 as isize,
            rect.left,
            rect.top,
            rect.right - rect.left,
            rect.bottom - rect.top,
        ))
    }
}

/// Returns true iff Windows Shell is currently displaying a live OLE drag-image window
/// (`SysDragImage`), which exists ONLY during an actual file/icon drag and NEVER during
/// rubber-band marquee selection in Explorer or on the desktop.
#[cfg(target_os = "windows")]
fn is_shell_file_drag_active() -> bool {
    use windows::core::w;
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, IsWindowVisible};

    unsafe {
        if let Ok(hwnd) = FindWindowW(w!("SysDragImage"), None) {
            if !hwnd.0.is_null() && IsWindowVisible(hwnd).as_bool() {
                return true;
            }
        }
        false
    }
}

#[cfg(target_os = "windows")]
fn detect_dragged_target(
    app: &AppHandle,
    pt: (i32, i32),
    drag_start_pt: Option<(i32, i32)>,
    fg_start_rect: Option<(isize, i32, i32, i32, i32)>,
    fg_prev_rect: Option<(isize, i32, i32, i32, i32)>,
) -> Option<DraggedTarget> {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetGUIThreadInfo, GetWindowRect,
        GetWindowThreadProcessId, GUITHREADINFO, GUI_INMOVESIZE,
    };

    unsafe {
        let moved_dist = drag_start_pt
            .map(|(sx, sy)| (pt.0 - sx).abs().max((pt.1 - sy).abs()))
            .unwrap_or(0);

        // 1. Real file/desktop-icon drag (SysDragImage is only visible during genuine OLE file drags,
        //    never during marquee box selection or in-app dragging).
        if moved_dist >= 16 && is_shell_file_drag_active() {
            return Some(DraggedTarget::FileDrag);
        }

        let fg = GetForegroundWindow();
        if fg.is_invalid() {
            return None;
        }

        let fg_hwnd = fg.0 as isize;
        let mut fg_pid = 0u32;
        let fg_tid = GetWindowThreadProcessId(fg, Some(&mut fg_pid));

        let mut class_buf = [0u16; 128];
        let class_len = GetClassNameW(fg, &mut class_buf);
        let fg_class = String::from_utf16_lossy(&class_buf[..class_len as usize]);

        let cur_rect = {
            let mut r = RECT::default();
            if GetWindowRect(fg, &mut r).is_ok() {
                Some((fg_hwnd, r.left, r.top, r.right - r.left, r.bottom - r.top))
            } else {
                None
            }
        };

        let size_unchanged_from_prev = match (cur_rect, fg_prev_rect) {
            (Some((h1, _, _, w1, h_1)), Some((h2, _, _, w2, h_2))) if h1 == h2 => {
                w1 == w2 && h_1 == h_2
            }
            _ => true,
        };

        let in_movesize = if fg_tid != 0 {
            let mut info = GUITHREADINFO {
                cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
                ..Default::default()
            };
            GetGUIThreadInfo(fg_tid, &mut info).is_ok()
                && (info.flags.0 & GUI_INMOVESIZE.0) != 0
                && size_unchanged_from_prev
        } else {
            false
        };

        // Require the window's own (left, top) to have genuinely translated while keeping the same size
        // (rules out in-app drags, marquee selection, scrollbars, and window resizing).
        let win_moved = match (cur_rect, fg_start_rect) {
            (Some((h1, l1, t1, w1, h_1)), Some((h2, l2, t2, w2, h_2))) if h1 == h2 => {
                let dl = (l1 - l2).abs();
                let dt = (t1 - t2).abs();
                (dl >= 10 || dt >= 10) && w1 == w2 && h_1 == h_2
            }
            _ => false,
        };

        // Also handle dragging a maximized window down from the top bar: once restored to
        // normal size, it translates frame-to-frame with unchanged size inside GUI_INMOVESIZE.
        let win_moving_step = match (cur_rect, fg_prev_rect) {
            (Some((h1, l1, t1, w1, h_1)), Some((h2, l2, t2, w2, h_2))) if h1 == h2 => {
                (l1 != l2 || t1 != t2) && w1 == w2 && h_1 == h_2
            }
            _ => false,
        };

        if fg_pid == std::process::id() {
            // Check if user is dragging one of our own desktop sticky notes / screenshots
            if moved_dist >= 12 && (win_moved || (in_movesize && win_moving_step)) {
                for (label, win) in app.webview_windows() {
                    if label.starts_with("sticker-canvas-") {
                        if let Ok(raw) = win.hwnd() {
                            if raw.0 == fg.0 {
                                if let Ok(url) = win.url() {
                                    if let Some((_, card_id)) =
                                        url.query_pairs().find(|(k, _)| k == "cardId")
                                    {
                                        return Some(DraggedTarget::OwnSticker(
                                            card_id.into_owned(),
                                        ));
                                    }
                                }
                            }
                        }
                    }
                }
            }
            // Foreground is the drawer itself, beacon, capture overlay, or a non-dragging sticker
            return None;
        }

        let is_shell_or_desktop = matches!(
            fg_class.as_str(),
            "Progman"
                | "WorkerW"
                | "Shell_TrayWnd"
                | "Shell_SecondaryTrayWnd"
                | "NotifyIconOverflowWindow"
                | "Windows.UI.Core.CoreWindow"
        );

        // Only trigger for a real window move: left mouse held + pointer moved >= 14px +
        // the window itself is genuinely translating (rules out all in-app drags & marquee selection).
        if !is_shell_or_desktop
            && moved_dist >= 14
            && (win_moved || (in_movesize && win_moving_step))
        {
            return Some(DraggedTarget::ThirdPartyWindow(fg_hwnd));
        }

        None
    }
}

/// Detects dragging web images / links / text from a browser (or non-Explorer app) to the
/// docked outer screen edge (within 28px of the outer edge, started > 64px inside).
/// Never triggers on Explorer/desktop marquee selection or in-app dragging away from the edge.
#[cfg(target_os = "windows")]
fn detect_edge_web_drag(
    pt: (i32, i32),
    drag_start_pt: Option<(i32, i32)>,
    side: EdgeSide,
    all_monitors: &[MonitorRect],
) -> bool {
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetWindowThreadProcessId,
    };

    let Some((sx, sy)) = drag_start_pt else {
        return false;
    };
    if (pt.0 - sx).abs().max((pt.1 - sy).abs()) < 48 {
        return false;
    }

    let Some(&mon) = all_monitors.iter().find(|m| m.contains(pt.0, pt.1)) else {
        return false;
    };
    if !has_exposed_outer_edge(mon, side, all_monitors, Some(pt.1)) {
        return false;
    }

    let near_outer_edge = match side {
        EdgeSide::Right => pt.0 >= mon.right - 40 && sx < mon.right - 64,
        EdgeSide::Left => pt.0 <= mon.left + 40 && sx > mon.left + 64,
    };
    if !near_outer_edge {
        return false;
    }

    unsafe {
        let fg = GetForegroundWindow();
        if fg.is_invalid() {
            return false;
        }
        let mut fg_pid = 0u32;
        GetWindowThreadProcessId(fg, Some(&mut fg_pid));
        if fg_pid == std::process::id() {
            return false;
        }
        let mut class_buf = [0u16; 128];
        let class_len = GetClassNameW(fg, &mut class_buf);
        let fg_class = String::from_utf16_lossy(&class_buf[..class_len as usize]);
        // Exclude desktop, taskbar, and Explorer (handled strictly by SysDragImage above)
        !matches!(
            fg_class.as_str(),
            "Progman"
                | "WorkerW"
                | "CabinetWClass"
                | "ExploreWClass"
                | "Shell_TrayWnd"
                | "Shell_SecondaryTrayWnd"
                | "NotifyIconOverflowWindow"
                | "Windows.UI.Core.CoreWindow"
        )
    }
}

/// Background zero-hook multi-monitor double-bump + 1/16 edge-peek drag detector (~16ms polling).
/// Dynamically detects true outer screen boundaries across any display arrangement
/// (1-2, 2-1, 1/2, 2/1, 1-2-3, 3-2-1, mixed DPI) and never triggers on inner seams.
pub struct EdgeBumpController {
    pub is_open: Arc<AtomicBool>,
    pub side: Arc<Mutex<EdgeSide>>,
    pub width_ratio: Arc<Mutex<f64>>,
    pub guard: Arc<Mutex<SilenceGuardConfig>>,
    pub is_dragging_card: Arc<AtomicBool>,
}

impl EdgeBumpController {
    pub fn spawn<F>(
        app: AppHandle,
        side: Arc<Mutex<EdgeSide>>,
        width_ratio: Arc<Mutex<f64>>,
        guard: Arc<Mutex<SilenceGuardConfig>>,
        is_open: Arc<AtomicBool>,
        is_dragging_card: Arc<AtomicBool>,
        ghost_stickers: Arc<Mutex<HashMap<String, isize>>>,
        on_edge_drop: F,
    ) -> Self
    where
        F: Fn(&AppHandle, EdgeDropAction) + Send + Sync + 'static,
    {
        let ctrl = Self {
            is_open: is_open.clone(),
            side: side.clone(),
            width_ratio: width_ratio.clone(),
            guard: guard.clone(),
            is_dragging_card: is_dragging_card.clone(),
        };

        let on_edge_drop = Arc::new(on_edge_drop);

        #[cfg(target_os = "windows")]
        thread::spawn(move || {
            use windows::Win32::Foundation::{HWND, POINT, RECT};
            use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
            use windows::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetWindowRect};

            const REQUIRED_BUMPS: u8 = 2;
            const BUMP_WINDOW_MS: u64 = 550;
            const REBOUND_PX: i32 = 10;
            const TOP_DEADZONE_PX: i32 = 56;
            const BOTTOM_DEADZONE_PX: i32 = 48;
            const GHOST_DBLCLICK_MS: u64 = 420;
            const GHOST_DBLCLICK_RADIUS_PX: i32 = 12;

            let mut prev_x: Option<i32> = None;
            let mut prev_left_down = false;
            let mut prev_ghost_lbutton = false;
            let mut last_ghost_click: Option<(String, Instant, i32, i32)> = None;
            let mut armed = true;
            let mut bump_count: u8 = 0;
            let mut last_bump_at: Option<Instant> = None;
            let mut leave_since: Option<Instant> = None;
            let mut cooldown_until: Option<Instant> = None;

            // Floating stash-beacon drag state (replaces 1s edge-dwell to avoid Windows Aero Snap)
            let mut beacon_rect: Option<BeaconRect> = None;
            let mut beacon_hovered = false;
            let mut file_drop_hide_deadline: Option<Instant> = None;
            let mut drawer_file_overlay_shown = false;
            let mut dragged_target: Option<DraggedTarget> = None;
            let mut drag_start_pt: Option<(i32, i32)> = None;
            let mut fg_start_rect: Option<(isize, i32, i32, i32, i32)> = None;
            let mut fg_start_placement: Option<(isize, SavedPlacement)> = None;
            let mut fg_prev_rect: Option<(isize, i32, i32, i32, i32)> = None;

            loop {
                thread::sleep(Duration::from_millis(16));

                let mut pt = POINT::default();
                if unsafe { GetCursorPos(&mut pt) }.is_err() {
                    continue;
                }

                // Zero-hook double-click wake detector for click-through ghost desktop notes
                let ghost_lbutton =
                    (unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) } as u16 & 0x8000) != 0;
                if ghost_lbutton && !prev_ghost_lbutton {
                    let snapshot: Vec<(String, isize)> = ghost_stickers
                        .lock()
                        .map(|m| m.iter().map(|(k, &v)| (k.clone(), v)).collect())
                        .unwrap_or_default();

                    if !snapshot.is_empty() {
                        let mut hit_card: Option<String> = None;
                        for (card_id, raw_hwnd) in snapshot {
                            let mut r = RECT::default();
                            if unsafe { GetWindowRect(HWND(raw_hwnd as *mut _), &mut r) }.is_ok()
                                && pt.x >= r.left
                                && pt.x <= r.right
                                && pt.y >= r.top
                                && pt.y <= r.bottom
                            {
                                hit_card = Some(card_id);
                                break;
                            }
                        }

                        if let Some(cid) = hit_card {
                            let is_dbl = last_ghost_click.as_ref().is_some_and(
                                |(prev_id, prev_at, px, py)| {
                                    prev_id == &cid
                                        && prev_at.elapsed()
                                            <= Duration::from_millis(GHOST_DBLCLICK_MS)
                                        && (pt.x - *px).abs() <= GHOST_DBLCLICK_RADIUS_PX
                                        && (pt.y - *py).abs() <= GHOST_DBLCLICK_RADIUS_PX
                                },
                            );

                            if is_dbl {
                                last_ghost_click = None;
                                if let Ok(mut map) = ghost_stickers.lock() {
                                    map.remove(&cid);
                                }
                                let safe_id: String = cid
                                    .chars()
                                    .map(|c| {
                                        if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                                            c
                                        } else {
                                            '_'
                                        }
                                    })
                                    .collect();
                                let label = format!("sticker-canvas-{safe_id}");
                                if let Some(win) = app.get_webview_window(&label) {
                                    let _ = win.set_ignore_cursor_events(false);
                                    let _ = win.set_focus();
                                }
                                let _ = app.emit("sidetray://sticker-wake", cid);
                            } else {
                                last_ghost_click = Some((cid, Instant::now(), pt.x, pt.y));
                            }
                        } else {
                            last_ghost_click = None;
                        }
                    }
                }
                prev_ghost_lbutton = ghost_lbutton;

                let cur_side = side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
                let cur_ratio = width_ratio
                    .lock()
                    .map(|r| *r)
                    .unwrap_or(MIN_DRAWER_RATIO);
                let currently_open = is_open.load(Ordering::SeqCst);

                let vx = prev_x.map(|px| pt.x - px).unwrap_or(0);
                prev_x = Some(pt.x);

                if !currently_open {
                    if drawer_file_overlay_shown {
                        drawer_file_overlay_shown = false;
                        crate::set_drawer_file_drop_overlay(&app, false);
                    }
                    let left_down =
                        (unsafe { GetAsyncKeyState(VK_LBUTTON.0 as i32) } as u16 & 0x8000) != 0;
                    let just_pressed = left_down && !prev_left_down;
                    prev_left_down = left_down;

                    let all_monitors = enumerate_monitors();

                    if just_pressed {
                        drag_start_pt = Some((pt.x, pt.y));
                        fg_start_rect = query_foreground_window_rect();
                        fg_start_placement = query_foreground_window_placement();
                        fg_prev_rect = fg_start_rect;
                    } else if left_down {
                        if let Some(cur_fg) = query_foreground_window_rect() {
                            if fg_start_rect.map(|r| r.0) != Some(cur_fg.0) {
                                fg_start_rect = Some(cur_fg);
                                fg_start_placement = query_foreground_window_placement();
                                fg_prev_rect = Some(cur_fg);
                            }
                        }
                    } else if beacon_rect.is_none() {
                        drag_start_pt = None;
                        fg_start_rect = None;
                        fg_start_placement = None;
                        fg_prev_rect = None;
                        dragged_target = None;
                    }

                    // Hard failsafe: if left mouse button is NOT held and we are not in the brief
                    // post-file-drop feedback window, guarantee the beacon window is hidden.
                    if let Some(deadline) = file_drop_hide_deadline {
                        if Instant::now() >= deadline {
                            file_drop_hide_deadline = None;
                            hide_stash_beacon(&app, cur_side);
                        }
                    } else if !left_down && beacon_rect.is_none() && is_stash_beacon_visible(&app) {
                        hide_stash_beacon(&app, cur_side);
                    }

                    // --- A. Active floating stash-beacon state ---
                    if let Some(rect) = beacon_rect {
                        let hovered = rect.contains_padded(pt.x, pt.y, 12);
                        let target_kind = dragged_target
                            .as_ref()
                            .map(|t| t.kind_str())
                            .unwrap_or("window");

                        if !left_down {
                            beacon_rect = None;
                            beacon_hovered = false;
                            drag_start_pt = None;
                            fg_start_rect = None;
                            let saved_pre_drag = fg_start_placement.take();
                            fg_prev_rect = None;
                            let target = dragged_target.take();

                            if hovered {
                                match target {
                                    Some(DraggedTarget::ThirdPartyWindow(hwnd)) => {
                                        file_drop_hide_deadline = None;
                                        hide_stash_beacon(&app, cur_side);
                                        // Allow Windows to exit the modal move-size loop cleanly
                                        thread::sleep(Duration::from_millis(55));
                                        let pre_drag = saved_pre_drag
                                            .filter(|(h, _)| *h == hwnd)
                                            .map(|(_, p)| p);
                                        let cb = on_edge_drop.clone();
                                        let h = app.clone();
                                        thread::spawn(move || {
                                            cb(&h, EdgeDropAction::StashWindow(hwnd, pre_drag));
                                        });
                                    }
                                    Some(DraggedTarget::OwnSticker(card_id)) => {
                                        file_drop_hide_deadline = None;
                                        hide_stash_beacon(&app, cur_side);
                                        let cb = on_edge_drop.clone();
                                        let h = app.clone();
                                        thread::spawn(move || {
                                            cb(&h, EdgeDropAction::UnpinSticker(card_id));
                                        });
                                    }
                                    Some(DraggedTarget::FileDrag)
                                    | Some(DraggedTarget::WebDrag)
                                    | None => {
                                        // Give the beacon WebView's native OLE / HTML5 drop event
                                        // a brief window to receive dropped items & flash feedback,
                                        // then forcibly hide on deadline in the main poll loop.
                                        file_drop_hide_deadline =
                                            Some(Instant::now() + Duration::from_millis(380));
                                    }
                                }
                            } else {
                                file_drop_hide_deadline = None;
                                hide_stash_beacon(&app, cur_side);
                            }
                            cooldown_until = Some(Instant::now() + Duration::from_millis(320));
                        } else {
                            // Keep updating hover highlight while dragging
                            if hovered != beacon_hovered {
                                beacon_hovered = hovered;
                                let _ = app.emit(
                                    "sidetray://beacon-state",
                                    BeaconStatePayload {
                                        visible: true,
                                        side: cur_side,
                                        hovered,
                                        target_kind,
                                    },
                                );
                            }
                            fg_prev_rect = query_foreground_window_rect();
                        }
                        continue;
                    }

                    if let Some(until) = cooldown_until {
                        if Instant::now() < until {
                            continue;
                        }
                    }

                    // --- B. Detect drag of window / sticker / file / edge web content -> show beacon ---
                    if left_down {
                        let detected = detect_dragged_target(
                            &app,
                            (pt.x, pt.y),
                            drag_start_pt,
                            fg_start_rect,
                            fg_prev_rect,
                        )
                        .or_else(|| {
                            if detect_edge_web_drag((pt.x, pt.y), drag_start_pt, cur_side, &all_monitors)
                            {
                                Some(DraggedTarget::WebDrag)
                            } else {
                                None
                            }
                        });
                        fg_prev_rect = query_foreground_window_rect();

                        if let Some(target) = detected {
                            let target_mon = resolve_drawer_monitor(cur_side, Some((pt.x, pt.y)));
                            let silenced = guard
                                .lock()
                                .map(|g| {
                                    should_silence(&g, query_system_notification_state(), None)
                                        || (g.respect_system_fullscreen
                                            && is_foreground_borderless_fullscreen(target_mon))
                                })
                                .unwrap_or(false);

                            if !silenced {
                                if let Ok(mut slot) = active_monitor_slot().lock() {
                                    *slot = Some(target_mon);
                                }
                                let kind_str = target.kind_str();
                                let flush_to_edge = matches!(
                                    target,
                                    DraggedTarget::WebDrag | DraggedTarget::FileDrag
                                );
                                if let Some(rect) = show_stash_beacon(
                                    &app,
                                    cur_side,
                                    target_mon,
                                    pt.y,
                                    kind_str,
                                    flush_to_edge,
                                ) {
                                    crate::schedule_drop_target_refresh(&app);
                                    beacon_rect = Some(rect);
                                    beacon_hovered = rect.contains_padded(pt.x, pt.y, 12);
                                    dragged_target = Some(target);
                                }
                            }
                        }
                        // Skip double-bump logic while left mouse button is held down
                        continue;
                    }

                    // Locate the monitor currently under the cursor and verify its docked edge is an outer edge
                    let Some(&mon) = all_monitors.iter().find(|m| m.contains(pt.x, pt.y)) else {
                        continue;
                    };
                    if !has_exposed_outer_edge(mon, cur_side, &all_monitors, Some(pt.y)) {
                        armed = true;
                        continue;
                    }

                    // Exclude top close-button zone and bottom taskbar zone for non-drag double-bump
                    let in_vertical_band =
                        pt.y >= mon.top + TOP_DEADZONE_PX && pt.y <= mon.bottom - BOTTOM_DEADZONE_PX;

                    // --- C. Standard double-bump edge open (when not dragging) ---
                    if let Some(last) = last_bump_at {
                        if last.elapsed() > Duration::from_millis(BUMP_WINDOW_MS) {
                            bump_count = 0;
                            last_bump_at = None;
                        }
                    }

                    let moved_away = match cur_side {
                        EdgeSide::Right => pt.x <= mon.right - REBOUND_PX,
                        EdgeSide::Left => pt.x >= mon.left + REBOUND_PX,
                    };
                    if moved_away {
                        armed = true;
                    }

                    if !in_vertical_band {
                        continue;
                    }

                    let hit_edge = match cur_side {
                        EdgeSide::Right => pt.x >= mon.right - 2 && vx >= 10,
                        EdgeSide::Left => pt.x <= mon.left + 2 && vx <= -10,
                    };

                    if armed && hit_edge {
                        armed = false;
                        bump_count = bump_count.saturating_add(1);
                        last_bump_at = Some(Instant::now());

                        if bump_count >= REQUIRED_BUMPS {
                            bump_count = 0;
                            last_bump_at = None;

                            let silenced = guard
                                .lock()
                                .map(|g| {
                                    should_silence(&g, query_system_notification_state(), None)
                                        || (g.respect_system_fullscreen
                                            && is_foreground_borderless_fullscreen(mon))
                                })
                                .unwrap_or(false);

                            if !silenced {
                                if let Ok(mut slot) = active_monitor_slot().lock() {
                                    *slot = Some(mon);
                                }
                                is_open.store(true, Ordering::SeqCst);
                                leave_since = None;
                                slide_drawer_window(&app, cur_side, cur_ratio, true, false);
                                let _ = app.emit("sidetray://drawer-visibility", true);
                            }
                        }
                    }
                } else {
                    if beacon_rect.is_some()
                        || file_drop_hide_deadline.is_some()
                        || is_stash_beacon_visible(&app)
                    {
                        beacon_rect = None;
                        beacon_hovered = false;
                        file_drop_hide_deadline = None;
                        hide_stash_beacon(&app, cur_side);
                    }
                    // When the drawer is open and Windows Shell is dragging local files
                    // (SysDragImage), temporarily raise the transparent native CF_HDROP overlay
                    // so dropped local files receive full absolute paths without interfering with
                    // HTML5 web-image/link drops or normal card clicks.
                    let want_file_overlay = is_shell_file_drag_active()
                        && !app
                            .state::<crate::AppState>()
                            .outbound_drag_active
                            .load(Ordering::SeqCst);
                    if want_file_overlay != drawer_file_overlay_shown {
                        drawer_file_overlay_shown = want_file_overlay;
                        crate::set_drawer_file_drop_overlay(&app, want_file_overlay);
                    }
                    prev_left_down = false;
                    dragged_target = None;
                    drag_start_pt = None;
                    fg_start_rect = None;
                    fg_start_placement = None;
                    fg_prev_rect = None;

                    let mon = active_monitor_slot()
                        .lock()
                        .ok()
                        .and_then(|s| *s)
                        .unwrap_or_else(|| resolve_drawer_monitor(cur_side, Some((pt.x, pt.y))));
                    let geo = compute_drawer_geometry_for_monitor(mon, cur_side, cur_ratio);

                    let inside_y = pt.y >= geo.screen_y && pt.y <= geo.screen_y + geo.screen_h;
                    let inside_x = match cur_side {
                        EdgeSide::Right => {
                            pt.x >= geo.open_x - 12 && pt.x <= geo.screen_x + geo.screen_w + 4
                        }
                        EdgeSide::Left => {
                            pt.x >= geo.screen_x - 4 && pt.x <= geo.screen_x + geo.drawer_w + 12
                        }
                    };
                    let inside_drawer = inside_x && inside_y;

                    if inside_drawer || is_dragging_card.load(Ordering::SeqCst) {
                        leave_since = None;
                    } else {
                        match leave_since {
                            None => leave_since = Some(Instant::now()),
                            Some(t) if t.elapsed() >= Duration::from_millis(320) => {
                                is_open.store(false, Ordering::SeqCst);
                                leave_since = None;
                                cooldown_until = Some(Instant::now() + Duration::from_millis(350));
                                slide_drawer_window(&app, cur_side, cur_ratio, false, false);
                                let _ = app.emit("sidetray://drawer-visibility", false);
                            }
                            _ => {}
                        }
                    }
                }
            }
        });

        ctrl
    }
}
