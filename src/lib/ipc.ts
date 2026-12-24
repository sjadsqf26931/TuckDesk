import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  CardPayload,
  DrawerBox,
  DrawerCard,
  EdgeSide,
  ScreenRectPx,
  StickerHitRect,
  WindowIdentity,
} from "@/types/card";

export interface RuntimeInfo {
  is_portable: boolean;
  data_root: string;
  side: EdgeSide;
}

export interface ShortcutConfig {
  toggle_drawer: string;
  stash_window: string;
  capture_screen: string;
}

export const DEFAULT_SHORTCUTS: ShortcutConfig = {
  toggle_drawer: "Alt+Q",
  stash_window: "Alt+Shift+S",
  capture_screen: "Alt+Shift+A",
};

export interface WindowSnapRect {
  title: string;
  rect: ScreenRectPx;
}

export interface CapturedFrameMeta {
  monitor_id: string;
  rect: ScreenRectPx;
  scale_factor: number;
  preview_data_url: string;
  window_rects: WindowSnapRect[];
}

export interface CaptureCommitResult {
  card: DrawerCard;
  preview_data_url: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function blobImageUrl(hash?: string | null): string | null {
  if (!hash || !isTauriRuntime()) return null;
  return convertFileSrc(`${hash}.png`, "tdblob");
}

export function cardImageSrc(payload: CardPayload): string | null {
  if (payload.type === "pin_image") {
    return payload.preview_data_url ?? blobImageUrl(payload.blob_hash);
  }
  if (payload.type === "window") {
    return payload.preview_data_url ?? blobImageUrl(payload.thumbnail_hash);
  }
  return null;
}

export function cardThumbSrc(payload: CardPayload): string | null {
  if (payload.type === "pin_image") {
    return (
      blobImageUrl(payload.thumbnail_blob_hash) ??
      payload.preview_data_url ??
      blobImageUrl(payload.blob_hash)
    );
  }
  return cardImageSrc(payload);
}

export async function ipcGetRuntimeInfo(): Promise<RuntimeInfo> {
  if (!isTauriRuntime()) {
    return {
      is_portable: true,
      data_root: "Browser Preview Mode",
      side: "right",
    };
  }
  return invoke<RuntimeInfo>("get_runtime_info");
}

export async function ipcSetDockSide(side: EdgeSide): Promise<EdgeSide> {
  if (!isTauriRuntime()) return side;
  return invoke<EdgeSide>("set_dock_side", { side });
}

export async function ipcSetCardDragging(dragging: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_card_dragging", { dragging });
}

export async function ipcResizeDrawerByCursor(): Promise<number> {
  if (!isTauriRuntime()) return 1 / 3;
  return invoke<number>("resize_drawer_by_cursor");
}

export async function ipcCommitDrawerWidth(): Promise<number> {
  if (!isTauriRuntime()) return 1 / 3;
  return invoke<number>("commit_drawer_width");
}

export async function ipcCloseDrawer(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("close_drawer");
}

export async function ipcGetShortcuts(): Promise<ShortcutConfig> {
  if (!isTauriRuntime()) return DEFAULT_SHORTCUTS;
  return invoke<ShortcutConfig>("get_shortcuts");
}

export async function ipcUpdateShortcuts(
  config: ShortcutConfig,
): Promise<ShortcutConfig> {
  if (!isTauriRuntime()) return config;
  return invoke<ShortcutConfig>("update_shortcuts", { config });
}

export async function ipcResetShortcuts(): Promise<ShortcutConfig> {
  if (!isTauriRuntime()) return DEFAULT_SHORTCUTS;
  return invoke<ShortcutConfig>("reset_shortcuts");
}

export async function ipcSetShortcutsPaused(paused: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_shortcuts_paused", { paused });
}

export async function ipcPickAndMigrateDataDir(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>("pick_and_migrate_data_dir");
}

export async function ipcResetDataDir(): Promise<string> {
  if (!isTauriRuntime()) return "C:\\Users\\Default\\.tuckDesk";
  return invoke<string>("reset_data_dir");
}

export async function ipcListCards(): Promise<DrawerCard[] | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DrawerCard[]>("list_cards");
}

export async function ipcGetCard(id: string): Promise<DrawerCard | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DrawerCard | null>("get_card", { id });
}

export async function ipcUpsertCard(card: DrawerCard): Promise<void> {
  if (!isTauriRuntime()) return;
  const { justArrived: _ignored, ...clean } = card;
  await invoke("upsert_card", { card: clean });
}

export async function ipcDeleteCard(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("delete_card", { id });
}

export async function ipcPinCardToDesktop(card: DrawerCard): Promise<void> {
  if (!isTauriRuntime()) return;
  const { justArrived: _ignored, ...clean } = card;
  await invoke("pin_card_to_desktop", { card: clean });
}

export async function ipcUnpinCardToDrawer(cardId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("unpin_card_to_drawer", { cardId });
}

export async function ipcAddFileLinks(paths: string[]): Promise<DrawerCard[]> {
  if (!isTauriRuntime() || paths.length === 0) return [];
  return invoke<DrawerCard[]>("add_file_links", { paths });
}

