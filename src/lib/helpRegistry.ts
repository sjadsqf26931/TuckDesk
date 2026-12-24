import type { ShortcutConfig } from "./ipc";

export interface HelpFeatureItem {
  id: string;
  category: string;
  title: string;
  summary: string;
  steps: string[];
  shortcutKey?: keyof ShortcutConfig;
  badge?: string;
}

export interface FeatureHotspot {
  id: string;
  target: "settings" | "category" | "date";
  title: string;
  description: string;
}

/**
 * Central extensible Help Center registry.
 * Whenever a new feature is added to TuckDesk, simply append a new entry here
 * (and optionally add a FeatureHotspot below) so both Help Center and non-intrusive
 * new-feature discovery stay automatically up to date.
 */
export const HELP_FEATURES: HelpFeatureItem[] = [
  {
    id: "drawer-gestures",
    category: "核心抽屉",
    title: "抽屉呼出、调宽与手势关闭",
    summary: "鼠标连撞屏幕边缘或按快捷键随时滑出抽屉，像真实桌面抽屉一样顺手。",
    shortcutKey: "toggle_drawer",
    steps: [
      "呼出抽屉：鼠标快速撞击停靠侧屏幕边缘 2 次，或按下全局快捷键。",
      "调节宽度：按住抽屉外侧的黑色圆拉手左右拖动（1/3 ~ 2/3 屏幕），松手自动记忆。",
      "手势关闭：在抽屉空白木板处按住左键，向停靠边缘方向快速一划即可合上。",
      "自动整理：双击右下角网格球，所有卡片会自动整齐归位到当前可见抽屉范围内。",
    ],
  },
  {
    id: "universal-drop",
    category: "万物收纳",
    title: "万物拖放：本地文件、网页图片与链接",
    summary: "直接从桌面、资源管理器或浏览器拖入内容，零阻塞瞬间收纳。",
    badge: "新功能",
    steps: [
      "本地文件 / 桌面图标：拖到屏幕边缘「收文件」浮标或直接拖进抽屉，仅保存路径引用不复制大文件；拖出抽屉边缘可直接发给微信或外部应用。",
      "网页图片 / SVG：从 Chrome / Edge 拖入网页图片（含 SVG），先显示正方形加载框，后台下载完成后自动按原比例展示；按住 Shift 拖出可发送原图文件。",
      "剪贴板快捷键：在抽屉空白处按 Ctrl+V，自动识别微信/网页图片、链接、纯文本或已复制文件。",
      "右键菜单支持重试下载、打开来源网页、复制图片（Ctrl+C）或按原比例贴到桌面。",
    ],
  },
  {
    id: "window-stash",
    category: "窗口管理",
    title: "窗口收纳、原位重放与温和后台节能",
    summary: "把暂时不用的软件窗口收进抽屉，释放任务栏与系统资源。",
    shortcutKey: "stash_window",
    steps: [
      "快捷收纳：鼠标指向任意普通权限软件窗口，按下收纳快捷键，或拖动窗口标题栏到边缘「收窗口」浮标松手。",
      "原位重放：把窗口卡片拖出抽屉边缘或双击卡片，立即恢复到收纳前的原始位置与大小。",
      "后台温和节能：收纳后自动对单窗口 GUI 应用 EcoQoS 与低内存优先级（自动保护 Docker/WSL），重放即刻恢复全速。",
      "一键全部释放：双击右下角「恢复全部」木球，或右键系统托盘选择恢复全部窗口。",
    ],
  },
  {
    id: "screen-capture",
    category: "截图贴图",
    title: "快捷截图、微信风格标注与桌面贴图",
    summary: "自动吸附窗口边界，支持标注并默认复制到剪贴板。",
    shortcutKey: "capture_screen",
    steps: [
      "按下截图快捷键后，鼠标悬停自动识别窗口区域，也可自由拖拽框选。",
      "选区工具栏支持方框、椭圆、箭头、画笔、像素马赛克、3 档线宽与 Ctrl+Z 撤销。",
      "无论选择「存入抽屉」「贴在桌面」还是「复制」，都会默认复制一份到系统剪贴板。",
      "贴到桌面后的截图支持四角等比例缩放，悬停右上角按钮可随时收回抽屉。",
    ],
  },
  {
    id: "sticky-notes",
    category: "便签待办",
    title: "便签与待办嵌套、30% 隐身点击穿透",
    summary: "文字与待办自由交错，贴在桌面不挡操作。",
    steps: [
      "点击正文直接输入，点击右上角「+」在光标处插入待办任务框；双击便签顶部标题可重命名。",
      "右键便签可一键导出为 Markdown (.md) 或纯文本 (.txt)。",
      "拖到桌面后，鼠标离开 2 秒自动淡化为 30% 半透明并开启点击穿透（单击/滚轮直达底层软件），双击便签区域立刻唤醒编辑。",
    ],
  },
  {
    id: "heatmap-filter",
    category: "视图管理",
    title: "时间热力图与分类筛选",
    summary: "默认聚焦当天便签与图片，随时回溯任意历史日期。",
    steps: [
      "单击右下角「日历」功能球打开类 GitHub 热力图，点击任意一天查看当天创建的便签与图片。",
      "单击右下角「分类」功能球可快速切换：全部 / 窗口 / 便签 / 图片 / 文件。",
      "按住 Ctrl 点击多张卡片可批量拖动、右键批量放置到桌面或删除。",
    ],
  },
  {
    id: "boxes",
    category: "空间收纳",
    title: "Box（盒子）重叠收纳系统",
    summary: "像手机桌面创建文件夹一样，把任意窗口、文件、截图与便签拖到一起，自动形成固定正方形收纳盒。",
    steps: [
      "在抽屉内按住任意卡片拖到另一张卡片上停留约 0.5 秒，出现「松手创建盒子」高亮后松手，即可自动生成 Box；拖到已有 Box 上停留即可放入。",
      "未打开时为 125% 固定正方形开盖收纳盒，上方显示名称，下方按每行 4 个仅展示图标预览；单击打开，按住可自由拖动，右键可重命名、一键恢复盒内软件或解散盒子。",
      "盒子打开后自动适配抽屉大小显示正方形收纳区，内置自动整理与类型筛选；盒内创建的便签永久保留不随时间隐藏，移出或贴回桌面后自动恢复原创建时间归属。",
    ],
  },
  {
    id: "drawer-skins",
    category: "外观定制",
    title: "9 套抽屉与卡片联动皮肤（经典器物 + 次世代）",
    summary: "支持北欧白橡木、黑胡桃黄铜、工业冷轧钢、图书馆索引柜、奶油烤漆，以及赛博朋克、液态玻璃、包豪斯抽象派、中国红木镂雕。",
    steps: [
      "单击右下角「设置」功能球，在「抽屉与卡片皮肤」中点击任意色卡即时切换并永久保存。",
      "每套皮肤不仅配有对应的真实物理拉手，还会同步适配抽屉内的便签、窗口、文件与书签卡片风格。",
    ],
  },
];

