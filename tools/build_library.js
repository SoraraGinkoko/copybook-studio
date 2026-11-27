// 构建本地字形库：把《真草千字文》切出的 1000 字 + HCSU 赵孟頫楷书 90 张，
// 统一转成「简体检索键 + 繁体原字」双键，写入 SQLite。
//
// 用法：node tools/build_library.js
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const OpenCC = require('opencc-js');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA, 'library.db');
const HCSU_SRC = path.join(ROOT, '..', '_data', 'hcsu', 'bei_extract', '赵孟頫-楷');
const HCSU_ANN = path.join(ROOT, '..', '_data', 'hcsu', 'bei_annotations.json');
const HCSU_ALL = path.join(DATA, 'glyphs_hcsu.json');

const t2s = OpenCC.Converter({ from: 'tw', to: 'cn' });

// 优先级：数字越小越优先。墨迹真迹优先于拓本，清晰的优先于模糊的。
const PRIORITY = { qzw_clear: 0, works_clear: 1, hcsu_clear: 2, hcsu_blurry: 3, hcsu_other: 6 };
// 补字层：非赵孟頫的其它书家，只在赵孟頫没有该字时兜底
const ZHAO_WORKS = new Set(['真草千字文（册）', '洛神赋', '止斋记', '行书十札', 'HCSU·赵孟頫楷书']);

// 选字顺序（用户设定）：
//   行书整体优先于楷书；行书内部 洛神赋 > 止斋记 > 归去来兮辞 > 行书十札；
//   行书都没有才用楷书补；楷书也没有就留空。
const SCRIPT_BASE = { 行书: 0, 楷书: 100 };
const WORK_RANK = {
  洛神赋: 0,
  止斋记: 1,
  赤壁赋: 2,
  归去来兮辞: 3,
  行书十札: 4,
  '真草千字文（册）': 0,
  'HCSU·赵孟頫楷书': 1,
};

