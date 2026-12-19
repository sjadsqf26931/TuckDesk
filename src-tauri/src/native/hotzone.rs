use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

use crate::core::edge_fsm::EdgeSide;
use crate::core::guard::{should_silence, SilenceGuardConfig, SystemNotificationState};

/// Query Windows notification/fullscreen status via SHQueryUserNotificationState.
#[cfg(target_os = "windows")]
pub fn query_system_notification_state() -> SystemNotificationState {
    use windows::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUNS_ACCEPTS_NOTIFICATIONS, QUNS_BUSY,
        QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
    };

    match unsafe { SHQueryUserNotificationState() } {
        Ok(state) if state == QUNS_RUNNING_D3D_FULL_SCREEN => {
            SystemNotificationState::RunningD3dFullScreen
        }
        Ok(state) if state == QUNS_BUSY => SystemNotificationState::Busy,
        Ok(state) if state == QUNS_PRESENTATION_MODE => SystemNotificationState::PresentationMode,
        Ok(state) if state == QUNS_ACCEPTS_NOTIFICATIONS => {
            SystemNotificationState::AcceptsNotifications
        }
        _ => SystemNotificationState::Unknown,
    }
}

#[cfg(not(target_os = "windows"))]
pub fn query_system_notification_state() -> SystemNotificationState {
    SystemNotificationState::AcceptsNotifications
}

/// Detect borderless fullscreen apps/games/videos whose window rect covers the entire screen,
/// excluding the desktop shell itself (Progman/WorkerW).
#[cfg(target_os = "windows")]
fn is_foreground_borderless_fullscreen(screen_w: i32, screen_h: i32) -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId,
    };

    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() {
            return false;
        }
        let mut pid: u32 = 0;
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
        rect.left <= 0 && rect.top <= 0 && rect.right >= screen_w && rect.bottom >= screen_h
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

pub fn clamp_drawer_ratio(ratio: f64) -> f64 {
    if !ratio.is_finite() {
        return MIN_DRAWER_RATIO;
    }
    ratio.clamp(MIN_DRAWER_RATIO, MAX_DRAWER_RATIO)
}

#[cfg(target_os = "windows")]
pub fn compute_primary_drawer_geometry(side: EdgeSide, width_ratio: f64) -> DrawerGeometry {
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};
    let screen_w = unsafe { GetSystemMetrics(SM_CXSCREEN) }.max(1280);
    let screen_h = unsafe { GetSystemMetrics(SM_CYSCREEN) }.max(720);
    let clamped = clamp_drawer_ratio(width_ratio);
    let drawer_w = (screen_w as f64 * clamped).round() as i32;

    let (open_x, closed_x) = match side {
        EdgeSide::Left => (0, -drawer_w - 4),
        EdgeSide::Right => (screen_w - drawer_w, screen_w + 4),
    };

    DrawerGeometry {
        screen_x: 0,
        screen_y: 0,
        screen_w,
        screen_h,
        drawer_w,
        open_x,
        closed_x,
    }
}

