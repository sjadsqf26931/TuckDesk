<div align="center">

# 🗄️ TuckDesk

### Uma gaveta física escondida na borda da sua tela Windows — guarde tudo e puxe de volta exatamente como estava

**Janelas de apps · arquivos locais · imagens web e GIFs · links · capturas · notas.**
**Arraste para a borda para guardar, agrupe em Caixas (Box) e restaure tudo na posição exata.**

<p>
  <a href="../README.md">简体中文</a> ·
  <a href="./README.en.md">English</a> ·
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <a href="./README.ru.md">Русский</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.de.md">Deutsch</a> ·
  <a href="./README.fr.md">Français</a> ·
  <strong>Português</strong> ·
  <a href="./README.ja.md">日本語</a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><img src="https://img.shields.io/github/v/release/sjadsqf26931/TuckDesk?style=flat-square&color=2ea44f&label=Latest" alt="Latest Release" /></a>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases"><img src="https://img.shields.io/github/downloads/sjadsqf26931/TuckDesk/total?style=flat-square&color=0078D6&label=Downloads" alt="Downloads" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D6?style=flat-square&logo=windows" alt="Windows" />
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=black" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-MSVC%20Static-DEA584?style=flat-square&logo=rust&logoColor=black" alt="Rust" />
  <img src="https://img.shields.io/badge/Portable-Arquivo%20único%2C%20sem%20instalação-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Baixar v1.1.0 (exe único, portátil)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar ícones" />
<br/><sub>Guardar arquivos e ícones</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar janelas" />
<br/><sub>Guardar janelas</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar imagens web" />
<br/><sub>Guardar imagens web</sub>
</p>

</div>

---

## ✨ Principais recursos

### 📦 Sistema de Caixas espaciais Box (Novo na v1.0.0)

Agrupe janelas, arquivos, capturas e notas da mesma tarefa como pastas no celular:

- **Sobrepor para criar**: segure um cartão por ~`0,5s` sobre outro e solte para criar um **Box** automaticamente; solte sobre um Box existente para colocar dentro.
- **Caixa quadrada aberta**: fechada, exibe um quadrado fixo de 125% adaptado ao tema atual — terço superior com o nome (clique duplo para renomear), dois terços inferiores com grade de 4 ícones por linha (`···` no excedente).
- **Interior com zoom e movimento**: clique para abrir o espaço quadrado adaptativo. Arraste o fundo para mover, rode o scroll para dar zoom (`45%`–`180%`, clique duplo redefine). Botões minimalistas fixos no canto inferior direito.
- **Saída em duas zonas e memória de retorno**: arraste para fora da caixa para devolver à gaveta; arraste até a borda externa da gaveta para abrir/restaurar direto na área de trabalho. Janelas lembram seu `HWND + PID` exato (diferenciando até várias janelas do Explorador) e voltam automaticamente para o Box ao serem guardadas novamente; ao fechar a janela, o vínculo é limpo.
- **Notas persistentes no Box**: notas dentro de um Box não somem com a mudança de dia; ao sair para a gaveta ou área de trabalho, mantêm a data original de criação.

### 🧲 Arrastar e soltar OLE universal & GIF/WebP animados

- **Arquivos locais**: Windows OLE nativo (`IDropTarget` / `IDataObject`) — salva apenas referências de caminho sem duplicar arquivos grandes; arraste para fora para enviar a qualquer app.
- **Imagens web de todos os formatos e animações nativas (até 50 MB)**: decodificador em 3 níveis (`resvg` SVG + Rust `image` + Windows WIC) para PNG, JPEG, WebP, GIF, SVG, AVIF, HEIC. **GIFs e WebP animados rodam nativamente**.
- **Área de transferência**: `Ctrl + V` no espaço vazio identifica imagens, links, texto e arquivos automaticamente.

### 🪟 Guardar janelas, restauração exata e EcoQoS

- `Alt + Shift + S` ou arrastar a barra de título até a borda guarda a janela com ícone nativo; arrastar para fora ou clique duplo **restaura na posição e tamanho originais**.
- **Eficiência EcoQoS**: reduz o consumo em segundo plano automaticamente (Docker / WSL protegidos); autolimpeza de janelas fechadas e fechamento direto pelo menu de contexto.

### 📸 Capturas anotadas e 📝 Notas 30% transparentes (clique vazado)

- `Alt + Shift + A` com encaixe automático em janelas, barra de anotações e cópia automática para a área de transferência.
- Notas com tarefas aninhadas, proteção contra clique acidental ao arrastar e exportação `.md` / `.txt`; fixadas na área de trabalho **ficam 30% opacas e deixam cliques passarem** após 2s (clique duplo desperta).

### 🎨 9 temas sincronizados e física 60fps

- **Carvalho nórdico · Nogueira e latão · Aço industrial · Fichário de biblioteca · Creme francês · Cyberpunk 2077 · Liquid Glass · Bauhaus · Madeira entalhada chinesa** — gaveta, puxador físico, cartões, Boxes e adesivos sincronizam em tempo real.
- Arraste GPU 60fps, seleção múltipla com `Ctrl`, botões de clique único e mapa de calor estilo GitHub.
- **Executável portátil único**: Tauri v2 + Rust + SQLite, sem drivers de kernel nem hooks globais de baixo nível (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), dados 100% locais.

---

## 📥 Download e compilação

Baixe `TuckDesk-v1.1.0-windows-x64.exe` em [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest) (Windows 10/11 x64, portátil, com `SHA256SUMS.txt`).

```powershell
pnpm install
pnpm tauri dev
pnpm build:portable
```

## 🆕 Novidades na v1.1.0

- 🎨 **Contraste de texto em todos os temas**: corrigido o baixo contraste dos campos de tarefas e das tarefas inacabadas em temas escuros (ex.: Aço industrial e Cyberpunk 2077) e melhorada a legibilidade dos títulos de adesivos nos temas Nogueira, Biblioteca e Madeira entalhada chinesa.
- 📦 **Clique duplo a partir de uma Caixa fechada**: clique duas vezes em qualquer ícone de app / arquivo / imagem / nota de uma Caixa recolhida para abrir ou restaurar o item diretamente, sem expandir a Caixa.

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — não importa a bagunça na área de trabalho, a ordem está a uma gaveta de distância.

</div>
