<div align="center">

# 🗄️ TuckDesk

### Un tiroir physique caché au bord de votre écran Windows — rangez-y n'importe quoi, ressortez-le exactement comme il était

**Fichiers · images web · liens · captures d'écran · notes autocollantes · même des fenêtres d'applications entières.**
**Faites-les glisser vers le bord de l'écran pour les ranger ; ressortez-les et tout revient à sa place.**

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
  <img src="https://img.shields.io/badge/Portable-Un%20seul%20fichier%2C%20sans%20installation-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Télécharger la dernière version (exe en un seul fichier, sans installation)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Ranger les icônes du bureau" />
<br/><sub>Ranger les icônes du bureau</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Ranger les fenêtres d'applications" />
<br/><sub>Ranger les fenêtres d'applications</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Ranger les images web" />
<br/><sub>Ranger les images web</sub>
</p>

</div>

---

## 🤔 Quel problème résout-il ?

Les bureaux deviennent désordonnés et les barres des tâches encombrées :

- Les fichiers temporaires, les images web et les liens sont pénibles à classer — et faciles à perdre quand on ferme l'onglet.
- Une douzaine de fenêtres d'applications sont ouvertes, vous en utilisez deux ou trois, et le reste consomme de la RAM et de l'espace dans la barre des tâches en arrière-plan.
- Vous voulez épingler une capture d'écran sur votre bureau pour référence, sans ouvrir une visionneuse d'images lourde.
- Les applications de notes autocollantes sont soit trop lourdes, soit bloquent tout ce qui se trouve en dessous.

**TuckDesk met ces quatre tâches dans un seul tiroir.** Il s'ancre au bord gauche ou droit de votre écran comme un tiroir réaliste en chêne clair, complètement invisible jusqu'à ce que vous heurtiez le bord avec la souris (ou appuyiez sur `Alt + Q`). Repoussez-le, et votre bureau est de nouveau propre.

---

## ✨ Points forts

### 🧲 Glisser-déposer universel (nouveau dans v0.3.0)

Un vrai « tout glisser dedans, tout glisser dehors », construit sur le glisser-déposer OLE natif de Windows — pas une imitation en web-view :

- **Fichiers locaux / icônes du bureau** : déposez-les sur le repère de bord « Ranger le fichier » ou directement dans le tiroir. Seule une référence de chemin est stockée, pas de copies de gros fichiers ; ressortez une carte pour l'envoyer à WeChat ou à n'importe quelle application externe.
- **Images web / SVG** : glissez directement depuis Chrome / Edge. Un espace réservé s'affiche instantanément, l'image se télécharge de manière asynchrone en arrière-plan et prend son ratio d'aspect naturel. Maintenez `Shift` en ressortant pour envoyer le fichier original. Clic droit pour réessayer, ouvrir la page source ou copier l'image.
- **Presse-papiers** : appuyez sur `Ctrl + V` sur un espace vide du tiroir — images, liens, texte brut et fichiers copiés sont détectés automatiquement.

### 🪟 Rangement de fenêtres avec restauration sur place

- Pointez n'importe quelle fenêtre d'application et appuyez sur `Alt + Shift + S`, ou glissez sa barre de titre vers le repère de bord « Ranger la fenêtre » — la fenêtre devient une carte capture d'écran dans le tiroir et la vraie fenêtre se cache.
- Ressortez la carte (ou double-cliquez) et la fenêtre **revient exactement à sa position et à sa taille d'origine**.
- **Efficacité d'arrière-plan en douceur** : les fenêtres rangées reçoivent automatiquement EcoQoS + une priorité mémoire inférieure à la normale (Docker / WSL sont protégés contre la limitation) et retrouvent leur pleine vitesse à la restauration. Rangé signifie vraiment économiser des ressources, pas seulement être invisible.
- Restaurez tout d'un coup depuis la zone de notification ou la sphère « tout restaurer » ; les caches de captures orphelins sont nettoyés à la sortie ou après une récupération de plantage.

### 📸 Capture rapide & épinglage sur le bureau

- `Alt + Shift + A` pour capturer : le survol s'accroche aux limites des fenêtres, ou glissez une zone libre.
- Barre d'annotation style WeChat : rectangle, ellipse, flèche, stylo, mosaïque de pixels, 3 épaisseurs de trait, annulation `Ctrl + Z`.
- Que vous choisissiez « ranger dans le tiroir », « épingler sur le bureau » ou « copier », une copie arrive toujours dans votre presse-papiers.
- Les captures épinglées se redimensionnent depuis n'importe quel coin et se rangent de nouveau dans le tiroir au survol.

