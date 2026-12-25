<div align="center">

# 🗄️ TuckDesk

### 藏在 Windows 屏幕边缘的物理抽屉 —— 万物皆可塞，塞完还能原样拿出来

**软件窗口 · 本地文件 · 网页图片/动图 · 链接 · 截图 · 便签，拖到屏幕边缘就收纳；**
**拖到一起自动成盒（Box），需要时拉出来，一切精准回到原位。**

<p>
  <strong>简体中文</strong> ·
  <a href="./docs/README.en.md">English</a> ·
  <a href="./docs/README.zh-TW.md">繁體中文</a> ·
  <a href="./docs/README.ru.md">Русский</a> ·
  <a href="./docs/README.es.md">Español</a> ·
  <a href="./docs/README.de.md">Deutsch</a> ·
  <a href="./docs/README.fr.md">Français</a> ·
  <a href="./docs/README.pt.md">Português</a> ·
  <a href="./docs/README.ja.md">日本語</a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><img src="https://img.shields.io/github/v/release/sjadsqf26931/TuckDesk?style=flat-square&color=2ea44f&label=Latest" alt="Latest Release" /></a>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases"><img src="https://img.shields.io/github/downloads/sjadsqf26931/TuckDesk/total?style=flat-square&color=0078D6&label=Downloads" alt="Downloads" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-MSVC%20Static-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
  <img src="https://img.shields.io/badge/Portable-单文件免安装-2ea44f?style=flat-square" alt="Portable" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ 下载 v1.1.0 正式版（单文件 exe，免安装）</strong></a>
</p>

<p>
<img src="./docs/桌面图标收纳demo.gif" width="720" alt="桌面图标收纳" />
<br/><sub>桌面图标收纳</sub>
<br/><br/>
<img src="./docs/桌面窗口收纳demo.gif" width="720" alt="桌面窗口收纳" />
<br/><sub>桌面窗口收纳</sub>
<br/><br/>
<img src="./docs/网页图片收纳demo.gif" width="720" alt="网页图片收纳" />
<br/><sub>网页图片收纳</sub>
</p>

</div>

---

## 🤔 它解决什么问题？

桌面越用越乱，任务栏越开越满：

- 临时文件、网页图片/动图、链接，存哪都嫌麻烦，关掉又怕找不回；
- 开了十几个软件窗口，真正用的只有两三个，其余在后台吃内存、占任务栏；
- 同一个项目的窗口、参考图、文件和便签散落四处，缺少一个直观的空间收纳盒；
- 截图想贴在桌面上对照，便签想随手记待办，又不想被臃肿软件挡住底层操作。

**TuckDesk 把这一切收进一个藏在屏幕边缘的物理抽屉。** 平时完全隐形；鼠标撞一下边缘（或按 `Alt + Q`），抽屉滑出；推回去，桌面立刻恢复干净。

---

## ✨ 核心功能

### 📦 Box（盒子）空间收纳系统（v1.0.0 重磅新功能）

像手机桌面把图标拖到一起建文件夹一样，把同一项任务的软件窗口、文件、截图与便签装进同一个收纳盒：

- **重叠停顿自动成盒**：拖动任意卡片到另一张卡片上停留约 `0.5s`，出现高亮提示后松手自动创建 Box；拖到已有 Box 上停留即可放入，防误触。
- **开盖正方形收纳盒外观**：未打开时为固定 125% 尺寸正方形收纳盒（自动适配当前皮肤），上 1/3 显示名称（双击改名），下 2/3 每行 4 个仅展示图标预览（超出显示 `···`）。
- **可缩放平移的盒内空间**：单击打开自适应正方形空间，支持空白处拖动平移与滚轮光标居中缩放（`45%` ~ `180%`，双击空白处复位）；极简设计，功能球固定悬浮在右下角不随缩放移动。
- **双区直觉拖出 + 精准回盒记忆**：拖出盒子边框放回抽屉，拖至抽屉最外侧直接打开软件；释放到桌面的软件窗口会通过 `HWND + PID` 精准记住原属盒子（可准确区分多个同名窗口），再次收纳自动归回原盒，关闭窗口后自动解除绑定。
- **盒内永久便签**：盒内创建或放入的便签不随日期变化而隐藏；一旦移出盒子或贴回桌面，自动恢复其原始创建时间归属。
- **安全解散**：右键可重命名、一键恢复盒内软件或「解散盒子（内容全部放回抽屉）」，绝不误删资料。

### 🧲 万物拖放 & 全格式图片/动图引擎

基于 Windows 原生 OLE 拖放协议（`IDropTarget` / `IDataObject`）实现，真正做到「拖什么收什么、拖出去就能发」：

