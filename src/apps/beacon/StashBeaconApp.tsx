import { useEffect, useRef, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  AppWindow,
  ArrowLeftToLine,
  ArrowRightToLine,
  Check,
  FilePlus2,
  Globe,
  StickyNote,
} from "lucide-react";
import { ipcAddFileLinks, isTauriRuntime, onTauriEvent } from "@/lib/ipc";
import { ingestAdaptedItem, sniffDataTransfer } from "@/lib/itemAdapter";
import type { EdgeSide } from "@/types/card";

interface BeaconStatePayload {
  visible: boolean;
  side: EdgeSide;
  hovered: boolean;
  target_kind: "window" | "sticker" | "file" | "web";
}

const TARGET_LABEL: Record<BeaconStatePayload["target_kind"], string> = {
  window: "收窗口",
  sticker: "收贴纸",
  file: "收文件",
  web: "收内容",
};

export function StashBeaconApp() {
  const [state, setState] = useState<BeaconStatePayload>({
    visible: false,
    side: "right",
    hovered: false,
    target_kind: "window",
  });
  const [nativeFileHover, setNativeFileHover] = useState(false);
  const [domDragHover, setDomDragHover] = useState(false);
  const [droppedOk, setDroppedOk] = useState(false);
  const okTimerRef = useRef<number | null>(null);

  const flashDroppedOk = () => {
    setDroppedOk(true);
    if (okTimerRef.current !== null) window.clearTimeout(okTimerRef.current);
    okTimerRef.current = window.setTimeout(() => setDroppedOk(false), 600);
  };

  useEffect(() => {
    if (!isTauriRuntime()) return;

    let unlistenBeacon: (() => void) | null = null;
    let unlistenDragDrop: (() => void) | null = null;
    let unlistenNativeHover: (() => void) | null = null;
    let unlistenDroppedOk: (() => void) | null = null;

    void onTauriEvent<BeaconStatePayload>("sidetray://beacon-state", (payload) => {
      setState(payload);
      if (!payload.visible) {
        setNativeFileHover(false);
        setDomDragHover(false);
      }
    }).then((fn) => {
      unlistenBeacon = fn;
    });

    void onTauriEvent<boolean>("sidetray://beacon-native-hover", (hovered) => {
      setNativeFileHover(hovered);
    }).then((fn) => {
      unlistenNativeHover = fn;
    });

    void onTauriEvent("sidetray://beacon-dropped-ok", () => {
      setNativeFileHover(false);
      setDomDragHover(false);
      flashDroppedOk();
    }).then((fn) => {
      unlistenDroppedOk = fn;
    });

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        const type = event.payload.type;
        if (type === "enter" || type === "over") {
          setNativeFileHover(true);
        } else if (type === "leave") {
          setNativeFileHover(false);
        } else if (type === "drop") {
          setNativeFileHover(false);
          const paths = event.payload.paths ?? [];
          if (paths.length > 0) {
            void ipcAddFileLinks(paths).then(() => flashDroppedOk());
          }
        }
      })
      .then((fn) => {
        unlistenDragDrop = fn;
      });

    return () => {
      unlistenBeacon?.();
      unlistenDragDrop?.();
      unlistenNativeHover?.();
      unlistenDroppedOk?.();
      if (okTimerRef.current !== null) window.clearTimeout(okTimerRef.current);
    };
  }, []);

  const handleDomDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!domDragHover) setDomDragHover(true);
  };

  const handleDomDragLeave = () => {
    setDomDragHover(false);
  };

  const handleDomDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDomDragHover(false);
    const adapted = await sniffDataTransfer(e.dataTransfer);
    if (!adapted) return;
    try {
      await ingestAdaptedItem(adapted);
      flashDroppedOk();
    } catch {
      // Errors are surfaced via backend toast if needed
    }
  };

  const isActive = state.hovered || nativeFileHover || domDragHover;
  if (!state.visible && !droppedOk) {
    return null;
  }
  const isRight = state.side === "right";
  const DirectionIcon = isRight ? ArrowRightToLine : ArrowLeftToLine;
  const TargetIcon =
    state.target_kind === "window"
      ? AppWindow
      : state.target_kind === "sticker"
        ? StickyNote
        : state.target_kind === "web"
          ? Globe
          : FilePlus2;

  return (
    <div
      onDragOver={handleDomDragOver}
      onDragLeave={handleDomDragLeave}
      onDrop={(e) => void handleDomDrop(e)}
      className="flex h-screen w-screen items-center justify-center bg-transparent p-3 select-none"
    >
      <div
        className={`relative flex h-[136px] w-[82px] flex-col items-center justify-center gap-2 rounded-[26px] border transition-all duration-150 ${
          droppedOk
            ? "scale-105 border-emerald-400/90 bg-emerald-600/92 text-white shadow-[0_12px_28px_rgba(16,185,129,0.4)]"
            : isActive
              ? "scale-108 border-amber-400/95 bg-gradient-to-b from-[#f8eedb] via-[#ebd7b8] to-[#dcc099] text-[#432e18] shadow-[0_14px_32px_rgba(68,42,16,0.42),0_0_0_3px_rgba(245,158,11,0.35)]"
              : "scale-100 border-[#c9b08e]/90 bg-gradient-to-b from-[#faf4e8]/95 via-[#efe3cf]/95 to-[#e1cfb4]/95 text-[#5c4328] shadow-[0_10px_26px_rgba(52,34,16,0.3)]"
        }`}
      >
        {/* Subtle pulsing ring when waiting or hovered */}
        {!droppedOk && (
          <span
            className={`pointer-events-none absolute -inset-1 rounded-[30px] border-2 ${
              isActive
                ? "animate-beacon-ring border-amber-400/80"
                : "animate-beacon-ring-soft border-[#d5ba94]/55"
            }`}
          />
        )}

        {/* Icon badge */}
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-2xl transition-transform duration-150 ${
            droppedOk
              ? "bg-white/20 text-white"
              : isActive
                ? "scale-110 bg-[#5c4023] text-[#fdf7ec] shadow-md"
                : "bg-[#6f5233]/12 text-[#5c4023]"
          }`}
        >
          {droppedOk ? (
            <Check className="h-5 w-5" />
          ) : (
            <TargetIcon className="h-5 w-5" />
          )}
        </div>

        {/* Dynamic inward arrow indicating stash direction */}
        {!droppedOk && (
          <DirectionIcon
            className={`h-4 w-4 ${
              isActive ? "text-amber-700" : "text-[#8a6a44]"
            } ${isRight ? "animate-beacon-nudge-right" : "animate-beacon-nudge-left"}`}
          />
        )}

        {/* Concise action label */}
        <span
          className={`text-[11px] font-semibold tracking-wide ${
            droppedOk
              ? "text-white"
              : isActive
                ? "text-[#3d2812]"
                : "text-[#6a4f30]"
          }`}
        >
          {droppedOk
            ? "已收纳"
            : isActive
              ? "松手收纳"
              : TARGET_LABEL[state.target_kind]}
        </span>
      </div>
    </div>
  );
}
