import { useState } from "react";
import {
  AlertCircle,
  Copy,
  ExternalLink,
  Globe,
  ImageOff,
  Loader2,
  RefreshCw,
  Star,
  X,
} from "lucide-react";
import { cardThumbSrc } from "@/lib/ipc";
import type { CardPayload, DrawerCard, ImageStatus } from "@/types/card";

type PinImagePayload = Extract<CardPayload, { type: "pin_image" }>;

interface ImageCardProps {
  card: DrawerCard;
  payload: PinImagePayload;
  onReleaseToDesktop: (card: DrawerCard) => void;
  onCopyImage: (cardId: string) => void;
  onOpenUrl?: (url: string) => void;
  onRetryDownload?: (cardId: string) => void;
  onCancelDownload?: (cardId: string) => void;
  onToggleStar: (id: string) => void;
}

function extractShortHost(url?: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function resolveImageStatus(payload: PinImagePayload): ImageStatus {
  if (payload.status) return payload.status;
  if (payload.blob_hash || payload.preview_data_url) return "ready";
  return "pending";
}

export function ImageCard({
  card,
  payload,
  onReleaseToDesktop,
  onCopyImage,
  onOpenUrl,
  onRetryDownload,
  onCancelDownload,
  onToggleStar,
}: ImageCardProps) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const status = resolveImageStatus(payload);
  const thumbSrc = status === "ready" ? cardThumbSrc(payload) : null;
  const openSourceTarget = payload.source_page || payload.source_url || null;
  const hostLabel =
    extractShortHost(payload.source_page) ??
    extractShortHost(payload.source_url);

  const isLoading = status === "pending" || status === "downloading";
  const isError = status === "failed" || status === "unavailable";

  return (
    <div
      className={`relative w-full overflow-hidden rounded-[6px] ${
        status === "ready" ? "bg-stone-100/60" : "aspect-square bg-[#e2e0dc]"
      }`}
    >
      {/* 1. Loading State: Square neutral grey skeleton with subtle breathing animation */}
      {isLoading && (
        <div className="animate-skeleton-breathe flex h-full w-full flex-col items-center justify-center gap-2 text-stone-500">
          <Loader2 className="h-5 w-5 animate-spin text-stone-500/80" />
          <span className="text-[11px] font-medium tracking-wide text-stone-500">
            {status === "pending" ? "准备加载…" : "图片下载中…"}
          </span>
          {onCancelDownload && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCancelDownload(card.id);
              }}
              className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-stone-900/10 px-2 py-0.5 text-[10px] font-medium text-stone-600 opacity-0 transition-opacity hover:bg-stone-900/18 group-hover:opacity-100"
              title="取消下载"
            >
              <X className="h-2.5 w-2.5" />
              取消
            </button>
          )}
        </div>
      )}

      {/* 2. Ready State: Display image in its original aspect ratio with smooth fade-in via tdblob:// */}
      {status === "ready" && thumbSrc && (
        <>
          {!imgLoaded && (
            <div className="animate-skeleton-breathe aspect-square w-full" />
          )}
          <img
            src={thumbSrc}
            alt={card.title}
            decoding="async"
            draggable={false}
            onLoad={() => setImgLoaded(true)}
            className={
              imgLoaded
                ? "animate-image-fade-in block h-auto w-full object-contain"
                : "pointer-events-none absolute inset-0 h-full w-full object-contain opacity-0"
            }
          />
        </>
      )}

      {/* 3. Failed / Unavailable State: Keep square card, offer Retry & Open Source */}
      {isError && (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#ebe8e3] px-3 text-center">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-300/75 text-stone-600">
            {status === "unavailable" ? (
              <ImageOff className="h-4.5 w-4.5" />
            ) : (
              <AlertCircle className="h-4.5 w-4.5" />
            )}
          </div>
          <p className="line-clamp-3 text-[11px] leading-snug font-medium text-stone-600">
            {payload.error ||
              (status === "unavailable"
                ? "图片受防盗链或权限限制"
                : "图片下载失败")}
          </p>
          <div className="mt-0.5 flex items-center gap-1.5">
            {payload.source_url && onRetryDownload && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRetryDownload(card.id);
                }}
                className="inline-flex items-center gap-1 rounded-md bg-stone-800 px-2.5 py-1 text-[10.5px] font-medium text-amber-50 shadow-xs transition-colors hover:bg-stone-700"
              >
                <RefreshCw className="h-3 w-3" />
                重试
              </button>
            )}
            {openSourceTarget && onOpenUrl && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenUrl(openSourceTarget);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white/90 px-2 py-1 text-[10.5px] font-medium text-stone-700 transition-colors hover:bg-white"
              >
                <Globe className="h-3 w-3 text-sky-700" />
                来源
              </button>
            )}
          </div>
        </div>
      )}

      {/* Star indicator (always subtly visible when starred) */}
      {card.is_starred && (
        <span className="pointer-events-none absolute top-1.5 left-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-stone-900/55 text-amber-400 backdrop-blur-xs">
          <Star className="h-3 w-3" fill="currentColor" />
        </span>
      )}

      {/* Hover Overlay: Source domain + quick action buttons (never shows verbose raw URL) */}
      {status === "ready" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-1.5 bg-gradient-to-t from-stone-950/78 via-stone-950/42 to-transparent px-2 pt-6 pb-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
          <span className="min-w-0 truncate text-[10.5px] font-medium text-white/92 drop-shadow-xs">
            {hostLabel ??
              (payload.width > 0 && payload.height > 0
                ? `${payload.width}×${payload.height}`
                : "图片")}
          </span>

          <div className="pointer-events-auto flex shrink-0 items-center gap-0.5">
            {openSourceTarget && onOpenUrl && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenUrl(openSourceTarget);
                }}
                className="rounded-md bg-white/15 p-1 text-white/90 backdrop-blur-xs transition-colors hover:bg-white/30"
                title="打开来源网页"
              >
                <Globe className="h-3 w-3" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCopyImage(card.id);
              }}
              className="rounded-md bg-white/15 p-1 text-white/90 backdrop-blur-xs transition-colors hover:bg-white/30"
              title="复制图片 (Ctrl+C)"
            >
              <Copy className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onReleaseToDesktop(card);
              }}
              className="rounded-md bg-white/15 p-1 text-white/90 backdrop-blur-xs transition-colors hover:bg-white/30"
              title="按原比例贴到桌面"
            >
              <ExternalLink className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleStar(card.id);
              }}
              className={`rounded-md bg-white/15 p-1 backdrop-blur-xs transition-colors hover:bg-white/30 ${
                card.is_starred ? "text-amber-300" : "text-white/90"
              }`}
              title={card.is_starred ? "取消星标" : "星标收藏"}
            >
              <Star
                className="h-3 w-3"
                fill={card.is_starred ? "currentColor" : "none"}
              />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
