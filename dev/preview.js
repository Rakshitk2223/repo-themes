// Render the panel outside VS Code with real installed themes and real repo assignments,
// so it can be screenshotted in a browser. Writes dev/out/preview.html.
//   node dev/preview.js [repo-name]
const fs = require('fs');
fs.mkdirSync(require('path').join(__dirname, 'out'), { recursive: true });
const os = require('os');
const path = require('path');
const { collectThemes } = require('../lib/themes');
const { scanRepos } = require('../lib/repos');
const { renderHtml } = require('../lib/html');

const extDirs = [
  path.join(os.homedir(), 'Applications/Visual Studio Code.app/Contents/Resources/app/extensions'),
  '/Applications/Visual Studio Code.app/Contents/Resources/app/extensions',
];
const userExt = path.join(os.homedir(), '.vscode/extensions');
const exts = [];
for (const d of extDirs) {
  if (!fs.existsSync(d)) continue;
  for (const name of fs.readdirSync(d)) {
    const pkg = path.join(d, name, 'package.json');
    if (fs.existsSync(pkg)) exts.push({ extensionPath: path.join(d, name), packageJSON: JSON.parse(fs.readFileSync(pkg, 'utf8')) });
  }
}
try {
  for (const e of JSON.parse(fs.readFileSync(path.join(userExt, 'extensions.json'), 'utf8'))) {
    const p = path.join(userExt, e.relativeLocation);
    exts.push({ extensionPath: p, packageJSON: JSON.parse(fs.readFileSync(path.join(p, 'package.json'), 'utf8')) });
  }
} catch { /* no user extensions */ }

const root = path.join(os.homedir(), 'Projects');
const repos = scanRepos(root);
const want = process.argv[2] || 'work/genaicentral';
const me = repos.find((r) => r.name === want) || repos[0];
const owners = Object.fromEntries(repos.filter((r) => r.theme && r !== me).map((r) => [r.theme, r.name]));
// Optional: node dev/preview.js <repo> <image> [off] shows the background section with a picture.
const img = process.argv[3];
if (img && img !== '-') fs.copyFileSync(img, path.join(__dirname, 'out', 'bg.jpg'));
const bgState = process.argv[4] === 'off'
  ? { enabled: false, image: null, blur: 16, strength: 0.18 }
  : { enabled: true, image: img && img !== '-' ? 'http://127.0.0.1:8766/dev/out/bg.jpg' : null, blur: 18, strength: 0.3 };
const data = { repo: { path: me.path, name: me.name }, current: me.theme, owners, themes: collectThemes(exts), bg: bgState };
const mine = data.themes.find((t) => t.id === me.theme) || data.themes[0];

// Stand-in for the --vscode-* variables VS Code injects, taken from the repo's own theme.
const vars = `:root{--vscode-editor-background:${mine.bg};--vscode-foreground:${mine.fg};--vscode-sideBar-background:${mine.chrome};
--vscode-focusBorder:${mine.accent};--vscode-button-background:${mine.accent};--vscode-descriptionForeground:color-mix(in srgb, ${mine.fg} 60%, transparent);}`;

const html = renderHtml({ cssUri: '../../media/panel.css', jsUri: '../../media/panel.js', cspSource: "'self'", nonce: 'dev' })
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')
  .replace('</head>', `<style>${vars}</style>
<script>
  window.acquireVsCodeApi = () => ({ postMessage: (m) => {
    if (m.type === 'ready') setTimeout(() => window.postMessage({ type: 'data', payload: ${JSON.stringify(data)} }, '*'));
  }});
</script></head>`);

fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out/preview.html'), html);
console.log(`dev/out/preview.html: ${data.themes.length} themes, repo ${me.name} (${me.theme})`);
