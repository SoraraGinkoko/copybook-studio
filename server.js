// 本地字帖服务：零框架，原生 http。
const http = require('http');
const fs = require('fs');
const path = require('path');
const { GlyphDatabase } = require('./lib/glyphdb');
const { buildLayout, DEFAULTS } = require('./lib/layout');
const { renderPdf } = require('./lib/pdf');
const prefs = require('./lib/prefs');
const manual = require('./lib/manual');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const SETTINGS_PATH = path.join(DATA, 'settings.json');
const PID_FILE = path.join(ROOT, '.server.pid');
const PORT = Number(process.env.PORT || 5180);

function openBrowser() {
  if (process.env.ZITIE_OPEN !== '1') return;
  try {
    const { spawn } = require('child_process');
    spawn('cmd', ['/c', 'start', '', `http://127.0.0.1:${PORT}`], {
      detached: true,
      stdio: 'ignore',
    }).unref();
  } catch (e) {
    console.log('（自动打开浏览器失败，请手动访问上面的地址）');
  }
}

let pidOwned = false;

function cleanupPid() {
  // 只有真正写出过 pid 文件的实例才有权删除它，
  // 否则"端口被占用"后退出的一次性实例会把正在运行的实例的记录删掉
  if (!pidOwned) return;
  try { fs.unlinkSync(PID_FILE); } catch (e) { /* 已经没了 */ }
}

const db = new GlyphDatabase();

// 每次重新生成字库都会变；前端拿它做图片 URL 的缓存键
const BUILD = (() => {
  for (const f of ['library.db', 'glyphs.db']) {
    const p = path.join(DATA, f);
    if (fs.existsSync(p)) return String(Math.floor(fs.statSync(p).mtimeMs));
  }
  return '0';
})();

// 前端资源版本：index.html / app.js / style.css 任意一个改动都会变，
// 页面里的 /app.js /style.css 会自动带上它，浏览器不会吃到旧文件
const ASSET_V = ['index.html', 'app.js', 'style.css']
  .map((f) => {
    try {
      const st = fs.statSync(path.join(PUBLIC, f));
      return `${st.size}x${Math.floor(st.mtimeMs)}`;
    } catch {
      return '0';
    }
  })
  .join('-');

