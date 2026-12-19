use std::io::Cursor;
use base64::Engine as _;
use image::{DynamicImage, ImageFormat, RgbaImage};
use serde::{Deserialize, Serialize};
use xcap::Monitor;

use crate::native::coords::ScreenRectPx;
use crate::storage::blob_store::BlobStore;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapturedFrameMeta {
    pub monitor_id: String,
    pub rect: ScreenRectPx,
    pub scale_factor: f64,
    pub preview_data_url: String,
}

pub struct PendingCapture {
    pub monitor_id: String,
    pub rect: ScreenRectPx,
    pub scale_factor: f64,
    pub image: RgbaImage,
}

/// Step 1 of Capture Pipeline:
/// Capture the primary monitor BEFORE displaying Capture Overlay so overlay UI
/// is never baked into the captured frame.
pub fn capture_primary_monitor() -> Result<(PendingCapture, CapturedFrameMeta), String> {
    let monitors = Monitor::all().map_err(|e| format!("Failed to enumerate monitors: {e}"))?;
    let monitor = monitors
        .into_iter()
        .find(|m| m.is_primary().unwrap_or(false))
        .or_else(|| Monitor::all().ok()?.into_iter().next())
        .ok_or_else(|| "No monitor available for capture".to_string())?;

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
    DynamicImage::ImageRgba8(image.clone())
        .write_to(&mut Cursor::new(&mut png_bytes), ImageFormat::Png)
        .map_err(|e| format!("Failed to encode preview PNG: {e}"))?;

    let preview_data_url = format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&png_bytes)
    );

    let meta = CapturedFrameMeta {
        monitor_id: monitor_id.clone(),
        rect,
        scale_factor,
        preview_data_url,
    };

    Ok((
        PendingCapture {
            monitor_id,
            rect,
            scale_factor,
            image,
        },
        meta,
    ))
}

/// Step 2 of Capture Pipeline:
/// Crop user selection in physical pixels, deduplicate into BlobStore via SHA-256,
/// and return (blob_hash, width, height, preview_data_url).
pub fn crop_and_store(
    pending: &PendingCapture,
    region: ScreenRectPx,
    blob_store: &BlobStore,
) -> Result<(String, u32, u32, String), String> {
    let max_w = pending.image.width();
    let max_h = pending.image.height();

    let x = region.x.max(0) as u32;
    let y = region.y.max(0) as u32;
    let w = region.width.min(max_w.saturating_sub(x)).max(1);
    let h = region.height.min(max_h.saturating_sub(y)).max(1);

    let cropped = DynamicImage::ImageRgba8(pending.image.clone()).crop_imm(x, y, w, h);
    let mut png_bytes = Vec::new();
    cropped
        .write_to(&mut Cursor::new(&mut png_bytes), ImageFormat::Png)
        .map_err(|e| format!("Failed to encode cropped PNG: {e}"))?;

    let (hash, _path) = blob_store
        .put(&png_bytes, "png")
        .map_err(|e| format!("Failed to store blob: {e}"))?;

    let data_url = format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&png_bytes)
    );

    Ok((hash, w, h, data_url))
}
