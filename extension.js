// Repo Themes: a status bar button that opens a visual picker. Each repo under the projects
// root gets its own theme, never shared. Previews are live; closing without keeping reverts.
const vscode = require('vscode');
const path = require('path');
const crypto = require('crypto');
const { collectThemes } = require('./lib/themes');
const { scanRepos, readTheme, writeTheme, keepOutOfGit, expandHome } = require('./lib/repos');
const { renderHtml } = require('./lib/html');
const bg = require('./lib/background');
const fs = require('fs');

const KEY = 'workbench.colorTheme';
let panel = null;
let statusItem = null;
let themeCache = null;

function workspaceRepo() {
  const folders = vscode.workspace.workspaceFolders;
  return folders && folders.length === 1 ? folders[0].uri.fsPath : null;
}

function projectsRoot() {
  return expandHome(vscode.workspace.getConfiguration('repoThemes').get('projectsRoot') || '~/Projects');
}

function workspaceTheme() {
  return vscode.workspace.getConfiguration().inspect(KEY).workspaceValue || null;
}

function setWorkspaceTheme(id) {
  return vscode.workspace.getConfiguration().update(KEY, id || undefined, vscode.ConfigurationTarget.Workspace);
}

function themes() {
  if (!themeCache) themeCache = collectThemes(vscode.extensions.all);
  return themeCache;
}

function updateStatus() {
  const repo = workspaceRepo();
  if (!repo) { statusItem.hide(); return; }
  const id = workspaceTheme();
  const t = id && themes().find((x) => x.id === id);
  statusItem.text = `$(symbol-color) ${t ? t.label : 'No repo theme'}`;
  statusItem.tooltip = 'Repo Themes: preview, change or swap this repo\'s theme';
  statusItem.show();
}

function bgInfo(repo, webview) {
  const enabled = bg.isPatched(vscode.env.appRoot);
  const b = bg.getBackground(repo);
  return {
    enabled,
    image: b && webview ? webview.asWebviewUri(vscode.Uri.file(b.imagePath)).toString() : null,
    blur: b ? b.blur : 16,
    strength: b ? b.strength : 0.18,
    fit: b ? b.fit : 'cover',
    zoom: b ? b.zoom : 1,
  };
}

function payload(repo, current, webview) {
  const root = projectsRoot();
  const owners = {};
  for (const r of scanRepos(root)) {
    if (r.theme && path.resolve(r.path) !== path.resolve(repo)) owners[r.theme] = r.name;
  }
  const rel = path.relative(root, repo);
  return {
    repo: { path: repo, name: rel && !rel.startsWith('..') ? rel : path.basename(repo) },
    current,
    owners,
    themes: themes(),
    bg: bgInfo(repo, webview),
  };
}

function openPanel(context) {
  const repo = workspaceRepo();
  if (!repo) {
    vscode.window.showWarningMessage('Repo Themes works when one folder is open. Open a repo folder and try again.');
    return;
  }
  if (panel) { panel.reveal(); return; }

  let kept = workspaceTheme();   // the theme this repo has, as far as the panel knows
  let previewing = null;         // a theme shown but not kept yet

  const media = vscode.Uri.joinPath(context.extensionUri, 'media');
  panel = vscode.window.createWebviewPanel('repoThemes', 'Repo Themes', vscode.ViewColumn.Active, {
    enableScripts: true,
    localResourceRoots: [media, vscode.Uri.file(bg.STORE_IMAGES)],
  });
  fs.mkdirSync(bg.STORE_IMAGES, { recursive: true });
  panel.iconPath = new vscode.ThemeIcon('symbol-color');
  const nonce = crypto.randomBytes(16).toString('base64');
  panel.webview.html = renderHtml({
    cssUri: panel.webview.asWebviewUri(vscode.Uri.joinPath(media, 'panel.css')),
    jsUri: panel.webview.asWebviewUri(vscode.Uri.joinPath(media, 'panel.js')),
    cspSource: panel.webview.cspSource,
    nonce,
  });

  const send = (reset = false) => panel && panel.webview.postMessage({ type: 'data', reset, payload: payload(repo, kept, panel.webview) });

  panel.webview.onDidReceiveMessage(async (msg) => {
    try {
      if (msg.type === 'ready') return send();

      if (msg.type === 'bg-enable') {
        await enableBackgrounds(context);
        return send();
      }
      if (msg.type === 'bg-choose') {
        const picked = await vscode.window.showOpenDialog({
          canSelectMany: false,
          openLabel: 'Use as background',
          title: 'Choose a background picture for this repo',
          defaultUri: vscode.Uri.file(path.join(require('os').homedir(), 'Desktop')),
          filters: { Images: ['png', 'jpg', 'jpeg', 'webp', 'heic', 'gif', 'tiff'] },
        });
        if (!picked || !picked.length) return;
        bg.setImage(repo, picked[0].fsPath);
        bg.sync(vscode.env.appRoot);
        return send();
      }
      if (msg.type === 'bg-look') {
        bg.setLook(repo, { blur: Number(msg.blur), strength: Number(msg.strength), fit: msg.fit, zoom: Number(msg.zoom) });
        bg.sync(vscode.env.appRoot);
        return;
      }
      if (msg.type === 'bg-remove') {
        bg.removeBackground(repo);
        bg.sync(vscode.env.appRoot);
        return send();
      }

      if (msg.type === 'preview') {
        previewing = msg.id;
        return setWorkspaceTheme(msg.id);
      }

      if (msg.type === 'cancel') {
        if (previewing && previewing !== kept) await setWorkspaceTheme(kept);
        previewing = null;
        return;
      }

      const owners = payload(repo, kept).owners;
      const theme = themes().find((t) => t.id === msg.id);
      if (!theme) return;

      if (msg.type === 'keep') {
        if (owners[msg.id]) {
          vscode.window.showWarningMessage(`${theme.label} is already used by ${owners[msg.id]}. Swap with it instead.`);
          return;
        }
        await setWorkspaceTheme(msg.id);
        const git = keepOutOfGit(repo);
        kept = msg.id;
        previewing = null;
        send(true);
        updateStatus();
        vscode.window.showInformationMessage(`This repo now uses ${theme.label}.${gitNote(git)}`);
        return;
      }

      if (msg.type === 'swap') {
        const otherName = owners[msg.id];
        if (!otherName || !kept) return;
        const other = path.join(projectsRoot(), otherName);
        if (readTheme(other) !== msg.id) { send(true); return; } // changed underneath us: refresh
        const give = themes().find((t) => t.id === kept);
        writeTheme(other, kept);
        await setWorkspaceTheme(msg.id);
        keepOutOfGit(repo);
        kept = msg.id;
        previewing = null;
        send(true);
        updateStatus();
        vscode.window.showInformationMessage(`Swapped: this repo has ${theme.label}, ${otherName} has ${give ? give.label : kept}.`);
      }
    } catch (err) {
      vscode.window.showErrorMessage(`Repo Themes could not change the theme: ${err.message}`);
    }
  });

  panel.onDidDispose(() => {
    if (previewing && previewing !== kept) setWorkspaceTheme(kept);
    panel = null;
  });
}

