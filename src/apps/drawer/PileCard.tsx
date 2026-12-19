import { useEffect, useRef, useState } from "react";
import * as ContextMenu from "@radix-ui/react-context-menu";
import {
  AppWindow,
  CheckCheck,
  Download,
  ExternalLink,
  FileText,
  Pin,
  Plus,
  RotateCcw,
  Star,
  Terminal,
  Trash2,
} from "lucide-react";
import { InlineNoteEditor } from "@/components/InlineNoteEditor";
import { countNoteTasks, toggleAllNoteTasks } from "@/lib/noteTasks";
import type { DrawerCard, EdgeSide } from "@/types/card";

const BASE_CARD_WIDTH = 264;
const MIN_CARD_SCALE = 1.0;
const MAX_CARD_SCALE = 2.2;
const MIN_NOTE_WIDTH = 264;
const MAX_NOTE_WIDTH = 640;
const DEFAULT_NOTE_HEIGHT = 220;
const MIN_NOTE_HEIGHT = 170;
const MAX_NOTE_HEIGHT = 620;

type CornerKey = "tl" | "tr" | "bl" | "br";
type NoteResizeDir = "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";

interface PileCardProps {
  card: DrawerCard;
  side: EdgeSide;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onBringToFront: (id: string) => void;
  onMove: (id: string, x: number, y: number, persist: boolean) => void;
  onTransform: (
    id: string,
    scale: number,
    rotation: number,
    persist: boolean,
  ) => void;
  onResizeNote: (
    id: string,
    x: number,
    y: number,
    width: number | null,
    height: number | null,
    persist: boolean,
  ) => void;
  onDragStateChange: (dragging: boolean, nearReleaseEdge: boolean) => void;
  onReleaseToDesktop: (card: DrawerCard) => void;
  onUpdateNote: (id: string, title: string, content: string) => void;
  onExportNote: (card: DrawerCard, format: "md" | "txt") => void;
  onToggleStar: (id: string) => void;
  onRemove: (id: string) => void;
}

const KIND_STYLE = {
  pin: {
    label: "便签",
    icon: Pin,
    badge: "bg-[#f5f1ea] text-[#6d5c49] border border-[#e6dfd3]",
    surface: "bg-[#fffefb] border-[#e4ddd1]",
  },
  drop: {
    label: "文件",
    icon: FileText,
    badge: "bg-[#f3f4f1] text-[#5c6458] border border-[#e1e5de]",
    surface: "bg-[#fcfcfa] border-[#dfe2dc]",
  },
  window: {
    label: "窗口",
    icon: AppWindow,
    badge: "bg-[#f5f3ef] text-[#5e554b] border border-[#e5e0d8]",
    surface: "bg-white border-[#e4dfd7]",
  },
  action: {
    label: "快捷",
    icon: Terminal,
    badge: "bg-[#f5f3ef] text-[#5e554b] border border-[#e5e0d8]",
    surface: "bg-[#fcfbf9] border-[#e4dfd7]",
  },
} as const;

const CORNER_HANDLES: Array<{
  key: CornerKey;
  posClass: string;
  cursorClass: string;
  bracketClass: string;
}> = [
  {
    key: "tl",
    posClass: "-top-1.5 -left-1.5",
    cursorClass: "cursor-nwse-resize",
    bracketClass: "top-1.5 left-1.5 border-t-2 border-l-2 rounded-tl-[2px]",
  },
  {
    key: "tr",
    posClass: "-top-1.5 -right-1.5",
    cursorClass: "cursor-nesw-resize",
    bracketClass: "top-1.5 right-1.5 border-t-2 border-r-2 rounded-tr-[2px]",
  },
  {
    key: "bl",
    posClass: "-bottom-1.5 -left-1.5",
    cursorClass: "cursor-nesw-resize",
    bracketClass: "bottom-1.5 left-1.5 border-b-2 border-l-2 rounded-bl-[2px]",
  },
  {
    key: "br",
    posClass: "-bottom-1.5 -right-1.5",
    cursorClass: "cursor-nwse-resize",
    bracketClass: "bottom-1.5 right-1.5 border-b-2 border-r-2 rounded-br-[2px]",
  },
];

