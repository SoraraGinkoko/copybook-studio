// 前端：调 /api/layout 拿排版结果，按坐标画预览；导出走 /api/pdf。
const state = {
  options: {
    mode: 'copy',
    copyCols: 7,
    direction: 'vertical',
    grid: 'mi',
    autoFit: true,
    cellMM: 18,
    lineWidth: 0.6,
    perLine: 4,
    pageSize: 'A4',
    script: '',
    work: '',
    kaiFallback: true,
  },
  layout: null,
  page: 0,
};

const $ = (id) => document.getElementById(id);

// ---------- 设置记忆（存服务端 data/settings.json，清缓存/换浏览器都不丢） ----------
let persistTimer = null;

function collectSettings() {
  return {
    options: { ...state.options },
    text: $('text').value,
    fontValue: $('font').value || 'auto',
    commonN: Number($('commonN').value) || 100,
  };
}

/** 改动后 500ms 防抖再写；点「生成字帖」时用 immediate=true 立刻写 */
function persistSettings(immediate = false) {
  if (!immediate) {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => persistSettings(true), 500);
    return;
  }
  clearTimeout(persistTimer);
  fetch('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(collectSettings()),
  }).catch(() => { /* 写不了不影响出帖 */ });
}

async function fetchSettings() {
  try {
    const r = await fetch('/api/settings').then((x) => x.json());
    return r.settings || null;
  } catch {
    return null;
  }
}

/** 把读到的设置回填到控件上（不触发事件，避免互相覆盖） */
function applySettings(s) {
  if (!s) return;
  if (s.options && typeof s.options === 'object') Object.assign(state.options, s.options);
  if (typeof s.text === 'string' && s.text.trim()) $('text').value = s.text;
  if (s.commonN) $('commonN').value = s.commonN;

  // 分段控件高亮
  for (const [id, key] of [['mode', 'mode'], ['grid', 'grid'], ['direction', 'direction']]) {
    const box = $(id);
    if (!box) continue;
    for (const b of box.children) b.classList.toggle('on', b.dataset.value === state.options[key]);
  }
  // 滑块与数值
  $('cellMM').value = state.options.cellMM;
  $('cellVal').textContent = `${state.options.cellMM} mm`;
  $('copyCols').value = state.options.copyCols;
  $('copyColsVal').textContent = state.options.copyCols;
  $('perLine').value = state.options.perLine;
  $('perLineVal').textContent = state.options.perLine;
  // 复选与下拉
  $('kaiFallback').checked = state.options.kaiFallback !== false;
  $('pageSize').value = state.options.pageSize || 'A4';
  if ($('autoFit')) $('autoFit').checked = state.options.autoFit !== false;
  if ($('lineWidth')) {
    $('lineWidth').value = state.options.lineWidth || 0.6;
    $('lineWidthVal').textContent = `${Number(state.options.lineWidth || 0.6).toFixed(1)} pt`;
  }
  if (typeof syncAutoFit === 'function') syncAutoFit();

  syncModeFields();
}

/** 恢复默认设置：内置 DEFAULTS 的那一套 */
function resetSettings() {
  Object.assign(state.options, {
    mode: 'copy',
    copyCols: 7,
    direction: 'vertical',
    grid: 'mi',
    autoFit: true,
    cellMM: 18,
    lineWidth: 0.6,
    perLine: 4,
    pageSize: 'A4',
    script: '',
    work: '',
    kaiFallback: true,
  });
  $('font').value = 'auto';
  applyFontValue('auto');
  applySettings({ options: state.options, commonN: 100 });
  persistSettings(true);
  if (state.layout) generate({ keepPage: false });
  else generate({ keepPage: false });
}

// ---------- 分段控件 ----------
function bindSegmented(id, key) {
  const box = $(id);
  box.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    [...box.children].forEach((b) => b.classList.toggle('on', b === btn));
    state.options[key] = btn.dataset.value;
    persistSettings();
  });
}
bindSegmented('direction', 'direction');
bindSegmented('grid', 'grid');
bindSegmented('mode', 'mode');

