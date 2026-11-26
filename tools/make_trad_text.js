// 生成《千字文》繁体正文：opencc s2t + 7 组"简体合并字"手工校正，并校验 1000 字不重复。
// 输出：zitie/data/qianziwen_trad.txt
const fs = require('fs');
const path = require('path');
const OpenCC = require('opencc-js');

const root = path.join(__dirname, '..');
const simp = fs.readFileSync(path.join(root, 'data', 'qianziwen.txt'), 'utf8').replace(/\s+/g, '');
if (simp.length !== 1000) throw new Error('简体正文长度不是 1000：' + simp.length);

const s2t = OpenCC.Converter({ from: 'cn', to: 'tw' });
let trad = s2t(simp);

// 千字文正文里 1000 字互不重复；以下 7 组在简体下被合并，必须回到各自的繁体原字。
// 每项： [上下文片段, 校正后的片段]  —— 用上下文定位，避免误改另一处。
const FIXES = [
  ['禪主雲亭', '禪主云亭'],       // 雲(云腾致雨) vs 云(禅主云亭)
  ['玉出昆岡', '玉出崑岡'],       // 崑(玉出昆冈) vs 昆(昆池碣石)
  ['蓋此身發', '蓋此身髮'],       // 發(周发殷汤) vs 髮(盖此身发)
  ['百郡秦並', '百郡秦并'],       // 并(百郡秦并) vs 並(并皆佳妙)
  ['戚謝歡招', '慼謝歡招'],       // 慼(戚谢欢招) vs 戚(亲戚故旧)
  ['女慕貞潔', '女慕貞絜'],       // 絜(女慕贞洁) vs 潔(纨扇圆洁)
];

for (const [from, to] of FIXES) {
  if (!trad.includes(from)) throw new Error('校正锚点未找到: ' + from + '（原文中为 ' + trad.slice(0, 0) + '）');
  trad = trad.replace(from, to);
}

const chars = [...trad];
console.log('繁体正文长度:', chars.length, '不重复:', new Set(chars).size);
const dups = chars.filter((c, i) => chars.indexOf(c) !== i);
if (chars.length !== 1000) throw new Error('长度不为 1000');
if (new Set(chars).size !== 1000) throw new Error('仍有重复字: ' + [...new Set(dups)].join(''));

fs.writeFileSync(path.join(root, 'data', 'qianziwen_trad.txt'), chars.join('') + '\n', 'utf8');
console.log('前 40 字:', chars.slice(0, 40).join(''));
console.log('已写入 data/qianziwen_trad.txt');