const NOTE_RESIZE_HANDLES: Array<{
  dir: NoteResizeDir;
  className: string;
  bracketClass?: string;
}> = [
  {
    dir: "nw",
    className: "-top-1.5 -left-1.5 z-30 h-4 w-4 cursor-nwse-resize",
    bracketClass: "top-1.5 left-1.5 border-t-2 border-l-2 rounded-tl-[2px]",
  },
  {
    dir: "ne",
    className: "-top-1.5 -right-1.5 z-30 h-4 w-4 cursor-nesw-resize",
    bracketClass: "top-1.5 right-1.5 border-t-2 border-r-2 rounded-tr-[2px]",
  },
  {
    dir: "sw",
    className: "-bottom-1.5 -left-1.5 z-30 h-4 w-4 cursor-nesw-resize",
    bracketClass: "bottom-1.5 left-1.5 border-b-2 border-l-2 rounded-bl-[2px]",
  },
  {
    dir: "se",
    className: "-bottom-1.5 -right-1.5 z-30 h-4 w-4 cursor-nwse-resize",
    bracketClass: "bottom-1.5 right-1.5 border-b-2 border-r-2 rounded-br-[2px]",
  },
  {
    dir: "n",
    className: "-top-1 left-3 right-3 z-20 h-2 cursor-ns-resize",
  },
  {
    dir: "s",
    className: "-bottom-1 left-3 right-3 z-20 h-2 cursor-ns-resize",
  },
  {
    dir: "w",
    className: "-left-1 top-3 bottom-3 z-20 w-2 cursor-ew-resize",
  },
  {
    dir: "e",
    className: "-right-1 top-3 bottom-3 z-20 w-2 cursor-ew-resize",
  },
];

function clampNoteWidth(w: number): number {
  return Math.round(Math.min(MAX_NOTE_WIDTH, Math.max(MIN_NOTE_WIDTH, w)));
}

function clampNoteHeight(h: number): number {
  return Math.round(Math.min(MAX_NOTE_HEIGHT, Math.max(MIN_NOTE_HEIGHT, h)));
}

function clampScale(s: number): number {
  if (!Number.isFinite(s)) return MIN_CARD_SCALE;
  return Math.min(MAX_CARD_SCALE, Math.max(MIN_CARD_SCALE, s));
}

