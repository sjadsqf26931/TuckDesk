import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppWindow,
  Box as BoxIcon,
  FileText,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Plus,
  StickyNote,
  X,
} from "lucide-react";
import { ElasticOrb } from "./ElasticOrb";
import { PileCard } from "./PileCard";
import type { DrawerBox, DrawerCard, DrawerFilter, EdgeSide } from "@/types/card";

const MIN_BOX_ZOOM = 0.45;
const MAX_BOX_ZOOM = 1.8;

const BOX_FILTERS: Array<{
  key: DrawerFilter;
  label: string;
  icon: typeof Layers;
}> = [
  { key: "all", label: "全部", icon: Layers },
  { key: "window", label: "软件", icon: AppWindow },
  { key: "note", label: "便签", icon: StickyNote },
  { key: "image", label: "截图", icon: ImageIcon },
  { key: "drop", label: "文件", icon: FileText },
];

const BOX_FILTER_LABEL: Record<DrawerFilter, string> = {
  all: "全部",
  window: "软件",
  note: "便签",
  image: "截图",
  drop: "文件",
};

interface BoxOpenModalProps {
  box: DrawerBox;
  items: DrawerCard[];
  side: EdgeSide;
  floorRef: React.RefObject<HTMLElement | null>;
  missingFileIds: Set<string>;
  exemptExes: string[];
  onClose: () => void;
  onTidyBox: (boxWidth: number, boxHeight: number, cardIds: Set<string>) => void;
  onCreateNoteInBox: (boxId: string) => void;
  onRemoveCardFromBox: (cardId: string, dropX?: number, dropY?: number) => void;
  // Standard PileCard callbacks
  onBringToFront: (id: string, persist?: boolean) => void;
  onMoveCard: (id: string, x: number, y: number, persist: boolean) => void;
  onTransformCard: (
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
  onOpenUrl: (url: string) => void;
  onRetryImageDownload: (cardId: string) => void;
  onCancelImageDownload: (cardId: string) => void;
  onOutboundDrag: (card: DrawerCard) => void;
  onToggleEcoExempt: (exePath: string, exempt: boolean) => void;
  onTrimWorkingSet: (card: DrawerCard) => void;
  onCloseWindow: (card: DrawerCard) => void;
  onToggleStar: (id: string) => void;
  onRemoveCard: (id: string) => void;
}

export function BoxOpenModal({
  box,
  items,
  side,
  floorRef,
  missingFileIds,
  exemptExes,
  onClose,
  onTidyBox,
  onCreateNoteInBox,
  onRemoveCardFromBox,
  onBringToFront,
  onMoveCard,
  onTransformCard,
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
  onToggleEcoExempt,
  onTrimWorkingSet,
  onCloseWindow,
  onToggleStar,
  onRemoveCard,
}: BoxOpenModalProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [filter, setFilter] = useState<DrawerFilter>("all");
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [squareSize, setSquareSize] = useState<number>(460);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [draggingOutsideBox, setDraggingOutsideBox] = useState(false);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;

  // Auto-adapt square dimensions to the drawer floor bounds
  useEffect(() => {
    const compute = () => {
      const el = floorRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const s = Math.max(300, Math.floor(Math.min(rect.width - 28, rect.height - 28)));
      setSquareSize(s);
    };
    compute();
    const el = floorRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [floorRef]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const tag = (document.activeElement?.tagName ?? "").toLowerCase();
        if (tag === "input" || tag === "textarea") return;
        if (filterMenuOpen) {
          setFilterMenuOpen(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filterMenuOpen, onClose]);

  const resetViewport = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Cursor-centered smooth wheel zoom (45% ~ 180%, default 100%)
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    // Allow scrollable textareas inside note editors to scroll normally when focused
    const target = e.target as HTMLElement | null;
    if (target?.closest("textarea, [data-note-interactive='true']")) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;

    const prevZoom = zoomRef.current;
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    const nextZoom = Math.min(
      MAX_BOX_ZOOM,
      Math.max(MIN_BOX_ZOOM, Number((prevZoom * factor).toFixed(3))),
    );
    if (Math.abs(nextZoom - prevZoom) < 0.001) return;

    const prevPan = panRef.current;
    const worldX = (cursorX - prevPan.x) / prevZoom;
    const worldY = (cursorY - prevPan.y) / prevZoom;
    const nextPanX = cursorX - worldX * nextZoom;
    const nextPanY = cursorY - worldY * nextZoom;

    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
  };

  // Drag blank interior space to pan the Box canvas
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (filterMenuOpen) setFilterMenuOpen(false);
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest(".pile-card, [data-box-hud='true']")) {
      return;
    }
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const basePan = { ...panRef.current };
    setIsPanning(true);

    const onMove = (ev: PointerEvent) => {
      if ((ev.buttons & 1) === 0) {
        onUp();
        return;
      }
      setPan({
        x: basePan.x + (ev.clientX - startX),
        y: basePan.y + (ev.clientY - startY),
      });
    };
    const onUp = () => {
      setIsPanning(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Notes inside a Box NEVER hide across days — bypass dateFilter completely!
  const filteredItems = items.filter((c) => {
    if (filter === "all") return true;
    if (filter === "window") return c.kind === "window";
    if (filter === "note") return c.payload.type === "pin_note";
    if (filter === "image") return c.payload.type === "pin_image";
    if (filter === "drop") {
      return c.payload.type === "drop_file" || c.payload.type === "drop_text";
    }
    return true;
  });

  const filterCounts: Record<DrawerFilter, number> = {
    all: items.length,
    window: items.filter((c) => c.kind === "window").length,
    note: items.filter((c) => c.payload.type === "pin_note").length,
    image: items.filter((c) => c.payload.type === "pin_image").length,
    drop: items.filter(
      (c) => c.payload.type === "drop_file" || c.payload.type === "drop_text",
    ).length,
  };

  const handleTidy = () => {
    resetViewport();
    const rect = viewportRef.current?.getBoundingClientRect();
    const w = rect?.width ?? squareSize - 18;
    const h = rect?.height ?? squareSize - 18;
    onTidyBox(w, h, new Set(filteredItems.map((c) => c.id)));
  };

  const handleDragOutOfBox = useCallback(
    (cardId: string, clientX: number, clientY: number) => {
      setDraggingOutsideBox(false);
      const floorRect = floorRef.current?.getBoundingClientRect();
      const dropX = floorRect
        ? Math.max(12, Math.round(clientX - floorRect.left - 80))
        : undefined;
      const dropY = floorRect
        ? Math.max(12, Math.round(clientY - floorRect.top - 60))
        : undefined;
      onRemoveCardFromBox(cardId, dropX, dropY);
    },
    [floorRef, onRemoveCardFromBox],
  );

  const isDefaultView =
    Math.abs(zoom - 1) < 0.01 && Math.abs(pan.x) < 2 && Math.abs(pan.y) < 2;

  return (
    <div
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="absolute inset-0 z-[9998] flex items-center justify-center bg-black/28 backdrop-blur-[3px]"
    >
      <div
        style={{
          width: `${squareSize}px`,
          height: `${squareSize}px`,
        }}
        className={`drawer-box-frame relative flex flex-col rounded-[22px] p-[9px] shadow-[0_28px_64px_rgba(12,8,4,0.45)] transition-shadow duration-150 ${
          draggingOutsideBox
            ? "ring-2 ring-amber-400/90 ring-offset-2 ring-offset-transparent"
            : ""
        }`}
      >
        {draggingOutsideBox && (
          <div className="pointer-events-none absolute -top-9 left-1/2 z-[10010] -translate-x-1/2 whitespace-nowrap rounded-full bg-stone-900/90 px-3 py-1 text-[11px] font-medium text-amber-100 shadow-lg backdrop-blur-xs">
            松手移出盒子放回抽屉 · 拖至抽屉最外侧直接打开
          </div>
        )}

        {/* Minimalist Full-Area Interior Canvas (NO top title bar!) */}
        <div
          ref={viewportRef}
          onWheel={handleWheel}
          onPointerDown={handleViewportPointerDown}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest(".pile-card, [data-box-hud='true']")) {
              return;
            }
            resetViewport();
          }}
          className={`drawer-box-cavity relative min-h-0 flex-1 overflow-hidden rounded-[14px] ${
            isPanning ? "cursor-grabbing" : "cursor-grab"
          }`}
        >
          {/* Zoomable & Pannable Spatial World Layer */}
          <div
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: "0 0",
              willChange: isPanning ? "transform" : undefined,
            }}
            className="absolute inset-0"
          >
            {filteredItems.map((card) => (
              <PileCard
                key={card.id}
                card={card}
                side={side}
                containerRef={viewportRef}
                drawerBoundsRef={floorRef}
                inBox={true}
                canvasScale={zoom}
                onRemoveFromBox={(cid) => onRemoveCardFromBox(cid)}
                onDragOutOfBox={handleDragOutOfBox}
                onBoxDragOutsideChange={setDraggingOutsideBox}
                onBringToFront={onBringToFront}
                onMove={onMoveCard}
                onTransform={onTransformCard}
                onResizeNote={onResizeNote}
                onDragStateChange={onDragStateChange}
                onReleaseToDesktop={onReleaseToDesktop}
                onUpdateNote={onUpdateNote}
                onExportNote={onExportNote}
                onCopyImage={onCopyImage}
                onSelectCard={onSelectCard}
                onHoverCard={onHoverCard}
                onOpenFile={onOpenFile}
                onRevealFile={onRevealFile}
                onOpenUrl={onOpenUrl}
                onRetryImageDownload={onRetryImageDownload}
                onCancelImageDownload={onCancelImageDownload}
                onOutboundDrag={onOutboundDrag}
                isMissing={missingFileIds.has(card.id)}
                isExeEcoExempt={
                  card.payload.type === "window" &&
                  exemptExes.includes(
                    card.payload.identity.exe_path.trim().toLowerCase(),
                  )
                }
                onToggleEcoExempt={onToggleEcoExempt}
                onTrimWorkingSet={onTrimWorkingSet}
                onCloseWindow={onCloseWindow}
                onToggleStar={onToggleStar}
                onRemove={onRemoveCard}
              />
            ))}
          </div>

          {/* Empty state centered in viewport */}
          {filteredItems.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 opacity-50">
              <BoxIcon className="drawer-box-title h-7 w-7" />
              <p className="drawer-box-title text-xs font-medium">
                {items.length === 0 ? "盒子还是空的" : "当前筛选分类下暂无内容"}
              </p>
            </div>
          )}

          {/* Subtle Zoom Reset Pill (only visible when zoomed or panned away from 100%) */}
          {!isDefaultView && (
            <button
              type="button"
              data-box-hud="true"
              onClick={resetViewport}
              title="点击恢复 100% 默认视角（也可双击空白处恢复）"
              className="drawer-box-slot absolute bottom-3.5 left-3.5 z-[9995] rounded-full px-2.5 py-1 font-mono text-[10.5px] font-medium shadow-md backdrop-blur-xs transition-opacity hover:opacity-100 opacity-90"
            >
              {Math.round(zoom * 100)}% · 复位
            </button>
          )}

          {/* Fixed Bottom-Right Minimalist Floating Orbs (immune to pan/zoom!) */}
          <div
            data-box-hud="true"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute right-3.5 bottom-3.5 z-[9995] flex items-center gap-2"
          >
            {/* Category Filter Orb */}
            <div className="relative">
              {filterMenuOpen && (
                <div className="absolute bottom-12 left-1/2 z-[9998] flex w-[118px] -translate-x-1/2 flex-col gap-0.5 rounded-xl border border-[#cbb799] bg-[#fdfaf4]/96 p-1.5 shadow-[0_12px_28px_rgba(48,32,14,0.28)] backdrop-blur-sm">
                  {BOX_FILTERS.map((opt) => {
                    const OptIcon = opt.icon;
                    const selected = filter === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setFilter(opt.key);
                          setFilterMenuOpen(false);
                        }}
                        className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                          selected
                            ? "bg-stone-800 font-medium text-amber-50"
                            : "text-stone-700 hover:bg-[#efe5d5]"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <OptIcon className="h-3.5 w-3.5" />
                          {opt.label}
                        </span>
                        <span
                          className={`font-mono text-[10px] ${
                            selected ? "text-amber-200" : "text-stone-400"
                          }`}
                        >
                          {filterCounts[opt.key]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <ElasticOrb
                label={`单击：筛选盒内分类（当前：${BOX_FILTER_LABEL[filter]}）`}
                badge={filter === "all" ? undefined : BOX_FILTER_LABEL[filter]}
                active={filter !== "all" || filterMenuOpen}
                onActivate={() => setFilterMenuOpen((o) => !o)}
              >
                <Layers className="h-3.5 w-3.5" />
              </ElasticOrb>
            </div>

            {/* New Persistent Note Orb */}
            <ElasticOrb
              label="单击：在盒内新建永久便签"
              onActivate={() => onCreateNoteInBox(box.id)}
            >
              <Plus className="h-4 w-4" />
            </ElasticOrb>

            {/* Auto-Arrange & Reset Zoom Orb */}
            <ElasticOrb
              label="单击：自动整理盒内卡片并复位视角"
              onActivate={handleTidy}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </ElasticOrb>

            {/* Close Box Orb */}
            <ElasticOrb
              label="单击：关闭盒子返回抽屉 (Esc)"
              onActivate={onClose}
            >
              <X className="h-3.5 w-3.5" />
            </ElasticOrb>
          </div>
        </div>
      </div>
    </div>
  );
}
