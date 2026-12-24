pub mod core;
pub mod native;
pub mod storage;

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::time::{SystemTime, UNIX_EPOCH};
use serde::{Deserialize, Serialize};
use tauri::{
    include_image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use uuid::Uuid;

use crate::core::card::{CardKind, CardLocation, CardPayload, DrawerBox, DrawerCard, ImageStatus};
use crate::core::edge_fsm::EdgeSide;
use crate::core::guard::SilenceGuardConfig;
use crate::core::hit_test::{HitTestRegistry, StickerHitRect};
use crate::native::autostart::{is_auto_start_enabled, set_auto_start_enabled};
use crate::native::coords::{CssRectDip, ScreenRectPx};
use crate::native::export::{
    export_note_with_dialog, pick_files_with_dialog, pick_folder_with_dialog,
};
use crate::native::file_icon::{
    extract_file_icon_data_url, open_file_or_shell, read_clipboard_file_paths, reveal_in_explorer,
};
use crate::native::hotzone::{
    clamp_drawer_ratio, hide_stash_beacon, resize_drawer_to_cursor, slide_drawer_window,
    EdgeBumpController, EdgeDropAction, MIN_DRAWER_RATIO,
};
use crate::native::ole::drag_source::start_outbound_file_drag;
use crate::native::ole::drop_target::{
    ensure_native_drop_overlay, set_native_drop_overlay_visible, OleDroppedPayload,
};
use crate::native::resource_mgr::{
    apply_gentle_background_throttle, manual_trim_working_set, normalize_exe_key,
    restore_all_resources_from_journal, restore_process_resources, ThrottleOutcome,
};
use crate::native::screenshot::{
    capture_primary_monitor, copy_region_to_clipboard, copy_rgba_to_clipboard, crop_and_store,
    store_annotated_png, CapturedFrameMeta, PendingCapture,
};
use crate::native::single_instance::SingleInstanceGuard;
use crate::native::web_fetch::{
    build_cdn_fallback_urls, decode_and_store_image, decode_and_store_image_with_thumb,
    fetch_page_meta, fetch_remote_image_bytes_cancellable, fetch_url_bytes, open_http_url,
    read_clipboard_image_bytes, IMAGE_ACCEPT_HEADER,
};
use crate::native::window_mgr::{
    close_stashed_window, find_in_journal, inspect_window_live_state, remove_from_journal,
    restore_all_from_journal, restore_stashed_window, stash_specific_hwnd,
    stash_window_under_cursor, SavedPlacement, StashedWindowResult, WindowIdentity,
    WindowLiveState,
};
use crate::storage::blob_store::BlobStore;
use crate::storage::db::{DrawerDatabase, WorkspaceInfo};
use crate::storage::paths::{copy_dir_contents, AppPaths};

#[derive(Debug, Clone, Serialize)]
pub struct RuntimeInfo {
    pub is_portable: bool,
    pub data_root: String,
    pub side: EdgeSide,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ShortcutConfig {
    pub toggle_drawer: String,
    pub stash_window: String,
    pub capture_screen: String,
}

impl Default for ShortcutConfig {
    fn default() -> Self {
        Self {
            toggle_drawer: "Alt+Q".to_string(),
            stash_window: "Alt+Shift+S".to_string(),
            capture_screen: "Alt+Shift+A".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct CaptureCommitResult {
    pub card: DrawerCard,
    pub preview_data_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EcoSettings {
    pub enabled: bool,
    pub exempt_exes: Vec<String>,
}

pub struct StorageContext {
    pub paths: AppPaths,
    pub journal_path: PathBuf,
    pub resource_journal_path: PathBuf,
    pub blobs: BlobStore,
}

#[derive(Debug, Clone)]
pub struct ReleasedBoxBinding {
    pub box_id: String,
    pub identity: WindowIdentity,
}

pub struct AppState {
    pub storage: Mutex<StorageContext>,
    pub db: Mutex<DrawerDatabase>,
    pub side: Arc<Mutex<EdgeSide>>,
    pub width_ratio: Arc<Mutex<f64>>,
    pub shortcuts: Arc<Mutex<ShortcutConfig>>,
    pub bg_eco_enabled: Arc<AtomicBool>,
    pub bg_eco_exempt_exes: Arc<Mutex<HashSet<String>>>,
    pub auto_open_on_stash: Arc<AtomicBool>,
    pub active_workspace_id: Arc<Mutex<String>>,
    pub tray_open_item: Mutex<Option<MenuItem<tauri::Wry>>>,
    pub tray_capture_item: Mutex<Option<MenuItem<tauri::Wry>>>,
    pub is_open: Arc<AtomicBool>,
    pub is_dragging_card: Arc<AtomicBool>,
    pub outbound_drag_active: Arc<AtomicBool>,
    pub ghost_stickers: Arc<Mutex<HashMap<String, isize>>>,
    pub guard_config: Arc<Mutex<SilenceGuardConfig>>,
    pub hit_tests: Mutex<HitTestRegistry>,
    pub pending_capture: Mutex<Option<PendingCapture>>,
    pub image_download_cancels: Mutex<HashMap<String, Arc<AtomicBool>>>,
    pub released_window_boxes: Mutex<HashMap<isize, ReleasedBoxBinding>>,
}

impl AppState {
    pub fn init() -> Result<Self, String> {
        let paths = AppPaths::resolve().map_err(|e| format!("Failed to resolve paths: {e}"))?;
        let journal_path = paths.recovery_dir.join("window-journal.json");
        let resource_journal_path = paths.recovery_dir.join("resource-journal.json");

        let db = DrawerDatabase::open(&paths.db_path)
            .map_err(|e| format!("Failed to open SQLite DB: {e}"))?;
        let blobs = BlobStore::new(paths.blobs_dir.clone())
            .map_err(|e| format!("Failed to init BlobStore: {e}"))?;

        // Crash recovery & cache safety net: restore any hidden windows and throttled processes
        // left from a previous crash, purge stale Window cards from SQLite, and GC orphan blobs.
        let _ = cleanup_all_window_cards_and_blobs(
            &journal_path,
            &resource_journal_path,
            &db,
            &blobs,
        );

        // One-time startup migration: strip legacy inline base64 preview_data_url from PinImage
        // cards whose PNG blob already exists on disk so SQLite/IPC payloads stay tiny.
        if let Ok(cards) = db.list_cards() {
            for mut card in cards {
                if let CardPayload::PinImage {
                    ref blob_hash,
                    ref mut preview_data_url,
                    ..
                } = card.payload
                {
                    let has_inline_b64 = preview_data_url
                        .as_deref()
                        .map(|s| s.starts_with("data:"))
                        .unwrap_or(false);
                    if has_inline_b64 && blobs.resolve_any(blob_hash).is_some() {
                        *preview_data_url = None;
                        let _ = db.upsert_card(&card);
                    }
                }
            }
        }

        // First-launch onboarding: seed 4 detailed guide sticky notes into SQLite once.
        seed_onboarding_notes_if_first_launch(&db);

        let saved_ratio = db
            .get_setting("drawer_width_ratio")
            .and_then(|s| s.parse::<f64>().ok())
            .map(clamp_drawer_ratio)
            .unwrap_or(MIN_DRAWER_RATIO);

        let saved_side = match db.get_setting("dock_side").as_deref() {
            Some("left") => EdgeSide::Left,
            _ => EdgeSide::Right,
        };

        // Default ON for gentle background eco mode (user can toggle always-on / always-off in Settings).
        let saved_bg_eco = match db.get_setting("bg_eco_enabled").as_deref() {
            Some("false") | Some("0") => false,
            _ => true,
        };

        // Default OFF so stashing multiple windows stays quiet unless user enables auto-open.
        let saved_auto_open_on_stash = matches!(
            db.get_setting("auto_open_on_stash").as_deref(),
            Some("true") | Some("1")
        );

        let saved_exempt_exes: HashSet<String> = db
            .get_setting("bg_eco_exempt_exes")
            .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
            .unwrap_or_default()
            .into_iter()
            .map(|s| normalize_exe_key(&s))
            .filter(|s| !s.is_empty())
            .collect();

        let defaults = ShortcutConfig::default();
        let saved_shortcuts = ShortcutConfig {
            toggle_drawer: db
                .get_setting("shortcut_toggle_drawer")
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(defaults.toggle_drawer),
            stash_window: db
                .get_setting("shortcut_stash_window")
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(defaults.stash_window),
            capture_screen: db
                .get_setting("shortcut_capture_screen")
                .filter(|s| !s.trim().is_empty())
                .unwrap_or(defaults.capture_screen),
        };

        let saved_active_workspace = db
            .get_setting("active_workspace_id")
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "default".to_string());

        Ok(Self {
            storage: Mutex::new(StorageContext {
                paths,
                journal_path,
                resource_journal_path,
                blobs,
            }),
            db: Mutex::new(db),
            side: Arc::new(Mutex::new(saved_side)),
            width_ratio: Arc::new(Mutex::new(saved_ratio)),
            shortcuts: Arc::new(Mutex::new(saved_shortcuts)),
            bg_eco_enabled: Arc::new(AtomicBool::new(saved_bg_eco)),
            bg_eco_exempt_exes: Arc::new(Mutex::new(saved_exempt_exes)),
            auto_open_on_stash: Arc::new(AtomicBool::new(saved_auto_open_on_stash)),
            active_workspace_id: Arc::new(Mutex::new(saved_active_workspace)),
            tray_open_item: Mutex::new(None),
            tray_capture_item: Mutex::new(None),
            is_open: Arc::new(AtomicBool::new(false)),
            is_dragging_card: Arc::new(AtomicBool::new(false)),
            outbound_drag_active: Arc::new(AtomicBool::new(false)),
            ghost_stickers: Arc::new(Mutex::new(HashMap::new())),
            guard_config: Arc::new(Mutex::new(SilenceGuardConfig::default())),
            hit_tests: Mutex::new(HitTestRegistry::default()),
            pending_capture: Mutex::new(None),
            image_download_cancels: Mutex::new(HashMap::new()),
            released_window_boxes: Mutex::new(HashMap::new()),
        })
    }
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

const ONBOARDING_SEEDED_KEY: &str = "onboarding_v1_seeded";

fn seed_onboarding_notes_if_first_launch(db: &DrawerDatabase) {
    if db.get_setting(ONBOARDING_SEEDED_KEY).is_some() {
        return;
    }

    let has_existing_cards = db
        .list_cards()
        .map(|cards| !cards.is_empty())
        .unwrap_or(false);

    if has_existing_cards {
        let _ = db.set_setting(ONBOARDING_SEEDED_KEY, "1");
        return;
    }

    let base_ts = now_millis();

    let guides: Vec<(&str, &str, &str, f64, f64, i64, f64, f64, f64, f64, f64)> = vec![
        (
            "guide-note-drawer",
            "① 抽屉呼出与手势操作",
            "【呼出与收起】\n• 鼠标快速撞击屏幕外侧边缘 2~3 次即可拉开抽屉\n• 全局快捷键 Alt+Q 随时开关（可在设置中修改）\n• 在抽屉空白木板处按住左键，向收起方向快速一划即可关闭\n\n【拉手与设置】\n• 按住外侧黑色圆拉手左右拖动，可调节抽屉宽度（1/3 ~ 2/3 屏幕）并自动记忆\n• 双击底部「分类」图标向上切换筛选；右键系统托盘可切换停靠侧或开启静默模式\n\n动手试试：\n- [ ] 鼠标快速撞击屏幕外侧边缘拉开抽屉\n- [ ] 按住外侧黑拉手拖拽调整抽屉宽度\n- [ ] 在抽屉空白处向关闭方向快速滑动收起",
            22.0,
            20.0,
            4,
            -0.8,
            274.0,
            300.0,
            140.0,
            100.0,
        ),
        (
            "guide-note-window",
            "② 窗口收纳与桌面重放",
            "【两种收纳方式】\n• 快捷键收纳：鼠标指向任意软件窗口，按 Alt+Shift+S 自动截图收纳并从任务栏隐藏\n• 拖拽收纳：按住软件标题栏拖入屏幕外侧 1/16 边缘区域停留约 1 秒，抽屉自动探缝，松手即可收纳\n\n【重放与安全】\n• 将软件卡片拖出抽屉边缘松手，立即按原位置与大小重放回桌面\n• 双击底部「释放」图标可一键恢复全部已收纳窗口\n• 重放或退出软件时会自动清理临时窗口截图缓存\n\n动手试试：\n- [ ] 鼠标指着任意软件按 Alt+Shift+S 收进抽屉\n- [ ] 拖动窗口到屏幕边缘停留 1 秒触发探缝收纳\n- [ ] 把软件卡片拖出抽屉边缘重放回桌面",
            252.0,
            48.0,
            3,
            0.9,
            274.0,
            300.0,
            200.0,
            130.0,
        ),
        (
            "guide-note-capture",
            "③ 快捷截图、标注与贴图",
            "【发起截图】\n• 按 Alt+Shift+A 启动截图，悬停自动识别窗口边界，也可自由拖拽框选\n\n【微信风格标注】\n• 选区下方提供矩形、椭圆、箭头、画笔、像素马赛克与撤销（Ctrl+Z），支持切换 3 档线宽与 6 种配色\n\n【默认自动复制与贴图】\n• 无论点击「存入抽屉」「贴在桌面」还是「复制」，都会自动复制原图到剪贴板，可直接 Ctrl+V 发送\n• 抽屉内右键截图或选中按 Ctrl+C 也可随时复制；贴在桌面后支持等比例缩放\n\n动手试试：\n- [ ] 按 Alt+Shift+A 框选区域并画一个箭头或马赛克\n- [ ] 点击「贴在桌面」或「存入抽屉」，再试着 Ctrl+V 粘贴\n- [ ] 在抽屉中对截图按 Ctrl+C 复制图片",
            32.0,
            344.0,
            2,
            0.7,
            274.0,
            304.0,
            260.0,
            160.0,
        ),
        (
            "guide-note-sticky-files",
            "④ 桌面便签与文件收纳",
            "【便签与待办嵌套】\n• 点击正文直接输入，点右上角「+」在光标处插入待办任务，文字与任务可自由交错\n• 双击便签顶部标题可重命名，右键可导出 .md / .txt\n\n【30% 隐身穿透与双击唤醒】\n• 把便签拖到桌面后，鼠标离开 2 秒会淡化为 30% 半透明并开启点击穿透（单击与滚轮直达底层软件）\n• 双击便签区域即可立刻唤醒编辑，点右上角可收归抽屉\n\n【文件快捷收纳】\n• 拖文件到屏幕外侧 1/16 边缘停留 1 秒，或在抽屉内按 Ctrl+V 添加（仅记录超链接，不复制原文件）\n\n动手试试：\n- [ ] 双击这条便签标题试试重命名\n- [ ] 把便签拖到桌面，移开 2 秒体验点击穿透再双击唤醒\n- [ ] 拖一个常用文件到屏幕边缘放进抽屉",
            260.0,
            372.0,
            1,
            -0.9,
            274.0,
            316.0,
            320.0,
            190.0,
        ),
    ];

    for (
        idx,
        (
            id,
            title,
            content,
            pile_x,
            pile_y,
            z_index,
            rotation,
            drawer_w,
            drawer_h,
            desk_x,
            desk_y,
        ),
    ) in guides.into_iter().enumerate()
    {
        let ts = base_ts + idx as i64;
        let card = DrawerCard {
            id: id.to_string(),
            title: title.to_string(),
            kind: CardKind::Pin,
            location: CardLocation::Drawer,
            workspace_id: Some("default".to_string()),
        box_id: None,
        box_entered_at: None,
            sort_order: idx as i64,
            pile_x,
            pile_y,
            z_index,
            rotation,
            scale: 1.0,
            created_at: ts,
            updated_at: ts,
            is_starred: idx == 0,
            expires_at: None,
            payload: CardPayload::PinNote {
                content: content.to_string(),
                language: None,
                desktop_rect: Some(CssRectDip {
                    x: desk_x,
                    y: desk_y,
                    width: 340.0,
                    height: 360.0,
                }),
                opacity: 0.98,
                drawer_width: Some(drawer_w),
                drawer_height: Some(drawer_h),
            },
        };
        let _ = db.upsert_card(&card);
    }

    let _ = db.set_setting(ONBOARDING_SEEDED_KEY, "1");
}

fn collect_live_blob_hashes(db: &DrawerDatabase) -> HashSet<String> {
    let mut live = HashSet::new();
    if let Ok(cards) = db.list_cards() {
        for card in cards {
            match card.payload {
                CardPayload::Window {
                    thumbnail_hash: Some(h),
                    ..
                } => {
                    live.insert(h);
                }
                CardPayload::PinImage {
                    blob_hash,
                    thumbnail_blob_hash,
                    ..
                } => {
                    if !blob_hash.is_empty() {
                        live.insert(blob_hash);
                    }
                    if let Some(th) = thumbnail_blob_hash {
                        if !th.is_empty() {
                            live.insert(th);
                        }
                    }
                }
                CardPayload::DropText {
                    icon_hash: Some(h), ..
                } => {
                    live.insert(h);
                }
                _ => {}
            }
        }
    }
    live
}

fn gc_orphan_blobs(db: &DrawerDatabase, blobs: &BlobStore) -> usize {
    let live = collect_live_blob_hashes(db);
    blobs.gc_unreferenced(&live)
}

fn cleanup_all_window_cards_and_blobs(
    journal_path: &Path,
    resource_journal_path: &Path,
    db: &DrawerDatabase,
    blobs: &BlobStore,
) -> usize {
    let _ = restore_all_resources_from_journal(resource_journal_path);
    let count = restore_all_from_journal(journal_path);
    if let Ok(cards) = db.list_cards() {
        for c in cards {
            if c.kind == CardKind::Window {
                let _ = db.delete_card(&c.id);
            }
        }
    }
    let _ = gc_orphan_blobs(db, blobs);
    count
}

fn sticker_window_label(card_id: &str) -> String {
    let safe: String = card_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    format!("sticker-canvas-{safe}")
}

#[cfg(target_os = "windows")]
fn strip_sticker_dwm_border(win: &tauri::WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_DONOTROUND,
    };
    if let Ok(raw) = win.hwnd() {
        let hwnd = HWND(raw.0);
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
    }
}

#[cfg(not(target_os = "windows"))]
fn strip_sticker_dwm_border(_win: &tauri::WebviewWindow) {}

fn sanitize_sticker_desktop_rect(
    app: &AppHandle,
    side: EdgeSide,
    rect: &CssRectDip,
    width: f64,
    height: f64,
) -> (f64, f64) {
    // Resolve the logical bounds of the monitor containing (or nearest to) the sticker.
    let mut monitors_logical: Vec<(f64, f64, f64, f64)> = Vec::new();
    if let Ok(list) = app.available_monitors() {
        for m in list {
            let scale = m.scale_factor().max(0.5);
            let pos = m.position();
            let size = m.size();
            monitors_logical.push((
                pos.x as f64 / scale,
                pos.y as f64 / scale,
                (size.width as f64 / scale).max(640.0),
                (size.height as f64 / scale).max(480.0),
            ));
        }
    }
    if monitors_logical.is_empty() {
        if let Ok(Some(m)) = app.primary_monitor() {
            let scale = m.scale_factor().max(0.5);
            let pos = m.position();
            let size = m.size();
            monitors_logical.push((
                pos.x as f64 / scale,
                pos.y as f64 / scale,
                (size.width as f64 / scale).max(640.0),
                (size.height as f64 / scale).max(480.0),
            ));
        } else {
            monitors_logical.push((0.0, 0.0, 1920.0, 1080.0));
        }
    }

    let cx = rect.x + width * 0.5;
    let cy = rect.y + height * 0.5;
    let (mon_x, mon_y, mon_w, mon_h) = monitors_logical
        .iter()
        .copied()
        .find(|&(mx, my, mw, mh)| cx >= mx && cx <= mx + mw && cy >= my && cy <= my + mh)
        .unwrap_or_else(|| {
            monitors_logical
                .iter()
                .copied()
                .min_by(|a, b| {
                    let da = ((a.0 + a.2 * 0.5) - cx).hypot((a.1 + a.3 * 0.5) - cy);
                    let db = ((b.0 + b.2 * 0.5) - cx).hypot((b.1 + b.3 * 0.5) - cy);
                    da.total_cmp(&db)
                })
                .unwrap_or((0.0, 0.0, 1920.0, 1080.0))
        });

    let drawer_ratio = app
        .state::<AppState>()
        .width_ratio
        .lock()
        .map(|r| *r)
        .unwrap_or(MIN_DRAWER_RATIO);
    let edge_guard = (mon_w / 10.0).max(120.0);
    // Pull edge-stashed stickers clear of both the outer bezel AND the drawer dock area.
    let safe_inset = (mon_w * drawer_ratio.min(0.42) + 28.0).clamp(220.0, (mon_w - width - 36.0).max(220.0));
    let min_x = mon_x + 24.0;
    let max_x = (mon_x + mon_w - width - 24.0).max(min_x);

    let mut x = rect.x;
    match side {
        EdgeSide::Left => {
            if x < mon_x + edge_guard {
                x = (mon_x + safe_inset).min(max_x);
            }
        }
        EdgeSide::Right => {
            if x + width > mon_x + mon_w - edge_guard {
                x = (mon_x + mon_w - width - safe_inset).max(min_x);
            }
        }
    }
    x = x.clamp(min_x, max_x);

    let min_y = mon_y + 24.0;
    let max_y = (mon_y + mon_h - height - 56.0).max(min_y);
    let y = rect.y.clamp(min_y, max_y);

    (x.round(), y.round())
}

fn open_desktop_sticker_window(app: &AppHandle, card: &DrawerCard) -> Result<(), String> {
    let label = sticker_window_label(&card.id);
    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let rect = match &card.payload {
        CardPayload::PinNote { desktop_rect, .. } => desktop_rect.clone(),
        CardPayload::PinImage {
            desktop_rect: Some(r),
            ..
        } => Some(r.clone()),
        CardPayload::PinImage {
            desktop_rect: None,
            width,
            height,
            ..
        } if *width > 0 && *height > 0 => {
            let max_w = 520.0_f64;
            let max_h = 420.0_f64;
            let iw = *width as f64;
            let ih = *height as f64;
            let scale = (max_w / iw).min(max_h / ih).min(1.0);
            let fit_w = (iw * scale).max(96.0);
            let fit_h = (ih * scale).max(72.0);
            Some(CssRectDip {
                x: 240.0,
                y: 140.0,
                width: (fit_w + 8.0).round(),
                height: (fit_h + 8.0).round(),
            })
        }
        _ => None,
    }
    .unwrap_or(CssRectDip {
        x: 240.0,
        y: 140.0,
        width: 320.0,
        height: 280.0,
    });

    let is_image = matches!(card.payload, CardPayload::PinImage { .. });
    let (min_w, max_w, min_h, max_h) = if is_image {
        (60.0, 1600.0, 48.0, 1100.0)
    } else {
        (250.0, 760.0, 200.0, 820.0)
    };

    let width = rect.width.clamp(min_w, max_w);
    let height = rect.height.clamp(min_h, max_h);
    let side = app
        .state::<AppState>()
        .side
        .lock()
        .map(|s| *s)
        .unwrap_or(EdgeSide::Right);
    let (x, y) = sanitize_sticker_desktop_rect(app, side, &rect, width, height);

    let url = WebviewUrl::App(format!("sticker-canvas.html?cardId={}", card.id).into());
    let win = WebviewWindowBuilder::new(app, &label, url)
        .title(&card.title)
        .inner_size(width, height)
        .min_inner_size(min_w, 38.0)
        .max_inner_size(max_w, max_h)
        .position(x, y)
        .resizable(true)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(true)
        .build()
        .map_err(|e| format!("创建桌面贴纸窗口失败: {e}"))?;

    strip_sticker_dwm_border(&win);
    Ok(())
}

fn close_desktop_sticker_window(app: &AppHandle, card_id: &str) {
    if let Ok(mut map) = app.state::<AppState>().ghost_stickers.lock() {
        map.remove(card_id);
    }
    let label = sticker_window_label(card_id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.close();
    }
}

fn launch_capture_overlay(app: &AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("capture-overlay") {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let state = app.state::<AppState>();

    // Hide open drawer before capturing so the drawer never obscures the screen being captured
    if state.is_open.swap(false, Ordering::SeqCst) {
        let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
        let ratio = state
            .width_ratio
            .lock()
            .map(|r| *r)
            .unwrap_or(MIN_DRAWER_RATIO);
        slide_drawer_window(app, side, ratio, false, true);
        let _ = app.emit("sidetray://drawer-visibility", false);
        std::thread::sleep(std::time::Duration::from_millis(70));
    }

    let (pending, meta) = capture_primary_monitor()?;
    let scale = meta.scale_factor.max(1.0);
    let x = meta.rect.x as f64 / scale;
    let y = meta.rect.y as f64 / scale;
    let w = (meta.rect.width as f64 / scale).max(640.0);
    let h = (meta.rect.height as f64 / scale).max(480.0);

    {
        let mut slot = state.pending_capture.lock().map_err(|e| e.to_string())?;
        *slot = Some(pending);
    }

    let win = WebviewWindowBuilder::new(
        app,
        "capture-overlay",
        WebviewUrl::App("capture-overlay.html".into()),
    )
    .title("TuckDesk Capture")
    .position(x, y)
    .inner_size(w, h)
    .resizable(false)
    .decorations(false)
    .transparent(false)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .focused(true)
    .visible(true)
    .build()
    .map_err(|e| format!("创建截图遮罩失败: {e}"))?;

    strip_sticker_dwm_border(&win);
    let _ = win.set_focus();
    Ok(())
}

fn finalize_stashed_card(app: &AppHandle, stashed: StashedWindowResult) -> Result<DrawerCard, String> {
    let state = app.state::<AppState>();
    let ts = now_millis();
    let existing = state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .list_cards()
        .unwrap_or_default();
    let max_z = existing.iter().map(|c| c.z_index).max().unwrap_or(1);
    let offset = (existing.len() % 7) as f64;

    let eco_throttled = if state.bg_eco_enabled.load(Ordering::SeqCst) {
        let resource_journal_path = state
            .storage
            .lock()
            .ok()
            .map(|s| s.resource_journal_path.clone());
        let exempt_exes = state
            .bg_eco_exempt_exes
            .lock()
            .map(|s| s.clone())
            .unwrap_or_default();
        resource_journal_path
            .map(|rp| {
                apply_gentle_background_throttle(&stashed.identity, &rp, &exempt_exes)
                    == ThrottleOutcome::Applied
            })
            .unwrap_or(false)
    } else {
        false
    };

    let current_ws = state
        .active_workspace_id
        .lock()
        .map(|w| w.clone())
        .unwrap_or_else(|_| "default".to_string());
    let new_hwnd = stashed.identity.hwnd;
    // If this exact live window (HWND + PID + process_creation_time) was previously released
    // from a Box and is still alive in the same session, automatically return it to that Box.
    let remembered_box_id: Option<String> = {
        let candidate = state.released_window_boxes.lock().ok().and_then(|mut map| {
            let matched = map.get(&new_hwnd).and_then(|b| {
                if b.identity.pid == stashed.identity.pid
                    && b.identity.process_creation_time == stashed.identity.process_creation_time
                {
                    Some(b.box_id.clone())
                } else {
                    None
                }
            });
            if matched.is_some() {
                map.remove(&new_hwnd);
            }
            matched
        });
        if let Some(bid) = candidate {
            let exists = state
                .db
                .lock()
                .ok()
                .and_then(|db| db.list_boxes().ok())
                .map(|boxes| boxes.iter().any(|b| b.id == bid))
                .unwrap_or(false);
            if exists {
                Some(bid)
            } else {
                None
            }
        } else {
            None
        }
    };

    let card = DrawerCard {
        id: format!("win-{}", Uuid::new_v4()),
        title: stashed.title.clone(),
        kind: CardKind::Window,
        location: CardLocation::Drawer,
        workspace_id: Some(current_ws),
        box_id: remembered_box_id.clone(),
        box_entered_at: remembered_box_id.as_ref().map(|_| ts),
        sort_order: 0,
        pile_x: 24.0 + offset * 22.0,
        pile_y: 28.0 + offset * 34.0,
        z_index: max_z + 1,
        rotation: ((offset - 3.0) * 1.1).clamp(-3.5, 3.5),
        scale: 1.0,
        created_at: ts,
        updated_at: ts,
        is_starred: false,
        expires_at: None,
        payload: CardPayload::Window {
            identity: stashed.identity,
            title: stashed.title,
            thumbnail_hash: stashed.thumbnail_hash,
            preview_data_url: stashed.preview_data_url,
            icon_data_url: stashed.icon_data_url,
            eco_throttled,
        },
    };

    let orphan_hashes: Vec<String> = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        // Deduplicate: if this HWND already has stale/escaped WindowCard(s) in the drawer,
        // remove them before inserting the fresh card so duplicate window cards can never accumulate.
        let mut stale_thumbs: Vec<String> = Vec::new();
        if let Ok(existing_cards) = db.list_cards() {
            for existing in existing_cards {
                if let CardPayload::Window {
                    ref identity,
                    ref thumbnail_hash,
                    ..
                } = existing.payload
                {
                    if identity.hwnd == new_hwnd {
                        if let Some(h) = thumbnail_hash {
                            stale_thumbs.push(h.clone());
                        }
                        let _ = db.delete_card(&existing.id);
                    }
                }
            }
        }
        db.upsert_card(&card).map_err(|e| e.to_string())?;
        if stale_thumbs.is_empty() {
            Vec::new()
        } else {
            let live = collect_live_blob_hashes(&db);
            stale_thumbs
                .into_iter()
                .filter(|h| !live.contains(h))
                .collect()
        }
    };

    if !orphan_hashes.is_empty() {
        if let Ok(storage) = state.storage.lock() {
            for h in orphan_hashes {
                let _ = storage.blobs.remove_by_hash(&h);
            }
        }
    }

    // Open drawer smoothly to showcase the flying-in stashed app card
    let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
    // Failsafe: ensure floating stash beacon is always hidden once a window is stashed
    hide_stash_beacon(app, side);
    let ratio = state
        .width_ratio
        .lock()
        .map(|r| *r)
        .unwrap_or(MIN_DRAWER_RATIO);
    if state.auto_open_on_stash.load(Ordering::SeqCst) && !state.is_open.load(Ordering::SeqCst) {
        state.is_open.store(true, Ordering::SeqCst);
        let app_clone = app.clone();
        std::thread::spawn(move || {
            slide_drawer_window(&app_clone, side, ratio, true, false);
            let _ = app_clone.emit("sidetray://drawer-visibility", true);
        });
    }
    let _ = app.emit("sidetray://card-stashed", &card);
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(card)
}

fn do_stash_under_cursor(app: &AppHandle) -> Result<DrawerCard, String> {
    let state = app.state::<AppState>();
    let stashed = {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        match stash_window_under_cursor(&storage.blobs, &storage.journal_path) {
            Ok(s) => s,
            Err(err) => {
                if let Ok(db) = state.db.lock() {
                    let _ = gc_orphan_blobs(&db, &storage.blobs);
                }
                return Err(err);
            }
        }
    };
    finalize_stashed_card(app, stashed)
}

fn do_stash_window_by_hwnd(
    app: &AppHandle,
    raw_hwnd: isize,
    pre_drag_placement: Option<SavedPlacement>,
) -> Result<DrawerCard, String> {
    let state = app.state::<AppState>();
    let stashed = {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        match stash_specific_hwnd(
            raw_hwnd,
            pre_drag_placement,
            &storage.blobs,
            &storage.journal_path,
        ) {
            Ok(s) => s,
            Err(err) => {
                if let Ok(db) = state.db.lock() {
                    let _ = gc_orphan_blobs(&db, &storage.blobs);
                }
                return Err(err);
            }
        }
    };
    finalize_stashed_card(app, stashed)
}

fn do_unpin_card_to_drawer(
    app: &AppHandle,
    card_id: &str,
    open_drawer: bool,
) -> Result<(), String> {
    let state = app.state::<AppState>();
    let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        if let Ok(cards) = db.list_cards() {
            let max_z = cards.iter().map(|c| c.z_index).max().unwrap_or(1);
            if let Some(mut card) = cards.into_iter().find(|c| c.id == card_id) {
                card.location = CardLocation::Drawer;
                card.pile_x = card.pile_x.clamp(24.0, 260.0);
                card.pile_y = card.pile_y.clamp(24.0, 320.0);
                card.z_index = max_z + 1;
                card.updated_at = now_millis();
                // If the sticker was dragged into the outer edge to stash, pull its saved
                // desktop_rect back into the comfortable desktop area so re-pinning never gets stuck at the bezel.
                match &mut card.payload {
                    CardPayload::PinNote {
                        desktop_rect: Some(ref mut r),
                        ..
                    }
                    | CardPayload::PinImage {
                        desktop_rect: Some(ref mut r),
                        ..
                    } => {
                        let (sx, sy) =
                            sanitize_sticker_desktop_rect(app, side, r, r.width, r.height);
                        r.x = sx;
                        r.y = sy;
                    }
                    _ => {}
                }
                db.upsert_card(&card).map_err(|e| e.to_string())?;
            }
        }
    }
    let _ = app.emit("sidetray://cards-changed", ());
    close_desktop_sticker_window(app, card_id);

    if open_drawer && !state.is_open.load(Ordering::SeqCst) {
        state.is_open.store(true, Ordering::SeqCst);
        let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
        let ratio = state
            .width_ratio
            .lock()
            .map(|r| *r)
            .unwrap_or(MIN_DRAWER_RATIO);
        let h = app.clone();
        std::thread::spawn(move || {
            slide_drawer_window(&h, side, ratio, true, false);
            let _ = h.emit("sidetray://drawer-visibility", true);
        });
    }
    Ok(())
}

fn create_file_link_cards(
    app: &AppHandle,
    state: &AppState,
    paths: Vec<String>,
) -> Result<Vec<DrawerCard>, String> {
    if paths.is_empty() {
        return Ok(Vec::new());
    }

    let ts = now_millis();
    let existing = state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .list_cards()
        .unwrap_or_default();
    let mut max_z = existing.iter().map(|c| c.z_index).max().unwrap_or(1);
    let base_count = existing.len();

    let mut created = Vec::new();
    for (idx, raw_path) in paths.into_iter().enumerate() {
        let trimmed = raw_path.trim().to_string();
        if trimmed.is_empty() {
            continue;
        }
        let p = Path::new(&trimmed);
        if !p.exists() {
            continue;
        }

        // Deduplicate by file_path: bring existing shortcut card to front instead of duplicating
        if let Some(mut dup) = existing.iter().find(|c| {
            matches!(
                &c.payload,
                CardPayload::DropFile { file_path, .. } if file_path.eq_ignore_ascii_case(&trimmed)
            )
        }).cloned() {
            max_z += 1;
            dup.z_index = max_z;
            dup.location = CardLocation::Drawer;
            dup.updated_at = ts;
            let db = state.db.lock().map_err(|e| e.to_string())?;
            db.upsert_card(&dup).map_err(|e| e.to_string())?;
            created.push(dup);
            continue;
        }

        let display_name = p
            .file_name()
            .and_then(|n| n.to_str())
            .map(|s| s.strip_suffix(".lnk").unwrap_or(s).to_string())
            .unwrap_or_else(|| trimmed.clone());
        let is_dir = p.is_dir();
        let icon_data_url = extract_file_icon_data_url(&trimmed);

        max_z += 1;
        let slot = base_count + idx;
        let col = (slot % 4) as f64;
        let row = ((slot / 4) % 5) as f64;

        let current_ws = state
            .active_workspace_id
            .lock()
            .map(|w| w.clone())
            .unwrap_or_else(|_| "default".to_string());
        let card = DrawerCard {
            id: format!("file-{}", Uuid::new_v4()),
            title: display_name.clone(),
            kind: CardKind::Drop,
            location: CardLocation::Drawer,
            workspace_id: Some(current_ws),
        box_id: None,
        box_entered_at: None,
            sort_order: 0,
            pile_x: 24.0 + col * 108.0,
            pile_y: 26.0 + row * 116.0,
            z_index: max_z,
            rotation: 0.0,
            scale: 1.0,
            created_at: ts,
            updated_at: ts,
            is_starred: false,
            expires_at: None,
            payload: CardPayload::DropFile {
                file_path: trimmed,
                display_name,
                is_dir,
                icon_data_url,
            },
        };

        {
            let db = state.db.lock().map_err(|e| e.to_string())?;
            db.upsert_card(&card).map_err(|e| e.to_string())?;
        }
        created.push(card);
    }

    if !created.is_empty() {
        let _ = app.emit("sidetray://cards-changed", ());
        if !state.is_open.load(Ordering::SeqCst) {
            state.is_open.store(true, Ordering::SeqCst);
            let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
            let ratio = state
                .width_ratio
                .lock()
                .map(|r| *r)
                .unwrap_or(MIN_DRAWER_RATIO);
            let h = app.clone();
            std::thread::spawn(move || {
                slide_drawer_window(&h, side, ratio, true, false);
                let _ = h.emit("sidetray://drawer-visibility", true);
            });
        }
    }
    Ok(created)
}

#[tauri::command]
fn get_runtime_info(state: State<'_, AppState>) -> RuntimeInfo {
    let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
    let (is_portable, data_root) = state
        .storage
        .lock()
        .map(|s| {
            (
                s.paths.is_portable,
                s.paths.data_root.to_string_lossy().to_string(),
            )
        })
        .unwrap_or_else(|_| {
            (
                false,
                AppPaths::default_data_root().to_string_lossy().to_string(),
            )
        });
    RuntimeInfo {
        is_portable,
        data_root,
        side,
    }
}

fn migrate_data_dir_to(
    app: &AppHandle,
    state: &AppState,
    target_root: PathBuf,
) -> Result<String, String> {
    let mut storage = state.storage.lock().map_err(|e| e.to_string())?;
    let old_root = storage.paths.data_root.clone();

    if old_root == target_root {
        return Ok(old_root.to_string_lossy().to_string());
    }
    if target_root.starts_with(&old_root) {
        return Err("目标目录不能是当前数据目录的子文件夹，请选择其他位置".to_string());
    }

    let mut db = state.db.lock().map_err(|e| e.to_string())?;
    // Flush SQLite WAL frames into drawer.db before copying all contents into the new directory
    db.checkpoint_wal();

    // Copy all files/subfolders inside old_root directly into target_root (not wrapping in .tuckDesk)
    copy_dir_contents(&old_root, &target_root)
        .map_err(|e| format!("复制配置文件到新目录失败: {e}"))?;

    let new_paths = AppPaths::from_root(target_root.clone())
        .map_err(|e| format!("初始化新数据目录失败: {e}"))?;
    let new_db = DrawerDatabase::open(&new_paths.db_path)
        .map_err(|e| format!("打开新目录数据库失败: {e}"))?;
    let new_blobs = BlobStore::new(new_paths.blobs_dir.clone())
        .map_err(|e| format!("初始化新目录缓存失败: {e}"))?;
    let new_journal = new_paths.recovery_dir.join("window-journal.json");
    let new_resource_journal = new_paths.recovery_dir.join("resource-journal.json");

    AppPaths::write_configured_root(&target_root)
        .map_err(|e| format!("保存新数据路径配置失败: {e}"))?;

    // Hot-swap active storage & DB handles without needing an app restart
    *db = new_db;
    storage.paths = new_paths;
    storage.journal_path = new_journal;
    storage.resource_journal_path = new_resource_journal;
    storage.blobs = new_blobs;

    let path_str = target_root.to_string_lossy().to_string();
    let _ = app.emit("sidetray://data-root-changed", &path_str);
    Ok(path_str)
}

#[tauri::command]
async fn pick_and_migrate_data_dir(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<String>, String> {
    let chosen = tauri::async_runtime::spawn_blocking(|| {
        pick_folder_with_dialog("选择 TuckDesk 数据存储文件夹")
    })
    .await
    .map_err(|e| format!("目录选择任务中断: {e}"))??;

    let Some(folder) = chosen else {
        return Ok(None);
    };
    let migrated = migrate_data_dir_to(&app, &state, PathBuf::from(folder))?;
    Ok(Some(migrated))
}

#[tauri::command]
async fn reset_data_dir(app: AppHandle, state: State<'_, AppState>) -> Result<String, String> {
    let default_root = AppPaths::default_data_root();
    migrate_data_dir_to(&app, &state, default_root)
}

#[tauri::command]
fn set_dock_side(
    app: AppHandle,
    state: State<'_, AppState>,
    side: EdgeSide,
) -> Result<EdgeSide, String> {
    {
        let mut s = state.side.lock().map_err(|e| e.to_string())?;
        *s = side;
    }
    if let Ok(db) = state.db.lock() {
        let side_str = match side {
            EdgeSide::Left => "left",
            EdgeSide::Right => "right",
        };
        let _ = db.set_setting("dock_side", side_str);
    }
    let ratio = state
        .width_ratio
        .lock()
        .map(|r| *r)
        .unwrap_or(MIN_DRAWER_RATIO);
    let open = state.is_open.load(Ordering::SeqCst);
    slide_drawer_window(&app, side, ratio, open, true);
    let _ = app.emit("sidetray://dock-side-changed", side);
    Ok(side)
}

#[tauri::command]
fn resize_drawer_by_cursor(app: AppHandle, state: State<'_, AppState>) -> Result<f64, String> {
    let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
    if let Some(new_ratio) = resize_drawer_to_cursor(&app, side) {
        if let Ok(mut r) = state.width_ratio.lock() {
            *r = new_ratio;
        }
        return Ok(new_ratio);
    }
    let cur = state
        .width_ratio
        .lock()
        .map(|r| *r)
        .unwrap_or(MIN_DRAWER_RATIO);
    Ok(cur)
}

#[tauri::command]
fn commit_drawer_width(state: State<'_, AppState>) -> Result<f64, String> {
    let cur = state
        .width_ratio
        .lock()
        .map(|r| clamp_drawer_ratio(*r))
        .unwrap_or(MIN_DRAWER_RATIO);
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.set_setting("drawer_width_ratio", &format!("{cur:.6}"))
        .map_err(|e| e.to_string())?;
    Ok(cur)
}

#[tauri::command]
fn set_card_dragging(state: State<'_, AppState>, dragging: bool) {
    state.is_dragging_card.store(dragging, Ordering::SeqCst);
}

#[tauri::command]
async fn list_cards(state: State<'_, AppState>) -> Result<Vec<DrawerCard>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.list_cards().map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_card(state: State<'_, AppState>, id: String) -> Result<Option<DrawerCard>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.get_card(&id).map_err(|e| e.to_string())
}

#[tauri::command]
async fn upsert_card(
    app: AppHandle,
    state: State<'_, AppState>,
    card: DrawerCard,
) -> Result<(), String> {
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.upsert_card(&card).map_err(|e| e.to_string())?;
    }
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(())
}

#[tauri::command]
async fn delete_card(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    if let Ok(mut cancels) = state.image_download_cancels.lock() {
        if let Some(flag) = cancels.remove(&id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
    close_desktop_sticker_window(&app, &id);
    {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.delete_card(&id).map_err(|e| e.to_string())?;
        let _ = gc_orphan_blobs(&db, &storage.blobs);
    }
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(())
}

#[tauri::command]
async fn pin_card_to_desktop(
    app: AppHandle,
    state: State<'_, AppState>,
    mut card: DrawerCard,
) -> Result<(), String> {
    if let CardPayload::PinImage {
        ref blob_hash,
        status,
        ..
    } = card.payload
    {
        if status != ImageStatus::Ready || blob_hash.is_empty() {
            return Err("图片仍在加载中或下载失败，暂无法贴到桌面".to_string());
        }
    }
    let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
    match &mut card.payload {
        CardPayload::PinNote {
            desktop_rect: Some(ref mut r),
            ..
        }
        | CardPayload::PinImage {
            desktop_rect: Some(ref mut r),
            ..
        } => {
            let (sx, sy) = sanitize_sticker_desktop_rect(&app, side, r, r.width, r.height);
            r.x = sx;
            r.y = sy;
        }
        _ => {}
    }
    card.location = CardLocation::Desktop;
    card.box_id = None;
    card.box_entered_at = None;
    card.updated_at = now_millis();
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.upsert_card(&card).map_err(|e| e.to_string())?;
    }
    open_desktop_sticker_window(&app, &card)?;
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(())
}

#[tauri::command]
async fn unpin_card_to_drawer(
    app: AppHandle,
    card_id: String,
) -> Result<(), String> {
    do_unpin_card_to_drawer(&app, &card_id, false)
}

#[tauri::command]
fn add_file_links(
    app: AppHandle,
    state: State<'_, AppState>,
    paths: Vec<String>,
) -> Result<Vec<DrawerCard>, String> {
    create_file_link_cards(&app, &state, paths)
}

#[tauri::command]
async fn pick_and_add_file_links(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<DrawerCard>, String> {
    let chosen = tauri::async_runtime::spawn_blocking(|| {
        pick_files_with_dialog("选择要放入抽屉的文件或快捷方式（支持多选）")
    })
    .await
    .map_err(|e| format!("文件选择任务中断: {e}"))??;
    create_file_link_cards(&app, &state, chosen)
}

#[tauri::command]
fn paste_clipboard_files(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<DrawerCard>, String> {
    let paths = read_clipboard_file_paths();
    if paths.is_empty() {
        return Ok(Vec::new());
    }
    create_file_link_cards(&app, &state, paths)
}

#[tauri::command]
fn open_file_link(path: String) -> Result<(), String> {
    open_file_or_shell(&path)
}

#[tauri::command]
fn open_web_url(url: String) -> Result<(), String> {
    open_http_url(&url)
}

#[tauri::command]
async fn paste_clipboard_image(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<DrawerCard>, String> {
    let blobs_dir = {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        storage.paths.blobs_dir.clone()
    };

    let decoded = tauri::async_runtime::spawn_blocking(move || {
        let Some(raw) = read_clipboard_image_bytes() else {
            return Ok(None);
        };
        let store = BlobStore::new(blobs_dir).map_err(|e| e.to_string())?;
        decode_and_store_image_with_thumb(&raw, &store).map(Some)
    })
    .await
    .map_err(|e| format!("剪贴板图片处理中断: {e}"))??;

    let Some(stored) = decoded else {
        return Ok(None);
    };

    let now = now_millis();
    let card = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let (pile_x, pile_y, z_index, sort_order) = next_pile_slot(&db);
        let card = DrawerCard {
            id: uuid::Uuid::new_v4().to_string(),
            title: "剪贴板图片".to_string(),
            kind: CardKind::Pin,
            location: CardLocation::Drawer,
            workspace_id: None,
            box_id: None,
            box_entered_at: None,
            sort_order,
            pile_x,
            pile_y,
            z_index,
            rotation: 0.0,
            scale: 1.0,
            created_at: now,
            updated_at: now,
            is_starred: false,
            expires_at: None,
            payload: CardPayload::PinImage {
                blob_hash: stored.blob_hash,
                thumbnail_blob_hash: stored.thumbnail_blob_hash,
                mime: stored.mime_type,
                width: stored.width,
                height: stored.height,
                desktop_rect: None,
                opacity: 1.0,
                preview_data_url: None,
                source_url: None,
                source_page: None,
                status: ImageStatus::Ready,
                error: None,
            },
        };
        db.upsert_card(&card).map_err(|e| e.to_string())?;
        card
    };

    let _ = app.emit("sidetray://cards-changed", ());
    Ok(Some(card))
}

#[tauri::command]
async fn start_card_outbound_drag(
    state: State<'_, AppState>,
    card_id: String,
) -> Result<bool, String> {
    let card = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.get_card(&card_id)
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "找不到该卡片".to_string())?
    };

    let target_path = match card.payload {
        CardPayload::DropFile { file_path, .. } => file_path,
        CardPayload::PinImage { blob_hash, .. } => {
            let storage = state.storage.lock().map_err(|e| e.to_string())?;
            storage
                .blobs
                .resolve_any(&blob_hash)
                .map(|(p, _)| p)
                .unwrap_or_else(|| storage.blobs.resolve(&blob_hash, "png"))
                .to_string_lossy()
                .to_string()
        }
        CardPayload::Window {
            thumbnail_hash: Some(h),
            ..
        } => {
            let storage = state.storage.lock().map_err(|e| e.to_string())?;
            storage
                .blobs
                .resolve(&h, "png")
                .to_string_lossy()
                .to_string()
        }
        _ => return Err("当前卡片类型不支持拖出文件到其他软件".to_string()),
    };

    if !std::path::Path::new(&target_path).exists() {
        return Err(format!("找不到目标文件：{target_path}"));
    }

    // Allow drawer auto-hide / external windows to receive focus naturally during outbound drag
    // and suppress inbound SysDragImage overlay on our own drawer while dragging out.
    state.is_dragging_card.store(false, Ordering::SeqCst);
    state.outbound_drag_active.store(true, Ordering::SeqCst);
    let outbound_flag = state.outbound_drag_active.clone();

    let res = tauri::async_runtime::spawn_blocking(move || {
        let r = start_outbound_file_drag(vec![target_path]);
        outbound_flag.store(false, Ordering::SeqCst);
        r
    })
    .await
    .map_err(|e| {
        state.outbound_drag_active.store(false, Ordering::SeqCst);
        format!("原生拖出任务中断: {e}")
    })?;
    res
}

fn handle_universal_ole_drop(app: AppHandle, payload: OleDroppedPayload, from_beacon: bool) {
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let mut toast_msg: Option<String> = None;

        match payload {
            OleDroppedPayload::Files(paths) => {
                if let Ok(added) = create_file_link_cards(&app, &state, paths) {
                    if !added.is_empty() {
                        toast_msg = Some(format!("已收纳 {} 个文件到抽屉", added.len()));
                    }
                }
            }
            OleDroppedPayload::ImageBytes {
                bytes: raw,
                mime_type: _,
                source_url,
                source_page,
                title,
            } => {
                let blobs_dir = state
                    .storage
                    .lock()
                    .ok()
                    .map(|s| s.paths.blobs_dir.clone());
                if let Some(dir) = blobs_dir {
                    if let Ok(store) = BlobStore::new(dir) {
                        if let Ok(stored) = decode_and_store_image_with_thumb(&raw, &store) {
                            let host_hint = source_page
                                .as_deref()
                                .or(source_url.as_deref())
                                .map(extract_host_label);
                            let card_title = title
                                .map(|s| s.trim().to_string())
                                .filter(|s| !s.is_empty())
                                .or(host_hint)
                                .unwrap_or_else(|| "拖入图片".to_string());
                            let now = now_millis();
                            if let Ok(db) = state.db.lock() {
                                let (pile_x, pile_y, z_index, sort_order) = next_pile_slot(&db);
                                let card = DrawerCard {
                                    id: uuid::Uuid::new_v4().to_string(),
                                    title: card_title,
                                    kind: CardKind::Pin,
                                    location: CardLocation::Drawer,
                                    workspace_id: None,
                                    box_id: None,
                                    box_entered_at: None,
                                    sort_order,
                                    pile_x,
                                    pile_y,
                                    z_index,
                                    rotation: 0.0,
                                    scale: 1.0,
                                    created_at: now,
                                    updated_at: now,
                                    is_starred: false,
                                    expires_at: None,
                                    payload: CardPayload::PinImage {
                                        blob_hash: stored.blob_hash,
                                        thumbnail_blob_hash: stored.thumbnail_blob_hash,
                                        mime: stored.mime_type,
                                        width: stored.width,
                                        height: stored.height,
                                        desktop_rect: None,
                                        opacity: 1.0,
                                        preview_data_url: None,
                                        source_url: source_url.filter(|s| !s.trim().is_empty()),
                                        source_page: source_page.filter(|s| !s.trim().is_empty()),
                                        status: ImageStatus::Ready,
                                        error: None,
                                    },
                                };
                                if db.upsert_card(&card).is_ok() {
                                    toast_msg = Some("已收纳图片到抽屉".to_string());
                                }
                            }
                        }
                    }
                }
            }
            OleDroppedPayload::WebImage {
                image_url,
                page_url,
                title,
            } => {
                if image_url.starts_with("data:image/") {
                    let blobs_dir = state
                        .storage
                        .lock()
                        .ok()
                        .map(|s| s.paths.blobs_dir.clone());
                    let stored = decode_data_url_bytes(&image_url).and_then(|raw| {
                        let dir = blobs_dir.ok_or_else(|| "无法访问缓存目录".to_string())?;
                        let store = BlobStore::new(dir).map_err(|e| e.to_string())?;
                        decode_and_store_image_with_thumb(&raw, &store)
                    });
                    if let Ok(stored) = stored {
                        let card_title = title
                            .map(|s| s.trim().to_string())
                            .filter(|s| !s.is_empty())
                            .unwrap_or_else(|| "网页图片".to_string());
                        let now = now_millis();
                        if let Ok(db) = state.db.lock() {
                            let (pile_x, pile_y, z_index, sort_order) = next_pile_slot(&db);
                            let card = DrawerCard {
                                id: uuid::Uuid::new_v4().to_string(),
                                title: card_title,
                                kind: CardKind::Pin,
                                location: CardLocation::Drawer,
                                workspace_id: None,
                                box_id: None,
                                box_entered_at: None,
                                sort_order,
                                pile_x,
                                pile_y,
                                z_index,
                                rotation: 0.0,
                                scale: 1.0,
                                created_at: now,
                                updated_at: now,
                                is_starred: false,
                                expires_at: None,
                                payload: CardPayload::PinImage {
                                    blob_hash: stored.blob_hash,
                                    thumbnail_blob_hash: stored.thumbnail_blob_hash,
                                    mime: stored.mime_type,
                                    width: stored.width,
                                    height: stored.height,
                                    desktop_rect: None,
                                    opacity: 1.0,
                                    preview_data_url: None,
                                    source_url: None,
                                    source_page: page_url.filter(|s| !s.trim().is_empty()),
                                    status: ImageStatus::Ready,
                                    error: None,
                                },
                            };
                            if db.upsert_card(&card).is_ok() {
                                toast_msg = Some("已收纳网页图片到抽屉".to_string());
                            }
                        }
                    }
                } else if let Ok(card) = create_pending_web_image_card(
                    &app,
                    &state,
                    image_url,
                    page_url,
                    title,
                ) {
                    let _ = card;
                    toast_msg = Some("已加入图片卡片，后台下载中…".to_string());
                }
            }
            OleDroppedPayload::WebLink { url, title } => {
                let caller_title = title
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                let keep_title = caller_title.is_some();
                let card_title = caller_title.unwrap_or_else(|| extract_host_label(&url));
                let now = now_millis();
                let mut enrich_id: Option<String> = None;
                if let Ok(db) = state.db.lock() {
                    let (pile_x, pile_y, z_index, sort_order) = next_pile_slot(&db);
                    let card = DrawerCard {
                        id: uuid::Uuid::new_v4().to_string(),
                        title: card_title,
                        kind: CardKind::Drop,
                        location: CardLocation::Drawer,
                        workspace_id: None,
                        box_id: None,
                        box_entered_at: None,
                        sort_order,
                        pile_x,
                        pile_y,
                        z_index,
                        rotation: 0.0,
                        scale: 1.0,
                        created_at: now,
                        updated_at: now,
                        is_starred: false,
                        expires_at: None,
                        payload: CardPayload::DropText {
                            content: url.clone(),
                            is_url: true,
                            icon_hash: None,
                        },
                    };
                    if db.upsert_card(&card).is_ok() {
                        enrich_id = Some(card.id);
                        toast_msg = Some("已收纳网页链接到抽屉".to_string());
                    }
                }
                if let Some(cid) = enrich_id {
                    spawn_web_link_enrichment(app.clone(), cid, url, keep_title);
                }
            }
            OleDroppedPayload::PlainText(text) => {
                let first_line = text
                    .lines()
                    .map(str::trim)
                    .find(|l| !l.is_empty())
                    .unwrap_or("文字摘录");
                let card_title = if first_line.chars().count() > 18 {
                    format!("{}…", first_line.chars().take(18).collect::<String>())
                } else {
                    first_line.to_string()
                };
                let now = now_millis();
                if let Ok(db) = state.db.lock() {
                    let (pile_x, pile_y, z_index, sort_order) = next_pile_slot(&db);
                    let card = DrawerCard {
                        id: uuid::Uuid::new_v4().to_string(),
                        title: card_title,
                        kind: CardKind::Pin,
                        location: CardLocation::Drawer,
                        workspace_id: None,
                        box_id: None,
                        box_entered_at: None,
                        sort_order,
                        pile_x,
                        pile_y,
                        z_index,
                        rotation: 0.0,
                        scale: 1.0,
                        created_at: now,
                        updated_at: now,
                        is_starred: false,
                        expires_at: None,
                        payload: CardPayload::PinNote {
                            content: text,
                            language: None,
                            desktop_rect: None,
                            opacity: 1.0,
                            drawer_width: None,
                            drawer_height: None,
                        },
                    };
                    if db.upsert_card(&card).is_ok() {
                        toast_msg = Some("已收纳文字为便签".to_string());
                    }
                }
            }
        }

        let _ = app.emit("sidetray://cards-changed", ());
        if from_beacon {
            let _ = app.emit("sidetray://beacon-dropped-ok", ());
        }
        if let Some(msg) = toast_msg {
            let _ = app.emit("sidetray://toast", msg);
        }
    });
}

fn next_pile_slot(db: &DrawerDatabase) -> (f64, f64, i64, i64) {
    let existing = db.list_cards().unwrap_or_default();
    let max_z = existing.iter().map(|c| c.z_index).max().unwrap_or(1);
    let count = existing.len() as i64;
    let pile_x = 34.0 + ((count % 5) as f64) * 26.0;
    let pile_y = 32.0 + ((count % 6) as f64) * 28.0;
    (pile_x, pile_y, max_z + 1, count + 1)
}

fn extract_host_label(url: &str) -> String {
    let trimmed = url.trim();
    let rest = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or(trimmed);
    let host = rest.split('/').next().unwrap_or("网页链接");
    let host = host.strip_prefix("www.").unwrap_or(host);
    if host.is_empty() {
        "网页链接".to_string()
    } else {
        host.to_string()
    }
}

fn decode_data_url_bytes(data_url: &str) -> Result<Vec<u8>, String> {
    use base64::Engine as _;
    let (_, b64) = data_url
        .split_once("base64,")
        .ok_or_else(|| "不支持的图片数据格式".to_string())?;
    base64::engine::general_purpose::STANDARD
        .decode(b64.trim())
        .map_err(|e| format!("图片 base64 解码失败: {e}"))
}

fn spawn_web_link_enrichment(app: AppHandle, card_id: String, url: String, keep_title: bool) {
    std::thread::spawn(move || {
        let Ok(meta) = fetch_page_meta(&url) else {
            return;
        };

        let icon_hash = if let Some(icon_url) = meta.icon_url.as_deref() {
            let blobs_dir = app
                .state::<AppState>()
                .storage
                .lock()
                .ok()
                .map(|s| s.paths.blobs_dir.clone());
            if let Some(dir) = blobs_dir {
                fetch_url_bytes(icon_url, Some(&url), IMAGE_ACCEPT_HEADER, 512 * 1024)
                    .ok()
                    .and_then(|raw| {
                        let store = BlobStore::new(dir).ok()?;
                        decode_and_store_image(&raw, &store).ok().map(|(h, _, _)| h)
                    })
            } else {
                None
            }
        } else {
            None
        };

        if icon_hash.is_none() && (keep_title || meta.title.is_none()) {
            return;
        }

        let state = app.state::<AppState>();
        let mut updated = false;
        if let Ok(db) = state.db.lock() {
            if let Ok(Some(mut card)) = db.get_card(&card_id) {
                if let CardPayload::DropText {
                    is_url: true,
                    icon_hash: ref mut stored_icon,
                    ..
                } = card.payload
                {
                    if let Some(h) = icon_hash {
                        *stored_icon = Some(h);
                        updated = true;
                    }
                    if !keep_title {
                        if let Some(t) = meta.title {
                            card.title = t;
                            updated = true;
                        }
                    }
                    if updated {
                        card.updated_at = now_millis();
                        let _ = db.upsert_card(&card);
                    }
                }
            }
        }

        if updated {
            let _ = app.emit("sidetray://cards-changed", ());
        }
    });
}

#[tauri::command]
async fn check_missing_file_links(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    let candidates: Vec<(String, String)> = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.list_cards()
            .map_err(|e| e.to_string())?
            .into_iter()
            .filter_map(|c| match c.payload {
                CardPayload::DropFile { file_path, .. } => Some((c.id, file_path)),
                _ => None,
            })
            .collect()
    };

    if candidates.is_empty() {
        return Ok(Vec::new());
    }

    tauri::async_runtime::spawn_blocking(move || {
        candidates
            .into_iter()
            .filter(|(_, p)| !std::path::Path::new(p).exists())
            .map(|(id, _)| id)
            .collect()
    })
    .await
    .map_err(|e| format!("检查失效文件快捷方式中断: {e}"))
}

#[tauri::command]
async fn purge_missing_file_links(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<usize, String> {
    let missing = check_missing_file_links(state.clone()).await?;
    if missing.is_empty() {
        return Ok(0);
    }

    let removed = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let mut count = 0usize;
        for id in &missing {
            if db.delete_card(id).is_ok() {
                count += 1;
            }
        }
        count
    };

    if removed > 0 {
        let _ = app.emit("sidetray://cards-changed", ());
    }
    Ok(removed)
}

#[tauri::command]
async fn add_web_link_card(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    title: Option<String>,
) -> Result<DrawerCard, String> {
    let clean_url = url.trim().to_string();
    if !(clean_url.starts_with("http://") || clean_url.starts_with("https://")) {
        return Err("仅支持收纳 http:// 或 https:// 网页链接".to_string());
    }
    let caller_title = title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let keep_title = caller_title.is_some();
    let card_title = caller_title.unwrap_or_else(|| extract_host_label(&clean_url));

    let now = now_millis();
    let card = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let (pile_x, pile_y, z_index, sort_order) = next_pile_slot(&db);
        let card = DrawerCard {
            id: uuid::Uuid::new_v4().to_string(),
            title: card_title,
            kind: CardKind::Drop,
            location: CardLocation::Drawer,
            workspace_id: None,
            box_id: None,
            box_entered_at: None,
            sort_order,
            pile_x,
            pile_y,
            z_index,
            rotation: 0.0,
            scale: 1.0,
            created_at: now,
            updated_at: now,
            is_starred: false,
            expires_at: None,
            payload: CardPayload::DropText {
                content: clean_url.clone(),
                is_url: true,
                icon_hash: None,
            },
        };
        db.upsert_card(&card).map_err(|e| e.to_string())?;
        card
    };

    let _ = app.emit("sidetray://cards-changed", ());
    spawn_web_link_enrichment(app.clone(), card.id.clone(), clean_url, keep_title);
    Ok(card)
}