### 📝 Notes autocollantes avec tâches imbriquées

- Les blocs de texte libres et les groupes de tâches en pointillés s'entremêlent librement : insérez une tâche au curseur avec `+`, ajoutez à n'importe quel groupe, double-cliquez pour modifier sur place, cliquez la case à cocher pour terminer.
- Glissez une note sur le bureau : redimensionnement en 8 directions, enroulement en barre de titre, et **après 2 secondes sans la souris, elle s'estompe à 30 % d'opacité avec clic traversant** pour ne jamais bloquer l'application en dessous. Double-cliquez pour la réveiller.
- Exportez en `.md` / `.txt` via la boîte de dialogue d'enregistrement native de Windows.

### 🗄️ Vraie physique de tiroir

- Heurtez deux fois le bord ancré avec la souris, ou appuyez sur `Alt + Q`, et le tiroir glisse vers l'extérieur ; poussez la planche vide vers le bord pour le refermer.
- Glissez la poignée ronde noire pour redimensionner entre `1/3` et `2/3` de l'écran (mémorisé), ancrage à gauche ou à droite.
- Les cartes peuvent être glissées, empilées et rangées librement ; les cartes fenêtre/image se redimensionnent depuis les coins (`100%`–`220%`) et pivotent à 360° avec le glisser droit (`Shift` s'accroche à 15°).
- Double-cliquez la sphère grille pour tout ranger automatiquement dans la zone visible du tiroir.

### 🗓️ Carte de chaleur d'activité & filtres

- Une carte de chaleur style GitHub : double-cliquez la sphère calendrier et cliquez n'importe quel jour pour revoir les notes et images de ce jour.
- Filtres rapides par catégorie : Tout / Fenêtres / Notes / Images / Fichiers.
- Personnalisez chaque raccourci et l'emplacement des données dans les Paramètres ; un clic nettoie les raccourcis de fichiers morts.

### 🎓 Adapté aux débutants

- Un onboarding interactif en 3 étapes : ouvrir le tiroir, déposer un fichier, ranger une fenêtre, prendre une capture, glisser une image web — apprendre en faisant.
- Centre d'aide intégré avec des points chauds discrets pour les nouvelles fonctionnalités ; rejouez le tutoriel à tout moment.

### 🪶 Architecture à faible interférence

- **Portable en un seul fichier** : Tauri v2 + Rust, runtime MSVC lié statiquement, SQLite intégré. Téléchargez un `.exe`, double-cliquez, c'est fait — pas d'installateur, pas de dépendances, pas de pilotes.
- **Pas de pilote noyau, pas d'injection de processus, pas de hooks globaux bas niveau clavier/souris** (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), minimisant les conflits avec les jeux et les systèmes anti-triche.
- Verrou d'instance unique + contrôles dans la zone de notification (ouvrir/fermer, mode silencieux, changer de côté d'ancrage, tout restaurer, quitter) ; lancement optionnel au démarrage.
- Chaque version est livrée avec `SHA256SUMS.txt` pour pouvoir vérifier les téléchargements.

---

## ⌨️ Raccourcis & gestes