function workPriority(work, script) {
  const base = SCRIPT_BASE[script] !== undefined ? SCRIPT_BASE[script] : 50;
  const rank = WORK_RANK[work] !== undefined ? WORK_RANK[work] : 9;
  return base + rank;
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function pngSize(file) {
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(26);
  fs.readSync(fd, buf, 0, 26, 0);
  fs.closeSync(fd);
  if (buf.readUInt32BE(0) !== 0x89504e47) return { w: 0, h: 0 };
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

function ingestQzw() {
  const metaPath = path.join(DATA, 'glyphs_qzw.json');
  const records = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  return records.map((r) => {
    const px = pngSize(path.join(DATA, r.image));
    return {
      char: r.char,
      keyword: t2s(r.char),
      image: r.image,
      width: px.w,
      height: px.h,
      work: r.work,
      work_detail: r.work_detail,
      source: r.source,
      source_url: r.source_url,
      source_type: r.source_type,
      script: r.script,
      quality: r.quality,
      page: r.page ?? null,
      column: r.column ?? null,
      row: r.row ?? null,
      priority: workPriority(r.work, r.script),
      generated: 0,
    };
  });
}

function ingestHcsu() {
  if (!fs.existsSync(HCSU_SRC)) {
    console.warn('跳过 HCSU：未找到', HCSU_SRC);
    return [];
  }
  const ann = JSON.parse(fs.readFileSync(HCSU_ANN, 'utf8'));
  const byName = new Map();
  for (const a of ann) {
    if (a.calligrapher !== '赵孟頫') continue;
    // 标注里字用简体，压缩包里的文件名部分是繁体，统一按简体键匹配
    byName.set(t2s(a.char), a);
  }

  const outDir = path.join(DATA, 'glyphs', 'hcsu');
  ensureDir(outDir);

  const records = [];
  for (const file of fs.readdirSync(HCSU_SRC)) {
    if (!file.toLowerCase().endsWith('.png')) continue;
    const char = path.basename(file, '.png');
    const a = byName.get(t2s(char));
    if (!a) continue; // 只收有元数据、可溯源的
    if (!['楷书', '行书', '行楷'].includes(a.script_type)) continue;

    const dst = path.join(outDir, file);
    fs.copyFileSync(path.join(HCSU_SRC, file), dst);

    const quality = a.quality === 'clear' ? 'clear' : 'blurry';
    const px = pngSize(path.join(HCSU_SRC, file));
    records.push({
      char,
      keyword: t2s(char),
      image: `glyphs/hcsu/${file}`,
      width: px.w,
      height: px.h,
      work: 'HCSU·赵孟頫楷书',
      work_detail: `${a.dynasty}·${a.calligrapher}·${a.script_type}（HCSU ${a.source_type} 子集）`,
      source: 'HCSU（Tongji209/HCSU, CC BY-NC 4.0）',
      source_url: 'https://huggingface.co/datasets/Tongji209/HCSU',
      source_type: a.source_type === '帖' ? '摹本' : '拓本',
      script: a.script_type,
      quality,
      page: null,
      column: null,
      row: null,
      priority: workPriority('HCSU·赵孟頫楷书', a.script_type) + (quality === 'clear' ? 0 : 1),
    });
  }
  return records;
}

function ingestWorks() {
  const metaPath = path.join(DATA, 'glyphs_works.json');
  if (!fs.existsSync(metaPath)) return [];
  const records = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  return records.map((r) => {
    const px = pngSize(path.join(DATA, r.image));
    return {
      char: r.char,
      keyword: t2s(r.char),
      image: r.image,
      width: px.w,
      height: px.h,
      work: r.work,
      work_detail: r.work_detail,
      source: r.source,
      source_url: r.source_url || '',
      source_type: r.source_type,
      script: r.script,
      quality: r.quality,
      page: r.page ?? null,
      column: r.column ?? null,
      row: r.row ?? null,
      priority: workPriority(r.work, r.script),
      generated: r.generated ? 1 : 0,
    };
  });
}

function build() {
  const records = [...ingestQzw(), ...ingestWorks(), ...ingestHcsu()];

  if (fs.existsSync(DB_PATH)) fs.rmSync(DB_PATH);
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    CREATE TABLE glyphs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      char TEXT NOT NULL,        -- 字形原字（可能为繁体）
      keyword TEXT NOT NULL,     -- 简体检索键
      image TEXT NOT NULL,       -- 相对 data/ 的图片路径
      width INTEGER, height INTEGER,
      work TEXT,
      work_detail TEXT,
      source TEXT,
      source_url TEXT,
      source_type TEXT,          -- 墨迹 / 摹本 / 拓本
      script TEXT,
      quality TEXT,              -- clear / blurry
      page INTEGER, column INTEGER, row INTEGER,
      priority INTEGER NOT NULL DEFAULT 9,
      generated INTEGER NOT NULL DEFAULT 0   -- 1 = AI 生成，非真迹
    );
    CREATE INDEX idx_kw ON glyphs(keyword);
    CREATE INDEX idx_char ON glyphs(char);
  `);
  const ins = db.prepare(`INSERT INTO glyphs
    (char, keyword, image, width, height, work, work_detail, source, source_url, source_type, script, quality, page, column, row, priority, generated)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.exec('BEGIN');
  for (const r of records) {
    ins.run(r.char, r.keyword, r.image, r.width, r.height, r.work, r.work_detail, r.source, r.source_url,
      r.source_type, r.script, r.quality, r.page, r.column, r.row, r.priority, r.generated || 0);
  }
  db.exec('COMMIT');

  const total = db.prepare('SELECT COUNT(*) AS n FROM glyphs').get().n;
  const chars = db.prepare('SELECT COUNT(DISTINCT keyword) AS n FROM glyphs').get().n;
  const byWork = db.prepare('SELECT work, COUNT(*) AS n FROM glyphs GROUP BY work').all();
  const byScript = db.prepare('SELECT script, COUNT(*) AS n FROM glyphs GROUP BY script').all();
  const byQuality = db.prepare('SELECT quality, COUNT(*) AS n FROM glyphs GROUP BY quality').all();

  console.log(`字形总数 ${total}，覆盖汉字 ${chars} 个`);
  console.log('按作品:', byWork.map((x) => `${x.work}=${x.n}`).join('  '));
  console.log('按书体:', byScript.map((x) => `${x.script}=${x.n}`).join('  '));
  console.log('按质量:', byQuality.map((x) => `${x.quality}=${x.n}`).join('  '));
  console.log('库文件:', DB_PATH);
  db.close();
}

build();