// 直接吐渲染过的首页：把资源地址替换成带版本号的，彻底绕开浏览器缓存
function serveIndex(res) {
  fs.readFile(path.join(PUBLIC, 'index.html'), 'utf8', (err, html) => {
    if (err) return send(res, 500, 'index.html 读取失败', 'text/plain; charset=utf-8');
    const out = html
      .replace('/style.css', `/style.css?v=${ASSET_V}`)
      .replace('/app.js', `/app.js?v=${ASSET_V}`);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      // HTML 一律不缓存，否则改了前端用户永远看不到
      'Cache-Control': 'no-store, must-revalidate',
      'Content-Length': Buffer.byteLength(out),
    });
    res.end(out);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
};

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 2 * 1024 * 1024) { reject(new Error('payload too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { reject(new Error('invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function serveFile(res, req, file, { immutable = false } = {}) {
  fs.stat(file, (err, st) => {
    if (err) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';

    // 字形图常被重新生成（换底、修透明），用 ETag 强制每回复验，避免浏览器吃旧图
    const etag = `"${st.size}-${Math.floor(st.mtimeMs)}"`;
    const cache = immutable ? 'max-age=3600' : 'no-cache';
    if (!immutable && req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cache });
      return res.end();
    }

    fs.readFile(file, (e2, buf) => {
      if (e2) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': buf.length,
        'Cache-Control': cache,
        ETag: etag,
        'Last-Modified': st.mtime.toUTCString(),
      });
      res.end(buf);
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = decodeURIComponent(url.pathname);

  try {
    // 前端文件一律 ETag 复验：改了 app.js / index.html 刷新就能看到，不会被缓存挡住
    if (p === '/') return serveIndex(res);

    if (p === '/api/stats') {
      return send(res, 200, JSON.stringify(db.stats()));
    }

    // 常用字：按字频排序，只返回字库里真有的字，供「优先练常用字」用
    if (p === '/api/common') {
      const n = Math.max(1, Math.min(2000, Number(url.searchParams.get('n')) || 200));
      return send(res, 200, JSON.stringify(db.commonChars(n)));
    }

    // 用户上次的字帖设置（排版参数 + 上次输入的文字），存在 data/settings.json
    if (p === '/api/settings') {
      if (req.method === 'GET') {
        let s = null;
        try {
          s = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
        } catch {
          s = null;   // 第一次用、或文件坏了，都当没有设置
        }
        return send(res, 200, JSON.stringify({ settings: s }));
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const payload = {
          options: body.options && typeof body.options === 'object' ? body.options : {},
          text: typeof body.text === 'string' ? body.text.slice(0, 20000) : '',
          fontValue: typeof body.fontValue === 'string' ? body.fontValue : 'auto',
          commonN: Math.max(1, Math.min(2000, Number(body.commonN) || 100)),
          savedAt: new Date().toISOString(),
        };
        try {
          fs.writeFileSync(SETTINGS_PATH, JSON.stringify(payload, null, 1), 'utf8');
        } catch (e) {
          return send(res, 500, JSON.stringify({ error: '写入设置失败: ' + e.message }));
        }
        return send(res, 200, JSON.stringify({ ok: true }));
      }
    }

    // 某个字的全部版本，供变体选择面板用
    if (p === '/api/variants') {
      const char = url.searchParams.get('char') || '';
      if (!char) return send(res, 400, JSON.stringify({ error: 'missing char' }));
      return send(res, 200, JSON.stringify(db.variants(char)));
    }

    // 记录偏好：prefer=指定用哪一版，disable=永久排除某一版
    if (p === '/api/prefs' && req.method === 'POST') {
      const body = await readBody(req);   // readBody 已经解析成对象，不要再 JSON.parse
      if (body.action === 'prefer') {
        prefs.setPreferred(body.char, body.id == null ? null : Number(body.id));
      } else if (body.action === 'disable') {
        prefs.setDisabled(Number(body.id), !!body.on);
      } else {
        return send(res, 400, JSON.stringify({ error: 'unknown action' }));
      }
      return send(res, 200, JSON.stringify(prefs.snapshot()));
    }

    // 手动编辑字形：前端擦完噪点后回传 dataURL，存成覆盖层副本（原图不动）
    if (p === '/api/glyph/edit' && req.method === 'POST') {
      const body = await readBody(req);
      const image = String(body.image || '');
      const m = /^data:image\/png;base64,(.+)$/.exec(String(body.png || ''));
      if (!image || !m) return send(res, 400, JSON.stringify({ error: '参数缺失' }));

      // 只允许编辑 data/glyphs 下真实存在的图，防止路径穿越
      const glyphRoot = path.join(DATA, 'glyphs');
      const abs = path.resolve(path.join(DATA, image));
      if (!abs.startsWith(glyphRoot) || !fs.existsSync(abs)) {
        return send(res, 400, JSON.stringify({ error: '原图不存在或路径非法' }));
      }
      const buf = Buffer.from(m[1], 'base64');
      if (buf.length > 1.9 * 1024 * 1024) {
        return send(res, 413, JSON.stringify({ error: '图片过大' }));
      }
      const saved = manual.save(image, buf);
      return send(res, 200, JSON.stringify({ ok: true, file: saved }));
    }

    // 还原：删掉覆盖层副本，用回原图
    if (p === '/api/glyph/revert' && req.method === 'POST') {
      const body = await readBody(req);
      const ok = manual.revert(String(body.image || ''));
      return send(res, 200, JSON.stringify({ ok }));
    }

    if (p === '/api/layout' && req.method === 'POST') {
      const body = await readBody(req);
      const layout = buildLayout(body.text || '', body.options || {}, db);
      layout.version = BUILD;
      return send(res, 200, JSON.stringify(layout));
    }

    // 供关闭脚本调用：无论进程权限如何，服务自己退出
    if (p === '/api/shutdown' && req.method === 'POST') {
      send(res, 200, JSON.stringify({ ok: true, pid: process.pid }));
      console.log('收到关闭请求，正在退出…');
      setTimeout(() => { cleanupPid(); process.exit(0); }, 100);
      return;
    }

    if (p === '/api/pdf' && req.method === 'POST') {
      const body = await readBody(req);
      const layout = buildLayout(body.text || '', body.options || {}, db);
      const pdf = await renderPdf(layout, { title: body.title });
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="zitie-${Date.now()}.pdf"`,
        'Content-Length': pdf.length,
      });
      return res.end(pdf);
    }

    // 字形图片（每回复验，换图后立刻生效）
    if (p.startsWith('/glyphs/') || p.startsWith('/manual/')) {
      const file = path.join(DATA, p.replace(/^\/+/, ''));
      if (!file.startsWith(DATA)) return send(res, 403, 'forbidden', 'text/plain');
      return serveFile(res, req, file);
    }

    // 静态资源
    const file = path.join(PUBLIC, p.replace(/^\/+/, ''));
    if (file.startsWith(PUBLIC)) return serveFile(res, req, file);

    return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
  } catch (err) {
    console.error(err);
    return send(res, 500, JSON.stringify({ error: String(err.message || err) }));
  }
});

// 端口被占用 = 已经有一个实例在跑，不重复启动
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`端口 ${PORT} 已经被占用，服务应该已经在运行了。`);
    openBrowser();
    process.exit(0);
  }
  console.error(err);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  fs.writeFileSync(PID_FILE, String(process.pid), 'utf8');
  pidOwned = true;
  const s = db.stats();
  console.log(`Copybook Studio → http://127.0.0.1:${PORT}`);
  console.log(`字形库：${s.glyphs} 个字形，覆盖 ${s.chars} 个汉字`);
  for (const w of s.works) console.log(`  · ${w.work}: ${w.n}`);
  console.log(`默认排版：${JSON.stringify(DEFAULTS)}`);

  // 双击 bat 启动时自动开浏览器（手动 node server.js 不会开）
  openBrowser();
});

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => { cleanupPid(); process.exit(0); });
}
process.on('exit', cleanupPid);
