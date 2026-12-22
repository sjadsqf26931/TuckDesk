import { create } from "zustand";
import type { CssRectDip, DrawerCard, DrawerFilter, EdgeSide } from "@/types/card";
import {
  ipcDeleteCard,
  ipcListCards,
  ipcPinCardToDesktop,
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
  toast: string | null;

  hydrateFromBackend: () => Promise<void>;
  setSide: (side: EdgeSide) => void;
  setSilent: (silent: boolean) => void;
  setActiveFilter: (filter: DrawerFilter) => void;
  setToast: (msg: string | null) => void;

  addQuickNote: (title: string, content: string) => void;
  addDroppedFiles: (files: { name: string; path: string; isDir?: boolean }[]) => void;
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
  tidyPile: () => void;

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
        const persisted = await ipcListCards();
        if (!persisted) continue;

        const currentById = new Map(get().cards.map((c) => [c.id, c]));
        set({
          cards: persisted.map((c) => {
            const normalized: DrawerCard = {
              ...c,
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

  addQuickNote: (title, content) =>
    set((state) => {
      const ts = Date.now();
      const maxZ = state.cards.reduce((m, c) => Math.max(m, c.z_index), 1);
      const offset = state.cards.length % 6;
      const next: DrawerCard = {
        id: `note-${ts}`,
        title: title.trim() || "临时便签",
        kind: "pin",
        location: "drawer",
        workspace_id: "default",
        sort_order: 0,
        pile_x: 24 + offset * 20,
        pile_y: 28 + offset * 32,
        z_index: maxZ + 1,
        rotation: (offset - 2.5) * 0.9,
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

  addDroppedFiles: (files) =>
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
          workspace_id: "default",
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

  tidyPile: () =>
    set((state) => {
      const cards = state.cards.map((c, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const updated: DrawerCard = {
          ...c,
          pile_x: 18 + col * 240,
          pile_y: 18 + row * 185,
          rotation: 0,
          scale: 1,
          z_index: idx + 1,
          justArrived: false,
          payload:
            c.payload.type === "pin_note"
              ? { ...c.payload, drawer_width: null, drawer_height: null }
              : c.payload,
        };
        void ipcUpsertCard(updated);
        return updated;
      });
      return { cards };
    }),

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
      const pending = noteSaveTimers.get(id);
      if (pending !== undefined) {
        window.clearTimeout(pending);
        noteSaveTimers.delete(id);
      }
      const cards = state.cards.map((c) => {
        if (c.id !== id) return c;
        const nextLoc = c.location === "desktop" ? "drawer" : "desktop";
        const updated: DrawerCard = { ...c, location: nextLoc, updated_at: Date.now() };
        if (nextLoc === "desktop") {
          void ipcPinCardToDesktop(updated);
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
