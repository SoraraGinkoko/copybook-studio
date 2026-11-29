// 手动编辑过的字形：作为覆盖层存在 data/manual/，永远不写进 library.db。
// 因为 build_library.js 每次重建都会 rmSync 整个库，写库等于白写。
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const MANUAL_DIR = path.join(DATA, 'manual');
const INDEX = path.join(DATA, 'manual.json');

let cache = null;

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  } catch {
    cache = {};
  }
  if (typeof cache !== 'object' || !cache) cache = {};
  return cache;
}

function saveIndex() {
  fs.mkdirSync(path.dirname(INDEX), { recursive: true });
  fs.writeFileSync(INDEX, JSON.stringify(cache, null, 1), 'utf8');
}

/** 原图相对路径 → 稳定且可读的文件名，例如 glyphs__work_zha3h__0013_个.png */
function flatName(imageRel) {
  return imageRel.replace(/[/\\]/g, '__');
}

/** 这个原图有没有被编辑过；返回可直接给前端的相对路径（如 manual/xxx.png） */
function editedRel(imageRel) {
  const rec = load()[imageRel];
  if (!rec) return null;
  const abs = path.join(DATA, rec.file);
  return fs.existsSync(abs) ? rec.file : null;
}

/**
 * 保存编辑结果。
 * @param {string} imageRel 原图相对路径，如 glyphs/work_zha3h/0013_个.png
 * @param {Buffer} png      处理好的 PNG（墨迹居中、占画布 80%）
 */
function save(imageRel, png) {
  load();
  fs.mkdirSync(MANUAL_DIR, { recursive: true });
  const rel = `manual/${flatName(imageRel)}`;
  const abs = path.join(DATA, rel);
  fs.writeFileSync(abs, png);
  cache[imageRel] = { file: rel, editedAt: new Date().toISOString() };
  saveIndex();
  return rel;
}

/** 还原成原图（只删索引和副本，不动 data/glyphs 里的原图） */
function revert(imageRel) {
  load();
  const rec = cache[imageRel];
  if (!rec) return false;
  const abs = path.join(DATA, rec.file);
  try {
    fs.unlinkSync(abs);
  } catch {
    /* 文件不在了也无妨 */
  }
  delete cache[imageRel];
  saveIndex();
  return true;
}

/** 备份原图：编辑前先把原图存到 manual/backup/，还原时不需要它（原图没被改），保留给人工排查 */
function stats() {
  const idx = load();
  return { edited: Object.keys(idx).length };
}

module.exports = { editedRel, save, revert, stats, MANUAL_DIR, INDEX };
