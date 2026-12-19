use serde::{Deserialize, Serialize};

/// Physical screen coordinates (used by xcap, cursor, GetWindowRect, WM_NCHITTEST).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct ScreenRectPx {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

impl ScreenRectPx {
    pub fn contains(&self, px: i32, py: i32) -> bool {
        px >= self.x
            && py >= self.y
            && px < self.x.saturating_add(self.width as i32)
            && py < self.y.saturating_add(self.height as i32)
    }

    pub fn to_css_dip(&self, scale_factor: f64) -> CssRectDip {
        let s = if scale_factor <= 0.0 { 1.0 } else { scale_factor };
        CssRectDip {
            x: self.x as f64 / s,
            y: self.y as f64 / s,
            width: self.width as f64 / s,
            height: self.height as f64 / s,
        }
    }
}

/// Workspace-relative coordinates (used strictly by Get/SetWindowPlacement).
/// Never pass WorkspaceRectPx directly into SetWindowPos.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorkspaceRectPx {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Logical CSS pixels (used by React Sticker Canvas & Drawer UI).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct CssRectDip {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl CssRectDip {
    pub fn to_screen_px(&self, scale_factor: f64) -> ScreenRectPx {
        let s = if scale_factor <= 0.0 { 1.0 } else { scale_factor };
        ScreenRectPx {
            x: (self.x * s).round() as i32,
            y: (self.y * s).round() as i32,
            width: (self.width * s).round().max(0.0) as u32,
            height: (self.height * s).round().max(0.0) as u32,
        }
    }
}
