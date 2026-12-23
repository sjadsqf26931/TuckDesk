import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Circle,
  Copy,
  Grid2x2,
  Inbox,
  Pencil,
  Pin,
  RotateCcw,
  Square,
  Undo2,
  X,
} from "lucide-react";
import {
  ipcCancelCapture,
  ipcCaptureRegionCommit,
  ipcCaptureRegionCopy,
  ipcGetPendingCapture,
  type CapturedFrameMeta,
  type WindowSnapRect,
} from "@/lib/ipc";
import { loadOnboardingState, patchOnboardingState } from "@/lib/onboarding";

interface DipRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type DrawTool = "rect" | "ellipse" | "arrow" | "pen" | "mosaic";

interface Point {
  x: number;
  y: number;
}

type Annotation =
  | {
      kind: "rect" | "ellipse" | "arrow";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      size: number;
    }
  | {
      kind: "pen";
      points: Point[];
      color: string;
      size: number;
    }
  | {
      kind: "mosaic";
      points: Point[];
      size: number;
    };

const STROKE_SIZES = [2, 4, 7] as const;

const PALETTE_COLORS = [
  { hex: "#ef4444", label: "红" },
  { hex: "#f59e0b", label: "黄" },
  { hex: "#22c55e", label: "绿" },
  { hex: "#3b82f6", label: "蓝" },
  { hex: "#ffffff", label: "白" },
  { hex: "#1c1917", label: "黑" },
] as const;

const DRAW_TOOLS: Array<{
  key: DrawTool;
  label: string;
  icon: typeof Square;
}> = [
  { key: "rect", label: "方框", icon: Square },
  { key: "ellipse", label: "圈选 / 椭圆", icon: Circle },
  { key: "arrow", label: "箭头", icon: ArrowUpRight },
  { key: "pen", label: "画笔", icon: Pencil },
  { key: "mosaic", label: "马赛克", icon: Grid2x2 },
];

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth: number,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.min(len * 0.45, Math.max(12, lineWidth * 4.2));
  const headHalfAngle = Math.PI / 6.5;

  const shaftEndX = x2 - Math.cos(angle) * headLen * 0.72;
  const shaftEndY = y2 - Math.sin(angle) * headLen * 0.72;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headLen * Math.cos(angle - headHalfAngle),
    y2 - headLen * Math.sin(angle - headHalfAngle),
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(angle + headHalfAngle),
    y2 - headLen * Math.sin(angle + headHalfAngle),
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawMosaicStroke(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  size: number,
  scale: number,
  sourceImageData: ImageData | null,
) {
  if (!sourceImageData || points.length === 0) return;

  const { width: imgW, height: imgH, data } = sourceImageData;
  const cell = Math.max(6, Math.round((size === 2 ? 8 : size === 4 ? 12 : 18) * scale));
  const radius = Math.max(cell, Math.round((size === 2 ? 10 : size === 4 ? 16 : 24) * scale));
  const drawnCells = new Set<string>();

  const paintCell = (cx: number, cy: number) => {
    const gx = Math.floor(cx / cell);
    const gy = Math.floor(cy / cell);
    const key = `${gx},${gy}`;
    if (drawnCells.has(key)) return;
    drawnCells.add(key);

    const bx = gx * cell;
    const by = gy * cell;
    const bw = Math.min(cell, imgW - bx);
    const bh = Math.min(cell, imgH - by);
    if (bw <= 0 || bh <= 0 || bx < 0 || by < 0) return;

    const sampleX = Math.min(imgW - 1, Math.max(0, bx + Math.floor(bw / 2)));
    const sampleY = Math.min(imgH - 1, Math.max(0, by + Math.floor(bh / 2)));
    const idx = (sampleY * imgW + sampleX) * 4;
    ctx.fillStyle = `rgb(${data[idx]}, ${data[idx + 1]}, ${data[idx + 2]})`;
    ctx.fillRect(bx, by, bw, bh);
  };

  const stampBrush = (px: number, py: number) => {
    const minX = Math.max(0, px - radius);
    const maxX = Math.min(imgW - 1, px + radius);
    const minY = Math.max(0, py - radius);
    const maxY = Math.min(imgH - 1, py + radius);
    for (let y = minY; y <= maxY; y += cell) {
      for (let x = minX; x <= maxX; x += cell) {
        if (Math.hypot(x - px, y - py) <= radius) {
          paintCell(x, y);
        }
      }
    }
    paintCell(px, py);
  };

  for (let i = 0; i < points.length; i++) {
    const p1 = { x: points[i].x * scale, y: points[i].y * scale };
    if (i === 0) {
      stampBrush(p1.x, p1.y);
    } else {
      const p0 = { x: points[i - 1].x * scale, y: points[i - 1].y * scale };
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const steps = Math.max(1, Math.ceil(dist / (cell * 0.5)));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        stampBrush(p0.x + (p1.x - p0.x) * t, p0.y + (p1.y - p0.y) * t);
      }
    }
  }
}