// 临写模式隐藏「每行字数」和「排版方向」，整篇模式隐藏「每行格数」
function syncModeFields() {
  const copy = state.options.mode === 'copy';
  $('copyColsField').hidden = !copy;
  $('perLineField').hidden = copy;
  $('directionField').hidden = copy;
  $('modeHint').textContent = copy
    ? '左格印范字，右边留空格自己写。钢笔用 15–20mm。'
    : '按输入顺序铺满整页，适合通篇临摹或对照。';
}
syncModeFields();
$('mode').addEventListener('click', syncModeFields);

$('cellMM').addEventListener('input', (e) => {
  state.options.cellMM = Number(e.target.value);
  $('cellVal').textContent = `${e.target.value} mm`;
  persistSettings();
});
$('copyCols').addEventListener('input', (e) => {
  state.options.copyCols = Number(e.target.value);
  $('copyColsVal').textContent = e.target.value;
  persistSettings();
});
$('perLine').addEventListener('input', (e) => {
  state.options.perLine = Number(e.target.value);
  $('perLineVal').textContent = e.target.value;
  persistSettings();
});

$('autoFit').addEventListener('change', (e) => {
  state.options.autoFit = e.target.checked;
  syncAutoFit();
  persistSettings();
  if (state.layout) generate({ keepPage: true });
});
$('lineWidth').addEventListener('input', (e) => {
  state.options.lineWidth = Number(e.target.value);
  $('lineWidthVal').textContent = `${Number(e.target.value).toFixed(1)} pt`;
  persistSettings();
  if (state.layout) generate({ keepPage: true });
});

// 自动铺满时禁用手动尺寸滑块，并把算出来的值显示出来
function syncAutoFit() {
  const auto = state.options.autoFit !== false;
  $('cellMM').disabled = auto;
  $('cellMMField').style.opacity = auto ? .55 : 1;
  $('autoFitHint').textContent = auto
    ? '按列数反算格子大小，正好铺满页宽，不用再试。'
    : '手动模式：格子大小由下面的滑块决定。';
  $('cellVal').textContent = auto && state.layout
    ? `${state.layout.grid.cellMM.toFixed(1)} mm · 自动`
    : `${state.options.cellMM} mm`;
}

$('pageSize').addEventListener('change', (e) => {
  state.options.pageSize = e.target.value;
  persistSettings();
});

// 载入常用字：按字频排序，只取字库里真有的字
$('text').addEventListener('input', () => persistSettings());

$('loadCommon').addEventListener('click', async () => {
  const n = Math.max(1, Number($('commonN').value) || 100);
  const btn = $('loadCommon');
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = '载入中…';
  try {
    const r = await fetch(`/api/common?n=${n}`).then((x) => x.json());
    $('text').value = r.chars;
    btn.textContent = `已载入 ${r.found} 字`;
    if (state.layout) generate({ keepPage: true });
  } catch (err) {
    btn.textContent = '加载失败';
  } finally {
    setTimeout(() => { btn.textContent = label; btn.disabled = false; }, 1200);
  }
});


// 按当前格子尺寸与线宽生成格线 data URI：viewBox 100 单位 = 一个格子
function gridDataUri(type, cellPt, lw) {
  if (type === 'none') return 'none';
  const sw = (lw / cellPt) * 100;          // 线宽换算到 viewBox 单位
  const outer = sw.toFixed(2);
  const inner = (sw * 0.67).toFixed(2);
  const diag = (sw * 0.58).toFixed(2);
  const cross = `%3Cline x1='50' y1='0' x2='50' y2='100' stroke='%23d3cabb' stroke-width='${inner}' stroke-dasharray='1.4 3'/%3E%3Cline x1='0' y1='50' x2='100' y2='50' stroke='%23d3cabb' stroke-width='${inner}' stroke-dasharray='1.4 3'/%3E`;
  const diagonals = type === 'mi'
    ? `%3Cline x1='0' y1='0' x2='100' y2='100' stroke='%23ddd5c8' stroke-width='${diag}' stroke-dasharray='1.2 3.6'/%3E%3Cline x1='0' y1='100' x2='100' y2='0' stroke='%23ddd5c8' stroke-width='${diag}' stroke-dasharray='1.2 3.6'/%3E`
    : '';
  const rect = `%3Crect x='0.4' y='0.4' width='99.2' height='99.2' fill='none' stroke='%23b8ac9a' stroke-width='${outer}' stroke-dasharray='3 2.4'/%3E`;
  const svg = `%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'%3E${rect}${cross}${diagonals}%3C/svg%3E`;
  return `url(\"data:image/svg+xml,${svg}\")`;
}

