use serde::{Deserialize, Serialize};

use crate::native::coords::CssRectDip;
use crate::native::window_mgr::WindowIdentity;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CardKind {
    Pin,
    Drop,
    Window,
    Action,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CardLocation {
    Drawer,
    Desktop,
    Workspace,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ImageStatus {
    Pending,
    Downloading,
    Ready,
    Failed,
    Unavailable,
}

fn default_image_status_ready() -> ImageStatus {
    ImageStatus::Ready
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CardPayload {
    PinImage {
        blob_hash: String,
        #[serde(default)]
        thumbnail_blob_hash: Option<String>,
        mime: String,
        width: u32,
        height: u32,
        desktop_rect: Option<CssRectDip>,
        opacity: f32,
        #[serde(default)]
        preview_data_url: Option<String>,
        #[serde(default)]
        source_url: Option<String>,
        #[serde(default)]
        source_page: Option<String>,
        #[serde(default = "default_image_status_ready")]
        status: ImageStatus,
        #[serde(default)]
        error: Option<String>,
    },
    PinNote {
        content: String,
        language: Option<String>,
        desktop_rect: Option<CssRectDip>,
        opacity: f32,
        #[serde(default)]
        drawer_width: Option<f64>,
        #[serde(default)]
        drawer_height: Option<f64>,
    },
    DropFile {
        /// Reference path only; never copy user source files by default.
        file_path: String,
        display_name: String,
        is_dir: bool,
        #[serde(default)]
        icon_data_url: Option<String>,
    },
    DropText {
        content: String,
        is_url: bool,
        #[serde(default)]
        icon_hash: Option<String>,
    },
    Window {
        identity: WindowIdentity,
        title: String,
        thumbnail_hash: Option<String>,
        #[serde(default)]
        preview_data_url: Option<String>,
        #[serde(default)]
        icon_data_url: Option<String>,
        #[serde(default)]
        eco_throttled: bool,
    },
    /// Least-privilege action definition: explicit executable + arg list (no raw shell string).
    Action {
        executable_path: String,
        args: Vec<String>,
        working_dir: Option<String>,
        timeout_ms: u64,
        max_output_bytes: usize,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawerBox {
    pub id: String,
    pub name: String,
    #[serde(default = "default_pile_x")]
    pub pile_x: f64,
    #[serde(default = "default_pile_y")]
    pub pile_y: f64,
    #[serde(default = "default_z_index")]
    pub z_index: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawerCard {
    pub id: String,
    pub title: String,
    pub kind: CardKind,
    pub location: CardLocation,
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub box_id: Option<String>,
    #[serde(default)]
    pub box_entered_at: Option<i64>,
    pub sort_order: i64,
    /// Freeform pile layout inside the 1/3-screen drawer
    #[serde(default = "default_pile_x")]
    pub pile_x: f64,
    #[serde(default = "default_pile_y")]
    pub pile_y: f64,
    #[serde(default = "default_z_index")]
    pub z_index: i64,
    #[serde(default)]
    pub rotation: f64,
    #[serde(default = "default_scale")]
    pub scale: f64,
    pub created_at: i64,
    pub updated_at: i64,
    pub is_starred: bool,
    pub expires_at: Option<i64>,
    pub payload: CardPayload,
}

fn default_pile_x() -> f64 {
    28.0
}

fn default_pile_y() -> f64 {
    28.0
}

fn default_z_index() -> i64 {
    1
}

fn default_scale() -> f64 {
    1.0
}
