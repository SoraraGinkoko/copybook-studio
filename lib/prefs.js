// 用户偏好，分两个文件，性质不同：
//   data/blacklist.json —— 坏样本排除，属于「数据修复」，随仓库分发
//   data/prefs.json     —— 某个字用哪一版，属于「个人口味」，不进仓库
// 两个都不写进 library.db，因为库是构建产物，重建会整个 rmSync。
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const BLACKLIST_PATH = path.join(DATA, 'blacklist.json');
const PREF_PATH = path.join(DATA, 'prefs.json');

let cache = null;

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function load() {
  if (cache) return cache;
  const black = readJson(BLACKLIST_PATH, {});
  const pref = readJson(PREF_PATH, {});

  // 坏样本：仓库里的 + 本地临时加的
  const disabled = new Set(
    [...(Array.isArray(black.disabled) ? black.disabled : []),
     ...(Array.isArray(pref.disabled) ? pref.disabled : [])].map(Number)
  );

  cache = {
    prefer: pref.prefer && typeof pref.prefer === 'object' ? { ...pref.prefer } : {},
    disabled: [...disabled],
    // 只把本地新增的排除写回 prefs.json，仓库那份只读
    shipped: new Set((Array.isArray(black.disabled) ? black.disabled : []).map(Number)),
  };
  return cache;
}

/** 只写 data/prefs.json（本地那份），仓库里的 blacklist.json 不动 */
function save() {
  const local = {
    prefer: cache.prefer,
    disabled: cache.disabled.filter((id) => !cache.shipped.has(id)),
  };
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(PREF_PATH, JSON.stringify(local, null, 1), 'utf8');
}

/** 这个版本的 id 是否被排除 */
function isDisabled(id) {
  return load().disabled.includes(Number(id));
}

/** 这个字指定用哪一版（没有则 null） */
function preferredOf(char) {
  const v = load().prefer[char];
  return v == null ? null : Number(v);
}

function setPreferred(char, id) {
  load();
  // 只接受单个汉字，挡住编码错误或误传产生的脏键
  const ok = typeof char === 'string' && char.length === 1 && /[\u3400-\u9fff\uf900-\ufaff]/.test(char);
  if (!ok && id != null) return false;
  if (id == null) {
    if (char in cache.prefer) {
      delete cache.prefer[char];
      save();
    }
  } else {
    cache.prefer[char] = Number(id);
    save();
  }
  return true;
}

function setDisabled(id, on) {
  load();
  const n = Number(id);
  const i = cache.disabled.indexOf(n);
  if (on && i < 0) cache.disabled.push(n);
  if (!on && i >= 0) cache.disabled.splice(i, 1);
  save();
}

function snapshot() {
  const c = load();
  return { prefer: { ...c.prefer }, disabled: [...c.disabled] };
}

module.exports = {
  isDisabled,
  preferredOf,
  setPreferred,
  setDisabled,
  snapshot,
  PREF_PATH,
  BLACKLIST_PATH,
};
