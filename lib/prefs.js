// 用户偏好：某个字用哪一版、哪些版本永久排除。
// 存成 JSON 而不是写进 library.db——库是构建产物，重建会覆盖。
const fs = require('fs');
const path = require('path');

const PREF_PATH = path.join(__dirname, '..', 'data', 'prefs.json');

let cache = null;

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(PREF_PATH, 'utf8'));
  } catch {
    cache = {};
  }
  if (!cache.prefer || typeof cache.prefer !== 'object') cache.prefer = {};
  if (!Array.isArray(cache.disabled)) cache.disabled = [];
  return cache;
}

function save() {
  fs.writeFileSync(PREF_PATH, JSON.stringify(cache, null, 1), 'utf8');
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
  if (id == null) delete cache.prefer[char];
  else cache.prefer[char] = Number(id);
  save();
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

module.exports = { isDisabled, preferredOf, setPreferred, setDisabled, snapshot, PREF_PATH };
