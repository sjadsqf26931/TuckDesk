<div align="center">

# 🗄️ TuckDesk

### 藏在 Windows 屏幕边缘的物理抽屉 —— 万物皆可塞，塞完还能原样拿出来

**文件 · 网页图片 · 链接 · 截图 · 便签 · 甚至整个软件窗口，拖到屏幕边缘就收纳；**
**需要时拖出来，一切回到原位。**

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
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ 下载最新版（单文件 exe，免安装）</strong></a>
</p>

<p>
<img src="./docs/%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="桌面图标收纳" />
<br/><sub>桌面图标收纳</sub>
<br/><br/>
<img src="./docs/%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="桌面窗口收纳" />
<br/><sub>桌面窗口收纳</sub>
<br/><br/>
<img src="./docs/%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="网页图片收纳" />
<br/><sub>网页图片收纳</sub>
</p>

</div>

---

## 🤔 它解决什么问题？

桌面越用越乱，任务栏越开越满：

- 临时文件、网页图片、链接，存哪都嫌麻烦，关掉又怕找不回；
- 开了十几个软件窗口，真正用的只有两三个，其余在后台吃内存、占任务栏；
- 截图想贴在桌面上对照，又不想开一个臃肿的看图软件；
- 便签软件要么太重，要么贴在桌面上挡操作。

**TuckDesk 把这四件事塞进一个抽屉里。** 它以写实北欧浅橡木抽屉的形态停靠在屏幕左/右边缘，平时完全隐形；鼠标撞一下边缘（或按 `Alt + Q`），抽屉滑出；推回去，桌面恢复干净。

---

## ✨ 功能亮点

### 🧲 万物拖放（v0.3.0 新功能）

真正的「拖什么收什么」，基于 Windows 原生 OLE 拖放协议实现，不是网页模拟：

- **本地文件 / 桌面图标**：拖到屏幕边缘「收文件」浮标或直接拖进抽屉。只保存路径引用，不复制大文件；拖出抽屉边缘可直接发给微信或任意外部应用。
- **网页图片 / SVG**：从 Chrome / Edge 直接拖入，先显示加载框、后台异步下载，完成后按原比例展示；按住 `Shift` 拖出发送原图文件。右键可重试下载、打开来源网页、复制图片。
- **剪贴板**：抽屉空白处按 `Ctrl + V`，自动识别微信/网页图片、链接、纯文本、已复制文件。

### 🪟 窗口收纳与原位重放

- 鼠标指向任意软件窗口按 `Alt + Shift + S`，或把窗口标题栏拖到边缘「收窗口」浮标——窗口被截图成卡片收进抽屉，本体隐藏。
- 把卡片拖出抽屉（或双击），窗口**按原始位置与大小精准重放**回桌面。
- **温和后台节能**：收纳后自动对该窗口应用 EcoQoS + 低内存优先级（自动保护 Docker / WSL 不被误伤），重放即刻恢复全速。收起来的窗口不只是「看不见」，是真的省资源。
- 双击「恢复全部」木球或托盘菜单，一键释放全部窗口；退出/崩溃重启后自动清理孤儿截图缓存。

### 📸 快捷截图与桌面贴图

- `Alt + Shift + A` 呼出截图：悬停自动吸附窗口边界，也可自由框选。
- 微信风格标注工具栏：方框、椭圆、箭头、画笔、像素马赛克、3 档线宽、`Ctrl + Z` 撤销。
- 无论选「存入抽屉」「贴在桌面」还是「复制」，都会默认复制一份到剪贴板。
- 贴到桌面的截图可四角等比例缩放，悬停一键收回抽屉。

### 📝 便签与待办自由嵌套

- 「记事本随记文本块」与「虚线任务组」任意穿插：点 `+` 在光标处插入任务，每个任务组可单独追加待办；双击就地修改，单击复选框完成。
- 拖出抽屉直接贴桌面：8 方向自由缩放、卷帘折叠为标题条；**鼠标离开 2 秒自动淡化为 30% 半透明并开启点击穿透**，不挡底层软件操作，双击立刻唤醒编辑。
- 右键一键导出 `.md` / `.txt`（Windows 原生另存为对话框）。

### 🗄️ 真实物理抽屉手感

- 鼠标快速撞击停靠侧边缘 2 次，或 `Alt + Q`，抽屉平滑滑出；空白木板处按住向边缘快滑即可推关。
- 按住外侧黑色圆拉手自由调节宽度（`1/3` ~ `2/3` 屏宽，自动记忆），支持左/右停靠切换。
- 卡片可在抽屉内任意拖拽拨开、堆叠整理；窗口/图片卡片四角等比例缩放（`100%` ~ `220%`），右键按住 360° 旋转（按住 `Shift` 按 15° 吸附）。
- 双击网格球一键自动整理，卡片整齐归位到当前可见范围内。

### 🗓️ 时间热力图与分类筛选

- 类 GitHub 热力图：双击日历木球打开，点击任意一天回溯当天创建的便签与图片。
- 分类快速切换：全部 / 窗口 / 便签 / 图片 / 文件。
- 设置中可自定义全部快捷键、数据存储位置，一键清理失效的文件快捷方式。

