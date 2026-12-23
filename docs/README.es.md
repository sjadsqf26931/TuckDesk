<div align="center">

# 🗄️ TuckDesk

### Un cajón físico escondido en el borde de tu pantalla de Windows: guarda cualquier cosa y sácala tal como estaba

**Archivos · imágenes web · enlaces · capturas de pantalla · notas adhesivas · incluso ventanas enteras de aplicaciones.**
**Arrástralos al borde de la pantalla para guardarlos; sácalos y todo vuelve a su sitio.**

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
  <img src="https://img.shields.io/badge/Portable-Un%20solo%20archivo%2C%20sin%20instalaci%C3%B3n-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Descargar la última versión (exe de un solo archivo, sin instalación)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar iconos del escritorio" />
<br/><sub>Guardar iconos del escritorio</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar ventanas de aplicaciones" />
<br/><sub>Guardar ventanas de aplicaciones</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar imágenes web" />
<br/><sub>Guardar imágenes web</sub>
</p>

</div>

---

## 🤔 ¿Qué problema resuelve?

El escritorio se desordena y la barra de tareas se llena:

- Los archivos temporales, las imágenes web y los enlaces son molestos de archivar, y fáciles de perder al cerrar la pestaña.
- Hay una docena de ventanas abiertas, usas dos o tres, y el resto consume RAM y espacio en la barra de tareas en segundo plano.
- Quieres una captura de pantalla fijada en el escritorio como referencia, sin abrir un visor de imágenes pesado.
- Las aplicaciones de notas adhesivas son demasiado pesadas o tapan lo que hay debajo.

**TuckDesk mete las cuatro tareas en un solo cajón.** Se acopla al borde izquierdo o derecho de la pantalla como un cajón realista de roble claro, completamente invisible hasta que golpeas el borde con el ratón (o pulsas `Alt + Q`). Empújalo de vuelta y tu escritorio queda limpio otra vez.

---

## ✨ Aspectos destacados

### 🧲 Arrastrar y soltar universal (nuevo en v0.3.0)

Un auténtico «arrastra cualquier cosa dentro, arrastra cualquier cosa fuera», construido sobre el drag-and-drop OLE nativo de Windows, no una imitación en web-view:

- **Archivos locales / iconos del escritorio**: suéltalos sobre la baliza de borde «Guardar archivo» o directamente dentro del cajón. Solo se guarda una referencia a la ruta, sin copias de archivos grandes; arrastra una tarjeta fuera para enviarla a WeChat o a cualquier aplicación externa.
- **Imágenes web / SVG**: arrástralas directamente desde Chrome / Edge. Aparece un marcador al instante, la imagen se descarga de forma asíncrona en segundo plano y se ajusta a su proporción natural. Mantén `Shift` al arrastrar fuera para enviar el archivo original. Clic derecho para reintentar, abrir la página de origen o copiar la imagen.
- **Portapapeles**: pulsa `Ctrl + V` en un espacio vacío del cajón: las imágenes, los enlaces, el texto plano y los archivos copiados se detectan automáticamente.

### 🪟 Guardar ventanas con restauración en su sitio

- Apunta a cualquier ventana de aplicación y pulsa `Alt + Shift + S`, o arrastra su barra de título a la baliza de borde «Guardar ventana»: la ventana se convierte en una tarjeta-captura en el cajón y la ventana real se oculta.
- Arrastra la tarjeta fuera (o haz doble clic) y la ventana **vuelve exactamente a su posición y tamaño originales**.
- **Eficiencia suave en segundo plano**: las ventanas guardadas reciben EcoQoS + prioridad de memoria por debajo de lo normal automáticamente (Docker / WSL están protegidos de la limitación) y vuelven a plena velocidad al restaurarse. Guardado significa ahorrar recursos de verdad, no solo ser invisible.
- Restaura todo de una vez desde la bandeja o la esfera «restaurar todo»; las cachés de capturas huérfanas se limpian al salir o tras recuperarse de un fallo.

### 📸 Captura rápida y fijado en el escritorio

