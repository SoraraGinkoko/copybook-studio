// GlyphDatabase：按汉字检索赵孟頫字形图像。
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const prefs = require('./prefs');
const manual = require('./manual');

const DB_PATH = path.join(__dirname, '..', 'data', 'library.db');
const FREQ_PATH = path.join(__dirname, '..', 'data', 'freq_common.csv');

// 字帖里不排标点（字库只有书法单字，没有标点写法）
const PUNCT = new Set([
  ...'，。、；：？！“”‘’（）《》【】〈〉…—·～,. ;:?!()[]{}"\'<>/\\|*&^%$#@+=~`-',
]);

class GlyphDatabase {
  constructor(dbPath = DB_PATH) {
    this.db = new DatabaseSync(dbPath, { readOnly: true });
    const ORDER = 'ORDER BY priority ASC, quality ASC, id ASC';
    // 楷书在库里的基准优先级是 100，行书是 0~3；priority >= 100 即「楷书补字层」
    // 不再用 LIMIT 1：要跳过硬排除的版本，也要支持用户指定版本，所以取回候选在 JS 里挑
    this.stmtByKey = this.db.prepare(`SELECT * FROM glyphs WHERE keyword = ? OR char = ? ${ORDER}`);
    this.stmtByKeyXingshu = this.db.prepare(
      `SELECT * FROM glyphs WHERE (keyword = ? OR char = ?) AND priority < 100 ${ORDER}`
    );
    this.stmtByScript = this.db.prepare(
      `SELECT * FROM glyphs WHERE (keyword = ? OR char = ?) AND script = ? ${ORDER}`
    );
    this.stmtByWork = this.db.prepare(
      `SELECT * FROM glyphs WHERE (keyword = ? OR char = ?) AND work = ? ${ORDER}`
    );
    this.stmtById = this.db.prepare('SELECT * FROM glyphs WHERE id = ?');
    this.stmtCount = this.db.prepare('SELECT COUNT(*) AS n FROM glyphs').get();
  }

  /**
   * @param {string} char 汉字
   * @param {{script?: string, work?: string, kaiFallback?: boolean}} [filter]
   *   script/work 限定时按该范围取；都没给时用优先级排序，
   *   kaiFallback === false 表示「不用楷书补」，只在行书层里找
   *
   * 选版顺序：用户在变体面板里指定的 > priority > quality > id；
   * 任何被标记「排除」的版本都跳过。
   */
  lookup(char, filter = {}) {
    if (!char || PUNCT.has(char)) return null;

    // 用户指定过这一版，直接用（除非被排除）
    const chosen = prefs.preferredOf(char);
    if (chosen != null && !prefs.isDisabled(chosen)) {
      const row = this.stmtById.get(chosen);
      if (row) return this.withEdit(row);
    }

    let rows;
    if (filter.work) rows = this.stmtByWork.all(char, char, filter.work);
    else if (filter.script) rows = this.stmtByScript.all(char, char, filter.script);
    else if (filter.kaiFallback === false) rows = this.stmtByKeyXingshu.all(char, char);
    else rows = this.stmtByKey.all(char, char);

    for (const row of rows) {
      if (!prefs.isDisabled(row.id)) return this.withEdit(row);
    }
    return null;
  }

  /** 如果这一版被手动编辑过，用编辑后的图（原图不动，随时可还原） */
  withEdit(row) {
    const edited = manual.editedRel(row.image);
    return edited ? { ...row, image: edited, editedFrom: row.image } : { ...row };
  }

  /** 某个字在库里的全部版本，供变体选择面板用 */
  variants(char) {
    const rows = this.stmtByKey.all(char, char);
    const pref = prefs.preferredOf(char);
    return {
      char,
      preferred: pref,
      items: rows.map((r) => {
        const edited = manual.editedRel(r.image);
        return {
          id: r.id,
          char: r.char,
          work: r.work,
          workDetail: r.work_detail,
          script: r.script,
          page: r.page,
          row: r.row,
          image: edited || r.image,
          sourceImage: r.image,
          edited: !!edited,
          priority: r.priority,
          disabled: prefs.isDisabled(r.id),
          preferred: pref === r.id,
        };
      }),
    };
  }

  /**
   * 常用字：按字频从高到低，只保留字库里真有的字。
   * 用于「优先练常用字」——练 100 个高频字，比练 100 个随机字有用得多。
   * @param {number} n 要多少个
   * @param {{script?: string, work?: string, kaiFallback?: boolean}} [filter]
   */
  commonChars(n = 200, filter = {}) {
    const list = this.freqList();
    const out = [];
    for (const ch of list) {
      if (out.length >= n) break;
      if (this.lookup(ch, filter)) out.push(ch);
    }
    return { chars: out.join(''), requested: n, found: out.length, pool: list.length };
  }

  /** 读字频表（只读一次，缓存）；文件缺失时退回库内全部字 */
  freqList() {
    if (this._freq) return this._freq;
    let list = [];
    try {
      const raw = fs.readFileSync(FREQ_PATH, 'utf8').split(/\r?\n/);
      for (let i = 1; i < raw.length; i++) {
        const ch = raw[i].split(',')[0];
        if (ch && ch.length === 1) list.push(ch);
      }
    } catch {
      list = [];
    }
    if (!list.length) {
      list = this.db.prepare('SELECT DISTINCT keyword AS ch FROM glyphs ORDER BY keyword').all().map((r) => r.ch);
    }
    this._freq = list;
    return list;
  }

  stats() {
    const q = (sql) => this.db.prepare(sql).all();
    return {
      glyphs: this.stmtCount.n,
      chars: q('SELECT COUNT(DISTINCT keyword) AS n FROM glyphs')[0].n,
      works: q(`SELECT work, script, COUNT(*) AS n, COUNT(DISTINCT keyword) AS chars
                FROM glyphs GROUP BY work, script ORDER BY n DESC`),
      scripts: q('SELECT script, COUNT(*) AS n, COUNT(DISTINCT keyword) AS chars FROM glyphs GROUP BY script'),
      quality: q('SELECT quality, COUNT(*) AS n FROM glyphs GROUP BY quality'),
    };
  }
}

module.exports = { GlyphDatabase, PUNCT };
