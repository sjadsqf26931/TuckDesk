import { memo, useEffect, useRef, useState } from "react";
import * as ContextMenu from "@radix-ui/react-context-menu";
import {
  AppWindow,
  Box as BoxIcon,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Pencil,
  RotateCcw,
  StickyNote,
  Terminal,
  Ungroup,
} from "lucide-react";
import { cardThumbSrc } from "@/lib/ipc";
import type { DrawerBox, DrawerCard } from "@/types/card";

export const BOX_CARD_SIZE = 220; // Fixed 125% square organizer box

interface BoxCardProps {
  box: DrawerBox;
  items: DrawerCard[];
  isDropTarget?: boolean;
  onOpen: (boxId: string) => void;
  onQuickOpenItem: (card: DrawerCard) => void;
  onBringToFront: (boxId: string, persist?: boolean) => void;
  onMove: (boxId: string, x: number, y: number, persist: boolean) => void;
  onRename: (boxId: string, name: string) => void;
  onDissolve: (boxId: string) => void;
  onRestoreWindows: (boxId: string) => void;
  onDragStateChange: (dragging: boolean) => void;
}

function renderMiniItemIcon(card: DrawerCard) {
  if (card.payload.type === "window") {
    if (card.payload.icon_data_url) {
      return (
        <img
          src={card.payload.icon_data_url}
          alt=""
          draggable={false}
          className="h-6 w-6 rounded-[5px] object-contain"
        />
      );
    }
    return <AppWindow className="h-5 w-5 text-sky-600/90" />;
  }

  if (card.payload.type === "drop_file") {
    if (card.payload.icon_data_url) {
      return (
        <img
          src={card.payload.icon_data_url}
          alt=""
          draggable={false}
          className="h-6 w-6 rounded-[5px] object-contain"
        />
      );
    }
    return card.payload.is_dir ? (
      <Folder className="h-5 w-5 text-amber-600/90" />
    ) : (
      <FileText className="h-5 w-5 text-emerald-700/85" />
    );
  }

  if (card.payload.type === "pin_image") {
    const thumb = cardThumbSrc(card.payload);
    if (thumb) {
      return (
        <img
          src={thumb}
          alt=""
          draggable={false}
          className="h-full w-full rounded-[6px] object-cover"
        />
      );
    }
    return <ImageIcon className="h-5 w-5 text-violet-600/85" />;
  }

  if (card.payload.type === "pin_note") {
    return <StickyNote className="h-5 w-5 text-amber-600/90" />;
  }

  if (card.payload.type === "drop_text") {
    return card.payload.is_url ? (
      <Globe className="h-5 w-5 text-blue-600/85" />
    ) : (
      <FileText className="h-5 w-5 text-stone-600/85" />
    );
  }

  return <Terminal className="h-5 w-5 text-stone-600" />;
}