// ---------- 预览 ----------
function paperSizePx(page) {
  const wrap = $('paperWrap');
  const availW = wrap.clientWidth - 52;
  const availH = wrap.clientHeight - 52;
  const ratio = page.width / page.height;
  const w = Math.min(availW, availH * ratio);
  const h = w / ratio;
  return { w: Math.max(200, w), h: Math.max(280, h) };
}

function renderPage() {
  const layout = state.layout;
  const wrap = $('paperWrap');
  wrap.innerHTML = '';
  if (!layout) return;

  const { w, h } = paperSizePx(layout.page);
  const paper = document.createElement('div');
  paper.className = 'page';
  paper.style.width = `${w}px`;
  paper.style.height = `${h}px`;

  const sx = w / layout.page.width;
  const sy = h / layout.page.height;

  // 整页网格（缺字处也留格）；线宽与格子尺寸每帧重算
  const gridBg = gridDataUri(layout.grid.type, layout.grid.cell, layout.lineWidth || 0.6);
  if (layout.grid.type !== 'none' && layout.grid.rects) {
    for (const rect of layout.grid.rects) {
      const g = document.createElement('div');
      g.className = 'cell grid-dynamic';
      g.style.backgroundImage = gridBg;
      g.style.left = `${rect.x * sx}px`;
      g.style.top = `${(layout.page.height - rect.y - rect.h) * sy}px`;
      g.style.width = `${rect.w * sx}px`;
      g.style.height = `${rect.h * sy}px`;
      paper.appendChild(g);
    }
  }

  for (const cell of layout.cells.filter((c) => c.page === state.page)) {
    const el = document.createElement('div');
    el.className = 'cell';
    if (!cell.image) el.classList.add('missing');
    el.style.left = `${cell.x * sx}px`;
    el.style.top = `${(layout.page.height - cell.y - cell.h) * sy}px`;
    el.style.width = `${cell.w * sx}px`;
    el.style.height = `${cell.h * sy}px`;
    el.title = cell.image
      ? `${cell.char} · ${cell.work}${cell.generated ? '（AI 生成）' : ''}`
      : `${cell.char}（字库缺失）`;
    if (cell.generated) el.classList.add('generated');

    if (cell.image) {
      const img = document.createElement('img');
      // 带版本号的 URL：重新生成字库后不会吃到浏览器旧图
      img.src = `/${cell.image}${layout.version ? `?v=${layout.version}` : `?t=${Date.now()}`}`;
      img.alt = cell.char;
      img.loading = 'eager';
      el.appendChild(img);
    }
    el.addEventListener('click', () => openVariants(cell.char));
    paper.appendChild(el);
  }

  wrap.appendChild(paper);

  $('pageLabel').textContent = `${state.page + 1} / ${layout.pages}`;
  $('prevPage').disabled = state.page <= 0;
  $('nextPage').disabled = state.page >= layout.pages - 1;
}

// ---------- 变体选择 ----------
let variantChar = '';

