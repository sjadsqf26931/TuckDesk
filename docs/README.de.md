<div align="center">

# 🗄️ TuckDesk

### Eine physische Schublade am Rand Ihres Windows-Bildschirms — alles verstauen, exakt an Ort und Stelle zurückholen

**App-Fenster · lokale Dateien · Web-Bilder & GIFs · Links · Screenshots · Haftnotizen.**
**An den Bildschirmrand ziehen zum Verstauen, zu Boxen gruppieren und jederzeit exakt wiederherstellen.**

<p>
  <a href="../README.md">简体中文</a> ·
  <a href="./README.en.md">English</a> ·
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <a href="./README.ru.md">Русский</a> ·
  <a href="./README.es.md">Español</a> ·
  <strong>Deutsch</strong> ·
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
  <img src="https://img.shields.io/badge/Portable-Einzeldatei%2C%20keine%20Installation-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ v1.1.0 herunterladen (Einzeldatei-EXE, portabel)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Desktop-Symbole verstauen" />
<br/><sub>Desktop-Symbole verstauen</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="App-Fenster verstauen" />
<br/><sub>App-Fenster verstauen</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Web-Bilder verstauen" />
<br/><sub>Web-Bilder verstauen</sub>
</p>

</div>

---

## ✨ Highlights

### 📦 Box-Raumordner-System (Neu in v1.0.0)

Fassen Sie zusammengehörige Fenster, Dateien, Screenshots und Notizen wie Ordner auf dem Smartphone zusammen:

- **Überlappen zum Erstellen**: Eine Karte ca. `0,5s` über eine andere halten und loslassen — eine **Box** entsteht automatisch; auf eine bestehende Box ziehen zum Hinzufügen.
- **Quadratischer Organizer**: Geschlossen ein festes 125%-Quadrat im Stil des aktiven Skins — oberes Drittel für den Namen (Doppelklick zum Umbenennen), untere zwei Drittel als 4-Spalten-Symbolgitter (`···` bei Überlauf).
- **Zoom- & Schwenkbereich**: Ein Klick öffnet den adaptiven quadratischen Arbeitsbereich. Leere Fläche ziehen zum Schwenken, Mausrad zum Zoomen (`45%`–`180%`, Doppelklick setzt zurück). Minimalistische Eck-Kugeln bleiben fest unten rechts.
- **Zwei-Zonen-Herausziehen & Fenster-Rückkehrmemory**: Über den Box-Rand ziehen legt die Karte zurück in die Schublade; bis zum Schubladenrand ziehen stellt Fenster direkt auf dem Desktop wieder her. Freigegebene Fenster merken sich ihre exakte `HWND + PID` (selbst bei mehreren Explorer-Fenstern) und kehren beim erneuten Verstauen automatisch in ihre Box zurück; beim Schließen des Fensters wird die Bindung gelöscht.
- **Dauerhafte Box-Notizen**: Notizen in einer Box verschwinden nicht am nächsten Tag; beim Zurücklegen auf Desktop/Schublade behalten sie ihr ursprüngliches Erstellungsdatum.

### 🧲 Universelles OLE Drag-and-Drop & animierte GIFs/WebP

- **Lokale Dateien**: Natives Windows OLE (`IDropTarget` / `IDataObject`) — speichert nur Pfadreferenzen ohne große Kopien; direkt in Messenger/Apps herausziehen.
- **Alle Bildformate & native Animationen (bis 50 MB)**: 3-Stufen-Decoder (`resvg` SVG + Rust `image` + Windows WIC) für PNG, JPEG, WebP, GIF, SVG, AVIF, HEIC. **Animierte GIFs und WebP laufen nativ**.
- **Zwischenablage**: `Ctrl + V` auf leerer Fläche erkennt Bilder, Links, Text und Dateien automatisch.

### 🪟 Fenster verstauen, präzise wiederherstellen & EcoQoS

- `Alt + Shift + S` oder Titelleiste an den Bildschirmrand ziehen — versteckt das Fenster mit App-Icon; Herausziehen oder Doppelklick **stellt Position und Größe exakt wieder her**.
- **EcoQoS-Energiesparmodus**: Automatische Hintergrund-Drosselung (Docker / WSL geschützt); Selbstheilung bei extern wiedergeöffneten/geschlossenen Fenstern sowie Schließen per Rechtsklick.

### 📸 Screenshots mit Anmerkungen & 📝 30%-Klickdurchlass-Notizen

- `Alt + Shift + A` mit Fenster-Einrastung, Markierungswerkzeugen und automatischer Zwischenablage-Kopie.
- Notizen mit verschachtelten Aufgaben, Drag-Schutz in der Schublade und `.md`/`.txt`-Export; auf dem Desktop **blenden sie nach 2 s auf 30 % ab und lassen Klicks durch** (Doppelklick weckt sie auf).

### 🎨 9 synchronisierte Skins & 60fps-Physik

- **Nordische Eiche · Walnuss & Messing · Industriestahl · Bibliotheksschrank · Französische Creme · Cyberpunk 2077 · Liquid Glass · Bauhaus · Chinesisches Palisander-Schnitzwerk** — Schublade, Griff, Karten, Boxen und Desktop-Sticker wechseln synchron.
- 60fps GPU-Drag, `Ctrl`-Mehrfachauswahl, Ein-Klick-Kugeln unten rechts, GitHub-Aktivitäts-Heatmap.
- **Portabel als einzelne `.exe`**: Tauri v2 + Rust + SQLite, keine Kernel-Treiber, keine Low-Level-Hooks (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), 100 % lokal.

---

## 📥 Download & Build

Laden Sie `TuckDesk-v1.1.0-windows-x64.exe` unter [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) herunter (Windows 10/11 x64, portabel, inkl. `SHA256SUMS.txt`).

```powershell
pnpm install
pnpm tauri dev
pnpm build:portable
```

## 🆕 Neu in v1.1.0

- 🎨 **Textkontrast in allen Skins**: Niedriger Kontrast bei Aufgaben-Eingabefeldern und offenen Aufgaben in dunklen Skins (z. B. Industriestahl, Cyberpunk 2077) behoben; Titel-Eingabefelder von Desktop-Stickern in den Skins Walnuss, Bibliothek und Chinesisches Schnitzwerk besser lesbar.
- 📦 **Doppelklick-Start aus geschlossener Box**: Doppelklick auf ein App- / Datei- / Bild- / Notiz-Symbol einer eingeklappten Box öffnet oder stellt das Element direkt wieder her, ohne die Box erst zu öffnen.

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — egal wie voll Ihr Desktop ist, Ordnung ist nur eine Schublade entfernt.

</div>