#[tauri::command]
async fn add_inline_image_card(
    app: AppHandle,
    state: State<'_, AppState>,
    data_url: String,
    title: Option<String>,
    source_url: Option<String>,
) -> Result<DrawerCard, String> {
    let blobs_dir = {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        storage.paths.blobs_dir.clone()
    };

    let stored = tauri::async_runtime::spawn_blocking(move || {
        let raw = decode_data_url_bytes(&data_url)?;
        let store = BlobStore::new(blobs_dir).map_err(|e| e.to_string())?;
        decode_and_store_image_with_thumb(&raw, &store)
    })
    .await
    .map_err(|e| format!("图片处理任务中断: {e}"))??;

    let card_title = title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "粘贴图片".to_string());
    let now = now_millis();

    let card = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let (pile_x, pile_y, z_index, sort_order) = next_pile_slot(&db);
        let card = DrawerCard {
            id: uuid::Uuid::new_v4().to_string(),
            title: card_title,
            kind: CardKind::Pin,
            location: CardLocation::Drawer,
            workspace_id: None,
            box_id: None,
            box_entered_at: None,
            sort_order,
            pile_x,
            pile_y,
            z_index,
            rotation: 0.0,
            scale: 1.0,
            created_at: now,
            updated_at: now,
            is_starred: false,
            expires_at: None,
            payload: CardPayload::PinImage {
                blob_hash: stored.blob_hash,
                thumbnail_blob_hash: stored.thumbnail_blob_hash,
                mime: stored.mime_type,
                width: stored.width,
                height: stored.height,
                desktop_rect: None,
                opacity: 1.0,
                preview_data_url: None,
                source_url: source_url.filter(|s| !s.trim().is_empty()),
                source_page: None,
                status: ImageStatus::Ready,
                error: None,
            },
        };
        db.upsert_card(&card).map_err(|e| e.to_string())?;
        card
    };

    let _ = app.emit("sidetray://cards-changed", ());
    Ok(card)
}

