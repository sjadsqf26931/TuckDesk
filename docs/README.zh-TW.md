<div align="center">

# 🗄️ TuckDesk

### 藏在 Windows 螢幕邊緣的物理抽屜 —— 萬物皆可塞，塞完還能原樣拿出來

**軟體視窗 · 本地檔案 · 網頁圖片/動圖 · 連結 · 截圖 · 便籤，拖到螢幕邊緣就收納；**
**拖到一起自動成盒（Box），需要時拉出來，一切精準回到原位。**

<p>
  <a href="../README.md">简体中文</a> ·
  <a href="./README.en.md">English</a> ·
  <strong>繁體中文</strong> ·
  <a href="./README.ru.md">Русский</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <a href="./README.fr.md">Français</a> ·
  <a href="./README.pt.md">Português</a> ·
  <a href="./README.ja.md">日本語</a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><img src="https://img.shields.io/github/v/release/sjadsqf26931/TuckDesk?style=flat-square&color=2ea44f&label=Latest" alt="Latest Release" /></a>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases"><img src="https://img.shields.io/github/downloads/sjadsqf26931/TuckDesk/total?style=flat-square&color=0078D6&label=Downloads" alt="Downloads" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-MSVC%20Static-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
  <img src="https://img.shields.io/badge/Portable-單檔免安裝-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ 下載 v1.1.0 正式版（單檔 exe，免安裝）</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="桌面圖示收納" />
<br/><sub>桌面圖示收納</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="桌面視窗收納" />
<br/><sub>桌面視窗收納</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="網頁圖片收納" />
<br/><sub>網頁圖片收納</sub>
</p>

</div>

---

## ✨ 核心功能

### 📦 Box（盒子）空間收納系統（v1.0.0 重磅新功能）

像手機桌面把圖示拖在一起建立資料夾一樣，將同一項任務的軟體視窗、檔案、截圖與便籤裝進同一個收納盒：

- **重疊停頓自動成盒**：拖動任意卡片到另一張卡片上停留約 `0.5s`，出現高亮提示後放手自動建立 Box；拖到已有 Box 上停留即可放入。
- **開蓋正方形收納盒**：未開啟時為固定 125% 正方形收納盒（隨 9 套皮膚自動切換），上 1/3 顯示名稱（雙擊改名），下 2/3 每行 4 個圖示預覽（超出顯示 `···`）。
- **可縮放平移的盒內空間**：單擊開啟自適應正方形畫布，空白處拖動平移、滾輪以游標為中心縮放（`45%` ~ `180%`，雙擊空白處復位）；極簡設計，功能球固定於右下角不隨縮放移動。
- **雙區直覺拖出 + 精準回盒記憶**：拖出盒子邊框放回抽屜，拖至抽屜最外側直接開啟軟體；釋放到桌面的軟體透過 `HWND + PID` 精準記憶原屬盒子（可區分多個同名視窗），再次收納自動歸回原盒，關閉視窗自動解除綁定。
- **盒內永久便籤**：盒內便籤不隨日期變化隱藏；移出盒子或貼回桌面後自動恢復原始建立時間歸屬。

### 🧲 萬物拖放 & 全格式圖片/動圖引擎

- **本地檔案 / 桌面圖示**：基於 Windows 原生 OLE 拖放，只保存路徑參照不複製大檔；拖出抽屜可直接傳給微信或外部應用。
- **全格式網頁圖片與原生動圖（最高 50MB）**：內建 `resvg` + Rust `image` + Windows WIC 三層解碼，支援 PNG / JPEG / WebP / GIF / SVG / AVIF / HEIC；**原生保留 GIF 與動態 WebP 動畫播放**與拖出。
- **剪貼簿萬能貼上**：抽屜空白處按 `Ctrl + V` 自動識別圖片、連結、純文字與檔案。

### 🪟 視窗收納、原位重放與溫和節能

- `Alt + Shift + S` 或拖曳標題列至邊緣浮標即可收納視窗，拖出或雙擊**按原位置與大小精準還原**。
- **EcoQoS 溫和背景節能**：自動降低已收納視窗的系統資源佔用（自動保護 Docker / WSL），還原即刻恢復全速；支援自動巡檢去重與右鍵關閉該軟體。

### 📸 快捷截圖 & 📝 30% 點擊穿透便籤

- `Alt + Shift + A` 截圖附微信風格標註工具列，預設同步複製至剪貼簿；貼上桌面可等比例縮放。
- 便籤支援文字與待辦任務自由嵌套、防誤觸拖動保護（雙擊進入編輯）、匯出 `.md` / `.txt`；貼在桌面後**滑鼠離開 2 秒自動淡化為 30% 並開啟點擊穿透**，雙擊喚醒。

### 🎨 9 套抽屜與卡片聯動皮膚

**北歐白橡木 · 黑胡桃黃銅 · 工業冷軋鋼 · 圖書館索引櫃 · 奶油法式烤漆 · 賽博朋克 2077 · 超現實液態玻璃 · 抽象派包豪斯 · 中國紅木鏤雕** —— 抽屜、專屬外置物理拉手、卡片、Box 與桌面貼紙即時聯動。

### 🗄️ 物理手感、多選與熱力圖

- 撞擊停靠邊 2 次或 `Alt + Q` 滑出抽屜；60fps GPU 拖曳；支援 **`Ctrl` 多選批次拖動 / 放置桌面 / 刪除**；右下角功能球全面**單擊觸發**（分類篩選、類 GitHub **時間熱力圖**、自動整理、設定與幫助中心）。
- **單檔免安裝可攜版**：Tauri v2 + Rust + 內建 SQLite，無核心驅動、無低階全域鉤子（`WH_KEYBOARD_LL` / `WH_MOUSE_LL`），100% 本地資料。

---

## 📥 下載與建置

前往 [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) 下載 `TuckDesk-v1.1.0-windows-x64.exe`（Windows 10/11 x64，免安裝，附 `SHA256SUMS.txt`）。

```powershell
pnpm install
pnpm tauri dev
pnpm build:portable
```

## 🆕 v1.1.0 更新

- 🎨 **全主題文字對比度修復**：修復工業冷軋鋼、賽博朋克等深色主題下便籤任務輸入框與未完成任務文字對比度過低，同步優化胡桃木、古籍書房、中國鏤雕等皮膚的桌面貼紙標題輸入框可讀性。
- 📦 **Box 未開啟狀態雙擊直達**：Box 收起時雙擊任意應用 / 檔案 / 圖片 / 便籤小圖示，即可直接開啟或還原對應項目，無需先展開 Box。

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** —— 桌面再亂，也只是一個抽屜的距離。

</div>