- **本地文件 / 桌面图标**：拖到边缘「收文件」浮标或抽屉内，只保存路径引用不复制大文件；拖出抽屉边缘可直接发给微信或任意外部应用。
- **全格式网页图片与原生动图（最高 50MB）**：内置三层统一解码管线（`resvg` SVG + Rust `image` + Windows WIC），支持 PNG / JPEG / WebP / GIF / SVG / AVIF / HEIC 等；**原生保留 GIF 与动态 WebP 动画播放**，拖出抽屉直接发送真实动图文件；按住 `Shift` 拖出可发送原图。
- **剪贴板万能粘贴**：抽屉空白处按 `Ctrl + V`，自动识别微信/网页图片、链接、纯文本与已复制文件。

### 🪟 窗口收纳、原位重放与温和后台节能

- 鼠标指向任意软件窗口按 `Alt + Shift + S`，或把窗口标题栏拖到边缘「收窗口」浮标——窗口生成带原生软件图标的卡片收进抽屉，本体隐藏。
- 将卡片拖出抽屉边缘（或双击），窗口**按原始位置与大小精准重放**回桌面。
- **EcoQoS 温和后台节能**：收纳后自动应用 EcoQoS 与低内存优先级（自动保护 Docker / WSL，可在设置中开关或单独豁免），重放即刻恢复全速；右键支持手动释放闲置内存或直接关闭该软件。
- **后台状态自愈与防重**：自动巡检已收纳窗口，软件通过通知主动弹回桌面或退出时自动清理残留卡片，避免重复与僵尸卡片。

### 📸 快捷截图与桌面贴图

- `Alt + Shift + A` 呼出截图：悬停自动吸附窗口边界，也可自由框选。
- 微信风格标注工具栏：方框、椭圆、箭头、画笔、像素马赛克、3 档线宽、`Ctrl + Z` 撤销。
- 无论选择「存入抽屉」「贴在桌面」还是「复制」，都会默认复制一份到剪贴板；抽屉内支持 `Ctrl + C` 直接复制图片。
- 贴到桌面的截图支持四角等比例缩放，悬停右上角一键收回抽屉。

### 📝 便签待办嵌套 & 30% 隐身点击穿透

- 「随记文本块」与「虚线待办任务组」自由交错，支持一键插入待办、双击改标题、右键导出 `.md` / `.txt`。
- **抽屉防误触拖动**：在抽屉内可直接拖动便签不误触输入，双击进入编辑模式。
- **桌面贴纸隐身穿透**：拖到桌面后支持 8 方向缩放与卷帘折叠；**鼠标离开 2 秒自动淡化为 30% 半透明并开启点击穿透**（单击/滚轮直达底层软件），双击便签区域立刻唤醒编辑。

### 🎨 9 套抽屉与卡片联动皮肤

内置 9 套完整皮肤，**抽屉本体、专属物理外置拉手、抽屉内卡片、Box 盒子与桌面贴纸全部实时联动**：

- **北欧白橡木** · **黑胡桃黄铜** · **工业冷轧钢** · **图书馆索引柜** · **奶油法式烤漆**
- **赛博朋克 2077** · **超现实液态玻璃** · **抽象派包豪斯** · **中国红木镂雕**

### 🗄️ 真实物理抽屉手感 & 批量操作

- 鼠标快速撞击停靠侧边缘 2 次或按 `Alt + Q` 滑出抽屉；空白处按住向边缘快滑即可推关；拖动外侧拉手自由调节 `1/3` ~ `2/3` 屏宽，完美适配多显示器布局。
- **丝滑 60fps GPU 拖拽** + 同向缓动滑行；支持 **`Ctrl` 多选卡片**（一起拖动、右键批量放置到桌面或删除）。
- 右下角全部功能球支持**单击即触发**：分类筛选（全部/软件/便签/截图/文件）、类 GitHub **时间热力图**（按日期回溯历史便签与截图）、新建便签/导入文件、视口内自动整理、设置与帮助中心。

### 🪶 单文件低干扰架构

- **单文件免安装便携版**：Tauri v2 + Rust，静态链接 MSVC 运行库、内置 SQLite，下载单个 `.exe` 双击即用，无驱动、无依赖。
- **无内核驱动、无进程注入、无低级全局键鼠钩子**（`WH_KEYBOARD_LL` / `WH_MOUSE_LL`），降低与游戏和反作弊系统冲突风险。
- 数据默认存于 `C:\Users\<用户名>\.tuckDesk`（支持在设置中一键迁移存储目录）；支持自定义全部快捷键、开机自启、静默模式；每个 Release 附带 `SHA256SUMS.txt`。

---

## ⌨️ 快捷键与手势

