<div align="center">

# 🗄️ TuckDesk

### Eine physische Schublade, versteckt am Rand Ihres Windows-Bildschirms — alles hineinpacken und exakt so wieder herausholen, wie es war

**Dateien · Bilder aus dem Web · Links · Screenshots · Haftnotizen · sogar ganze App-Fenster.**
**An den Bildschirmrand ziehen, um sie zu verstauen; wieder herausziehen, und alles kehrt an seinen Platz zurück.**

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
  <img src="https://img.shields.io/badge/Portable-Eine%20Datei%2C%20keine%20Installation-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Neueste Version herunterladen (einzelne exe, keine Installation)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Desktop-Symbole verstauen" />
<br/><sub>Desktop-Symbole verstauen</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="App-Fenster verstauen" />
<br/><sub>App-Fenster verstauen</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Webbilder verstauen" />
<br/><sub>Webbilder verstauen</sub>
</p>

</div>

---

## 🤔 Welches Problem löst es?

Desktops werden unordentlich und Taskleisten voll:

- Temporäre Dateien, Bilder aus dem Web und Links lassen sich nur lästig ablegen — und gehen leicht verloren, wenn man den Tab schließt.
- Ein Dutzend App-Fenster sind offen, man nutzt zwei oder drei, und der Rest frisst im Hintergrund RAM und Platz auf der Taskleiste.
- Man möchte einen Screenshot als Referenz auf dem Desktop anpinnen, ohne einen aufgeblähten Bildbetrachter zu öffnen.
- Haftnotiz-Apps sind entweder zu schwerfällig oder blockieren alles, was darunter liegt.

**TuckDesk packt alle vier Aufgaben in eine einzige Schublade.** Sie dockt als realistische Schublade aus hellem Eichenholz am linken oder rechten Bildschirmrand an und bleibt völlig unsichtbar, bis man mit der Maus gegen den Rand stößt (oder `Alt + Q` drückt). Zurückschieben, und der Desktop ist wieder sauber.

---

## ✨ Highlights

### 🧲 Universelles Drag-and-Drop (neu in v0.3.0)

Echtes „alles hineinziehen, alles herausziehen“, gebaut auf nativem Windows-OLE-Drag-and-Drop — keine WebView-Imitation:

- **Lokale Dateien / Desktop-Symbole**: auf das Rand-Signal „Datei verstauen“ oder direkt in die Schublade ziehen. Gespeichert wird nur eine Pfadreferenz, keine Kopien großer Dateien; eine Karte wieder herausziehen, um sie an WeChat oder eine beliebige externe App zu senden.
- **Bilder aus dem Web / SVG**: direkt aus Chrome / Edge ziehen. Ein Platzhalter erscheint sofort, das Bild lädt asynchron im Hintergrund und nimmt sein natürliches Seitenverhältnis an. Beim Herausziehen `Shift` halten, um die Originaldatei zu senden. Rechtsklick zum erneuten Versuch, zum Öffnen der Quellseite oder zum Kopieren des Bildes.
- **Zwischenablage**: `Ctrl + V` auf freier Fläche in der Schublade drücken — Bilder, Links, reiner Text und kopierte Dateien werden automatisch erkannt.

### 🪟 Fenster verstauen mit Wiederherstellung an Ort und Stelle

- Auf ein beliebiges App-Fenster zeigen und `Alt + Shift + S` drücken oder seine Titelleiste an das Rand-Signal „Fenster verstauen“ ziehen — das Fenster wird zu einer Screenshot-Karte in der Schublade und das echte Fenster versteckt sich.
- Die Karte herausziehen (oder doppelklicken), und das Fenster **spielt sich exakt an seine ursprüngliche Position und in seiner ursprünglichen Größe zurück**.
- **Sanfte Hintergrundeffizienz**: Verstaute Fenster erhalten automatisch EcoQoS + unterdurchschnittliche Speicherpriorität (Docker / WSL sind vor Drosselung geschützt) und kehren bei der Wiederherstellung zur vollen Geschwindigkeit zurück. Verstaut heißt wirklich Ressourcen sparen, nicht nur unsichtbar sein.
- Alles auf einmal aus dem Tray oder über die „Alles wiederherstellen“-Kugel zurückholen; verwaiste Screenshot-Caches werden beim Beenden oder nach einem Absturz bereinigt.

### 📸 Schnelle Aufnahme & Anpinnen auf dem Desktop

- `Alt + Shift + A` zum Aufnehmen: Beim Darüberfahren rastet die Auswahl an Fenstergrenzen ein, oder einen freien Bereich ziehen.
- Annotationsleiste im WeChat-Stil: Rechteck, Ellipse, Pfeil, Stift, Pixelmosaik, 3 Linienstärken, Rückgängig mit `Ctrl + Z`.
- Ob man „in der Schublade verstauen“, „auf dem Desktop anpinnen“ oder „kopieren“ wählt — eine Kopie landet immer in der Zwischenablage.
- Angepinnte Screenshots lassen sich an jeder Ecke skalieren und beim Darüberfahren zurück in die Schublade verstauen.