| Action | Comment |
| :--- | :--- |
| Ouvrir / fermer le tiroir | Heurter deux fois le bord ancré, ou `Alt + Q` |
| Repousser le tiroir | Maintenir le bouton gauche sur la planche vide, pousser vers le bord |
| Redimensionner le tiroir (`1/3`–`2/3`) | Glisser la poignée ronde noire |
| Ranger la fenêtre sous le curseur | `Alt + Shift + S`, ou glisser sa barre de titre vers le repère de bord |
| Capture rapide | `Alt + Shift + A` |
| Coller-ranger (image / lien / texte / fichier) | `Ctrl + V` sur un espace vide du tiroir |
| Restaurer une fenêtre rangée sur place | Ressortir la carte du tiroir, ou double-cliquer dessus |
| Envoyer le fichier original d'une image web | Maintenir `Shift` en ressortant la carte |
| Pivoter une carte | Glisser droit (`Shift` s'accroche à 15°) |
| Ranger automatiquement les cartes | Double-cliquer la sphère grille |

> Tous les raccourcis sont personnalisables dans les Paramètres.

---

## 📥 Télécharger & utiliser

1. Récupérez le dernier `TuckDesk-vX.Y.Z-windows-x64.exe` depuis [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) ;
2. Double-cliquez pour lancer — pas d'installation ; l'onboarding en 3 étapes vous guide à travers les bases ;
3. (Optionnel) vérifiez le téléchargement par rapport au `SHA256SUMS.txt` sur la même page.

> Exigences : Windows 10 / 11 (x64). Toutes les données restent locales ; rien n'est envoyé.

---

## 🆕 Journal des modifications

### v0.3.0 — Glisser-déposer universel

- 🧲 **Glisser-déposer universel** : fichiers locaux, icônes du bureau, images web (y compris SVG), liens et contenu du presse-papiers — déposez sur le repère de bord ou dans le tiroir ; ressortez pour envoyer à WeChat/applications externes, glisser avec `Shift` pour les fichiers originaux.
- 🖼️ **Cartes images asynchrones** : téléchargement en arrière-plan, espace réservé de chargement, nouvel essai en cas d'échec, ouvrir la page source.
- 🎓 **Onboarding en 3 étapes + Centre d'aide** avec liste de tâches interactive et points chauds pour les nouvelles fonctionnalités.
- 🧹 **Rangement automatique limité à la zone visible** : un clic range les cartes dans la zone actuellement visible du tiroir.

### v0.2.0 — Repère & efficacité

- 🎈 **Repère de rangement de bord** : glisser une fenêtre/un fichier vers le bord de l'écran fait apparaître les cibles « Ranger la fenêtre / Ranger le fichier » ; relâchez pour ranger.
- 🔋 **Efficacité douce EcoQoS** : les fenêtres rangées passent en mode efficacité + faible priorité mémoire (Docker / WSL protégés), pleine vitesse au retour.
- 🗓️ **Carte de chaleur d'activité & filtres par catégorie** ; large polissage des performances et de l'UX.

### v0.1.0 — Version initiale

- 🗄️ Interaction de tiroir physique, rangement de fenêtres avec restauration sur place, cartes notes/tâches imbriquées, empilement/redimensionnement/rotation libres des cartes, build portable en un seul fichier.

---

## 🏗️ Pile technique

| Couche | Tech |
| :--- | :--- |
| Frontend | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Radix UI · Zustand |
| Backend | Tauri v2 · Rust · `windows-rs` (Win32 / glisser-déposer OLE / EcoQoS) · SQLite (`rusqlite` intégré) · capture `xcap` |
| Release | GitHub Actions construit l'exe portable en un seul fichier + sommes de contrôle SHA-256 |

Choix de conception délibérés :

- **Glisser-déposer OLE natif** (`IDropTarget` / `IDataObject`) au lieu d'une simulation WebView — c'est ce qui permet de glisser des images depuis un navigateur vers l'intérieur et des fichiers vers WeChat à l'extérieur.
- **Pas de hooks globaux bas niveau** — la détection de bord utilise les messages de fenêtre et l'interrogation de zones chaudes, restant loin du territoire anti-triche.
- **Données entièrement locales** — SQLite + stockage blob local ; pas de compte, pas de synchronisation cloud, pas de télémétrie.

---

## 🔨 Construire localement (Windows)

Exigences : Node.js 20+ avec `pnpm` ; Rust (`stable-x86_64-pc-windows-msvc`) et les outils de build C++ de Visual Studio.

```powershell
# Installer les dépendances frontend
pnpm install

# Lancer en mode dev
pnpm tauri dev

# Construire l'exe portable en un seul fichier (sortie : dist-portable\SideTray.exe)
pnpm build:portable
```

---

## 🤝 Contribuer

Les Issues et PR sont bienvenus — pour les bugs, veuillez inclure votre version de Windows, les étapes de reproduction et, si possible, un enregistrement d'écran ; pour les idées de fonctionnalités, ouvrez d'abord une Issue pour que nous puissions discuter du cas d'utilisation.

Si TuckDesk a rangé votre bureau, un ⭐ est le meilleur encouragement pour l'auteur.

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — aussi désordonné que devienne votre bureau, il n'est qu'à un tiroir d'être propre.

</div>
