import { memo, useEffect, useRef, useState } from "react";
import * as ContextMenu from "@radix-ui/react-context-menu";
import {
  AppWindow,
  Check,
  CheckCheck,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  Gauge,
  Globe,
  Leaf,
  Link2,
  Pin,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { InlineNoteEditor } from "@/components/InlineNoteEditor";
import { ImageCard, resolveImageStatus } from "@/apps/drawer/ImageCard";
import { blobImageUrl, cardImageSrc } from "@/lib/ipc";
import { countNoteTasks, toggleAllNoteTasks } from "@/lib/noteTasks";
import type { DrawerCard, EdgeSide } from "@/types/card";

const BASE_CARD_WIDTH = 264;
const BASE_IMAGE_LOADING_SIZE = 188;
const BASE_IMAGE_READY_WIDTH = 240;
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
  onBringToFront: (id: string, persist?: boolean) => void;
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
  onCopyImage: (cardId: string) => void;
  onSelectCard: (cardId: string, opts?: { ctrlKey?: boolean }) => void;
  onHoverCard: (cardId: string | null) => void;
  onOpenFile: (path: string) => void;
  onRevealFile: (path: string) => void;
  onOpenUrl?: (url: string) => void;
  onRetryImageDownload?: (cardId: string) => void;
  onCancelImageDownload?: (cardId: string) => void;
  onOutboundDrag?: (card: DrawerCard) => void;
  isMissing?: boolean;
  isExeEcoExempt?: boolean;
  onToggleEcoExempt?: (exePath: string, exempt: boolean) => void;
  onTrimWorkingSet?: (card: DrawerCard) => void;
  onCloseWindow?: (card: DrawerCard) => void;
  isSelected?: boolean;
  selectedCount?: number;
  batchDragDelta?: { dx: number; dy: number } | null;
  onBatchDragMove?: (dx: number, dy: number) => void;
  onBatchDragCommit?: (dx: number, dy: number) => void;
  onBatchReleaseToDesktop?: () => void;
  onBatchRemove?: () => void;
  inBox?: boolean;
  canvasScale?: number;
  drawerBoundsRef?: React.RefObject<HTMLElement | null>;
  onRemoveFromBox?: (cardId: string) => void;
  onDragOutOfBox?: (cardId: string, clientX: number, clientY: number) => void;
  onBoxDragOutsideChange?: (outside: boolean) => void;
  isMergeTarget?: boolean;
  onDragOverlapMove?: (cardId: string, clientX: number, clientY: number) => void;
  onDragOverlapDrop?: (cardId: string, clientX: number, clientY: number) => boolean;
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

export const PileCard = memo(function PileCard({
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
  onCopyImage,
  onSelectCard,
  onHoverCard,
  onOpenFile,
  onRevealFile,
  onOpenUrl,
  onRetryImageDownload,
  onCancelImageDownload,
  onOutboundDrag,
  isMissing = false,
  isExeEcoExempt = false,
  onToggleEcoExempt,
  onTrimWorkingSet,
  onCloseWindow,
  isSelected = false,
  selectedCount = 0,
  batchDragDelta = null,
  onBatchDragMove,
  onBatchDragCommit,
  onBatchReleaseToDesktop,
  onBatchRemove,
  inBox = false,
  canvasScale = 1,
  drawerBoundsRef,
  onRemoveFromBox,
  onDragOutOfBox,
  onBoxDragOutsideChange,
  isMergeTarget = false,
  onDragOverlapMove,
  onDragOverlapDrop,
  onToggleStar,
  onRemove,
}: PileCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [nearEdge, setNearEdge] = useState(false);
  const [flyDone, setFlyDone] = useState(!card.justArrived);
  const [addTaskSignal, setAddTaskSignal] = useState(0);
  const [titleDraft, setTitleDraft] = useState(card.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const [noteEditing, setNoteEditing] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const isMultiSelected = Boolean(isSelected && selectedCount > 1);

  useEffect(() => {
    setTitleDraft(card.title);
  }, [card.title]);

  useEffect(() => {
    if (!card.justArrived) {
      setFlyDone(true);
    } else {
      setFlyDone(false);
    }
  }, [card.justArrived]);

  useEffect(() => {
    if (editingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [editingTitle]);

  const dragOrigin = useRef<{
    pointerId: number;
    pointerX: number;
    pointerY: number;
    cardX: number;
    cardY: number;
    lastDx: number;
    lastDy: number;
    lastClientX: number;
    lastClientY: number;
    lastMoveAt: number;
    vx: number;
    vy: number;
    lastEdge: boolean;
    rafId: number | null;
    captureEl: HTMLDivElement | null;
  } | null>(null);
  const glideRafRef = useRef<number | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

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
      if (glideRafRef.current !== null) {
        window.cancelAnimationFrame(glideRafRef.current);
        glideRafRef.current = null;
      }
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
      rotateCleanupRef.current?.();
      rotateCleanupRef.current = null;
    };
  }, []);

  const cardScale = clampScale(card.scale ?? 1.0);
  const isNoteCard = card.payload.type === "pin_note";
  const isImageCard = card.payload.type === "pin_image";
  const imageCardStatus =
    card.payload.type === "pin_image" ? resolveImageStatus(card.payload) : null;
  const isFileIconCard = card.payload.type === "drop_file";
  const isWebLinkCard =
    card.payload.type === "drop_text" && card.payload.is_url;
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
    if (isWebLinkCard) return false;
    if (isImageCard && imageCardStatus !== "ready") return false;
    if (inBox) {
      const drawerRect = drawerBoundsRef?.current?.getBoundingClientRect();
      if (!drawerRect) return false;
      return side === "right"
        ? clientX <= drawerRect.left + 48
        : clientX >= drawerRect.right - 48;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return false;
    const visualWidth = isFileIconCard
      ? 92
      : isNoteCard
        ? noteWidth
        : isImageCard
          ? Math.round(
              (imageCardStatus === "ready"
                ? BASE_IMAGE_READY_WIDTH
                : BASE_IMAGE_LOADING_SIZE) * cardScale,
            )
          : Math.round(BASE_CARD_WIDTH * cardScale);
    const visualRight = nextX + visualWidth;
    return side === "right"
      ? clientX <= rect.left + 48 || nextX <= -36
      : clientX >= rect.right - 48 || visualRight >= rect.width + 36;
  };

  const isOutsideBoxFrame = (clientX: number, clientY: number): boolean => {
    if (!inBox) return false;
    const boxRect = containerRef.current?.getBoundingClientRect();
    if (!boxRect) return false;
    return (
      clientX < boxRect.left - 8 ||
      clientX > boxRect.right + 8 ||
      clientY < boxRect.top - 8 ||
      clientY > boxRect.bottom + 8
    );
  };

  // --- Right-button hold & drag to rotate around card center ---
  const startRightRotateTracking = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;

    onBringToFront(card.id, false);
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

  // Exit note edit mode when clicking outside the note card or pressing Escape
  useEffect(() => {
    if (!noteEditing) return;
    const onDocPointerDown = (ev: PointerEvent) => {
      if (cardRef.current && !cardRef.current.contains(ev.target as Node)) {
        setNoteEditing(false);
        setEditingTitle(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setNoteEditing(false);
        setEditingTitle(false);
      }
    };
    document.addEventListener("pointerdown", onDocPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [noteEditing]);

  // --- Left-button card drag (tldraw/Excalidraw pattern: window capture + rAF + GPU translate3d) ---
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const isCtrlToggle = (e.ctrlKey || e.metaKey) && e.button === 0;
    onSelectCard(card.id, { ctrlKey: isCtrlToggle });
    setFlyDone(true);
    e.currentTarget.classList.remove("animate-fly-in-right", "animate-fly-in-left");
    if (isCtrlToggle) {
      e.stopPropagation();
      return;
    }
    // Drag-protection for notes in drawer: only allow inner buttons/inputs when noteEditing is active
    const allowInnerControls = !isNoteCard || noteEditing;
    if (
      allowInnerControls &&
      (e.target as HTMLElement).closest(
        "button, input, textarea, [data-note-interactive='true']",
      )
    ) {
      return;
    }
    if ((e.target as HTMLElement).closest("[data-resize-handle='true']")) return;

    if (e.button === 2) {
      if (!isMultiSelected) {
        startRightRotateTracking(e);
      }
      return;
    }

    if (e.button !== 0) return;

    const el = cardRef.current;
    if (!el) return;

    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }

    const groupDrag = isMultiSelected;

    // Bring to front in memory immediately without firing a mid-drag SQLite echo
    onBringToFront(card.id, false);
    setDragging(true);
    onDragStateChange(true, false);

    if (glideRafRef.current !== null) {
      window.cancelAnimationFrame(glideRafRef.current);
      glideRafRef.current = null;
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const baseCardX = card.pile_x;
    const baseCardY = card.pile_y;
    const rot = card.rotation;
    const isFile = isFileIconCard || isWebLinkCard;
    const nowMs = performance.now();

    dragOrigin.current = {
      pointerId: e.pointerId,
      pointerX: startX,
      pointerY: startY,
      cardX: baseCardX,
      cardY: baseCardY,
      lastDx: 0,
      lastDy: 0,
      lastClientX: startX,
      lastClientY: startY,
      lastMoveAt: nowMs,
      vx: 0,
      vy: 0,
      lastEdge: false,
      rafId: null,
      captureEl: el,
    };

    const applyVisualTransform = () => {
      const origin = dragOrigin.current;
      const node = cardRef.current;
      if (!origin || !node) return;
      origin.rafId = null;
      node.style.transform = isFile
        ? `translate3d(${origin.lastDx}px, ${origin.lastDy}px, 0) scale(1.06)`
        : `translate3d(${origin.lastDx}px, ${origin.lastDy}px, 0) rotate(${rot}deg) scale(1.02)`;
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onWindowMove);
      window.removeEventListener("pointerup", onWindowUp);
      window.removeEventListener("pointercancel", onWindowUp);
      window.removeEventListener("blur", onWindowBlur);
      dragCleanupRef.current = null;
    };

    const commitFinalPosition = (finalX: number, finalY: number) => {
      if (cardRef.current) {
        cardRef.current.style.transform = isFile
          ? "scale(1)"
          : `rotate(${rot}deg)`;
      }
      setDragging(false);
      setNearEdge(false);
      onDragStateChange(false, false);
      onMove(card.id, finalX, finalY, true);
    };

    const finish = (clientX: number, clientY: number) => {
      const origin = dragOrigin.current;
      if (!origin) return;
      cleanup();

      if (origin.rafId !== null) {
        window.cancelAnimationFrame(origin.rafId);
        origin.rafId = null;
      }
      if (origin.captureEl) {
        try {
          if (origin.captureEl.hasPointerCapture(origin.pointerId)) {
            origin.captureEl.releasePointerCapture(origin.pointerId);
          }
        } catch {
          // Ignore release errors
        }
      }

      const invScale = inBox ? 1 / Math.max(0.25, canvasScale) : 1;
      const rawDx = (clientX - origin.pointerX) * invScale;
      const rawDy = (clientY - origin.pointerY) * invScale;
      const nextX = origin.cardX + rawDx;
      const nextY = inBox ? origin.cardY + rawDy : Math.max(8, origin.cardY + rawDy);
      const releasedOut = origin.lastEdge || isNearReleaseEdge(clientX, nextX);
      const droppedOutsideBox = inBox && !releasedOut && isOutsideBoxFrame(clientX, clientY);
      const elapsedSinceMove = performance.now() - origin.lastMoveAt;
      const vx = elapsedSinceMove <= 65 ? origin.vx * invScale : 0;
      const vy = elapsedSinceMove <= 65 ? origin.vy * invScale : 0;
      const startDx = nextX - origin.cardX;
      const startDy = nextY - origin.cardY;

      dragOrigin.current = null;
      if (inBox) {
        onBoxDragOutsideChange?.(false);
      }

      if (groupDrag) {
        if (cardRef.current) {
          cardRef.current.style.transform = isFile
            ? "scale(1)"
            : `rotate(${rot}deg)`;
        }
        setDragging(false);
        setNearEdge(false);
        onDragStateChange(false, false);
        onBatchDragCommit?.(startDx, startDy);
        return;
      }

      if (releasedOut) {
        if (cardRef.current) {
          cardRef.current.style.transform = isFile
            ? "scale(1)"
            : `rotate(${rot}deg)`;
        }
        setDragging(false);
        setNearEdge(false);
        onDragStateChange(false, false);
        onReleaseToDesktop(card);
        return;
      }

      if (droppedOutsideBox && onDragOutOfBox) {
        if (cardRef.current) {
          cardRef.current.style.transform = isFile
            ? "scale(1)"
            : `rotate(${rot}deg)`;
        }
        setDragging(false);
        setNearEdge(false);
        onDragStateChange(false, false);
        onDragOutOfBox(card.id, clientX, clientY);
        return;
      }

      if (!inBox && onDragOverlapDrop?.(card.id, clientX, clientY)) {
        if (cardRef.current) {
          cardRef.current.style.transform = isFile
            ? "scale(1)"
            : `rotate(${rot}deg)`;
        }
        setDragging(false);
        setNearEdge(false);
        onDragStateChange(false, false);
        return;
      }

      // Optional subtle physical ease-out glide strictly in the same direction as the pointer flick
      const speed = Math.hypot(vx, vy);
      if (speed < 0.18 || !cardRef.current) {
        commitFinalPosition(nextX, nextY);
        return;
      }

      const coastDist = Math.min(36, speed * 48);
      let targetX = nextX + (vx / speed) * coastDist;
      const targetY = Math.max(8, nextY + (vy / speed) * coastDist);
      // Never let momentum coast cross into the release-to-desktop edge
      if (isNearReleaseEdge(clientX + (targetX - nextX), targetX)) {
        targetX = nextX;
      }
      const endDx = targetX - origin.cardX;
      const endDy = targetY - origin.cardY;
      if (Math.hypot(endDx - startDx, endDy - startDy) < 2) {
        commitFinalPosition(nextX, nextY);
        return;
      }

      const glideStart = performance.now();
      const glideDuration = 130;
      const liftScale = isFile ? 1.06 : 1.02;

      const stepGlide = (ts: number) => {
        const node = cardRef.current;
        if (!node) {
          glideRafRef.current = null;
          commitFinalPosition(targetX, targetY);
          return;
        }
        const t = Math.min(1, (ts - glideStart) / glideDuration);
        const eased = 1 - Math.pow(1 - t, 3);
        const curDx = startDx + (endDx - startDx) * eased;
        const curDy = startDy + (endDy - startDy) * eased;
        const curScale = liftScale + (1 - liftScale) * eased;

        node.style.transform = isFile
          ? `translate3d(${curDx}px, ${curDy}px, 0) scale(${curScale})`
          : `translate3d(${curDx}px, ${curDy}px, 0) rotate(${rot}deg) scale(${curScale})`;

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
      const origin = dragOrigin.current;
      if (!origin || ev.pointerId !== origin.pointerId) return;

      // Safety net: if left mouse button was released outside WebView without firing pointerup
      if ((ev.buttons & 1) === 0) {
        finish(ev.clientX, ev.clientY);
        return;
      }

      const now = performance.now();
      const dt = now - origin.lastMoveAt;
      if (dt >= 4 && dt <= 100) {
        const instVx = (ev.clientX - origin.lastClientX) / dt;
        const instVy = (ev.clientY - origin.lastClientY) / dt;
        origin.vx = origin.vx * 0.45 + instVx * 0.55;
        origin.vy = origin.vy * 0.45 + instVy * 0.55;
      } else if (dt > 100) {
        origin.vx = 0;
        origin.vy = 0;
      }
      origin.lastClientX = ev.clientX;
      origin.lastClientY = ev.clientY;
      origin.lastMoveAt = now;

      const invScale = inBox ? 1 / Math.max(0.25, canvasScale) : 1;
      const dx = (ev.clientX - origin.pointerX) * invScale;
      const rawNextY = origin.cardY + (ev.clientY - origin.pointerY) * invScale;
      const clampedY = inBox ? rawNextY : Math.max(8, rawNextY);
      const dy = clampedY - origin.cardY;

      origin.lastDx = dx;
      origin.lastDy = dy;

      if (origin.rafId === null) {
        origin.rafId = window.requestAnimationFrame(applyVisualTransform);
      }

      if (groupDrag) {
        onBatchDragMove?.(dx, dy);
        return;
      }

      const edge = isNearReleaseEdge(ev.clientX, origin.cardX + dx);
      // Seamless handoff to native Windows OLE DoDragDrop when dragging a local file card
      // (or holding Shift while dragging an image card) across the drawer release edge!
      const wantsOutboundOle =
        edge &&
        onOutboundDrag &&
        (isFileIconCard ||
          (card.payload.type === "pin_image" &&
            imageCardStatus === "ready" &&
            ev.shiftKey));
      if (wantsOutboundOle) {
        cleanup();
        if (origin.rafId !== null) {
          window.cancelAnimationFrame(origin.rafId);
          origin.rafId = null;
        }
        if (origin.captureEl) {
          try {
            if (origin.captureEl.hasPointerCapture(origin.pointerId)) {
              origin.captureEl.releasePointerCapture(origin.pointerId);
            }
          } catch {
            // ignore
          }
        }
        if (cardRef.current) {
          cardRef.current.style.transform = isFile
            ? "scale(1)"
            : `rotate(${rot}deg)`;
        }
        dragOrigin.current = null;
        setDragging(false);
        setNearEdge(false);
        onDragStateChange(false, false);
        onOutboundDrag(card);
        return;
      }

      if (edge !== origin.lastEdge) {
        origin.lastEdge = edge;
        setNearEdge(edge);
        onDragStateChange(true, edge);
      }

      if (inBox) {
        onBoxDragOutsideChange?.(!edge && isOutsideBoxFrame(ev.clientX, ev.clientY));
      } else if (!edge) {
        onDragOverlapMove?.(card.id, ev.clientX, ev.clientY);
      }
    };

    const onWindowUp = (ev: PointerEvent) => {
      const origin = dragOrigin.current;
      if (!origin || ev.pointerId !== origin.pointerId) return;
      finish(ev.clientX, ev.clientY);
    };

    const onWindowBlur = () => {
      const origin = dragOrigin.current;
      if (!origin) return;
      finish(
        origin.pointerX + origin.lastDx,
        origin.pointerY + origin.lastDy,
      );
    };

    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onWindowMove);
    window.addEventListener("pointerup", onWindowUp);
    window.addEventListener("pointercancel", onWindowUp);
    window.addEventListener("blur", onWindowBlur);
  };

  // --- 4-corner proportional scale ---
  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();

    const el = cardRef.current;
    if (!el) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    onBringToFront(card.id, false);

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
    onBringToFront(card.id, false);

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

  const flyClass =
    card.justArrived && !flyDone && !isInteracting
      ? side === "right"
        ? "animate-fly-in-right"
        : "animate-fly-in-left"
      : "";

  const renderMoveToWorkspaceMenu = () => {
    if (!inBox || !onRemoveFromBox) return null;
    return (
      <ContextMenu.Item
        onSelect={() => onRemoveFromBox(card.id)}
        className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-amber-800 outline-none hover:bg-amber-50"
      >
        <FolderOpen className="h-3.5 w-3.5" />
        移出盒子（放回抽屉）
      </ContextMenu.Item>
    );
  };

  const renderBatchContextMenuItems = () => (
    <>
      <ContextMenu.Item
        onSelect={() => onBatchReleaseToDesktop?.()}
        className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 font-medium outline-none hover:bg-stone-100"
      >
        <ExternalLink className="h-3.5 w-3.5" />
        放置到桌面（{selectedCount}）
      </ContextMenu.Item>
      <ContextMenu.Separator className="my-1 h-px bg-stone-200" />
      <ContextMenu.Item
        onSelect={() => onBatchRemove?.()}
        className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-rose-700 outline-none hover:bg-rose-50"
      >
        <Trash2 className="h-3.5 w-3.5" />
        删除（{selectedCount}）
      </ContextMenu.Item>
    </>
  );

  // Dedicated compact, rounded, non-resizable file hyperlink icon card
  if (isFileIconCard && card.payload.type === "drop_file") {
    const filePayload = card.payload;
    return (
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
          <div
            ref={cardRef}
            data-card-id={card.id}
            onAnimationEnd={() => setFlyDone(true)}
            onPointerDown={(e) => {
              if (e.button === 2) {
                onSelectCard(card.id);
                return;
              }
              if (e.button !== 0) return;
              setFlyDone(true);
              handlePointerDown(e);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (isMissing) return;
              onOpenFile(filePayload.file_path);
            }}
            title={
              isMissing
                ? `文件已被移动或删除\n${filePayload.file_path}`
                : `${filePayload.display_name}\n${filePayload.file_path}\n双击直接打开`
            }
            style={{
              left: card.pile_x,
              top: card.pile_y,
              zIndex: dragging || isMultiSelected ? 9998 : card.z_index,
              transform: dragging
                ? `translate3d(${dragOrigin.current?.lastDx ?? 0}px, ${dragOrigin.current?.lastDy ?? 0}px, 0) scale(1.06)`
                : batchDragDelta
                  ? `translate3d(${batchDragDelta.dx}px, ${batchDragDelta.dy}px, 0) scale(1.03)`
                  : "scale(1)",
            }}
            className={`group pile-card pile-card-file ${flyClass} ${
              dragging ? "dragging cursor-grabbing" : "cursor-grab"
            } absolute flex w-[92px] flex-col items-center rounded-2xl border px-2 pt-2.5 pb-2 select-none ${
              isMissing
                ? "border-rose-300/90 bg-[#fff8f8]/95"
                : "border-[#e2d7c6] bg-[#fffdf9]/95"
            } ${
              isMergeTarget
                ? "scale-[1.06] ring-2 ring-amber-400 ring-offset-2 ring-offset-transparent shadow-[0_14px_30px_rgba(217,119,6,0.35)]"
                : isMultiSelected
                  ? "ring-2 ring-amber-500/85 shadow-[0_10px_22px_rgba(180,100,20,0.28)]"
                  : dragging
                    ? "shadow-[0_14px_28px_rgba(52,34,16,0.3)] ring-1 ring-amber-500/40"
                    : "shadow-[0_4px_12px_rgba(52,34,16,0.16)] hover:border-[#cbb89d] hover:shadow-[0_8px_18px_rgba(52,34,16,0.22)]"
            }`}
          >
            {isMergeTarget && (
              <span className="pointer-events-none absolute -top-3 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-500 px-2 py-0.5 text-[9.5px] font-semibold text-white shadow-md">
                松手创建盒子
              </span>
            )}
            {isMultiSelected && (
              <span className="pointer-events-none absolute -top-1.5 -left-1.5 z-30 flex h-4 w-4 items-center justify-center rounded-full bg-amber-600 text-white shadow-sm">
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>
            )}
            {isMissing && (
              <span className="absolute top-1 left-1 z-20 rounded bg-rose-600/90 px-1 py-0.2 text-[8.5px] font-semibold leading-tight text-white shadow-xs">
                已失效
              </span>
            )}
            {card.is_starred && (
              <Star
                className="absolute top-1.5 right-1.5 h-3 w-3 text-amber-600"
                fill="currentColor"
              />
            )}

            <div
              className={`pile-card-icon-well mb-1.5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#f5efe4] shadow-inner ${
                isMissing ? "grayscale opacity-50" : ""
              }`}
            >
              {filePayload.icon_data_url ? (
                <img
                  src={filePayload.icon_data_url}
                  alt={filePayload.display_name}
                  draggable={false}
                  className="h-9 w-9 object-contain"
                />
              ) : filePayload.is_dir ? (
                <Folder className="h-7 w-7 text-amber-700" />
              ) : (
                <FileText className="h-7 w-7 text-stone-600" />
              )}
            </div>

            <span className="pile-card-title line-clamp-2 w-full break-all text-center text-[11px] leading-tight font-medium text-stone-800">
              {filePayload.display_name}
            </span>
          </div>
        </ContextMenu.Trigger>

        <ContextMenu.Portal>
          <ContextMenu.Content className="z-[10000] min-w-40 rounded-md border border-stone-300 bg-[#fdfcfa] p-1 text-xs text-stone-700 shadow-xl">
            {isMultiSelected ? (
              renderBatchContextMenuItems()
            ) : (
              <>
                {isMissing ? (
                  <ContextMenu.Item
                    onSelect={() => onRemove(card.id)}
                    className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 font-medium text-rose-700 outline-none hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    移除失效快捷方式
                  </ContextMenu.Item>
                ) : (
                  <>
                    <ContextMenu.Item
                      onSelect={() => onOpenFile(filePayload.file_path)}
                      className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 font-medium outline-none hover:bg-stone-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      打开文件 / 启动
                    </ContextMenu.Item>
                    <ContextMenu.Item
                      onSelect={() => onRevealFile(filePayload.file_path)}
                      className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      打开所在位置
                    </ContextMenu.Item>
                  </>
                )}
                <ContextMenu.Item
                  onSelect={() => onToggleStar(card.id)}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
                >
                  <Star className="h-3.5 w-3.5" />
                  {card.is_starred ? "取消星标" : "星标收藏"}
                </ContextMenu.Item>
                {renderMoveToWorkspaceMenu()}
                <ContextMenu.Separator className="my-1 h-px bg-stone-200" />
                <ContextMenu.Item
                  onSelect={() => onRemove(card.id)}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-rose-700 outline-none hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  移除快捷方式
                </ContextMenu.Item>
              </>
            )}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    );
  }

  // Dedicated compact rounded web-link bookmark card
  if (isWebLinkCard && card.payload.type === "drop_text") {
    const linkUrl = card.payload.content;
    let hostLabel = linkUrl;
    try {
      hostLabel = new URL(linkUrl).hostname.replace(/^www\./, "");
    } catch {
      // keep raw
    }
    return (
      <ContextMenu.Root>
        <ContextMenu.Trigger asChild>
          <div
            ref={cardRef}
            data-card-id={card.id}
            onAnimationEnd={() => setFlyDone(true)}
            onPointerDown={(e) => {
              if (e.button === 2) {
                onSelectCard(card.id);
                return;
              }
              if (e.button !== 0) return;
              setFlyDone(true);
              handlePointerDown(e);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onOpenUrl?.(linkUrl);
            }}
            title={`${card.title}\n${linkUrl}\n双击在浏览器打开`}
            style={{
              left: card.pile_x,
              top: card.pile_y,
              zIndex: dragging || isMultiSelected ? 9998 : card.z_index,
              transform: dragging
                ? `translate3d(${dragOrigin.current?.lastDx ?? 0}px, ${dragOrigin.current?.lastDy ?? 0}px, 0) scale(1.06)`
                : batchDragDelta
                  ? `translate3d(${batchDragDelta.dx}px, ${batchDragDelta.dy}px, 0) scale(1.03)`
                  : "scale(1)",
            }}
            className={`group pile-card pile-card-link ${flyClass} ${
              dragging ? "dragging cursor-grabbing" : "cursor-grab"
            } absolute flex w-[112px] flex-col items-center rounded-2xl border border-[#d6e0ea] bg-[#fbfdff]/95 px-2.5 pt-2.5 pb-2 select-none ${
              isMergeTarget
                ? "scale-[1.06] ring-2 ring-amber-400 ring-offset-2 ring-offset-transparent shadow-[0_14px_30px_rgba(217,119,6,0.35)]"
                : isMultiSelected
                  ? "ring-2 ring-amber-500/85 shadow-[0_10px_22px_rgba(180,100,20,0.28)]"
                  : dragging
                    ? "shadow-[0_14px_28px_rgba(30,52,82,0.28)] ring-1 ring-sky-500/40"
                    : "shadow-[0_4px_12px_rgba(30,52,82,0.14)] hover:border-[#b4cae0] hover:shadow-[0_8px_18px_rgba(30,52,82,0.2)]"
            }`}
          >
            {isMergeTarget && (
              <span className="pointer-events-none absolute -top-3 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-500 px-2 py-0.5 text-[9.5px] font-semibold text-white shadow-md">
                松手创建盒子
              </span>
            )}
            {isMultiSelected && (
              <span className="pointer-events-none absolute -top-1.5 -left-1.5 z-30 flex h-4 w-4 items-center justify-center rounded-full bg-amber-600 text-white shadow-sm">
                <Check className="h-2.5 w-2.5 stroke-[3]" />
              </span>
            )}
            {card.is_starred && (
              <Star
                className="absolute top-1.5 right-1.5 h-3 w-3 text-amber-600"
                fill="currentColor"
              />
            )}

            <div className="pile-card-icon-well mb-1.5 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700 shadow-inner">
              {card.payload.icon_hash && blobImageUrl(card.payload.icon_hash) ? (
                <img
                  src={blobImageUrl(card.payload.icon_hash) ?? undefined}
                  alt=""
                  draggable={false}
                  decoding="async"
                  className="h-7 w-7 rounded-md object-contain"
                />
              ) : (
                <Globe className="h-6 w-6" />
              )}
            </div>

            <span className="pile-card-title line-clamp-2 w-full break-words text-center text-[11px] leading-tight font-medium text-stone-800">
              {card.title}
            </span>
            <span className="mt-0.5 w-full truncate text-center text-[9.5px] text-sky-700/80">
              {hostLabel}
            </span>
          </div>
        </ContextMenu.Trigger>

        <ContextMenu.Portal>
          <ContextMenu.Content className="z-[10000] min-w-40 rounded-md border border-stone-300 bg-[#fdfcfa] p-1 text-xs text-stone-700 shadow-xl">
            {isMultiSelected ? (
              renderBatchContextMenuItems()
            ) : (
              <>
                <ContextMenu.Item
                  onSelect={() => onOpenUrl?.(linkUrl)}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 font-medium outline-none hover:bg-stone-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  在浏览器中打开
                </ContextMenu.Item>
                <ContextMenu.Item
                  onSelect={() => void navigator.clipboard.writeText(linkUrl)}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
                >
                  <Copy className="h-3.5 w-3.5" />
                  复制链接
                </ContextMenu.Item>
                <ContextMenu.Item
                  onSelect={() => onToggleStar(card.id)}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
                >
                  <Star className="h-3.5 w-3.5" />
                  {card.is_starred ? "取消星标" : "星标收藏"}
                </ContextMenu.Item>
                {renderMoveToWorkspaceMenu()}
                <ContextMenu.Separator className="my-1 h-px bg-stone-200" />
                <ContextMenu.Item
                  onSelect={() => onRemove(card.id)}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-rose-700 outline-none hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  移除书签
                </ContextMenu.Item>
              </>
            )}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    );
  }

  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>
        <div
          ref={cardRef}
          data-card-id={card.id}
          onAnimationEnd={() => setFlyDone(true)}
          onPointerDown={handlePointerDown}
          onPointerEnter={() => onHoverCard(card.id)}
          onPointerLeave={() => onHoverCard(null)}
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
            if (isNoteCard && !noteEditing) {
              e.stopPropagation();
              setNoteEditing(true);
              return;
            }
            if (card.kind === "window") {
              onReleaseToDesktop(card);
            } else if (card.payload.type === "pin_image" && imageCardStatus === "ready") {
              onReleaseToDesktop(card);
            }
          }}
          style={
            {
              left: card.pile_x,
              top: card.pile_y,
              width: isNoteCard
                ? `${noteWidth}px`
                : isImageCard
                  ? `${Math.round(
                      (imageCardStatus === "ready"
                        ? BASE_IMAGE_READY_WIDTH
                        : BASE_IMAGE_LOADING_SIZE) * cardScale,
                    )}px`
                  : `${Math.round(BASE_CARD_WIDTH * cardScale)}px`,
              height: isNoteCard ? `${noteHeight}px` : undefined,
              zIndex: isInteracting || noteEditing ? 9999 : isMultiSelected ? 9998 : card.z_index,
              willChange: isInteracting || batchDragDelta ? "transform" : undefined,
              transformOrigin: "center center",
              "--card-rot": `${card.rotation}deg`,
              transform: dragging
                ? `translate3d(${dragOrigin.current?.lastDx ?? 0}px, ${dragOrigin.current?.lastDy ?? 0}px, 0) rotate(${card.rotation}deg) scale(1.02)`
                : batchDragDelta
                  ? `translate3d(${batchDragDelta.dx}px, ${batchDragDelta.dy}px, 0) rotate(${card.rotation}deg) scale(1.01)`
                  : `rotate(${card.rotation}deg)`,
            } as React.CSSProperties
          }
          className={`group pile-card ${isNoteCard ? "pile-card-note" : isImageCard ? "pile-card-image" : "pile-card-window"} ${flyClass} ${
            isNoteCard ? "flex flex-col" : ""
          } ${isInteracting ? "dragging" : ""} ${
            rotating
              ? "cursor-grabbing"
              : dragging
                ? "cursor-grabbing"
                : "cursor-grab"
          } absolute rounded-[4px] border select-none ${
            isMergeTarget
              ? `${meta.surface} scale-[1.04] ring-2 ring-amber-400 ring-offset-2 ring-offset-transparent shadow-[0_18px_36px_rgba(217,119,6,0.34)]`
              : isMultiSelected
                ? `${meta.surface} ring-2 ring-amber-500/85 shadow-[4px_16px_28px_rgba(160,92,20,0.28)]`
                : noteEditing
                  ? `${meta.surface} ring-2 ring-amber-500/75 shadow-[4px_18px_32px_rgba(46,28,12,0.3)]`
                  : nearEdge
                    ? "border-amber-600 bg-white shadow-[0_14px_30px_rgba(68,42,18,0.38)] ring-1 ring-amber-500/70"
                    : isInteracting
                      ? `${meta.surface} shadow-[4px_20px_34px_rgba(46,28,12,0.36)]`
                      : `${meta.surface} shadow-[2px_6px_14px_rgba(48,28,12,0.24)] hover:shadow-[3px_10px_20px_rgba(48,28,12,0.3)]`
          }`}
        >
          {isMergeTarget && (
            <span className="pointer-events-none absolute -top-3.5 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-md">
              松手创建盒子
            </span>
          )}
          {isMultiSelected && (
            <span className="pointer-events-none absolute -top-2 -left-2 z-40 flex h-5 w-5 items-center justify-center rounded-full bg-amber-600 text-white shadow-sm">
              <Check className="h-3 w-3 stroke-[3]" />
            </span>
          )}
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

          {!isImageCard && (
            <div className="pile-card-header flex items-center justify-between gap-2 border-b border-stone-200/80 px-2.5 py-1.5">
            <div className="flex min-w-0 items-center gap-1.5">
              {card.payload.type === "window" && card.payload.icon_data_url && (
                <img
                  src={card.payload.icon_data_url}
                  alt=""
                  decoding="async"
                  draggable={false}
                  className="h-4 w-4 shrink-0 rounded-[3px] object-contain"
                />
              )}
              <span
                className={`pile-card-badge inline-flex shrink-0 items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-[10px] font-medium ${meta.badge}`}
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
                  className="pile-card-title truncate text-xs font-medium text-stone-800"
                >
                  {card.title}
                </span>
              )}
              {card.payload.type === "window" && card.payload.eco_throttled && (
                <span
                  title="已启用温和后台节能（EcoQoS + 低内存优先级），重放后自动恢复"
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-[3px] border border-emerald-200/90 bg-emerald-50 px-1 py-0.2 text-[9.5px] font-medium text-emerald-700"
                >
                  <Leaf className="h-2.5 w-2.5" />
                  节能
                </span>
              )}
              {noteTaskStats.total > 0 && (
                <span className="shrink-0 rounded bg-amber-100/80 px-1 py-0.2 font-mono text-[10px] text-amber-900">
                  {noteTaskStats.done}/{noteTaskStats.total}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              {card.payload.type === "pin_note" && !noteEditing && (
                <span
                  title="当前为防误触拖动保护状态，双击便签激活编辑与按钮"
                  className="pointer-events-none mr-0.5 rounded bg-stone-200/75 px-1.5 py-0.5 text-[9.5px] font-medium text-stone-500"
                >
                  双击编辑
                </span>
              )}
              {card.payload.type === "pin_note" && noteEditing && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setNoteEditing(false);
                      setEditingTitle(false);
                    }}
                    className="mr-0.5 rounded bg-amber-600 px-1.5 py-0.5 text-[9.5px] font-medium text-white transition-colors hover:bg-amber-700"
                    title="退出编辑并恢复拖动保护（Esc 或点击外部也可退出）"
                  >
                    完成
                  </button>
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
              <div
                className={`flex items-center gap-0.5 ${
                  isNoteCard && !noteEditing ? "pointer-events-none opacity-60" : ""
                }`}
              >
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
          </div>
          )}

          <div
            className={
              isNoteCard
                ? "flex min-h-0 flex-1 flex-col p-2"
                : isImageCard
                  ? "p-1.5"
                  : "p-2"
            }
          >
            {card.payload.type === "window" && (() => {
              const winImgSrc = cardImageSrc(card.payload);
              return (
                <div>
                  {winImgSrc ? (
                    <div className="overflow-hidden border border-stone-200 bg-stone-100">
                      <img
                        src={winImgSrc}
                        alt={card.title}
                        decoding="async"
                        draggable={false}
                        style={{ maxHeight: `${Math.round(168 * cardScale)}px` }}
                        className="w-full object-cover object-top"
                      />
                    </div>
                  ) : (
                    <div className="flex h-24 items-center justify-center bg-stone-100 text-xs text-stone-400">
                      {card.title}
                    </div>
                  )}
                </div>
              );
            })()}

            {card.payload.type === "pin_image" && (
              <ImageCard
                card={card}
                payload={card.payload}
                onReleaseToDesktop={onReleaseToDesktop}
                onCopyImage={onCopyImage}
                onOpenUrl={onOpenUrl}
                onRetryDownload={onRetryImageDownload}
                onCancelDownload={onCancelImageDownload}
                onToggleStar={onToggleStar}
              />
            )}

            {card.payload.type === "pin_note" && (
              <div
                className={`flex min-h-0 flex-1 flex-col ${
                  noteEditing ? "" : "pointer-events-none select-none"
                }`}
              >
                <InlineNoteEditor
                  compact
                  content={card.payload.content}
                  onChange={handleNoteContentChange}
                  addTaskSignal={addTaskSignal}
                />
              </div>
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
          {isMultiSelected ? (
            renderBatchContextMenuItems()
          ) : (
            <>
          {(!isImageCard || imageCardStatus === "ready") && (
            <ContextMenu.Item
              onSelect={() => onReleaseToDesktop(card)}
              className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 font-medium outline-none hover:bg-stone-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {card.kind === "window" ? "原位重放软件" : "按原比例贴到桌面"}
            </ContextMenu.Item>
          )}
          {((card.payload.type === "pin_image" && imageCardStatus === "ready") ||
            card.payload.type === "window") && (
            <ContextMenu.Item
              onSelect={() => onCopyImage(card.id)}
              className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
            >
              <Copy className="h-3.5 w-3.5" />
              复制图片 (Ctrl+C)
            </ContextMenu.Item>
          )}
          {card.payload.type === "pin_image" &&
            (imageCardStatus === "pending" || imageCardStatus === "downloading") &&
            onCancelImageDownload && (
              <ContextMenu.Item
                onSelect={() => onCancelImageDownload(card.id)}
                className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
              >
                <X className="h-3.5 w-3.5" />
                取消下载
              </ContextMenu.Item>
            )}
          {card.payload.type === "pin_image" &&
            (imageCardStatus === "failed" || imageCardStatus === "unavailable") &&
            card.payload.source_url &&
            onRetryImageDownload && (
              <ContextMenu.Item
                onSelect={() => onRetryImageDownload(card.id)}
                className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 font-medium outline-none hover:bg-stone-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                重试下载图片
              </ContextMenu.Item>
            )}
          {card.payload.type === "pin_image" &&
            (card.payload.source_page || card.payload.source_url) && (
              <>
                <ContextMenu.Item
                  onSelect={() => {
                    if (card.payload.type === "pin_image") {
                      const target =
                        card.payload.source_page || card.payload.source_url;
                      if (target) onOpenUrl?.(target);
                    }
                  }}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
                >
                  <Globe className="h-3.5 w-3.5 text-sky-700" />
                  打开来源网页
                </ContextMenu.Item>
                {card.payload.source_url && (
                  <ContextMenu.Item
                    onSelect={() => {
                      if (
                        card.payload.type === "pin_image" &&
                        card.payload.source_url
                      ) {
                        void navigator.clipboard.writeText(
                          card.payload.source_url,
                        );
                      }
                    }}
                    className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    复制图片链接
                  </ContextMenu.Item>
                )}
              </>
            )}
          {card.payload.type === "window" && (
            <>
              {onToggleEcoExempt && card.payload.identity.exe_path && (
                <ContextMenu.Item
                  onSelect={() => {
                    if (card.payload.type === "window") {
                      onToggleEcoExempt(
                        card.payload.identity.exe_path,
                        !isExeEcoExempt,
                      );
                    }
                  }}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
                >
                  {isExeEcoExempt ? (
                    <>
                      <Leaf className="h-3.5 w-3.5 text-emerald-700" />
                      允许后台温和节能
                    </>
                  ) : (
                    <>
                      <Gauge className="h-3.5 w-3.5 text-amber-700" />
                      保持后台全速（免节能）
                    </>
                  )}
                </ContextMenu.Item>
              )}
              {onTrimWorkingSet && (
                <ContextMenu.Item
                  onSelect={() => onTrimWorkingSet(card)}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 outline-none hover:bg-stone-100"
                >
                  <Sparkles className="h-3.5 w-3.5 text-stone-600" />
                  手动释放闲置内存
                </ContextMenu.Item>
              )}
              {onCloseWindow && (
                <ContextMenu.Item
                  onSelect={() => onCloseWindow(card)}
                  className="flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-rose-700 outline-none hover:bg-rose-50"
                >
                  <Power className="h-3.5 w-3.5" />
                  关闭该软件
                </ContextMenu.Item>
              )}
            </>
          )}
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
          {renderMoveToWorkspaceMenu()}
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
            </>
          )}
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
});