async function openVariants(char) {
  if (!char) return;
  variantChar = char;
  const grid = $('variantGrid');
  $('variantChar').textContent = `「${char}」`;
  $('variantCount').textContent = '加载中…';
  grid.innerHTML = '';
  $('clearPrefer').hidden = true;

  let data;
  try {
    data = await fetch(`/api/variants?char=${encodeURIComponent(char)}`).then((r) => r.json());
  } catch {
    $('variantCount').textContent = '加载失败';
    return;
  }

  const items = data.items || [];
  $('variantCount').textContent = items.length ? `共 ${items.length} 版` : '字库没有这个字';
  $('clearPrefer').hidden = data.preferred == null;
  if (!items.length) {
    grid.innerHTML = '';
    return;
  }

  for (const it of items) {
    const card = document.createElement('div');
    card.className = 'variant' + (it.disabled ? ' off' : '') + (it.preferred ? ' on' : '');
    card.title = `${it.work}${it.page ? ` · 第 ${it.page} 页` : ''}`;

    const pic = document.createElement('img');
    pic.src = `/${it.image}`;
    pic.alt = it.char;
    pic.loading = 'lazy';
    card.appendChild(pic);

    const tag = document.createElement('span');
    tag.className = 'vtag';
    tag.textContent = it.edited ? `${it.work} · 已编辑` : it.work;
    card.appendChild(tag);

    // ✎ 编辑这一版：擦掉印章/水印/邻字残笔
    const pen = document.createElement('button');
    pen.className = 'vpen';
    pen.type = 'button';
    pen.textContent = '✎';
    pen.title = '编辑这一版（擦除噪点）';
    pen.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditor(it);
    });
    card.appendChild(pen);

    const x = document.createElement('button');
    x.className = 'vx';
    x.type = 'button';
    x.textContent = it.disabled ? '↺' : '✕';
    x.title = it.disabled ? '恢复这一版' : '永久排除这一版';
    x.addEventListener('click', async (e) => {
      e.stopPropagation();
      await postPrefs({ action: 'disable', id: it.id, on: !it.disabled });
      openVariants(char);
      if (state.layout) generate({ keepPage: true });
    });
    card.appendChild(x);

    card.addEventListener('click', async () => {
      await postPrefs({ action: 'prefer', char, id: it.id });
      openVariants(char);
      if (state.layout) generate({ keepPage: true });
    });

    grid.appendChild(card);
  }
}

// ---------- 字形编辑器（只擦不补） ----------
const editor = { item: null, canvas: null, ctx: null, drawing: false, undo: [] };

function openEditor(item) {
  editor.item = item;
  editor.undo = [];
  const cv = $('editCanvas');
  editor.canvas = cv;
  editor.ctx = cv.getContext('2d');
  $('editor').hidden = false;
  $('editChar').textContent = item.char;
  $('editSrc').textContent = `${item.work}${item.page ? ` · 第 ${item.page} 页` : ''}${item.edited ? ' · 已编辑' : ''}`;
  $('revertGlyph').hidden = !item.edited;

  const img = new Image();
  img.onload = () => {
    editor.ctx.clearRect(0, 0, cv.width, cv.height);
    editor.ctx.drawImage(img, 0, 0, cv.width, cv.height);
    editor.undo = [editor.ctx.getImageData(0, 0, cv.width, cv.height)];
  };
  img.src = `/${item.image}?t=${Date.now()}`;
}

function snapEdit() {
  const d = editor.ctx.getImageData(0, 0, editor.canvas.width, editor.canvas.height);
  editor.undo.push(d);
  if (editor.undo.length > 25) editor.undo.shift();
}

function canvasPos(e) {
  const r = editor.canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (editor.canvas.width / r.width),
    y: (e.clientY - r.top) * (editor.canvas.height / r.height),
  };
}

function eraseAt(x, y) {
  const ctx = editor.ctx;
  const radius = Number($('brushSize').value) / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

$('brushSize').addEventListener('input', (e) => {
  $('brushVal').textContent = e.target.value;
});

$('editCanvas').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  editor.drawing = true;
  editor.canvas.setPointerCapture(e.pointerId);
  snapEdit();
  const { x, y } = canvasPos(e);
  eraseAt(x, y);
});
$('editCanvas').addEventListener('pointermove', (e) => {
  if (!editor.drawing) return;
  const { x, y } = canvasPos(e);
  eraseAt(x, y);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) =>
  $('editCanvas').addEventListener(ev, () => { editor.drawing = false; })
);

$('undoEdit').addEventListener('click', () => {
  if (editor.undo.length <= 1) return;
  editor.undo.pop();
  editor.ctx.putImageData(editor.undo[editor.undo.length - 1], 0, 0);
});