fn create_pending_web_image_card(
    app: &AppHandle,
    state: &AppState,
    image_url: String,
    page_url: Option<String>,
    title: Option<String>,
) -> Result<DrawerCard, String> {
    let clean_img = image_url.trim().to_string();
    if !(clean_img.starts_with("http://")
        || clean_img.starts_with("https://")
        || clean_img.starts_with("//"))
    {
        return Err("仅支持 http:// 或 https:// 图片链接".to_string());
    }
    let clean_page = page_url
        .map(|s| s.trim().to_string())
        .filter(|s| s.starts_with("http://") || s.starts_with("https://"));

    let host_label = extract_host_label(clean_page.as_deref().unwrap_or(&clean_img));
    let card_title = title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| host_label.clone());
    let now = now_millis();

    let card = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let (pile_x, pile_y, z_index, sort_order) = next_pile_slot(&db);
        let card = DrawerCard {
            id: uuid::Uuid::new_v4().to_string(),
            title: card_title,
            kind: CardKind::Pin,
            location: CardLocation::Drawer,
            workspace_id: None,
            box_id: None,
            box_entered_at: None,
            sort_order,
            pile_x,
            pile_y,
            z_index,
            rotation: 0.0,
            scale: 1.0,
            created_at: now,
            updated_at: now,
            is_starred: false,
            expires_at: None,
            payload: CardPayload::PinImage {
                blob_hash: String::new(),
                thumbnail_blob_hash: None,
                mime: String::new(),
                width: 0,
                height: 0,
                desktop_rect: None,
                opacity: 1.0,
                preview_data_url: None,
                source_url: Some(clean_img.clone()),
                source_page: clean_page.clone(),
                status: ImageStatus::Pending,
                error: None,
            },
        };
        db.upsert_card(&card).map_err(|e| e.to_string())?;
        card
    };

    let _ = app.emit("sidetray://cards-changed", ());
    spawn_async_image_download(app.clone(), card.id.clone(), clean_img, clean_page);
    Ok(card)
}