export async function ipcPickAndAddFileLinks(): Promise<DrawerCard[]> {
  if (!isTauriRuntime()) return [];
  return invoke<DrawerCard[]>("pick_and_add_file_links");
}

export async function ipcPasteClipboardFiles(): Promise<DrawerCard[]> {
  if (!isTauriRuntime()) return [];
  return invoke<DrawerCard[]>("paste_clipboard_files");
}

export async function ipcPasteClipboardImage(): Promise<DrawerCard | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DrawerCard | null>("paste_clipboard_image");
}

export async function ipcStartCardOutboundDrag(cardId: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("start_card_outbound_drag", { cardId });
}

export async function ipcOpenFileLink(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("open_file_link", { path });
}

export async function ipcOpenWebUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("open_web_url", { url });
}

export async function ipcAddWebLink(
  url: string,
  title?: string,
): Promise<DrawerCard | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DrawerCard>("add_web_link_card", {
    url,
    title: title ?? null,
  });
}

export async function ipcAddInlineImage(
  dataUrl: string,
  title?: string,
  sourceUrl?: string,
): Promise<DrawerCard | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DrawerCard>("add_inline_image_card", {
    dataUrl,
    title: title ?? null,
    sourceUrl: sourceUrl ?? null,
  });
}

export async function ipcAddWebImage(
  imageUrl: string,
  pageUrl?: string,
  title?: string,
): Promise<DrawerCard | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DrawerCard>("add_web_image_card", {
    imageUrl,
    pageUrl: pageUrl ?? null,
    title: title ?? null,
  });
}

export async function ipcRetryImageDownload(cardId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("retry_image_card_download", { cardId });
}

export async function ipcCancelImageDownload(cardId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("cancel_image_card_download", { cardId });
}

export async function ipcCheckMissingFileLinks(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return invoke<string[]>("check_missing_file_links");
}

export async function ipcPurgeMissingFileLinks(): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("purge_missing_file_links");
}

export async function ipcRevealFileLink(path: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("reveal_file_link", { path });
}

export async function ipcExportNoteFile(
  title: string,
  content: string,
  format: "md" | "txt",
): Promise<string | null> {
  if (!isTauriRuntime()) {
    const ext = format === "md" ? "md" : "txt";
    const body =
      format === "md"
        ? `# ${title}\n\n${content}\n`
        : `${title}\n================\n\n${content}\n`;
    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title || "note"}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    return a.download;
  }
  return invoke<string | null>("export_note_file", { title, content, format });
}

export type DrawerSkinId =
  | "oak"
  | "walnut"
  | "steel"
  | "library"
  | "cream"
  | "cyberpunk"
  | "liquid"
  | "abstract"
  | "carved";

export async function ipcGetDrawerSkin(): Promise<DrawerSkinId> {
  if (!isTauriRuntime()) return "oak";
  return invoke<DrawerSkinId>("get_drawer_skin");
}

export async function ipcSetDrawerSkin(skin: DrawerSkinId): Promise<DrawerSkinId> {
  if (!isTauriRuntime()) return skin;
  return invoke<DrawerSkinId>("set_drawer_skin", { skin });
}

export interface WorkspaceInfo {
  id: string;
  name: string;
  sort_order: number;
  created_at: number;
}

export async function ipcListWorkspaces(): Promise<WorkspaceInfo[]> {
  if (!isTauriRuntime()) {
    return [{ id: "default", name: "默认工作区", sort_order: 0, created_at: 0 }];
  }
  return invoke<WorkspaceInfo[]>("list_workspaces");
}

export async function ipcGetActiveWorkspace(): Promise<string> {
  if (!isTauriRuntime()) return "default";
  return invoke<string>("get_active_workspace");
}

export async function ipcSetActiveWorkspace(workspaceId: string): Promise<string> {
  if (!isTauriRuntime()) return workspaceId;
  return invoke<string>("set_active_workspace", { workspaceId });
}

export async function ipcCreateWorkspace(name: string): Promise<WorkspaceInfo> {
  if (!isTauriRuntime()) {
    return {
      id: `ws-${Date.now()}`,
      name,
      sort_order: 1,
      created_at: Date.now(),
    };
  }
  return invoke<WorkspaceInfo>("create_workspace", { name });
}

export async function ipcRenameWorkspace(id: string, name: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("rename_workspace", { id, name });
}

export async function ipcDeleteWorkspace(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("delete_workspace", { id });
}

export async function ipcMoveCardsToWorkspace(
  cardIds: string[],
  workspaceId: string,
): Promise<number> {
  if (!isTauriRuntime() || cardIds.length === 0) return 0;
  return invoke<number>("move_cards_to_workspace", { cardIds, workspaceId });
}

export async function ipcRestoreWorkspaceWindows(
  workspaceId: string,
): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("restore_workspace_windows", { workspaceId });
}

export async function ipcSetManualSilent(silent: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return silent;
  return invoke<boolean>("set_manual_silent", { silent });
}

