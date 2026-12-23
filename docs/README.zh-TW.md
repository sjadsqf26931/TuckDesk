<div align="center">

# 🗄️ TuckDesk

### 藏在 Windows 螢幕邊緣的實體抽屜 —— 什麼都能塞進去，拿出來還是原來的樣子

**檔案 · 網頁圖片 · 連結 · 截圖 · 便利貼 · 甚至整個應用程式視窗。**
**拖到螢幕邊緣就能收納；拖出來，一切回到原位。**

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
  <img src="https://img.shields.io/badge/Portable-單一檔案%2C免安裝-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ 下載最新版（單一 exe，免安裝）</strong></a>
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

## 🤔 它解決什麼問題？

桌面越用越亂，工作列越開越滿：

- 暫存檔案、網頁圖片和連結，歸檔起來很麻煩——分頁一關又容易找不到。
- 開了十幾個應用程式視窗，真正在用的只有兩三個，其餘在背景吃記憶體、占工作列。
- 想把截圖釘在桌面上對照，又不想開一個臃腫的看圖程式。
- 便利貼軟體要嘛太重，要嘛擋住底下的東西。

**TuckDesk 把這四件事塞進一個抽屜裡。** 它以寫實的淺色橡木抽屜形態停靠在螢幕左邊或右邊，平時完全隱形；用滑鼠撞一下邊緣（或按 `Alt + Q`）抽屜就滑出來。推回去，桌面恢復乾淨。

---

## ✨ 功能亮點

### 🧲 萬物拖放（v0.3.0 新功能）

真正的「什麼都能拖進來、什麼都能拖出去」，基於 Windows 原生 OLE 拖放實作，不是網頁模擬：

- **本機檔案 / 桌面圖示**：拖到邊緣的「收文件」浮標，或直接拖進抽屜。只保存路徑參照，不複製大檔案；把卡片拖出來就能傳給微信或任何外部應用程式。
- **網頁圖片 / SVG**：直接從 Chrome / Edge 拖入。先顯示載入框，圖片在背景非同步下載，完成後按原始比例呈現。按住 `Shift` 拖出可傳送原始檔案。按右鍵可重試下載、開啟來源網頁或複製圖片。
- **剪貼簿**：在抽屜空白處按 `Ctrl + V`，圖片、連結、純文字和已複製的檔案都會自動辨識。

### 🪟 視窗收納與原位還原

- 滑鼠指向任意應用程式視窗按 `Alt + Shift + S`，或把視窗標題列拖到邊緣的「收窗口」浮標——視窗變成截圖卡片收進抽屜，本體隱藏。
- 把卡片拖出來（或按兩下），視窗**按原始位置與大小精準還原**回桌面。
- **溫和的背景節能**：收納後的視窗自動套用 EcoQoS + 較低的記憶體優先權（Docker / WSL 會被保護，不會被誤降速），還原時立刻恢復全速。收納不只是「看不見」，是真的省資源。
- 從系統匣或「全部還原」木球一鍵還原所有視窗；孤兒截圖快取會在結束程式或當機復原時自動清理。

### 📸 快速截圖與桌面釘圖

- `Alt + Shift + A` 截圖：滑鼠停留自動吸附視窗邊界，也可以自由拖曳框選。
- 微信風格標註工具列：矩形、橢圓、箭頭、畫筆、像素馬賽克、3 檔線寬、`Ctrl + Z` 復原。
- 不管選「存入抽屜」「釘在桌面」還是「複製」，都會預設複製一份到剪貼簿。
- 釘在桌面的截圖可從四角等比例縮放，滑鼠停留即可收回抽屜。

### 📝 便利貼與待辦事項自由嵌套

- 自由文字區塊與虛線任務組任意交錯：用 `+` 在游標處插入任務、向任一任務組追加待辦、按兩下就地編輯、點核取方塊完成。
- 把便利貼拖到桌面：8 個方向自由縮放、捲簾收合為標題列；**滑鼠離開 2 秒後自動淡化為 30% 不透明並開啟點擊穿透**，不擋底層應用程式操作，按兩下立刻喚醒編輯。
- 透過 Windows 原生另存新檔對話方塊匯出為 `.md` / `.txt`。

### 🗄️ 真實的抽屜物理手感

- 用滑鼠快速撞擊停靠邊緣 2 次，或按 `Alt + Q`，抽屜滑出；在空白木板處向邊緣快滑即可推關。
- 拖動黑色圓拉手在螢幕 `1/3` ~ `2/3` 之間調整寬度（自動記憶），可停靠左邊或右邊。
- 卡片可在抽屜內任意拖曳、堆疊、整理；視窗/圖片卡片可從四角等比例縮放（`100%` ~ `220%`），按住右鍵拖曳可 360° 旋轉（按住 `Shift` 按 15° 吸附）。
- 按兩下網格木球，一鍵把所有卡片整齊歸位到目前可見的抽屜範圍內。

### 🗓️ 活動熱力圖與分類篩選

- GitHub 風格熱力圖：按兩下日曆木球打開，點任意一天回顧當天建立的便利貼與圖片。
- 分類快速切換：全部 / 視窗 / 便利貼 / 圖片 / 檔案。
- 設定中可自訂所有快速鍵與資料儲存位置，一鍵清理已失效的檔案捷徑。

### 🎓 新手友善

- 三階段互動式新手引導：親自呼出抽屜、拖入檔案、收納視窗、截圖、拖入網頁圖片——做完即學會。
- 內建說明中心，新功能上線有非侵入式的熱點提示，隨時可重播教學。