### 📝 Haftnotizen mit verschachtelten To-dos

- Freie Textblöcke und gestrichelte Aufgabengruppen wechseln sich beliebig ab: mit `+` eine Aufgabe an der Cursorposition einfügen, an jede Gruppe anhängen, per Doppelklick direkt bearbeiten, per Klick auf die Checkbox abschließen.
- Eine Notiz auf den Desktop ziehen: Größenänderung in 8 Richtungen, Aufrollen zu einer Titelleiste, und **nach 2 Sekunden ohne Maus blendet sie auf 30 % Deckkraft mit Klick-Durchlässigkeit aus**, sodass sie die App darunter nie blockiert. Doppelklick weckt sie wieder auf.
- Export als `.md` / `.txt` über den nativen Windows-Speicherdialog.

### 🗄️ Echte Schubladenphysik

- Zweimal mit der Maus gegen den angedockten Rand stoßen oder `Alt + Q` drücken, und die Schublade fährt heraus; die leere Platte zum Rand hin schnippen, um sie zuzuschieben.
- Den schwarzen runden Griff ziehen, um die Größe zwischen `1/3` und `2/3` des Bildschirms zu ändern (wird gemerkt), links oder rechts andocken.
- Karten lassen sich frei ziehen, stapeln und aufräumen; Fenster-/Bildkarten skalieren an den Ecken (`100%`–`220%`) und rotieren mit Rechts-Ziehen um 360° (`Shift` rastet bei 15° ein).
- Doppelklick auf die Raster-Kugel räumt alles automatisch in den sichtbaren Schubladenbereich auf.

### 🗓️ Aktivitäts-Heatmap & Filter

- Eine Heatmap im GitHub-Stil: Doppelklick auf die Kalender-Kugel und Klick auf einen beliebigen Tag, um die Notizen und Bilder dieses Tages erneut anzusehen.
- Schnelle Kategoriefilter: Alle / Fenster / Notizen / Bilder / Dateien.
- Jeden Shortcut und den Datenort in den Einstellungen anpassen; ein Klick bereinigt tote Dateiverknüpfungen.

### 🎓 Anfängerfreundlich

- Ein interaktives Onboarding in 3 Stufen: Schublade öffnen, eine Datei hineinziehen, ein Fenster verstauen, eine Aufnahme machen, ein Bild aus dem Web hineinziehen — Lernen durch Ausprobieren.
- Eingebautes Hilfezentrum mit unaufdringlichen Hinweisen auf neue Funktionen; das Tutorial jederzeit wiederholen.

### 🪶 Architektur mit minimaler Einmischung

- **Portabel in einer Datei**: Tauri v2 + Rust, statisch gelinkte MSVC-Runtime, gebündeltes SQLite. Eine `.exe` herunterladen, doppelklicken, fertig — kein Installer, keine Abhängigkeiten, keine Treiber.
- **Kein Kernel-Treiber, keine Prozessinjektion, keine Low-Level-Global-Hooks für Tastatur/Maus** (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), was Konflikte mit Spielen und Anti-Cheat-Systemen minimiert.
- Einzelinstanz-Sperre + Steuerung über den System-Tray (öffnen/schließen, Stumm-Modus, Dock-Seite wechseln, alles wiederherstellen, beenden); optionaler Start beim Hochfahren.
- Jede Version wird mit `SHA256SUMS.txt` ausgeliefert, damit Downloads verifiziert werden können.

---

## ⌨️ Shortcuts & Gesten

| Aktion | Wie |
| :--- | :--- |
| Schublade öffnen / schließen | Zweimal gegen den angedockten Rand stoßen oder `Alt + Q` |
| Schublade zuschieben | Linke Taste auf leerer Platte halten, zum Rand hin schnippen |
| Schublade skalieren (`1/3`–`2/3`) | Den schwarzen runden Griff ziehen |
| Das Fenster unter dem Cursor verstauen | `Alt + Shift + S` oder seine Titelleiste an das Rand-Signal ziehen |
| Schnelle Aufnahme | `Alt + Shift + A` |
| Einfügen-verstauen (Bild / Link / Text / Datei) | `Ctrl + V` auf freier Fläche in der Schublade |
| Ein verstautes Fenster an Ort und Stelle wiederherstellen | Die Karte aus der Schublade ziehen oder doppelklicken |
| Die Originaldatei eines Web-Bildes senden | Beim Herausziehen der Karte `Shift` halten |
| Eine Karte rotieren | Rechts-Ziehen (`Shift` rastet bei 15° ein) |
| Karten automatisch aufräumen | Doppelklick auf die Raster-Kugel |

