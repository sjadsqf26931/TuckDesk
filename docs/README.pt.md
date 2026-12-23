<div align="center">

# 🗄️ TuckDesk

### Uma gaveta física escondida na borda da sua tela do Windows — guarde qualquer coisa e retire exatamente como estava

**Arquivos · imagens da web · links · capturas de tela · notas adesivas · até janelas inteiras de aplicativos.**
**Arraste para a borda da tela para guardar; arraste de volta e tudo retorna ao seu lugar.**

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
  <img src="https://img.shields.io/badge/Portable-Um%20%C3%BAnico%20arquivo%2C%20sem%20instala%C3%A7%C3%A3o-2ea44f?style=flat-square" alt="Portable" />
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square" alt="License: MIT" /></a>
</p>

<p>
  <a href="https://github.com/sjadsqf26931/TuckDesk/releases/latest"><strong>⬇️ Baixar a versão mais recente (exe de arquivo único, sem instalação)</strong></a>
</p>

<p>
<img src="./%E6%A1%8C%E9%9D%A2%E5%9B%BE%E6%A0%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar ícones da área de trabalho" />
<br/><sub>Guardar ícones da área de trabalho</sub>
<br/><br/>
<img src="./%E6%A1%8C%E9%9D%A2%E7%AA%97%E5%8F%A3%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar janelas de aplicativos" />
<br/><sub>Guardar janelas de aplicativos</sub>
<br/><br/>
<img src="./%E7%BD%91%E9%A1%B5%E5%9B%BE%E7%89%87%E6%94%B6%E7%BA%B3demo.gif" width="720" alt="Guardar imagens da web" />
<br/><sub>Guardar imagens da web</sub>
</p>

</div>

---

## 🤔 Que problema ele resolve?

A área de trabalho fica bagunçada e a barra de tarefas fica cheia:

- Arquivos temporários, imagens da web e links são chatos de arquivar — e fáceis de perder ao fechar a aba.
- Uma dúzia de janelas de aplicativos estão abertas, você usa duas ou três, e o resto consome RAM e espaço na barra de tarefas em segundo plano.
- Você quer uma captura de tela fixada na área de trabalho como referência, sem abrir um visualizador de imagens pesado.
- Aplicativos de notas adesivas são pesados demais ou bloqueiam o que está embaixo deles.

**O TuckDesk coloca as quatro tarefas em uma única gaveta.** Ele se acopla à borda esquerda ou direita da tela como uma gaveta realista de carvalho claro, completamente invisível até você bater na borda com o mouse (ou pressionar `Alt + Q`). Empurre de volta e sua área de trabalho fica limpa de novo.

---

## ✨ Destaques

### 🧲 Arrastar e soltar universal (novo na v0.3.0)

Um verdadeiro «arraste qualquer coisa para dentro, arraste qualquer coisa para fora», construído sobre o drag-and-drop OLE nativo do Windows — não uma imitação em web-view:

- **Arquivos locais / ícones da área de trabalho**: solte-os no marcador de borda «Guardar arquivo» ou direto na gaveta. Apenas uma referência ao caminho é armazenada, sem cópias de arquivos grandes; arraste um cartão de volta para enviá-lo ao WeChat ou a qualquer aplicativo externo.
- **Imagens da web / SVG**: arraste direto do Chrome / Edge. Um espaço reservado aparece na hora, a imagem é baixada de forma assíncrona em segundo plano e se ajusta à sua proporção natural. Segure `Shift` ao arrastar para fora para enviar o arquivo original. Clique com o botão direito para tentar de novo, abrir a página de origem ou copiar a imagem.
- **Área de transferência**: pressione `Ctrl + V` em um espaço vazio da gaveta — imagens, links, texto simples e arquivos copiados são detectados automaticamente.

### 🪟 Guardar janelas com restauração no lugar

- Aponte para qualquer janela de aplicativo e pressione `Alt + Shift + S`, ou arraste a barra de título dela até o marcador de borda «Guardar janela» — a janela vira um cartão de captura na gaveta e a janela real se esconde.
- Arraste o cartão para fora (ou clique duas vezes) e a janela **volta exatamente à posição e ao tamanho originais**.
- **Eficiência suave em segundo plano**: janelas guardadas recebem EcoQoS + prioridade de memória abaixo do normal automaticamente (Docker / WSL são protegidos contra limitação) e voltam à velocidade total ao serem restauradas. Guardado significa economizar recursos de verdade, não apenas ficar invisível.
- Restaure tudo de uma vez pela bandeja ou pela esfera «restaurar tudo»; caches de capturas órfãs são limpos ao sair ou após recuperação de falha.