export const BoxCard = memo(function BoxCard({
  box,
  items,
  isDropTarget = false,
  onOpen,
  onQuickOpenItem,
  onBringToFront,
  onMove,
  onRename,
  onDissolve,
  onRestoreWindows,
  onDragStateChange,
}: BoxCardProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const glideRafRef = useRef<number | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const openDelayTimerRef = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(box.name);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (glideRafRef.current !== null) {
        window.cancelAnimationFrame(glideRafRef.current);
        glideRafRef.current = null;
      }
      if (openDelayTimerRef.current !== null) {
        window.clearTimeout(openDelayTimerRef.current);
        openDelayTimerRef.current = null;
      }
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    setNameDraft(box.name);
  }, [box.name]);

  useEffect(() => {
    if (renaming && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [renaming]);

  const commitRename = () => {
    setRenaming(false);
    const clean = nameDraft.trim();
    if (clean && clean !== box.name) {
      onRename(box.id, clean);
    } else {
      setNameDraft(box.name);
    }
  };

  // Sort items by most recently updated so the 8 icon slots show the freshest items
  const sortedItems = [...items].sort((a, b) => b.updated_at - a.updated_at);
  const hasOverflow = sortedItems.length > 8;
  const visibleIcons = hasOverflow ? sortedItems.slice(0, 7) : sortedItems.slice(0, 8);
  const windowCount = items.filter((c) => c.kind === "window").length;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || renaming) return;
    if ((e.target as HTMLElement).closest("input, button")) return;

    e.stopPropagation();
    const el = boxRef.current;
    if (!el) return;

    if (glideRafRef.current !== null) {
      window.cancelAnimationFrame(glideRafRef.current);
      glideRafRef.current = null;
    }
    dragCleanupRef.current?.();

    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const clickedSlotEl = (e.target as HTMLElement).closest<HTMLElement>(
      "[data-box-item-id]",
    );
    const clickedItemId = clickedSlotEl?.getAttribute("data-box-item-id") ?? null;

    // Second click on an icon slot: cancel pending Box open and quick-launch the item directly!
    if (clickedItemId && e.detail >= 2) {
      if (openDelayTimerRef.current !== null) {
        window.clearTimeout(openDelayTimerRef.current);
        openDelayTimerRef.current = null;
      }
      const targetItem = items.find((it) => it.id === clickedItemId);
      if (targetItem) {
        onQuickOpenItem(targetItem);
      }
      return;
    }

    onBringToFront(box.id, false);
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const baseX = box.pile_x;
    const baseY = box.pile_y;
    let moved = false;
    let lastDx = 0;
    let lastDy = 0;
    let lastClientX = startX;
    let lastClientY = startY;
    let lastMoveAt = performance.now();
    let vx = 0;
    let vy = 0;
    let rafId: number | null = null;
    let finished = false;

    const applyTransform = () => {
      rafId = null;
      if (!boxRef.current) return;
      boxRef.current.style.transform = `translate3d(${lastDx}px, ${lastDy}px, 0) scale(1.02)`;
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onWindowMove);
      window.removeEventListener("pointerup", onWindowUp);
      window.removeEventListener("pointercancel", onWindowUp);
      window.removeEventListener("blur", onWindowBlur);
      dragCleanupRef.current = null;
    };

    const commitFinalPosition = (finalX: number, finalY: number) => {
      if (boxRef.current) {
        boxRef.current.style.transform = "";
      }
      setDragging(false);
      onDragStateChange(false);
      onMove(box.id, Math.max(8, Math.round(finalX)), Math.max(8, Math.round(finalY)), true);
    };

    const finish = (clientX: number, clientY: number) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      try {
        if (el.hasPointerCapture(pointerId)) {
          el.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }

      if (!moved) {
        if (boxRef.current) boxRef.current.style.transform = "";
        if (clickedItemId) {
          // Brief double-click grace window on icon slots so double-clicking launches the item directly
          if (openDelayTimerRef.current !== null) {
            window.clearTimeout(openDelayTimerRef.current);
          }
          openDelayTimerRef.current = window.setTimeout(() => {
            openDelayTimerRef.current = null;
            onOpen(box.id);
          }, 220);
        } else {
          onOpen(box.id);
        }
        return;
      }

      const rawDx = clientX - startX;
      const nextX = Math.max(8, baseX + rawDx);
      const nextY = Math.max(8, baseY + (clientY - startY));
      const elapsedSinceMove = performance.now() - lastMoveAt;
      const finalVx = elapsedSinceMove <= 65 ? vx : 0;
      const finalVy = elapsedSinceMove <= 65 ? vy : 0;
      const speed = Math.hypot(finalVx, finalVy);

      if (speed < 0.18 || !boxRef.current) {
        commitFinalPosition(nextX, nextY);
        return;
      }

      const coastDist = Math.min(36, speed * 48);
      const targetX = Math.max(8, nextX + (finalVx / speed) * coastDist);
      const targetY = Math.max(8, nextY + (finalVy / speed) * coastDist);
      const startDx = nextX - baseX;
      const startDy = nextY - baseY;
      const endDx = targetX - baseX;
      const endDy = targetY - baseY;

      if (Math.hypot(endDx - startDx, endDy - startDy) < 2) {
        commitFinalPosition(nextX, nextY);
        return;
      }

      const glideStart = performance.now();
      const glideDuration = 130;
      const stepGlide = (ts: number) => {
        const node = boxRef.current;
        if (!node) {
          glideRafRef.current = null;
          commitFinalPosition(targetX, targetY);
          return;
        }
        const t = Math.min(1, (ts - glideStart) / glideDuration);
        const eased = 1 - Math.pow(1 - t, 3);
        const curDx = startDx + (endDx - startDx) * eased;
        const curDy = startDy + (endDy - startDy) * eased;
        const curScale = 1.02 + (1 - 1.02) * eased;
        node.style.transform = `translate3d(${curDx}px, ${curDy}px, 0) scale(${curScale})`;
        if (t < 1) {
          glideRafRef.current = window.requestAnimationFrame(stepGlide);
        } else {
          glideRafRef.current = null;
          commitFinalPosition(targetX, targetY);
        }
      };
      glideRafRef.current = window.requestAnimationFrame(stepGlide);
    };

    const onWindowMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      if ((ev.buttons & 1) === 0) {
        finish(ev.clientX, ev.clientY);
        return;
      }

      const now = performance.now();
      const dt = now - lastMoveAt;
      if (dt >= 4 && dt <= 100) {
        const instVx = (ev.clientX - lastClientX) / dt;
        const instVy = (ev.clientY - lastClientY) / dt;
        vx = vx * 0.45 + instVx * 0.55;
        vy = vy * 0.45 + instVy * 0.55;
      } else if (dt > 100) {
        vx = 0;
        vy = 0;
      }
      lastClientX = ev.clientX;
      lastClientY = ev.clientY;
      lastMoveAt = now;

      const dx = ev.clientX - startX;
      const rawNextY = baseY + (ev.clientY - startY);
      const clampedY = Math.max(8, rawNextY);
      const dy = clampedY - baseY;

      if (!moved && Math.hypot(dx, dy) >= 5) {
        moved = true;
        setDragging(true);
        onDragStateChange(true);
      }
      if (!moved) return;

      lastDx = dx;
      lastDy = dy;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyTransform);
      }
    };

    const onWindowUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      finish(ev.clientX, ev.clientY);
    };

    const onWindowBlur = () => {
      finish(lastClientX, lastClientY);
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onWindowMove);
    window.addEventListener("pointerup", onWindowUp);
    window.addEventListener("pointercancel", onWindowUp);
    window.addEventListener("blur", onWindowBlur);
  };

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div
          ref={boxRef}
          data-box-id={box.id}
          onPointerDown={handlePointerDown}
          style={{
            left: `${box.pile_x}px`,
            top: `${box.pile_y}px`,
            width: `${BOX_CARD_SIZE}px`,
            height: `${BOX_CARD_SIZE}px`,
            zIndex: dragging ? 9999 : box.z_index,
            willChange: dragging ? "transform" : undefined,
          }}
          className={`drawer-box-frame group absolute flex flex-col select-none rounded-[18px] p-[7px] ${
            dragging
              ? "cursor-grabbing shadow-[0_22px_38px_rgba(24,16,8,0.38)]"
              : "cursor-pointer transition-shadow duration-150 hover:shadow-[0_16px_30px_rgba(36,24,12,0.32)]"
          } ${
            isDropTarget
              ? "scale-[1.05] ring-2 ring-amber-400 ring-offset-2 ring-offset-transparent"
              : ""
          }`}
        >
          {/* Open-lid top rim bevel detail */}
          <div className="drawer-box-lid-lip pointer-events-none mx-auto mb-[3px] h-[3px] w-12 shrink-0 rounded-full opacity-70" />

          {/* Inner recessed tray cavity */}
          <div className="drawer-box-cavity relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[12px]">
            {/* Top 1/3: Box Name + Item Count */}
            <div className="drawer-box-header flex h-[33%] shrink-0 items-center justify-between gap-1.5 px-3">
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <BoxIcon className="drawer-box-accent h-3.5 w-3.5 shrink-0 opacity-80" />
                {renaming ? (
                  <input
                    ref={inputRef}
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename();
                      if (e.key === "Escape") {
                        setNameDraft(box.name);
                        setRenaming(false);
                      }
                    }}
                    className="w-full rounded border border-amber-500 bg-white/95 px-1.5 py-0.5 text-[12px] font-semibold text-stone-800 outline-none"
                  />
                ) : (
                  <span
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setRenaming(true);
                    }}
                    title={`${box.name}（单击打开，按住拖动，双击改名）`}
                    className="drawer-box-title truncate text-[13px] font-semibold tracking-tight"
                  >
                    {box.name}
                  </span>
                )}
              </div>
              <span className="drawer-box-count shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-medium">
                {items.length}
              </span>
            </div>

            {/* Subtle physical divider groove */}
            <div className="drawer-box-divider mx-2.5 h-px shrink-0" />

            {/* Bottom 2/3: 4 icons per row, no text names, overflow shows ... */}
            <div className="grid h-[67%] grid-cols-4 grid-rows-2 content-center items-center justify-items-center gap-2 p-2.5">
              {items.length === 0 ? (
                <div className="col-span-4 row-span-2 flex flex-col items-center justify-center gap-1 opacity-50">
                  <FolderOpen className="drawer-box-title h-5 w-5" />
                  <span className="drawer-box-title text-[10px]">空盒子 · 拖入收纳</span>
                </div>
              ) : (
                <>
                  {visibleIcons.map((item) => (
                    <div
                      key={item.id}
                      data-box-item-id={item.id}
                      title={`${item.title}\n双击直接打开 / 释放`}
                      className="drawer-box-slot flex h-9 w-9 items-center justify-center overflow-hidden rounded-[8px] shadow-2xs transition-transform duration-100 hover:scale-110 hover:ring-1 hover:ring-amber-400/75"
                    >
                      {renderMiniItemIcon(item)}
                    </div>
                  ))}
                  {hasOverflow && (
                    <div
                      title={`还有 ${sortedItems.length - 7} 项内容`}
                      className="drawer-box-slot flex h-9 w-9 items-center justify-center rounded-[8px] font-mono text-[13px] font-bold tracking-widest opacity-85"
                    >
                      ···
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {isDropTarget && (
            <div className="pointer-events-none absolute -top-3 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-md">
              松手放入盒子
            </div>
          )}
        </div>
      </ContextMenu.Trigger>

      <ContextMenu.Portal>
        <ContextMenu.Content className="z-[10050] min-w-[176px] rounded-xl border border-stone-200/90 bg-white/96 p-1.5 text-xs text-stone-800 shadow-[0_14px_34px_rgba(24,16,8,0.22)] backdrop-blur-md">
          <ContextMenu.Item
            onSelect={() => onOpen(box.id)}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 outline-none hover:bg-amber-50 hover:text-amber-900"
          >
            <FolderOpen className="h-3.5 w-3.5 text-amber-700" />
            打开盒子
          </ContextMenu.Item>
          <ContextMenu.Item
            onSelect={() => setRenaming(true)}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 outline-none hover:bg-stone-100"
          >
            <Pencil className="h-3.5 w-3.5 text-stone-500" />
            重命名盒子
          </ContextMenu.Item>
          {windowCount > 0 && (
            <ContextMenu.Item
              onSelect={() => onRestoreWindows(box.id)}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 outline-none hover:bg-emerald-50 hover:text-emerald-800"
            >
              <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
              一键恢复盒内软件 ({windowCount})
            </ContextMenu.Item>
          )}
          <ContextMenu.Separator className="my-1 h-px bg-stone-200/80" />
          <ContextMenu.Item
            onSelect={() => onDissolve(box.id)}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-amber-800 outline-none hover:bg-amber-50"
          >
            <Ungroup className="h-3.5 w-3.5" />
            解散盒子（内容放回抽屉）
          </ContextMenu.Item>
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
});
