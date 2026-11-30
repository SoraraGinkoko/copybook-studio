// 排版引擎：把「字序列」排成 A4 页面网格。
// 预览和 PDF 共用同一份结果，保证所见即所得。
const { PUNCT } = require('./glyphdb');

const PT_PER_MM = 72 / 25.4;
const PAGE_SIZES = {
  A4: { w: 210 * PT_PER_MM, h: 297 * PT_PER_MM },
};

const MARGIN = 38;   // 页边距 (pt) ≈ 13.4mm
const FOOTER = 26;   // 页脚留给页码

const DEFAULTS = {
  mode: 'copy',           // copy=临写（每行 1 范字 + N 空格）| grid=整篇排版
  copyCols: 7,            // 临写模式每行总格数（含范字）
  direction: 'vertical',  // vertical | horizontal
  grid: 'mi',              // tian | mi | none
  autoFit: true,          // true=按列数自动算格子大小铺满；false=用手动 cellMM
  cellMM: 18,             // 手动模式下的格子边长 (mm)
  lineWidth: 0.6,         // 外框线宽 (pt)；十字按 67%、米字斜线按 58% 跟随
  perLine: 4,             // 横排=每行字数；竖排=每列字数
  pageSize: 'A4',
  script: '楷书',          // 楷书 | 行书；空字符串表示不限书体
  work: '',               // 指定作品名时只取该作品的字形，优先于 script
  kaiFallback: true,      // 行书缺字时是否用楷书补
};

function tokenize(text) {
  const tokens = [];
  for (const ch of String(text || '')) {
    if (ch === '\n' || ch === '\r') { tokens.push({ type: 'break' }); continue; }
    if (/\s/.test(ch)) continue;
    if (PUNCT.has(ch)) { tokens.push({ type: 'punct', char: ch }); continue; }
    tokens.push({ type: 'char', char: ch });
  }
  // 去掉开头/结尾多余的换行
  while (tokens.length && tokens[0].type === 'break') tokens.shift();
  while (tokens.length && tokens[tokens.length - 1].type === 'break') tokens.pop();
  return tokens;
}

/**
 * @param {string} text 输入文本
 * @param {object} options 排版设置
 * @param {GlyphDatabase} db 字形库
 */