export async function ipcRestoreWindowCard(
  cardId: string,
  identity: WindowIdentity,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("restore_window_card", { cardId, identity });
}

export async function ipcCloseWindowCard(
  cardId: string,
  identity: WindowIdentity,
): Promise<boolean> {
  if (!isTauriRuntime()) return true;
  return invoke<boolean>("close_window_card", { cardId, identity });
}

export async function ipcRestoreAllWindows(): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("restore_all_windows");
}

export async function ipcSyncStickerHitRects(
  monitorId: string,
  rects: StickerHitRect[],
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("sync_sticker_hit_rects", { monitorId, rects });
}

export async function ipcCaptureScreenBegin(): Promise<CapturedFrameMeta | null> {
  if (!isTauriRuntime()) return null;
  return invoke<CapturedFrameMeta>("capture_screen_begin");
}

export async function ipcGetPendingCapture(): Promise<CapturedFrameMeta | null> {
  if (!isTauriRuntime()) return null;
  return invoke<CapturedFrameMeta | null>("get_pending_capture");
}

export async function ipcCancelCapture(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("cancel_capture");
}

export async function ipcSetStickerClickThrough(
  cardId: string,
  enabled: boolean,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_sticker_click_through", { cardId, enabled });
}

export async function ipcCopyCardImageToClipboard(cardId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("copy_card_image_to_clipboard", { cardId });
}

export async function ipcCaptureRegionCopy(
  region: ScreenRectPx,
  annotatedPngBase64?: string | null,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("capture_region_copy", {
    region,
    annotatedPngBase64: annotatedPngBase64 ?? null,
  });
}

export async function ipcCaptureRegionCommit(
  region: ScreenRectPx,
  pinImmediately: boolean,
  annotatedPngBase64?: string | null,
): Promise<CaptureCommitResult | null> {
  if (!isTauriRuntime()) return null;
  return invoke<CaptureCommitResult>("capture_region_commit", {
    region,
    pinImmediately,
    annotatedPngBase64: annotatedPngBase64 ?? null,
  });
}

export interface EcoSettings {
  enabled: boolean;
  exempt_exes: string[];
}

export async function ipcGetEcoSettings(): Promise<EcoSettings> {
  if (!isTauriRuntime()) {
    return { enabled: true, exempt_exes: [] };
  }
  return invoke<EcoSettings>("get_eco_settings");
}

export async function ipcSetBgEcoEnabled(enabled: boolean): Promise<EcoSettings> {
  if (!isTauriRuntime()) {
    return { enabled, exempt_exes: [] };
  }
  return invoke<EcoSettings>("set_bg_eco_enabled", { enabled });
}

export async function ipcToggleExeEcoExempt(
  exePath: string,
  exempt: boolean,
): Promise<EcoSettings> {
  if (!isTauriRuntime()) {
    return { enabled: true, exempt_exes: exempt ? [exePath.toLowerCase()] : [] };
  }
  return invoke<EcoSettings>("toggle_exe_eco_exempt", { exePath, exempt });
}

export async function ipcTrimWindowWorkingSet(
  identity: WindowIdentity,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("trim_window_working_set", { identity });
}

export async function ipcGetAutoStart(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("get_auto_start");
}

export async function ipcSetAutoStart(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return enabled;
  return invoke<boolean>("set_auto_start", { enabled });
}

export async function ipcGetAutoOpenOnStash(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("get_auto_open_on_stash");
}

export async function ipcSetAutoOpenOnStash(enabled: boolean): Promise<boolean> {
  if (!isTauriRuntime()) return enabled;
  return invoke<boolean>("set_auto_open_on_stash", { enabled });
}

export async function ipcGetOnboardingState(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>("get_onboarding_state");
}

export async function ipcSetOnboardingState(stateJson: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("set_onboarding_state", { stateJson });
}

export async function ipcResetOnboardingState(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("reset_onboarding_state");
}

export async function ipcListBoxes(): Promise<DrawerBox[]> {
  if (!isTauriRuntime()) return [];
  return invoke<DrawerBox[]>("list_boxes");
}

export async function ipcCreateBox(
  name: string,
  pileX: number,
  pileY: number,
  zIndex: number,
  cardIds: string[],
): Promise<DrawerBox | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DrawerBox>("create_box", {
    name,
    pileX,
    pileY,
    zIndex,
    cardIds,
  });
}

export async function ipcRenameBox(id: string, name: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("rename_box", { id, name });
}

export async function ipcMoveBox(
  id: string,
  pileX: number,
  pileY: number,
  zIndex: number,
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("move_box", { id, pileX, pileY, zIndex });
}

export async function ipcAssignCardsToBox(
  cardIds: string[],
  boxId: string | null,
): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("assign_cards_to_box", { cardIds, boxId });
}

export async function ipcDissolveBox(id: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("dissolve_box", { id });
}

export async function ipcRestoreBoxWindows(boxId: string): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("restore_box_windows", { boxId });
}

export async function onTauriEvent<T>(
  event: string,
  handler: (payload: T) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<T>(event, (e) => handler(e.payload));
}