- `Alt + Shift + A` para capturar: al pasar el ratón se ajusta a los bordes de la ventana, o arrastra una región libre.
- Barra de anotaciones estilo WeChat: rectángulo, elipse, flecha, lápiz, mosaico de píxeles, 3 grosores de línea, deshacer con `Ctrl + Z`.
- Elijas «guardar en el cajón», «fijar en el escritorio» o «copiar», una copia siempre llega a tu portapapeles.
- Las capturas fijadas se escalan desde cualquier esquina y vuelven al cajón al pasar el ratón por encima.

### 📝 Notas adhesivas con tareas anidadas

- Bloques de texto libre y grupos de tareas con borde discontinuo se entrelazan libremente: inserta una tarea en el cursor con `+`, añade a cualquier grupo, doble clic para editar en el sitio, clic en la casilla para completar.
- Arrastra una nota al escritorio: redimensionado en 8 direcciones, enrollado hasta la barra de título y, **tras 2 segundos lejos del ratón, se desvanece al 30 % de opacidad con clic a través** para no bloquear nunca la aplicación de debajo. Doble clic para despertarla.
- Exporta a `.md` / `.txt` mediante el diálogo nativo de guardar de Windows.

### 🗄️ Física de cajón de verdad

- Golpea el borde acoplado dos veces con el ratón, o pulsa `Alt + Q`, y el cajón se desliza fuera; desliza la tabla vacía hacia el borde para empujarlo y cerrarlo.
- Arrastra el tirador redondo negro para redimensionar entre `1/3` y `2/3` de la pantalla (se recuerda), acoplado a la izquierda o a la derecha.
- Las tarjetas se pueden arrastrar, apilar y ordenar libremente; las tarjetas de ventana/imagen se escalan desde las esquinas (`100%`–`220%`) y giran 360° con arrastre derecho (`Shift` ajusta a 15°).
- Doble clic en la esfera de cuadrícula para ordenar todo automáticamente en el área visible del cajón.

### 🗓️ Mapa de calor de actividad y filtros

- Un mapa de calor estilo GitHub: doble clic en la esfera de calendario y clic en cualquier día para revisar las notas e imágenes de ese día.
- Filtros rápidos por categoría: Todo / Ventanas / Notas / Imágenes / Archivos.
- Personaliza cada atajo y la ubicación de los datos en Ajustes; un clic limpia los accesos directos a archivos muertos.

### 🎓 Amable con los principiantes

- Una incorporación interactiva en 3 etapas: abrir el cajón, soltar un archivo, guardar una ventana, hacer una captura, arrastrar una imagen web: aprende haciendo.
- Centro de ayuda integrado con puntos destacados de novedades no intrusivos; repite el tutorial cuando quieras.

### 🪶 Arquitectura de baja interferencia

- **Portable de un solo archivo**: Tauri v2 + Rust, runtime MSVC enlazado estáticamente, SQLite incluido. Descarga un `.exe`, doble clic y listo: sin instalador, sin dependencias, sin controladores.
- **Sin controlador de kernel, sin inyección en procesos, sin hooks globales de bajo nivel de teclado/ratón** (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), minimizando conflictos con juegos y sistemas anti-trampas.
- Bloqueo de instancia única + controles en la bandeja del sistema (abrir/cerrar, modo silencioso, cambiar lado de acople, restaurar todo, salir); inicio opcional al arrancar.
- Cada versión incluye `SHA256SUMS.txt` para poder verificar las descargas.

---

## ⌨️ Atajos y gestos

| Acción | Cómo |
| :--- | :--- |
| Abrir / cerrar el cajón | Golpea el borde acoplado dos veces, o `Alt + Q` |
| Empujar el cajón para cerrarlo | Mantén el botón izquierdo en la tabla vacía y desliza hacia el borde |
| Redimensionar el cajón (`1/3`–`2/3`) | Arrastra el tirador redondo negro |
| Guardar la ventana bajo el cursor | `Alt + Shift + S`, o arrastra su barra de título a la baliza de borde |
| Captura rápida | `Alt + Shift + A` |
| Pegar-guardar (imagen / enlace / texto / archivo) | `Ctrl + V` en un espacio vacío del cajón |
| Restaurar una ventana guardada en su sitio | Arrastra la tarjeta fuera del cajón, o haz doble clic en ella |
| Enviar el archivo original de una imagen web | Mantén `Shift` mientras arrastras la tarjeta fuera |
| Girar una tarjeta | Arrastre derecho (`Shift` ajusta a 15°) |
| Ordenar tarjetas automáticamente | Doble clic en la esfera de cuadrícula |

