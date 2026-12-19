import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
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

export interface CapturedFrameMeta {
  monitor_id: string;
  rect: ScreenRectPx;
  scale_factor: number;
  preview_data_url: string;
}

export interface CaptureCommitResult {
  card: DrawerCard;
  preview_data_url: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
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

export async function ipcListCards(): Promise<DrawerCard[] | null> {
  if (!isTauriRuntime()) return null;
  return invoke<DrawerCard[]>("list_cards");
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

export async function ipcCaptureRegionCommit(
  region: ScreenRectPx,
  pinImmediately: boolean,
): Promise<CaptureCommitResult | null> {
  if (!isTauriRuntime()) return null;
  return invoke<CaptureCommitResult>("capture_region_commit", {
    region,
    pinImmediately,
  });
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
