// Per-repo blurred background images.
//
// How it works: VS Code's window (workbench.html) gets one extra <script> tag that loads
// repo-bg/repo-bg.js. That script reloads repo-bg/backgrounds.css every second and tags its
// layer with the window title, so the rule for this window's repo paints a blurred,
// faint copy of that repo's image over the window (pointer-events: none, so it never gets
// in the way). The extension writes a stylesheet and images; the script only tags and reloads.
//
// The canonical settings live in ~/.repo-themes so they survive VS Code updates, which
// replace the app folder and remove the patch. The extension notices and offers to re-apply.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const MARK_START = '<!-- repo-themes:start -->';
const MARK_END = '<!-- repo-themes:end -->';
const HTML_REL = 'out/vs/code/electron-browser/workbench/workbench.html';
const CHECKSUM_KEY = 'vs/code/electron-browser/workbench/workbench.html';
const STORE = path.join(os.homedir(), '.repo-themes');
const STORE_FILE = path.join(STORE, 'backgrounds.json');
const STORE_IMAGES = path.join(STORE, 'images');
const DEFAULTS = { blur: 16, strength: 0.18, fit: 'cover', zoom: 1 };

// ---- canonical store (~/.repo-themes) ------------------------------------------------

function readStore() {
  try { return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')); } catch { return { repos: {} }; }
}

function writeStore(store) {
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2) + '\n');
}

function getBackground(repo) {
  const e = readStore().repos[path.resolve(repo)];
  return e ? { ...DEFAULTS, ...e, imagePath: path.join(STORE_IMAGES, e.image) } : null;
}

/** Copy (and on macOS shrink) an image into the store and attach it to a repo. */
function setImage(repo, source) {
  fs.mkdirSync(STORE_IMAGES, { recursive: true });
  const hash = crypto.createHash('sha1').update(fs.readFileSync(source)).digest('hex').slice(0, 12);
  let name = `${hash}.jpg`;
  const dest = path.join(STORE_IMAGES, name);
  try {
    // A blurred image needs no detail: 1600px is plenty and keeps every window light.
    execFileSync('/usr/bin/sips', ['-Z', '1600', '-s', 'format', 'jpeg', '-s', 'formatOptions', '80', source, '--out', dest], { stdio: 'ignore' });
  } catch {
    name = `${hash}${path.extname(source).toLowerCase() || '.png'}`;
    fs.copyFileSync(source, path.join(STORE_IMAGES, name));
  }
  const store = readStore();
  const key = path.resolve(repo);
  store.repos[key] = { ...DEFAULTS, ...(store.repos[key] || {}), image: name, name: path.basename(key) };
  writeStore(store);
  pruneImages(store);
}

function setLook(repo, { blur, strength, fit, zoom }) {
  const store = readStore();
  const e = store.repos[path.resolve(repo)];
  if (!e) return;
  if (Number.isFinite(blur)) e.blur = Math.max(0, Math.min(80, Math.round(blur)));
  if (Number.isFinite(strength)) e.strength = Math.max(0, Math.min(0.8, Math.round(strength * 100) / 100));
  if (fit === 'cover' || fit === 'contain') e.fit = fit;
  if (Number.isFinite(zoom)) e.zoom = Math.max(0.5, Math.min(2, Math.round(zoom * 100) / 100));
  writeStore(store);
}

function removeBackground(repo) {
  const store = readStore();
  delete store.repos[path.resolve(repo)];
  writeStore(store);
  pruneImages(store);
}

function pruneImages(store) {
  const used = new Set(Object.values(store.repos).map((e) => e.image));
  for (const f of fs.existsSync(STORE_IMAGES) ? fs.readdirSync(STORE_IMAGES) : []) {
    if (!used.has(f)) fs.rmSync(path.join(STORE_IMAGES, f), { force: true });
  }
}

// ---- the patch inside VS Code's app folder -------------------------------------------

function htmlPath(appRoot) { return path.join(appRoot, HTML_REL); }
function assetDir(appRoot) { return path.join(path.dirname(htmlPath(appRoot)), 'repo-bg'); }

function isPatched(appRoot) {
  try { return fs.readFileSync(htmlPath(appRoot), 'utf8').includes(MARK_START); } catch { return false; }
}

