<div align="center">

# 🗄️ TuckDesk

### Физический выдвижной ящик у края экрана Windows — сложите что угодно и верните точно на место

**Окна приложений · локальные файлы · веб-изображения и GIF · ссылки · скриншоты · заметки.**
**Перетащите к краю экрана, соберите в Боксы (Box) и доставайте обратно в исходную позицию.**

<p>
  <a href="../README.md">简体中文</a> ·
  <a href="./README.en.md">English</a> ·
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <strong>Русский</strong> ·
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
  <img src="https://img.shields.io/badge/Portable-Один%20файл%2C%20без%20установки-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Скачать релиз v1.0.0 (один exe, без установки)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Сохранение значков" />
<br/><sub>Сохранение файлов и значков</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Скрытие окон" />
<br/><sub>Скрытие окон приложений</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Веб-изображения" />
<br/><sub>Сохранение веб-изображений</sub>
</p>

</div>

---

## ✨ Ключевые возможности

### 📦 Система пространственных боксов Box (Новое в v1.0.0)

Объединяйте окна, файлы, скриншоты и заметки одной задачи так же просто, как папки на смартфоне:

- **Автосоздание наложением**: наведите одну карточку на другую и удерживайте ~`0.5с` — при отпускании создастся **Box**; перетащите на существующий Box, чтобы положить внутрь.
- **Квадратный органайзер**: в закрытом виде — фиксированный квадрат 125% в стиле текущей темы; верхняя треть — название (двойной клик для переименования), нижние две трети — сетка иконок по 4 в ряд (`···` при переполнении).
- **Панорамирование и масштаб внутри бокса**: клик открывает адаптивное квадратное пространство. Перетаскивание пустого фона двигает холст, колесо мыши масштабирует (`45%`–`180%`, двойной клик сбрасывает). Минималистичные кнопки-сферы закреплены в правом нижнем углу и не масштабируются.
- **Двухзонный вывод и память возврата окон**: вытяните за рамку бокса — вернётся в ящик; вытяните за внешний край ящика — сразу откроет окно на рабочем столе. Окна запоминают свой `HWND + PID` (различают даже несколько окон Проводника) и при повторном скрытии автоматически возвращаются в свой Box; после закрытия окна привязка очищается.
- **Постоянные заметки в боксе**: заметки внутри Box не скрываются со сменой дня; при возврате на рабочий стол или в ящик сохраняют исходную дату создания.

### 🧲 Универсальный OLE Drag-and-Drop и анимация GIF/WebP

- **Локальные файлы**: нативный Windows OLE (`IDropTarget` / `IDataObject`) — хранит только ссылки без копирования гигабайтных файлов; перетаскивайте обратно прямо в мессенджеры и другие приложения.
- **Все форматы изображений и нативные GIF/WebP (до 50 МБ)**: 3-уровневый декодер (`resvg` SVG + Rust `image` + Windows WIC) с поддержкой PNG, JPEG, WebP, GIF, SVG, AVIF, HEIC. **Анимированные GIF и WebP воспроизводятся нативно**.
- **Умная вставка**: `Ctrl + V` на пустом месте ящика автоматически распознаёт картинки, ссылки, текст и файлы.

### 🪟 Скрытие окон, точное восстановление и EcoQoS

- `Alt + Shift + S` или перетаскивание заголовка окна к краю экрана скрывает окно в карточку с его нативной иконкой; перетаскивание обратно или двойной клик **возвращает окно в исходную позицию и размер**.
- **EcoQoS энергосбережение**: автоматический режим энергоэффективности для скрытых окон (Docker / WSL защищены); автоочистка при выходе приложения и закрытие окна из контекстного меню.

### 📸 Скриншоты с аннотациями и 📝 Заметки с клик-сквозь (30%)

- `Alt + Shift + A` — захват с привязкой к окнам, аннотации (рамка, стрелка, кисть, мозаика) и автоматическое копирование в буфер обмена.
- Заметки с вложенными задачами, защитой от случайного ввода при перетаскивании, экспортом `.md` / `.txt`; на рабочем столе через 2 секунды **становятся на 30% прозрачными и пропускают клики** (двойной клик пробуждает).

### 🎨 9 синхронизированных скинов и плавная физика

- **Скандинавский дуб · Орех и латунь · Холоднокатаная сталь · Библиотечный каталог · Французский крем · Cyberpunk 2077 · Liquid Glass · Баухаус · Китайская резьба по красному дереву** — ящик, физическая ручка, карточки, боксы и стикеры меняются синхронно.
- Плавное перетаскивание 60fps GPU, мультивыбор через `Ctrl`, кнопки-сферы по одиночному клику, тепловая карта активности в стиле GitHub.
- **Портативный один `.exe`**: Tauri v2 + Rust + SQLite, без драйверов ядра и низкоуровневых хуков (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), 100% локальные данные.

---

## 📥 Скачивание и сборка

Скачайте `TuckDesk-v1.0.0-windows-x64.exe` в [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) (Windows 10/11 x64, без установки, с `SHA256SUMS.txt`).

```powershell
pnpm install
pnpm tauri dev
pnpm build:portable
```

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — каким бы загруженным ни был рабочий стол, до порядка один ящик.

</div>
