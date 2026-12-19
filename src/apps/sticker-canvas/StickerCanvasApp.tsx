import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import {
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Download,
  EyeOff,
  FileText,
  GripHorizontal,
  Plus,
} from "lucide-react";
import { InlineNoteEditor } from "@/components/InlineNoteEditor";
import {
  ipcExportNoteFile,
  ipcListCards,
  ipcUnpinCardToDrawer,
  ipcUpsertCard,
  isTauriRuntime,
  onTauriEvent,
} from "@/lib/ipc";
import { countNoteTasks, toggleAllNoteTasks } from "@/lib/noteTasks";
import type { DrawerCard } from "@/types/card";

type ResizeDirection =
  | "East"
  | "North"
  | "NorthEast"
  | "NorthWest"
  | "South"
  | "SouthEast"
  | "SouthWest"
  | "West";

const COLLAPSED_HEIGHT = 38;

const RESIZE_HANDLES: Array<{
  dir: ResizeDirection;
  className: string;
}> = [
  { dir: "NorthWest", className: "top-0 left-0 h-3 w-3 cursor-nwse-resize z-30" },
  { dir: "NorthEast", className: "top-0 right-0 h-3 w-3 cursor-nesw-resize z-30" },
  { dir: "SouthWest", className: "bottom-0 left-0 h-3 w-3 cursor-nesw-resize z-30" },
  { dir: "SouthEast", className: "bottom-0 right-0 h-3.5 w-3.5 cursor-nwse-resize z-30" },
  { dir: "North", className: "top-0 left-3 right-3 h-1.5 cursor-ns-resize z-20" },
  { dir: "South", className: "bottom-0 left-3 right-3 h-1.5 cursor-ns-resize z-20" },
  { dir: "West", className: "left-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-20" },
  { dir: "East", className: "right-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-20" },
];

