pub mod core;
pub mod native;
pub mod storage;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::time::{SystemTime, UNIX_EPOCH};
use serde::Serialize;
use tauri::{
    include_image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use uuid::Uuid;

use crate::core::card::{CardKind, CardLocation, CardPayload, DrawerCard};
use crate::core::edge_fsm::EdgeSide;
use crate::core::guard::SilenceGuardConfig;
use crate::core::hit_test::{HitTestRegistry, StickerHitRect};
use crate::native::coords::{CssRectDip, ScreenRectPx};
use crate::native::export::export_note_with_dialog;
use crate::native::hotzone::{
    clamp_drawer_ratio, resize_drawer_to_cursor, slide_drawer_window, EdgeBumpController,
    MIN_DRAWER_RATIO,
};
use crate::native::screenshot::{
    capture_primary_monitor, crop_and_store, CapturedFrameMeta, PendingCapture,
};
use crate::native::single_instance::SingleInstanceGuard;
use crate::native::window_mgr::{
    find_in_journal, restore_all_from_journal, restore_stashed_window, stash_window_under_cursor,
    WindowIdentity,
};
use crate::storage::blob_store::BlobStore;
use crate::storage::db::DrawerDatabase;
use crate::storage::paths::AppPaths;

#[derive(Debug, Clone, Serialize)]
pub struct RuntimeInfo {
    pub is_portable: bool,
    pub data_root: String,
    pub side: EdgeSide,
}

#[derive(Debug, Clone, Serialize)]
pub struct CaptureCommitResult {
    pub card: DrawerCard,
    pub preview_data_url: String,
}

pub struct AppState {
    pub paths: AppPaths,
    pub journal_path: PathBuf,
    pub db: Mutex<DrawerDatabase>,
    pub blobs: BlobStore,
    pub side: Arc<Mutex<EdgeSide>>,
    pub width_ratio: Arc<Mutex<f64>>,
    pub is_open: Arc<AtomicBool>,
    pub is_dragging_card: Arc<AtomicBool>,
    pub guard_config: Arc<Mutex<SilenceGuardConfig>>,
    pub hit_tests: Mutex<HitTestRegistry>,
    pub pending_capture: Mutex<Option<PendingCapture>>,
}

impl AppState {
    pub fn init() -> Result<Self, String> {
        let paths = AppPaths::resolve().map_err(|e| format!("Failed to resolve paths: {e}"))?;
        let journal_path = paths.recovery_dir.join("window-journal.json");

        let db = DrawerDatabase::open(&paths.db_path)
            .map_err(|e| format!("Failed to open SQLite DB: {e}"))?;
        let blobs = BlobStore::new(paths.blobs_dir.clone())
            .map_err(|e| format!("Failed to init BlobStore: {e}"))?;

        // Crash recovery & cache safety net: restore any hidden windows left from a previous crash,
        // purge stale Window cards from SQLite, and delete all unreferenced screenshot blobs.
        let _ = cleanup_all_window_cards_and_blobs(&journal_path, &db, &blobs);

        let saved_ratio = db
            .get_setting("drawer_width_ratio")
            .and_then(|s| s.parse::<f64>().ok())
            .map(clamp_drawer_ratio)
            .unwrap_or(MIN_DRAWER_RATIO);

        let saved_side = match db.get_setting("dock_side").as_deref() {
            Some("left") => EdgeSide::Left,
            _ => EdgeSide::Right,
        };

        Ok(Self {
            paths,
            journal_path,
            db: Mutex::new(db),
            blobs,
            side: Arc::new(Mutex::new(saved_side)),
            width_ratio: Arc::new(Mutex::new(saved_ratio)),
            is_open: Arc::new(AtomicBool::new(false)),
            is_dragging_card: Arc::new(AtomicBool::new(false)),
            guard_config: Arc::new(Mutex::new(SilenceGuardConfig::default())),
            hit_tests: Mutex::new(HitTestRegistry::default()),
            pending_capture: Mutex::new(None),
        })
    }
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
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
                CardPayload::PinImage { blob_hash, .. } => {
                    live.insert(blob_hash);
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
    db: &DrawerDatabase,
    blobs: &BlobStore,
) -> usize {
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

fn open_desktop_sticker_window(app: &AppHandle, card: &DrawerCard) -> Result<(), String> {
    let label = sticker_window_label(&card.id);
    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(());
    }

    let rect = match &card.payload {
        CardPayload::PinNote { desktop_rect, .. } | CardPayload::PinImage { desktop_rect, .. } => {
            desktop_rect.clone()
        }
        _ => None,
    }
    .unwrap_or(CssRectDip {
        x: 240.0,
        y: 140.0,
        width: 320.0,
        height: 280.0,
    });

    let width = rect.width.clamp(250.0, 760.0);
    let height = rect.height.clamp(200.0, 820.0);
    let x = rect.x.max(24.0);
    let y = rect.y.max(24.0);

    let url = WebviewUrl::App(format!("sticker-canvas.html?cardId={}", card.id).into());
    let win = WebviewWindowBuilder::new(app, &label, url)
        .title(&card.title)
        .inner_size(width, height)
        .min_inner_size(250.0, 38.0)
        .max_inner_size(760.0, 820.0)
        .position(x, y)
        .resizable(true)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(true)
        .build()
        .map_err(|e| format!("创建桌面便签窗口失败: {e}"))?;

    strip_sticker_dwm_border(&win);
    Ok(())
}

fn close_desktop_sticker_window(app: &AppHandle, card_id: &str) {
    let label = sticker_window_label(card_id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.close();
    }
}

fn do_stash_under_cursor(app: &AppHandle) -> Result<DrawerCard, String> {
    let state = app.state::<AppState>();
    let stashed = match stash_window_under_cursor(&state.blobs, &state.journal_path) {
        Ok(s) => s,
        Err(err) => {
            // Rollback safety net: sweep any screenshot blob written before SW_HIDE failed
            if let Ok(db) = state.db.lock() {
                let _ = gc_orphan_blobs(&db, &state.blobs);
            }
            return Err(err);
        }
    };

    let ts = now_millis();
    let existing = state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .list_cards()
        .unwrap_or_default();
    let max_z = existing.iter().map(|c| c.z_index).max().unwrap_or(1);
    let offset = (existing.len() % 7) as f64;

    let card = DrawerCard {
        id: format!("win-{}", Uuid::new_v4()),
        title: stashed.title.clone(),
        kind: CardKind::Window,
        location: CardLocation::Drawer,
        workspace_id: Some("default".to_string()),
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
        },
    };

    state
        .db
        .lock()
        .map_err(|e| e.to_string())?
        .upsert_card(&card)
        .map_err(|e| e.to_string())?;

    // Open drawer smoothly to showcase the flying-in stashed app card
    let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
    let ratio = state
        .width_ratio
        .lock()
        .map(|r| *r)
        .unwrap_or(MIN_DRAWER_RATIO);
    if !state.is_open.load(Ordering::SeqCst) {
        state.is_open.store(true, Ordering::SeqCst);
        let app_clone = app.clone();
        std::thread::spawn(move || {
            slide_drawer_window(&app_clone, side, ratio, true, false);
            let _ = app_clone.emit("sidetray://drawer-visibility", true);
        });
    }
    let _ = app.emit("sidetray://card-stashed", &card);
    Ok(card)
}

#[tauri::command]
fn get_runtime_info(state: State<'_, AppState>) -> RuntimeInfo {
    let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
    RuntimeInfo {
        is_portable: state.paths.is_portable,
        data_root: state.paths.data_root.to_string_lossy().to_string(),
        side,
    }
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
fn list_cards(state: State<'_, AppState>) -> Result<Vec<DrawerCard>, String> {
    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.list_cards().map_err(|e| e.to_string())
}

#[tauri::command]
fn upsert_card(app: AppHandle, state: State<'_, AppState>, card: DrawerCard) -> Result<(), String> {
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.upsert_card(&card).map_err(|e| e.to_string())?;
    }
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(())
}

#[tauri::command]
fn delete_card(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    close_desktop_sticker_window(&app, &id);
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        db.delete_card(&id).map_err(|e| e.to_string())?;
        let _ = gc_orphan_blobs(&db, &state.blobs);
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
    card.location = CardLocation::Desktop;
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
    state: State<'_, AppState>,
    card_id: String,
) -> Result<(), String> {
    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        if let Ok(cards) = db.list_cards() {
            let max_z = cards.iter().map(|c| c.z_index).max().unwrap_or(1);
            if let Some(mut card) = cards.into_iter().find(|c| c.id == card_id) {
                card.location = CardLocation::Drawer;
                // Ensure the returned card lands cleanly inside the visible drawer area
                // (dragging it off the drawer edge earlier can leave pile_x negative/out-of-bounds)
                card.pile_x = card.pile_x.clamp(24.0, 260.0);
                card.pile_y = card.pile_y.clamp(24.0, 320.0);
                card.z_index = max_z + 1;
                card.updated_at = now_millis();
                db.upsert_card(&card).map_err(|e| e.to_string())?;
            }
        }
    }
    let _ = app.emit("sidetray://cards-changed", ());
    close_desktop_sticker_window(&app, &card_id);
    Ok(())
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

#[tauri::command]
fn set_manual_silent(state: State<'_, AppState>, silent: bool) -> Result<bool, String> {
    let mut guard = state.guard_config.lock().map_err(|e| e.to_string())?;
    guard.manual_silent = silent;
    Ok(guard.manual_silent)
}

#[tauri::command]
fn stash_cursor_window(app: AppHandle) -> Result<DrawerCard, String> {
    do_stash_under_cursor(&app)
}

#[tauri::command]
fn restore_window_card(
    app: AppHandle,
    state: State<'_, AppState>,
    card_id: String,
    identity: WindowIdentity,
) -> Result<(), String> {
    // Prefer authoritative Rust-side journal entry (immune to any JS roundtrip issues)
    let target_identity =
        find_in_journal(&state.journal_path, identity.hwnd).unwrap_or(identity);

    // Restore first; only collapse drawer once restoration succeeds
    restore_stashed_window(&target_identity, &state.journal_path)?;

    if state.is_open.load(Ordering::SeqCst) {
        state.is_open.store(false, Ordering::SeqCst);
        let side = state.side.lock().map(|s| *s).unwrap_or(EdgeSide::Right);
        let ratio = state
            .width_ratio
            .lock()
            .map(|r| *r)
            .unwrap_or(MIN_DRAWER_RATIO);
        slide_drawer_window(&app, side, ratio, false, true);
        let _ = app.emit("sidetray://drawer-visibility", false);
    }

    {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        let _ = db.delete_card(&card_id);
        let _ = gc_orphan_blobs(&db, &state.blobs);
    }
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(())
}

#[tauri::command]
fn restore_all_windows(app: AppHandle, state: State<'_, AppState>) -> Result<usize, String> {
    let count = {
        let db = state.db.lock().map_err(|e| e.to_string())?;
        cleanup_all_window_cards_and_blobs(&state.journal_path, &db, &state.blobs)
    };
    let _ = app.emit("sidetray://cards-changed", ());
    Ok(count)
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
fn capture_region_commit(
    state: State<'_, AppState>,
    region: ScreenRectPx,
    pin_immediately: bool,
) -> Result<CaptureCommitResult, String> {
    let pending_guard = state.pending_capture.lock().map_err(|e| e.to_string())?;
    let pending = pending_guard
        .as_ref()
        .ok_or_else(|| "No pending screen capture available".to_string())?;

    let (blob_hash, width, height, preview_data_url) =
        crop_and_store(pending, region, &state.blobs)?;

    let ts = now_millis();
    let desktop_rect = Some(CssRectDip {
        x: region.x as f64 / pending.scale_factor.max(1.0),
        y: region.y as f64 / pending.scale_factor.max(1.0),
        width: width as f64 / pending.scale_factor.max(1.0),
        height: height as f64 / pending.scale_factor.max(1.0),
    });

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
        sort_order: 0,
        pile_x: 32.0,
        pile_y: 44.0,
        z_index: 99,
        rotation: -1.2,
        scale: 1.0,
        created_at: ts,
        updated_at: ts,
        is_starred: false,
        expires_at: None,
        payload: CardPayload::PinImage {
            blob_hash,
            mime: "image/png".to_string(),
            width,
            height,
            desktop_rect,
            opacity: 1.0,
            preview_data_url: Some(preview_data_url.clone()),
        },
    };

    let db = state.db.lock().map_err(|e| e.to_string())?;
    db.upsert_card(&card).map_err(|e| e.to_string())?;

    Ok(CaptureCommitResult {
        card,
        preview_data_url,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let Some(_single_instance) = SingleInstanceGuard::acquire() else {
        return;
    };

    let app_state = AppState::init().expect("failed to initialize SideTray state");

    let app = tauri::Builder::default()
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

            // Spawn zero-hook screen-edge velocity bump detector sharing state atomics directly
            let _bump = EdgeBumpController::spawn(
                app.handle().clone(),
                state.side.clone(),
                state.width_ratio.clone(),
                state.guard_config.clone(),
                state.is_open.clone(),
                state.is_dragging_card.clone(),
            );

            // Build system tray icon & right-click management menu
            let open_item = MenuItem::with_id(app, "open", "打开 / 收起抽屉 (Alt+Q)", true, None::<&str>)?;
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
                            if let Ok(db) = state.db.lock() {
                                let _ = cleanup_all_window_cards_and_blobs(
                                    &state.journal_path,
                                    &db,
                                    &state.blobs,
                                );
                            } else {
                                let _ = restore_all_from_journal(&state.journal_path);
                            }
                            let _ = app.emit("sidetray://windows-restored-all", ());
                            let _ = app.emit("sidetray://cards-changed", ());
                        }
                        "quit" => {
                            if let Ok(db) = state.db.lock() {
                                let _ = cleanup_all_window_cards_and_blobs(
                                    &state.journal_path,
                                    &db,
                                    &state.blobs,
                                );
                            } else {
                                let _ = restore_all_from_journal(&state.journal_path);
                            }
                            app.exit(0);
                        }
                        _ => {}
                    }
                })
                .build(app)?;

            // Global hotkeys (Win32 RegisterHotKey, zero low-level hooks)
            let h_toggle = app.handle().clone();
            let _ = app.global_shortcut().on_shortcut("Alt+Q", move |_app, _sc, event| {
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
            });

            // Point-and-stash hotkey: point mouse at ANY window + press Alt+Shift+S
            let h_stash = app.handle().clone();
            let _ = app.global_shortcut().on_shortcut("Alt+Shift+S", move |_app, _sc, event| {
                if event.state == ShortcutState::Pressed {
                    let h = h_stash.clone();
                    std::thread::spawn(move || {
                        if let Err(err) = do_stash_under_cursor(&h) {
                            let _ = h.emit("sidetray://toast", err);
                        }
                    });
                }
            });

            let h_cap = app.handle().clone();
            let _ = app.global_shortcut().on_shortcut("Alt+A", move |_app, _sc, event| {
                if event.state == ShortcutState::Pressed {
                    let _ = h_cap.emit("sidetray://hotkey-capture", ());
                }
            });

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

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_runtime_info,
            set_dock_side,
            resize_drawer_by_cursor,
            commit_drawer_width,
            set_card_dragging,
            list_cards,
            upsert_card,
            delete_card,
            pin_card_to_desktop,
            unpin_card_to_drawer,
            export_note_file,
            reorder_cards,
            toggle_drawer,
            close_drawer,
            set_manual_silent,
            stash_cursor_window,
            restore_window_card,
            restore_all_windows,
            sync_sticker_hit_rects,
            capture_screen_begin,
            capture_region_commit
        ])
        .build(tauri::generate_context!())
        .expect("error while building SideTray");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            let state = app_handle.state::<AppState>();
            if let Ok(db) = state.db.lock() {
                let _ = cleanup_all_window_cards_and_blobs(
                    &state.journal_path,
                    &db,
                    &state.blobs,
                );
            } else {
                let _ = restore_all_from_journal(&state.journal_path);
            };
        }
    });
}
