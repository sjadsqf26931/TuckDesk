import { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  AppWindow,
  BellOff,
  BellRing,
  BookOpen,
  CalendarDays,
  Check,
  FilePlus2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Keyboard,
  Layers,
  LayoutGrid,
  Leaf,
  ListTodo,
  Palette,
  PanelLeft,
  PanelRight,
  Plus,
  Power,
  RotateCcw,
  Settings,
  Sparkles,
  StickyNote,
  X,
} from "lucide-react";
import { useDrawerStore } from "@/store/useDrawerStore";
import {
  DEFAULT_SHORTCUTS,
  ipcAddFileLinks,
  ipcCancelImageDownload,
  ipcCloseWindowCard,
  ipcCheckMissingFileLinks,
  ipcCloseDrawer,
  ipcCommitDrawerWidth,
  ipcCopyCardImageToClipboard,
  ipcExportNoteFile,
  ipcGetAutoOpenOnStash,
  ipcGetAutoStart,
  ipcGetDrawerSkin,
  ipcGetEcoSettings,
  ipcGetRuntimeInfo,
  ipcGetShortcuts,
  ipcOpenFileLink,
  ipcOpenWebUrl,
  ipcPasteClipboardFiles,
  ipcPasteClipboardImage,
  ipcPickAndAddFileLinks,
  ipcPickAndMigrateDataDir,
  ipcPurgeMissingFileLinks,
  ipcResetDataDir,
  ipcResetShortcuts,
  ipcResizeDrawerByCursor,
  ipcRestoreBoxWindows,
  ipcRetryImageDownload,
  ipcRevealFileLink,
  ipcSetAutoOpenOnStash,
  ipcSetAutoStart,
  ipcSetBgEcoEnabled,
  ipcSetCardDragging,
  ipcSetDockSide,
  ipcSetDrawerSkin,
  ipcSetManualSilent,
  ipcSetShortcutsPaused,
  ipcStartCardOutboundDrag,
  ipcToggleExeEcoExempt,
  ipcTrimWindowWorkingSet,
  ipcUpdateShortcuts,
  isTauriRuntime,
  onTauriEvent,
  type DrawerSkinId,
  type EcoSettings,
  type ShortcutConfig,
} from "@/lib/ipc";
import { appendTaskLine } from "@/lib/noteTasks";
import {
  ingestAdaptedItem,
  sniffDataTransfer,
  sniffDataTransferSnapshot,
  snapshotDataTransfer,
} from "@/lib/itemAdapter";
import type { DrawerCard, DrawerFilter, EdgeSide } from "@/types/card";
import { ElasticOrb } from "./ElasticOrb";
import { DrawerPullHandle } from "./DrawerPullHandle";
import {
  cacheDrawerSkin,
  DRAWER_SKINS,
  loadCachedDrawerSkin,
  normalizeDrawerSkin,
} from "@/lib/drawerSkins";
import {
  DateHeatmapPopover,
  formatCompactDate,
  formatDateWithWeekday,
  getTodayDateKey,
  toLocalDateKey,
  type DateFilterMode,
} from "./DateHeatmapPopover";
import { PileCard } from "./PileCard";
import { BoxCard } from "./BoxCard";
import { BoxOpenModal } from "./BoxOpenModal";
import { HelpCenterModal, OnboardingChecklistPill } from "./HelpCenterModal";
import { OnboardingOverlay } from "./OnboardingOverlay";
import { CURRENT_HOTSPOTS } from "@/lib/helpRegistry";
import {
  DEFAULT_ONBOARDING_STATE,
  loadOnboardingState,
  parseOnboardingState,
  saveOnboardingState,
  type OnboardingState,
  type Stage1Step,
} from "@/lib/onboarding";