### 📸 Captura rápida e fixação na área de trabalho

- `Alt + Shift + A` para capturar: ao passar o mouse, encaixa nos limites da janela, ou arraste uma região livre.
- Barra de anotações no estilo WeChat: retângulo, elipse, seta, caneta, mosaico de pixels, 3 espessuras de linha, desfazer com `Ctrl + Z`.
- Escolha «guardar na gaveta», «fixar na área de trabalho» ou «copiar», uma cópia sempre vai para a sua área de transferência.
- Capturas fixadas escalam por qualquer canto e voltam para a gaveta ao passar o mouse por cima.

### 📝 Notas adesivas com tarefas aninhadas

- Blocos de texto livre e grupos de tarefas tracejados se intercalam livremente: insira uma tarefa no cursor com `+`, adicione a qualquer grupo, clique duas vezes para editar no lugar, clique na caixa de seleção para concluir.
- Arraste uma nota para a área de trabalho: redimensionamento em 8 direções, enrolar até a barra de título e, **após 2 segundos longe do mouse, ela esmaece para 30% de opacidade com clique através** para nunca bloquear o aplicativo embaixo. Clique duas vezes para acordá-la.
- Exporte para `.md` / `.txt` pela caixa de diálogo nativa de salvar do Windows.

### 🗄️ Física de gaveta de verdade

- Bata na borda acoplada duas vezes com o mouse, ou pressione `Alt + Q`, e a gaveta desliza para fora; deslize a tábua vazia em direção à borda para empurrá-la e fechar.
- Arraste a alça redonda preta para redimensionar entre `1/3` e `2/3` da tela (é lembrado), acoplada à esquerda ou à direita.
- Cartões podem ser arrastados, empilhados e organizados livremente; cartões de janela/imagem escalam pelos cantos (`100%`–`220%`) e giram 360° com arrasto direito (`Shift` encaixa em 15°).
- Clique duas vezes na esfera de grade para organizar tudo automaticamente na área visível da gaveta.

### 🗓️ Mapa de calor de atividade e filtros

- Um mapa de calor no estilo GitHub: clique duas vezes na esfera de calendário e clique em qualquer dia para rever as notas e imagens daquele dia.
- Filtros rápidos por categoria: Tudo / Janelas / Notas / Imagens / Arquivos.
- Personalize todos os atalhos e o local dos dados em Configurações; um clique limpa atalhos de arquivos mortos.

### 🎓 Amigável para iniciantes

- Uma integração interativa em 3 etapas: abrir a gaveta, soltar um arquivo, guardar uma janela, fazer uma captura, arrastar uma imagem da web — aprenda fazendo.
- Central de Ajuda integrada com destaques de novidades não intrusivos; repita o tutorial quando quiser.

### 🪶 Arquitetura de baixa interferência

- **Portátil de arquivo único**: Tauri v2 + Rust, runtime MSVC ligado estaticamente, SQLite incluído. Baixe um `.exe`, clique duas vezes e pronto — sem instalador, sem dependências, sem drivers.
- **Sem driver de kernel, sem injeção em processos, sem hooks globais de baixo nível de teclado/mouse** (`WH_KEYBOARD_LL` / `WH_MOUSE_LL`), minimizando conflitos com jogos e sistemas anti-trapaça.
- Bloqueio de instância única + controles na bandeja do sistema (abrir/fechar, modo silencioso, trocar lado de acoplamento, restaurar tudo, sair); início opcional na inicialização.
- Cada versão inclui `SHA256SUMS.txt` para que os downloads possam ser verificados.

---

## ⌨️ Atalhos e gestos

| Ação | Como |
| :--- | :--- |
| Abrir / fechar a gaveta | Bata na borda acoplada duas vezes, ou `Alt + Q` |
| Empurrar a gaveta para fechar | Segure o botão esquerdo na tábua vazia e deslize em direção à borda |
| Redimensionar a gaveta (`1/3`–`2/3`) | Arraste a alça redonda preta |
| Guardar a janela sob o cursor | `Alt + Shift + S`, ou arraste a barra de título dela até o marcador de borda |
| Captura rápida | `Alt + Shift + A` |
| Colar-guardar (imagem / link / texto / arquivo) | `Ctrl + V` em um espaço vazio da gaveta |
| Restaurar uma janela guardada no lugar | Arraste o cartão para fora da gaveta, ou clique duas vezes nele |
| Enviar o arquivo original de uma imagem da web | Segure `Shift` enquanto arrasta o cartão para fora |
| Girar um cartão | Arrasto direito (`Shift` encaixa em 15°) |
| Organizar cartões automaticamente | Clique duas vezes na esfera de grade |