fn spawn_async_image_download(
    app: AppHandle,
    card_id: String,
    image_url: String,
    source_page: Option<String>,
) {
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let state = app.state::<AppState>();
        if let Ok(mut map) = state.image_download_cancels.lock() {
            if let Some(prev) = map.insert(card_id.clone(), cancel_flag.clone()) {
                prev.store(true, Ordering::SeqCst);
            }
        }
        // Mark card as Downloading immediately
        if let Ok(db) = state.db.lock() {
            if let Ok(Some(mut card)) = db.get_card(&card_id) {
                if let CardPayload::PinImage {
                    ref mut status,
                    ref mut error,
                    ..
                } = card.payload
                {
                    *status = ImageStatus::Downloading;
                    *error = None;
                    card.updated_at = now_millis();
                    let _ = db.upsert_card(&card);
                }
            }
        };
    }
    let _ = app.emit("sidetray://cards-changed", ());

    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let blobs_dir = state
            .storage
            .lock()
            .ok()
            .map(|s| s.paths.blobs_dir.clone());

        let try_fetch_and_decode = |url: &str, dir: &std::path::PathBuf| {
            let raw = fetch_remote_image_bytes_cancellable(
                url,
                source_page.as_deref(),
                Some(&cancel_flag),
            )?;
            if cancel_flag.load(Ordering::SeqCst) {
                return Err("已取消下载".to_string());
            }
            let store = BlobStore::new(dir.clone()).map_err(|e| e.to_string())?;
            decode_and_store_image_with_thumb(&raw, &store)
        };

        let outcome = match blobs_dir {
            None => Err("无法访问缓存目录".to_string()),
            Some(ref dir) => {
                let mut res = try_fetch_and_decode(&image_url, dir);
                if res.is_err() && !cancel_flag.load(Ordering::SeqCst) {
                    for fallback_url in build_cdn_fallback_urls(&image_url) {
                        if cancel_flag.load(Ordering::SeqCst) {
                            break;
                        }
                        if let Ok(stored) = try_fetch_and_decode(&fallback_url, dir) {
                            res = Ok(stored);
                            break;
                        }
                    }
                }
                res
            }
        };

        // Clean up cancel registry entry if it still points to our flag
        if let Ok(mut map) = state.image_download_cancels.lock() {
            if let Some(existing) = map.get(&card_id) {
                if Arc::ptr_eq(existing, &cancel_flag) {
                    map.remove(&card_id);
                }
            }
        }

        // Guard: if this task was cancelled (e.g. card deleted or superseded by retry), abort cleanly
        if cancel_flag.load(Ordering::SeqCst) {
            return;
        }

        let mut changed = false;
        if let Ok(db) = state.db.lock() {
            // Re-verify card still exists so an expired task NEVER resurrects a deleted card
            if let Ok(Some(mut card)) = db.get_card(&card_id) {
                if let CardPayload::PinImage {
                    ref mut blob_hash,
                    ref mut thumbnail_blob_hash,
                    ref mut mime,
                    ref mut width,
                    ref mut height,
                    ref mut status,
                    ref mut error,
                    ..
                } = card.payload
                {
                    match outcome {
                        Ok(stored) => {
                            *blob_hash = stored.blob_hash;
                            *thumbnail_blob_hash = stored.thumbnail_blob_hash;
                            *mime = stored.mime_type;
                            *width = stored.width;
                            *height = stored.height;
                            *status = ImageStatus::Ready;
                            *error = None;
                        }
                        Err(err_msg) => {
                            let is_unavail = err_msg.contains("HTTP 401")
                                || err_msg.contains("HTTP 403")
                                || err_msg.contains("HTTP 404")
                                || err_msg.contains("HTTP 410")
                                || err_msg.contains("非图片内容");
                            *status = if is_unavail {
                                ImageStatus::Unavailable
                            } else {
                                ImageStatus::Failed
                            };
                            *error = Some(err_msg);
                        }
                    }
                    card.updated_at = now_millis();
                    if db.upsert_card(&card).is_ok() {
                        changed = true;
                    }
                }
            }
        }

        if changed {
            let _ = app.emit("sidetray://cards-changed", ());
        }
    });
}

