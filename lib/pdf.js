// A4 字帖 PDF：矢量格子 + 原分辨率字形图（无损 PNG 嵌入）。
const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const DATA_DIR = path.join(__dirname, '..', 'data');

const MARK = rgb(0.85, 0.35, 0.25);
const LINE = rgb(0.60, 0.55, 0.47);
const INK = rgb(0.08, 0.07, 0.06);
const FAINT = rgb(0.76, 0.71, 0.63);

function drawGrid(page, cell, isMi, lw = 0.6) {
  const { x, y, w, h } = cell;
  // 线宽由 lineWidth 统调；内部线按固定比例跟随，保持主次关系（外框永远略重）
  const scale = Math.sqrt(lw / 0.6);            // 虚线间距按平方根缩放，粗线时不会拉成一长条
  const outer = Math.max(0.15, Math.min(2, lw));
  const cross = Math.max(0.1, outer * 0.67);
  const diag = Math.max(0.1, outer * 0.58);

  // 外框用虚线：临帖时格子是定位参考，不该抢字的视觉重量
  page.drawRectangle({
    x, y, width: w, height: h,
    borderColor: LINE, borderWidth: outer, borderDashArray: [4 * scale, 3 * scale],
  });

  // 十字
  page.drawLine({ start: { x: x + w / 2, y }, end: { x: x + w / 2, y: y + h }, thickness: cross, color: FAINT, dashArray: [2 * scale, 4 * scale] });
  page.drawLine({ start: { x, y: y + h / 2 }, end: { x: x + w, y: y + h / 2 }, thickness: cross, color: FAINT, dashArray: [2 * scale, 4 * scale] });

  if (isMi) {
    page.drawLine({ start: { x, y }, end: { x: x + w, y: y + h }, thickness: diag, color: FAINT, dashArray: [2 * scale, 5 * scale] });
    page.drawLine({ start: { x, y: y + h }, end: { x: x + w, y }, thickness: diag, color: FAINT, dashArray: [2 * scale, 5 * scale] });
  }
}

async function renderPdf(layout, meta = {}) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(meta.title || '赵孟頫字帖');
  pdf.setProducer('zitie (赵孟頫字形字帖生成器)');

  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const { width, height, footer } = layout.page;
  const grid = layout.grid;
  const embeds = new Map();

  async function embed(imageRel) {
    if (embeds.has(imageRel)) return embeds.get(imageRel);
    const buf = fs.readFileSync(path.join(DATA_DIR, imageRel));
    const img = await pdf.embedPng(buf);
    embeds.set(imageRel, img);
    return img;
  }

  const pages = [];
  for (let i = 0; i < layout.pages; i++) {
    pages.push(pdf.addPage([width, height]));
  }

  // 先画整页网格（缺字处也留格）
  if (grid.type !== 'none') {
    for (const pages_ of pages) {
      for (const rect of grid.rects) drawGrid(pages_, rect, grid.type === 'mi', layout.lineWidth || 0.6);
    }
  }

  const generatedPages = new Set();

  for (const cell of layout.cells) {
    const page = pages[cell.page];

    if (!cell.image) continue;
    const img = await embed(cell.image);
    const pad = cell.w * 0.07;
    const box = cell.w - pad * 2;
    const scale = Math.min(box / img.width, box / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    page.drawImage(img, {
      x: cell.x + (cell.w - w) / 2,
      y: cell.y + (cell.h - h) / 2,
      width: w,
      height: h,
    });

    // AI 生成的字：右上角画一个空心小三角，并在页脚注明
    if (cell.generated) {
      const s2 = cell.w * 0.10;
      const cx = cell.x + cell.w - s2 * 1.6;
      const cy = cell.y + cell.h - s2 * 1.6;
      page.drawSvgPath(`M ${cx} ${cy - s2} L ${cx + s2} ${cy + s2} L ${cx - s2} ${cy + s2} Z`, {
        borderColor: MARK, borderWidth: 0.8,
      });
      generatedPages.add(cell.page);
    }
  }

  // 页脚：页码（用西文数字，避免嵌入中文字体）
  pages.forEach((page, i) => {
    const label = `${i + 1} / ${pages.length}`;
    const tw = font.widthOfTextAtSize(label, 9);
    page.drawText(label, {
      x: (width - tw) / 2,
      y: footer / 2 - 2,
      size: 9,
      font,
      color: LINE,
    });
    if (generatedPages.has(i)) {
      const note = 'AI-generated';
      page.drawText(note, {
        x: 38,
        y: footer / 2 - 2,
        size: 8,
        font,
        color: MARK,
      });
    }
  });

  return Buffer.from(await pdf.save());
}

module.exports = { renderPdf };