const FILTER_OPTIONS: Array<{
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

const FILTER_LABEL: Record<DrawerFilter, string> = {
  all: "全部",
  window: "软件",
  note: "便签",
  image: "截图",
  drop: "文件",
};

type ShortcutActionKey = keyof ShortcutConfig;

const SHORTCUT_ITEMS: Array<{ key: ShortcutActionKey; label: string }> = [
  { key: "toggle_drawer", label: "打开 / 收起抽屉" },
  { key: "stash_window", label: "收纳鼠标指向软件" },
  { key: "capture_screen", label: "快捷截图贴图" },
];

function formatShortcutFromKeyEvent(e: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (e.ctrlKey) mods.push("Ctrl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");
  if (mods.length === 0) return null;

  const code = e.code;
  if (
    code === "ControlLeft" ||
    code === "ControlRight" ||
    code === "AltLeft" ||
    code === "AltRight" ||
    code === "ShiftLeft" ||
    code === "ShiftRight" ||
    code === "MetaLeft" ||
    code === "MetaRight"
  ) {
    return null;
  }

  let mainKey: string | null = null;
  if (/^Key[A-Z]$/.test(code)) {
    mainKey = code.slice(3);
  } else if (/^Digit[0-9]$/.test(code)) {
    mainKey = code.slice(5);
  } else if (/^F([1-9]|1[0-2])$/.test(code)) {
    mainKey = code;
  } else if (code === "Space") {
    mainKey = "Space";
  } else if (code === "Tab") {
    mainKey = "Tab";
  } else if (code === "Backquote") {
    mainKey = "`";
  } else if (code === "Minus") {
    mainKey = "-";
  } else if (code === "Equal") {
    mainKey = "=";
  } else if (code === "BracketLeft") {
    mainKey = "[";
  } else if (code === "BracketRight") {
    mainKey = "]";
  } else if (code === "Semicolon") {
    mainKey = ";";
  } else if (code === "Quote") {
    mainKey = "'";
  } else if (code === "Comma") {
    mainKey = ",";
  } else if (code === "Period") {
    mainKey = ".";
  } else if (code === "Slash") {
    mainKey = "/";
  }

  if (!mainKey) return null;
  return [...mods, mainKey].join("+");
}

export function DrawerApp() {
  const {
    side,
    cards,
    boxes,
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
    bringBoxToFront,
    moveBoxInPile,
    createBoxFromCards,
    addCardsToBox,
    removeCardFromBox,
    renameBox,
    dissolveBox,
    toggleStar,
    togglePinToDesktop,
    updateNoteCard,
    restoreWindow,
    removeCard,
  } = useDrawerStore();

  const [isDragOver, setIsDragOver] = useState(false);
  const [isPeeking, setIsPeeking] = useState(false);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [dateMenuOpen, setDateMenuOpen] = useState(false);
  const [todayKey, setTodayKey] = useState<string>(() => getTodayDateKey());
  const [dateFilter, setDateFilter] = useState<DateFilterMode>("today");
  const [nearReleaseEdge, setNearReleaseEdge] = useState(false);
  const [isPullingKnob, setIsPullingKnob] = useState(false);
  const [drawerSkin, setDrawerSkin] = useState<DrawerSkinId>(() =>
    loadCachedDrawerSkin(),
  );
  const [openBoxId, setOpenBoxId] = useState<string | null>(null);
  const [noteTargetBoxId, setNoteTargetBoxId] = useState<string | null>(null);
  const [armedMergeTarget, setArmedMergeTarget] = useState<{
    kind: "card" | "box";
    id: string;
  } | null>(null);
  const armedMergeRef = useRef<{ kind: "card" | "box"; id: string } | null>(null);
  const dwellHoverRef = useRef<{
    kind: "card" | "box";
    id: string;
    timer: number;
  } | null>(null);
  const [isFloorSwiping, setIsFloorSwiping] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpTab, setHelpTab] = useState<"features" | "shortcuts" | "checklist">("features");
  const [onboarding, setOnboarding] = useState<OnboardingState>(DEFAULT_ONBOARDING_STATE);
  const [onboardingReady, setOnboardingReady] = useState(false);
  const [waitingForReopen, setWaitingForReopen] = useState(false);
  const [stage2Banner, setStage2Banner] = useState<string | null>(null);
  const stage2BannerTimerRef = useRef<number | null>(null);
  const onboardingRef = useRef<OnboardingState>(onboarding);
  onboardingRef.current = onboarding;
  const waitingForReopenRef = useRef(false);
  waitingForReopenRef.current = waitingForReopen;
  const knownCardIdsRef = useRef<Set<string> | null>(null);
  const [dataRoot, setDataRoot] = useState("");
  const [migratingData, setMigratingData] = useState(false);
  const [storageFeedback, setStorageFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [shortcuts, setShortcuts] = useState<ShortcutConfig>(DEFAULT_SHORTCUTS);
  const [ecoSettings, setEcoSettings] = useState<EcoSettings>({
    enabled: true,
    exempt_exes: [],
  });
  const [autoStartEnabled, setAutoStartEnabled] = useState(false);
  const [autoStartBusy, setAutoStartBusy] = useState(false);
  const [autoOpenOnStash, setAutoOpenOnStash] = useState(false);
  const [missingFileIds, setMissingFileIds] = useState<Set<string>>(() => new Set());
  const missingTimerRef = useRef<number | null>(null);
  const [recordingKey, setRecordingKey] = useState<ShortcutActionKey | null>(
    null,
  );
  const [shortcutFeedback, setShortcutFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftContent, setDraftContent] = useState("");
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const pileRef = useRef<HTMLDivElement | null>(null);
  const selectedCardIdRef = useRef<string | null>(null);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const selectedCardIdsRef = useRef<string[]>([]);
  const [batchDragDelta, setBatchDragDelta] = useState<{
    dx: number;
    dy: number;
  } | null>(null);
  const hoveredCardIdRef = useRef<string | null>(null);
  const cardsRef = useRef<DrawerCard[]>(cards);
  cardsRef.current = cards;
  const copyToastTimerRef = useRef<number | null>(null);
  const resizeRafRef = useRef<number | null>(null);
  const floorSwipeRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    triggered: boolean;
  } | null>(null);

  const showStage2Banner = useCallback((msg: string, ms = 3800) => {
    setStage2Banner(msg);
    if (stage2BannerTimerRef.current !== null) {
      window.clearTimeout(stage2BannerTimerRef.current);
    }
    stage2BannerTimerRef.current = window.setTimeout(() => {
      stage2BannerTimerRef.current = null;
      setStage2Banner(null);
    }, ms);
  }, []);

  const updateOnboarding = useCallback(
    (updater: (prev: OnboardingState) => OnboardingState) => {
      setOnboarding((prev) => {
        const next = updater(prev);
        onboardingRef.current = next;
        void saveOnboardingState(next);
        return next;
      });
    },
    [],
  );

  // Load persisted onboarding state & listen for cross-window updates (e.g. capture overlay)
  useEffect(() => {
    let mounted = true;
    void loadOnboardingState().then((loaded) => {
      if (!mounted) return;
      onboardingRef.current = loaded;
      setOnboarding(loaded);
      setOnboardingReady(true);
    });

    let unlistenOnboard: (() => void) | null = null;
    let unlistenVis: (() => void) | null = null;

    void onTauriEvent<string>("sidetray://onboarding-changed", (raw) => {
      const parsed = parseOnboardingState(raw);
      onboardingRef.current = parsed;
      setOnboarding(parsed);
    }).then((fn) => {
      unlistenOnboard = fn;
    });

    void onTauriEvent<boolean>("sidetray://drawer-visibility", (visible) => {
      if (!visible) return;
      const cur = onboardingRef.current;
      if (
        !cur.stage1_skipped &&
        cur.stage1_step === "open_drawer" &&
        waitingForReopenRef.current
      ) {
        setWaitingForReopen(false);
        updateOnboarding((prev) => ({
          ...prev,
          stage1_step: "drop_item",
          tasks_done: { ...prev.tasks_done, opened_drawer: true },
        }));
      } else if (!cur.tasks_done.opened_drawer) {
        updateOnboarding((prev) => ({
          ...prev,
          tasks_done: { ...prev.tasks_done, opened_drawer: true },
        }));
      }
    }).then((fn) => {
      unlistenVis = fn;
    });

    return () => {
      mounted = false;
      unlistenOnboard?.();
      unlistenVis?.();
      if (stage2BannerTimerRef.current !== null) {
        window.clearTimeout(stage2BannerTimerRef.current);
      }
    };
  }, [updateOnboarding]);

  // Hydrate persisted drawer skin & box events on mount
  useEffect(() => {
    void ipcGetDrawerSkin()
      .then((skin) => {
        const normalized = normalizeDrawerSkin(skin);
        setDrawerSkin(normalized);
        cacheDrawerSkin(normalized);
      })
      .catch(() => {});

    let unlistenBoxes: (() => void) | null = null;
    void onTauriEvent("sidetray://boxes-changed", () => {
      void hydrateFromBackend();
    }).then((fn) => {
      unlistenBoxes = fn;
    });
    return () => {
      unlistenBoxes?.();
    };
  }, [hydrateFromBackend]);

  // Stage 1 interactive drop detection & Stage 2 contextual on-demand hints
  useEffect(() => {
    if (!onboardingReady) return;
    if (knownCardIdsRef.current === null) {
      knownCardIdsRef.current = new Set(cards.map((c) => c.id));
      return;
    }

    const prevIds = knownCardIdsRef.current;
    const added = cards.filter((c) => !prevIds.has(c.id));
    knownCardIdsRef.current = new Set(cards.map((c) => c.id));
    if (added.length === 0) return;

    const cur = onboardingRef.current;
    const addedFileOrImg = added.some(
      (c) => c.payload.type === "drop_file" || c.payload.type === "pin_image",
    );
    const addedWindow = added.some((c) => c.payload.type === "window");
    const addedWebImage = added.some(
      (c) =>
        c.payload.type === "pin_image" &&
        Boolean(c.payload.source_url || c.payload.source_page),
    );

    if (addedFileOrImg && !cur.stage1_skipped && cur.stage1_step === "drop_item") {
      updateOnboarding((prev) => ({
        ...prev,
        stage1_step: "complete",
        tasks_done: {
          ...prev.tasks_done,
          dropped_item: true,
          dragged_web_image: prev.tasks_done.dragged_web_image || addedWebImage,
        },
      }));
      return;
    }

    if (addedWindow && !cur.tips_seen.window_stash_anim) {
      showStage2Banner("窗口已收纳！将卡片拖出抽屉边缘或双击即可原位重放", 3800);
      updateOnboarding((prev) => ({
        ...prev,
        tips_seen: { ...prev.tips_seen, window_stash_anim: true },
        tasks_done: { ...prev.tasks_done, stashed_window: true },
      }));
    } else if (addedWindow && !cur.tasks_done.stashed_window) {
      updateOnboarding((prev) => ({
        ...prev,
        tasks_done: { ...prev.tasks_done, stashed_window: true },
      }));
    }

    if (addedWebImage && !cur.tips_seen.web_image_hint) {
      showStage2Banner(
        "已识别网页图片！支持直接拖入图片/SVG 或 Ctrl+V 粘贴，双击按原比例贴到桌面",
        4200,
      );
      updateOnboarding((prev) => ({
        ...prev,
        tips_seen: { ...prev.tips_seen, web_image_hint: true },
        tasks_done: {
          ...prev.tasks_done,
          dropped_item: true,
          dragged_web_image: true,
        },
      }));
    } else if (addedFileOrImg && !cur.tasks_done.dropped_item) {
      updateOnboarding((prev) => ({
        ...prev,
        tasks_done: { ...prev.tasks_done, dropped_item: true },
      }));
    }
  }, [cards, onboardingReady, showStage2Banner, updateOnboarding]);

  const handleStartReopenPractice = useCallback(() => {
    setWaitingForReopen(true);
    void ipcCloseDrawer();
  }, []);

  const handleAdvanceOnboarding = useCallback(
    (next: Stage1Step) => {
      setWaitingForReopen(false);
      updateOnboarding((prev) => ({
        ...prev,
        stage1_step: next,
        tasks_done:
          next === "drop_item"
            ? { ...prev.tasks_done, opened_drawer: true }
            : prev.tasks_done,
      }));
    },
    [updateOnboarding],
  );

  const handleSkipOnboarding = useCallback(() => {
    setWaitingForReopen(false);
    updateOnboarding((prev) => ({
      ...prev,
      stage1_skipped: true,
      stage1_step: "done",
    }));
  }, [updateOnboarding]);

  const handleFinishOnboarding = useCallback(() => {
    setWaitingForReopen(false);
    updateOnboarding((prev) => ({
      ...prev,
      stage1_skipped: false,
      stage1_step: "done",
    }));
  }, [updateOnboarding]);

  const handleReplayOnboarding = useCallback(() => {
    setSettingsOpen(false);
    setHelpOpen(false);
    setWaitingForReopen(false);
    updateOnboarding((prev) => ({
      ...prev,
      stage1_skipped: false,
      stage1_step: "welcome",
    }));
  }, [updateOnboarding]);

  const handleOpenSettings = useCallback(() => {
    const unseen = CURRENT_HOTSPOTS.filter(
      (h) => !onboardingRef.current.hotspots_seen.includes(h.id),
    );
    if (unseen.length > 0) {
      updateOnboarding((prev) => ({
        ...prev,
        hotspots_seen: Array.from(
          new Set([...prev.hotspots_seen, ...unseen.map((h) => h.id)]),
        ),
      }));
    }
    setSettingsOpen(true);
  }, [updateOnboarding]);

  const hasUnseenSettingsHotspot =
    onboardingReady &&
    CURRENT_HOTSPOTS.some(
      (h) => h.target === "settings" && !onboarding.hotspots_seen.includes(h.id),
    );

  const refreshMissing = useCallback(() => {
    if (missingTimerRef.current !== null) {
      window.clearTimeout(missingTimerRef.current);
    }
    missingTimerRef.current = window.setTimeout(() => {
      missingTimerRef.current = null;
      void ipcCheckMissingFileLinks().then((ids) => {
        setMissingFileIds(new Set(ids));
      });
    }, 400);
  }, []);

  useEffect(() => {
    void hydrateFromBackend();
    refreshMissing();
    void ipcGetRuntimeInfo().then((info) => {
      setSide(info.side);
      setDataRoot(info.data_root);
    });
    void ipcGetShortcuts().then((cfg) => setShortcuts(cfg));
    void ipcGetEcoSettings().then((eco) => setEcoSettings(eco));
    void ipcGetAutoStart().then((enabled) => setAutoStartEnabled(enabled));
    void ipcGetAutoOpenOnStash().then((enabled) => setAutoOpenOnStash(enabled));

    // Auto-rollover at local midnight so yesterday's notes/screenshots naturally archive
    const midnightTimer = window.setInterval(() => {
      const nextToday = getTodayDateKey();
      setTodayKey((prev) => (prev === nextToday ? prev : nextToday));
    }, 60_000);

    let unlisteners: Array<() => void> = [];
    void Promise.all([
      onTauriEvent<DrawerCard>("sidetray://card-stashed", (card) => {
        receiveStashedCard(card);
        if (card.box_id) {
          const boxName = useDrawerStore
            .getState()
            .boxes.find((b) => b.id === card.box_id)?.name;
          if (boxName) {
            setCopyToast(`已自动归回盒子「${boxName}」`);
            if (copyToastTimerRef.current !== null) {
              window.clearTimeout(copyToastTimerRef.current);
            }
            copyToastTimerRef.current = window.setTimeout(() => {
              copyToastTimerRef.current = null;
              setCopyToast(null);
            }, 2000);
          }
        }
      }),
      onTauriEvent<EdgeSide>("sidetray://dock-side-changed", (nextSide) => {
        setSide(nextSide);
      }),
      onTauriEvent<boolean>("sidetray://silent-changed", (silent) => {
        setSilent(silent);
      }),
      onTauriEvent<ShortcutConfig>("sidetray://shortcuts-changed", (cfg) => {
        setShortcuts(cfg);
      }),
      onTauriEvent<string>("sidetray://data-root-changed", (nextRoot) => {
        setDataRoot(nextRoot);
      }),
      onTauriEvent<void>("sidetray://windows-restored-all", () => {
        void hydrateFromBackend();
      }),
      onTauriEvent<void>("sidetray://cards-changed", () => {
        void hydrateFromBackend();
        refreshMissing();
      }),
      onTauriEvent<boolean>("sidetray://drawer-visibility", (visible) => {
        if (visible) {
          refreshMissing();
        }
      }),
      onTauriEvent<boolean>("sidetray://drawer-peek", (peeking) => {
        setIsPeeking(peeking);
      }),
      onTauriEvent<boolean>("sidetray://drawer-native-hover", (hovered) => {
        setIsDragOver(hovered);
      }),
    ]).then((fns) => {
      unlisteners = fns;
    });

    // Native Tauri file drag-and-drop (gets real absolute paths when OS allows drop)
    let unlistenDrop: (() => void) | null = null;
    if (isTauriRuntime()) {
      void getCurrentWebview()
        .onDragDropEvent((event) => {
          if (event.payload.type === "enter" || event.payload.type === "over") {
            setIsDragOver(true);
          } else if (event.payload.type === "leave") {
            setIsDragOver(false);
          } else if (event.payload.type === "drop") {
            setIsDragOver(false);
            if (event.payload.paths.length > 0) {
              void ipcAddFileLinks(event.payload.paths).then(() =>
                hydrateFromBackend(),
              );
            }
          }
        })
        .then((fn) => {
          unlistenDrop = fn;
        });
    }

    // Ctrl+V paste copied files from Windows Explorer directly into drawer;
    // Ctrl+C copy selected / hovered / topmost screenshot card image directly to clipboard
    const handleClipboardKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;

      if (key === "c") {
        const selectedText = window.getSelection()?.toString() ?? "";
        if (selectedText.length > 0) return;

        const drawerList = cardsRef.current.filter(
          (c) =>
            c.location === "drawer" &&
            (c.payload.type === "pin_image" || c.payload.type === "window"),
        );
        if (drawerList.length === 0) return;

        const preferredId =
          selectedCardIdRef.current ?? hoveredCardIdRef.current;
        let target = preferredId
          ? drawerList.find((c) => c.id === preferredId)
          : undefined;
        if (!target) {
          target = [...drawerList].sort((a, b) => b.z_index - a.z_index)[0];
        }
        if (target) {
          e.preventDefault();
          void ipcCopyCardImageToClipboard(target.id).then(() => {
            setCopyToast("已复制图片到剪贴板");
            if (copyToastTimerRef.current !== null) {
              window.clearTimeout(copyToastTimerRef.current);
            }
            copyToastTimerRef.current = window.setTimeout(() => {
              copyToastTimerRef.current = null;
              setCopyToast(null);
            }, 1500);
          });
        }
      }
    };
    window.addEventListener("keydown", handleClipboardKey);

    return () => {
      window.clearInterval(midnightTimer);
      if (missingTimerRef.current !== null) {
        window.clearTimeout(missingTimerRef.current);
        missingTimerRef.current = null;
      }
      unlisteners.forEach((fn) => fn());
      unlistenDrop?.();
      window.removeEventListener("keydown", handleClipboardKey);
      if (copyToastTimerRef.current !== null) {
        window.clearTimeout(copyToastTimerRef.current);
      }
    };
  }, [
    hydrateFromBackend,
    receiveStashedCard,
    refreshMissing,
    setSide,
    setSilent,
  ]);

  // Record custom global shortcut when user clicks a shortcut button in Settings
  useEffect(() => {
    if (!recordingKey) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape") {
        setRecordingKey(null);
        void ipcSetShortcutsPaused(false);
        return;
      }

      const combo = formatShortcutFromKeyEvent(e);
      if (!combo) return;

      const nextCfg: ShortcutConfig = { ...shortcuts, [recordingKey]: combo };
      setRecordingKey(null);
      void ipcUpdateShortcuts(nextCfg)
        .then((saved) => {
          setShortcuts(saved);
          setShortcutFeedback({ type: "ok", text: `已保存快捷键 ${combo}` });
        })
        .catch((err) => {
          setShortcutFeedback({ type: "err", text: String(err) });
          void ipcSetShortcutsPaused(false);
        });
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [recordingKey, shortcuts]);

  const handleSettingsOpenChange = (open: boolean) => {
    setSettingsOpen(open);
    if (!open) {
      if (recordingKey) {
        setRecordingKey(null);
        void ipcSetShortcutsPaused(false);
      }
      setShortcutFeedback(null);
      setStorageFeedback(null);
    } else {
      void ipcGetShortcuts().then((cfg) => setShortcuts(cfg));
      void ipcGetEcoSettings().then((eco) => setEcoSettings(eco));
      void ipcGetRuntimeInfo().then((info) => setDataRoot(info.data_root));
    }
  };

  const handleChangeDataDir = async () => {
    if (migratingData) return;
    setStorageFeedback(null);
    setMigratingData(true);
    try {
      const next = await ipcPickAndMigrateDataDir();
      if (next) {
        setDataRoot(next);
        setStorageFeedback({
          type: "ok",
          text: "配置与数据已完整迁移至新目录并生效",
        });
      }
    } catch (err) {
      setStorageFeedback({ type: "err", text: String(err) });
    } finally {
      setMigratingData(false);
    }
  };

  const handleResetDataDir = async () => {
    if (migratingData) return;
    setStorageFeedback(null);
    setMigratingData(true);
    try {
      const next = await ipcResetDataDir();
      setDataRoot(next);
      setStorageFeedback({
        type: "ok",
        text: "已恢复默认存储目录并同步数据",
      });
    } catch (err) {
      setStorageFeedback({ type: "err", text: String(err) });
    } finally {
      setMigratingData(false);
    }
  };

  const handleStartRecordShortcut = (key: ShortcutActionKey) => {
    setShortcutFeedback(null);
    if (recordingKey === key) {
      setRecordingKey(null);
      void ipcSetShortcutsPaused(false);
      return;
    }
    setRecordingKey(key);
    void ipcSetShortcutsPaused(true);
  };

  const handleResetShortcuts = () => {
    setRecordingKey(null);
    void ipcResetShortcuts()
      .then((saved) => {
        setShortcuts(saved);
        setShortcutFeedback({ type: "ok", text: "已恢复默认快捷键" });
      })
      .catch((err) => {
        setShortcutFeedback({ type: "err", text: String(err) });
      });
  };

  const showCopyToast = useCallback((msg: string) => {
    setCopyToast(msg);
    if (copyToastTimerRef.current !== null) {
      window.clearTimeout(copyToastTimerRef.current);
    }
    copyToastTimerRef.current = window.setTimeout(() => {
      copyToastTimerRef.current = null;
      setCopyToast(null);
    }, 2000);
  }, []);

  const handleToggleBgEco = async () => {
    const next = !ecoSettings.enabled;
    try {
      const updated = await ipcSetBgEcoEnabled(next);
      setEcoSettings(updated);
      showCopyToast(
        updated.enabled
          ? "已常开收纳后后台温和节能"
          : "已常闭后台节能，并恢复已收纳软件调度",
      );
    } catch (err) {
      showCopyToast(`切换失败：${String(err)}`);
    }
  };

  const handleToggleAutoStart = async () => {
    if (autoStartBusy) return;
    setAutoStartBusy(true);
    try {
      const updated = await ipcSetAutoStart(!autoStartEnabled);
      setAutoStartEnabled(updated);
      showCopyToast(updated ? "已开启开机自动启动" : "已关闭开机自动启动");
    } catch (err) {
      showCopyToast(String(err));
    } finally {
      setAutoStartBusy(false);
    }
  };

  const handlePurgeMissingFiles = async () => {
    try {
      const removed = await ipcPurgeMissingFileLinks();
      showCopyToast(`已清理 ${removed} 个失效快捷方式`);
      await hydrateFromBackend();
      refreshMissing();
    } catch (err) {
      showCopyToast(String(err));
    }
  };

  const handleToggleAutoOpenOnStash = async () => {
    try {
      const updated = await ipcSetAutoOpenOnStash(!autoOpenOnStash);
      setAutoOpenOnStash(updated);
      showCopyToast(
        updated ? "收纳窗口后将自动打开抽屉" : "收纳窗口后保持静默不自动弹抽屉",
      );
    } catch (err) {
      showCopyToast(String(err));
    }
  };

  const handleToggleExeEcoExempt = useCallback(
    async (exePath: string, exempt: boolean) => {
      try {
        const updated = await ipcToggleExeEcoExempt(exePath, exempt);
        setEcoSettings(updated);
        showCopyToast(
          exempt
            ? "已将该软件设为保持后台全速（免节能）"
            : "已恢复允许该软件后台温和节能",
        );
      } catch (err) {
        showCopyToast(`设置失败：${String(err)}`);
      }
    },
    [showCopyToast],
  );

  const handleTrimWorkingSet = useCallback(
    async (card: DrawerCard) => {
      if (card.payload.type !== "window") return;
      try {
        await ipcTrimWindowWorkingSet(card.payload.identity);
        showCopyToast(`已尝试释放「${card.title}」闲置工作集内存`);
      } catch (err) {
        showCopyToast(String(err));
      }
    },
    [showCopyToast],
  );

  const handleCloseWindowCard = useCallback(
    async (card: DrawerCard) => {
      if (card.payload.type !== "window") return;
      try {
        const closed = await ipcCloseWindowCard(card.id, card.payload.identity);
        await hydrateFromBackend();
        showCopyToast(
          closed
            ? `已关闭「${card.title}」并清理卡片`
            : `已向「${card.title}」发送关闭指令并移出抽屉`,
        );
      } catch (err) {
        showCopyToast(`关闭失败：${String(err)}`);
      }
    },
    [hydrateFromBackend, showCopyToast],
  );

  const drawerCards = cards.filter(
    (c) => c.location === "drawer" && !c.box_id,
  );

  const clearMergeDwell = useCallback(() => {
    if (dwellHoverRef.current !== null) {
      window.clearTimeout(dwellHoverRef.current.timer);
      dwellHoverRef.current = null;
    }
    if (armedMergeRef.current !== null) {
      armedMergeRef.current = null;
      setArmedMergeTarget(null);
    }
  }, []);

  const handleDragOverlapMove = useCallback(
    (draggedCardId: string, clientX: number, clientY: number) => {
      const container = pileRef.current;
      if (!container) return;

      // 1. Check existing Boxes first (higher priority)
      let hit: { kind: "card" | "box"; id: string } | null = null;
      const boxEls = container.querySelectorAll<HTMLElement>("[data-box-id]");
      for (const el of boxEls) {
        const r = el.getBoundingClientRect();
        if (
          clientX >= r.left &&
          clientX <= r.right &&
          clientY >= r.top &&
          clientY <= r.bottom
        ) {
          const bid = el.getAttribute("data-box-id");
          if (bid) {
            hit = { kind: "box", id: bid };
            break;
          }
        }
      }

      // 2. Otherwise check loose cards for card-on-card Box creation
      if (!hit) {
        const cardEls = container.querySelectorAll<HTMLElement>("[data-card-id]");
        let bestZ = -Infinity;
        for (const el of cardEls) {
          const cid = el.getAttribute("data-card-id");
          if (!cid || cid === draggedCardId) continue;
          const r = el.getBoundingClientRect();
          if (
            clientX >= r.left + 8 &&
            clientX <= r.right - 8 &&
            clientY >= r.top + 8 &&
            clientY <= r.bottom - 8
          ) {
            const z = Number(el.style.zIndex || "0");
            if (z >= bestZ) {
              bestZ = z;
              hit = { kind: "card", id: cid };
            }
          }
        }
      }

      if (!hit) {
        clearMergeDwell();
        return;
      }

      // Already armed on this exact target
      if (
        armedMergeRef.current &&
        armedMergeRef.current.kind === hit.kind &&
        armedMergeRef.current.id === hit.id
      ) {
        return;
      }

      // Already counting dwell on this exact target
      if (
        dwellHoverRef.current &&
        dwellHoverRef.current.kind === hit.kind &&
        dwellHoverRef.current.id === hit.id
      ) {
        return;
      }

      // Switching target: reset dwell timer
      clearMergeDwell();
      const target = hit;
      const dwellMs = target.kind === "box" ? 360 : 520;
      const timer = window.setTimeout(() => {
        dwellHoverRef.current = null;
        armedMergeRef.current = target;
        setArmedMergeTarget(target);
      }, dwellMs);
      dwellHoverRef.current = { ...target, timer };
    },
    [clearMergeDwell],
  );

  const handleDragOverlapDrop = useCallback(
    (draggedCardId: string): boolean => {
      const armed = armedMergeRef.current;
      clearMergeDwell();
      if (!armed) return false;

      if (armed.kind === "box") {
        void addCardsToBox([draggedCardId], armed.id).then(() => {
          const boxName =
            useDrawerStore.getState().boxes.find((b) => b.id === armed.id)?.name ??
            "盒子";
          showCopyToast(`已放入「${boxName}」`);
        });
        return true;
      }

      // Card-on-card merge -> create a new Box at the target card's position
      const targetCard = useDrawerStore
        .getState()
        .cards.find((c) => c.id === armed.id);
      if (!targetCard) return false;
      const px = Math.max(12, Math.round(targetCard.pile_x));
      const py = Math.max(12, Math.round(targetCard.pile_y));
      void createBoxFromCards([targetCard.id, draggedCardId], px, py, "新建盒子").then(
        () => {
          showCopyToast("已自动创建新盒子（单击打开，双击可改名）");
        },
      );
      return true;
    },
    [addCardsToBox, clearMergeDwell, createBoxFromCards, showCopyToast],
  );

  const handleRestoreBoxWindows = useCallback(
    async (boxId: string) => {
      try {
        const count = await ipcRestoreBoxWindows(boxId);
        await hydrateFromBackend();
        showCopyToast(
          count > 0
            ? `已一键恢复盒内 ${count} 个软件窗口`
            : "该盒子内没有需要恢复的软件窗口",
        );
      } catch (err) {
        showCopyToast(`恢复失败：${String(err)}`);
      }
    },
    [hydrateFromBackend, showCopyToast],
  );

  const handleQuickOpenBoxItem = useCallback(
    (card: DrawerCard) => {
      if (card.payload.type === "window") {
        void restoreWindow(card.id);
      } else if (card.payload.type === "drop_file") {
        void ipcOpenFileLink(card.payload.file_path);
      } else if (card.payload.type === "drop_text" && card.payload.is_url) {
        void ipcOpenWebUrl(card.payload.content).catch((err) =>
          showCopyToast(String(err)),
        );
      } else if (
        card.payload.type === "pin_note" ||
        card.payload.type === "pin_image"
      ) {
        togglePinToDesktop(card.id);
      }
    },
    [restoreWindow, showCopyToast, togglePinToDesktop],
  );

  const handleDissolveBox = useCallback(
    (boxId: string) => {
      void dissolveBox(boxId).then(() => {
        if (openBoxId === boxId) setOpenBoxId(null);
        showCopyToast("已解散盒子，内容已安全放回抽屉");
      });
    },
    [dissolveBox, openBoxId, showCopyToast],
  );

  const handleRemoveCardFromBox = useCallback(
    (cardId: string, dropX?: number, dropY?: number) => {
      const box = boxes.find((b) => b.id === openBoxId);
      const finalX = dropX ?? (box ? box.pile_x + 24 : 36);
      const finalY = dropY ?? (box ? box.pile_y + 24 : 36);
      void removeCardFromBox(cardId, finalX, finalY).then(() => {
        showCopyToast("已移出盒子放回抽屉");
      });
    },
    [boxes, openBoxId, removeCardFromBox, showCopyToast],
  );

  const matchesDateFilter = (c: DrawerCard): boolean => {
    const isDatedCard =
      c.payload.type === "pin_note" || c.payload.type === "pin_image";
    if (dateFilter === "today") {
      // Default daily view: notes & screenshots only show today's; live windows & file shortcuts stay visible
      if (!isDatedCard) return true;
      return toLocalDateKey(c.created_at) === todayKey;
    }
    // Historical date view: inspect notes & screenshots created on that specific day
    if (!isDatedCard) return false;
    return toLocalDateKey(c.created_at) === dateFilter;
  };

  const dateScopedCards = drawerCards.filter(matchesDateFilter);

  const matchesFilter = (c: DrawerCard, f: DrawerFilter): boolean => {
    if (f === "all") return true;
    if (f === "window") return c.kind === "window";
    if (f === "note") return c.payload.type === "pin_note";
    if (f === "image") return c.payload.type === "pin_image";
    if (f === "drop") {
      return c.payload.type === "drop_file" || c.payload.type === "drop_text";
    }
    return true;
  };

  const visibleCards = dateScopedCards.filter((c) =>
    matchesFilter(c, activeFilter),
  );

  const filterCounts: Record<DrawerFilter, number> = {
    all: dateScopedCards.length,
    window: dateScopedCards.filter((c) => matchesFilter(c, "window")).length,
    note: dateScopedCards.filter((c) => matchesFilter(c, "note")).length,
    image: dateScopedCards.filter((c) => matchesFilter(c, "image")).length,
    drop: dateScopedCards.filter((c) => matchesFilter(c, "drop")).length,
  };

  const handleToggleCategoryMenu = () => {
    setDateMenuOpen(false);
    setCategoryMenuOpen((open) => !open);
  };

  const handleToggleDateMenu = () => {
    setCategoryMenuOpen(false);
    setDateMenuOpen((open) => !open);
  };

  const handleSelectDateFilter = (next: DateFilterMode) => {
    setDateFilter(next);
    if (next !== "today" && (activeFilter === "window" || activeFilter === "drop")) {
      setActiveFilter("all");
    }
  };

  const handleSelectFilter = (next: DrawerFilter) => {
    setActiveFilter(next);
    setCategoryMenuOpen(false);
  };

  const handleImportFileLinks = async () => {
    setNoteOpen(false);
    const added = await ipcPickAndAddFileLinks();
    if (added.length > 0) {
      void hydrateFromBackend();
    }
  };

  const handleSelectDrawerSkin = useCallback(
    async (skin: DrawerSkinId) => {
      setDrawerSkin(skin);
      cacheDrawerSkin(skin);
      try {
        const saved = await ipcSetDrawerSkin(skin);
        const normalized = normalizeDrawerSkin(saved);
        setDrawerSkin(normalized);
        cacheDrawerSkin(normalized);
        const meta = DRAWER_SKINS.find((s) => s.id === normalized);
        if (meta) {
          showCopyToast(`已切换抽屉皮肤：${meta.name}`);
        }
      } catch (err) {
        showCopyToast(`保存皮肤失败：${String(err)}`);
      }
    },
    [showCopyToast],
  );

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
      "default",
      noteTargetBoxId,
    );
    if (!noteTargetBoxId && dateFilter !== "today") {
      setDateFilter("today");
    }
    setDraftTitle("");
    setDraftContent("");
    setNoteTargetBoxId(null);
    setNoteOpen(false);
  };

  const handleReleaseToDesktop = useCallback(
    (card: DrawerCard) => {
      if (card.kind === "window") {
        void restoreWindow(card.id);
      } else if (
        card.payload.type === "pin_note" ||
        card.payload.type === "pin_image"
      ) {
        togglePinToDesktop(card.id);
      }
    },
    [restoreWindow, togglePinToDesktop],
  );

  const handleExportNote = useCallback(
    (card: DrawerCard, format: "md" | "txt") => {
      if (card.payload.type !== "pin_note") return;
      void ipcExportNoteFile(card.title, card.payload.content, format);
    },
    [],
  );

  const handleCopyCardImage = useCallback(
    (cardId: string) => {
      void ipcCopyCardImageToClipboard(cardId)
        .then(() => {
          showCopyToast("已复制图片到剪贴板");
        })
        .catch((err) => {
          showCopyToast(String(err));
        });
    },
    [showCopyToast],
  );

  const handleCardDragStateChange = useCallback(
    (dragging: boolean, edge: boolean) => {
      setNearReleaseEdge(edge);
      if (!dragging) {
        clearMergeDwell();
      }
      void ipcSetCardDragging(dragging);
    },
    [clearMergeDwell],
  );

  useEffect(() => {
    selectedCardIdsRef.current = selectedCardIds;
  }, [selectedCardIds]);

  // Clear multi-selection on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selectedCardIdsRef.current.length > 0) {
        setSelectedCardIds([]);
        selectedCardIdRef.current = null;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSelectCard = useCallback(
    (id: string, opts?: { ctrlKey?: boolean }) => {
      if (opts?.ctrlKey) {
        setSelectedCardIds((prev) => {
          const base =
            prev.length === 0 &&
            selectedCardIdRef.current &&
            selectedCardIdRef.current !== id
              ? [selectedCardIdRef.current]
              : prev;
          const exists = base.includes(id);
          const next = exists ? base.filter((x) => x !== id) : [...base, id];
          selectedCardIdRef.current = next[next.length - 1] ?? null;
          return next;
        });
        return;
      }
      selectedCardIdRef.current = id;
      setSelectedCardIds((prev) => {
        // Keep existing multi-selection when clicking/dragging/right-clicking a member of the group
        if (prev.length > 1 && prev.includes(id)) {
          return prev;
        }
        return [id];
      });
    },
    [],
  );

  const handleBatchDragMove = useCallback((dx: number, dy: number) => {
    setBatchDragDelta({ dx, dy });
  }, []);

  const handleBatchDragCommit = useCallback(
    (dx: number, dy: number) => {
      setBatchDragDelta(null);
      const ids = selectedCardIdsRef.current;
      if (ids.length <= 1 || (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)) return;
      const currentCards = useDrawerStore.getState().cards;
      const idSet = new Set(ids);
      for (const c of currentCards) {
        if (!idSet.has(c.id)) continue;
        moveCardInPile(c.id, c.pile_x + dx, Math.max(8, c.pile_y + dy), true);
      }
    },
    [moveCardInPile],
  );

  const handleBatchReleaseToDesktop = useCallback(() => {
    const ids = [...selectedCardIdsRef.current];
    if (ids.length === 0) return;
    const currentCards = useDrawerStore.getState().cards;
    const idSet = new Set(ids);
    let released = 0;
    for (const c of currentCards) {
      if (!idSet.has(c.id)) continue;
      if (c.kind === "window") {
        void restoreWindow(c.id);
        released += 1;
      } else if (
        c.payload.type === "pin_note" ||
        (c.payload.type === "pin_image" &&
          (c.payload.status ?? "ready") === "ready" &&
          Boolean(c.payload.blob_hash))
      ) {
        void togglePinToDesktop(c.id);
        released += 1;
      }
    }
    setSelectedCardIds([]);
    selectedCardIdRef.current = null;
    if (released > 0) {
      showCopyToast(`已将 ${released} 项放置到桌面`);
    } else {
      showCopyToast("所选卡片中没有可放置到桌面的项目");
    }
  }, [restoreWindow, showCopyToast, togglePinToDesktop]);

  const handleBatchRemove = useCallback(() => {
    const ids = [...selectedCardIdsRef.current];
    if (ids.length === 0) return;
    const currentCards = useDrawerStore.getState().cards;
    const idSet = new Set(ids);
    const windowCardsToClose: DrawerCard[] = [];
    for (const c of currentCards) {
      if (!idSet.has(c.id)) continue;
      if (c.payload.type === "window") {
        windowCardsToClose.push(c);
      } else {
        removeCard(c.id);
      }
    }
    if (windowCardsToClose.length > 0) {
      void Promise.all(
        windowCardsToClose.map((c) =>
          c.payload.type === "window"
            ? ipcCloseWindowCard(c.id, c.payload.identity).catch(() => false)
            : Promise.resolve(false),
        ),
      ).then(() => hydrateFromBackend());
    }
    setSelectedCardIds([]);
    selectedCardIdRef.current = null;
    showCopyToast(`已批量删除 ${ids.length} 张卡片`);
  }, [hydrateFromBackend, removeCard, showCopyToast]);

  const handleHoverCard = useCallback((id: string | null) => {
    hoveredCardIdRef.current = id;
  }, []);

  // Universal Ctrl+V paste into drawer:
  // 1) Native Windows clipboard PNG/CF_DIB image (guarantees WeChat/browser copied images stay real images)
  // 2) HTML5 DataTransfer (web images / URLs / text snippets)
  // 3) Native Explorer CF_HDROP copied local files
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea" || active?.isContentEditable) {
        return;
      }

      // Snapshot clipboardData synchronously BEFORE any await (Chromium clears it after event turn)
      const clipSnap = snapshotDataTransfer(e.clipboardData);

      // 1. Always check native Windows clipboard bitmap/PNG first so copied images never degrade to URL cards
      try {
        const nativeImg = await ipcPasteClipboardImage();
        if (nativeImg) {
          showCopyToast("已粘贴图片到抽屉");
          void hydrateFromBackend();
          return;
        }
      } catch {
        // Fall through to HTML5 / file paste
      }

      const adapted = await sniffDataTransferSnapshot(clipSnap);
      if (adapted) {
        try {
          const msg = await ingestAdaptedItem(adapted, (title, content) =>
            addQuickNote(title, content),
          );
          showCopyToast(msg);
          void hydrateFromBackend();
        } catch (err) {
          showCopyToast(String(err));
        }
        return;
      }

      const added = await ipcPasteClipboardFiles();
      if (added.length > 0) {
        showCopyToast(`已粘贴 ${added.length} 个文件到抽屉`);
        void hydrateFromBackend();
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addQuickNote, hydrateFromBackend, showCopyToast]);

  const handleOutboundDrag = useCallback(
    (card: DrawerCard) => {
      void ipcStartCardOutboundDrag(card.id)
        .then((dropped) => {
          if (dropped) {
            showCopyToast("已拖出到外部应用");
          }
        })
        .catch((err) => showCopyToast(String(err)));
    },
    [showCopyToast],
  );

  const handleOpenFile = useCallback((path: string) => {
    void ipcOpenFileLink(path);
  }, []);

  const handleOpenUrl = useCallback(
    (url: string) => {
      void ipcOpenWebUrl(url).catch((err) => showCopyToast(String(err)));
    },
    [showCopyToast],
  );

  const handleRetryImageDownload = useCallback(
    (cardId: string) => {
      void ipcRetryImageDownload(cardId).catch((err) =>
        showCopyToast(String(err)),
      );
    },
    [showCopyToast],
  );

  const handleCancelImageDownload = useCallback(
    (cardId: string) => {
      void ipcCancelImageDownload(cardId).catch((err) =>
        showCopyToast(String(err)),
      );
    },
    [showCopyToast],
  );

  const handleRevealFile = useCallback((path: string) => {
    void ipcRevealFileLink(path);
  }, []);

  const handleToggleEcoExemptCb = useCallback(
    (exePath: string, exempt: boolean) => {
      void handleToggleExeEcoExempt(exePath, exempt);
    },
    [handleToggleExeEcoExempt],
  );

  const handleTrimWorkingSetCb = useCallback(
    (target: DrawerCard) => {
      void handleTrimWorkingSet(target);
    },
    [handleTrimWorkingSet],
  );

  const handleCloseWindowCardCb = useCallback(
    (target: DrawerCard) => {
      void handleCloseWindowCard(target);
    },
    [handleCloseWindowCard],
  );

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
    if (selectedCardIdsRef.current.length > 0) {
      setSelectedCardIds([]);
      selectedCardIdRef.current = null;
    }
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
          void (async () => {
            const adapted = await sniffDataTransfer(e.dataTransfer);
            if (adapted) {
              try {
                const msg = await ingestAdaptedItem(adapted, (title, content) =>
                  addQuickNote(title, content),
                );
                showCopyToast(msg);
                void hydrateFromBackend();
              } catch (err) {
                showCopyToast(String(err));
              }
              return;
            }
            const dropped = Array.from(e.dataTransfer.files).map((f) => ({
              name: f.name,
              path: f.name,
            }));
            if (dropped.length > 0) addDroppedFiles(dropped);
          })();
        }}
        data-drawer-skin={drawerSkin}
        className={`relative flex h-full w-full bg-transparent select-none ${
          isPullingKnob ? "cursor-grabbing" : ""
        }`}
      >
        {/* 1. Exterior Signature Physical Pull Handle protruding OUTSIDE the cabinet front faceplate */}
        <div
          className={`pointer-events-none relative flex w-7 shrink-0 items-center bg-transparent ${
            isRight ? "order-1 justify-end" : "order-3 justify-start"
          }`}
        >
          <DrawerPullHandle
            skin={drawerSkin}
            isRight={isRight}
            isPulling={isPullingKnob}
            nearEdge={nearReleaseEdge}
            onPointerDown={handleKnobPointerDown}
            onPointerMove={handleKnobPointerMove}
            onPointerUp={handleKnobPointerUp}
          />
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
            {/* Top Solid Drawer Side Wall */}
            <div className="real-wood-wall-top relative h-4 w-full shrink-0">
              <span className="drawer-screw absolute top-1 left-4 h-1.5 w-1.5 rounded-full shadow-inner" />
              <span className="drawer-screw absolute top-1 left-8 h-1.5 w-1.5 rounded-full shadow-inner" />
            </div>

            {/* Birch Plywood Interior Floor */}
            <main
              ref={pileRef}
              onPointerDown={(e) => {
                if (categoryMenuOpen) setCategoryMenuOpen(false);
                if (dateMenuOpen) setDateMenuOpen(false);
                handleFloorPointerDown(e);
              }}
              onPointerMove={handleFloorPointerMove}
              onPointerUp={handleFloorPointerUp}
              onPointerCancel={handleFloorPointerUp}
              className={`real-wood-floor relative flex-1 overflow-hidden ${
                isFloorSwiping ? "cursor-grabbing" : ""
              }`}
            >
              {(nearReleaseEdge || isPeeking) && (
                <div
                  className={`pointer-events-none absolute inset-y-0 z-[9990] w-8 ${
                    isRight
                      ? "left-0 bg-gradient-to-r from-amber-700/35 to-transparent"
                      : "right-0 bg-gradient-to-l from-amber-700/35 to-transparent"
                  }`}
                />
              )}

              {copyToast && (
                <div className="pointer-events-none absolute top-3 left-1/2 z-[9999] -translate-x-1/2 rounded-full bg-stone-900/86 px-3 py-1 text-[11px] font-medium text-amber-50 shadow-lg backdrop-blur-xs">
                  {copyToast}
                </div>
              )}

              {stage2Banner && !copyToast && (
                <div className="pointer-events-none absolute top-3 left-1/2 z-[9998] flex max-w-[88%] -translate-x-1/2 animate-bounce items-center gap-1.5 rounded-full border border-amber-400/60 bg-stone-900/90 px-3.5 py-1.5 text-[11px] font-medium text-amber-100 shadow-lg backdrop-blur-xs">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span className="truncate">{stage2Banner}</span>
                </div>
              )}

              {onboardingReady && (
                <OnboardingOverlay
                  state={onboarding}
                  side={side}
                  shortcuts={shortcuts}
                  waitingForReopen={waitingForReopen}
                  onStartReopenPractice={handleStartReopenPractice}
                  onAdvanceStep={handleAdvanceOnboarding}
                  onSkip={handleSkipOnboarding}
                  onFinish={handleFinishOnboarding}
                />
              )}

              {onboardingReady && (
                <OnboardingChecklistPill
                  onboarding={onboarding}
                  onOpenChecklist={() => {
                    setHelpTab("checklist");
                    setHelpOpen(true);
                  }}
                  onDismiss={() =>
                    updateOnboarding((prev) => ({
                      ...prev,
                      checklist_dismissed: true,
                    }))
                  }
                />
              )}

              {dateFilter !== "today" && !copyToast && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute top-3 left-1/2 z-[9994] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#cbb799] bg-[#fdfaf4]/92 px-3 py-1 text-[11px] text-stone-700 shadow-md backdrop-blur-xs"
                >
                  <CalendarDays className="h-3 w-3 text-emerald-700" />
                  <span className="font-medium text-stone-800">
                    {formatDateWithWeekday(dateFilter)}
                  </span>
                  <span className="font-mono text-[10px] text-stone-500">
                    {visibleCards.length}项
                  </span>
                  <button
                    type="button"
                    onClick={() => setDateFilter("today")}
                    className="rounded-full bg-stone-800 px-2 py-0.5 text-[10px] font-medium text-amber-50 transition-colors hover:bg-stone-700"
                  >
                    回今天
                  </button>
                </div>
              )}

              {dateFilter === "today" &&
                boxes.map((box) => (
                  <BoxCard
                    key={box.id}
                    box={box}
                    items={cards.filter(
                      (c) => c.location === "drawer" && c.box_id === box.id,
                    )}
                    isDropTarget={
                      armedMergeTarget?.kind === "box" &&
                      armedMergeTarget.id === box.id
                    }
                    onOpen={(bid) => setOpenBoxId(bid)}
                    onQuickOpenItem={handleQuickOpenBoxItem}
                    onBringToFront={bringBoxToFront}
                    onMove={moveBoxInPile}
                    onRename={(bid, name) => void renameBox(bid, name)}
                    onDissolve={handleDissolveBox}
                    onRestoreWindows={(bid) => void handleRestoreBoxWindows(bid)}
                    onDragStateChange={(d) => void ipcSetCardDragging(d)}
                  />
                ))}

              {visibleCards.map((card) => (
                <PileCard
                  key={card.id}
                  card={card}
                  side={side}
                  containerRef={pileRef}
                  isMergeTarget={
                    armedMergeTarget?.kind === "card" &&
                    armedMergeTarget.id === card.id
                  }
                  onDragOverlapMove={handleDragOverlapMove}
                  onDragOverlapDrop={handleDragOverlapDrop}
                  onBringToFront={bringToFront}
                  onMove={moveCardInPile}
                  onTransform={transformCardInPile}
                  onResizeNote={resizeNoteInPile}
                  onDragStateChange={handleCardDragStateChange}
                  onReleaseToDesktop={handleReleaseToDesktop}
                  onUpdateNote={updateNoteCard}
                  onExportNote={handleExportNote}
                  onCopyImage={handleCopyCardImage}
                  onSelectCard={handleSelectCard}
                  onHoverCard={handleHoverCard}
                  onOpenFile={handleOpenFile}
                  onRevealFile={handleRevealFile}
                  onOpenUrl={handleOpenUrl}
                  onRetryImageDownload={handleRetryImageDownload}
                  onCancelImageDownload={handleCancelImageDownload}
                  onOutboundDrag={handleOutboundDrag}
                  isMissing={missingFileIds.has(card.id)}
                  isExeEcoExempt={
                    card.payload.type === "window" &&
                    ecoSettings.exempt_exes.includes(
                      card.payload.identity.exe_path.trim().toLowerCase(),
                    )
                  }
                  onToggleEcoExempt={handleToggleEcoExemptCb}
                  onTrimWorkingSet={handleTrimWorkingSetCb}
                  onCloseWindow={handleCloseWindowCardCb}
                  isSelected={selectedCardIds.includes(card.id)}
                  selectedCount={selectedCardIds.length}
                  batchDragDelta={
                    selectedCardIds.length > 1 && selectedCardIds.includes(card.id)
                      ? batchDragDelta
                      : null
                  }
                  onBatchDragMove={handleBatchDragMove}
                  onBatchDragCommit={handleBatchDragCommit}
                  onBatchReleaseToDesktop={handleBatchReleaseToDesktop}
                  onBatchRemove={handleBatchRemove}
                  onToggleStar={toggleStar}
                  onRemove={removeCard}
                />
              ))}

              {openBoxId &&
                (() => {
                  const activeBox = boxes.find((b) => b.id === openBoxId);
                  if (!activeBox) return null;
                  return (
                    <BoxOpenModal
                      box={activeBox}
                      items={cards.filter(
                        (c) =>
                          c.location === "drawer" && c.box_id === activeBox.id,
                      )}
                      side={side}
                      floorRef={pileRef}
                      missingFileIds={missingFileIds}
                      exemptExes={ecoSettings.exempt_exes}
                      onClose={() => setOpenBoxId(null)}
                      onTidyBox={(w, h, ids) => tidyPile(w, h, ids, false)}
                      onCreateNoteInBox={(bid) => {
                        setNoteTargetBoxId(bid);
                        setNoteOpen(true);
                      }}
                      onRemoveCardFromBox={handleRemoveCardFromBox}
                      onBringToFront={bringToFront}
                      onMoveCard={moveCardInPile}
                      onTransformCard={transformCardInPile}
                      onResizeNote={resizeNoteInPile}
                      onDragStateChange={handleCardDragStateChange}
                      onReleaseToDesktop={handleReleaseToDesktop}
                      onUpdateNote={updateNoteCard}
                      onExportNote={handleExportNote}
                      onCopyImage={handleCopyCardImage}
                      onSelectCard={handleSelectCard}
                      onHoverCard={handleHoverCard}
                      onOpenFile={handleOpenFile}
                      onRevealFile={handleRevealFile}
                      onOpenUrl={handleOpenUrl}
                      onRetryImageDownload={handleRetryImageDownload}
                      onCancelImageDownload={handleCancelImageDownload}
                      onOutboundDrag={handleOutboundDrag}
                      onToggleEcoExempt={handleToggleEcoExemptCb}
                      onTrimWorkingSet={handleTrimWorkingSetCb}
                      onCloseWindow={handleCloseWindowCardCb}
                      onToggleStar={toggleStar}
                      onRemoveCard={removeCard}
                    />
                  );
                })()}

              {/* 4 Immersive Turned-Oak Elastic Wooden Marbles blending naturally with the drawer */}
              <div className="absolute right-4 bottom-4 z-[9995] flex items-center gap-2.5">
                <div className="relative">
                  {categoryMenuOpen && (
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="absolute bottom-12 left-1/2 z-[9998] flex w-[124px] -translate-x-1/2 flex-col gap-0.5 rounded-xl border border-[#cbb799] bg-[#fdfaf4]/96 p-1.5 shadow-[0_12px_28px_rgba(48,32,14,0.28)] backdrop-blur-sm"
                    >
                      {FILTER_OPTIONS.map((opt) => {
                        const OptIcon = opt.icon;
                        const selected = activeFilter === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => handleSelectFilter(opt.key)}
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
                    label={`单击：展开分类（当前：${FILTER_LABEL[activeFilter]}）`}
                    badge={activeFilter === "all" ? undefined : FILTER_LABEL[activeFilter]}
                    active={activeFilter !== "all" || categoryMenuOpen}
                    onActivate={handleToggleCategoryMenu}
                  >
                    <Layers className="h-3.5 w-3.5" />
                  </ElasticOrb>
                </div>

                <div className="relative">
                  {dateMenuOpen && (
                    <DateHeatmapPopover
                      cards={cards}
                      todayKey={todayKey}
                      dateFilter={dateFilter}
                      onSelectDateFilter={handleSelectDateFilter}
                      onClose={() => setDateMenuOpen(false)}
                    />
                  )}

                  <ElasticOrb
                    label={`单击：按时间热力图查看（当前：${
                      dateFilter === "today" ? "今天" : dateFilter
                    }）`}
                    badge={
                      dateFilter === "today"
                        ? undefined
                        : formatCompactDate(dateFilter)
                    }
                    active={dateFilter !== "today" || dateMenuOpen}
                    onActivate={handleToggleDateMenu}
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                  </ElasticOrb>
                </div>

                <ElasticOrb
                  label="单击：新建便签 / 导入文件"
                  onActivate={() => {
                    setNoteTargetBoxId(null);
                    setNoteOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                </ElasticOrb>

                <ElasticOrb
                  label="单击：整理卡片与盒子（归位到当前可见抽屉范围）"
                  onActivate={() =>
                    tidyPile(
                      pileRef.current?.clientWidth ?? 480,
                      pileRef.current?.clientHeight ?? 680,
                      new Set(visibleCards.map((c) => c.id)),
                      dateFilter === "today",
                    )
                  }
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </ElasticOrb>

                <div className="relative">
                  {hasUnseenSettingsHotspot && (
                    <span
                      title="新功能提示：万物拖放与帮助中心已上线"
                      className="pointer-events-none absolute -top-0.5 -right-0.5 z-20 flex h-2.5 w-2.5"
                    >
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500 ring-1 ring-white" />
                    </span>
                  )}
                  <ElasticOrb
                    label="单击：抽屉设置与帮助"
                    active={isSilent}
                    onActivate={handleOpenSettings}
                  >
                    <Settings className="h-3.5 w-3.5" />
                  </ElasticOrb>
                </div>
              </div>
            </main>

            {/* Bottom Solid Drawer Side Wall */}
            <div className="real-wood-wall-bottom relative h-4 w-full shrink-0">
              <span className="drawer-screw absolute bottom-1 left-4 h-1.5 w-1.5 rounded-full shadow-inner" />
              <span className="drawer-screw absolute bottom-1 left-8 h-1.5 w-1.5 rounded-full shadow-inner" />
            </div>
          </div>
        </div>
      </div>

      {/* Minimal Note Creator Modal */}
      <Dialog.Root
        open={noteOpen}
        onOpenChange={(open) => {
          setNoteOpen(open);
          if (!open) setNoteTargetBoxId(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[10000] bg-stone-950/25" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-[10001] w-[310px] -translate-x-1/2 -translate-y-1/2 rounded-md border border-[#c9b293] bg-[#fdfaf4] p-4 shadow-2xl outline-none">
            <div className="mb-3 flex items-center justify-between">
              <Dialog.Title className="text-sm font-semibold text-stone-800">
                {noteTargetBoxId ? "在盒子内新建永久便签" : "新建便签 / 导入文件"}
              </Dialog.Title>
              <Dialog.Close className="rounded p-1 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>
            {!noteTargetBoxId && (
              <button
                type="button"
                onClick={() => void handleImportFileLinks()}
                className="mb-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#c7b08e] bg-[#f7f0e4] px-3 py-2 text-xs font-medium text-stone-800 transition-colors hover:border-amber-700 hover:bg-[#f0e5d2]"
              >
                <FilePlus2 className="h-3.5 w-3.5 text-amber-800" />
                选择文件 / 快捷方式放入抽屉（或直接 Ctrl+V 粘贴）
              </button>
            )}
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
      <Dialog.Root open={settingsOpen} onOpenChange={handleSettingsOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[10000] bg-stone-950/25" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-[10001] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-md border border-[#c9b293] bg-[#fdfaf4] p-4 shadow-2xl outline-none">
            <div className="mb-3 flex items-center justify-between">
              <Dialog.Title className="text-sm font-semibold text-stone-800">
                抽屉设置
              </Dialog.Title>
              <Dialog.Close className="rounded p-1 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700">
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>

            <div className="note-scroll max-h-[72vh] space-y-3 pr-1 text-xs text-stone-700">
              {/* Stage 3: Onboarding replay & Help Center */}
              <div className="rounded border border-[#e5d8c5] bg-[#faf5ec] p-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                    <BookOpen className="h-3.5 w-3.5 text-amber-800" />
                    新手教程与帮助中心
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={handleReplayOnboarding}
                    className="inline-flex items-center justify-center gap-1 rounded border border-[#d6c2a5] bg-white px-2 py-1.5 text-[11px] font-medium text-stone-800 transition-colors hover:bg-[#f5ede0]"
                  >
                    <RotateCcw className="h-3 w-3 text-amber-800" />
                    重新播放教程
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      setHelpTab("features");
                      setHelpOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded bg-stone-800 px-2 py-1.5 text-[11px] font-medium text-amber-50 transition-colors hover:bg-stone-700"
                  >
                    <BookOpen className="h-3 w-3" />
                    帮助与快捷键
                  </button>
                </div>
              </div>

              {/* Drawer Appearance Skins Switcher (9 skins in a single unified grid, synced to drawer & desktop) */}
              <div className="rounded border border-[#e5d8c5] bg-[#faf5ec] p-2.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                    <Palette className="h-3.5 w-3.5 text-amber-800" />
                    抽屉外观皮肤
                  </span>
                  <span className="text-[10px] text-stone-500">
                    抽屉与桌面贴纸联动
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DRAWER_SKINS.map((skin) => {
                    const active = drawerSkin === skin.id;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        onClick={() => void handleSelectDrawerSkin(skin.id)}
                        title={`${skin.name} · ${skin.subtitle}（${skin.handleDesc}）`}
                        className={`relative flex items-center gap-2 rounded-md border px-2 py-1.5 text-left transition-all ${
                          active
                            ? "border-amber-700 bg-white ring-1 ring-amber-600/40 shadow-xs"
                            : "border-[#e2d6c3] bg-white/75 hover:border-[#c8b292] hover:bg-white"
                        }`}
                      >
                        {/* Mini physical drawer preview: handle + front plate + interior floor */}
                        <div className="flex h-6 w-9 shrink-0 items-center">
                          <span
                            style={{ backgroundColor: skin.handleSwatch }}
                            className="h-3 w-1 rounded-l-full shadow-xs"
                          />
                          <span
                            style={{ background: skin.frontSwatch }}
                            className="h-6 w-2 shrink-0 shadow-xs"
                          />
                          <span
                            style={{ background: skin.floorSwatch }}
                            className="h-4.5 flex-1 rounded-r-[2px] border border-black/10 shadow-inner"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[11px] font-semibold text-stone-800">
                            {skin.name}
                          </div>
                          <div className="truncate text-[9.5px] text-stone-400">
                            {skin.handleDesc}
                          </div>
                        </div>
                        {active && (
                          <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-700 text-white shadow-xs">
                            <Check className="h-2 w-2 stroke-[3]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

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

              <div className="rounded border border-[#e5d8c5] bg-[#faf5ec] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                    <Power className="h-3.5 w-3.5 text-stone-700" />
                    开机自动启动
                  </span>
                  <button
                    type="button"
                    disabled={autoStartBusy}
                    onClick={() => void handleToggleAutoStart()}
                    className={`inline-flex shrink-0 items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                      autoStartEnabled
                        ? "bg-stone-800 text-amber-100 hover:bg-stone-700"
                        : "bg-stone-200/80 text-stone-600 hover:bg-stone-300/80"
                    }`}
                  >
                    {autoStartBusy
                      ? "处理中..."
                      : autoStartEnabled
                        ? "已开启"
                        : "已关闭"}
                  </button>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone-500">
                  默认关闭。开启后登录 Windows 时以普通权限静默启动（无 UAC 弹窗）。
                </p>
              </div>

              <div className="rounded border border-[#e5d8c5] bg-[#faf5ec] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                    <AppWindow className="h-3.5 w-3.5 text-stone-700" />
                    收纳窗口后自动打开抽屉
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleToggleAutoOpenOnStash()}
                    className={`inline-flex shrink-0 items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      autoOpenOnStash
                        ? "bg-stone-800 text-amber-100 hover:bg-stone-700"
                        : "bg-stone-200/80 text-stone-600 hover:bg-stone-300/80"
                    }`}
                  >
                    {autoOpenOnStash ? "已开启" : "已关闭"}
                  </button>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone-500">
                  默认关闭。关闭时连续收纳软件不会反复弹出抽屉打断操作；开启后每次收纳都会自动滑出抽屉展示。
                </p>
              </div>

              <div className="rounded border border-[#e5d8c5] bg-[#faf5ec] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                    <FileText className="h-3.5 w-3.5 text-stone-700" />
                    清理失效文件快捷方式
                  </span>
                  <button
                    type="button"
                    disabled={missingFileIds.size === 0}
                    onClick={() => void handlePurgeMissingFiles()}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-rose-700 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-rose-800 disabled:cursor-not-allowed disabled:bg-stone-200/80 disabled:text-stone-400"
                  >
                    清理 ({missingFileIds.size})
                  </button>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone-500">
                  仅移除已被移动或删除的本地文件引用卡片，不会触碰任何磁盘原文件。
                </p>
              </div>

              <div className="rounded border border-[#e5d8c5] bg-[#faf5ec] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                    <Leaf className="h-3.5 w-3.5 text-emerald-700" />
                    收纳后后台温和节能
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleToggleBgEco()}
                    className={`inline-flex shrink-0 items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      ecoSettings.enabled
                        ? "bg-emerald-700 text-white hover:bg-emerald-800"
                        : "bg-stone-200/80 text-stone-600 hover:bg-stone-300/80"
                    }`}
                  >
                    {ecoSettings.enabled ? "常开" : "常闭"}
                  </button>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone-500">
                  仅对已收纳且无其他可见窗口的软件 GUI 应用 EcoQoS 与低内存优先级，自动保护 Docker/WSL 后端；重放或退出时自动还原。右键软件卡片可单独设为全速或手动释放内存。
                </p>
              </div>

              {/* Global Shortcut Customization */}
              <div className="border-t border-[#e5d8c5] pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                    <Keyboard className="h-3.5 w-3.5 text-stone-600" />
                    全局快捷键
                  </span>
                  <button
                    type="button"
                    onClick={handleResetShortcuts}
                    className="rounded px-1.5 py-0.5 text-[11px] text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-800"
                  >
                    恢复默认
                  </button>
                </div>

                <div className="space-y-2">
                  {SHORTCUT_ITEMS.map((item) => {
                    const isRec = recordingKey === item.key;
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="text-stone-600">{item.label}</span>
                        <button
                          type="button"
                          onClick={() => handleStartRecordShortcut(item.key)}
                          className={`min-w-[122px] rounded border px-2.5 py-1 text-center font-mono text-[11px] transition-colors ${
                            isRec
                              ? "border-amber-600 bg-amber-50 text-amber-900 ring-1 ring-amber-500/50"
                              : "border-stone-300 bg-white text-stone-800 hover:border-stone-500"
                          }`}
                        >
                          {isRec ? "请按下组合键..." : shortcuts[item.key]}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <p className="mt-2 text-[10.5px] text-stone-400">
                  点击右侧按键后按下「Ctrl / Alt / Shift + 字母或功能键」即可修改，Esc 取消。
                </p>

                {shortcutFeedback && (
                  <p
                    className={`mt-1.5 rounded px-2 py-1 text-[11px] ${
                      shortcutFeedback.type === "ok"
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {shortcutFeedback.text}
                  </p>
                )}
              </div>

              {/* Data Storage Directory Migration */}
              <div className="border-t border-[#e5d8c5] pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                    <FolderOpen className="h-3.5 w-3.5 text-stone-600" />
                    数据存储位置
                  </span>
                  <button
                    type="button"
                    disabled={migratingData}
                    onClick={() => void handleResetDataDir()}
                    className="rounded px-1.5 py-0.5 text-[11px] text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-800 disabled:opacity-50"
                  >
                    恢复默认
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <div
                    title={dataRoot}
                    className="min-w-0 flex-1 truncate rounded border border-stone-300 bg-white px-2 py-1 font-mono text-[10.5px] text-stone-600"
                  >
                    {dataRoot || "C:\\Users\\...\\.tuckDesk"}
                  </div>
                  <button
                    type="button"
                    disabled={migratingData}
                    onClick={() => void handleChangeDataDir()}
                    className="shrink-0 rounded bg-stone-800 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-stone-700 disabled:opacity-50"
                  >
                    {migratingData ? "迁移中..." : "更改位置"}
                  </button>
                </div>

                <p className="mt-1.5 text-[10.5px] text-stone-400">
                  更改后会自动将当前目录内的全部配置与缓存文件写入新位置。
                </p>

                {storageFeedback && (
                  <p
                    className={`mt-1.5 rounded px-2 py-1 text-[11px] ${
                      storageFeedback.type === "ok"
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {storageFeedback.text}
                  </p>
                )}
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Stage 3: Extensible Help Center, Shortcut Cheatsheet & Onboarding Checklist */}
      <HelpCenterModal
        open={helpOpen}
        onOpenChange={setHelpOpen}
        initialTab={helpTab}
        shortcuts={shortcuts}
        onboarding={onboarding}
        onReplayOnboarding={handleReplayOnboarding}
        onToggleChecklistBanner={(dismissed) =>
          updateOnboarding((prev) => ({
            ...prev,
            checklist_dismissed: dismissed,
          }))
        }
      />
    </Tooltip.Provider>
  );
}
