// Runs inside VS Code's own window (loaded by the repo-themes patch in workbench.html).
//
// The extension writes repo-bg/backgrounds.css with one rule per repo, e.g.
//   #repo-themes-bg[data-parts~="genaicentral"] { background-image: ...; filter: blur(16px); opacity: .18 }
// This script only (1) adds an empty full-window layer that ignores the mouse, (2) tags it with
// the words of the window title, so the rule for this window's repo matches, and (3) reloads
// that stylesheet every second so slider changes show up live. No HTML, no fetch, no eval.
(function () {
  const base = new URL('./', document.currentScript.src);
  const layer = document.createElement('div');
  layer.id = 'repo-themes-bg';
  Object.assign(layer.style, {
    // Size, zoom and edges come from backgrounds.css so the panel can change them live.
    position: 'fixed', zIndex: '100000', pointerEvents: 'none',
    backgroundRepeat: 'no-repeat', backgroundPosition: 'center',
    transition: 'opacity 300ms ease, filter 200ms ease, transform 200ms ease, inset 200ms ease',
  });
  layer.setAttribute('aria-hidden', 'true');
  let sheet = null;

  function tagTitle() {
    // "file.ts - genaicentral - Visual Studio Code" (em dashes) -> words the CSS can match with ~=.
    const parts = document.title.split(/\s+[\u2014\u2013-]\s+/)
      .map((s) => s.trim().replace(/^[\u25cf\u2022]\s*/, '').replace(/\s/g, '\u00a0'))
      .filter(Boolean);
    const value = parts.join(' ');
    if (layer.dataset.parts !== value) layer.dataset.parts = value;
  }

  function reloadSheet() {
    const next = document.createElement('link');
    next.rel = 'stylesheet';
    next.href = new URL(`backgrounds.css?t=${Date.now()}`, base).href;
    next.onload = next.onerror = () => { if (sheet && sheet !== next) sheet.remove(); sheet = next; };
    document.head.appendChild(next);
  }

  function tick() {
    if (!layer.isConnected && document.body) document.body.appendChild(layer);
    tagTitle();
    reloadSheet();
  }

  tick();
  setInterval(tick, 1000);
})();