function buildLayout(text, options, db) {
  const opt = { ...DEFAULTS, ...(options || {}) };
  const page = PAGE_SIZES[opt.pageSize] || PAGE_SIZES.A4;

  const availW = page.w - MARGIN * 2;
  const availH = page.h - MARGIN * 2 - FOOTER;

  // ---- 格子大小 ----
  // 自动铺满：列数（临写/横排）或行数（竖排）由用户定，格子大小反算出来，刚好占满可用空间。
  // 手动：沿用 cellMM 滑块。
  const autoFit = opt.autoFit !== false;
  let cell = Math.max(12, Number(opt.cellMM) || DEFAULTS.cellMM) * PT_PER_MM;

  if (autoFit) {
    if (opt.mode === 'copy') {
      const cols = Math.max(2, Number(opt.copyCols) || DEFAULTS.copyCols);
      cell = availW / cols;
    } else if (opt.direction === 'horizontal') {
      const cols = Math.max(1, Number(opt.perLine) || 1);
      cell = availW / cols;
    } else {
      // 竖排：每列字数定死，靠高度反算
      const rows = Math.max(1, Number(opt.perLine) || 1);
      cell = availH / rows;
    }
    // 兜底：格子不能小于 8mm，也不能大到一页放不下两格
    cell = Math.max(8 * PT_PER_MM, Math.min(cell, Math.max(availW, availH)));
  }

  let maxCols, maxRows;
  if (opt.mode === 'copy') {
    // 临写：一行 = 1 个范字 + (copyCols-1) 个空格，从左往右，一行一个字
    maxCols = Math.max(2, Math.min(Number(opt.copyCols) || 7, Math.floor(availW / cell)));
    maxRows = Math.max(1, Math.floor(availH / cell));
  } else if (opt.direction === 'horizontal') {
    maxCols = Math.max(1, Math.min(Number(opt.perLine) || 1, Math.floor(availW / cell)));
    maxRows = Math.max(1, Math.floor(availH / cell));
  } else {
    maxRows = Math.max(1, Math.min(Number(opt.perLine) || 1, Math.floor(availH / cell)));
    maxCols = Math.max(1, Math.floor(availW / cell));
  }

  // 自动模式下把格子撑到刚好整除，避免右侧/底部留一条缝
  if (autoFit) {
    if (maxCols > 1 && (opt.mode === 'copy' || opt.direction === 'horizontal')) cell = availW / maxCols;
    else if (maxRows > 1 && opt.mode !== 'copy' && opt.direction === 'vertical') cell = availH / maxRows;
  }

  // 网格整体居中
  const gridW = maxCols * cell;
  const gridH = maxRows * cell;
  const originX = (page.w - gridW) / 2;
  const originY = MARGIN + FOOTER + (availH - gridH) / 2;

  const tokens = tokenize(text);
  const cells = [];
  const missing = [];
  const seen = new Map();

  // 游标：横排走 (row, col)；竖排走 (colRight, row)
  let pageNo = 0;
  let lineIdx = 0;   // 横排=第几行 / 竖排=第几列（从右往左计）
  let slot = 0;      // 行内第几个

  const advance = () => {
    slot += 1;
    if (slot >= (opt.direction === 'horizontal' ? maxCols : maxRows)) {
      slot = 0;
      lineIdx += 1;
      if (lineIdx >= (opt.direction === 'horizontal' ? maxRows : maxCols)) {
        lineIdx = 0;
        pageNo += 1;
      }
    }
  };
  const lineBreak = () => {
    slot = 0;
    lineIdx += 1;
    if (lineIdx >= (opt.direction === 'horizontal' ? maxRows : maxCols)) {
      lineIdx = 0;
      pageNo += 1;
    }
  };

  // 临写模式的游标：一个字占一行
  let copyIndex = 0;

  for (const t of tokens) {
    if (t.type === 'break') { if (opt.mode !== 'copy') lineBreak(); continue; }
    if (t.type === 'punct') continue; // 标点不占格

    const glyph = db.lookup(t.char, {
      script: opt.script, work: opt.work, kaiFallback: opt.kaiFallback,
    });
    if (!glyph) {
      if (!seen.has(t.char)) { seen.set(t.char, true); missing.push(t.char); }
    }

    let x, y, row, col, cellPage, isModel = false;

    if (opt.mode === 'copy') {
      // 一行一个范字，放在最左格，右边全是空格等他自己写
      cellPage = Math.floor(copyIndex / maxRows);
      row = copyIndex % maxRows;
      col = 0;
      isModel = true;
      x = originX + col * cell;
      y = originY + (maxRows - 1 - row) * cell;
      copyIndex += 1;
    } else {
      cellPage = pageNo;
      if (opt.direction === 'horizontal') {
        row = lineIdx;
        col = slot;
      } else {
        col = maxCols - 1 - lineIdx;
        row = slot;
      }
      x = originX + col * cell;
      // PDF 坐标原点在左下角，竖排/横排的第一行都在网格顶部，所以要翻一下
      y = originY + (maxRows - 1 - row) * cell;
    }

    // 同一页同一格只可能有一个字
    const key = `${cellPage}:${col}:${row}`;
    if (!cells.some((c) => c.key === key)) {
      cells.push({
        key,
        page: cellPage,
        x, y, w: cell, h: cell,
        col, row,
        char: t.char,
        isModel,
        glyphId: glyph ? glyph.id : null,
        image: glyph ? glyph.image : null,
        generated: glyph ? Number(glyph.generated || 0) : 0,
        work: glyph ? glyph.work : null,
        px: glyph ? Math.max(glyph.width || 0, glyph.height || 0) : null,
        sourceType: glyph ? glyph.source_type : null,
      });
    }
    if (opt.mode !== 'copy') advance();
  }

  // 页数以"最后一个真正放了字的页"为准，避免末页翻页空转多出一页
  const pageCount = cells.length ? Math.max(...cells.map((c) => c.page)) + 1 : 1;

  // 有效打印分辨率：字形原始像素 / 实际打印尺寸（格子 86% 用于放字）
  const glyphPx = cells.filter((c) => c.image).map((c) => c.px).filter(Boolean).sort((a, b) => a - b);
  const medianPx = glyphPx.length ? glyphPx[glyphPx.length >> 1] : 0;
  const effectiveDpi = medianPx ? Math.round(medianPx / ((cell * 0.86) / 72)) : 0;

  // 整页网格：字帖应该是完整方格，缺字处也照样有格
  const gridRects = [];
  for (let c = 0; c < maxCols; c++) {
    for (let r = 0; r < maxRows; r++) {
      gridRects.push({
        col: c,
        row: r,
        x: originX + c * cell,
        y: originY + (maxRows - 1 - r) * cell,
        w: cell,
        h: cell,
      });
    }
  }

  return {
    page: { width: page.w, height: page.h, margin: MARGIN, footer: FOOTER },
    grid: {
      type: opt.grid,
      cell,
      cellMM: cell / PT_PER_MM,          // 实际生效的格子边长（自动模式下是算出来的）
      cols: maxCols,
      rows: maxRows,
      originX,
      originY,
      rects: gridRects,
    },
    lineWidth: Math.max(0.2, Math.min(2, Number(opt.lineWidth) || DEFAULTS.lineWidth)),
    options: opt,
    cells,
    pages: pageCount,
    missing,
    totalChars: tokens.filter((t) => t.type === 'char').length,
    effectiveDpi,
    glyphPxMedian: medianPx,
    lookupRate: (() => {
      const total = tokens.filter((t) => t.type === 'char').length;
      return total ? (total - cells.filter((c) => !c.image).length) / total : 0;
    })(),
  };
}

module.exports = { buildLayout, PAGE_SIZES, DEFAULTS, PT_PER_MM };
