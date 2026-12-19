import { create } from "zustand";
import type { CardKind, CssRectDip, DrawerCard, EdgeSide } from "@/types/card";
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
  activeFilter: CardKind | "all";
  cards: DrawerCard[];
  toast: string | null;

  hydrateFromBackend: () => Promise<void>;
  setSide: (side: EdgeSide) => void;
  setSilent: (silent: boolean) => void;
  setActiveFilter: (filter: CardKind | "all") => void;
  setToast: (msg: string | null) => void;

  addQuickNote: (title: string, content: string) => void;
  addDroppedFiles: (files: { name: string; path: string; isDir?: boolean }[]) => void;
  receiveStashedCard: (card: DrawerCard) => void;
  bringToFront: (id: string) => void;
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

const now = Date.now();

const SEED_CARDS: DrawerCard[] = [
  {
    id: "card-note-1",
    title: "欢迎使用 SideTray 物理抽屉",
    kind: "pin",
    location: "drawer",
    workspace_id: "default",
    sort_order: 0,
    pile_x: 24,
    pile_y: 24,
    z_index: 2,
    rotation: -1.4,
    scale: 1,
    created_at: now - 3600_000,
    updated_at: now - 3600_000,
    is_starred: true,
    expires_at: null,
    payload: {
      type: "pin_note",
      content:
        "- [x] 鼠标快速撞击屏幕边框拉开抽屉\n- [ ] 指着软件按 Alt+Shift+S 收纳窗口\n- [ ] 把便签拖出抽屉边缘贴在桌面上\n- [ ] 点击上方编辑按钮修改内容或导出 .md/.txt",
      language: null,
      desktop_rect: { x: 180, y: 120, width: 320, height: 280 },
      opacity: 0.98,
    },
  },
  {
    id: "card-note-2",
    title: "常用调试命令便签",
    kind: "pin",
    location: "drawer",
    workspace_id: "default",
    sort_order: 1,
    pile_x: 68,
    pile_y: 165,
    z_index: 3,
    rotation: 1.8,
    scale: 1,
    created_at: now - 1800_000,
    updated_at: now - 1800_000,
    is_starred: false,
    expires_at: null,
    payload: {
      type: "pin_note",
      content: "curl -s http://localhost:8080/health | jq .",
      language: "bash",
      desktop_rect: { x: 140, y: 140, width: 290, height: 120 },
      opacity: 0.95,
    },
  },
];

let hasHydratedOnce = false;

export const useDrawerStore = create<DrawerStore>((set, get) => ({
  side: "right",
  isSilent: false,
  activeFilter: "all",
  cards: SEED_CARDS,
  toast: null,

  hydrateFromBackend: async () => {
    const persisted = await ipcListCards();
    if (!persisted) return;

    const firstLaunchEmpty = !hasHydratedOnce && persisted.length === 0;
    hasHydratedOnce = true;
    if (firstLaunchEmpty) return;

    set({
      cards: persisted.map((c) => ({
        ...c,
        scale: typeof c.scale === "number" && Number.isFinite(c.scale) ? c.scale : 1,
      })),
    });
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

  bringToFront: (id) =>
    set((state) => {
      const maxZ = state.cards.reduce((m, c) => Math.max(m, c.z_index), 1);
      const target = state.cards.find((c) => c.id === id);
      if (!target || target.z_index === maxZ) return state;
      const cards = state.cards.map((c) => {
        if (c.id !== id) return c;
        const updated = { ...c, z_index: maxZ + 1, justArrived: false };
        void ipcUpsertCard(updated);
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
      const cards = state.cards.map((c) => {
        if (c.id !== id || c.payload.type !== "pin_note") return c;
        const updated: DrawerCard = {
          ...c,
          title: title.trim() || "便签",
          updated_at: Date.now(),
          payload: {
            ...c.payload,
            content,
          },
        };
        void ipcUpsertCard(updated);
        return updated;
      });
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
      void ipcDeleteCard(id);
      return { cards: state.cards.filter((c) => c.id !== id) };
    }),
}));