export function StickerCanvasApp() {
  const cardId = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("cardId") ?? "";
  }, []);

  const [card, setCard] = useState<DrawerCard | null>(null);
  const [titleDraft, setTitleDraft] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [addTaskSignal, setAddTaskSignal] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const cardRef = useRef<DrawerCard | null>(null);
  cardRef.current = card;
  const collapsedRef = useRef(false);
  collapsedRef.current = collapsed;
  const unpinningRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const expandedHeightRef = useRef(280);
  const saveRectTimerRef = useRef<number | null>(null);
  const saveContentTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (editingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [editingTitle]);

  const loadCard = useCallback(async () => {
    if (!cardId) return;
    const all = await ipcListCards();
    const found = all?.find((c) => c.id === cardId) ?? null;
    if (found) {
      setCard(found);
      setTitleDraft(found.title);
      if (
        (found.payload.type === "pin_note" ||
          found.payload.type === "pin_image") &&
        found.payload.desktop_rect?.height
      ) {
        expandedHeightRef.current = Math.max(
          200,
          found.payload.desktop_rect.height,
        );
      }
    }
  }, [cardId]);

  useEffect(() => {
    void loadCard();
    let unlisten: (() => void) | null = null;
    void onTauriEvent<void>("sidetray://cards-changed", () => {
      void loadCard();
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, [loadCard]);

  // Persist desktop window position & size on move/resize (skip height overwrite while rolled up)
  useEffect(() => {
    if (!isTauriRuntime() || !cardId) return;
    const appWin = getCurrentWindow();

    const schedulePersistBounds = () => {
      if (unpinningRef.current) return;
      if (saveRectTimerRef.current !== null) {
        window.clearTimeout(saveRectTimerRef.current);
      }
      saveRectTimerRef.current = window.setTimeout(async () => {
        saveRectTimerRef.current = null;
        if (unpinningRef.current) return;
        const current = cardRef.current;
        if (!current) return;
        if (
          current.payload.type !== "pin_note" &&
          current.payload.type !== "pin_image"
        ) {
          return;
        }
        try {
          const [pos, size, scale] = await Promise.all([
            appWin.outerPosition(),
            appWin.outerSize(),
            appWin.scaleFactor(),
          ]);
          const factor = scale || 1;
          const logicalW = Math.round(size.width / factor);
          const logicalH = Math.round(size.height / factor);
          if (!collapsedRef.current && logicalH >= 140) {
            expandedHeightRef.current = logicalH;
          }
          const nextRect = {
            x: Math.round(pos.x / factor),
            y: Math.round(pos.y / factor),
            width: logicalW,
            height: collapsedRef.current ? expandedHeightRef.current : logicalH,
          };
          const updated: DrawerCard = {
            ...current,
            updated_at: Date.now(),
            payload: {
              ...current.payload,
              desktop_rect: nextRect,
            },
          };
          setCard(updated);
          await ipcUpsertCard(updated);
        } catch {
          // Ignore transient window close errors
        }
      }, 260);
    };

    let unMoved: (() => void) | null = null;
    let unResized: (() => void) | null = null;
    void appWin.onMoved(() => schedulePersistBounds()).then((fn) => {
      unMoved = fn;
    });
    void appWin.onResized(() => schedulePersistBounds()).then((fn) => {
      unResized = fn;
    });

    return () => {
      if (saveRectTimerRef.current !== null) {
        window.clearTimeout(saveRectTimerRef.current);
      }
      if (saveContentTimerRef.current !== null) {
        window.clearTimeout(saveContentTimerRef.current);
      }
      unMoved?.();
      unResized?.();
    };
  }, [cardId]);

  const scheduleSaveCard = useCallback((updated: DrawerCard, immediate = false) => {
    if (unpinningRef.current) return;
    setCard(updated);
    if (saveContentTimerRef.current !== null) {
      window.clearTimeout(saveContentTimerRef.current);
      saveContentTimerRef.current = null;
    }
    if (immediate) {
      void ipcUpsertCard(updated);
    } else {
      saveContentTimerRef.current = window.setTimeout(() => {
        saveContentTimerRef.current = null;
        if (!unpinningRef.current) {
          void ipcUpsertCard(updated);
        }
      }, 180);
    }
  }, []);

  const handleContentChange = useCallback(
    (nextContent: string) => {
      const current = cardRef.current;
      if (!current || current.payload.type !== "pin_note") return;
      scheduleSaveCard({
        ...current,
        updated_at: Date.now(),
        payload: {
          ...current.payload,
          content: nextContent,
        },
      });
    },
    [scheduleSaveCard],
  );

  const handleCommitTitle = () => {
    setEditingTitle(false);
    if (!card || card.payload.type !== "pin_note") return;
    const clean = titleDraft.trim() || "便签";
    setTitleDraft(clean);
    if (clean === card.title) return;
    scheduleSaveCard(
      {
        ...card,
        title: clean,
        updated_at: Date.now(),
      },
      true,
    );
  };

  const handleToggleAllTasks = () => {
    if (!card || card.payload.type !== "pin_note") return;
    const nextContent = toggleAllNoteTasks(card.payload.content);
    scheduleSaveCard(
      {
        ...card,
        updated_at: Date.now(),
        payload: {
          ...card.payload,
          content: nextContent,
        },
      },
      true,
    );
  };

  const handleToggleCollapse = async () => {
    const nextCollapsed = !collapsed;
    setCollapsed(nextCollapsed);
    if (!isTauriRuntime()) return;

    try {
      const appWin = getCurrentWindow();
      const [size, scale] = await Promise.all([
        appWin.outerSize(),
        appWin.scaleFactor(),
      ]);
      const factor = scale || 1;
      const curW = Math.max(250, Math.round(size.width / factor));
      const curH = Math.round(size.height / factor);
      if (nextCollapsed) {
        if (curH >= 140) {
          expandedHeightRef.current = curH;
        }
        await appWin.setSize(new LogicalSize(curW, COLLAPSED_HEIGHT));
      } else {
        await appWin.setSize(
          new LogicalSize(curW, Math.max(200, expandedHeightRef.current)),
        );
      }
    } catch {
      // Ignore resize error
    }
  };

  const handleExport = async (format: "md" | "txt") => {
    if (!card || card.payload.type !== "pin_note") return;
    const saved = await ipcExportNoteFile(
      card.title,
      card.payload.content,
      format,
    );
    if (saved) {
      setExportFeedback(`已导出 .${format}`);
      window.setTimeout(() => setExportFeedback(null), 1800);
    }
  };

  const handleStartDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.detail >= 2) return;
    if ((e.target as HTMLElement).closest("button, input, textarea")) return;
    if (!isTauriRuntime()) return;

    const startX = e.clientX;
    const startY = e.clientY;

    const onMove = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) >= 4) {
        cleanup();
        void getCurrentWindow().startDragging();
      }
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
  };

  const handleStartResize = (
    e: React.PointerEvent<HTMLDivElement>,
    dir: ResizeDirection,
  ) => {
    if (e.button !== 0 || collapsed) return;
    e.stopPropagation();
    if (isTauriRuntime()) {
      void getCurrentWindow().startResizeDragging(dir);
    }
  };

  const handleHideToDrawer = () => {
    if (!card) return;
    unpinningRef.current = true;
    if (saveRectTimerRef.current !== null) {
      window.clearTimeout(saveRectTimerRef.current);
      saveRectTimerRef.current = null;
    }
    if (saveContentTimerRef.current !== null) {
      window.clearTimeout(saveContentTimerRef.current);
      saveContentTimerRef.current = null;
    }
    void ipcUnpinCardToDrawer(card.id);
  };

  if (!card) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#fffdf7] text-xs text-stone-500">
        正在加载...
      </div>
    );
  }

  const isNote = card.payload.type === "pin_note";
  const taskStats =
    card.payload.type === "pin_note"
      ? countNoteTasks(card.payload.content)
      : { done: 0, total: 0 };

  return (
    <div className="group/win relative flex h-screen w-screen flex-col overflow-hidden border border-[#d6c5ad] bg-[#fffdf7] text-stone-800 shadow-[0_8px_24px_rgba(52,38,22,0.22)] select-none">
      {/* Native 8-direction resize handles (disabled while rolled up to 38px bar) */}
      {!collapsed &&
        RESIZE_HANDLES.map((h) => (
          <div
            key={h.dir}
            onPointerDown={(e) => handleStartResize(e, h.dir)}
            className={`absolute ${h.className}`}
          />
        ))}

      {!collapsed && (
        <div className="pointer-events-none absolute right-1 bottom-1 z-20 h-2.5 w-2.5 border-r-2 border-b-2 border-[#b59c7c]/65" />
      )}

      {/* Minimalist 1-click header bar (drag anywhere on header to move; double-click title to rename) */}
      <header
        onPointerDown={handleStartDrag}
        className="flex h-[36px] shrink-0 cursor-grab items-center justify-between gap-1.5 border-b border-[#e8dcc9] bg-gradient-to-b from-[#f7efe0] to-[#f1e5d2] px-2.5 active:cursor-grabbing"
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#9c8465]" />
          {editingTitle ? (
            <input
              ref={titleInputRef}
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={handleCommitTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "Escape") {
                  e.currentTarget.blur();
                }
              }}
              className="min-w-0 flex-1 rounded bg-white px-1.5 py-0.5 text-xs font-semibold text-stone-800 ring-1 ring-amber-600/50 outline-none"
            />
          ) : (
            <span
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (isNote) setEditingTitle(true);
              }}
              title="按住拖动窗口，双击修改标题"
              className="min-w-0 flex-1 truncate text-xs font-semibold text-stone-800"
            >
              {card.title}
            </span>
          )}
          {taskStats.total > 0 && (
            <span className="shrink-0 rounded bg-amber-200/75 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-950">
              {taskStats.done}/{taskStats.total}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {isNote && !collapsed && (
            <>
              <button
                type="button"
                onClick={() => setAddTaskSignal((n) => n + 1)}
                title="一键添加待办"
                className="rounded p-1 text-stone-600 transition-colors hover:bg-[#e5d5bc]/80 hover:text-stone-900"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              {taskStats.total > 0 && (
                <button
                  type="button"
                  onClick={handleToggleAllTasks}
                  title={
                    taskStats.done === taskStats.total
                      ? "全部取消完成"
                      : "一键全部完成"
                  }
                  className="rounded p-1 text-stone-600 transition-colors hover:bg-[#e5d5bc]/80 hover:text-amber-900"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => void handleToggleCollapse()}
            title={collapsed ? "展开便签" : "一键折叠收起"}
            className="rounded p-1 text-stone-600 transition-colors hover:bg-[#e5d5bc]/80 hover:text-stone-900"
          >
            {collapsed ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleHideToDrawer}
            title="一键隐藏（收回抽屉）"
            className="rounded p-1 text-stone-600 transition-colors hover:bg-[#e5d5bc]/80 hover:text-stone-900"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Direct click-to-edit body (hidden when rolled up) */}
      {!collapsed && card.payload.type === "pin_note" && (
        <div className="flex min-h-0 flex-1 flex-col px-3 pt-2 pb-1.5">
          <InlineNoteEditor
            content={card.payload.content}
            onChange={handleContentChange}
            addTaskSignal={addTaskSignal}
          />

          {/* Ultra-slim hover export bar */}
          <div className="mt-1 flex shrink-0 items-center justify-between text-[10.5px] text-stone-400">
            <span>
              {exportFeedback ? (
                <span className="font-medium text-amber-800">
                  {exportFeedback}
                </span>
              ) : (
                ""
              )}
            </span>
            <div className="flex items-center gap-1 opacity-55 transition-opacity group-hover/win:opacity-100">
              <button
                type="button"
                onClick={() => void handleExport("md")}
                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-stone-600 hover:bg-[#efe4d2] hover:text-stone-900"
                title="导出为 Markdown (.md)"
              >
                <Download className="h-2.5 w-2.5" />
                .md
              </button>
              <button
                type="button"
                onClick={() => void handleExport("txt")}
                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-stone-600 hover:bg-[#efe4d2] hover:text-stone-900"
                title="导出为纯文本 (.txt)"
              >
                <FileText className="h-2.5 w-2.5" />
                .txt
              </button>
            </div>
          </div>
        </div>
      )}

      {!collapsed &&
        card.payload.type === "pin_image" &&
        card.payload.preview_data_url && (
          <div className="flex min-h-0 flex-1 items-center justify-center bg-[#faf6ee] p-2">
            <img
              src={card.payload.preview_data_url}
              alt={card.title}
              draggable={false}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        )}
    </div>
  );
}