#[tauri::command]
async fn add_web_image_card(
    app: AppHandle,
    state: State<'_, AppState>,
    image_url: String,
    page_url: Option<String>,
    title: Option<String>,
) -> Result<DrawerCard, String> {
    let trimmed_img = image_url.trim().to_string();
    if trimmed_img.starts_with("data:image/") {
        return add_inline_image_card(app, state, trimmed_img, title, page_url).await;
    }
    create_pending_web_image_card(&app, &state, trimmed_img, page_url, title)
}

#[tauri::command]
async fn retry_image_card_download(
    app: AppHandle,
    state: State<'_, AppState>,
    card_id: String,
) -> Result<(), String> {
    let (image_url, source_page) = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let card = db
            .get_card(&card_id)
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "找不到该图片卡片".to_string())?;
        match card.payload {
            CardPayload::PinImage {
                source_url: Some(url),
                source_page,
                ..
            } if !url.trim().is_empty() => (url, source_page),
            _ => return Err("该卡片没有可重试的图片链接".to_string()),
        }
    };

    spawn_async_image_download(app, card_id, image_url, source_page);
    Ok(())
}

#[tauri::command]
async fn cancel_image_card_download(
    app: AppHandle,
    state: State<'_, AppState>,
    card_id: String,
) -> Result<(), String> {
    if let Ok(mut cancels) = state.image_download_cancels.lock() {
        if let Some(flag) = cancels.remove(&card_id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
    let mut changed = false;
    if let Ok(db) = state.db.lock() {
        if let Ok(Some(mut card)) = db.get_card(&card_id) {
            if let CardPayload::PinImage {
                ref blob_hash,
                ref mut status,
                ref mut error,
                ..
            } = card.payload
            {
                if blob_hash.is_empty() {
                    *status = ImageStatus::Failed;
                    *error = Some("已取消下载".to_string());
                    card.updated_at = now_millis();
                    if db.upsert_card(&card).is_ok() {
                        changed = true;
                    }
                }
            }
        }
    }
    if changed {
        let _ = app.emit("sidetray://cards-changed", ());
    }
    Ok(())
}

#[tauri::command]
fn reveal_file_link(path: String) -> Result<(), String> {
    reveal_in_explorer(&path)
}

#[tauri::command]
async fn export_note_file(
    title: String,
    content: String,
    format: String,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || export_note_with_dialog(&title, &content, &format))
        .await
        .map_err(|e| format!("导出任务中断: {e}"))?
}

#[tauri::command]
fn reorder_cards(state: State<'_, AppState>, ordered_ids: Vec<String>) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|e| e.to_string())?;
    db.reorder_cards(&ordered_ids).map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_drawer(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let next = !state.is_open.load(Ordering::SeqCst);
    state.is_open.store(next, Ordering::SeqCst);
    let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
    let ratio = state
        .width_ratio
        .lock()
        .map(|r| *r)
        .unwrap_or(MIN_DRAWER_RATIO);
    let app_clone = app.clone();
    std::thread::spawn(move || {
        if next {
            reconcile_stashed_windows(&app_clone);
        }
        slide_drawer_window(&app_clone, side, ratio, next, false);
        let _ = app_clone.emit("sidetray://drawer-visibility", next);
    });
    Ok(next)
}

#[tauri::command]
fn close_drawer(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if !state.is_open.swap(false, Ordering::SeqCst) {
        return Ok(());
    }
    let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
    let ratio = state
        .width_ratio
        .lock()
        .map(|r| *r)
        .unwrap_or(MIN_DRAWER_RATIO);
    let app_clone = app.clone();
    std::thread::spawn(move || {
        slide_drawer_window(&app_clone, side, ratio, false, false);
        let _ = app_clone.emit("sidetray://drawer-visibility", false);
    });
    Ok(())
}

fn sync_tray_shortcut_labels(state: &AppState, cfg: &ShortcutConfig) {
    if let Ok(slot) = state.tray_open_item.lock() {
        if let Some(item) = slot.as_ref() {
            let _ = item.set_text(format!("打开 / 收起抽屉 ({})", cfg.toggle_drawer));
        }
    }
    if let Ok(slot) = state.tray_capture_item.lock() {
        if let Some(item) = slot.as_ref() {
            let _ = item.set_text(format!("快捷截图贴图 ({})", cfg.capture_screen));
        }
    }
}

fn register_single_toggle(app: &AppHandle, combo: &str) -> Result<(), String> {
    let h_toggle = app.clone();
    app.global_shortcut()
        .on_shortcut(combo, move |_app, _sc, event| {
            if event.state == ShortcutState::Pressed {
                let state = h_toggle.state::<AppState>();
                let next = !state.is_open.load(Ordering::SeqCst);
                state.is_open.store(next, Ordering::SeqCst);
                let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
                let ratio = state
                    .width_ratio
                    .lock()
                    .map(|r| *r)
                    .unwrap_or(MIN_DRAWER_RATIO);
                let h = h_toggle.clone();
                std::thread::spawn(move || {
                    slide_drawer_window(&h, side, ratio, next, false);
                    let _ = h.emit("sidetray://drawer-visibility", next);
                });
            }
        })
        .map_err(|e| format!("「打开/收起抽屉」快捷键 {combo} 注册失败（可能已被其他程序占用）：{e}"))
}

fn register_single_stash(app: &AppHandle, combo: &str) -> Result<(), String> {
    let h_stash = app.clone();
    app.global_shortcut()
        .on_shortcut(combo, move |_app, _sc, event| {
            if event.state == ShortcutState::Pressed {
                let h = h_stash.clone();
                std::thread::spawn(move || {
                    if let Err(err) = do_stash_under_cursor(&h) {
                        let _ = h.emit("sidetray://toast", err);
                    }
                });
            }
        })
        .map_err(|e| format!("「收纳指向软件」快捷键 {combo} 注册失败（可能已被其他程序占用）：{e}"))
}

fn register_single_capture(app: &AppHandle, combo: &str) -> Result<(), String> {
    let h_cap = app.clone();
    app.global_shortcut()
        .on_shortcut(combo, move |_app, _sc, event| {
            if event.state == ShortcutState::Pressed {
                let h = h_cap.clone();
                std::thread::spawn(move || {
                    let _ = launch_capture_overlay(&h);
                });
            }
        })
        .map_err(|e| format!("「快捷截图贴图」快捷键 {combo} 注册失败（可能已被其他程序占用）：{e}"))
}

fn apply_shortcuts_strict(app: &AppHandle, cfg: &ShortcutConfig) -> Result<(), String> {
    let a = cfg.toggle_drawer.trim().to_ascii_lowercase();
    let b = cfg.stash_window.trim().to_ascii_lowercase();
    let c = cfg.capture_screen.trim().to_ascii_lowercase();
    if a.is_empty() || b.is_empty() || c.is_empty() {
        return Err("快捷键不能为空".to_string());
    }
    if a == b || a == c || b == c {
        return Err("不同功能不能设置相同的快捷键".to_string());
    }

    let _ = app.global_shortcut().unregister_all();
    register_single_toggle(app, cfg.toggle_drawer.trim())?;
    register_single_stash(app, cfg.stash_window.trim())?;
    register_single_capture(app, cfg.capture_screen.trim())?;
    Ok(())
}

fn apply_shortcuts_best_effort(app: &AppHandle, cfg: &ShortcutConfig) {
    let _ = app.global_shortcut().unregister_all();
    let _ = register_single_toggle(app, cfg.toggle_drawer.trim());
    let _ = register_single_stash(app, cfg.stash_window.trim());
    let _ = register_single_capture(app, cfg.capture_screen.trim());
}

#[tauri::command]
fn get_shortcuts(state: State<'_, AppState>) -> ShortcutConfig {
    state
        .shortcuts
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default()
}

#[tauri::command]
fn set_shortcuts_paused(
    app: AppHandle,
    state: State<'_, AppState>,
    paused: bool,
) -> Result<(), String> {
    if paused {
        let _ = app.global_shortcut().unregister_all();
    } else {
        let cfg = state
            .shortcuts
            .lock()
            .map(|s| s.clone())
            .unwrap_or_default();
        apply_shortcuts_best_effort(&app, &cfg);
    }
    Ok(())
}

#[tauri::command]
fn update_shortcuts(
    app: AppHandle,
    state: State<'_, AppState>,
    config: ShortcutConfig,
) -> Result<ShortcutConfig, String> {
    let prev = state
        .shortcuts
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();

    let normalized = ShortcutConfig {
        toggle_drawer: config.toggle_drawer.trim().to_string(),
        stash_window: config.stash_window.trim().to_string(),
        capture_screen: config.capture_screen.trim().to_string(),
    };

    if let Err(err) = apply_shortcuts_strict(&app, &normalized) {
        // Roll back to previous working shortcuts on conflict/error
        apply_shortcuts_best_effort(&app, &prev);
        return Err(err);
    }

    if let Ok(mut slot) = state.shortcuts.lock() {
        *slot = normalized.clone();
    }
    if let Ok(db) = state.db.lock() {
        let _ = db.set_setting("shortcut_toggle_drawer", &normalized.toggle_drawer);
        let _ = db.set_setting("shortcut_stash_window", &normalized.stash_window);
        let _ = db.set_setting("shortcut_capture_screen", &normalized.capture_screen);
    }
    sync_tray_shortcut_labels(&state, &normalized);
    let _ = app.emit("sidetray://shortcuts-changed", &normalized);
    Ok(normalized)
}

#[tauri::command]
fn reset_shortcuts(app: AppHandle, state: State<'_, AppState>) -> Result<ShortcutConfig, String> {
    update_shortcuts(app, state, ShortcutConfig::default())
}

#[tauri::command]
fn set_manual_silent(state: State<'_, AppState>, silent: bool) -> Result<bool, String> {
    let mut guard = state.guard_config.lock().map_err(|e| e.to_string())?;
    guard.manual_silent = silent;
    Ok(guard.manual_silent)
}

#[tauri::command]
async fn stash_cursor_window(app: AppHandle) -> Result<DrawerCard, String> {
    tauri::async_runtime::spawn_blocking(move || do_stash_under_cursor(&app))
        .await
        .map_err(|e| format!("窗口收纳任务中断: {e}"))?
}

/// Reconcile all stashed WindowCards against live OS windows:
/// - If a stashed window broke out on its own (e.g. via notification/tray popup) or was closed,
///   lift its background EcoQoS throttle, remove it from recovery journal, and delete the stale card.
/// - If duplicate WindowCards exist for the same HWND, keep only the newest still-hidden one.
fn reconcile_stashed_windows(app: &AppHandle) -> usize {
    let state = app.state::<AppState>();

    // Snapshot window cards from DB without holding the lock during Win32 inspection
    let window_cards: Vec<(String, i64, WindowIdentity, Option<String>)> = {
        let Ok(db) = state.db.lock() else {
            return 0;
        };
        let Ok(cards) = db.list_cards() else {
            return 0;
        };
        cards
            .into_iter()
            .filter_map(|c| match c.payload {
                CardPayload::Window {
                    identity,
                    thumbnail_hash,
                    ..
                } => Some((c.id, c.updated_at, identity, thumbnail_hash)),
                _ => None,
            })
            .collect()
    };

    // Always prune released-window Box bindings once the user closes that window
    if let Ok(mut map) = state.released_window_boxes.lock() {
        if !map.is_empty() {
            map.retain(|_, binding| {
                inspect_window_live_state(&binding.identity) != WindowLiveState::ClosedOrChanged
            });
        }
    }

    if window_cards.is_empty() {
        return 0;
    }

    // Group by HWND to detect duplicates; newest updated_at wins if the window is still hidden.
    let mut newest_by_hwnd: HashMap<isize, (String, i64)> = HashMap::new();
    for (id, updated_at, identity, _) in &window_cards {
        match newest_by_hwnd.get(&identity.hwnd) {
            Some((_, prev_ts)) if *prev_ts >= *updated_at => {}
            _ => {
                newest_by_hwnd.insert(identity.hwnd, (id.clone(), *updated_at));
            }
        }
    }

    let (journal_path, resource_journal_path) = {
        let Ok(storage) = state.storage.lock() else {
            return 0;
        };
        (
            storage.journal_path.clone(),
            storage.resource_journal_path.clone(),
        )
    };

    let mut to_remove: Vec<(String, Option<String>)> = Vec::new();
    let mut cleaned_hwnds: HashSet<isize> = HashSet::new();

    for (id, _, identity, thumb_hash) in window_cards {
        let is_newest_for_hwnd = newest_by_hwnd
            .get(&identity.hwnd)
            .map(|(keep_id, _)| keep_id == &id)
            .unwrap_or(false);

        let live_state = inspect_window_live_state(&identity);
        match live_state {
            WindowLiveState::StillHidden => {
                if !is_newest_for_hwnd {
                    // Older duplicate of an actively hidden window: remove card only, keep journal/throttle
                    to_remove.push((id, thumb_hash));
                }
            }
            WindowLiveState::EscapedVisible | WindowLiveState::ClosedOrChanged => {
                if cleaned_hwnds.insert(identity.hwnd) {
                    restore_process_resources(&resource_journal_path, identity.pid);
                    remove_from_journal(&journal_path, identity.hwnd);
                }
                to_remove.push((id, thumb_hash));
            }
        }
    }

    if to_remove.is_empty() {
        return 0;
    }

    let removed_count = to_remove.len();
    let orphan_hashes: Vec<String> = {
        let Ok(db) = state.db.lock() else {
            return 0;
        };
        let mut candidate_thumbs: Vec<String> = Vec::new();
        for (id, thumb) in to_remove {
            let _ = db.delete_card(&id);
            if let Some(h) = thumb {
                candidate_thumbs.push(h);
            }
        }
        if candidate_thumbs.is_empty() {
            Vec::new()
        } else {
            let live = collect_live_blob_hashes(&db);
            candidate_thumbs
                .into_iter()
                .filter(|h| !live.contains(h))
                .collect()
        }
    };

    if !orphan_hashes.is_empty() {
        if let Ok(storage) = state.storage.lock() {
            for h in orphan_hashes {
                let _ = storage.blobs.remove_by_hash(&h);
            }
        }
    }

    let _ = app.emit("sidetray://cards-changed", ());
    removed_count
}

#[tauri::command]
async fn restore_window_card(
    app: AppHandle,
    state: State<'_, AppState>,
    card_id: String,
    identity: WindowIdentity,
) -> Result<(), String> {
    // Prefer authoritative Rust-side journal entry (immune to any JS roundtrip issues)
    let (journal_path, resource_journal_path) = {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        (
            storage.journal_path.clone(),
            storage.resource_journal_path.clone(),
        )
    };
    let target_identity = find_in_journal(&journal_path, identity.hwnd).unwrap_or(identity);

    // Restore process scheduling & memory priority before showing window so it wakes at full speed
    restore_process_resources(&resource_journal_path, target_identity.pid);

    // Restore first; if the target window is already dead/reused, auto-clean the zombie card
    if let Err(err) = restore_stashed_window(&target_identity, &journal_path) {
        if inspect_window_live_state(&target_identity) == WindowLiveState::ClosedOrChanged {
            let orphan_hash = {
                let db = state.db.lock().map_err(|e| e.to_string())?;
                let thumb_hash = db
                    .get_card(&card_id)
                    .ok()
                    .flatten()
                    .and_then(|c| match c.payload {
                        CardPayload::Window { thumbnail_hash, .. } => thumbnail_hash,
                        _ => None,
                    });
                let _ = db.delete_card(&card_id);
                thumb_hash.filter(|h| !collect_live_blob_hashes(&db).contains(h))
            };
            if let Some(hash) = orphan_hash {
                if let Ok(storage) = state.storage.lock() {
                    let _ = storage.blobs.remove_by_hash(&hash);
                }
            }
            let _ = app.emit("sidetray://cards-changed", ());
            return Err(format!("{err}，已自动清理该残留卡片"));
        }
        return Err(err);
    }

    let (orphan_hash, prev_box_id) = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let existing_card = db.get_card(&card_id).ok().flatten();
        let prev_box_id = existing_card.as_ref().and_then(|c| c.box_id.clone());
        let thumb_hash = existing_card.and_then(|c| match c.payload {
            CardPayload::Window { thumbnail_hash, .. } => thumbnail_hash,
            _ => None,
        });
        let _ = db.delete_card(&card_id);
        let orphan = thumb_hash.filter(|h| !collect_live_blob_hashes(&db).contains(h));
        (orphan, prev_box_id)
    };

    if let Some(bid) = prev_box_id {
        if let Ok(mut map) = state.released_window_boxes.lock() {
            map.insert(
                target_identity.hwnd,
                ReleasedBoxBinding {
                    box_id: bid,
                    identity: target_identity.clone(),
                },
            );
        }
    }

    if let Some(hash) = orphan_hash {
        if let Ok(storage) = state.storage.lock() {
            let _ = storage.blobs.remove_by_hash(&hash);
        }
    }

    let _ = app.emit("sidetray://cards-changed", ());

    if state.is_open.load(Ordering::SeqCst) {
        state.is_open.store(false, Ordering::SeqCst);
        let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
        let ratio = state
            .width_ratio
            .lock()
            .map(|r| *r)
            .unwrap_or(MIN_DRAWER_RATIO);
        let app_clone = app.clone();
        std::thread::spawn(move || {
            slide_drawer_window(&app_clone, side, ratio, false, true);
            let _ = app_clone.emit("sidetray://drawer-visibility", false);
        });
    }

    Ok(())
}

#[tauri::command]
async fn close_window_card(
    app: AppHandle,
    state: State<'_, AppState>,
    card_id: String,
    identity: WindowIdentity,
) -> Result<bool, String> {
    let (journal_path, resource_journal_path) = {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        (
            storage.journal_path.clone(),
            storage.resource_journal_path.clone(),
        )
    };
    let target_identity = find_in_journal(&journal_path, identity.hwnd).unwrap_or(identity);

    // Lift any background throttle before sending WM_CLOSE so the app can exit cleanly
    restore_process_resources(&resource_journal_path, target_identity.pid);

    let closed = tauri::async_runtime::spawn_blocking(move || {
        close_stashed_window(&target_identity, &journal_path)
    })
    .await
    .map_err(|e| format!("关闭窗口任务中断: {e}"))??;

    let orphan_hash = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let thumb_hash = db
            .get_card(&card_id)
            .ok()
            .flatten()
            .and_then(|c| match c.payload {
                CardPayload::Window { thumbnail_hash, .. } => thumbnail_hash,
                _ => None,
            });
        let _ = db.delete_card(&card_id);
        thumb_hash.filter(|h| !collect_live_blob_hashes(&db).contains(h))
    };

    if let Some(hash) = orphan_hash {
        if let Ok(storage) = state.storage.lock() {
            let _ = storage.blobs.remove_by_hash(&hash);
        }
    }

    let _ = app.emit("sidetray://cards-changed", ());
    Ok(closed)
}