> Alle Shortcuts sind in den Einstellungen anpassbar.

---

## 📥 Herunterladen & verwenden

1. Die neueste `TuckDesk-vX.Y.Z-windows-x64.exe` aus den [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) holen;
2. Per Doppelklick ausführen — keine Installation; das Onboarding in 3 Stufen führt durch die Grundlagen;
3. (Optional) den Download gegen die `SHA256SUMS.txt` auf derselben Seite verifizieren.

> Anforderungen: Windows 10 / 11 (x64). Alle Daten bleiben lokal; nichts wird hochgeladen.

---

## 🆕 Changelog

### v0.3.0 — Universelles Drag-and-Drop

- 🧲 **Universelles Drag-and-Drop**: lokale Dateien, Desktop-Symbole, Bilder aus dem Web (inkl. SVG), Links und Zwischenablage-Inhalte — auf das Rand-Signal oder in die Schublade ziehen; herausziehen, um an WeChat/externe Apps zu senden, `Shift`-Ziehen für Originaldateien.
- 🖼️ **Asynchrone Bildkarten**: Download im Hintergrund, Ladeplatzhalter, erneuter Versuch bei Fehlern, Quellseite öffnen.
- 🎓 **Onboarding in 3 Stufen + Hilfezentrum** mit interaktiver Aufgabenliste und Hinweisen auf neue Funktionen.
- 🧹 **Aufräumen innerhalb des sichtbaren Bereichs**: Ein Klick räumt Karten innerhalb des aktuell sichtbaren Schubladenbereichs auf.

### v0.2.0 — Signal & Effizienz

- 🎈 **Rand-Signal zum Verstauen**: Das Ziehen eines Fensters/einer Datei an den Bildschirmrand ruft die Ziele „Fenster verstauen / Datei verstauen“ herbei; loslassen zum Verstauen.
- 🔋 **Sanfte EcoQoS-Effizienz**: Verstaute Fenster fallen in den Effizienzmodus + niedrige Speicherpriorität (Docker / WSL geschützt), volle Geschwindigkeit bei der Rückkehr.
- 🗓️ **Aktivitäts-Heatmap & Kategoriefilter**; umfassende Leistungs- und UX-Politur.

### v0.1.0 — Erste Version

- 🗄️ Physische Schubladeninteraktion, Fenster verstauen mit Wiederherstellung an Ort und Stelle, verschachtelte Notiz-/To-do-Karten, freies Stapeln/Skalieren/Rotieren von Karten, portabler Build in einer Datei.

---

## 🏗️ Tech-Stack

| Ebene | Tech |
| :--- | :--- |
| Frontend | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Radix UI · Zustand |
| Backend | Tauri v2 · Rust · `windows-rs` (Win32 / OLE-Drag-and-Drop / EcoQoS) · SQLite (`rusqlite` gebündelt) · `xcap`-Aufnahme |
| Release | GitHub Actions baut die portable exe in einer Datei + SHA-256-Prüfsummen |

Bewusste Designentscheidungen:

- **Natives OLE-Drag-and-Drop** (`IDropTarget` / `IDataObject`) statt WebView-Simulation — das ist es, was Bilder aus einem Browser hinein- und Dateien zu WeChat herausziehen lässt.
- **Keine Low-Level-Global-Hooks** — die Randerkennung nutzt Fensterbotschaften und Hot-Zone-Polling und bleibt fern von Anti-Cheat-Territorium.
- **Vollständig lokale Daten** — SQLite + lokaler Blob-Speicher; kein Konto, keine Cloud-Synchronisierung, keine Telemetrie.

---

## 🔨 Lokal bauen (Windows)

Anforderungen: Node.js 20+ mit `pnpm`; Rust (`stable-x86_64-pc-windows-msvc`) und Visual-Studio-C++-Build-Tools.

```powershell
# Frontend-Abhängigkeiten installieren
pnpm install

# Im Dev-Modus ausführen
pnpm tauri dev

# Die portable exe in einer Datei bauen (Ausgabe: dist-portable\SideTray.exe)
pnpm build:portable
```

---

## 🤝 Mitwirken

Issues und PRs sind willkommen — bei Bugs bitte die Windows-Version, Schritte zur Reproduktion und nach Möglichkeit eine Bildschirmaufnahme angeben; für Funktionsideen zuerst ein Issue öffnen, damit wir den Anwendungsfall besprechen können.

Wenn TuckDesk Ihren Desktop aufgeräumt hat, ist ein ⭐ die beste Ermutigung für den Autor.

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — wie unordentlich Ihr Desktop auch wird, er ist eine Schublade vom Saubersein entfernt.

</div>
