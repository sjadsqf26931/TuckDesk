<div align="center">

# 🗄️ TuckDesk

### Un cajón físico oculto en el borde de tu pantalla Windows — guarda cualquier cosa y sácala exactamente como estaba

**Ventanas de apps · archivos locales · imágenes web y GIFs · enlaces · capturas · notas.**
**Arrastra al borde para guardar, agrupa en Cajas (Box) y restaura todo en su posición original.**

<p>
  <a href="../README.md">简体中文</a> ·
  <a href="./README.en.md">English</a> ·
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <a href="./README.ru.md">Русский</a> ·
  <strong>Español</strong> ·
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
  <img src="https://img.shields.io/badge/Portable-Archivo%20único%2C%20sin%20instalación-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Descargar v1.1.0 (exe único, sin instalación)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar iconos" />
<br/><sub>Guardar archivos e iconos</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar ventanas" />
<br/><sub>Guardar ventanas</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar imágenes web" />
<br/><sub>Guardar imágenes web</sub>
</p>

</div>

---

## ✨ Funciones principales

### 📦 Sistema de Cajas espaciales Box (Nuevo en v1.0.0)

Agrupa ventanas, archivos, capturas y notas de una misma tarea igual que carpetas en un teléfono:

- **Superponer para crear**: mantén una tarjeta ~`0,5s` sobre otra y suelta para crear un **Box** automáticamente; suelta sobre un Box existente para meterla dentro.
- **Caja cuadrada abierta**: cerrada muestra un cuadrado fijo al 125 % adaptado al tema activo — tercio superior para el nombre (doble clic para renombrar), dos tercios inferiores con 4 iconos por fila (`···` si hay más).
- **Interior con zoom y desplazamiento**: haz clic para abrir un lienzo cuadrado adaptativo. Arrastra el fondo para mover, rueda del ratón para hacer zoom (`45%`–`180%`, doble clic para restablecer). Botones minimalistas fijos en la esquina inferior derecha.
- **Salida de doble zona y memoria de retorno**: arrastra fuera del marco para volver al cajón; arrastra hasta el borde exterior del cajón para abrir/restaurar directamente en el escritorio. Las ventanas recuerdan su `HWND + PID` exacto (distinguiendo incluso varias ventanas del Explorador) y regresan automáticamente a su Box al volver a guardarlas; al cerrar la ventana se limpia el vínculo.
- **Notas persistentes en Box**: las notas dentro de un Box no se ocultan al cambiar de día; al sacarlas al escritorio o cajón conservan su fecha original de creación.

### 🧲 Arrastrar y soltar OLE universal & GIF/WebP animados

- **Archivos locales**: Windows OLE nativo (`IDropTarget` / `IDataObject`) — solo guarda referencias de ruta sin copiar archivos pesados; arrastra hacia afuera para enviar a cualquier app.
- **Imágenes web en todos los formatos y animaciones nativas (hasta 50 MB)**: decodificador de 3 niveles (`resvg` SVG + Rust `image` + Windows WIC) para PNG, JPEG, WebP, GIF, SVG, AVIF, HEIC. **GIFs y WebP animados se reproducen nativamente**.
- **Portapapeles inteligente**: `Ctrl + V` en espacio vacío detecta imágenes, enlaces, texto y archivos.

### 🪟 Guardado de ventanas, restauración exacta y EcoQoS

- `Alt + Shift + S` o arrastrar la barra de título al borde guarda la ventana con su icono nativo; arrastrar fuera o doble clic **la restaura en su posición y tamaño exactos**.
- **Eficiencia EcoQoS**: reduce automáticamente el consumo en segundo plano (Docker / WSL protegidos); autolimpieza de ventanas cerradas y cierre directo desde el menú contextual.

### 📸 Capturas anotadas y 📝 Notas al 30 % con clic transparente

- `Alt + Shift + A` con ajuste automático a ventanas, herramientas de anotación y copia automática al portapapeles.
- Notas con tareas anidadas, protección contra escritura accidental al arrastrar y exportación `.md` / `.txt`; fijadas en el escritorio **se atenúan al 30 % y dejan pasar los clics** tras 2 s (doble clic para activar).

### 🎨 9 temas sincronizados y física 60fps

- **Roble nórdico · Nogal y latón · Acero industrial · Archivo de biblioteca · Crema francesa · Cyberpunk 2077 · Liquid Glass · Bauhaus · Madera tallada china** — cajón, tirador físico, tarjetas, Cajas y notas de escritorio cambian en sincronía.
- Arrastre GPU 60fps, selección múltiple con `Ctrl`, botones de un solo clic y mapa de calor estilo GitHub.
- **Ejecutable portable único**: Tauri v2 + Rust + SQLite, sin drivers de kernel ni hooks globales de bajo nivel (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), 100 % local.

---

## 📥 Descarga y compilación

Descarga `TuckDesk-v1.1.0-windows-x64.exe` en [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) (Windows 10/11 x64, portable, con `SHA256SUMS.txt`).

```powershell
pnpm install
pnpm tauri dev
pnpm build:portable
```

## 🆕 Novedades en v1.1.0

- 🎨 **Contraste de texto en todos los temas**: corregido el bajo contraste de los campos de tareas y las tareas sin terminar en temas oscuros (p. ej. Acero industrial y Cyberpunk 2077), y mejorada la legibilidad de los títulos de notas en los temas Nogal, Biblioteca y Madera tallada china.
- 📦 **Doble clic desde una Caja cerrada**: haz doble clic en cualquier icono de app / archivo / imagen / nota de una Caja contraída para abrirlo o restaurarlo directamente, sin expandir la Caja.

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — por muy desordenado que esté tu escritorio, el orden está a un cajón de distancia.

</div>