> Todos los atajos se pueden personalizar en Ajustes.

---

## 📥 Descargar y usar

1. Descarga el último `TuckDesk-vX.Y.Z-windows-x64.exe` desde [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest);
2. Doble clic para ejecutar, sin instalación; la incorporación en 3 etapas te guía por lo básico;
3. (Opcional) verifica la descarga con `SHA256SUMS.txt` en la misma página.

> Requisitos: Windows 10 / 11 (x64). Todos los datos se quedan en local; no se sube nada.

---

## 🆕 Registro de cambios

### v0.3.0 — Arrastrar y soltar universal

- 🧲 **Arrastrar y soltar universal**: archivos locales, iconos del escritorio, imágenes web (incl. SVG), enlaces y contenido del portapapeles: suéltalos en la baliza de borde o dentro del cajón; arrástralos fuera para enviarlos a WeChat/aplicaciones externas, arrastre con `Shift` para archivos originales.
- 🖼️ **Tarjetas de imagen asíncronas**: descarga en segundo plano, marcador de carga, reintento si falla, abrir página de origen.
- 🎓 **Incorporación en 3 etapas + Centro de ayuda** con lista de tareas interactiva y puntos destacados de novedades.
- 🧹 **Ordenación automática limitada al área visible**: un clic ordena las tarjetas dentro del área visible actual del cajón.

### v0.2.0 — Baliza y eficiencia

- 🎈 **Baliza de guardado en el borde**: arrastrar una ventana/archivo al borde de la pantalla invoca los destinos «Guardar ventana / Guardar archivo»; suelta para guardar.
- 🔋 **Eficiencia suave EcoQoS**: las ventanas guardadas bajan a modo de eficiencia + prioridad de memoria baja (Docker / WSL protegidos), plena velocidad al restaurar.
- 🗓️ **Mapa de calor de actividad y filtros por categoría**; amplia mejora de rendimiento y UX.

### v0.1.0 — Versión inicial

- 🗄️ Interacción de cajón físico, guardado de ventanas con restauración en su sitio, tarjetas de nota/tarea anidadas, apilado/escalado/rotación libre de tarjetas, compilación portable de un solo archivo.

---

## 🏗️ Pila tecnológica

| Capa | Tecnología |
| :--- | :--- |
| Frontend | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Radix UI · Zustand |
| Backend | Tauri v2 · Rust · `windows-rs` (Win32 / OLE drag-and-drop / EcoQoS) · SQLite (`rusqlite` incluido) · captura `xcap` |
| Versiones | GitHub Actions compila el exe portable de un solo archivo + sumas de comprobación SHA-256 |

Decisiones de diseño deliberadas:

- **Drag-and-drop OLE nativo** (`IDropTarget` / `IDataObject`) en lugar de simulación en WebView: eso es lo que te permite arrastrar imágenes desde un navegador y archivos hacia WeChat.
- **Sin hooks globales de bajo nivel**: la detección del borde usa mensajes de ventana y sondeo de zonas calientes, lejos del territorio anti-trampas.
- **Datos totalmente locales**: SQLite + almacenamiento blob local; sin cuenta, sin sincronización en la nube, sin telemetría.

---

## 🔨 Compilar en local (Windows)

Requisitos: Node.js 20+ con `pnpm`; Rust (`stable-x86_64-pc-windows-msvc`) y herramientas de compilación C++ de Visual Studio.

```powershell
# Instalar dependencias del frontend
pnpm install

# Ejecutar en modo desarrollo
pnpm tauri dev

# Compilar el exe portable de un solo archivo (salida: dist-portable\SideTray.exe)
pnpm build:portable
```

---

## 🤝 Contribuir

Los issues y PR son bienvenidos: para errores, incluye tu versión de Windows, pasos para reproducir y, si es posible, una grabación de pantalla; para ideas de funciones, abre primero un issue para hablar del caso de uso.

Si TuckDesk ordenó tu escritorio, una ⭐ es el mejor ánimo para el autor.

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk**: por muy desordenado que esté tu escritorio, está a un cajón de quedar limpio.

</div>
