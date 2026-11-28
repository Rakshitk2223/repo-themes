// Read every installed colour theme and pull out the few colours a swatch needs.
// Pure Node (no vscode API) so the dev preview can use it too.
const fs = require('fs');
const path = require('path');
const { parseJsonc } = require('./jsonc');

const TOKEN_SCOPES = {
  keyword: ['keyword', 'storage.type', 'keyword.control', 'storage'],
  string: ['string', 'string.quoted'],
  comment: ['comment'],
  fn: ['entity.name.function', 'support.function', 'meta.function-call'],
  number: ['constant.numeric', 'constant'],
  variable: ['variable', 'variable.other', 'variable.other.readwrite'],
};

function readThemeFile(file, depth = 0) {
  const data = parseJsonc(fs.readFileSync(file, 'utf8'));
  let colors = {};
  let tokens = [];
  if (data.include && depth < 5) {
    try {
      const base = readThemeFile(path.join(path.dirname(file), data.include), depth + 1);
      colors = { ...base.colors };
      tokens = [...base.tokens];
    } catch { /* a missing include just means fewer colours */ }
  }
  Object.assign(colors, data.colors || {});
  let tc = data.tokenColors;
  if (typeof tc === 'string') {
    try {
      const t = parseJsonc(fs.readFileSync(path.join(path.dirname(file), tc), 'utf8'));
      tc = t.tokenColors || t.settings || [];
    } catch { tc = []; }
  }
  if (Array.isArray(tc)) tokens = tokens.concat(tc);
  return { colors, tokens };
}

function tokenColor(tokens, scopes) {
  for (const want of scopes) {
    for (let i = tokens.length - 1; i >= 0; i--) {
      const t = tokens[i];
      const sc = Array.isArray(t.scope) ? t.scope : String(t.scope || '').split(',').map((s) => s.trim());
      if (sc.includes(want) && t.settings && t.settings.foreground) return t.settings.foreground;
    }
  }
  return null;
}

function resolveLabel(raw, nls) {
  if (!raw || !raw.startsWith('%')) return raw;
  const v = nls[raw.replace(/%/g, '')];
  return (v && typeof v === 'object' ? v.message : v) || raw;
}

/**
 * @param {{extensionPath: string, packageJSON: any}[]} extensions
 * @returns {object[]} one entry per theme, keyed by `id` (the value VS Code stores in settings)
 */
function collectThemes(extensions) {
  const out = new Map();
  for (const ext of extensions) {
    const themes = (ext.packageJSON.contributes || {}).themes || [];
    if (!themes.length) continue;
    let nls = {};
    try { nls = JSON.parse(fs.readFileSync(path.join(ext.extensionPath, 'package.nls.json'), 'utf8')); } catch { /* no translations */ }
    const extName = resolveLabel(ext.packageJSON.displayName || ext.packageJSON.name, nls);
    for (const t of themes) {
      const id = resolveLabel(t.id || t.label, nls);
      if (!id || out.has(id)) continue;
      const dark = t.uiTheme === 'vs-dark' || t.uiTheme === 'hc-black';
      let colors = {};
      let tokens = [];
      try { ({ colors, tokens } = readThemeFile(path.join(ext.extensionPath, t.path))); } catch { /* generated at runtime or unreadable */ }
      const bg = colors['editor.background'] || (dark ? '#1e1e1e' : '#ffffff');
      const fg = colors['editor.foreground'] || colors.foreground || (dark ? '#d4d4d4' : '#333333');
      out.set(id, {
        id,
        label: resolveLabel(t.label, nls) || id,
        extension: extName,
        dark,
        highContrast: t.uiTheme && t.uiTheme.startsWith('hc'),
        bg,
        fg,
        chrome: colors['sideBar.background'] || colors['activityBar.background'] || bg,
        status: colors['statusBar.background'] || colors['titleBar.activeBackground'] || bg,
        statusFg: colors['statusBar.foreground'] || colors['titleBar.activeForeground'] || fg,
        accent: colors.focusBorder || colors['button.background'] || colors['activityBarBadge.background'] || fg,
        lineNumber: colors['editorLineNumber.foreground'] || null,
        tokens: Object.fromEntries(Object.entries(TOKEN_SCOPES).map(([k, s]) => [k, tokenColor(tokens, s)])),
      });
    }
  }
  return [...out.values()];
}

module.exports = { collectThemes };