| 功能 | 触发方式 |
| :--- | :--- |
| 打开 / 收起抽屉 | 鼠标快速撞击停靠侧边缘 2 次 或 `Alt + Q` |
| 推关抽屉 | 抽屉空白处按住左键向停靠边快滑 |
| 调节抽屉宽度（`1/3` ~ `2/3`） | 按住外侧物理拉手左右拖动 |
| 收纳软件窗口 | `Alt + Shift + S`，或拖窗口标题栏到边缘「收窗口」浮标 |
| 快捷截图贴图 | `Alt + Shift + A` |
| 粘贴收纳（图片/动图/链接/文本/文件） | 抽屉空白处 `Ctrl + V` |
| 创建 / 放入 Box（盒子） | 拖动卡片覆盖到另一张卡片或盒子上停留约 `0.5s` 后松手 |
| 盒内空间平移 / 缩放 | 打开盒子后拖动空白处平移，滚轮缩放（`45%`~`180%`），双击空白复位 |
| 原位重放软件 / 贴出桌面 | 将卡片拖出抽屉边缘 或 双击卡片 |
| 批量移动 / 释放 / 删除 | 按住 `Ctrl` 点击多张卡片后拖动或右键 |
| 旋转卡片 | 右键按住拖动（按住 `Shift` 按 15° 吸附） |
| 自动整理 / 筛选 / 热力图 | 单击右下角对应功能球 |

> 全部全局快捷键均可在设置中自由修改。

---

## 📥 下载与使用

1. 前往 [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) 下载最新正式版 `TuckDesk-v1.1.0-windows-x64.exe`；
2. 双击运行——无需安装，首次启动提供三阶段交互式新手引导；
3. （可选）对照同页 `SHA256SUMS.txt` 校验文件哈希。

> 系统要求：Windows 10 / 11（x64）。所有数据 100% 本地存储，无账号、无云上传、无遥测。

---

## 🆕 更新日志

### v1.1.0 — 全主题文字对比度修复 & Box 双击直达

- 🎨 **全主题文字对比度修复**：修复工业冷轧钢、赛博朋克等深色主题下便签任务输入框与未完成任务文字对比度过低的问题，同步优化胡桃木、古籍书房、中国镂雕等皮肤的桌面贴纸标题输入框可读性。
- 📦 **Box 未打开状态双击直达**：Box 收起状态下双击任意应用 / 文件 / 图片 / 便签小图标，即可直接打开或还原对应项目，无需先展开 Box。

### v1.0.0 — 正式版 · Box（盒子）空间收纳系统

- 📦 **Box（盒子）空间收纳系统**：卡片重叠停顿自动建盒/入盒、固定 125% 正方形开盖外观（上 1/3 名称 + 下 2/3 每行 4 图标）、盒内画布自由平移与 `45%`~`180%` 缩放、极简右下角悬浮功能球、双区拖出、盒内永久便签与原时间归位。
- 🧠 **精准窗口回盒记忆**：从盒子释放的软件记住 `HWND + PID`，再次收纳自动归回原盒，窗口关闭自动解绑。
- 🏎️ **全组件 60fps 拖拽统一**：Box 拖动升级为与卡片一致的零延迟 GPU `translate3d` + 同向滑行引擎。

### v0.3.3 — 9 套联动皮肤 & 原生 GIF 动图

- 🎨 **9 套完整抽屉皮肤**：新增黑胡桃、冷轧钢、图书馆、奶油烤漆、赛博朋克、液态玻璃、包豪斯、中国红木镂雕，配专属物理拉手，卡片与桌面贴纸全面联动。
- 🎞️ **50MB 大图与原生动图**：支持最高 50MB 图片，完整保留 GIF / 动态 WebP 播放与拖出。

### v0.3.1 ~ v0.3.2 — 统一图片解码、多选与自愈

- 🖼️ **三层统一图片解码管线**：新增 AVIF / HEIC / SVG / TIFF / ICO 等全格式解码与 CDN 自动回退。
- 🖱️ **交互打磨**：右下角功能球全面改单击、新增 `Ctrl` 多选批量操作、便签防误触拖动保护、窗口自愈去重与右键关闭软件。

### v0.1.0 ~ v0.3.0 — 奠基与万物拖放

- 🗄️ 物理抽屉、原生 OLE 万物拖放、边缘收纳浮标、EcoQoS 后台温和节能、微信风格截图标注、30% 点击穿透便签、GitHub 热力图与三阶段新手引导。

---

## 🏗️ 技术架构

| 层 | 技术 |
| :--- | :--- |
| 前端 | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Radix UI · Zustand |
| 后端 | Tauri v2 · Rust · `windows-rs`（Win32 / OLE 拖放 / WIC / EcoQoS）· SQLite（`rusqlite`）· `xcap` · `resvg` |
| 发布 | GitHub Actions 自动构建单文件便携版 + SHA-256 校验 |

---

## 🔨 本地构建（Windows）

环境要求：Node.js 20+ 与 `pnpm`；Rust（`stable-x86_64-pc-windows-msvc`）与 Visual Studio C++ 生成工具。

```powershell
# 安装前端依赖
pnpm install

# 启动开发模式
pnpm tauri dev

# 构建单文件便携版（输出至 dist-portable\SideTray.exe）
pnpm build:portable
```

---

## 🤝 参与贡献

欢迎 Issue 与 PR——反馈 Bug 请附上 Windows 版本、复现步骤或录屏；功能建议欢迎先开 Issue 交流场景。

如果 TuckDesk 帮你把桌面收干净了，点个 ⭐ 是对作者最大的鼓励！

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** —— 桌面再乱，也只是一个抽屉的距离。

</div>