#[tauri::command]
async fn restore_all_windows(app: AppHandle, state: State<'_, AppState>) -> Result<usize, String> {
    let count = {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        let db = state.db.lock().map_err(|e| e.to_string())?;
        cleanup_all_window_cards_and_blobs(
            &storage.journal_path,
            &storage.resource_journal_path,
            &db,
            &storage.blobs,
        )
    };
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(count)
}

#[tauri::command]
fn get_eco_settings(state: State<'_, AppState>) -> EcoSettings {
    let enabled = state.bg_eco_enabled.load(Ordering::SeqCst);
    let mut exempt_exes: Vec<String> = state
        .bg_eco_exempt_exes
        .lock()
        .map(|s| s.iter().cloned().collect())
        .unwrap_or_default();
    exempt_exes.sort();
    EcoSettings {
        enabled,
        exempt_exes,
    }
}

#[tauri::command]
async fn set_bg_eco_enabled(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<EcoSettings, String> {
    state.bg_eco_enabled.store(enabled, Ordering::SeqCst);
    let resource_journal_path = state
        .storage
        .lock()
        .map_err(|e| e.to_string())?
        .resource_journal_path
        .clone();
    let exempt_exes = state
        .bg_eco_exempt_exes
        .lock()
        .map(|s| s.clone())
        .unwrap_or_default();

    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let _ = db.set_setting("bg_eco_enabled", if enabled { "true" } else { "false" });

        if !enabled {
            let _ = restore_all_resources_from_journal(&resource_journal_path);
            if let Ok(cards) = db.list_cards() {
                for mut card in cards {
                    if let CardPayload::Window {
                        ref mut eco_throttled,
                        ..
                    } = card.payload
                    {
                        if *eco_throttled {
                            *eco_throttled = false;
                            let _ = db.upsert_card(&card);
                        }
                    }
                }
            }
        } else if let Ok(cards) = db.list_cards() {
            for mut card in cards {
                if let CardPayload::Window {
                    ref identity,
                    ref mut eco_throttled,
                    ..
                } = card.payload
                {
                    let applied = apply_gentle_background_throttle(
                        identity,
                        &resource_journal_path,
                        &exempt_exes,
                    ) == ThrottleOutcome::Applied;
                    if *eco_throttled != applied {
                        *eco_throttled = applied;
                        let _ = db.upsert_card(&card);
                    }
                }
            }
        }
    }

    let _ = app.emit("sidetray://cards-changed", ());
    let mut exempt_list: Vec<String> = exempt_exes.into_iter().collect();
    exempt_list.sort();
    Ok(EcoSettings {
        enabled,
        exempt_exes: exempt_list,
    })
}

#[tauri::command]
async fn toggle_exe_eco_exempt(
    app: AppHandle,
    state: State<'_, AppState>,
    exe_path: String,
    exempt: bool,
) -> Result<EcoSettings, String> {
    let key = normalize_exe_key(&exe_path);
    if key.is_empty() {
        return Err("无效的可执行文件路径".to_string());
    }

    let exempt_snapshot: HashSet<String> = {
        let mut set = state
            .bg_eco_exempt_exes
            .lock()
            .map_err(|e| e.to_string())?;
        if exempt {
            set.insert(key.clone());
        } else {
            set.remove(&key);
        }
        set.clone()
    };

    let resource_journal_path = state
        .storage
        .lock()
        .map_err(|e| e.to_string())?
        .resource_journal_path
        .clone();
    let global_enabled = state.bg_eco_enabled.load(Ordering::SeqCst);

    let mut exempt_list: Vec<String> = exempt_snapshot.iter().cloned().collect();
    exempt_list.sort();

    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        if let Ok(json) = serde_json::to_string(&exempt_list) {
            let _ = db.set_setting("bg_eco_exempt_exes", &json);
        }

        if let Ok(cards) = db.list_cards() {
            for mut card in cards {
                if let CardPayload::Window {
                    ref identity,
                    ref mut eco_throttled,
                    ..
                } = card.payload
                {
                    if normalize_exe_key(&identity.exe_path) == key {
                        if exempt || !global_enabled {
                            restore_process_resources(&resource_journal_path, identity.pid);
                            if *eco_throttled {
                                *eco_throttled = false;
                                let _ = db.upsert_card(&card);
                            }
                        } else {
                            let applied = apply_gentle_background_throttle(
                                identity,
                                &resource_journal_path,
                                &exempt_snapshot,
                            ) == ThrottleOutcome::Applied;
                            if *eco_throttled != applied {
                                *eco_throttled = applied;
                                let _ = db.upsert_card(&card);
                            }
                        }
                    }
                }
            }
        }
    }

    let _ = app.emit("sidetray://cards-changed", ());
    Ok(EcoSettings {
        enabled: global_enabled,
        exempt_exes: exempt_list,
    })
}

#[tauri::command]
async fn trim_window_working_set(identity: WindowIdentity) -> Result<(), String> {
    manual_trim_working_set(&identity)
}

#[tauri::command]
async fn get_auto_start() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(is_auto_start_enabled)
        .await
        .map_err(|e| format!("查询开机自启状态失败: {e}"))
}

#[tauri::command]
async fn set_auto_start(state: State<'_, AppState>, enabled: bool) -> Result<bool, String> {
    let actual = tauri::async_runtime::spawn_blocking(move || set_auto_start_enabled(enabled))
        .await
        .map_err(|e| format!("设置开机自启任务中断: {e}"))??;
    if let Ok(db) = state.db.lock() {
        let _ = db.set_setting("auto_start_enabled", if actual { "true" } else { "false" });
    }
    Ok(actual)
}

#[tauri::command]
fn get_auto_open_on_stash(state: State<'_, AppState>) -> bool {
    state.auto_open_on_stash.load(Ordering::SeqCst)
}

#[tauri::command]
fn set_auto_open_on_stash(state: State<'_, AppState>, enabled: bool) -> Result<bool, String> {
    state.auto_open_on_stash.store(enabled, Ordering::SeqCst);
    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .set_setting("auto_open_on_stash", if enabled { "true" } else { "false" })
        .map_err(|e| e.to_string())?;
    Ok(enabled)
}

fn normalize_drawer_skin_id(raw: &str) -> &'static str {
    match raw {
        "walnut" => "walnut",
        "steel" => "steel",
        "library" => "library",
        "cream" => "cream",
        "cyberpunk" => "cyberpunk",
        "liquid" => "liquid",
        "abstract" => "abstract",
        "carved" => "carved",
        _ => "oak",
    }
}

#[tauri::command]
fn list_workspaces(state: State<'_, AppState>) -> Result<Vec<WorkspaceInfo>, String> {
    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .list_workspaces()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_active_workspace(state: State<'_, AppState>) -> String {
    state
        .active_workspace_id
        .lock()
        .map(|w| w.clone())
        .unwrap_or_else(|_| "default".to_string())
}

#[tauri::command]
fn set_active_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<String, String> {
    let trimmed = workspace_id.trim();
    let target = if trimmed.is_empty() {
        "default".to_string()
    } else {
        trimmed.to_string()
    };
    if let Ok(mut guard) = state.active_workspace_id.lock() {
        *guard = target.clone();
    }
    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .set_setting("active_workspace_id", &target)
        .map_err(|e| e.to_string())?;
    let _ = app.emit("sidetray://workspace-changed", &target);
    Ok(target)
}

#[tauri::command]
fn create_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
) -> Result<WorkspaceInfo, String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err("工作区名称不能为空".to_string());
    }
    let id = format!("ws-{}", Uuid::new_v4());
    let ws = state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .create_workspace(&id, clean, now_millis())
        .map_err(|e| e.to_string())?;
    let _ = app.emit("sidetray://workspaces-changed", ());
    Ok(ws)
}

#[tauri::command]
fn rename_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> Result<(), String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err("工作区名称不能为空".to_string());
    }
    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .rename_workspace(&id, clean)
        .map_err(|e| e.to_string())?;
    let _ = app.emit("sidetray://workspaces-changed", ());
    Ok(())
}

#[tauri::command]
fn delete_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    if id == "default" {
        return Err("默认工作区不可删除".to_string());
    }
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.delete_workspace(&id).map_err(|e| e.to_string())?;
    }
    let switched_default = {
        let mut active = state
            .active_workspace_id
            .lock()
            .map_err(|e| e.to_string())?;
        if *active == id {
            *active = "default".to_string();
            true
        } else {
            false
        }
    };
    if switched_default {
        if let Ok(db) = state.db.lock() {
            let _ = db.set_setting("active_workspace_id", "default");
        }
        let _ = app.emit("sidetray://workspace-changed", "default");
    }
    let _ = app.emit("sidetray://workspaces-changed", ());
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(())
}

#[tauri::command]
fn move_cards_to_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    card_ids: Vec<String>,
    workspace_id: String,
) -> Result<usize, String> {
    let target = if workspace_id.trim().is_empty() {
        "default"
    } else {
        workspace_id.trim()
    };
    let moved = state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .move_cards_to_workspace(&card_ids, target)
        .map_err(|e| e.to_string())?;
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(moved)
}

#[tauri::command]
async fn restore_workspace_windows(
    app: AppHandle,
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<usize, String> {
    let target_ws = if workspace_id.trim().is_empty() {
        "default".to_string()
    } else {
        workspace_id.trim().to_string()
    };

    let (journal_path, resource_journal_path) = {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        (
            storage.journal_path.clone(),
            storage.resource_journal_path.clone(),
        )
    };

    let targets: Vec<(String, WindowIdentity, Option<String>)> = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.list_cards()
            .map_err(|e| e.to_string())?
            .into_iter()
            .filter_map(|c| {
                let ws = c.workspace_id.as_deref().unwrap_or("default");
                if ws != target_ws {
                    return None;
                }
                match c.payload {
                    CardPayload::Window {
                        identity,
                        thumbnail_hash,
                        ..
                    } => Some((c.id, identity, thumbnail_hash)),
                    _ => None,
                }
            })
            .collect()
    };

    let mut restored = 0usize;
    let mut removed_ids: Vec<(String, Option<String>)> = Vec::new();
    for (card_id, identity, thumb_hash) in targets {
        let auth = find_in_journal(&journal_path, identity.hwnd).unwrap_or(identity);
        restore_process_resources(&resource_journal_path, auth.pid);
        match restore_stashed_window(&auth, &journal_path) {
            Ok(()) => {
                restored += 1;
                removed_ids.push((card_id, thumb_hash));
            }
            Err(_) => {
                if inspect_window_live_state(&auth) == WindowLiveState::ClosedOrChanged {
                    removed_ids.push((card_id, thumb_hash));
                }
            }
        }
    }

    if !removed_ids.is_empty() {
        let orphan_hashes: Vec<String> = {
            let db = state.db.lock().map_err(|e| e.to_string())?;
            let mut thumbs = Vec::new();
            for (id, thumb) in removed_ids {
                let _ = db.delete_card(&id);
                if let Some(h) = thumb {
                    thumbs.push(h);
                }
            }
            if thumbs.is_empty() {
                Vec::new()
            } else {
                let live = collect_live_blob_hashes(&db);
                thumbs.into_iter().filter(|h| !live.contains(h)).collect()
            }
        };
        if !orphan_hashes.is_empty() {
            if let Ok(storage) = state.storage.lock() {
                for h in orphan_hashes {
                    let _ = storage.blobs.remove_by_hash(&h);
                }
            }
        }
        let _ = app.emit("sidetray://cards-changed", ());
    }

    Ok(restored)
}