/** VS Code's integrity check: sha256, base64, no padding. */
function checksum(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('base64').replace(/=+$/, '');
}

function updateChecksum(appRoot) {
  const productFile = path.join(appRoot, 'product.json');
  const product = JSON.parse(fs.readFileSync(productFile, 'utf8'));
  if (!product.checksums || !(CHECKSUM_KEY in product.checksums)) return;
  product.checksums[CHECKSUM_KEY] = checksum(htmlPath(appRoot));
  fs.writeFileSync(productFile, JSON.stringify(product, null, '\t'));
}

function patch(appRoot, extensionPath) {
  const file = htmlPath(appRoot);
  let html = fs.readFileSync(file, 'utf8');
  if (!html.includes(MARK_START)) {
    if (!fs.existsSync(file + '.repo-themes.bak')) fs.copyFileSync(file, file + '.repo-themes.bak');
    const pf = path.join(appRoot, 'product.json');
    if (!fs.existsSync(pf + '.repo-themes.bak')) fs.copyFileSync(pf, pf + '.repo-themes.bak');
    html = html.replace('</html>', `${MARK_START}\n\t<script src="./repo-bg/repo-bg.js"></script>\n${MARK_END}\n</html>`);
    fs.writeFileSync(file, html);
    updateChecksum(appRoot);
  }
  fs.mkdirSync(assetDir(appRoot), { recursive: true });
  fs.copyFileSync(path.join(extensionPath, 'media', 'repo-bg.js'), path.join(assetDir(appRoot), 'repo-bg.js'));
  sync(appRoot);
}

function unpatch(appRoot) {
  const file = htmlPath(appRoot);
  const html = fs.readFileSync(file, 'utf8');
  const start = html.indexOf(MARK_START);
  if (start !== -1) {
    const end = html.indexOf(MARK_END) + MARK_END.length;
    fs.writeFileSync(file, html.slice(0, start).replace(/\s*$/, '\n') + html.slice(end).replace(/^\s*\n/, ''));
    updateChecksum(appRoot);
  }
  fs.rmSync(assetDir(appRoot), { recursive: true, force: true });
}

/** Repo folder name as the window title shows it, made safe for a CSS attribute value. */
function cssWord(name) {
  return name.replace(/\s/g, '\u00a0').replace(/["\\\n\r]/g, '');
}

/** Mirror the store into the app folder as a stylesheet the window script loads. */
function sync(appRoot) {
  if (!isPatched(appRoot)) return;
  const dir = assetDir(appRoot);
  const imgDir = path.join(dir, 'images');
  fs.mkdirSync(imgDir, { recursive: true });
  const entries = Object.values(readStore().repos).filter((e) => fs.existsSync(path.join(STORE_IMAGES, e.image)));
  const rules = ['#repo-themes-bg { opacity: 0; inset: 0; }'];
  for (const e of entries) {
    const dest = path.join(imgDir, e.image);
    if (!fs.existsSync(dest)) fs.copyFileSync(path.join(STORE_IMAGES, e.image), dest);
    const blur = Math.max(0, Math.min(80, Number(e.blur) || 0));
    const strength = Math.max(0, Math.min(0.8, Number(e.strength) || 0));
    const fit = e.fit === 'contain' ? 'contain' : 'cover';
    const zoom = Math.max(0.5, Math.min(2, Number(e.zoom) || 1));
    // Blur leaves soft, see-through edges, so the layer reaches just past the window by
    // about twice the blur. With no blur it sits exactly on the window: no hidden zoom.
    const bleed = blur * 2;
    rules.push(`#repo-themes-bg[data-parts~="${cssWord(e.name)}"] { inset: -${bleed}px; background-size: ${fit}; transform: scale(${zoom}); background-image: url("images/${e.image}"); filter: blur(${blur}px); opacity: ${strength}; }`);
  }
  for (const f of fs.readdirSync(imgDir)) {
    if (!entries.some((e) => e.image === f)) fs.rmSync(path.join(imgDir, f), { force: true });
  }
  fs.writeFileSync(path.join(dir, 'backgrounds.css'), rules.join('\n') + '\n');
}

module.exports = {
  STORE_IMAGES, getBackground, setImage, setLook, removeBackground, readStore,
  isPatched, patch, unpatch, sync,
};