### 🪶 低干擾架構

- **單一檔案免安裝**：Tauri v2 + Rust，靜態連結 MSVC 執行階段、內建 SQLite。下載一個 `.exe` 按兩下就能用，免安裝、免相依套件、免驅動程式。
- **無核心驅動程式、無處理程序注入、無低階全域鍵盤/滑鼠掛鉤**（`WH_KEYBOARD_LL` / `WH_MOUSE_LL`），盡可能降低與遊戲及反作弊系統的衝突。
- 單一執行個體鎖 + 系統匣管理（開啟/收起、靜默模式、切換停靠邊、全部還原、結束）；支援開機自動啟動。
- 每個 Release 都附帶 `SHA256SUMS.txt`，下載可驗證完整性。

---

## ⌨️ 快速鍵與手勢

| 功能 | 觸發方式 |
| :--- | :--- |
| 開啟 / 收起抽屜 | 滑鼠快速撞擊停靠邊緣 2 次，或 `Alt + Q` |
| 推關抽屜 | 在空白木板處按住左鍵，向停靠邊快滑 |
| 調整抽屜寬度（`1/3` ~ `2/3`） | 拖動黑色圓拉手 |
| 收納游標指向的視窗 | `Alt + Shift + S`，或把標題列拖到邊緣浮標 |
| 快速截圖 | `Alt + Shift + A` |
| 貼上收納（圖片 / 連結 / 文字 / 檔案） | 在抽屜空白處按 `Ctrl + V` |
| 原位還原收納的視窗 | 把卡片拖出抽屜，或按兩下卡片 |
| 傳送網頁圖片的原始檔案 | 按住 `Shift` 把卡片拖出抽屜 |
| 旋轉卡片 | 按住右鍵拖曳（`Shift` 按 15° 吸附） |
| 自動整理卡片 | 按兩下網格木球 |

> 所有快速鍵都可在設定中自訂。

---

## 📥 下載與使用

1. 到 [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) 下載最新版 `TuckDesk-vX.Y.Z-windows-x64.exe`；
2. 按兩下執行——免安裝，三階段新手引導會帶你熟悉基本操作；
3. （可選）對照同一頁的 `SHA256SUMS.txt` 驗證下載檔案。

> 系統需求：Windows 10 / 11（x64）。所有資料都保存在本機，不上傳任何內容。

---

## 🆕 更新紀錄

### v0.3.0 — 萬物拖放

- 🧲 **萬物拖放**：本機檔案、桌面圖示、網頁圖片（含 SVG）、連結與剪貼簿內容，拖到邊緣浮標或抽屜即收納；拖出可傳給微信/外部應用程式，`Shift` 拖出傳送原始檔案。
- 🖼️ **非同步圖片卡片**：背景下載、載入佔位、失敗重試、開啟來源網頁。
- 🎓 **三階段新手引導 + 說明中心**，含互動式任務清單與新功能熱點提示。
- 🧹 **可視範圍內自動整理**：一鍵整理卡片並限制在目前可見的抽屜範圍內。

### v0.2.0 — 浮標與節能

- 🎈 **邊緣收納浮標**：拖動視窗/檔案到螢幕邊緣即出現「收窗口 / 收文件」目標，放開即完成收納。
- 🔋 **EcoQoS 溫和節能**：收納視窗自動降為能效模式 + 低記憶體優先權（保護 Docker / WSL），還原即恢復全速。
- 🗓️ **活動熱力圖與分類篩選**；整體效能與互動打磨。

### v0.1.0 — 初版發布

- 🗄️ 實體抽屜互動、視窗收納與原位還原、便利貼待辦嵌套、卡片自由堆疊/縮放/旋轉、單一檔案免安裝版。

---

## 🏗️ 技術架構

| 層 | 技術 |
| :--- | :--- |
| 前端 | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Radix UI · Zustand |
| 後端 | Tauri v2 · Rust · `windows-rs`（Win32 / OLE 拖放 / EcoQoS）· SQLite（`rusqlite` bundled）· `xcap` 截圖 |
| 發布 | GitHub Actions 自動建置單一檔案免安裝版 + SHA-256 校驗 |

刻意的設計取捨：

- **原生 OLE 拖放**（`IDropTarget` / `IDataObject`）而非 WebView 模擬——所以才能從瀏覽器把圖片拖進來、把檔案拖去微信。
- **不用低階全域掛鉤**——邊緣偵測走視窗訊息與熱區輪詢，避開反作弊誤判的範圍。
- **資料全在本機**——SQLite + 本機 blob 儲存；無帳號、無雲端同步、無遙測。

---

## 🔨 本機建置（Windows）

系統需求：Node.js 20+ 與 `pnpm`；Rust（`stable-x86_64-pc-windows-msvc`）與 Visual Studio C++ 建置工具。

```powershell
# 安裝前端相依套件
pnpm install

# 啟動開發模式
pnpm tauri dev

# 建置單一檔案免安裝版（輸出至 dist-portable\SideTray.exe）
pnpm build:portable
```

---

## 🤝 參與貢獻

歡迎 Issue 與 PR——回報 bug 請附上 Windows 版本、重現步驟，如果方便也附上螢幕錄影；功能建議請先開 Issue 聊聊使用情境，避免白寫。

如果 TuckDesk 幫你把桌面收乾淨了，點個 ⭐ 是對作者最大的鼓勵。

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** —— 桌面再亂，也只是一個抽屜的距離。

</div>
