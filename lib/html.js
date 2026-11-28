// The panel's HTML shell. Data arrives later via postMessage.
function renderHtml({ cssUri, jsUri, cspSource, nonce }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource}; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${cssUri}">
<title>Repo Themes</title>
</head>
<body>
<header class="head">
  <div>
    <h1 id="repo">Loading themes…</h1>
    <p id="current" class="muted"></p>
  </div>
  <div class="controls" role="group" aria-label="Filter themes">
    <input id="search" type="search" placeholder="Find a theme" aria-label="Find a theme">
    <div class="seg" role="radiogroup" aria-label="Show">
      <button role="radio" aria-checked="true" data-filter="all">All</button>
      <button role="radio" aria-checked="false" data-filter="free">Free</button>
      <button role="radio" aria-checked="false" data-filter="taken">In use</button>
    </div>
    <label class="check"><input id="light" type="checkbox"> Light themes</label>
  </div>
</header>
<main id="grid" class="grid" aria-live="polite"></main>
<p id="empty" class="muted empty" hidden>No theme matches that. Clear the search or switch the filter to All.</p>
<footer id="bar" class="bar" hidden>
  <div class="bar-text">
    <strong id="bar-title"></strong>
    <span id="bar-note" class="muted"></span>
  </div>
  <div class="bar-actions">
    <button id="cancel" class="btn secondary">Cancel</button>
    <button id="apply" class="btn primary"></button>
  </div>
</footer>
<script nonce="${nonce}" src="${jsUri}"></script>
</body>
</html>`;
}

module.exports = { renderHtml };
