// Panel UI. Receives { repo, current, themes, owners } from the extension and sends back
// preview / keep / swap / cancel messages.
(function () {
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const state = { data: null, filter: 'all', light: false, query: '', selected: null };

  // Theme files are third-party input: only accept plain colour values, never markup.
  const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i;
  const color = (v, fallback) => (typeof v === 'string' && COLOR.test(v.trim()) ? v.trim() : fallback);

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'style') for (const [p, val] of Object.entries(v)) node.style.setProperty(p, val);
      else if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else node.setAttribute(k, v);
    }
    for (const c of children) node.append(c);
    return node;
  }

  function snippet(t, repoName) {
    const fg = color(t.fg, '#cccccc');
    const tk = (name) => color(t.tokens[name], fg);
    const span = (c, text) => el('span', { style: { color: c }, text });
    const lineColor = color(t.lineNumber, fg);
    const lines = [
      [span(tk('comment'), '// ship it')],
      [span(tk('keyword'), 'const'), ' ', span(tk('variable'), 'repo'), ' = ', span(tk('string'), `"${repoName}"`), ';'],
      [span(tk('keyword'), 'function'), ' ', span(tk('fn'), 'paint'), '(', span(tk('variable'), 'n'), ') {'],
      ['  ', span(tk('keyword'), 'return'), ' ', span(tk('variable'), 'n'), ' * ', span(tk('number'), '42'), ';'],
      ['}'],
    ];
    const pre = el('pre', { style: { color: fg } });
    lines.forEach((parts, i) => {
      pre.append(el('span', { class: 'ln', style: { color: lineColor }, text: String(i + 1) }), ...parts);
      if (i < lines.length - 1) pre.append('\n');
    });
    return pre;
  }

  // Warm, soft backgrounds first (red above blue, low saturation), so comfortable themes
  // lead the list and loud ones like Red sink.
  function warmth(t) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(color(t.bg, '#000000'));
    if (!m) return 0;
    const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    return (r - b) - (sat > 0.5 ? 200 : 0);
  }

  function ownerOf(id) {
    const d = state.data;
    if (id === d.current) return { kind: 'mine', label: 'This repo' };
    if (d.owners[id]) return { kind: 'taken', label: d.owners[id] };
    return { kind: 'free', label: 'Free' };
  }

  function visibleThemes() {
    const d = state.data;
    const q = state.query.trim().toLowerCase();
    const rank = { mine: 0, free: 1, taken: 2 };
    return d.themes
      .filter((t) => !t.highContrast)
      .filter((t) => state.light || t.dark || t.id === d.current)
      .filter((t) => {
        const kind = ownerOf(t.id).kind;
        if (state.filter === 'free') return kind === 'free';
        if (state.filter === 'taken') return kind !== 'free';
        return true;
      })
      .filter((t) => !q || t.label.toLowerCase().includes(q) || t.extension.toLowerCase().includes(q)
        || (d.owners[t.id] || '').toLowerCase().includes(q))
      .sort((a, b) => rank[ownerOf(a.id).kind] - rank[ownerOf(b.id).kind] || warmth(b) - warmth(a) || a.label.localeCompare(b.label));
  }

  function render() {
    const d = state.data;
    $('repo').textContent = d.repo.name;
    const cur = d.themes.find((t) => t.id === d.current);
    $('current').textContent = cur ? `Theme: ${cur.label}` : 'No theme yet. Pick one below.';

    const list = visibleThemes();
    $('empty').hidden = list.length > 0;
    const shortRepo = d.repo.name.split('/').pop();
    $('grid').replaceChildren(...list.map((t) => {
      const o = ownerOf(t.id);
      const bg = color(t.bg, '#1e1e1e');
      const win = el('div', { class: 'win', style: { background: bg } }, [
        el('div', { class: 'strip', style: { background: color(t.status, bg), color: color(t.statusFg, color(t.fg, '#cccccc')) } }, [
          el('span', { class: 'owner', text: o.label }),
          el('span', { 'aria-hidden': 'true', text: o.kind === 'mine' ? '●' : '' }),
        ]),
        snippet(t, shortRepo),
      ]);
      const meta = el('span', { class: 'meta' }, [
        el('span', { class: 'name', text: t.label }),
        el('span', { class: 'ext', text: t.extension }),
      ]);
      const card = el('button', {
        class: `card ${o.kind}`, 'aria-pressed': String(state.selected === t.id), 'aria-label': `${t.label}, ${o.label}`,
      }, [win, meta]);
      card.dataset.id = t.id;
      return card;
    }));
    renderBar();
    renderBg();
  }

  // ---- background picture ------------------------------------------------------------
  const bgLook = { blur: 16, strength: 0.18, fit: 'cover', zoom: 1 };
  let bgTimer = null;

  function previewTheme() {
    const d = state.data;
    return d.themes.find((t) => t.id === state.selected) || d.themes.find((t) => t.id === d.current) || d.themes[0];
  }

  function paintBgPreview() {
    const d = state.data;
    const t = previewTheme();
    const bg = color(t.bg, '#1e1e1e');
    $('bg-preview-win').style.setProperty('background', bg);
    $('bg-preview-win').replaceChildren(
      el('div', { class: 'strip', style: { background: color(t.status, bg), color: color(t.statusFg, color(t.fg, '#cccccc')) } }, [
        el('span', { class: 'owner', text: d.repo.name.split('/').pop() }),
      ]),
      snippet(t, d.repo.name.split('/').pop()),
    );
    const img = $('bg-preview-img');
    const uri = d.bg && d.bg.image;
    if (!uri || !/^https?:\/\/[^"'()\\\s]+$/.test(uri)) { img.style.setProperty('opacity', '0'); return; }
    // The preview is a fraction of the real window, so scale the blur down to match.
    const scale = $('bg-preview').clientWidth / Math.max(window.innerWidth, 1);
    img.style.setProperty('background-image', `url("${uri}")`);
    img.style.setProperty('filter', `blur(${(bgLook.blur * scale).toFixed(1)}px)`);
    img.style.setProperty('opacity', String(bgLook.strength));
    img.style.setProperty('background-size', bgLook.fit === 'contain' ? 'contain' : 'cover');
    img.style.setProperty('transform', `scale(${bgLook.zoom})`);
    img.style.setProperty('inset', `-${(bgLook.blur * 2 * scale).toFixed(1)}px`);
  }

  function renderBg() {
    const d = state.data;
    const bg = d.bg || {};
    $('bg-off').hidden = !!bg.enabled;
    $('bg-enable').hidden = !!bg.enabled;
    $('bg-on').hidden = !bg.enabled;
    const has = !!bg.image;
    if (has) { bgLook.blur = bg.blur; bgLook.strength = bg.strength; bgLook.fit = bg.fit || 'cover'; bgLook.zoom = bg.zoom || 1; }
    document.querySelectorAll('.seg.fit button').forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset.fit === bgLook.fit));
      b.disabled = !has;
    });
    $('bg-zoom').disabled = !has;
    document.querySelectorAll('.step').forEach((b) => { b.disabled = !has; });
    $('bg-zoom').value = String(Math.round(bgLook.zoom * 100));
    $('bg-zoom-val').textContent = `${Math.round(bgLook.zoom * 100)}%`;
    $('bg-remove').hidden = !has;
    $('bg-choose').textContent = has ? 'Change image…' : 'Choose image…';
    $('bg-blur').disabled = $('bg-strength').disabled = !has;
    $('bg-blur').value = String(bgLook.blur);
    // Stored as picture strength; shown as window opacity (100% = solid theme, lower = more picture).
    $('bg-strength').value = String(100 - Math.round(bgLook.strength * 100));
    $('bg-blur-val').textContent = `${bgLook.blur}px`;
    $('bg-strength-val').textContent = `${100 - Math.round(bgLook.strength * 100)}%`;
    $('bg-hint').textContent = has
      ? 'Lower window opacity shows more of the picture. Changes reach this window within a second.'
      : 'No picture yet. A screenshot of the app this repo builds works best.';
    paintBgPreview();
  }

  function onSlide() {
    bgLook.blur = Number($('bg-blur').value);
    bgLook.strength = (100 - Number($('bg-strength').value)) / 100;
    bgLook.zoom = Number($('bg-zoom').value) / 100;
    $('bg-zoom-val').textContent = `${Math.round(bgLook.zoom * 100)}%`;
    $('bg-blur-val').textContent = `${bgLook.blur}px`;
    $('bg-strength-val').textContent = `${100 - Math.round(bgLook.strength * 100)}%`;
    paintBgPreview();
    clearTimeout(bgTimer);
    bgTimer = setTimeout(() => vscode.postMessage({ type: 'bg-look', ...bgLook }), 120);
  }
  $('bg-blur').addEventListener('input', onSlide);
  $('bg-strength').addEventListener('input', onSlide);
  $('bg-zoom').addEventListener('input', onSlide);

  // - / + buttons: one step per click; hold to keep stepping.
  document.querySelectorAll('.step').forEach((btn) => {
    let hold = null;
    const input = $(btn.dataset.for);
    const step = () => {
      if (input.disabled) return;
      if (btn.dataset.dir === '1') input.stepUp(); else input.stepDown();
      onSlide();
    };
    const stop = () => { clearTimeout(hold); clearInterval(hold); hold = null; };
    btn.addEventListener('click', (e) => { if (e.detail === 0) step(); }); // keyboard Enter/Space
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      step();
      hold = setTimeout(() => { hold = setInterval(step, 70); }, 400);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, stop));
  });
  document.querySelectorAll('.seg.fit button').forEach((b) => b.addEventListener('click', () => {
    bgLook.fit = b.dataset.fit;
    document.querySelectorAll('.seg.fit button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    onSlide();
  }));
  $('bg-choose').addEventListener('click', () => vscode.postMessage({ type: 'bg-choose' }));
  $('bg-remove').addEventListener('click', () => vscode.postMessage({ type: 'bg-remove' }));
  $('bg-enable').addEventListener('click', () => vscode.postMessage({ type: 'bg-enable' }));
  window.addEventListener('resize', () => state.data && paintBgPreview());

  function renderBar() {
    const d = state.data;
    const id = state.selected;
    if (!id || id === d.current) { $('bar').hidden = true; return; }
    const t = d.themes.find((x) => x.id === id);
    const o = ownerOf(id);
    const cur = d.themes.find((x) => x.id === d.current);
    $('bar').hidden = false;
    $('bar-title').textContent = `Previewing ${t.label}`;
    const apply = $('apply');
    if (o.kind === 'taken') {
      apply.textContent = `Swap with ${o.label.split('/').pop()}`;
      apply.disabled = !cur;
      $('bar-note').textContent = cur
        ? `${o.label} gets ${cur.label} in return.`
        : `${o.label} already uses this. Give this repo a free theme first, then you can swap.`;
    } else {
      apply.textContent = 'Use for this repo';
      apply.disabled = false;
      $('bar-note').textContent = cur ? `Replaces ${cur.label}. ${cur.label} becomes free.` : 'Nothing else changes.';
    }
  }

  $('grid').addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (!card) return;
    const id = card.dataset.id;
    state.selected = id;
    vscode.postMessage({ type: id === state.data.current ? 'cancel' : 'preview', id });
    document.querySelectorAll('.card').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.id === id)));
    renderBar();
    paintBgPreview();
  });
  $('apply').addEventListener('click', () => {
    const o = ownerOf(state.selected);
    vscode.postMessage({ type: o.kind === 'taken' ? 'swap' : 'keep', id: state.selected });
  });
  function cancel() {
    state.selected = null;
    vscode.postMessage({ type: 'cancel' });
    render();
  }
  $('cancel').addEventListener('click', cancel);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.selected) cancel(); });

  document.querySelectorAll('.seg:not(.fit) button').forEach((b) => b.addEventListener('click', () => {
    state.filter = b.dataset.filter;
    document.querySelectorAll('.seg:not(.fit) button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    render();
  }));
  $('search').addEventListener('input', (e) => { state.query = e.target.value; render(); });
  $('light').addEventListener('change', (e) => { state.light = e.target.checked; render(); });

  window.addEventListener('message', (e) => {
    if (e.data.type !== 'data') return;
    state.data = e.data.payload;
    if (e.data.reset) state.selected = null;
    render();
  });
  vscode.postMessage({ type: 'ready' });
})();
