// GlyphDatabase：按汉字检索赵孟頫字形图像。
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(__dirname, '..', 'data', 'library.db');

// 字帖里不排标点（字库只有书法单字，没有标点写法）
const PUNCT = new Set([
  ...'，。、；：？！“”‘’（）《》【】〈〉…—·～,. ;:?!()[]{}"\'<>/\\|*&^%$#@+=~`-',
]);

class GlyphDatabase {
  constructor(dbPath = DB_PATH) {
    this.db = new DatabaseSync(dbPath, { readOnly: true });
    const ORDER = 'ORDER BY priority ASC, quality ASC, id ASC LIMIT 1';
    // 楷书在库里的基准优先级是 100，行书是 0~3；priority >= 100 即「楷书补字层」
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
    this.stmtCount = this.db.prepare('SELECT COUNT(*) AS n FROM glyphs').get();
  }

  /**
   * @param {string} char 汉字
   * @param {{script?: string, work?: string, kaiFallback?: boolean}} [filter]
   *   script/work 限定时按该范围取；都没给时用优先级排序，
   *   kaiFallback === false 表示「不用楷书补」，只在行书层里找
   */
  lookup(char, filter = {}) {
    if (!char || PUNCT.has(char)) return null;
    let row;
    if (filter.work) row = this.stmtByWork.get(char, char, filter.work);
    else if (filter.script) row = this.stmtByScript.get(char, char, filter.script);
    else if (filter.kaiFallback === false) row = this.stmtByKeyXingshu.get(char, char);
    else row = this.stmtByKey.get(char, char);
    return row ? { ...row } : null;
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
