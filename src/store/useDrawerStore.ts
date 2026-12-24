import { create } from "zustand";
import type { CssRectDip, DrawerBox, DrawerCard, DrawerFilter, EdgeSide } from "@/types/card";
import {
  ipcAssignCardsToBox,
  ipcCreateBox,
  ipcDeleteCard,
  ipcDissolveBox,
  ipcListBoxes,
  ipcListCards,
  ipcMoveBox,
  ipcPinCardToDesktop,
  ipcRenameBox,
  ipcRestoreAllWindows,
  ipcRestoreWindowCard,
  ipcUnpinCardToDrawer,
  ipcUpsertCard,
} from "@/lib/ipc";
import { toggleTaskLine } from "@/lib/noteTasks";

interface DrawerStore {
  side: EdgeSide;
  isSilent: boolean;
  activeFilter: DrawerFilter;
  cards: DrawerCard[];
  boxes: DrawerBox[];
  toast: string | null;

  hydrateFromBackend: () => Promise<void>;
  setSide: (side: EdgeSide) => void;
  setSilent: (silent: boolean) => void;
  setActiveFilter: (filter: DrawerFilter) => void;
  setToast: (msg: string | null) => void;

  addQuickNote: (
    title: string,
    content: string,
    workspaceId?: string,
    boxId?: string | null,
  ) => void;
  addDroppedFiles: (
    files: { name: string; path: string; isDir?: boolean }[],
    workspaceId?: string,
  ) => void;
  receiveStashedCard: (card: DrawerCard) => void;
  bringToFront: (id: string, persist?: boolean) => void;
  moveCardInPile: (id: string, x: number, y: number, persist: boolean) => void;
  transformCardInPile: (
    id: string,
    scale: number,
    rotation: number,
    persist: boolean,
  ) => void;
  resizeNoteInPile: (
    id: string,
    x: number,
    y: number,
    width: number | null,
    height: number | null,
    persist: boolean,
  ) => void;
  tidyPile: (
    viewportW: number,
    viewportH: number,
    visibleIds?: Set<string>,
    includeBoxes?: boolean,
  ) => void;

  bringBoxToFront: (id: string, persist?: boolean) => void;
  moveBoxInPile: (id: string, x: number, y: number, persist: boolean) => void;
  createBoxFromCards: (
    cardIds: string[],
    pileX: number,
    pileY: number,
    name?: string,
  ) => Promise<DrawerBox | null>;
  addCardsToBox: (cardIds: string[], boxId: string) => Promise<void>;
  removeCardFromBox: (
    cardId: string,
    dropX?: number,
    dropY?: number,
  ) => Promise<void>;
  renameBox: (id: string, name: string) => Promise<void>;
  dissolveBox: (id: string) => Promise<void>;

  toggleStar: (id: string) => void;
  togglePinToDesktop: (id: string) => void;
  updateNoteCard: (id: string, title: string, content: string) => void;
  toggleNoteTask: (id: string, lineIndex: number) => void;
  restoreWindow: (id: string) => Promise<void>;
  restoreAllWindows: () => Promise<void>;
  updateStickerRect: (id: string, rect: CssRectDip) => void;
  updateStickerOpacity: (id: string, opacity: number) => void;
  removeCard: (id: string) => void;
}

const noteSaveTimers = new Map<string, number>();
const lastLocalEditAt = new Map<string, number>();
let hydrateInFlight = false;
let hydratePending = false;

