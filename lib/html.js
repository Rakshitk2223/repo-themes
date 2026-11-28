// The panel's HTML shell. Data arrives later via postMessage.
function renderHtml({ cssUri, jsUri, cspSource, nonce }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource}; img-src ${cspSource}; script-src 'nonce-${nonce}';">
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
<section id="bg" class="bg" aria-labelledby="bg-title">
  <div id="bg-preview" class="bg-preview" aria-hidden="true">
    <div id="bg-preview-win" class="win"></div>
    <div id="bg-preview-img" class="bg-preview-img"></div>
  </div>
  <div class="bg-body">
    <h2 id="bg-title">Background picture</h2>
    <p id="bg-off" class="muted" hidden>Put a blurred picture behind this repo's window, like a screenshot of the app it builds.
      Turning this on adds one small file to VS Code. If a VS Code update removes it, you'll be asked to turn it back on.</p>
    <div id="bg-on" hidden>
      <div class="bg-actions">
        <button id="bg-choose" class="btn primary">Choose image…</button>
        <button id="bg-remove" class="btn secondary">Remove</button>
      </div>
      <div class="seg fit" role="radiogroup" aria-label="Picture size">
        <button role="radio" aria-checked="true" data-fit="cover">Fill window</button>
        <button role="radio" aria-checked="false" data-fit="contain">Whole picture</button>
      </div>
      <div id="bg-sliders" class="sliders">
        <label>Blur <output id="bg-blur-val"></output>
          <span class="stepper"><button type="button" class="step" data-for="bg-blur" data-dir="-1" aria-label="Decrease blur">−</button><input id="bg-blur" type="range" min="0" max="60" step="1"><button type="button" class="step" data-for="bg-blur" data-dir="1" aria-label="Increase blur">+</button></span></label>
        <label>Window opacity <output id="bg-strength-val"></output>
          <span class="stepper"><button type="button" class="step" data-for="bg-strength" data-dir="-1" aria-label="Decrease window opacity">−</button><input id="bg-strength" type="range" min="40" max="100" step="1"
            aria-describedby="bg-hint"><button type="button" class="step" data-for="bg-strength" data-dir="1" aria-label="Increase window opacity">+</button></span></label>
        <label>Zoom <output id="bg-zoom-val"></output>
          <span class="stepper"><button type="button" class="step" data-for="bg-zoom" data-dir="-1" aria-label="Decrease zoom">−</button><input id="bg-zoom" type="range" min="50" max="200" step="1"><button type="button" class="step" data-for="bg-zoom" data-dir="1" aria-label="Increase zoom">+</button></span></label>
      </div>
      <p id="bg-hint" class="muted"></p>
    </div>
    <button id="bg-enable" class="btn primary" hidden>Turn on backgrounds</button>
  </div>
</section>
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
