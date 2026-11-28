// Which repo uses which theme, and writing a theme into a repo. Same files the `vtheme`
// script and the Claude Code SessionStart hook use, so all three always agree.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseJsonc } = require('./jsonc');

const KEY = 'workbench.colorTheme';
const SKIP = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', 'dist', 'build', '.next', '.cache']);

function expandHome(p) {
  return p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p;
}

function settingsPath(repo) {
  return path.join(repo, '.vscode', 'settings.json');
}

function readTheme(repo) {
  try {
    return parseJsonc(fs.readFileSync(settingsPath(repo), 'utf8'))[KEY] || null;
  } catch {
    return null;
  }
}

/** Every git repo under root (depth <= 5), with the theme it has, if any. */
function scanRepos(root) {
  root = expandHome(root);
  const repos = [];
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    if (entries.some((e) => e.name === '.git')) {
      repos.push({ path: dir, name: path.relative(root, dir), theme: readTheme(dir) });
    }
    if (depth >= 5) return;
    for (const e of entries) {
      if (e.isDirectory() && !SKIP.has(e.name) && !e.name.startsWith('.')) walk(path.join(dir, e.name), depth + 1);
    }
  };
  walk(root, 0);
  return repos;
}

/**
 * Refuse to write through symlinks or outside the repo. A cloned repo could point
 * .vscode/settings.json or .git/info/exclude at, say, ~/.zshrc; writing would clobber it.
 */
function assertSafeTarget(repo, file) {
  repo = path.resolve(repo);
  file = path.resolve(file);
  const realRepo = fs.realpathSync(repo);
  // lstat (never follows links) on every path component below the repo, so dangling links count too.
  for (let p = file; p.startsWith(repo + path.sep); p = path.dirname(p)) {
    let st = null;
    try { st = fs.lstatSync(p); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (st && st.isSymbolicLink()) throw new Error(`refusing to write through a symlink: ${p}`);
  }
  const parent = path.dirname(file);
  if (fs.existsSync(parent)) {
    const realParent = fs.realpathSync(parent);
    if (realParent !== realRepo && !realParent.startsWith(realRepo + path.sep)) {
      throw new Error(`refusing to write outside the repo: ${file}`);
    }
  }
}

/** Write or append without ever following a symlink at the final path. */
function safeWrite(repo, file, text, append = false) {
  assertSafeTarget(repo, file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  assertSafeTarget(repo, file); // re-check after creating directories
  const { O_WRONLY, O_CREAT, O_TRUNC, O_APPEND, O_NOFOLLOW } = fs.constants;
  const fd = fs.openSync(file, O_WRONLY | O_CREAT | O_NOFOLLOW | (append ? O_APPEND : O_TRUNC), 0o644);
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error(`not a regular file: ${file}`);
    fs.writeSync(fd, text);
  } finally {
    fs.closeSync(fd);
  }
}

/** Keep .vscode/settings.json out of git when it is not already committed. */
function keepOutOfGit(repo) {
  const git = path.join(repo, '.git');
  if (!fs.existsSync(git) || !fs.statSync(git).isDirectory()) return null;
  const index = path.join(git, 'index');
  if (fs.existsSync(index) && fs.readFileSync(index).includes('.vscode/settings.json')) {
    return 'committed';
  }
  let ignores = '';
  for (const f of [path.join(git, 'info', 'exclude'), path.join(repo, '.gitignore')]) {
    try { ignores += fs.readFileSync(f, 'utf8') + '\n'; } catch { /* missing file */ }
  }
  if (/^!\/?\.vscode\/(settings\.json|\*\*?)?\s*$/m.test(ignores)) {
    // The repo deliberately tracks .vscode/settings.json. A .gitignore inside .vscode/ outranks
    // the root one, so this hides the theme file on this machine only (and hides itself too).
    const nested = path.join(repo, '.vscode', '.gitignore');
    let cur = '';
    try { cur = fs.readFileSync(nested, 'utf8'); } catch { /* none yet */ }
    if (!/^settings\.json$/m.test(cur)) safeWrite(repo, nested, 'settings.json\n.gitignore\n', true);
    return 'excluded';
  }
  if (!/^\/?\.vscode\/?(\*|settings\.json)?\s*$/m.test(ignores)) {
    safeWrite(repo, path.join(git, 'info', 'exclude'), '.vscode/\n', true);
  }
  return 'excluded';
}

/** Write a theme into a repo's .vscode/settings.json, keeping its other settings. */
function writeTheme(repo, themeId) {
  const file = settingsPath(repo);
  assertSafeTarget(repo, file);
  let data = {};
  try { data = parseJsonc(fs.readFileSync(file, 'utf8')); } catch { /* new file */ }
  if (themeId) data[KEY] = themeId; else delete data[KEY];
  safeWrite(repo, file, JSON.stringify(data, null, 4) + '\n');
  return keepOutOfGit(repo);
}

module.exports = { scanRepos, readTheme, writeTheme, keepOutOfGit, expandHome };
