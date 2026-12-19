<h1 align="center">TuckDesk</h1>

<p align="center">
  <strong>藏在 Windows 屏幕边缘的极简原木物理抽屉。</strong>
</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="./README.ru.md">Русский</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-MSVC%20Static-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
  <img src="https://img.shields.io/badge/Portable-单文件免安装-2ea44f?style=flat-square" alt="Portable" />
</p>

---

**TuckDesk** 将 **桌面便签贴图**、**侧边临时中转抽屉** 与 **轻量级第三方窗口收纳** 融为一体，以写实北欧浅橡木抽屉形态无感停靠在屏幕左/右边缘，并打包为免安装依赖、免驱动的单文件便携版 `.exe`。

## 核心特性

- **真实物理抽屉交互**
  - 鼠标快速撞击屏幕左/右边框（或按下 `Alt + Q`），抽屉即平滑滑出。
  - 按住抽屉外侧的黑色拉手可自由拉长/推短（支持 `1/3` ~ `2/3` 屏宽，自动记忆）。
  - 在抽屉空白底板按住左键向反方向快滑，即可顺手推关抽屉。
- **一键窗口收纳与原位重放（`Alt + Shift + S`）**
  - 鼠标指向任意正在运行的软件窗口按下 `Alt + Shift + S`，自动截取当前画面并将窗口隐藏收纳进抽屉。
  - 将卡片拖出抽屉边缘（或双击卡片），即可按原窗口大小与坐标精准重放回桌面。
  - 内置窗口恢复日志与全生命周期截图缓存回收机制（单窗口释放、一键释放全部、退出软件或崩溃重启后自动清理孤儿截图）。
- **自由堆叠与直观手感**
  - 卡片可在抽屉内任意拖拽拨开、整理归位。
  - 软件窗口/图片卡片支持四角等比例缩放（`100%` ~ `220%`）以及右键按住绕中心点 360° 旋转。
  - 便签卡片支持上下左右与四角 8 方向自由拉宽拉高，文字保持原生清晰不发糊。
- **文字与待办自由嵌套的桌面便签**
  - 拖出抽屉即可直接贴在桌面显示（拖动标题栏移动、8 方向自由缩放、一键卷帘折叠为极简标题条、一键隐藏回抽屉）。
  - 便签内部支持「记事本随记文本块」与「虚线任务组」任意穿插嵌套；点击顶部 `+` 在光标处智能插入任务，每个任务组右上角 `+` 可直接向该组追加待办。
  - 双击标题或待办项就地修改，单击复选框一键完成，支持通过 Windows 原生另存为对话框导出为 `.md` 或 `.txt`。
- **低干扰架构 & 单文件免安装**
  - 基于 **Tauri v2 + Rust** 构建，静态链接 MSVC 运行库并内置 SQLite，无需安装任何额外依赖。
  - 无内核驱动、无进程注入、无低级全局键鼠钩子（`WH_KEYBOARD_LL` / `WH_MOUSE_LL`），尽可能降低与游戏及反作弊系统的冲突。
  - 内置单实例互斥锁保护与系统托盘右键管理（打开/收起、静默模式、切换左右停靠、一键恢复全部窗口、退出）。

## 快捷键与手势

| 功能 | 触发方式 |
| :--- | :--- |
| 打开 / 收起抽屉 | 鼠标快速撞击屏幕边缘 或 `Alt + Q` |
| 推关抽屉 | 在抽屉空白底板按住左键向停靠边快滑 |
| 调节抽屉宽度（`1/3` ~ `2/3`） | 按住抽屉外侧黑色拉手左右拖动 |
| 收纳鼠标指向的软件窗口 | `Alt + Shift + S` |
| 原位重放收纳软件 | 将卡片拖出抽屉边界 或 双击卡片 |
| 旋转抽屉内卡片 | 右键按住拖动（按住 `Shift` 按 15° 吸附） |

## 技术栈

- **前端：** React 19、TypeScript、Vite 6、Tailwind CSS 4、Radix UI、Zustand
- **后端：** Tauri v2、Rust、`windows-rs`、SQLite（`rusqlite` bundled）、`xcap`

## 本地构建（Windows）

### 环境要求
- Node.js 20+ 与 `pnpm`
- Rust（`stable-x86_64-pc-windows-msvc`）与 Visual Studio C++ 生成工具

### 构建命令
```powershell
# 安装前端依赖
pnpm install

# 启动开发模式
pnpm tauri dev

# 构建单文件便携版（输出至 dist-portable\SideTray.exe）
pnpm build:portable
```