function normalizeDisplayAngle(deg: number): number {
  let a = ((deg % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return Math.round(a);
}

export function PileCard({
  card,
  side,
  containerRef,
  onBringToFront,
  onMove,
  onTransform,
  onResizeNote,
  onDragStateChange,
  onReleaseToDesktop,
  onUpdateNote,
  onExportNote,
  onToggleStar,
  onRemove,
}: PileCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [nearEdge, setNearEdge] = useState(false);
  const [addTaskSignal, setAddTaskSignal] = useState(0);
  const [titleDraft, setTitleDraft] = useState(card.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTitleDraft(card.title);
  }, [card.title]);

  useEffect(() => {
    if (editingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [editingTitle]);

  const dragOrigin = useRef<{
    pointerX: number;
    pointerY: number;
    cardX: number;
    cardY: number;
  } | null>(null);

  const resizeOrigin = useRef<{
    centerX: number;
    centerY: number;
    startDist: number;
    startScale: number;
    rotation: number;
  } | null>(null);

  const noteResizeOrigin = useRef<{
    dir: NoteResizeDir;
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    startW: number;
    startH: number;
    rad: number;
  } | null>(null);

  const suppressContextMenuRef = useRef(false);
  const rotateCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      rotateCleanupRef.current?.();
      rotateCleanupRef.current = null;
    };
  }, []);

  const cardScale = clampScale(card.scale ?? 1.0);
  const isNoteCard = card.payload.type === "pin_note";
  const noteWidth =
    card.payload.type === "pin_note" &&
    typeof card.payload.drawer_width === "number"
      ? clampNoteWidth(card.payload.drawer_width)
      : MIN_NOTE_WIDTH;
  const noteHeight =
    card.payload.type === "pin_note" &&
    typeof card.payload.drawer_height === "number"
      ? clampNoteHeight(card.payload.drawer_height)
      : DEFAULT_NOTE_HEIGHT;
  const meta = KIND_STYLE[card.kind];
  const Icon = meta.icon;

  const isNearReleaseEdge = (clientX: number, nextX: number): boolean => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return false;
    if (isNoteCard) {
      const visualRight = nextX + noteWidth;
      return side === "right"
        ? clientX <= rect.left + 48 || nextX <= -36
        : clientX >= rect.right - 48 || visualRight >= rect.width + 36;
    }
    const extraHalfW = ((cardScale - 1) * BASE_CARD_WIDTH) / 2;
    const visualLeft = nextX - extraHalfW;
    const visualRight = nextX + BASE_CARD_WIDTH + extraHalfW;
    return side === "right"
      ? clientX <= rect.left + 48 || visualLeft <= -36
      : clientX >= rect.right - 48 || visualRight >= rect.width + 36;
  };

  // --- Right-button hold & drag to rotate around card center ---
  const startRightRotateTracking = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;

    onBringToFront(card.id);
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const startX = e.clientX;
    const startY = e.clientY;
    let prevAngle =
      Math.atan2(e.clientY - centerY, e.clientX - centerX) * (180 / Math.PI);
    let accumulatedRot = card.rotation;
    let lastCommittedRot = card.rotation;
    let moved = false;
    const activeScale = cardScale;

    const handleWindowMove = (ev: PointerEvent) => {
      if (!moved) {
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (dist < 4) return;
        moved = true;
        suppressContextMenuRef.current = true;
        setRotating(true);
        onDragStateChange(true, false);
      }

      const curAngle =
        Math.atan2(ev.clientY - centerY, ev.clientX - centerX) *
        (180 / Math.PI);
      let step = curAngle - prevAngle;
      if (step > 180) step -= 360;
      if (step < -180) step += 360;
      prevAngle = curAngle;

      accumulatedRot += step;
      const nextRot = ev.shiftKey
        ? Math.round(accumulatedRot / 15) * 15
        : accumulatedRot;
      lastCommittedRot = nextRot;
      onTransform(card.id, activeScale, nextRot, false);
    };

    const handleWindowContextMenu = (ev: MouseEvent) => {
      if (moved) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", handleWindowMove);
      window.removeEventListener("pointerup", handleWindowUp);
      window.removeEventListener("pointercancel", handleWindowUp);
      rotateCleanupRef.current = null;
    };

    const handleWindowUp = () => {
      cleanup();
      if (moved) {
        setRotating(false);
        onDragStateChange(false, false);
        onTransform(card.id, activeScale, lastCommittedRot, true);
        window.setTimeout(() => {
          suppressContextMenuRef.current = false;
          window.removeEventListener(
            "contextmenu",
            handleWindowContextMenu,
            true,
          );
        }, 160);
      } else {
        window.removeEventListener(
          "contextmenu",
          handleWindowContextMenu,
          true,
        );
      }
    };

    rotateCleanupRef.current?.();
    rotateCleanupRef.current = () => {
      cleanup();
      window.removeEventListener("contextmenu", handleWindowContextMenu, true);
    };
    window.addEventListener("pointermove", handleWindowMove);
    window.addEventListener("pointerup", handleWindowUp);
    window.addEventListener("pointercancel", handleWindowUp);
    window.addEventListener("contextmenu", handleWindowContextMenu, true);
  };

  // --- Left-button card drag ---
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      (e.target as HTMLElement).closest(
        "button, input, textarea, [data-note-interactive='true']",
      )
    ) {
      return;
    }
    if ((e.target as HTMLElement).closest("[data-resize-handle='true']")) return;

    if (e.button === 2) {
      startRightRotateTracking(e);
      return;
    }

    if (e.button !== 0) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    onBringToFront(card.id);
    setDragging(true);
    onDragStateChange(true, false);

    dragOrigin.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      cardX: card.pile_x,
      cardY: card.pile_y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragOrigin.current) return;
    const dx = e.clientX - dragOrigin.current.pointerX;
    const dy = e.clientY - dragOrigin.current.pointerY;

    const nextX = dragOrigin.current.cardX + dx;
    const nextY = Math.max(8, dragOrigin.current.cardY + dy);
    const edge = isNearReleaseEdge(e.clientX, nextX);
    setNearEdge(edge);
    onDragStateChange(true, edge);
    onMove(card.id, nextX, nextY, false);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragOrigin.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const dx = e.clientX - dragOrigin.current.pointerX;
    const dy = e.clientY - dragOrigin.current.pointerY;
    const nextX = dragOrigin.current.cardX + dx;
    const nextY = Math.max(8, dragOrigin.current.cardY + dy);
    const releasedOut = nearEdge || isNearReleaseEdge(e.clientX, nextX);

    dragOrigin.current = null;
    setDragging(false);
    setNearEdge(false);
    onDragStateChange(false, false);

    if (releasedOut) {
      onReleaseToDesktop(card);
    } else {
      onMove(card.id, nextX, nextY, true);
    }
  };

  // --- 4-corner proportional scale ---
  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();

    const el = cardRef.current;
    if (!el) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    onBringToFront(card.id);

    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const startDist = Math.max(
      24,
      Math.hypot(e.clientX - centerX, e.clientY - centerY),
    );

    resizeOrigin.current = {
      centerX,
      centerY,
      startDist,
      startScale: cardScale,
      rotation: card.rotation,
    };
    setResizing(true);
    onDragStateChange(true, false);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizing || !resizeOrigin.current) return;
    e.stopPropagation();
    const { centerX, centerY, startDist, startScale, rotation } =
      resizeOrigin.current;
    const curDist = Math.hypot(e.clientX - centerX, e.clientY - centerY);
    const nextScale = clampScale(startScale * (curDist / startDist));
    onTransform(card.id, nextScale, rotation, false);
  };

  const finishResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizing || !resizeOrigin.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const { centerX, centerY, startDist, startScale, rotation } =
      resizeOrigin.current;
    const curDist = Math.hypot(e.clientX - centerX, e.clientY - centerY);
    const finalScale = clampScale(startScale * (curDist / startDist));

    resizeOrigin.current = null;
    setResizing(false);
    onDragStateChange(false, false);
    onTransform(card.id, finalScale, rotation, true);
  };

  // --- Free 8-direction (top/bottom/left/right + 4 corners) resize for note cards ---
  const computeNoteResize = (clientX: number, clientY: number) => {
    const o = noteResizeOrigin.current!;
    const rawDx = clientX - o.pointerX;
    const rawDy = clientY - o.pointerY;
    // Project pointer delta onto the card's local rotated axes
    const cos = Math.cos(-o.rad);
    const sin = Math.sin(-o.rad);
    const dx = rawDx * cos - rawDy * sin;
    const dy = rawDx * sin + rawDy * cos;

    let nextW = o.startW;
    let nextH = o.startH;
    let nextX = o.startX;
    let nextY = o.startY;

    if (o.dir.includes("e")) {
      nextW = clampNoteWidth(o.startW + dx);
    } else if (o.dir.includes("w")) {
      nextW = clampNoteWidth(o.startW - dx);
      nextX = o.startX + (o.startW - nextW);
    }

    if (o.dir.includes("s")) {
      nextH = clampNoteHeight(o.startH + dy);
    } else if (o.dir.includes("n")) {
      nextH = clampNoteHeight(o.startH - dy);
      nextY = Math.max(8, o.startY + (o.startH - nextH));
    }

    return { nextX, nextY, nextW, nextH };
  };

  const handleNoteResizeDown = (
    e: React.PointerEvent<HTMLDivElement>,
    dir: NoteResizeDir,
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    onBringToFront(card.id);

    noteResizeOrigin.current = {
      dir,
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: card.pile_x,
      startY: card.pile_y,
      startW: noteWidth,
      startH: noteHeight,
      rad: (card.rotation * Math.PI) / 180,
    };
    setResizing(true);
    onDragStateChange(true, false);
  };

  const handleNoteResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizing || !noteResizeOrigin.current) return;
    e.stopPropagation();
    const { nextX, nextY, nextW, nextH } = computeNoteResize(
      e.clientX,
      e.clientY,
    );
    onResizeNote(card.id, nextX, nextY, nextW, nextH, false);
  };

  const finishNoteResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizing || !noteResizeOrigin.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const { nextX, nextY, nextW, nextH } = computeNoteResize(
      e.clientX,
      e.clientY,
    );
    noteResizeOrigin.current = null;
    setResizing(false);
    onDragStateChange(false, false);
    onResizeNote(card.id, nextX, nextY, nextW, nextH, true);
  };

  const isInteracting = dragging || resizing || rotating;
  const isTransformed = isNoteCard
    ? noteWidth !== MIN_NOTE_WIDTH ||
      noteHeight !== DEFAULT_NOTE_HEIGHT ||
      Math.abs(card.rotation) > 0.5
    : Math.abs(cardScale - 1) > 0.01 || Math.abs(card.rotation) > 0.5;
  const noteTaskStats =
    card.payload.type === "pin_note"
      ? countNoteTasks(card.payload.content)
      : { done: 0, total: 0 };

  const handleNoteContentChange = (nextContent: string) => {
    onUpdateNote(card.id, titleDraft, nextContent);
  };

  const handleCommitTitle = () => {
    setEditingTitle(false);
    if (card.payload.type !== "pin_note") return;
    const clean = titleDraft.trim() || "便签";
    setTitleDraft(clean);
    if (clean !== card.title) {
      onUpdateNote(card.id, clean, card.payload.content);
    }
  };

  const handleToggleAllTasks = () => {
    if (card.payload.type !== "pin_note") return;
    const next = toggleAllNoteTasks(card.payload.content);
    onUpdateNote(card.id, titleDraft, next);
  };

  const flyClass = card.justArrived
    ? side === "right"
      ? "animate-fly-in-right"
      : "animate-fly-in-left"
    : "";

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div
          ref={cardRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onContextMenu={(e) => {
            if (suppressContextMenuRef.current) {
              e.preventDefault();
              e.stopPropagation();
              suppressContextMenuRef.current = false;
            }
          }}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest("[data-resize-handle='true']")) {
              return;
            }
            if (card.kind === "window") {
              onReleaseToDesktop(card);
            }
          }}
          style={
            {
              left: card.pile_x,
              top: card.pile_y,
              width: isNoteCard ? `${noteWidth}px` : `${BASE_CARD_WIDTH}px`,
              height: isNoteCard ? `${noteHeight}px` : undefined,
              zIndex: isInteracting ? 9999 : card.z_index,
              transformOrigin: "center center",
              "--card-rot": `${card.rotation}deg`,
              transform: isNoteCard
                ? dragging
                  ? `rotate(${card.rotation}deg) scale(1.02)`
                  : `rotate(${card.rotation}deg)`
                : dragging
                  ? `rotate(${card.rotation}deg) scale(${cardScale * 1.03})`
                  : `rotate(${card.rotation}deg) scale(${cardScale})`,
            } as React.CSSProperties
          }
          className={`group pile-card ${flyClass} ${
            isNoteCard ? "flex flex-col" : ""
          } ${isInteracting ? "dragging" : ""} ${
            rotating
              ? "cursor-grabbing"
              : dragging
                ? "cursor-grabbing"
                : "cursor-grab"
          } absolute rounded-[4px] border select-none ${
            nearEdge
              ? "border-amber-600 bg-white shadow-[0_14px_30px_rgba(68,42,18,0.38)] ring-1 ring-amber-500/70"
              : isInteracting
                ? `${meta.surface} shadow-[4px_20px_34px_rgba(46,28,12,0.36)]`
                : `${meta.surface} shadow-[2px_6px_14px_rgba(48,28,12,0.24)] hover:shadow-[3px_10px_20px_rgba(48,28,12,0.3)]`
          }`}
        >
          {/* Resize handles: free 8-direction (edges + corners) for note cards, 4-corner proportional for others */}
          {isNoteCard
            ? NOTE_RESIZE_HANDLES.map((h) => (
                <div
                  key={h.dir}
                  data-resize-handle="true"
                  onPointerDown={(e) => handleNoteResizeDown(e, h.dir)}
                  onPointerMove={handleNoteResizeMove}
                  onPointerUp={finishNoteResize}
                  onPointerCancel={finishNoteResize}
                  title="拖动上下左右边或四角自由调整大小"
                  className={`absolute ${h.className}`}
                >
                  {h.bracketClass && (
                    <span
                      className={`pointer-events-none absolute h-2.5 w-2.5 border-[#7c6142]/75 transition-opacity duration-150 ${h.bracketClass} ${
                        resizing
                          ? "opacity-100"
                          : "opacity-0 group-hover:opacity-80"
                      }`}
                    />
                  )}
                </div>
              ))
            : CORNER_HANDLES.map((corner) => (
                <div
                  key={corner.key}
                  data-resize-handle="true"
                  onPointerDown={handleResizePointerDown}
                  onPointerMove={handleResizePointerMove}
                  onPointerUp={finishResize}
                  onPointerCancel={finishResize}
                  title="按住拖动可等比例缩放"
                  className={`absolute ${corner.posClass} z-30 h-4 w-4 ${corner.cursorClass}`}
                >
                  <span
                    className={`pointer-events-none absolute h-2.5 w-2.5 border-[#7c6142]/75 transition-opacity duration-150 ${corner.bracketClass} ${
                      resizing
                        ? "opacity-100"
                        : "opacity-0 group-hover:opacity-80"
                    }`}
                  />
                </div>
              ))}

          {/* Transient live size / scale / angle HUD while resizing or rotating */}
          {(resizing || rotating) && (
            <div className="pointer-events-none absolute top-1/2 left-1/2 z-40 -translate-x-1/2 -translate-y-1/2 rounded-full bg-stone-900/78 px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber-50 shadow-md backdrop-blur-xs">
              {resizing
                ? isNoteCard
                  ? `${noteWidth} × ${noteHeight}`
                  : `${Math.round(cardScale * 100)}%`
                : `${normalizeDisplayAngle(card.rotation)}°`}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 px-2.5 py-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[10px] font-medium ${meta.badge}`}
              >
                <Icon className="h-2.5 w-2.5" />
                {meta.label}
              </span>
              {card.payload.type === "pin_note" && editingTitle ? (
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
                  className="min-w-0 flex-1 rounded bg-white px-1 text-xs font-medium text-stone-800 ring-1 ring-amber-600/50 outline-none"
                />
              ) : (
                <span
                  onPointerDown={(e) => {
                    if (card.payload.type === "pin_note" && e.detail >= 2) {
                      e.stopPropagation();
                      setEditingTitle(true);
                    }
                  }}
                  onDoubleClick={(e) => {
                    if (card.payload.type === "pin_note") {
                      e.stopPropagation();
                      setEditingTitle(true);
                    }
                  }}
                  title={
                    card.payload.type === "pin_note"
                      ? "按住拖动卡片，双击修改标题"
                      : card.title
                  }
                  className="truncate text-xs font-medium text-stone-800"
                >
                  {card.title}
                </span>
              )}
              {noteTaskStats.total > 0 && (
                <span className="shrink-0 rounded bg-amber-100/80 px-1 py-0.2 font-mono text-[10px] text-amber-900">
                  {noteTaskStats.done}/{noteTaskStats.total}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              {card.payload.type === "pin_note" && (
                <>
                  <button
                    type="button"
                    onClick={() => setAddTaskSignal((n) => n + 1)}
                    className="rounded p-1 text-stone-400 transition-colors hover:bg-stone-200/70 hover:text-stone-800"
                    title="一键添加待办"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                  {noteTaskStats.total > 0 && (
                    <button
                      type="button"
                      onClick={handleToggleAllTasks}
                      className="rounded p-1 text-stone-400 transition-colors hover:bg-stone-200/70 hover:text-amber-800"
                      title={
                        noteTaskStats.done === noteTaskStats.total
                          ? "全部取消完成"
                          : "一键全部完成"
                      }
                    >
                      <CheckCheck className="h-3 w-3" />
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => onReleaseToDesktop(card)}
                className="rounded p-1 text-stone-400 transition-colors hover:bg-stone-200/70 hover:text-stone-800"
                title={card.kind === "window" ? "重放" : "贴到桌面"}
              >
                <ExternalLink className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => onToggleStar(card.id)}
                className={`rounded p-1 transition-colors ${
                  card.is_starred
                    ? "text-amber-600"
                    : "text-stone-400 hover:bg-stone-200/60 hover:text-stone-700"
                }`}
              >
                <Star
                  className="h-3 w-3"
                  fill={card.is_starred ? "currentColor" : "none"}
                />
              </button>
            </div>
          </div>

          <div className={isNoteCard ? "flex min-h-0 flex-1 flex-col p-2" : "p-2"}>
            {card.payload.type === "window" && (
              <div>
                {card.payload.preview_data_url ? (
                  <div className="overflow-hidden border border-stone-200 bg-stone-100">
                    <img
                      src={card.payload.preview_data_url}
                      alt={card.title}
                      draggable={false}
                      className="max-h-40 w-full object-cover object-top"
                    />
                  </div>
                ) : (
                  <div className="flex h-24 items-center justify-center bg-stone-100 text-xs text-stone-400">
                    {card.title}
                  </div>
                )}
              </div>
            )}

            {card.payload.type === "pin_image" && card.payload.preview_data_url && (
              <img
                src={card.payload.preview_data_url}
                alt={card.title}
                draggable={false}
                className="max-h-44 w-full border border-stone-200 object-contain"
              />
            )}

            {card.payload.type === "pin_note" && (
              <InlineNoteEditor
                compact
                content={card.payload.content}
                onChange={handleNoteContentChange}
                addTaskSignal={addTaskSignal}
              />
            )}

            {card.payload.type === "drop_file" && (
              <p className="truncate bg-stone-100 px-2 py-1.5 font-mono text-[11px] text-stone-700">
                {card.payload.file_path}
              </p>
            )}
          </div>
        </div>
      </ContextMenu.Trigger>

      <ContextMenu.Portal>
        <ContextMenu.Content className="z-[10000] min-w-40 rounded-md border border-stone-300 bg-[#fdfcfa] p-1 text-xs text-stone-700 shadow-xl">
          <ContextMenu.Item
            onSelect={() => onReleaseToDesktop(card)}
            className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 font-medium outline-none hover:bg-stone-100"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {card.kind === "window" ? "原位重放软件" : "贴出到桌面"}
          </ContextMenu.Item>
          {card.payload.type === "pin_note" && (
            <>
              <ContextMenu.Item
                onSelect={() => setAddTaskSignal((n) => n + 1)}
                className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
              >
                <Plus className="h-3.5 w-3.5" />
                一键添加待办
              </ContextMenu.Item>
              <ContextMenu.Item
                onSelect={() => onExportNote(card, "md")}
                className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
              >
                <Download className="h-3.5 w-3.5" />
                导出为 Markdown (.md)
              </ContextMenu.Item>
              <ContextMenu.Item
                onSelect={() => onExportNote(card, "txt")}
                className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
              >
                <FileText className="h-3.5 w-3.5" />
                导出为纯文本 (.txt)
              </ContextMenu.Item>
            </>
          )}
          {isTransformed && (
            <ContextMenu.Item
              onSelect={() => {
                onTransform(card.id, 1.0, 0, true);
                if (isNoteCard) {
                  onResizeNote(card.id, card.pile_x, card.pile_y, null, null, true);
                }
              }}
              className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              还原大小与角度
            </ContextMenu.Item>
          )}
          <ContextMenu.Item
            onSelect={() => onToggleStar(card.id)}
            className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
          >
            <Star className="h-3.5 w-3.5" />
            {card.is_starred ? "取消星标" : "星标收藏"}
          </ContextMenu.Item>
          {card.kind !== "window" && (
            <>
              <ContextMenu.Separator className="my-1 h-px bg-stone-200" />
              <ContextMenu.Item
                onSelect={() => onRemove(card.id)}
                className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-rose-700 outline-none hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                删除
              </ContextMenu.Item>
            </>
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