#[tauri::command]
fn list_boxes(state: State<'_, AppState>) -> Result<Vec<DrawerBox>, String> {
    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .list_boxes()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn create_box(
    app: AppHandle,
    state: State<'_, AppState>,
    name: String,
    pile_x: f64,
    pile_y: f64,
    z_index: i64,
    card_ids: Vec<String>,
) -> Result<DrawerBox, String> {
    let clean = name.trim();
    let final_name = if clean.is_empty() { "新建盒子" } else { clean };
    let now = now_millis();
    let b = DrawerBox {
        id: format!("box-{}", Uuid::new_v4()),
        name: final_name.to_string(),
        pile_x,
        pile_y,
        z_index,
        created_at: now,
        updated_at: now,
    };
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.upsert_box(&b).map_err(|e| e.to_string())?;
        if !card_ids.is_empty() {
            let _ = db.assign_cards_to_box(&card_ids, Some(&b.id), Some(now), now);
        }
    }
    let _ = app.emit("sidetray://boxes-changed", ());
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(b)
}

#[tauri::command]
fn rename_box(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> Result<(), String> {
    let clean = name.trim();
    if clean.is_empty() {
        return Err("盒子名称不能为空".to_string());
    }
    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .rename_box(&id, clean, now_millis())
        .map_err(|e| e.to_string())?;
    let _ = app.emit("sidetray://boxes-changed", ());
    Ok(())
}

#[tauri::command]
fn move_box(
    state: State<'_, AppState>,
    id: String,
    pile_x: f64,
    pile_y: f64,
    z_index: i64,
) -> Result<(), String> {
    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .move_box(&id, pile_x, pile_y, z_index, now_millis())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn assign_cards_to_box(
    app: AppHandle,
    state: State<'_, AppState>,
    card_ids: Vec<String>,
    box_id: Option<String>,
) -> Result<usize, String> {
    let now = now_millis();
    let entered_at = box_id.as_ref().map(|_| now);
    let updated = state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .assign_cards_to_box(&card_ids, box_id.as_deref(), entered_at, now)
        .map_err(|e| e.to_string())?;
    let _ = app.emit("sidetray://cards-changed", ());
    let _ = app.emit("sidetray://boxes-changed", ());
    Ok(updated)
}

#[tauri::command]
fn dissolve_box(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .dissolve_box(&id, now_millis())
        .map_err(|e| e.to_string())?;
    if let Ok(mut map) = state.released_window_boxes.lock() {
        map.retain(|_, binding| binding.box_id != id);
    }
    let _ = app.emit("sidetray://boxes-changed", ());
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(())
}

#[tauri::command]
async fn restore_box_windows(
    app: AppHandle,
    state: State<'_, AppState>,
    box_id: String,
) -> Result<usize, String> {
    let (journal_path, resource_journal_path) = {
        let storage = state.storage.lock().map_err(|e| e.to_string())?;
        (
            storage.journal_path.clone(),
            storage.resource_journal_path.clone(),
        )
    };

    let targets: Vec<(String, WindowIdentity, Option<String>)> = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.list_cards()
            .map_err(|e| e.to_string())?
            .into_iter()
            .filter_map(|c| {
                if c.box_id.as_deref() != Some(box_id.as_str()) {
                    return None;
                }
                match c.payload {
                    CardPayload::Window {
                        identity,
                        thumbnail_hash,
                        ..
                    } => Some((c.id, identity, thumbnail_hash)),
                    _ => None,
                }
            })
            .collect()
    };

    let mut restored = 0usize;
    let mut removed_ids: Vec<(String, Option<String>)> = Vec::new();
    for (card_id, identity, thumb_hash) in targets {
        let auth = find_in_journal(&journal_path, identity.hwnd).unwrap_or(identity);
        restore_process_resources(&resource_journal_path, auth.pid);
        match restore_stashed_window(&auth, &journal_path) {
            Ok(()) => {
                restored += 1;
                if let Ok(mut map) = state.released_window_boxes.lock() {
                    map.insert(
                        auth.hwnd,
                        ReleasedBoxBinding {
                            box_id: box_id.clone(),
                            identity: auth.clone(),
                        },
                    );
                }
                removed_ids.push((card_id, thumb_hash));
            }
            Err(_) => {
                if inspect_window_live_state(&auth) == WindowLiveState::ClosedOrChanged {
                    removed_ids.push((card_id, thumb_hash));
                }
            }
        }
    }

    if !removed_ids.is_empty() {
        let orphan_hashes: Vec<String> = {
            let db = state.db.lock().map_err(|e| e.to_string())?;
            let mut thumbs = Vec::new();
            for (id, thumb) in removed_ids {
                let _ = db.delete_card(&id);
                if let Some(h) = thumb {
                    thumbs.push(h);
                }
            }
            if thumbs.is_empty() {
                Vec::new()
            } else {
                let live = collect_live_blob_hashes(&db);
                thumbs.into_iter().filter(|h| !live.contains(h)).collect()
            }
        };
        if !orphan_hashes.is_empty() {
            if let Ok(storage) = state.storage.lock() {
                for h in orphan_hashes {
                    let _ = storage.blobs.remove_by_hash(&h);
                }
            }
        }
        let _ = app.emit("sidetray://cards-changed", ());
        let _ = app.emit("sidetray://boxes-changed", ());
    }

    Ok(restored)
}

#[tauri::command]
fn get_drawer_skin(state: State<'_, AppState>) -> String {
    let raw = state
        .db
        .lock()
        .ok()
        .and_then(|db| db.get_setting("drawer_skin"))
        .unwrap_or_else(|| "oak".to_string());
    normalize_drawer_skin_id(&raw).to_string()
}

#[tauri::command]
fn set_drawer_skin(
    app: AppHandle,
    state: State<'_, AppState>,
    skin: String,
) -> Result<String, String> {
    let valid = normalize_drawer_skin_id(&skin).to_string();
    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .set_setting("drawer_skin", &valid)
        .map_err(|e| e.to_string())?;
    let _ = app.emit("sidetray://skin-changed", &valid);
    Ok(valid)
}

#[tauri::command]
fn sync_sticker_hit_rects(
    state: State<'_, AppState>,
    monitor_id: String,
    rects: Vec<StickerHitRect>,
) -> Result<(), String> {
    let mut registry = state.hit_tests.lock().map_err(|e| e.to_string())?;
    registry.update_monitor_rects(monitor_id, rects);
    Ok(())
}

#[tauri::command]
fn capture_screen_begin(state: State<'_, AppState>) -> Result<CapturedFrameMeta, String> {
    let (pending, meta) = capture_primary_monitor()?;
    let mut slot = state.pending_capture.lock().map_err(|e| e.to_string())?;
    *slot = Some(pending);
    Ok(meta)
}

#[tauri::command]
fn get_pending_capture(state: State<'_, AppState>) -> Result<Option<CapturedFrameMeta>, String> {
    let slot = state.pending_capture.lock().map_err(|e| e.to_string())?;
    Ok(slot.as_ref().map(|p| p.meta.clone()))
}

#[tauri::command]
async fn cancel_capture(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Ok(mut slot) = state.pending_capture.lock() {
        *slot = None;
    }
    if let Some(win) = app.get_webview_window("capture-overlay") {
        let _ = win.close();
    }
    Ok(())
}

#[tauri::command]
fn set_sticker_click_through(
    app: AppHandle,
    state: State<'_, AppState>,
    card_id: String,
    enabled: bool,
) -> Result<(), String> {
    let label = sticker_window_label(&card_id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.set_ignore_cursor_events(enabled);
        if enabled {
            #[cfg(target_os = "windows")]
            if let Ok(raw) = win.hwnd() {
                if let Ok(mut map) = state.ghost_stickers.lock() {
                    map.insert(card_id, raw.0 as isize);
                }
            }
        } else if let Ok(mut map) = state.ghost_stickers.lock() {
            map.remove(&card_id);
        }
    } else if !enabled {
        if let Ok(mut map) = state.ghost_stickers.lock() {
            map.remove(&card_id);
        }
    }
    Ok(())
}

#[tauri::command]
async fn copy_card_image_to_clipboard(
    state: State<'_, AppState>,
    card_id: String,
) -> Result<(), String> {
    use base64::Engine as _;

    let card = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.get_card(&card_id)
            .map_err(|e| e.to_string())?
            .ok_or_else(|| "未找到目标卡片".to_string())?
    };

    let (blob_hash, fallback_data_url) = match card.payload {
        CardPayload::PinImage {
            blob_hash,
            preview_data_url,
            status,
            ..
        } => {
            if status != ImageStatus::Ready || blob_hash.is_empty() {
                return Err("图片尚未加载完成，暂无法复制".to_string());
            }
            (Some(blob_hash), preview_data_url)
        }
        CardPayload::Window {
            thumbnail_hash,
            preview_data_url,
            ..
        } => (thumbnail_hash, preview_data_url),
        _ => return Err("当前卡片不包含可复制的图片".to_string()),
    };

    let mut png_bytes: Option<Vec<u8>> = None;
    if let Some(hash) = blob_hash {
        let blob_path = state
            .storage
            .lock()
            .ok()
            .and_then(|s| s.blobs.resolve_any(&hash).map(|(p, _)| p));
        if let Some(p) = blob_path {
            if let Ok(bytes) = std::fs::read(&p) {
                png_bytes = Some(bytes);
            }
        }
    }

    if png_bytes.is_none() {
        if let Some(url) = fallback_data_url {
            let raw = url
                .strip_prefix("data:image/png;base64,")
                .or_else(|| url.split_once("base64,").map(|(_, b)| b))
                .unwrap_or(&url);
            if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(raw) {
                png_bytes = Some(bytes);
            }
        }
    }

    let bytes = png_bytes.ok_or_else(|| "无法读取截图图片数据".to_string())?;
    let decoded = image::load_from_memory(&bytes)
        .map_err(|e| format!("解析截图数据失败: {e}"))?;
    copy_rgba_to_clipboard(&decoded.to_rgba8())
}

#[tauri::command]
async fn capture_region_copy(
    app: AppHandle,
    state: State<'_, AppState>,
    region: ScreenRectPx,
    annotated_png_base64: Option<String>,
) -> Result<(), String> {
    {
        let pending_guard = state.pending_capture.lock().map_err(|e| e.to_string())?;
        let pending = pending_guard
            .as_ref()
            .ok_or_else(|| "No pending screen capture available".to_string())?;
        copy_region_to_clipboard(pending, region, annotated_png_base64.as_deref())?;
    }

    if let Ok(mut slot) = state.pending_capture.lock() {
        *slot = None;
    }
    if let Some(win) = app.get_webview_window("capture-overlay") {
        let _ = win.close();
    }
    Ok(())
}

#[tauri::command]
async fn capture_region_commit(
    app: AppHandle,
    state: State<'_, AppState>,
    region: ScreenRectPx,
    pin_immediately: bool,
    annotated_png_base64: Option<String>,
) -> Result<CaptureCommitResult, String> {
    let (blob_hash, width, height, desktop_rect) = {
        let pending_guard = state.pending_capture.lock().map_err(|e| e.to_string())?;
        let pending = pending_guard
            .as_ref()
            .ok_or_else(|| "No pending screen capture available".to_string())?;

        let (blob_hash, width, height) = {
            let storage = state.storage.lock().map_err(|e| e.to_string())?;
            if let Some(ref b64) = annotated_png_base64 {
                if !b64.is_empty() {
                    store_annotated_png(b64, &storage.blobs)?
                } else {
                    crop_and_store(pending, region, &storage.blobs)?
                }
            } else {
                crop_and_store(pending, region, &storage.blobs)?
            }
        };

        // Always copy the final screenshot (raw or annotated) to the system clipboard by default
        let _ = copy_region_to_clipboard(pending, region, annotated_png_base64.as_deref());

        let scale = pending.scale_factor.max(1.0);
        let desktop_rect = Some(CssRectDip {
            x: ((pending.rect.x + region.x) as f64 / scale - 4.0).max(0.0),
            y: ((pending.rect.y + region.y) as f64 / scale - 4.0).max(0.0),
            width: (width as f64 / scale + 8.0).clamp(68.0, 1600.0),
            height: (height as f64 / scale + 8.0).clamp(56.0, 1100.0),
        });
        (blob_hash, width, height, desktop_rect)
    };

    if let Ok(mut slot) = state.pending_capture.lock() {
        *slot = None;
    }

    let ts = now_millis();
    let (max_z, offset) = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let existing = db.list_cards().unwrap_or_default();
        let mz = existing.iter().map(|c| c.z_index).max().unwrap_or(1);
        (mz, (existing.len() % 7) as f64)
    };

    let card = DrawerCard {
        id: format!("pin-{}", Uuid::new_v4()),
        title: format!("截图 {width}×{height}"),
        kind: CardKind::Pin,
        location: if pin_immediately {
            CardLocation::Desktop
        } else {
            CardLocation::Drawer
        },
        workspace_id: Some("default".to_string()),
        box_id: None,
        box_entered_at: None,
        sort_order: 0,
        pile_x: 24.0 + offset * 22.0,
        pile_y: 28.0 + offset * 30.0,
        z_index: max_z + 1,
        rotation: ((offset - 3.0) * 1.0).clamp(-3.0, 3.0),
        scale: 1.0,
        created_at: ts,
        updated_at: ts,
        is_starred: false,
        expires_at: None,
        payload: CardPayload::PinImage {
            blob_hash,
            thumbnail_blob_hash: None,
            mime: "image/png".to_string(),
            width,
            height,
            desktop_rect,
            opacity: 1.0,
            preview_data_url: None,
            source_url: None,
            source_page: None,
            status: ImageStatus::Ready,
            error: None,
        },
    };

    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.upsert_card(&card).map_err(|e| e.to_string())?;
    }

    if let Some(win) = app.get_webview_window("capture-overlay") {
        let _ = win.close();
    }

    let _ = app.emit("sidetray://cards-changed", ());

    if pin_immediately {
        open_desktop_sticker_window(&app, &card)?;
    } else if !state.is_open.load(Ordering::SeqCst) {
        state.is_open.store(true, Ordering::SeqCst);
        let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
        let ratio = state
            .width_ratio
            .lock()
            .map(|r| *r)
            .unwrap_or(MIN_DRAWER_RATIO);
        let app_clone = app.clone();
        std::thread::spawn(move || {
            slide_drawer_window(&app_clone, side, ratio, true, false);
            let _ = app_clone.emit("sidetray://drawer-visibility", true);
        });
    }

    Ok(CaptureCommitResult {
        card,
        preview_data_url: String::new(),
    })
}

const ONBOARDING_V2_KEY: &str = "onboarding_v2_state";

#[tauri::command]
fn get_onboarding_state(state: State<'_, AppState>) -> Result<Option<String>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    Ok(db.get_setting(ONBOARDING_V2_KEY))
}

#[tauri::command]
fn set_onboarding_state(
    app: AppHandle,
    state: State<'_, AppState>,
    state_json: String,
) -> Result<(), String> {
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.set_setting(ONBOARDING_V2_KEY, &state_json)
            .map_err(|e| e.to_string())?;
    }
    let _ = app.emit("sidetray://onboarding-changed", state_json);
    Ok(())
}

#[tauri::command]
fn reset_onboarding_state(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.set_setting(ONBOARDING_V2_KEY, "")
            .map_err(|e| e.to_string())?;
    }
    let _ = app.emit("sidetray://onboarding-changed", String::new());
    Ok(())
}

pub(crate) fn refresh_universal_drop_targets(app: &AppHandle) {
    // 1. `stash-beacon`: always-visible transparent native overlay on top of WebView2 so every
    //    OLE drag (local files, Chrome/Edge FileContents images, CF_HTML, URLs) hits our own
    //    in-process HWND first and never gets blocked by out-of-process msedgewebview2.exe.
    // 2. `drawer`: hidden by default so normal card clicks & HTML5 web drag-and-drop work
    //    natively; dynamically shown only while Windows Shell `SysDragImage` is dragging local files.
    for (label, is_beacon, visible_by_default) in [
        ("drawer", false, false),
        ("stash-beacon", true, true),
    ] {
        if let Some(win) = app.get_webview_window(label) {
            if let Ok(raw) = win.hwnd() {
                let h_hover = app.clone();
                let h_drop = app.clone();
                let _ = ensure_native_drop_overlay(
                    raw.0 as isize,
                    visible_by_default,
                    move |hovered| {
                        let ev = if is_beacon {
                            "sidetray://beacon-native-hover"
                        } else {
                            "sidetray://drawer-native-hover"
                        };
                        let _ = h_hover.emit(ev, hovered);
                    },
                    move |payload| {
                        handle_universal_ole_drop(h_drop.clone(), payload, is_beacon);
                    },
                );
            }
        }
    }
}

