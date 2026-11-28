# Repo Themes

A VS Code extension for people who keep several repos open at once: every repo gets its
own colour theme, no two repos share one, and you can see them all as live swatches.

- **Status bar button** (bottom left, a palette icon with the theme name). Click it.
- **Panel**: every installed theme drawn as a small window in its real colours. Each card
  says who owns it: *This repo*, another repo's name, or *Free*.
- **Click a card** to preview it on this window. *Use for this repo* keeps a free theme;
  *Swap with …* trades with the repo that owns it. *Cancel*, Esc or closing the panel reverts.

Themes are stored in each repo's `.vscode/settings.json` (`workbench.colorTheme`) and kept
out of git via `.git/info/exclude`. Uniqueness is checked across every git repo under
`repoThemes.projectsRoot` (default `~/Projects`).

## Install on another machine

```powershell
git clone <this repo>
cd repo-themes
npm run package          # builds dist/repo-themes.vsix
code --install-extension dist/repo-themes.vsix
```

Install the theme packs too, or most cards will be empty:

```powershell
foreach ($e in "jdinhlife.gruvbox","sainnhe.everforest","mvllow.rose-pine","qufiwefefwoyn.kanagawa","beardedbear.beardedtheme","sainnhe.gruvbox-material","sainnhe.sonokai","teabyii.ayu","catppuccin.catppuccin-vsc") { code --install-extension $e }
```

## Develop

`npm run preview` writes `dev/out/preview.html`: the real panel with your real themes and
repos, viewable in a browser (serve the repo root, open `/dev/out/preview.html`).