export const CURRENT_HOTSPOTS: FeatureHotspot[] = [
  {
    id: "universal_drop_v1",
    target: "settings",
    title: "新功能：万物拖放 & 帮助中心",
    description:
      "现已支持直接拖入网页图片（含 SVG）、本地文件与链接，并可在设置中随时打开帮助中心或重播教程。",
  },
];

export const ONBOARDING_TASK_LABELS: Array<{
  key:
    | "opened_drawer"
    | "dropped_item"
    | "used_capture"
    | "stashed_window"
    | "dragged_web_image";
  title: string;
  hint: string;
}> = [
  {
    key: "opened_drawer",
    title: "亲自呼出一次抽屉",
    hint: "撞击屏幕边缘 2 次或按快捷键",
  },
  {
    key: "dropped_item",
    title: "拖入或粘贴一个文件 / 图片",
    hint: "拖入本地文件、网页图片或按 Ctrl+V",
  },
  {
    key: "stashed_window",
    title: "收纳一个软件窗口",
    hint: "指向窗口按收纳快捷键或拖到边缘浮标",
  },
  {
    key: "used_capture",
    title: "使用一次快捷截图",
    hint: "按截图快捷键框选并标注",
  },
  {
    key: "dragged_web_image",
    title: "拖入一张网页图片",
    hint: "从 Chrome / Edge 直接拖入图片或 SVG",
  },
];