### 🎓 新手友好

- 三阶段交互式新手引导：亲自呼出抽屉、拖入文件、收纳窗口、截图、拖入网页图片——做完即学会。
- 内置帮助中心，新功能上线有非侵入式热点提示，随时可重播教程。

### 🪶 低干扰架构

- **单文件便携版**：Tauri v2 + Rust，静态链接 MSVC 运行库、内置 SQLite，下载一个 `.exe` 双击即用，免安装、免依赖、免驱动。
- **无内核驱动、无进程注入、无低级全局键鼠钩子**（`WH_KEYBOARD_LL` / `WH_MOUSE_LL`），尽可能降低与游戏及反作弊系统的冲突。
- 单实例互斥锁 + 系统托盘管理（打开/收起、静默模式、切换停靠边、恢复全部窗口、退出）；支持开机自启。
- 每个 Release 附带 `SHA256SUMS.txt` 校验文件，下载可验证完整性。

---

## ⌨️ 快捷键与手势

| 功能 | 触发方式 |
| :--- | :--- |
| 打开 / 收起抽屉 | 鼠标快速撞击停靠侧边缘 2 次 或 `Alt + Q` |
| 推关抽屉 | 空白木板处按住左键向停靠边快滑 |
| 调节抽屉宽度（`1/3` ~ `2/3`） | 按住外侧黑色圆拉手左右拖动 |
| 收纳鼠标指向的软件窗口 | `Alt + Shift + S`，或拖窗口标题栏到边缘「收窗口」浮标 |
| 快捷截图 | `Alt + Shift + A` |
| 粘贴收纳（图片/链接/文本/文件） | 抽屉空白处 `Ctrl + V` |
| 原位重放收纳窗口 | 将卡片拖出抽屉边界 或 双击卡片 |
| 发送网页图片原图 | 按住 `Shift` 将图片卡片拖出抽屉 |
| 旋转抽屉内卡片 | 右键按住拖动（`Shift` 按 15° 吸附） |
| 自动整理卡片 | 双击右下角网格球 |

> 全部快捷键均可在设置中自定义。

---

## 📥 下载与使用

1. 前往 [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) 下载最新版 `TuckDesk-vX.Y.Z-windows-x64.exe`；
2. 双击运行——无需安装，首次启动会带你走完三阶段新手引导；
3. （可选）对照同页 `SHA256SUMS.txt` 校验文件哈希。

> 系统要求：Windows 10 / 11（x64）。数据默认保存在本地，不上传任何内容。

---

## 🆕 更新日志

### v0.3.0 — 万物拖放

- 🧲 **万物拖放**：本地文件、桌面图标、网页图片（含 SVG）、链接、剪贴板内容，拖到边缘浮标或抽屉即收纳；拖出可发送给微信/外部应用，`Shift` 拖出发送原图。
- 🖼️ **异步图片卡片**：网页图片后台下载、加载占位、失败重试、打开来源网页。
- 🎓 **三阶段新手引导 + 帮助中心**：交互式任务清单与新功能热点提示。
- 🧹 **视口内自动整理**：一键整理卡片并钳制在当前可见抽屉范围内。

### v0.2.0 — 浮标与节能

- 🎈 **边缘收纳浮标（Stash Beacon）**：拖动窗口/文件到屏幕边缘即出现「收窗口 / 收文件」浮标，松手完成收纳。
- 🔋 **EcoQoS 温和节能**：收纳窗口自动降为能效模式 + 低内存优先级（保护 Docker / WSL），重放恢复全速。
- 🗓️ **时间热力图与分类筛选**；整体性能与交互打磨。

### v0.1.0 — 初版发布

- 🗄️ 物理抽屉交互、窗口收纳与原位重放、便签待办嵌套、卡片自由堆叠/缩放/旋转、单文件便携版。

---

## 🏗️ 技术架构

| 层 | 技术 |
| :--- | :--- |
| 前端 | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Radix UI · Zustand |
| 后端 | Tauri v2 · Rust · `windows-rs`（Win32 / OLE 拖放 / EcoQoS）· SQLite（`rusqlite` bundled）· `xcap` 截图 |
| 发布 | GitHub Actions 自动构建单文件便携版 + SHA-256 校验 |

几个刻意的设计取舍：

- **原生 OLE 拖放**（`IDropTarget` / `IDataObject`）而非 WebView 模拟——所以才能从浏览器拖图片进来、把文件拖去微信。
- **不用低级全局钩子**——边缘检测走窗口消息与热区轮询，避开反作弊误报面。
- **数据全本地**——SQLite + 本地 blob 存储，无账号、无云同步、无遥测。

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

欢迎 Issue 与 PR——bug 报告请附上 Windows 版本、复现步骤和（如果方便）录屏；功能建议请先开 Issue 聊聊场景，避免白写。

如果 TuckDesk 帮你把桌面收干净了，点个 ⭐ 是对作者最大的鼓励。

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** —— 桌面再乱，也只是一个抽屉的距离。

</div>
