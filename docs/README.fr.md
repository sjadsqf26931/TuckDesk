<div align="center">

# 🗄️ TuckDesk

### Un tiroir physique caché au bord de votre écran Windows — rangez tout, ressortez-le exactement à sa place

**Fenêtres d'applications · fichiers locaux · images web & GIFs animés · liens · captures · notes.**
**Glissez vers le bord pour ranger, empilez en Boîtes (Box) et restaurez tout au pixel près.**

<p>
  <a href="../README.md">简体中文</a> ·
  <a href="./README.en.md">English</a> ·
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <a href="./README.ru.md">Русский</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <strong>Français</strong> ·
  <a href="./README.pt.md">Português</a> ·
  <a href="./README.ja.md">日本語</a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><img src="https://img.shields.io/github/v/release/sjadsqf26931/TuckDesk?style=flat-square&color=2ea44f&label=Latest" alt="Latest Release" /></a>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases"><img src="https://img.shields.io/github/downloads/sjadsqf26931/TuckDesk/total?style=flat-square&color=0078D6&label=Downloads" alt="Downloads" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-MSVC%20Static-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
  <img src="https://img.shields.io/badge/Portable-Fichier%20unique%2C%20sans%20installation-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Télécharger v1.1.0 (exe unique, sans installation)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Ranger les icônes" />
<br/><sub>Ranger les fichiers et icônes</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Ranger les fenêtres" />
<br/><sub>Ranger les fenêtres</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Ranger les images web" />
<br/><sub>Ranger les images web</sub>
</p>

</div>

---

## ✨ Fonctionnalités clés

### 📦 Système de rangement spatial Box (Nouveau dans v1.0.0)

Regroupez fenêtres, fichiers, captures et notes d'un même projet comme des dossiers sur smartphone :

- **Superposition pour créer** : maintenez une carte ~`0,5s` sur une autre puis relâchez pour créer une **Box** ; déposez sur une Box existante pour l'y ranger.
- **Boîte carrée à couvercle ouvert** : fermée, elle affiche un carré fixe à 125 % adapté au thème actif — tiers supérieur pour le nom (double-clic pour renommer), deux tiers inférieurs en grille de 4 icônes par ligne (`···` au-delà).
- **Intérieur zoomable et déplaçable** : un clic ouvre un espace carré adaptatif. Glissez le fond pour panoramiquer, molette pour zoomer (`45%`–`180%`, double-clic pour réinitialiser). Les boutons minimalistes restent fixés en bas à droite.
- **Sortie double zone & mémoire de retour des fenêtres** : sortez du cadre de la Box pour remettre dans le tiroir ; glissez jusqu'au bord extérieur du tiroir pour restaurer directement sur le bureau. Les fenêtres mémorisent leur `HWND + PID` exact (distinguant plusieurs fenêtres Explorateur) et reviennent automatiquement dans leur Box au prochain rangement ; la fermeture de la fenêtre nettoie la liaison.
- **Notes persistantes en Box** : les notes dans une Box ne disparaissent pas au fil des jours ; sorties de la Box, elles retrouvent leur date de création d'origine.

### 🧲 Glisser-déposer OLE universel & GIF/WebP animés

- **Fichiers locaux** : protocole natif Windows OLE (`IDropTarget` / `IDataObject`) — ne stocke que les chemins sans copier les gros fichiers ; glissez vers l'extérieur pour envoyer dans n'importe quelle application.
- **Images web tous formats & animations natives (jusqu'à 50 Mo)** : pipeline 3 niveaux (`resvg` SVG + Rust `image` + Windows WIC) pour PNG, JPEG, WebP, GIF, SVG, AVIF, HEIC. **GIFs et WebP animés lus nativement**.
- **Presse-papiers** : `Ctrl + V` sur le fond du tiroir détecte images, liens, texte et fichiers.

### 🪟 Rangement de fenêtres, restauration exacte & EcoQoS

- `Alt + Shift + S` ou glisser la barre de titre vers le bord range la fenêtre avec son icône native ; glisser dehors ou double-cliquer **restaure position et taille exactes**.
- **Mode éco EcoQoS** : réduit automatiquement la consommation des fenêtres rangées (Docker / WSL protégés) ; auto-nettoyage des fenêtres fermées et fermeture directe par clic droit.

### 📸 Captures annotées & 📝 Notes transparentes à 30 % (clic traversant)

- `Alt + Shift + A` avec aimantation des fenêtres, barre d'annotations et copie automatique dans le presse-papiers.
- Notes avec tâches imbriquées, protection anti-saisie lors du glisser et export `.md` / `.txt` ; épinglées au bureau, elles **passent à 30 % d'opacité et laissent passer les clics** après 2 s (double-clic pour réveiller).

### 🎨 9 thèmes synchronisés & physique 60fps

- **Chêne nordique · Noyer & Laiton · Acier industriel · Fichier bibliothèque · Crème française · Cyberpunk 2077 · Liquid Glass · Bauhaus · Bois de rose sculpté** — tiroir, poignée physique, cartes, Box et autocollants se synchronisent en direct.
- Glisser GPU 60fps, sélection multiple `Ctrl`, boutons en un clic, carte thermique d'activité façon GitHub.
- **Exécutable portable unique** : Tauri v2 + Rust + SQLite, sans pilote noyau ni hook global bas niveau (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), données 100 % locales.

---

## 📥 Téléchargement & compilation

Téléchargez `TuckDesk-v1.1.0-windows-x64.exe` sur [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) (Windows 10/11 x64, portable, avec `SHA256SUMS.txt`).

```powershell
pnpm install
pnpm tauri dev
pnpm build:portable
```

## 🆕 Nouveautés v1.1.0

- 🎨 **Contraste du texte sur tous les thèmes** : correction du faible contraste des champs de tâches et des tâches inachevées sur les thèmes sombres (acier industriel, Cyberpunk 2077), et meilleure lisibilité des titres d'autocollants sur les thèmes Noyer, Bibliothèque et Bois sculpté chinois.
- 📦 **Double-clic depuis une Box fermée** : double-cliquez sur l'icône d'une app / d'un fichier / d'une image / d'une note d'une Box repliée pour l'ouvrir ou la restaurer directement, sans déplier la Box.

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — quel que soit le désordre sur votre bureau, la propreté est à un tiroir de distance.

</div>