export const useDrawerStore = create<DrawerStore>((set, get) => ({
  side: "right",
  isSilent: false,
  activeFilter: "all",
  cards: [],
  boxes: [],
  toast: null,

  hydrateFromBackend: async () => {
    if (hydrateInFlight) {
      hydratePending = true;
      return;
    }
    hydrateInFlight = true;
    try {
      do {
        hydratePending = false;
        const [persisted, persistedBoxes] = await Promise.all([
          ipcListCards(),
          ipcListBoxes(),
        ]);
        if (!persisted) continue;

        const currentById = new Map(get().cards.map((c) => [c.id, c]));
        set({
          boxes: persistedBoxes,
          cards: persisted.map((c) => {
            const normalized: DrawerCard = {
              ...c,
              box_id: c.box_id ?? null,
              box_entered_at: c.box_entered_at ?? null,
              scale:
                typeof c.scale === "number" && Number.isFinite(c.scale)
                  ? c.scale
                  : 1,
            };
            const existing = currentById.get(c.id);
            const localTs = lastLocalEditAt.get(c.id) ?? 0;
            const hasPendingSave = noteSaveTimers.has(c.id);
            if (
              existing &&
              existing.location === normalized.location &&
              (existing.box_id ?? null) === (normalized.box_id ?? null) &&
              existing.payload.type === "pin_note" &&
              normalized.payload.type === "pin_note" &&
              (hasPendingSave || normalized.updated_at <= localTs)
            ) {
              if (
                existing.pile_x === normalized.pile_x &&
                existing.pile_y === normalized.pile_y &&
                existing.z_index === normalized.z_index &&
                existing.scale === normalized.scale &&
                existing.rotation === normalized.rotation &&
                existing.is_starred === normalized.is_starred
              ) {
                return existing;
              }
              return {
                ...normalized,
                title: existing.title,
                updated_at: Math.max(normalized.updated_at, existing.updated_at),
                payload: {
                  ...normalized.payload,
                  content: existing.payload.content,
                },
              };
            }
            if (
              existing &&
              existing.updated_at === normalized.updated_at &&
              existing.location === normalized.location &&
              (existing.box_id ?? null) === (normalized.box_id ?? null) &&
              existing.pile_x === normalized.pile_x &&
              existing.pile_y === normalized.pile_y &&
              existing.z_index === normalized.z_index &&
              existing.scale === normalized.scale &&
              existing.rotation === normalized.rotation &&
              existing.title === normalized.title &&
              existing.is_starred === normalized.is_starred &&
              existing.payload.type === normalized.payload.type &&
              (existing.payload.type !== "window" ||
                normalized.payload.type !== "window" ||
                existing.payload.eco_throttled ===
                  normalized.payload.eco_throttled)
            ) {
              return existing;
            }
            return normalized;
          }),
        });
      } while (hydratePending);
    } finally {
      hydrateInFlight = false;
    }
  },

  setSide: (side) => set({ side }),
  setSilent: (isSilent) => set({ isSilent }),
  setActiveFilter: (activeFilter) => set({ activeFilter }),
  setToast: (toast) => set({ toast }),

  addQuickNote: (title, content, workspaceId = "default", boxId = null) =>
    set((state) => {
      const ts = Date.now();
      const maxZ = state.cards.reduce((m, c) => Math.max(m, c.z_index), 1);
      const offset = state.cards.length % 6;
      const next: DrawerCard = {
        id: `note-${ts}`,
        title: title.trim() || "临时便签",
        kind: "pin",
        location: "drawer",
        workspace_id: workspaceId || "default",
        box_id: boxId ?? null,
        box_entered_at: boxId ? ts : null,
        sort_order: 0,
        pile_x: 24 + offset * 20,
        pile_y: 28 + offset * 32,
        z_index: maxZ + 1,
        rotation: boxId ? 0 : (offset - 2.5) * 0.9,
        scale: 1,
        created_at: ts,
        updated_at: ts,
        is_starred: false,
        expires_at: null,
        justArrived: true,
        payload: {
          type: "pin_note",
          content,
          language: null,
          desktop_rect: { x: 120, y: 120, width: 280, height: 160 },
          opacity: 0.96,
        },
      };
      void ipcUpsertCard(next);
      return { cards: [...state.cards, next] };
    }),

  addDroppedFiles: (files, workspaceId = "default") =>
    set((state) => {
      const ts = Date.now();
      let maxZ = state.cards.reduce((m, c) => Math.max(m, c.z_index), 1);
      const created: DrawerCard[] = files.map((file, i) => {
        maxZ += 1;
        const offset = (state.cards.length + i) % 6;
        return {
          id: `drop-${ts}-${i}`,
          title: file.name,
          kind: "drop",
          location: "drawer",
          workspace_id: workspaceId || "default",
          sort_order: i,
          pile_x: 30 + offset * 18,
          pile_y: 40 + offset * 34,
          z_index: maxZ,
          rotation: (offset - 2) * 1.1,
          scale: 1,
          created_at: ts,
          updated_at: ts,
          is_starred: false,
          expires_at: ts + 86_400_000,
          justArrived: true,
          payload: {
            type: "drop_file",
            file_path: file.path || file.name,
            display_name: file.name,
            is_dir: Boolean(file.isDir),
          },
        };
      });
      created.forEach((c) => void ipcUpsertCard(c));
      return { cards: [...state.cards, ...created] };
    }),

  receiveStashedCard: (card) =>
    set((state) => {
      const maxZ = state.cards.reduce((m, c) => Math.max(m, c.z_index), 1);
      const incoming: DrawerCard = {
        ...card,
        scale: typeof card.scale === "number" && Number.isFinite(card.scale) ? card.scale : 1,
        z_index: Math.max(card.z_index, maxZ + 1),
        justArrived: true,
      };
      return {
        cards: [...state.cards.filter((c) => c.id !== card.id), incoming],
        toast: `已收纳「${card.title}」到抽屉，拖出边界即可原位重放`,
      };
    }),

  bringToFront: (id, persist = true) =>
    set((state) => {
      const maxZ = state.cards.reduce((m, c) => Math.max(m, c.z_index), 1);
      const target = state.cards.find((c) => c.id === id);
      if (!target || (target.z_index === maxZ && !target.justArrived)) return state;
      const nextZ = target.z_index === maxZ ? maxZ : maxZ + 1;
      const cards = state.cards.map((c) => {
        if (c.id !== id) return c;
        const updated = { ...c, z_index: nextZ, justArrived: false };
        if (persist) {
          void ipcUpsertCard(updated);
        }
        return updated;
      });
      return { cards };
    }),

  moveCardInPile: (id, x, y, persist) =>
    set((state) => {
      const cards = state.cards.map((c) => {
        if (c.id !== id) return c;
        const updated = {
          ...c,
          pile_x: x,
          pile_y: y,
          justArrived: false,
          updated_at: Date.now(),
        };
        if (persist) {
          void ipcUpsertCard(updated);
        }
        return updated;
      });
      return { cards };
    }),

  transformCardInPile: (id, scale, rotation, persist) =>
    set((state) => {
      const clampedScale = Math.min(2.2, Math.max(1.0, scale));
      const cards = state.cards.map((c) => {
        if (c.id !== id) return c;
        const updated: DrawerCard = {
          ...c,
          scale: clampedScale,
          rotation,
          justArrived: false,
          updated_at: Date.now(),
        };
        if (persist) {
          void ipcUpsertCard(updated);
        }
        return updated;
      });
      return { cards };
    }),

  resizeNoteInPile: (id, x, y, width, height, persist) =>
    set((state) => {
      const cards = state.cards.map((c) => {
        if (c.id !== id || c.payload.type !== "pin_note") return c;
        const updated: DrawerCard = {
          ...c,
          pile_x: x,
          pile_y: y,
          justArrived: false,
          updated_at: Date.now(),
          payload: {
            ...c.payload,
            drawer_width: width,
            drawer_height: height,
          },
        };
        if (persist) {
          void ipcUpsertCard(updated);
        }
        return updated;
      });
      return { cards };
    }),

  tidyPile: (viewportW, viewportH, visibleIds, includeBoxes = false) =>
    set((state) => {
      const pad = 16;
      const gap = 14;
      const bottomReserve = includeBoxes ? 76 : 20;
      const safeW = Math.max(280, Math.round(viewportW || 480));
      const safeH = Math.max(240, Math.round(viewportH || 680));
      const usableW = Math.max(240, safeW - pad * 2);
      const usableH = Math.max(180, safeH - pad - bottomReserve);

      const estimateCardSize = (c: DrawerCard): { w: number; h: number } => {
        switch (c.payload.type) {
          case "drop_file":
            return { w: 92, h: 96 };
          case "drop_text":
            return c.payload.is_url ? { w: 112, h: 106 } : { w: 220, h: 140 };
          case "pin_image": {
            if (c.payload.status && c.payload.status !== "ready") {
              return { w: 188, h: 188 };
            }
            const iw = c.payload.width || 240;
            const ih = c.payload.height || 180;
            const w = 240;
            const h = Math.round(Math.min(260, Math.max(100, (w * ih) / Math.max(1, iw))));
            return { w, h };
          }
          case "pin_note":
            return { w: 264, h: 220 };
          case "window":
            return { w: 264, h: 192 };
          default:
            return { w: 240, h: 180 };
        }
      };

      type LayoutItem =
        | { kind: "box"; idx: number; w: number; h: number }
        | { kind: "card"; idx: number; w: number; h: number };

      const items: LayoutItem[] = [];
      if (includeBoxes) {
        state.boxes.forEach((_, idx) => {
          items.push({ kind: "box", idx, w: 220, h: 220 });
        });
      }
      state.cards.forEach((c, idx) => {
        if (c.location === "drawer" && (!visibleIds || visibleIds.has(c.id))) {
          const { w, h } = estimateCardSize(c);
          items.push({ kind: "card", idx, w, h });
        }
      });

      if (items.length === 0) return state;

      type Placed = LayoutItem & { x: number; y: number };
      const placed: Placed[] = [];
      let curX = pad;
      let curY = pad;
      let rowH = 0;

      for (const item of items) {
        if (curX > pad && curX + item.w > pad + usableW) {
          curX = pad;
          curY += rowH + gap;
          rowH = 0;
        }
        placed.push({ ...item, x: curX, y: curY });
        curX += item.w + gap;
        rowH = Math.max(rowH, item.h);
      }

      const maxBottom = placed.reduce((m, p) => Math.max(m, p.y + p.h), pad);
      const maxTop = placed.reduce((m, p) => Math.max(m, p.y), pad);
      const overflowY = maxBottom - (pad + usableH);
      const compressRatio =
        overflowY > 0 && maxTop > pad
          ? Math.max(0.18, (usableH - Math.min(rowH, usableH * 0.6)) / Math.max(1, maxTop - pad))
          : 1;

      const cardLayoutMap = new Map<number, { x: number; y: number; z: number }>();
      const boxLayoutMap = new Map<number, { x: number; y: number; z: number }>();
      placed.forEach((p, order) => {
        const rawY = pad + (p.y - pad) * compressRatio;
        const maxAllowedX = Math.max(pad, safeW - p.w - pad);
        const maxAllowedY = Math.max(pad, safeH - p.h - bottomReserve);
        const clampedX = Math.round(Math.min(maxAllowedX, Math.max(pad, p.x)));
        const clampedY = Math.round(Math.min(maxAllowedY, Math.max(pad, rawY)));
        if (p.kind === "box") {
          boxLayoutMap.set(p.idx, { x: clampedX, y: clampedY, z: order + 1 });
        } else {
          cardLayoutMap.set(p.idx, { x: clampedX, y: clampedY, z: order + 1 });
        }
      });

      const now = Date.now();
      const boxes = state.boxes.map((b, idx) => {
        const pos = boxLayoutMap.get(idx);
        if (!pos) return b;
        const updated: DrawerBox = {
          ...b,
          pile_x: pos.x,
          pile_y: pos.y,
          z_index: pos.z,
          updated_at: now,
        };
        void ipcMoveBox(updated.id, updated.pile_x, updated.pile_y, updated.z_index);
        return updated;
      });

      const cards = state.cards.map((c, idx) => {
        const pos = cardLayoutMap.get(idx);
        if (!pos) return c;
        const updated: DrawerCard = {
          ...c,
          pile_x: pos.x,
          pile_y: pos.y,
          rotation: 0,
          scale: 1,
          z_index: pos.z,
          justArrived: false,
          updated_at: now,
          payload:
            c.payload.type === "pin_note"
              ? { ...c.payload, drawer_width: null, drawer_height: null }
              : c.payload,
        };
        void ipcUpsertCard(updated);
        return updated;
      });
      return { cards, boxes };
    }),

  bringBoxToFront: (id, persist = false) =>
    set((state) => {
      const maxCardZ = state.cards.reduce((m, c) => Math.max(m, c.z_index), 1);
      const maxBoxZ = state.boxes.reduce((m, b) => Math.max(m, b.z_index), 1);
      const nextZ = Math.max(maxCardZ, maxBoxZ) + 1;
      const boxes = state.boxes.map((b) => {
        if (b.id !== id) return b;
        const updated = { ...b, z_index: nextZ };
        if (persist) {
          void ipcMoveBox(updated.id, updated.pile_x, updated.pile_y, updated.z_index);
        }
        return updated;
      });
      return { boxes };
    }),

  moveBoxInPile: (id, x, y, persist) =>
    set((state) => {
      const now = Date.now();
      const boxes = state.boxes.map((b) => {
        if (b.id !== id) return b;
        const updated = { ...b, pile_x: x, pile_y: y, updated_at: now };
        if (persist) {
          void ipcMoveBox(updated.id, updated.pile_x, updated.pile_y, updated.z_index);
        }
        return updated;
      });
      return { boxes };
    }),

  createBoxFromCards: async (cardIds, pileX, pileY, name = "新建盒子") => {
    const state = get();
    const maxCardZ = state.cards.reduce((m, c) => Math.max(m, c.z_index), 1);
    const maxBoxZ = state.boxes.reduce((m, b) => Math.max(m, b.z_index), 1);
    const nextZ = Math.max(maxCardZ, maxBoxZ) + 1;
    const created = await ipcCreateBox(name, pileX, pileY, nextZ, cardIds);
    const now = Date.now();
    const fallbackBox: DrawerBox = created ?? {
      id: `box-${now}`,
      name,
      pile_x: pileX,
      pile_y: pileY,
      z_index: nextZ,
      created_at: now,
      updated_at: now,
    };
    const idSet = new Set(cardIds);
    set((prev) => ({
      boxes: prev.boxes.some((b) => b.id === fallbackBox.id)
        ? prev.boxes
        : [...prev.boxes, fallbackBox],
      cards: prev.cards.map((c, i) =>
        idSet.has(c.id)
          ? {
              ...c,
              box_id: fallbackBox.id,
              box_entered_at: now,
              pile_x: 20 + (i % 2) * 160,
              pile_y: 20 + Math.floor(i / 2) * 140,
              rotation: 0,
              scale: 1,
              updated_at: now,
            }
          : c,
      ),
    }));
    // Persist initial inner coordinates neatly
    const after = get().cards.filter((c) => idSet.has(c.id));
    for (const c of after) {
      void ipcUpsertCard(c);
    }
    return fallbackBox;
  },

  addCardsToBox: async (cardIds, boxId) => {
    if (cardIds.length === 0) return;
    const now = Date.now();
    await ipcAssignCardsToBox(cardIds, boxId);
    const idSet = new Set(cardIds);
    const existingCount = get().cards.filter((c) => c.box_id === boxId).length;
    set((prev) => ({
      cards: prev.cards.map((c) => {
        if (!idSet.has(c.id)) return c;
        const offset = existingCount % 5;
        return {
          ...c,
          box_id: boxId,
          box_entered_at: now,
          pile_x: 20 + offset * 24,
          pile_y: 20 + offset * 26,
          rotation: 0,
          updated_at: now,
        };
      }),
    }));
    const after = get().cards.filter((c) => idSet.has(c.id));
    for (const c of after) {
      void ipcUpsertCard(c);
    }
  },

  removeCardFromBox: async (cardId, dropX, dropY) => {
    const now = Date.now();
    await ipcAssignCardsToBox([cardId], null);
    const state = get();
    const maxZ = Math.max(
      state.cards.reduce((m, c) => Math.max(m, c.z_index), 1),
      state.boxes.reduce((m, b) => Math.max(m, b.z_index), 1),
    );
    let updatedCard: DrawerCard | null = null;
    set((prev) => ({
      cards: prev.cards.map((c) => {
        if (c.id !== cardId) return c;
        const next: DrawerCard = {
          ...c,
          box_id: null,
          box_entered_at: null,
          pile_x: dropX ?? 36,
          pile_y: dropY ?? 36,
          z_index: maxZ + 1,
          updated_at: now,
        };
        updatedCard = next;
        return next;
      }),
    }));
    if (updatedCard) {
      void ipcUpsertCard(updatedCard);
    }
  },

  renameBox: async (id, name) => {
    const clean = name.trim();
    if (!clean) return;
    await ipcRenameBox(id, clean);
    set((prev) => ({
      boxes: prev.boxes.map((b) =>
        b.id === id ? { ...b, name: clean, updated_at: Date.now() } : b,
      ),
    }));
  },

  dissolveBox: async (id) => {
    const box = get().boxes.find((b) => b.id === id);
    await ipcDissolveBox(id);
    const now = Date.now();
    const baseX = box?.pile_x ?? 32;
    const baseY = box?.pile_y ?? 32;
    let idx = 0;
    const releasedCards: DrawerCard[] = [];
    set((prev) => ({
      boxes: prev.boxes.filter((b) => b.id !== id),
      cards: prev.cards.map((c) => {
        if (c.box_id !== id) return c;
        const offset = idx++;
        const next: DrawerCard = {
          ...c,
          box_id: null,
          box_entered_at: null,
          pile_x: baseX + (offset % 3) * 28,
          pile_y: baseY + Math.floor(offset / 3) * 28,
          updated_at: now,
        };
        releasedCards.push(next);
        return next;
      }),
    }));
    for (const c of releasedCards) {
      void ipcUpsertCard(c);
    }
  },

  toggleStar: (id) =>
    set((state) => {
      const cards = state.cards.map((c) => {
        if (c.id !== id) return c;
        const updated = { ...c, is_starred: !c.is_starred, updated_at: Date.now() };
        void ipcUpsertCard(updated);
        return updated;
      });
      return { cards };
    }),

  togglePinToDesktop: (id) =>
    set((state) => {
      const target = state.cards.find((c) => c.id === id);
      if (!target) return state;
      if (
        target.payload.type !== "pin_note" &&
        target.payload.type !== "pin_image"
      ) {
        return state;
      }
      if (
        target.payload.type === "pin_image" &&
        target.location !== "desktop" &&
        ((target.payload.status && target.payload.status !== "ready") ||
          !target.payload.blob_hash)
      ) {
        return { toast: "图片仍在加载中或下载失败，暂无法贴到桌面" };
      }

      const pending = noteSaveTimers.get(id);
      if (pending !== undefined) {
        window.clearTimeout(pending);
        noteSaveTimers.delete(id);
      }
      const cards = state.cards.map((c) => {
        if (c.id !== id) return c;
        const nextLoc = c.location === "desktop" ? "drawer" : "desktop";
        const updated: DrawerCard = {
          ...c,
          location: nextLoc,
          box_id: nextLoc === "desktop" ? null : c.box_id,
          box_entered_at: nextLoc === "desktop" ? null : c.box_entered_at,
          updated_at: Date.now(),
        };
        if (nextLoc === "desktop") {
          void ipcPinCardToDesktop(updated).catch((err) => {
            set({ toast: String(err) });
            void get().hydrateFromBackend();
          });
        } else {
          void ipcUnpinCardToDrawer(id);
        }
        return updated;
      });
      return { cards };
    }),

  updateNoteCard: (id, title, content) =>
    set((state) => {
      const ts = Date.now();
      let updatedCard: DrawerCard | null = null;
      const cards = state.cards.map((c) => {
        if (c.id !== id || c.payload.type !== "pin_note") return c;
        const updated: DrawerCard = {
          ...c,
          title: title.trim() || "便签",
          updated_at: ts,
          payload: {
            ...c.payload,
            content,
          },
        };
        updatedCard = updated;
        return updated;
      });
      if (updatedCard) {
        lastLocalEditAt.set(id, ts);
        const prevTimer = noteSaveTimers.get(id);
        if (prevTimer !== undefined) {
          window.clearTimeout(prevTimer);
        }
        const toSave = updatedCard;
        const timer = window.setTimeout(() => {
          noteSaveTimers.delete(id);
          void ipcUpsertCard(toSave);
        }, 220);
        noteSaveTimers.set(id, timer);
      }
      return { cards };
    }),

  toggleNoteTask: (id, lineIndex) =>
    set((state) => {
      const cards = state.cards.map((c) => {
        if (c.id !== id || c.payload.type !== "pin_note") return c;
        const nextContent = toggleTaskLine(c.payload.content, lineIndex);
        if (nextContent === c.payload.content) return c;
        const updated: DrawerCard = {
          ...c,
          updated_at: Date.now(),
          payload: {
            ...c.payload,
            content: nextContent,
          },
        };
        void ipcUpsertCard(updated);
        return updated;
      });
      return { cards };
    }),

  restoreWindow: async (id) => {
    const card = get().cards.find((c) => c.id === id);
    if (!card || card.payload.type !== "window") return;
    try {
      await ipcRestoreWindowCard(card.id, card.payload.identity);
      set((state) => ({
        cards: state.cards.filter((c) => c.id !== id),
        toast: `已重放「${card.title}」到原位置`,
      }));
    } catch (err) {
      set({ toast: String(err) });
    }
  },

  restoreAllWindows: async () => {
    const count = await ipcRestoreAllWindows();
    set((state) => ({
      cards: state.cards.filter((c) => c.kind !== "window"),
      toast: count > 0 ? `已恢复 ${count} 个收纳窗口` : "当前没有待恢复的收纳窗口",
    }));
  },

  updateStickerRect: (id, rect) =>
    set((state) => ({
      cards: state.cards.map((c) => {
        if (c.id !== id) return c;
        if (c.payload.type === "pin_note" || c.payload.type === "pin_image") {
          const updated = { ...c, payload: { ...c.payload, desktop_rect: rect } };
          void ipcUpsertCard(updated);
          return updated;
        }
        return c;
      }),
    })),

  updateStickerOpacity: (id, opacity) =>
    set((state) => ({
      cards: state.cards.map((c) => {
        if (c.id !== id) return c;
        if (c.payload.type === "pin_note" || c.payload.type === "pin_image") {
          const updated = {
            ...c,
            payload: {
              ...c.payload,
              opacity: Math.min(1, Math.max(0.25, opacity)),
            },
          };
          void ipcUpsertCard(updated);
          return updated;
        }
        return c;
      }),
    })),

  removeCard: (id) =>
    set((state) => {
      const pending = noteSaveTimers.get(id);
      if (pending !== undefined) {
        window.clearTimeout(pending);
        noteSaveTimers.delete(id);
      }
      lastLocalEditAt.delete(id);
      void ipcDeleteCard(id);
      return { cards: state.cards.filter((c) => c.id !== id) };
    }),
}));