> Todos os atalhos são personalizáveis em Configurações.

---

## 📥 Baixar e usar

1. Baixe o `TuckDesk-vX.Y.Z-windows-x64.exe` mais recente em [**Releases**](https://github.com/sjadsqf26931/TuckDesk/releases/latest);
2. Clique duas vezes para executar — sem instalação; a integração em 3 etapas mostra o básico;
3. (Opcional) verifique o download com o `SHA256SUMS.txt` na mesma página.

> Requisitos: Windows 10 / 11 (x64). Todos os dados ficam locais; nada é enviado.

---

## 🆕 Registro de alterações

### v0.3.0 — Arrastar e soltar universal

- 🧲 **Arrastar e soltar universal**: arquivos locais, ícones da área de trabalho, imagens da web (incl. SVG), links e conteúdo da área de transferência — solte no marcador de borda ou na gaveta; arraste para fora para enviar ao WeChat/aplicativos externos, arrasto com `Shift` para arquivos originais.
- 🖼️ **Cartões de imagem assíncronos**: download em segundo plano, espaço reservado de carregamento, nova tentativa em caso de falha, abrir página de origem.
- 🎓 **Integração em 3 etapas + Central de Ajuda** com lista de tarefas interativa e destaques de novidades.
- 🧹 **Organização automática limitada à área visível**: um clique organiza os cartões dentro da área visível atual da gaveta.

### v0.2.0 — Marcador e eficiência

- 🎈 **Marcador de guardar na borda**: arrastar uma janela/arquivo até a borda da tela chama os destinos «Guardar janela / Guardar arquivo»; solte para guardar.
- 🔋 **Eficiência suave EcoQoS**: janelas guardadas caem para o modo de eficiência + prioridade de memória baixa (Docker / WSL protegidos), velocidade total ao restaurar.
- 🗓️ **Mapa de calor de atividade e filtros por categoria**; ampla melhoria de desempenho e UX.

### v0.1.0 — Versão inicial

- 🗄️ Interação de gaveta física, guardar janelas com restauração no lugar, cartões de nota/tarefa aninhados, empilhar/escalar/girar cartões livremente, compilação portátil de arquivo único.

---

## 🏗️ Pilha de tecnologias

| Camada | Tecnologia |
| :--- | :--- |
| Frontend | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · Radix UI · Zustand |
| Backend | Tauri v2 · Rust · `windows-rs` (Win32 / OLE drag-and-drop / EcoQoS) · SQLite (`rusqlite` incluído) · captura `xcap` |
| Versões | GitHub Actions compila o exe portátil de arquivo único + somas de verificação SHA-256 |

Decisões de design deliberadas:

- **Drag-and-drop OLE nativo** (`IDropTarget` / `IDataObject`) em vez de simulação em WebView — é isso que permite arrastar imagens de um navegador para dentro e arquivos para o WeChat.
- **Sem hooks globais de baixo nível** — a detecção da borda usa mensagens de janela e sondagem de zonas quentes, longe do território anti-trapaça.
- **Dados totalmente locais** — SQLite + armazenamento blob local; sem conta, sem sincronização na nuvem, sem telemetria.

---

## 🔨 Compilar localmente (Windows)

Requisitos: Node.js 20+ com `pnpm`; Rust (`stable-x86_64-pc-windows-msvc`) e ferramentas de compilação C++ do Visual Studio.

```powershell
# Instalar dependências do frontend
pnpm install

# Executar em modo de desenvolvimento
pnpm tauri dev

# Compilar o exe portátil de arquivo único (saída: dist-portable\SideTray.exe)
pnpm build:portable
```

---

## 🤝 Contribuir

Issues e PRs são bem-vindos — para bugs, inclua sua versão do Windows, passos para reproduzir e, se possível, uma gravação de tela; para ideias de recursos, abra primeiro uma issue para conversarmos sobre o caso de uso.

Se o TuckDesk organizou sua área de trabalho, uma ⭐ é o melhor incentivo para o autor.

## 📈 Star History

<a href="https://star-history.com/#sjadsqf26931/TuckDesk&Date">
  <img src="https://api.star-history.com/svg?repos=sjadsqf26931/TuckDesk&type=Date" alt="Star History Chart" width="600" />
</a>

---

<div align="center">

**TuckDesk** — por mais bagunçada que esteja sua área de trabalho, ela está a uma gaveta de ficar limpa.

</div>