function renderAnnotations(
  ctx: CanvasRenderingContext2D,
  items: Annotation[],
  scale: number,
  sourceImageData: ImageData | null,
) {
  for (const ann of items) {
    if (ann.kind === "mosaic") {
      drawMosaicStroke(ctx, ann.points, ann.size, scale, sourceImageData);
      continue;
    }

    const lw = Math.max(1.5, ann.size * scale);
    ctx.save();
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (ann.kind === "rect") {
      const x = Math.min(ann.x1, ann.x2) * scale;
      const y = Math.min(ann.y1, ann.y2) * scale;
      const w = Math.abs(ann.x2 - ann.x1) * scale;
      const h = Math.abs(ann.y2 - ann.y1) * scale;
      ctx.strokeRect(x, y, w, h);
    } else if (ann.kind === "ellipse") {
      const cx = ((ann.x1 + ann.x2) / 2) * scale;
      const cy = ((ann.y1 + ann.y2) / 2) * scale;
      const rx = Math.max(1, (Math.abs(ann.x2 - ann.x1) / 2) * scale);
      const ry = Math.max(1, (Math.abs(ann.y2 - ann.y1) / 2) * scale);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ann.kind === "arrow") {
      drawArrow(
        ctx,
        ann.x1 * scale,
        ann.y1 * scale,
        ann.x2 * scale,
        ann.y2 * scale,
        ann.color,
        lw,
      );
    } else if (ann.kind === "pen" && ann.points.length > 0) {
      ctx.beginPath();
      ctx.moveTo(ann.points[0].x * scale, ann.points[0].y * scale);
      if (ann.points.length === 1) {
        ctx.lineTo(ann.points[0].x * scale + 0.1, ann.points[0].y * scale + 0.1);
      } else {
        for (let i = 1; i < ann.points.length - 1; i++) {
          const midX = ((ann.points[i].x + ann.points[i + 1].x) / 2) * scale;
          const midY = ((ann.points[i].y + ann.points[i + 1].y) / 2) * scale;
          ctx.quadraticCurveTo(
            ann.points[i].x * scale,
            ann.points[i].y * scale,
            midX,
            midY,
          );
        }
        const last = ann.points[ann.points.length - 1];
        ctx.lineTo(last.x * scale, last.y * scale);
      }
      ctx.stroke();
    }

    ctx.restore();
  }
}

/**
 * Full-screen capture overlay created AFTER Rust xcap captures the monitor frame.
 * Supports:
 * - Hovering any desktop window to auto-snap its exact bounds (click to select)
 * - Dragging freely to select any custom size
 * - WeChat-style annotation tools: Rectangle, Circle/Ellipse, Arrow, Freehand Pen, Mosaic, Undo (Ctrl+Z)
 * - 1-click "存入抽屉" (Enter) or "贴在桌面" (Space / double-click)
 * - Esc / right-click to reset or cancel
 */
