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

## Background pictures

The panel's **Background picture** section puts a blurred image (a screenshot of the app,
say) behind this repo's window, edge to edge. **Choose image…** opens Finder; **Blur** and
**Window opacity** (100% = plain theme, lower = more picture), **Fill window / Whole picture**
and **Zoom** apply live to the real window within a second; it is remembered per repo
in `~/.repo-themes/`.

How: VS Code has no setting for this, so **Turn on backgrounds** adds one `<script>` tag to
VS Code's `workbench.html` (and updates VS Code's own checksum for that file, so there is no
"corrupt installation" warning). The script tags a full-window layer with the window title and
reloads a small generated stylesheet; it never injects HTML. After turning it on (or off), quit VS Code fully and reopen it: VS Code reads its checksums
only at launch, so a window reload shows a harmless "installation appears corrupt" notice.
Backups sit next to the patched
files (`*.repo-themes.bak`). VS Code updates replace the app and remove the patch: the
extension notices on startup and offers to turn it back on. To undo completely, run
**Repo Themes: Turn off background pictures** from the Command Palette.

Windows are matched by folder name in the window title, so keep the default `window.title`.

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
