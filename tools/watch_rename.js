// 监听素材目录：新文件按到达顺序自动改名成 01.jpg、02.jpg …
// 用法：node tools/watch_rename.js "行书素材\洛神赋高清"
const fs = require('fs');
const path = require('path');

const DIR = process.argv[2];
if (!DIR) { console.log('用法: node watch_rename.js <目录>'); process.exit(1); }
fs.mkdirSync(DIR, { recursive: true });

const EXT = /\.(jpg|jpeg|png|webp|bmp)$/i;
const NUMBERED = /^(\d{2,3})\.(jpg|jpeg|png|webp|bmp)$/i;

function currentSeq() {
  let max = 0;
  for (const f of fs.readdirSync(DIR)) {
    const m = f.match(NUMBERED);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max;
}

let seq = currentSeq();
const seen = new Set(fs.readdirSync(DIR).filter((f) => NUMBERED.test(f)));
console.log(`监听 ${DIR}，已有 ${seq} 张，等待新图…`);

function scan() {
  let files;
  try { files = fs.readdirSync(DIR); } catch (e) { return; }
  const fresh = files
    .filter((f) => EXT.test(f) && !NUMBERED.test(f) && !seen.has(f))
    .map((f) => {
      const st = fs.statSync(path.join(DIR, f));
      return { f, t: st.mtimeMs, size: st.size };
    })
    .filter((x) => x.size > 5000)          // 跳过空文件/占位图
    .sort((a, b) => a.t - b.t || a.f.localeCompare(b.f));

  for (const { f, size } of fresh) {
    seq += 1;
    const ext = path.extname(f).toLowerCase().replace('.jpeg', '.jpg').replace('.webp', '.jpg');
    const target = String(seq).padStart(2, '0') + ext;
    const src = path.join(DIR, f);
    const dst = path.join(DIR, target);
    try {
      if (fs.existsSync(dst)) { console.log(`跳过 ${f}：${target} 已存在`); continue; }
      fs.renameSync(src, dst);
      seen.add(target);
      console.log(`[${new Date().toLocaleTimeString()}] ${f} → ${target}  (${(size / 1024 / 1024).toFixed(1)}MB)`);
    } catch (e) {
      console.log(`改名失败 ${f}: ${e.message}`);
    }
  }
}

setInterval(scan, 1500);
scan();