async function enableBackgrounds(context) {
  try {
    bg.patch(vscode.env.appRoot, context.extensionPath);
  } catch (err) {
    vscode.window.showErrorMessage(`Repo Themes could not turn on backgrounds: ${err.message}`);
    return false;
  }
  // VS Code reads its file checksums once at launch, so only a full restart picks up the
  // updated one. A window reload would show a (harmless) "installation appears corrupt" notice.
  const pick = await vscode.window.showInformationMessage(
    'Backgrounds are on. Quit VS Code completely and reopen it once to see them.', 'Quit VS Code now');
  if (pick) vscode.commands.executeCommand('workbench.action.quit');
  return true;
}

async function disableBackgrounds() {
  try {
    bg.unpatch(vscode.env.appRoot);
  } catch (err) {
    vscode.window.showErrorMessage(`Repo Themes could not turn off backgrounds: ${err.message}`);
    return;
  }
  const pick = await vscode.window.showInformationMessage(
    'Backgrounds are off and VS Code is back to its original files. Your pictures are kept for next time. Quit and reopen VS Code to finish.',
    'Quit VS Code now');
  if (pick) vscode.commands.executeCommand('workbench.action.quit');
}

/** Keep the window script current, and notice when a VS Code update removed the patch. */
async function checkBackgrounds(context) {
  const appRoot = vscode.env.appRoot;
  const hasPictures = Object.keys(bg.readStore().repos).length > 0;
  if (bg.isPatched(appRoot)) {
    try { bg.patch(appRoot, context.extensionPath); } catch { /* read-only install: leave it */ }
    return;
  }
  if (!hasPictures) return;
  const pick = await vscode.window.showInformationMessage(
    'A VS Code update removed your repo background pictures. Turn them back on?', 'Turn back on', 'Not now');
  if (pick === 'Turn back on') enableBackgrounds(context);
}

function gitNote(git) {
  if (git === 'committed') return ' Its .vscode/settings.json is committed, so this shows as a change in git.';
  if (git === 'unignored') return ' This repo\'s .gitignore tracks .vscode/settings.json, so it shows as untracked.';
  return '';
}

function activate(context) {
  statusItem = vscode.window.createStatusBarItem('repoThemes.status', vscode.StatusBarAlignment.Left, 50);
  statusItem.name = 'Repo Themes';
  statusItem.command = 'repoThemes.open';
  context.subscriptions.push(
    statusItem,
    vscode.commands.registerCommand('repoThemes.open', () => openPanel(context)),
    vscode.commands.registerCommand('repoThemes.enableBackgrounds', () => enableBackgrounds(context)),
    vscode.commands.registerCommand('repoThemes.disableBackgrounds', () => disableBackgrounds()),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(KEY)) updateStatus(); }),
    vscode.extensions.onDidChange(() => { themeCache = null; updateStatus(); }),
  );
  updateStatus();
  checkBackgrounds(context);
}

function deactivate() {}

module.exports = { activate, deactivate };