pub(crate) fn set_drawer_file_drop_overlay(app: &AppHandle, visible: bool) {
    let h = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(win) = h.get_webview_window("drawer") {
            if let Ok(raw) = win.hwnd() {
                set_native_drop_overlay_visible(raw.0 as isize, visible);
            }
        }
    });
}

pub(crate) fn schedule_drop_target_refresh(app: &AppHandle) {
    let h = app.clone();
    let _ = app.run_on_main_thread(move || {
        refresh_universal_drop_targets(&h);
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let Some(_single_instance) = SingleInstanceGuard::acquire() else {
        return;
    };

    let app_state = AppState::init().expect("failed to initialize SideTray state");

    let app = tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("tdblob", |ctx, request, responder| {
            let app_handle = ctx.app_handle().clone();
            let raw_path = request.uri().path().trim_start_matches('/').to_string();
            std::thread::spawn(move || {
                let not_found = || {
                    tauri::http::Response::builder()
                        .status(404)
                        .body(Vec::new())
                        .unwrap()
                };

                // Strict validation: ^[0-9a-f]{64}\.(png|gif|webp|jpg|jpeg)$
                let hash = raw_path
                    .strip_suffix(".png")
                    .or_else(|| raw_path.strip_suffix(".gif"))
                    .or_else(|| raw_path.strip_suffix(".webp"))
                    .or_else(|| raw_path.strip_suffix(".jpg"))
                    .or_else(|| raw_path.strip_suffix(".jpeg"));
                let Some(hash) = hash else {
                    responder.respond(not_found());
                    return;
                };
                if hash.len() != 64
                    || !hash
                        .bytes()
                        .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
                {
                    responder.respond(not_found());
                    return;
                }

                let resolved = {
                    let state = app_handle.state::<AppState>();
                    let Ok(storage) = state.storage.lock() else {
                        responder.respond(not_found());
                        return;
                    };
                    storage.blobs.resolve_any(hash)
                };

                let Some((file_path, mime_type)) = resolved else {
                    responder.respond(not_found());
                    return;
                };

                match std::fs::read(&file_path) {
                    Ok(bytes) => {
                        let resp = tauri::http::Response::builder()
                            .status(200)
                            .header("Content-Type", mime_type)
                            .header("Cache-Control", "public, max-age=31536000, immutable")
                            .body(bytes)
                            .unwrap_or_else(|_| not_found());
                        responder.respond(resp);
                    }
                    Err(_) => responder.respond(not_found()),
                }
            });
        })
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(app_state)
        .setup(|app| {
            let state = app.state::<AppState>();
            let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
            let ratio = state
                .width_ratio
                .lock()
                .map(|r| *r)
                .unwrap_or(MIN_DRAWER_RATIO);

            // Dock drawer seamlessly off-screen at launch using saved width ratio
            slide_drawer_window(app.handle(), side, ratio, false, true);
            hide_stash_beacon(app.handle(), side);

            // Spawn zero-hook screen-edge velocity bump + 1/16 edge-peek drag detector
            let _bump = EdgeBumpController::spawn(
                app.handle().clone(),
                state.side.clone(),
                state.width_ratio.clone(),
                state.guard_config.clone(),
                state.is_open.clone(),
                state.is_dragging_card.clone(),
                state.ghost_stickers.clone(),
                |h, action| match action {
                    EdgeDropAction::StashWindow(raw_hwnd, pre_drag_placement) => {
                        if let Err(err) =
                            do_stash_window_by_hwnd(h, raw_hwnd, pre_drag_placement)
                        {
                            let _ = h.emit("sidetray://toast", err);
                            let st = h.state::<AppState>();
                            if !st.is_open.load(Ordering::SeqCst) {
                                let cur_side = st.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
                                let cur_ratio = st
                                    .width_ratio
                                    .lock()
                                    .map(|r| *r)
                                    .unwrap_or(MIN_DRAWER_RATIO);
                                slide_drawer_window(h, cur_side, cur_ratio, false, false);
                            }
                        }
                    }
                    EdgeDropAction::UnpinSticker(card_id) => {
                        if do_unpin_card_to_drawer(h, &card_id, true).is_err() {
                            let st = h.state::<AppState>();
                            if !st.is_open.load(Ordering::SeqCst) {
                                let cur_side = st.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
                                let cur_ratio = st
                                    .width_ratio
                                    .lock()
                                    .map(|r| *r)
                                    .unwrap_or(MIN_DRAWER_RATIO);
                                slide_drawer_window(h, cur_side, cur_ratio, false, false);
                            }
                        }
                    }
                },
            );

            // Build system tray icon & right-click management menu
            let initial_shortcuts = state
                .shortcuts
                .lock()
                .map(|s| s.clone())
                .unwrap_or_default();
            let open_item = MenuItem::with_id(
                app,
                "open",
                format!("打开 / 收起抽屉 ({})", initial_shortcuts.toggle_drawer),
                true,
                None::<&str>,
            )?;
            let capture_item = MenuItem::with_id(
                app,
                "capture",
                format!("快捷截图贴图 ({})", initial_shortcuts.capture_screen),
                true,
                None::<&str>,
            )?;
            if let Ok(mut slot) = state.tray_open_item.lock() {
                *slot = Some(open_item.clone());
            }
            if let Ok(mut slot) = state.tray_capture_item.lock() {
                *slot = Some(capture_item.clone());
            }
            let silent_item = CheckMenuItem::with_id(
                app,
                "silent",
                "静默模式（暂停撞边触发）",
                true,
                false,
                None::<&str>,
            )?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let dock_right_item = CheckMenuItem::with_id(
                app,
                "dock_right",
                "朝向：停靠屏幕右侧",
                true,
                side == EdgeSide::Right,
                None::<&str>,
            )?;
            let dock_left_item = CheckMenuItem::with_id(
                app,
                "dock_left",
                "朝向：停靠屏幕左侧",
                true,
                side == EdgeSide::Left,
                None::<&str>,
            )?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let restore_item =
                MenuItem::with_id(app, "restore_all", "一键恢复所有收纳窗口", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出 SideTray", true, None::<&str>)?;

            let menu = Menu::with_items(
                app,
                &[
                    &open_item,
                    &capture_item,
                    &silent_item,
                    &sep1,
                    &dock_right_item,
                    &dock_left_item,
                    &sep2,
                    &restore_item,
                    &quit_item,
                ],
            )?;

            let silent_menu_handle = silent_item.clone();
            let right_menu_handle = dock_right_item.clone();
            let left_menu_handle = dock_left_item.clone();

            let _tray = TrayIconBuilder::with_id("sidetray-main")
                .icon(include_image!("icons/32x32.png"))
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("SideTray · 左键打开抽屉 | 右键管理 | 连撞边缘2次滑出")
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        let state = app.state::<AppState>();
                        let next = !state.is_open.load(Ordering::SeqCst);
                        state.is_open.store(next, Ordering::SeqCst);
                        let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
                        let ratio = state
                            .width_ratio
                            .lock()
                            .map(|r| *r)
                            .unwrap_or(MIN_DRAWER_RATIO);
                        let h = app.clone();
                        std::thread::spawn(move || {
                            slide_drawer_window(&h, side, ratio, next, false);
                            let _ = h.emit("sidetray://drawer-visibility", next);
                        });
                    }
                })
                .on_menu_event(move |app, event| {
                    let state = app.state::<AppState>();
                    let ratio = state
                        .width_ratio
                        .lock()
                        .map(|r| *r)
                        .unwrap_or(MIN_DRAWER_RATIO);
                    match event.id.as_ref() {
                        "open" => {
                            let next = !state.is_open.load(Ordering::SeqCst);
                            state.is_open.store(next, Ordering::SeqCst);
                            let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
                            let h = app.clone();
                            std::thread::spawn(move || {
                                slide_drawer_window(&h, side, ratio, next, false);
                                let _ = h.emit("sidetray://drawer-visibility", next);
                            });
                        }
                        "capture" => {
                            let h = app.clone();
                            std::thread::spawn(move || {
                                let _ = launch_capture_overlay(&h);
                            });
                        }
                        "silent" => {
                            let next_silent = if let Ok(mut g) = state.guard_config.lock() {
                                g.manual_silent = !g.manual_silent;
                                g.manual_silent
                            } else {
                                false
                            };
                            let _ = silent_menu_handle.set_checked(next_silent);
                            let _ = app.emit("sidetray://silent-changed", next_silent);
                        }
                        "dock_left" => {
                            if let Ok(mut s) = state.side.lock() {
                                *s = EdgeSide::Left;
                            }
                            if let Ok(db) = state.db.lock() {
                                let _ = db.set_setting("dock_side", "left");
                            }
                            let _ = left_menu_handle.set_checked(true);
                            let _ = right_menu_handle.set_checked(false);
                            let open = state.is_open.load(Ordering::SeqCst);
                            slide_drawer_window(app, EdgeSide::Left, ratio, open, true);
                            let _ = app.emit("sidetray://dock-side-changed", EdgeSide::Left);
                        }
                        "dock_right" => {
                            if let Ok(mut s) = state.side.lock() {
                                *s = EdgeSide::Right;
                            }
                            if let Ok(db) = state.db.lock() {
                                let _ = db.set_setting("dock_side", "right");
                            }
                            let _ = right_menu_handle.set_checked(true);
                            let _ = left_menu_handle.set_checked(false);
                            let open = state.is_open.load(Ordering::SeqCst);
                            slide_drawer_window(app, EdgeSide::Right, ratio, open, true);
                            let _ = app.emit("sidetray://dock-side-changed", EdgeSide::Right);
                        }
                        "restore_all" => {
                            if let Ok(storage) = state.storage.lock() {
                                if let Ok(db) = state.db.lock() {
                                    let _ = cleanup_all_window_cards_and_blobs(
                                        &storage.journal_path,
                                        &storage.resource_journal_path,
                                        &db,
                                        &storage.blobs,
                                    );
                                } else {
                                    let _ = restore_all_resources_from_journal(
                                        &storage.resource_journal_path,
                                    );
                                    let _ = restore_all_from_journal(&storage.journal_path);
                                }
                            }
                            let _ = app.emit("sidetray://windows-restored-all", ());
                            let _ = app.emit("sidetray://cards-changed", ());
                        }
                        "quit" => {
                            if let Ok(storage) = state.storage.lock() {
                                if let Ok(db) = state.db.lock() {
                                    let _ = cleanup_all_window_cards_and_blobs(
                                        &storage.journal_path,
                                        &storage.resource_journal_path,
                                        &db,
                                        &storage.blobs,
                                    );
                                } else {
                                    let _ = restore_all_resources_from_journal(
                                        &storage.resource_journal_path,
                                    );
                                    let _ = restore_all_from_journal(&storage.journal_path);
                                }
                            }
                            app.exit(0);
                        }
                        _ => {}
                    }
                })
                .build(app)?;

            // Global hotkeys (Win32 RegisterHotKey, zero low-level hooks, user-configurable)
            apply_shortcuts_best_effort(app.handle(), &initial_shortcuts);

            // Re-open desktop-pinned notes asynchronously AFTER setup finishes & event loop is running
            // (Calling WebviewWindowBuilder::build synchronously inside setup() deadlocks WebView2 on Windows)
            let desktop_cards: Vec<DrawerCard> = state
                .db
                .lock()
                .ok()
                .and_then(|db| db.list_cards().ok())
                .unwrap_or_default()
                .into_iter()
                .filter(|c| {
                    c.location == CardLocation::Desktop
                        && matches!(
                            c.payload,
                            CardPayload::PinNote { .. } | CardPayload::PinImage { .. }
                        )
                })
                .collect();

            if !desktop_cards.is_empty() {
                let h_stickers = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(350));
                    for card in desktop_cards {
                        let _ = open_desktop_sticker_window(&h_stickers, &card);
                    }
                });
            }

            // Auto-open drawer once on first launch / upgrade from old version when Stage 1 onboarding is unfinished
            let should_auto_open_onboarding = state
                .db
                .lock()
                .ok()
                .map(|db| match db.get_setting(ONBOARDING_V2_KEY) {
                    None => true,
                    Some(raw) if raw.trim().is_empty() => true,
                    Some(raw) => serde_json::from_str::<serde_json::Value>(&raw)
                        .map(|v| {
                            let skipped = v
                                .get("stage1_skipped")
                                .and_then(|b| b.as_bool())
                                .unwrap_or(false);
                            let step = v
                                .get("stage1_step")
                                .and_then(|s| s.as_str())
                                .unwrap_or("welcome");
                            !skipped && step != "done"
                        })
                        .unwrap_or(true),
                })
                .unwrap_or(false);

            if should_auto_open_onboarding {
                let h_onboard = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(650));
                    let st = h_onboard.state::<AppState>();
                    if !st.is_open.swap(true, Ordering::SeqCst) {
                        let cur_side = st.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
                        let cur_ratio = st
                            .width_ratio
                            .lock()
                            .map(|r| *r)
                            .unwrap_or(MIN_DRAWER_RATIO);
                        slide_drawer_window(&h_onboard, cur_side, cur_ratio, true, false);
                        let _ = h_onboard.emit("sidetray://drawer-visibility", true);
                    }
                });
            }

            // Attach universal native Windows OLE IDropTarget across the entire in-process
            // WebView2 HWND tree for both `drawer` and `stash-beacon`, and periodically refresh
            // in case WebView2 dynamically recreates child HWNDs (cheap & idempotent via registry).
            let h_ole = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(650));
                schedule_drop_target_refresh(&h_ole);
                std::thread::sleep(std::time::Duration::from_millis(1850));
                schedule_drop_target_refresh(&h_ole);
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(3));
                    schedule_drop_target_refresh(&h_ole);
                }
            });

            // Reconcile stashed WindowCards on startup and every 2.5s (fast-path no-op when
            // no window cards exist) so apps that break out via notifications/tray are auto-cleaned.
            let h_reconcile = app.handle().clone();
            std::thread::spawn(move || {
                reconcile_stashed_windows(&h_reconcile);
                loop {
                    std::thread::sleep(std::time::Duration::from_millis(2500));
                    reconcile_stashed_windows(&h_reconcile);
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            pick_and_migrate_data_dir,
            reset_data_dir,
            set_dock_side,
            resize_drawer_by_cursor,
            commit_drawer_width,
            set_card_dragging,
            list_cards,
            get_card,
            upsert_card,
            delete_card,
            pin_card_to_desktop,
            unpin_card_to_drawer,
            add_file_links,
            pick_and_add_file_links,
            paste_clipboard_files,
            paste_clipboard_image,
            start_card_outbound_drag,
            open_file_link,
            open_web_url,
            add_web_link_card,
            add_inline_image_card,
            add_web_image_card,
            retry_image_card_download,
            cancel_image_card_download,
            check_missing_file_links,
            purge_missing_file_links,
            reveal_file_link,
            export_note_file,
            reorder_cards,
            toggle_drawer,
            close_drawer,
            get_shortcuts,
            update_shortcuts,
            reset_shortcuts,
            set_shortcuts_paused,
            set_manual_silent,
            stash_cursor_window,
            restore_window_card,
            close_window_card,
            restore_all_windows,
            get_eco_settings,
            set_bg_eco_enabled,
            toggle_exe_eco_exempt,
            trim_window_working_set,
            get_auto_start,
            set_auto_start,
            get_auto_open_on_stash,
            set_auto_open_on_stash,
            get_drawer_skin,
            set_drawer_skin,
            list_workspaces,
            get_active_workspace,
            set_active_workspace,
            create_workspace,
            rename_workspace,
            delete_workspace,
            move_cards_to_workspace,
            restore_workspace_windows,
            list_boxes,
            create_box,
            rename_box,
            move_box,
            assign_cards_to_box,
            dissolve_box,
            restore_box_windows,
            get_onboarding_state,
            set_onboarding_state,
            reset_onboarding_state,
            sync_sticker_hit_rects,
            set_sticker_click_through,
            copy_card_image_to_clipboard,
            capture_screen_begin,
            get_pending_capture,
            cancel_capture,
            capture_region_copy,
            capture_region_commit
        ])
        .build(tauri::generate_context!())
        .expect("error while building SideTray");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            let state = app_handle.state::<AppState>();
            if let Ok(storage) = state.storage.lock() {
                if let Ok(db) = state.db.lock() {
                    let _ = cleanup_all_window_cards_and_blobs(
                        &storage.journal_path,
                        &storage.resource_journal_path,
                        &db,
                        &storage.blobs,
                    );
                } else {
                    let _ = restore_all_resources_from_journal(&storage.resource_journal_path);
                    let _ = restore_all_from_journal(&storage.journal_path);
                }
            };
        }
    });
}
