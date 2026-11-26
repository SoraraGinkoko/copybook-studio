// 字库覆盖率实测：对照 3500 常用字表 + 六亿字知乎语料字频表
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const OpenCC = require('opencc-js');

const ROOT = path.join(__dirname, '..');
const t2s = OpenCC.Converter({ from: 'tw', to: 'cn' });

const db = new DatabaseSync(path.join(ROOT, 'data', 'glyphs.db'), { readOnly: true });
const rows = db.prepare('SELECT keyword, script, work FROM glyphs').all();
const have = new Set(rows.map((r) => r.keyword));
const haveKai = new Set(rows.filter((r) => r.script === '楷书').map((r) => r.keyword));
const haveXing = new Set(rows.filter((r) => r.script === '行书').map((r) => r.keyword));

// 3500 常用字
const t3500 = [...new Set([...fs.readFileSync(path.join(ROOT, '..', '_data', 'freq3500.txt'), 'utf8')]
  .filter((c) => /[\u4e00-\u9fff]/.test(c)))];

// 知乎字频（繁体 → 简体合并）
const csv = fs.readFileSync(path.join(ROOT, '..', '_data', 'freq_zhihu.csv'), 'utf8').split('\n').slice(1);
const freq = new Map();
let totalCount = 0;
for (const line of csv) {
  const [ch, count] = line.split(',');
  if (!ch || !count) continue;
  const s = t2s(ch);
  const n = Number(count);
  if (!Number.isFinite(n)) continue;
  freq.set(s, (freq.get(s) || 0) + n);
  totalCount += n;
}
const ranked = [...freq.entries()].sort((a, b) => b[1] - a[1]);

function pct(a, b) { return ((a / b) * 100).toFixed(1) + '%'; }
function report(name, set) {
  const cov3500 = t3500.filter((c) => set.has(c)).length;
  const tokenCov = ranked.filter(([c]) => set.has(c)).reduce((a, [, n]) => a + n, 0);
  // 按频次排序，覆盖 90% / 95% 的语料需要多少字
  let acc = 0, need90 = 0, need95 = 0;
  for (const [c, n] of ranked) {
    if (set.has(c)) acc += n;
    if (!need90 && acc / totalCount >= 0.9) need90 = ranked.findIndex((x) => x[0] === c) + 1;
    if (!need95 && acc / totalCount >= 0.95) need95 = ranked.findIndex((x) => x[0] === c) + 1;
  }
  console.log(`\n【${name}】`);
  console.log(`  3500 常用字覆盖：${cov3500}/3500 = ${pct(cov3500, 3500)}`);
  console.log(`  按使用频次加权覆盖：${pct(tokenCov, totalCount)}（即日常文字里约这么多字能出字）`);
  if (need90) console.log(`  覆盖语料 90% 需要频次前 ${need90} 字；本库已覆盖其 ${ranked.slice(0, need90).filter(([c]) => set.has(c)).length} 字`);
  if (need95) console.log(`  覆盖语料 95% 需要频次前 ${need95} 字；本库已覆盖其 ${ranked.slice(0, need95).filter(([c]) => set.has(c)).length} 字`);
}

console.log(`字库：${rows.length} 字形，${have.size} 个不同汉字`);
report('全部字体', have);
report('楷书', haveKai);
report('行书', haveXing);

// 最常用的缺字（按频次排）
const missing = ranked.filter(([c]) => !have.has(c)).slice(0, 60).map(([c]) => c);
console.log(`\n最常用的 60 个缺字（按使用频次）：\n  ${missing.join('')}`);
const missing3500 = t3500.filter((c) => !have.has(c));
console.log(`\n3500 常用字里缺的 ${missing3500.length} 个：\n  ${missing3500.join('')}`);