export function CaptureOverlayApp() {
  const [meta, setMeta] = useState<CapturedFrameMeta | null>(null);
  const [hoveredWin, setHoveredWin] = useState<WindowSnapRect | null>(null);
  const [selection, setSelection] = useState<DipRect | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showFirstCaptureTip, setShowFirstCaptureTip] = useState(false);

  useEffect(() => {
    let mounted = true;
    void loadOnboardingState().then((st) => {
      if (mounted && !st.tips_seen.capture_tooltip) {
        setShowFirstCaptureTip(true);
      }
      if (!st.tasks_done.used_capture || !st.tips_seen.capture_tooltip) {
        void patchOnboardingState((prev) => ({
          ...prev,
          tips_seen: { ...prev.tips_seen, capture_tooltip: true },
          tasks_done: { ...prev.tasks_done, used_capture: true },
        }));
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // WeChat-style drawing state
  const [activeTool, setActiveTool] = useState<DrawTool | null>(null);
  const [strokeColor, setStrokeColor] = useState<string>("#ef4444");
  const [strokeSize, setStrokeSize] = useState<number>(4);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [draftAnnotation, setDraftAnnotation] = useState<Annotation | null>(null);

  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropImageDataRef = useRef<{
    key: string;
    data: ImageData | null;
  }>({ key: "", data: null });

  const dragStartRef = useRef<{
    x: number;
    y: number;
    snapped: WindowSnapRect | null;
    moved: boolean;
  } | null>(null);

  const drawingRef = useRef<boolean>(false);

  useEffect(() => {
    void ipcGetPendingCapture().then((frame) => {
      if (frame) setMeta(frame);
    });
  }, []);

  const scale = meta?.scale_factor && meta.scale_factor > 0 ? meta.scale_factor : 1;

  const resetSelection = useCallback(() => {
    setSelection(null);
    setActiveTool(null);
    setAnnotations([]);
    setDraftAnnotation(null);
    drawingRef.current = false;
  }, []);

  const getCropImageData = useCallback((): ImageData | null => {
    if (!selection || !bgImgRef.current || !bgImgRef.current.complete) return null;
    const physX = Math.max(0, Math.round(selection.x * scale));
    const physY = Math.max(0, Math.round(selection.y * scale));
    const physW = Math.max(1, Math.round(selection.width * scale));
    const physH = Math.max(1, Math.round(selection.height * scale));
    const key = `${physX},${physY},${physW},${physH}`;
    if (cropImageDataRef.current.key === key) {
      return cropImageDataRef.current.data;
    }

    const tmp = document.createElement("canvas");
    tmp.width = physW;
    tmp.height = physH;
    const tctx = tmp.getContext("2d", { willReadFrequently: true });
    if (!tctx) return null;
    tctx.drawImage(
      bgImgRef.current,
      physX,
      physY,
      physW,
      physH,
      0,
      0,
      physW,
      physH,
    );
    const data = tctx.getImageData(0, 0, physW, physH);
    cropImageDataRef.current = { key, data };
    return data;
  }, [scale, selection]);

  // Redraw live high-DPI annotation canvas whenever selection or strokes change
  useLayoutEffect(() => {
    const canvas = liveCanvasRef.current;
    if (!canvas || !selection) return;
    const physW = Math.max(1, Math.round(selection.width * scale));
    const physH = Math.max(1, Math.round(selection.height * scale));
    if (canvas.width !== physW || canvas.height !== physH) {
      canvas.width = physW;
      canvas.height = physH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, physW, physH);

    const allItems = draftAnnotation
      ? [...annotations, draftAnnotation]
      : annotations;
    if (allItems.length === 0) return;

    const hasMosaic = allItems.some((a) => a.kind === "mosaic");
    const srcData = hasMosaic ? getCropImageData() : null;
    renderAnnotations(ctx, allItems, scale, srcData);
  }, [annotations, draftAnnotation, getCropImageData, scale, selection]);

  const buildAnnotatedPngBase64 = useCallback((): string | null => {
    if (!selection || annotations.length === 0 || !bgImgRef.current) return null;
    const physX = Math.max(0, Math.round(selection.x * scale));
    const physY = Math.max(0, Math.round(selection.y * scale));
    const physW = Math.max(1, Math.round(selection.width * scale));
    const physH = Math.max(1, Math.round(selection.height * scale));

    const out = document.createElement("canvas");
    out.width = physW;
    out.height = physH;
    const ctx = out.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(
      bgImgRef.current,
      physX,
      physY,
      physW,
      physH,
      0,
      0,
      physW,
      physH,
    );

    const hasMosaic = annotations.some((a) => a.kind === "mosaic");
    const srcData = hasMosaic ? ctx.getImageData(0, 0, physW, physH) : null;
    renderAnnotations(ctx, annotations, scale, srcData);

    return out.toDataURL("image/png");
  }, [annotations, scale, selection]);

  const commitCapture = useCallback(
    async (pinImmediately: boolean) => {
      if (!selection || !meta || submitting) return;
      if (selection.width < 4 || selection.height < 4) return;
      setSubmitting(true);
      try {
        const annotatedPng = buildAnnotatedPngBase64();
        await ipcCaptureRegionCommit(
          {
            x: Math.round(selection.x * scale),
            y: Math.round(selection.y * scale),
            width: Math.round(selection.width * scale),
            height: Math.round(selection.height * scale),
          },
          pinImmediately,
          annotatedPng,
        );
      } catch {
        setSubmitting(false);
      }
    },
    [buildAnnotatedPngBase64, meta, scale, selection, submitting],
  );

  const copyCapture = useCallback(async () => {
    if (!selection || !meta || submitting) return;
    if (selection.width < 4 || selection.height < 4) return;
    setSubmitting(true);
    try {
      const annotatedPng = buildAnnotatedPngBase64();
      await ipcCaptureRegionCopy(
        {
          x: Math.round(selection.x * scale),
          y: Math.round(selection.y * scale),
          width: Math.round(selection.width * scale),
          height: Math.round(selection.height * scale),
        },
        annotatedPng,
      );
    } catch {
      setSubmitting(false);
    }
  }, [buildAnnotatedPngBase64, meta, scale, selection, submitting]);

  // Keyboard shortcuts: Ctrl+Z undo, Ctrl+C copy to clipboard, Esc reset/cancel, Enter save to drawer, Space pin to desktop
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        if (annotations.length > 0) {
          e.preventDefault();
          setAnnotations((prev) => prev.slice(0, -1));
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        if (selection) {
          e.preventDefault();
          void copyCapture();
        }
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        if (selection) {
          resetSelection();
        } else {
          void ipcCancelCapture();
        }
      } else if (e.key === "Enter" && selection) {
        e.preventDefault();
        void commitCapture(false);
      } else if (e.key === " " && selection) {
        e.preventDefault();
        void commitCapture(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [annotations.length, commitCapture, copyCapture, resetSelection, selection]);

  const findWindowAt = (clientX: number, clientY: number): WindowSnapRect | null => {
    if (!meta) return null;
    const px = clientX * scale;
    const py = clientY * scale;
    for (const w of meta.window_rects) {
      if (
        px >= w.rect.x &&
        px <= w.rect.x + w.rect.width &&
        py >= w.rect.y &&
        py <= w.rect.y + w.rect.height
      ) {
        return w;
      }
    }
    return null;
  };

  const clampToSelection = (clientX: number, clientY: number): Point => {
    if (!selection) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(selection.width, clientX - selection.x)),
      y: Math.max(0, Math.min(selection.height, clientY - selection.y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (submitting) return;
    if ((e.target as HTMLElement).closest("[data-capture-toolbar='true']")) {
      return;
    }

    if (e.button === 2) {
      e.preventDefault();
      if (selection) {
        resetSelection();
      } else {
        void ipcCancelCapture();
      }
      return;
    }

    if (e.button !== 0) return;

    // If a WeChat drawing tool is active inside the selection, start drawing an annotation
    if (selection && activeTool) {
      const inside =
        e.clientX >= selection.x &&
        e.clientX <= selection.x + selection.width &&
        e.clientY >= selection.y &&
        e.clientY <= selection.y + selection.height;
      if (!inside) return;

      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = clampToSelection(e.clientX, e.clientY);
      drawingRef.current = true;
      if (activeTool === "pen") {
        setDraftAnnotation({
          kind: "pen",
          points: [pt],
          color: strokeColor,
          size: strokeSize,
        });
      } else if (activeTool === "mosaic") {
        setDraftAnnotation({
          kind: "mosaic",
          points: [pt],
          size: strokeSize,
        });
      } else {
        setDraftAnnotation({
          kind: activeTool,
          x1: pt.x,
          y1: pt.y,
          x2: pt.x,
          y2: pt.y,
          color: strokeColor,
          size: strokeSize,
        });
      }
      return;
    }

    // Standard region / window selection
    const snapped = !selection ? findWindowAt(e.clientX, e.clientY) : null;
    setAnnotations([]);
    setDraftAnnotation(null);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      snapped,
      moved: false,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (submitting) return;

    if (drawingRef.current && selection) {
      const pt = clampToSelection(e.clientX, e.clientY);
      setDraftAnnotation((prev) => {
        if (!prev) return null;
        if (prev.kind === "pen" || prev.kind === "mosaic") {
          const last = prev.points[prev.points.length - 1];
          if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 1.5) {
            return prev;
          }
          return { ...prev, points: [...prev.points, pt] };
        }
        return { ...prev, x2: pt.x, y2: pt.y };
      });
      return;
    }

    const start = dragStartRef.current;

    if (isDragging && start) {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!start.moved && Math.hypot(dx, dy) >= 5) {
        start.moved = true;
      }
      if (start.moved) {
        setHoveredWin(null);
        setSelection({
          x: Math.min(start.x, e.clientX),
          y: Math.min(start.y, e.clientY),
          width: Math.abs(dx),
          height: Math.abs(dy),
        });
      }
      return;
    }

    if (!selection) {
      setHoveredWin(findWindowAt(e.clientX, e.clientY));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawingRef.current) {
      drawingRef.current = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (draftAnnotation) {
        const isTinyShape =
          (draftAnnotation.kind === "rect" ||
            draftAnnotation.kind === "ellipse" ||
            draftAnnotation.kind === "arrow") &&
          Math.hypot(
            draftAnnotation.x2 - draftAnnotation.x1,
            draftAnnotation.y2 - draftAnnotation.y1,
          ) < 3;
        if (!isTinyShape) {
          setAnnotations((prev) => [...prev, draftAnnotation]);
        }
        setDraftAnnotation(null);
      }
      return;
    }

    const start = dragStartRef.current;
    dragStartRef.current = null;
    setIsDragging(false);

    if (!start) return;
    if (!start.moved && start.snapped) {
      // Single click on a hovered window selects that exact window
      setSelection({
        x: start.snapped.rect.x / scale,
        y: start.snapped.rect.y / scale,
        width: start.snapped.rect.width / scale,
        height: start.snapped.rect.height / scale,
      });
      setHoveredWin(null);
    }
  };

  const activeBox: DipRect | null =
    selection ??
    (hoveredWin
      ? {
          x: hoveredWin.rect.x / scale,
          y: hoveredWin.rect.y / scale,
          width: hoveredWin.rect.width / scale,
          height: hoveredWin.rect.height / scale,
        }
      : null);

  const showToolbar = Boolean(
    selection && !isDragging && selection.width >= 6 && selection.height >= 6,
  );

  const toolbarWidth = 560;
  const toolbarExtraH = activeTool ? 88 : 48;
  const placeBelow = selection
    ? selection.y + selection.height + toolbarExtraH < window.innerHeight
    : true;
  const toolbarTop = selection
    ? placeBelow
      ? selection.y + selection.height + 8
      : Math.max(8, selection.y - toolbarExtraH)
    : 0;
  const toolbarLeft = selection
    ? Math.min(
        Math.max(8, selection.x + selection.width - toolbarWidth),
        Math.max(8, window.innerWidth - toolbarWidth - 12),
      )
    : 0;

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onContextMenu={(e) => e.preventDefault()}
      className="relative h-screen w-screen cursor-crosshair overflow-hidden bg-stone-950 select-none"
    >
      {/* Frozen desktop frame captured BEFORE overlay appeared */}
      {meta?.preview_data_url && (
        <img
          ref={bgImgRef}
          src={meta.preview_data_url}
          alt="Captured desktop"
          draggable={false}
          className="pointer-events-none fixed inset-0 h-full w-full object-fill"
        />
      )}

      {/* Dim overlay when no active window/selection cutout is shown */}
      {!activeBox && (
        <div className="pointer-events-none fixed inset-0 bg-stone-950/42" />
      )}

      {/* Stage 2 first-time screenshot contextual tooltip */}
      {showFirstCaptureTip && !selection && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="fixed top-14 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-amber-400/50 bg-stone-900/92 px-3.5 py-2 text-xs text-amber-100 shadow-xl backdrop-blur-sm"
        >
          <span>
            首次使用截图：鼠标悬停自动吸附窗口，拖拽可自由框选；完成截图会自动复制到剪贴板！
          </span>
          <button
            type="button"
            onClick={() => setShowFirstCaptureTip(false)}
            className="rounded bg-amber-500/25 px-2 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/40"
          >
            知道了
          </button>
        </div>
      )}

      {/* Top hint bar before selection */}
      {!selection && (
        <div className="pointer-events-none fixed top-4 left-1/2 z-30 -translate-x-1/2 rounded-full border border-amber-200/30 bg-stone-900/82 px-4 py-1.5 text-xs text-amber-50 shadow-lg backdrop-blur-sm">
          单击高亮窗口直接截取 · 拖动框选任意大小 · 选区后可使用方框/圈选/箭头/画笔/马赛克标注 · 右键或 Esc 取消
        </div>
      )}

      {/* Active selection / window-snap cutout */}
      {activeBox && (
        <div
          onDoubleClick={() => {
            if (selection && !activeTool) void commitCapture(true);
          }}
          style={{
            left: activeBox.x,
            top: activeBox.y,
            width: activeBox.width,
            height: activeBox.height,
            boxShadow: "0 0 0 9999px rgba(18, 14, 10, 0.48)",
          }}
          className={`fixed z-10 border-2 ${
            selection ? "border-amber-400" : "border-amber-300/85"
          }`}
        >
          {/* Live high-DPI annotation canvas inside selection */}
          {selection && (
            <canvas
              ref={liveCanvasRef}
              className="pointer-events-none h-full w-full"
            />
          )}

          {/* Size & window title pill */}
          <div className="pointer-events-none absolute -top-7 left-0 flex max-w-[340px] items-center gap-1.5 rounded bg-stone-900/88 px-2 py-0.5 font-mono text-[11px] text-amber-50 shadow">
            <span>
              {Math.round(activeBox.width * scale)} ×{" "}
              {Math.round(activeBox.height * scale)}
            </span>
            {!selection && hoveredWin && (
              <span className="truncate font-sans text-amber-200/90">
                · {hoveredWin.title}
              </span>
            )}
            {selection && activeTool && (
              <span className="font-sans text-amber-300">
                · {DRAW_TOOLS.find((t) => t.key === activeTool)?.label}
              </span>
            )}
          </div>
        </div>
      )}

      {/* WeChat-style floating annotation & action toolbar */}
      {showToolbar && (
        <div
          data-capture-toolbar="true"
          style={{ left: toolbarLeft, top: toolbarTop }}
          className="fixed z-30 flex flex-col items-start gap-1.5"
        >
          {/* Main toolbar row */}
          <div className="flex items-center gap-0.5 rounded-md border border-[#d6c5ad] bg-[#fdfaf4]/96 p-1 text-xs text-stone-800 shadow-2xl">
            {/* Drawing tools */}
            {DRAW_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const isActive = activeTool === tool.key;
              return (
                <button
                  key={tool.key}
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    setActiveTool((cur) => (cur === tool.key ? null : tool.key))
                  }
                  title={tool.label}
                  className={`rounded p-1.5 transition-colors ${
                    isActive
                      ? "bg-amber-700 text-white shadow-xs"
                      : "text-stone-700 hover:bg-[#efe4d2] hover:text-stone-950"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              );
            })}

            <div className="mx-1 h-4 w-px bg-stone-300/80" />

            {/* Undo / Re-select / Cancel */}
            <button
              type="button"
              disabled={submitting || annotations.length === 0}
              onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
              className="rounded p-1.5 text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-950 disabled:opacity-35"
              title="撤销上一步标注 (Ctrl+Z)"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={resetSelection}
              className="rounded p-1.5 text-stone-600 transition-colors hover:bg-stone-200/70 hover:text-stone-950"
              title="重新框选"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void ipcCancelCapture()}
              className="rounded p-1.5 text-stone-600 transition-colors hover:bg-rose-100 hover:text-rose-700"
              title="取消 (Esc)"
            >
              <X className="h-3.5 w-3.5" />
            </button>

            <div className="mx-1 h-4 w-px bg-stone-300/80" />

            {/* Commit actions */}
            <button
              type="button"
              disabled={submitting}
              onClick={() => void copyCapture()}
              className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1.5 font-medium text-white transition-colors hover:bg-emerald-600 disabled:opacity-50"
              title="复制到剪贴板，直接粘贴发送 (Ctrl+C)"
            >
              <Copy className="h-3.5 w-3.5" />
              复制
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void commitCapture(false)}
              className="inline-flex items-center gap-1 rounded bg-stone-800 px-2.5 py-1.5 font-medium text-white transition-colors hover:bg-stone-700 disabled:opacity-50"
              title="存入抽屉 (Enter)"
            >
              <Inbox className="h-3.5 w-3.5" />
              存入抽屉
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void commitCapture(true)}
              className="inline-flex items-center gap-1 rounded bg-amber-700 px-2.5 py-1.5 font-medium text-white transition-colors hover:bg-amber-600 disabled:opacity-50"
              title="直接贴在桌面 (Space)"
            >
              <Pin className="h-3.5 w-3.5" />
              贴在桌面
            </button>
            {submitting && <Check className="mx-1 h-3.5 w-3.5 text-amber-700" />}
          </div>

          {/* Secondary brush size & color bar (pops out when a drawing tool is active) */}
          {activeTool && (
            <div className="flex items-center gap-2 rounded-md border border-[#d6c5ad] bg-[#fdfaf4]/96 px-2.5 py-1.5 shadow-xl">
              {/* 3 stroke width dots */}
              <div className="flex items-center gap-1.5">
                {STROKE_SIZES.map((sz) => {
                  const selected = strokeSize === sz;
                  const dotPx = sz === 2 ? 6 : sz === 4 ? 10 : 14;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setStrokeSize(sz)}
                      title={sz === 2 ? "细" : sz === 4 ? "中" : "粗"}
                      className={`flex h-5 w-5 items-center justify-center rounded-full transition-colors ${
                        selected
                          ? "bg-amber-200/80 ring-1 ring-amber-700"
                          : "hover:bg-stone-200/70"
                      }`}
                    >
                      <span
                        style={{
                          width: dotPx,
                          height: dotPx,
                          backgroundColor:
                            activeTool === "mosaic"
                              ? "#57534e"
                              : strokeColor === "#ffffff"
                                ? "#78716c"
                                : strokeColor,
                        }}
                        className="rounded-full"
                      />
                    </button>
                  );
                })}
              </div>

              {activeTool !== "mosaic" && (
                <>
                  <div className="h-4 w-px bg-stone-300/80" />
                  <div className="flex items-center gap-1.5">
                    {PALETTE_COLORS.map((c) => {
                      const selected = strokeColor === c.hex;
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => setStrokeColor(c.hex)}
                          title={c.label}
                          style={{ backgroundColor: c.hex }}
                          className={`h-4 w-4 rounded-full border transition-transform ${
                            selected
                              ? "scale-115 border-stone-900 ring-2 ring-amber-600/70"
                              : "border-stone-400/80 hover:scale-110"
                          }`}
                        />
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
