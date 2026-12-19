import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  BellOff,
  BellRing,
  Layers,
  LayoutGrid,
  ListTodo,
  PanelLeft,
  PanelRight,
  Plus,
  RotateCcw,
  Settings,
  X,
} from "lucide-react";
import { useDrawerStore } from "@/store/useDrawerStore";
import {
  ipcCloseDrawer,
  ipcCommitDrawerWidth,
  ipcExportNoteFile,
  ipcGetRuntimeInfo,
  ipcResizeDrawerByCursor,
  ipcSetCardDragging,
  ipcSetDockSide,
  ipcSetManualSilent,
  onTauriEvent,
} from "@/lib/ipc";
import { appendTaskLine } from "@/lib/noteTasks";
import type { CardKind, DrawerCard, EdgeSide } from "@/types/card";
import { ElasticOrb } from "./ElasticOrb";
import { PileCard } from "./PileCard";

const FILTER_CYCLE: (CardKind | "all")[] = ["all", "window", "pin", "drop"];
const FILTER_LABEL: Record<CardKind | "all", string> = {
  all: "全部",
  window: "软件",
  pin: "贴纸",
  drop: "文件",
  action: "快捷",
};

export function DrawerApp() {
  const {
    side,
    cards,
    isSilent,
    activeFilter,
    hydrateFromBackend,
    setSide,
    setSilent,
    setActiveFilter,
    addQuickNote,
    addDroppedFiles,
    receiveStashedCard,
    bringToFront,
    moveCardInPile,
    transformCardInPile,
    resizeNoteInPile,
    tidyPile,
    toggleStar,
    togglePinToDesktop,
    updateNoteCard,
    restoreWindow,
    restoreAllWindows,
    removeCard,
  } = useDrawerStore();

  const [isDragOver, setIsDragOver] = useState(false);
  const [nearReleaseEdge, setNearReleaseEdge] = useState(false);
  const [isPullingKnob, setIsPullingKnob] = useState(false);
  const [isFloorSwiping, setIsFloorSwiping] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const pileRef = useRef<HTMLDivElement | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  const floorSwipeRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    triggered: boolean;
  } | null>(null);

  useEffect(() => {
    void hydrateFromBackend();
    void ipcGetRuntimeInfo().then((info) => setSide(info.side));

    let unlisteners: Array<() => void> = [];
    void Promise.all([
      onTauriEvent<DrawerCard>("sidetray://card-stashed", (card) => {
        receiveStashedCard(card);
      }),
      onTauriEvent<EdgeSide>("sidetray://dock-side-changed", (nextSide) => {
        setSide(nextSide);
      }),
      onTauriEvent<boolean>("sidetray://silent-changed", (silent) => {
        setSilent(silent);
      }),
      onTauriEvent<void>("sidetray://windows-restored-all", () => {
        void hydrateFromBackend();
      }),
      onTauriEvent<void>("sidetray://cards-changed", () => {
        void hydrateFromBackend();
      }),
    ]).then((fns) => {
      unlisteners = fns;
    });

    return () => {
      unlisteners.forEach((fn) => fn());
    };
  }, [hydrateFromBackend, receiveStashedCard, setSide, setSilent]);

  const visibleCards = cards.filter(
    (c) =>
      c.location === "drawer" &&
      (activeFilter === "all" || c.kind === activeFilter),
  );

  const stashedWindowCount = cards.filter((c) => c.kind === "window").length;

  const handleCycleFilter = () => {
    const idx = FILTER_CYCLE.indexOf(activeFilter);
    const next = FILTER_CYCLE[(idx + 1) % FILTER_CYCLE.length];
    setActiveFilter(next);
  };

  const handleSwitchSide = async (next: EdgeSide) => {
    const confirmed = await ipcSetDockSide(next);
    setSide(confirmed);
  };

  const handleToggleSilent = async () => {
    const next = await ipcSetManualSilent(!isSilent);
    setSilent(next);
  };

  const handleCreateNote = () => {
    if (!draftContent.trim()) return;
    addQuickNote(
      draftTitle.trim() || draftContent.trim().slice(0, 14),
      draftContent.trim(),
    );
    setDraftTitle("");
    setDraftContent("");
    setNoteOpen(false);
  };

  const handleReleaseToDesktop = (card: DrawerCard) => {
    if (card.kind === "window") {
      void restoreWindow(card.id);
    } else {
      togglePinToDesktop(card.id);
    }
  };

  const handleExportNote = (card: DrawerCard, format: "md" | "txt") => {
    if (card.payload.type !== "pin_note") return;
    void ipcExportNoteFile(card.title, card.payload.content, format);
  };

  const handleKnobPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPullingKnob(true);
    void ipcSetCardDragging(true);
  };

  const handleKnobPointerMove = () => {
    if (!isPullingKnob) return;
    if (resizeRafRef.current !== null) return;
    resizeRafRef.current = window.requestAnimationFrame(() => {
      resizeRafRef.current = null;
      void ipcResizeDrawerByCursor();
    });
  };

  const handleKnobPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPullingKnob) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (resizeRafRef.current !== null) {
      window.cancelAnimationFrame(resizeRafRef.current);
      resizeRafRef.current = null;
    }
    setIsPullingKnob(false);
    void ipcCommitDrawerWidth();
    void ipcSetCardDragging(false);
  };

  // Reverse-flick gesture on blank drawer floor: quick swipe toward dock edge shuts the drawer
  const handleFloorPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    if (e.target !== e.currentTarget) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsFloorSwiping(true);
    floorSwipeRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      triggered: false,
    };
  };

  const checkFloorFlickClose = (clientX: number, clientY: number): boolean => {
    const swipe = floorSwipeRef.current;
    if (!swipe || swipe.triggered) return false;
    const dirSign = side === "right" ? 1 : -1;
    const closeDist = (clientX - swipe.startX) * dirSign;
    const absDy = Math.abs(clientY - swipe.startY);
    const dt = Math.max(1, performance.now() - swipe.startTime);
    const velocity = closeDist / dt; // px per ms

    const isHorizontal = closeDist > absDy * 1.35;
    const isFastFlick = closeDist >= 64 && velocity >= 0.45 && dt <= 380;
    const isPushShut = closeDist >= 130 && dt <= 520;

    if (isHorizontal && (isFastFlick || isPushShut)) {
      swipe.triggered = true;
      void ipcCloseDrawer();
      return true;
    }
    return false;
  };

  const handleFloorPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!floorSwipeRef.current || floorSwipeRef.current.triggered) return;
    if (checkFloorFlickClose(e.clientX, e.clientY)) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      floorSwipeRef.current = null;
      setIsFloorSwiping(false);
    }
  };

  const handleFloorPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (!floorSwipeRef.current) return;
    checkFloorFlickClose(e.clientX, e.clientY);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    floorSwipeRef.current = null;
    setIsFloorSwiping(false);
  };

  const isRight = side === "right";

  return (
    <Tooltip.Provider delayDuration={300}>
      {/* Transparent outer shell allowing the exterior knob & 30px top/bottom gaps to show real desktop */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragOver(false);
          const dropped = Array.from(e.dataTransfer.files).map((f) => ({
            name: f.name,
            path: f.name,
          }));
          if (dropped.length > 0) addDroppedFiles(dropped);
        }}
        className={`relative flex h-full w-full bg-transparent select-none ${
          isPullingKnob ? "cursor-grabbing" : ""
        }`}
      >
        {/* 1. Exterior Cast-Iron Round Knob protruding OUTSIDE the cabinet front faceplate — pullable to resize 1/3..2/3 */}
        <div
          className={`pointer-events-none relative flex w-6 shrink-0 items-center bg-transparent ${
            isRight ? "order-1 justify-end" : "order-3 justify-start"
          }`}
        >
          <div
            onPointerDown={handleKnobPointerDown}
            onPointerMove={handleKnobPointerMove}
            onPointerUp={handleKnobPointerUp}
            onPointerCancel={handleKnobPointerUp}
            title="按住拖动可调节抽屉拉出长度（1/3 ~ 2/3 屏）"
            className={`pointer-events-auto flex items-center py-3 transition-transform duration-150 ${
              isPullingKnob ? "cursor-grabbing" : "cursor-grab"
            } ${
              isRight ? "flex-row pl-1" : "flex-row-reverse pr-1"
            } ${isPullingKnob || nearReleaseEdge ? "scale-115" : "hover:scale-105"}`}
          >
            {/* Round black knob head */}
            <div className="real-knob-head h-5 w-4 rounded-full" />
            {/* Short metal stem connecting knob to the wooden front plate */}
            <div className="real-knob-stem -mx-0.5 h-2.5 w-2.5" />
          </div>
        </div>

        {/* 2. Full-Height Solid Wood Front Faceplate (100% screen height, overhangs drawer box by 30px top & bottom) */}
        <div
          className={`relative z-20 h-full w-6 shrink-0 rounded-none ${
            isRight
              ? "order-2 real-front-plate-right"
              : "order-2 real-front-plate-left"
          }`}
        />

        {/* 3. Recessed Drawer Box Body — inset 30px from top & bottom to reveal real desktop through transparent gaps */}
        <div
          className={`relative z-10 flex min-w-0 flex-1 flex-col bg-transparent py-[30px] ${
            isRight ? "order-3" : "order-1"
          }`}
        >
          <div
            className={`real-box-shadow relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-none ${
              isDragOver ? "ring-2 ring-inset ring-amber-500" : ""
            }`}
          >
            {/* Top Solid Oak Side Wall */}
            <div className="real-wood-wall-top relative h-4 w-full shrink-0">
              <span className="absolute top-1 left-4 h-1.5 w-1.5 rounded-full bg-gradient-to-br from-stone-200 to-stone-600 shadow-inner" />
              <span className="absolute top-1 left-8 h-1.5 w-1.5 rounded-full bg-gradient-to-br from-stone-200 to-stone-600 shadow-inner" />
            </div>

            {/* Birch Plywood Interior Floor */}
            <main
              ref={pileRef}
              onPointerDown={handleFloorPointerDown}
              onPointerMove={handleFloorPointerMove}
              onPointerUp={handleFloorPointerUp}
              onPointerCancel={handleFloorPointerUp}
              className={`real-wood-floor relative flex-1 overflow-hidden ${
                isFloorSwiping ? "cursor-grabbing" : ""
              }`}
            >
              {nearReleaseEdge && (
                <div
                  className={`pointer-events-none absolute inset-y-0 z-[9990] w-6 ${
                    isRight
                      ? "left-0 bg-gradient-to-r from-amber-700/30 to-transparent"
                      : "right-0 bg-gradient-to-l from-amber-700/30 to-transparent"
                  }`}
                />
              )}

              {visibleCards.map((card) => (
                <PileCard
                  key={card.id}
                  card={card}
                  side={side}
                  containerRef={pileRef}
                  onBringToFront={bringToFront}
                  onMove={moveCardInPile}
                  onTransform={transformCardInPile}
                  onResizeNote={resizeNoteInPile}
                  onDragStateChange={(dragging, edge) => {
                    setNearReleaseEdge(edge);
                    void ipcSetCardDragging(dragging);
                  }}
                  onReleaseToDesktop={handleReleaseToDesktop}
                  onUpdateNote={updateNoteCard}
                  onExportNote={handleExportNote}
                  onToggleStar={toggleStar}
                  onRemove={removeCard}
                />
              ))}

              {/* 5 Immersive Turned-Oak Elastic Wooden Marbles blending naturally with the drawer */}
              <div className="absolute right-4 bottom-4 z-[9995] flex items-center gap-2.5">
                <ElasticOrb
                  label="双击：释放全部窗口"
                  badge={stashedWindowCount}
                  onDoubleActivate={() => void restoreAllWindows()}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </ElasticOrb>

                <ElasticOrb
                  label={`双击：切换分类（${FILTER_LABEL[activeFilter]}）`}
                  badge={activeFilter === "all" ? undefined : FILTER_LABEL[activeFilter]}
                  active={activeFilter !== "all"}
                  onDoubleActivate={handleCycleFilter}
                >
                  <Layers className="h-3.5 w-3.5" />
                </ElasticOrb>

                <ElasticOrb
                  label="双击：新建便签"
                  onDoubleActivate={() => setNoteOpen(true)}
                >
                  <Plus className="h-4 w-4" />
                </ElasticOrb>

                <ElasticOrb
                  label="双击：整理卡片"
                  onDoubleActivate={tidyPile}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </ElasticOrb>

                <ElasticOrb
                  label="双击：抽屉设置"
                  active={isSilent}
                  onDoubleActivate={() => setSettingsOpen(true)}
                >
                  <Settings className="h-3.5 w-3.5" />
                </ElasticOrb>
              </div>
            </main>

            {/* Bottom Solid Oak Side Wall */}
            <div className="real-wood-wall-bottom relative h-4 w-full shrink-0">
              <span className="absolute bottom-1 left-4 h-1.5 w-1.5 rounded-full bg-gradient-to-br from-stone-300 to-stone-700 shadow-inner" />
              <span className="absolute bottom-1 left-8 h-1.5 w-1.5 rounded-full bg-gradient-to-br from-stone-300 to-stone-700 shadow-inner" />
            </div>
          </div>
        </div>
      </div>

      {/* Minimal Note Creator Modal */}
      <Dialog.Root open={noteOpen} onOpenChange={setNoteOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[10000] bg-stone-950/25" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-[10001] w-[310px] -translate-x-1/2 -translate-y-1/2 rounded-md border border-[#c9b293] bg-[#fdfaf4] p-4 shadow-2xl outline-none">
            <div className="mb-3 flex items-center justify-between">
              <Dialog.Title className="text-sm font-semibold text-stone-800">
                新建便签
              </Dialog.Title>
              <Dialog.Close className="rounded p-1 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="标题（可选）"
              className="mb-2 w-full rounded border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-800 outline-none focus:border-stone-500"
            />
            <textarea
              rows={5}
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              placeholder={"输入内容...\n支持任务框语法：- [ ] 待办事项"}
              className="note-scroll w-full resize-none rounded border border-stone-300 bg-white p-2.5 font-mono text-xs leading-relaxed text-stone-800 outline-none focus:border-stone-500"
            />
            <div className="mt-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setDraftContent((prev) => appendTaskLine(prev, ""))
                }
                className="inline-flex items-center gap-1 rounded border border-stone-300 bg-stone-50 px-2.5 py-1.5 text-xs text-stone-700 hover:bg-stone-100"
              >
                <ListTodo className="h-3.5 w-3.5" />
                + 任务框
              </button>
              <div className="flex items-center gap-2">
                <Dialog.Close className="rounded px-3 py-1.5 text-xs text-stone-500 hover:bg-stone-200/60">
                  取消
                </Dialog.Close>
                <button
                  type="button"
                  onClick={handleCreateNote}
                  className="rounded bg-stone-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-stone-700"
                >
                  放进抽屉
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Minimal Settings Modal */}
      <Dialog.Root open={settingsOpen} onOpenChange={setSettingsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[10000] bg-stone-950/25" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-[10001] w-[290px] -translate-x-1/2 -translate-y-1/2 rounded-md border border-[#c9b293] bg-[#fdfaf4] p-4 shadow-2xl outline-none">
            <div className="mb-3 flex items-center justify-between">
              <Dialog.Title className="text-sm font-semibold text-stone-800">
                抽屉设置
              </Dialog.Title>
              <Dialog.Close className="rounded p-1 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>

            <div className="space-y-3 text-xs text-stone-700">
              <div className="flex items-center justify-between">
                <span>停靠朝向</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => void handleSwitchSide("left")}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                      side === "left"
                        ? "bg-stone-800 text-white"
                        : "bg-stone-200/70 text-stone-600 hover:bg-stone-200"
                    }`}
                  >
                    <PanelLeft className="h-3.5 w-3.5" />
                    左侧
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSwitchSide("right")}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                      side === "right"
                        ? "bg-stone-800 text-white"
                        : "bg-stone-200/70 text-stone-600 hover:bg-stone-200"
                    }`}
                  >
                    <PanelRight className="h-3.5 w-3.5" />
                    右侧
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span>静默模式</span>
                <button
                  type="button"
                  onClick={() => void handleToggleSilent()}
                  className={`inline-flex items-center gap-1.5 rounded px-3 py-1 font-medium ${
                    isSilent
                      ? "bg-stone-800 text-amber-200"
                      : "bg-stone-200/70 text-stone-600 hover:bg-stone-200"
                  }`}
                >
                  {isSilent ? (
                    <>
                      <BellOff className="h-3.5 w-3.5" />
                      已开启
                    </>
                  ) : (
                    <>
                      <BellRing className="h-3.5 w-3.5" />
                      已关闭
                    </>
                  )}
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </Tooltip.Provider>
  );
}
