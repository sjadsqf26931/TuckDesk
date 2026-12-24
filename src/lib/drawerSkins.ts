import type { DrawerSkinId } from "./ipc";

export interface DrawerSkinMeta {
  id: DrawerSkinId;
  group: "classic" | "nextgen";
  name: string;
  subtitle: string;
  handleDesc: string;
  /** Preview gradient for the vertical front faceplate */
  frontSwatch: string;
  /** Preview gradient for the interior drawer floor */
  floorSwatch: string;
  /** Preview color/gradient for the pull handle accent */
  handleSwatch: string;
  /** Whether the interior floor is dark */
  isDarkFloor: boolean;
}

export const DRAWER_SKINS: DrawerSkinMeta[] = [
  {
    id: "oak",
    group: "classic",
    name: "北欧白橡木",
    subtitle: "温润原木 · 经典款",
    handleDesc: "哑光黑铸铁圆钮",
    frontSwatch: "linear-gradient(90deg, #b69b78 0%, #dbc5a6 55%, #a88d6a 100%)",
    floorSwatch: "linear-gradient(155deg, #f3ece0 0%, #e1d3be 100%)",
    handleSwatch: "#2a2623",
    isDarkFloor: false,
  },
  {
    id: "walnut",
    group: "classic",
    name: "黑胡桃黄铜",
    subtitle: "复古书房 · 墨绿绒底",
    handleDesc: "黄铜拱形杯拉手",
    frontSwatch: "linear-gradient(90deg, #2d1b10 0%, #4d3221 55%, #26160d 100%)",
    floorSwatch: "linear-gradient(155deg, #243b32 0%, #16251f 100%)",
    handleSwatch: "#cfa052",
    isDarkFloor: true,
  },
  {
    id: "steel",
    group: "classic",
    name: "工业冷轧钢",
    subtitle: "极客档案柜 · 深色防滑",
    handleDesc: "拉丝不锈钢 U 型拉杆",
    frontSwatch: "linear-gradient(90deg, #353e47 0%, #55606d 55%, #2d343c 100%)",
    floorSwatch: "linear-gradient(155deg, #282e35 0%, #1b1f24 100%)",
    handleSwatch: "#cfd6de",
    isDarkFloor: true,
  },
  {
    id: "library",
    group: "classic",
    name: "图书馆索引柜",
    subtitle: "昭和柚木 · 牛皮纸底",
    handleDesc: "黄铜铭牌框 + 拉耳",
    frontSwatch: "linear-gradient(90deg, #6b3f27 0%, #986240 55%, #5c341f 100%)",
    floorSwatch: "linear-gradient(155deg, #f2e6cf 0%, #dfccb0 100%)",
    handleSwatch: "#d4a44c",
    isDarkFloor: false,
  },
  {
    id: "cream",
    group: "classic",
    name: "奶油法式烤漆",
    subtitle: "柔和燕麦 · 植鞣皮饰",
    handleDesc: "植鞣皮拉环 + 铜铆钉",
    frontSwatch: "linear-gradient(90deg, #e5dccf 0%, #faf6f0 55%, #dcd1c1 100%)",
    floorSwatch: "linear-gradient(155deg, #f9f5ef 0%, #ebe3d6 100%)",
    handleSwatch: "#b67c4b",
    isDarkFloor: false,
  },
  {
    id: "cyberpunk",
    group: "nextgen",
    name: "赛博朋克 2077",
    subtitle: "碳纤机甲 · 霓虹回路底舱",
    handleDesc: "霓虹脉冲战术拉杆",
    frontSwatch: "linear-gradient(180deg, #161826 0%, #241838 50%, #101622 100%)",
    floorSwatch: "linear-gradient(155deg, #0b1020 0%, #140e24 100%)",
    handleSwatch: "#00f0ff",
    isDarkFloor: true,
  },
  {
    id: "liquid",
    group: "nextgen",
    name: "超现实液态玻璃",
    subtitle: "次世代冰透棱镜 · 流动折射",
    handleDesc: "液态水银水晶胶囊",
    frontSwatch:
      "linear-gradient(180deg, rgba(255,255,255,0.82) 0%, rgba(186,230,253,0.68) 50%, rgba(233,213,255,0.75) 100%)",
    floorSwatch:
      "linear-gradient(155deg, rgba(240,248,255,0.78) 0%, rgba(219,234,254,0.62) 100%)",
    handleSwatch: "#7dd3fc",
    isDarkFloor: false,
  },
  {
    id: "abstract",
    group: "nextgen",
    name: "抽象派包豪斯",
    subtitle: "蒙德里安三原色 · 画廊构成",
    handleDesc: "红黄蓝积木几何把手",
    frontSwatch:
      "linear-gradient(180deg, #e11d48 0%, #e11d48 33%, #facc15 33%, #facc15 66%, #1d4ed8 66%, #1d4ed8 100%)",
    floorSwatch: "linear-gradient(155deg, #faf8f3 0%, #f1ede4 100%)",
    handleSwatch: "#e11d48",
    isDarkFloor: false,
  },
  {
    id: "carved",
    group: "nextgen",
    name: "中国红木镂雕",
    subtitle: "宫廷紫檀 · 雕花宣纸暗纹",
    handleDesc: "古铜如意雕花拉环",
    frontSwatch: "linear-gradient(90deg, #360b0b 0%, #631818 50%, #2a0707 100%)",
    floorSwatch: "linear-gradient(155deg, #f3e7cf 0%, #e5d2b0 100%)",
    handleSwatch: "#d9a441",
    isDarkFloor: false,
  },
];

const SKIN_STORAGE_KEY = "tuckdesk_drawer_skin";
const VALID_SKINS: ReadonlySet<string> = new Set([
  "oak",
  "walnut",
  "steel",
  "library",
  "cream",
  "cyberpunk",
  "liquid",
  "abstract",
  "carved",
]);

export function normalizeDrawerSkin(raw: string | null | undefined): DrawerSkinId {
  if (raw && VALID_SKINS.has(raw)) {
    return raw as DrawerSkinId;
  }
  return "oak";
}

export function loadCachedDrawerSkin(): DrawerSkinId {
  try {
    return normalizeDrawerSkin(window.localStorage.getItem(SKIN_STORAGE_KEY));
  } catch {
    return "oak";
  }
}

export function cacheDrawerSkin(skin: DrawerSkinId): void {
  try {
    window.localStorage.setItem(SKIN_STORAGE_KEY, skin);
  } catch {
    // ignore storage quota errors
  }
}
