// Parse JSON with comments and trailing commas (VS Code settings and theme files).
function parseJsonc(text) {
  const noComments = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str || '');
  const noTrailing = noComments.replace(/,(\s*[}\]])/g, '$1');
  return noTrailing.trim() ? JSON.parse(noTrailing) : {};
}

module.exports = { parseJsonc };
