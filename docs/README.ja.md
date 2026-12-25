<div align="center">

# 🗄️ TuckDesk

### Windows 画面端に隠れる物理引き出し —— あらゆるものを収納し、そのまま元の場所へ取り出せる

**アプリウィンドウ · ローカルファイル · Web 画像/GIF · リンク · スクリーンショット · 付箋を画面端へドラッグして収納。**
**重ねて Box（ボックス）にまとめ、必要な時に元の位置とサイズで即座に復元。**

<p>
  <a href="../README.md">简体中文</a> ·
  <a href="./README.en.md">English</a> ·
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <a href="./README.ru.md">Русский</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <a href="./README.fr.md">Français</a> ·
  <a href="./README.pt.md">Português</a> ·
  <strong>日本語</strong>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><img src="https://img.shields.io/github/v/release/sjadsqf26931/TuckDesk?style=flat-square&color=2ea44f&label=Latest" alt="Latest Release" /></a>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases"><img src="https://img.shields.io/github/downloads/sjadsqf26931/TuckDesk/total?style=flat-square&color=0078D6&label=Downloads" alt="Downloads" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-MSVC%20Static-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
  <img src="https://img.shields.io/badge/Portable-単一ファイル・インストール不要-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ v1.1.0 正式版をダウンロード（単一 exe・インストール不要）</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="デスクトップアイコン収納" />
<br/><sub>デスクトップアイコン収納</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="ウィンドウ収納" />
<br/><sub>ウィンドウ収納</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Web画像収納" />
<br/><sub>Web 画像収納</sub>
</p>

</div>

---

## ✨ 主な機能

### 📦 Box（ボックス）空間収納システム（v1.0.0 新機能）

スマートフォンのフォルダ作成のように、関連するウィンドウ・ファイル・画像・付箋をひとつの収納ボックスにまとめられます：

- **重ねて自動作成**：カードを別カードの上に約 `0.5秒` 重ねて離すと自動で Box を作成。既存の Box に重ねれば中へ収納。
- **正方形オープンボックス表示**：閉じている時は固定 125% の正方形フレーム（9 種スキンに自動連動）。上部 1/3 に名前（ダブルクリックで変更）、下部 2/3 に 1 行 4 個のアイコン一覧（超過時は `···`）。
- **ズーム＆パン対応の内部空間**：クリックで正方形キャンバスを展開。空白ドラッグで移動、ホイールでカーソル中心にズーム（`45%`〜`180%`、ダブルクリックでリセット）。操作オーブは右下に固定されズームの影響を受けません。
- **2 段階ドラッグ取り出し＆ウィンドウ帰属記憶**：ボックス外へドラッグで引き出しへ戻し、引き出し外端までドラッグでデスクトップへ直接復元。ボックスから開いたウィンドウは `HWND + PID` で元のボックスを記憶し（複数のエクスプローラー等も識別）、再収納時に自動で元のボックスへ帰還。ウィンドウを閉じると自動解除。
- **ボックス内永続付箋**：ボックス内の付箋は日付が変わっても非表示になりません。引き出しやデスクトップへ戻すと元の作成日に復帰します。

### 🧲 万能 OLE ドラッグ＆ドロップ＆アニメーション画像対応

- **ローカルファイル**：Windows ネイティブ OLE 実装。パス参照のみ保存し大容量ファイルもコピーせず、外部アプリへ直接ドラッグ送信可能。
- **全形式 Web 画像＆ネイティブ GIF/WebP（最大 50MB）**：`resvg` + Rust `image` + Windows WIC の 3 層デコーダーで PNG / JPEG / WebP / GIF / SVG / AVIF / HEIC に対応。**GIF・アニメーション WebP はそのまま再生＆ドラッグ送信可能**。
- **クリップボード貼り付け**：空きスペースで `Ctrl + V` するだけで画像・リンク・テキスト・ファイルを自動収納。

### 🪟 ウィンドウ収納・元の位置復元＆ EcoQoS 省電力

- `Alt + Shift + S` またはタイトルバーを画面端ビーコンへドラッグして収納。ドラッグ出し・ダブルクリックで**元の位置とサイズに復元**。
- **EcoQoS バックグラウンド省電力**：収納中のウィンドウを自動的に省電力モードへ（Docker / WSL 保護機能付き）。通知で復帰したウィンドウの自動クリーンアップ＆右クリック終了にも対応。

### 📸 注釈付きスクリーンショット＆ 📝 30% クリックスルー付箋

- `Alt + Shift + A` でウィンドウ吸着または範囲選択キャプチャ。矩形・矢印・ペン・モザイク注釈付きで自動的にクリップボードへコピー。
- 付箋はテキストとチェックリストを自由に混在可能。デスクトップ貼付時は**マウスを離して 2 秒後に 30% 透過＋クリックスルー**になり、下のアプリ操作を邪魔しません（ダブルクリックで復帰）。

### 🎨 9 種類の連動スキン＆快適な物理操作

- **北欧ホワイトオーク / ウォールナット真鍮 / インダストリアルスチール / 図書館カードキャビネット / フレンチクリーム / サイバーパンク 2077 / リキッドグラス / バウハウス抽象派 / 中国紅木透かし彫り** の 9 テーマ（専用物理ハンドル・カード・Box・デスクトップ付箋すべて連動）。
- 60fps GPU ドラッグ、`Ctrl` 複数選択一括操作、ワンクリック右下オーブ（カテゴリ絞り込み、GitHub 風アクティビティヒートマップ、自動整列、設定＆ヘルプセンター）。
- **単一ファイルポータブル版**：Tauri v2 + Rust + SQLite。カーネルドライバ・低レベルグローバルフック不使用、完全ローカル保存。

---

## 📥 ダウンロード＆ビルド

[**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) から `TuckDesk-v1.1.0-windows-x64.exe` をダウンロード（Windows 10/11 x64・インストール不要・`SHA256SUMS.txt` 付き）。

```powershell
pnpm install
pnpm tauri dev
pnpm build:portable
```

## 🆕 v1.1.0 の更新

- 🎨 **全テーマの文字コントラスト修正**：インダストリアルスチールやサイバーパンク 2077 など暗色テーマで、付箋のタスク入力欄と未完了タスクの文字が見づらかった問題を修正。ウォールナット・図書館・中国紅木透かし彫りなどでのデスクトップ付箋タイトル入力欄の可読性も改善。
- 📦 **閉じた Box からダブルクリックで直接起動**：Box が閉じた状態でも、アプリ / ファイル / 画像 / 付箋の小アイコンをダブルクリックすれば、Box を開かずに直接起動・復元できます。

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — デスクトップがどれだけ散らかっていても、引き出しひとつで元通り。

</div>