// 保存前重排：裁到墨迹边界 → 居中 → 占画布 80%，与全库规格一致
function normalizeCanvas(src) {
  const S = src.width;
  const FILL = 0.8;
  const d = src.getContext('2d').getImageData(0, 0, S, S).data;
  let minX = 1e9;
  let minY = 1e9;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (d[(y * S + x) * 4 + 3] > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;

  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const scale = (S * FILL) / Math.max(w, h);
  const out = document.createElement('canvas');
  out.width = S;
  out.height = S;
  const octx = out.getContext('2d');
  octx.drawImage(src, minX, minY, w, h,
    (S - w * scale) / 2, (S - h * scale) / 2, w * scale, h * scale);
  return out;
}

$('saveEdit').addEventListener('click', async () => {
  if (!editor.item) return;
  const norm = normalizeCanvas(editor.canvas);
  if (!norm) {
    alert('这个字已经没有墨迹了，不能保存。点「取消」退出。');
    return;
  }
  const btn = $('saveEdit');
  btn.disabled = true;
  btn.textContent = '保存中…';
  try {
    const r = await fetch('/api/glyph/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: editor.item.sourceImage, png: norm.toDataURL('image/png') }),
    }).then((x) => x.json());
    if (!r.ok) throw new Error(r.error || '未知错误');
    $('editor').hidden = true;
    openVariants(editor.item.char);
    if (state.layout) generate({ keepPage: true });
  } catch (err) {
    alert('保存失败：' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '保存';
  }
});

$('revertGlyph').addEventListener('click', async () => {
  if (!editor.item) return;
  await fetch('/api/glyph/revert', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: editor.item.sourceImage }),
  });
  $('editor').hidden = true;
  openVariants(editor.item.char);
  if (state.layout) generate({ keepPage: true });
});

$('cancelEdit').addEventListener('click', () => {
  $('editor').hidden = true;
});


$('resetSettings').addEventListener('click', () => {
  resetSettings();
  $('saveState').textContent = '已恢复默认设置';
  setTimeout(() => { $('saveState').textContent = '设置会自动记住'; }, 1800);
});

async function postPrefs(body) {  return fetch('/api/prefs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((r) => r.json());
}

$('clearPrefer').addEventListener('click', async () => {
  if (!variantChar) return;
  await postPrefs({ action: 'prefer', char: variantChar, id: null });
  openVariants(variantChar);
  if (state.layout) generate({ keepPage: true });
});

// 手动查看某个字的版本
$('variantLoad').addEventListener('click', () => {
  const ch = ($('variantInput').value || '').trim();
  if (ch) openVariants(ch[0]);
});
$('variantInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const ch = (e.target.value || '').trim();
    if (ch) openVariants(ch[0]);
  }
});