#[cfg(not(target_os = "windows"))]
pub fn compute_primary_drawer_geometry(side: EdgeSide, width_ratio: f64) -> DrawerGeometry {
    let screen_w = 1920;
    let screen_h = 1080;
    let drawer_w = (screen_w as f64 * clamp_drawer_ratio(width_ratio)).round() as i32;
    let (open_x, closed_x) = match side {
        EdgeSide::Left => (0, -drawer_w - 4),
        EdgeSide::Right => (screen_w - drawer_w, screen_w + 4),
    };
    DrawerGeometry {
        screen_x: 0,
        screen_y: 0,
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
        GetCursorPos, GetSystemMetrics, SetWindowPos, HWND_TOPMOST, SM_CXSCREEN, SM_CYSCREEN,
        SWP_NOACTIVATE, SWP_SHOWWINDOW,
    };

    let win = app.get_webview_window("drawer")?;
    let raw_hwnd = win.hwnd().ok()?;
    let hwnd = HWND(raw_hwnd.0);

    let mut pt = POINT::default();
    if unsafe { GetCursorPos(&mut pt) }.is_err() {
        return None;
    }

    let screen_w = unsafe { GetSystemMetrics(SM_CXSCREEN) }.max(1280);
    let screen_h = unsafe { GetSystemMetrics(SM_CYSCREEN) }.max(720);

    // Offset by ~12px so the exterior knob stays centered directly under the pointer
    let desired_w = match side {
        EdgeSide::Right => (screen_w - pt.x + 12) as f64,
        EdgeSide::Left => (pt.x + 12) as f64,
    };
    let ratio = clamp_drawer_ratio(desired_w / screen_w as f64);
    let drawer_w = (screen_w as f64 * ratio).round() as i32;
    let open_x = match side {
        EdgeSide::Left => 0,
        EdgeSide::Right => screen_w - drawer_w,
    };

    unsafe {
        let _ = SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            open_x,
            0,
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

/// Smoothly slide the drawer HWND in or out from the screen edge using Win32 SetWindowPos.
#[cfg(target_os = "windows")]
pub fn slide_drawer_window(
    app: &AppHandle,
    side: EdgeSide,
    width_ratio: f64,
    open: bool,
    instant: bool,
) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_DONOTROUND,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW,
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
        // DWMWA_COLOR_NONE = 0xFFFFFFFE removes the 1px border halo completely
        let no_border: u32 = 0xFFFFFFFE;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &no_border as *const _ as *const _,
            std::mem::size_of_val(&no_border) as u32,
        );
    }

    let geo = compute_primary_drawer_geometry(side, width_ratio);

    let (start_x, target_x) = if open {
        (geo.closed_x, geo.open_x)
    } else {
        (geo.open_x, geo.closed_x)
    };

    if open {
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

    let steps = 22;
    for i in 1..=steps {
        let t = i as f64 / steps as f64;
        // Smooth physical drawer slide:
        // Open: crisp ease-out deceleration without double-flash; Close: smooth ease-in push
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
        thread::sleep(Duration::from_millis(7));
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

/// Background zero-hook double-bump edge detector using lightweight GetCursorPos polling (~16ms).
/// Requires 2 rapid bumps against the docked screen edge (with >= 10px rebound between bumps
/// within 550ms) and ignores top 56px (window close buttons) & bottom 48px (taskbar),
/// plus full-screen/borderless full-screen apps.
pub struct EdgeBumpController {
    pub is_open: Arc<AtomicBool>,
    pub side: Arc<Mutex<EdgeSide>>,
    pub width_ratio: Arc<Mutex<f64>>,
    pub guard: Arc<Mutex<SilenceGuardConfig>>,
    pub is_dragging_card: Arc<AtomicBool>,
}

impl EdgeBumpController {
    pub fn spawn(
        app: AppHandle,
        side: Arc<Mutex<EdgeSide>>,
        width_ratio: Arc<Mutex<f64>>,
        guard: Arc<Mutex<SilenceGuardConfig>>,
        is_open: Arc<AtomicBool>,
        is_dragging_card: Arc<AtomicBool>,
    ) -> Self {
        let ctrl = Self {
            is_open: is_open.clone(),
            side: side.clone(),
            width_ratio: width_ratio.clone(),
            guard: guard.clone(),
            is_dragging_card: is_dragging_card.clone(),
        };

        #[cfg(target_os = "windows")]
        thread::spawn(move || {
            use windows::Win32::Foundation::POINT;
            use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

            const REQUIRED_BUMPS: u8 = 2;
            const BUMP_WINDOW_MS: u64 = 550;
            const REBOUND_PX: i32 = 10;
            const TOP_DEADZONE_PX: i32 = 56;
            const BOTTOM_DEADZONE_PX: i32 = 48;

            let mut prev_x: Option<i32> = None;
            let mut armed = true;
            let mut bump_count: u8 = 0;
            let mut last_bump_at: Option<Instant> = None;
            let mut leave_since: Option<Instant> = None;
            let mut cooldown_until: Option<Instant> = None;

            loop {
                thread::sleep(Duration::from_millis(16));

                let mut pt = POINT::default();
                if unsafe { GetCursorPos(&mut pt) }.is_err() {
                    continue;
                }

                let cur_side = side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
                let cur_ratio = width_ratio
                    .lock()
                    .map(|r| *r)
                    .unwrap_or(MIN_DRAWER_RATIO);
                let geo = compute_primary_drawer_geometry(cur_side, cur_ratio);
                let currently_open = is_open.load(Ordering::SeqCst);

                let vx = prev_x.map(|px| pt.x - px).unwrap_or(0);
                prev_x = Some(pt.x);

                if !currently_open {
                    if let Some(until) = cooldown_until {
                        if Instant::now() < until {
                            continue;
                        }
                    }

                    // Reset stale bump sequence
                    if let Some(last) = last_bump_at {
                        if last.elapsed() > Duration::from_millis(BUMP_WINDOW_MS) {
                            bump_count = 0;
                            last_bump_at = None;
                        }
                    }

                    // Re-arm once cursor moves away from the edge by at least REBOUND_PX
                    let moved_away = match cur_side {
                        EdgeSide::Right => pt.x <= geo.screen_w - REBOUND_PX,
                        EdgeSide::Left => pt.x >= geo.screen_x + REBOUND_PX,
                    };
                    if moved_away {
                        armed = true;
                    }

                    // Exclude top close-button zone and bottom taskbar zone
                    if pt.y < TOP_DEADZONE_PX || pt.y > geo.screen_h - BOTTOM_DEADZONE_PX {
                        continue;
                    }

                    let hit_edge = match cur_side {
                        EdgeSide::Right => pt.x >= geo.screen_w - 2 && vx >= 10,
                        EdgeSide::Left => pt.x <= geo.screen_x + 2 && vx <= -10,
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
                                            && is_foreground_borderless_fullscreen(
                                                geo.screen_w,
                                                geo.screen_h,
                                            ))
                                })
                                .unwrap_or(false);

                            if !silenced {
                                is_open.store(true, Ordering::SeqCst);
                                leave_since = None;
                                slide_drawer_window(&app, cur_side, cur_ratio, true, false);
                                let _ = app.emit("sidetray://drawer-visibility", true);
                            }
                        }
                    }
                } else {
                    let inside_drawer = match cur_side {
                        EdgeSide::Right => pt.x >= geo.open_x - 12,
                        EdgeSide::Left => pt.x <= geo.drawer_w + 12,
                    };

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
