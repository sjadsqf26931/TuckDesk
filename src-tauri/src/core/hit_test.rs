use std::collections::HashMap;
use serde::{Deserialize, Serialize};

use crate::native::coords::ScreenRectPx;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StickerHitRect {
    pub card_id: String,
    pub rect: ScreenRectPx,
}

/// Per-monitor sticker hit-test registry used by native WM_NCHITTEST handlers
/// to pass clicks through transparent areas (HTTRANSPARENT) while capturing
/// clicks over sticker regions (HTCLIENT).
#[derive(Default)]
pub struct HitTestRegistry {
    by_monitor: HashMap<String, Vec<StickerHitRect>>,
}

impl HitTestRegistry {
    pub fn update_monitor_rects(&mut self, monitor_id: String, rects: Vec<StickerHitRect>) {
        self.by_monitor.insert(monitor_id, rects);
    }

    pub fn hit_test(&self, monitor_id: &str, screen_x: i32, screen_y: i32) -> bool {
        self.by_monitor
            .get(monitor_id)
            .map(|rects| rects.iter().any(|r| r.rect.contains(screen_x, screen_y)))
            .unwrap_or(false)
    }
}