function renderMissing(layout) {
  const box = $('missingBox');
  if (!layout.missing.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  $('missingCount').textContent = `（${layout.missing.length} 字）`;
  $('missingList').innerHTML = layout.missing
    .map((c) => `<span title="字库缺失">${c}</span>`)
    .join('');
}

function renderStat(layout) {
  const found = layout.cells.filter((c) => c.image).length;
  const pct = layout.totalChars ? Math.round((found / layout.totalChars) * 100) : 0;
  const dpi = layout.effectiveDpi || 0;
  const warn = dpi && dpi < 120 ? ' ⚠' : '';
  const dpiText = dpi ? ` · 打印 ${dpi} dpi${warn}` : '';
  $('statLine').textContent =
    `${layout.totalChars} 字 · ${layout.pages} 页 · 命中 ${found} 字（${pct}%）${dpiText}`;
  $('statLine').title = dpi
    ? `字形原始像素约 ${layout.glyphPxMedian}px，按当前字号打印约为 ${dpi} dpi；低于 120 dpi 建议调小字号。`
    : '';
}

// ---------- 生成 ----------
// keepPage=true 时停在当前页（换某字的版本、改排版细节时不该被踢回第一页）
async function generate({ keepPage = false } = {}) {
  const btn = $('generate');
  const prevPage = state.page;
  btn.disabled = true;
  btn.textContent = '生成中…';
  try {
    const res = await fetch('/api/layout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: $('text').value, options: state.options }),
    });
    if (!res.ok) throw new Error(await res.text());
    state.layout = await res.json();
    persistSettings(true);   // 出帖时立刻记住这次设置与文字
    state.page = keepPage ? Math.min(prevPage, Math.max(0, state.layout.pages - 1)) : 0;
    renderPage();
    renderMissing(state.layout);
    renderStat(state.layout);
    $('export').disabled = state.layout.cells.length === 0;
    if (typeof syncAutoFit === 'function') syncAutoFit();
  } catch (err) {
    alert('生成失败：' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '生成字帖';
  }
}

async function exportPdf() {
  const btn = $('export');
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = '导出中…';
  try {
    const res = await fetch('/api/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: $('text').value, options: state.options }),
    });
    if (!res.ok) throw new Error(await res.text());
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'copybook.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (err) {
    alert('导出失败：' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

$('generate').addEventListener('click', () => generate({ keepPage: false }));
$('export').addEventListener('click', exportPdf);
$('prevPage').addEventListener('click', () => { if (state.page > 0) { state.page--; renderPage(); } });
$('nextPage').addEventListener('click', () => {
  if (state.layout && state.page < state.layout.pages - 1) { state.page++; renderPage(); }
});
window.addEventListener('resize', () => { if (state.layout) renderPage(); });

// ---------- 字体（按书体 / 具体作品）----------
function applyFontValue(value) {
  if (value === 'auto') {
    // 不限定书体/作品，按库内优先级取：行书各帖 > 楷书
    state.options.script = '';
    state.options.work = '';
  } else if (value.startsWith('work:')) {
    state.options.work = value.slice(5);
    state.options.script = '';
  } else {
    state.options.script = value.slice(7);
    state.options.work = '';
  }
}

$('font').addEventListener('change', (e) => {
  applyFontValue(e.target.value);
  if (state.layout) generate({ keepPage: true });
});

$('kaiFallback').addEventListener('change', (e) => {
  state.options.kaiFallback = e.target.checked;
  if (state.layout) generate({ keepPage: true });
});

async function loadFonts() {
  const s = await fetch('/api/stats').then((r) => r.json());
  const sel = $('font');
  const byScript = {};
  for (const w of s.works) (byScript[w.script] ||= []).push(w);

  const opts = [{ value: 'auto', label: '行书优先（缺失才用楷书）' }];
  for (const [script, works] of Object.entries(byScript)) {
    const total = works.reduce((a, b) => a + b.n, 0);
    const chars = new Set();
    opts.push({ value: `script:${script}`, label: `${script} · 全部（${total} 字）` });
    for (const w of works.sort((a, b) => b.n - a.n)) {
      opts.push({ value: `work:${w.work}`, label: `${script} · ${w.work}（${w.n} 字）` });
    }
  }
  sel.innerHTML = opts.map((o) => `<option value="${o.value}">${o.label}</option>`).join('');
  applyFontValue(sel.value);

  const works = s.works.map((w) => `${w.work} ${w.n}`).join(' · ');
  $('libInfo').innerHTML =
    `字形库：<b>${s.glyphs}</b> 个字形 / <b>${s.chars}</b> 个汉字<br>${works}<br>` +
    `书体：${s.scripts.map((x) => `${x.script}（${x.chars} 字）`).join('、')}｜墨迹 · 拓本`;
  $('fontHint').textContent = '每种字体只覆盖它自己出现过的字；没有的字留空，不混用别的字体。';
}

// 打开页面：字体列表 → 读上次设置 → 回填控件 → 生成一次
(async () => {
  await loadFonts().catch(() => {
    $('font').innerHTML = '<option value="script:楷书">楷书 · 全部</option>';
  });

  const saved = await fetchSettings();
  if (saved) {
    applySettings(saved);
    // 字体下拉要在列表填好之后再设，否则设不进去
    if (saved.fontValue && [...$('font').options].some((o) => o.value === saved.fontValue)) {
      $('font').value = saved.fontValue;
      applyFontValue(saved.fontValue);
    }
  }
  await generate({ keepPage: false });
})();

