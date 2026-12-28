/* =====================================================================
 * 時間軸引擎與結果
 * at(時間, fn) 排程事件；setCast 顯示讀條；setPlan 指定 NPC 目標位置；
 * tick(fn) 每幀執行（回傳 true 移除）；fail／finish 結束這一輪並顯示結果。
 * ===================================================================== */

/* ---------- 設定 ---------- */
let cfg = {};
const VAR_IDS = ['moonVar', 'sawVar', 'pizzaVar', 'batVar'];
function readCfg() {
  cfg = { mode: $('mode').value, role: $('role').value, hintMe: $('hintMe').checked, auto: $('autoMe').checked };
  VAR_IDS.forEach((id) => (cfg[id] = $(id).value));
}
// 依設定（或測試掛鉤 window.__force_X）決定變體
function variant(id, opts) {
  const forced = window['__force_' + id];
  if (forced !== undefined) return forced;
  const v = cfg[id];
  return v && v !== 'rand' ? v : pick(opts);
}
document.querySelectorAll('#panel select,#panel input').forEach((el) =>
  el.addEventListener('change', () => {
    el.blur();
    if (state !== 'running') {
      readCfg();
      placeIdle();
    }
  }),
);
if (innerWidth < 720) $('panel').open = false;

let stats = { tries: 0, clears: 0 };
try {
  const s = JSON.parse(localStorage.getItem('m9s-stats') || 'null');
  if (s) stats = s;
} catch (e) {}
function saveStats() {
  try {
    localStorage.setItem('m9s-stats', JSON.stringify(stats));
  } catch (e) {}
}

/* ---------- 時間軸引擎 ---------- */
let state = 'idle',
  t = 0,
  events = [],
  ticks = [],
  cast = null,
  advice = '',
  planFn = null,
  finishNote = '',
  tl = [];
function at(time, fn) {
  events.push({ at: time, fn });
  events.sort((a, b) => a.at - b.at);
}
function setCast(name, sub, len) {
  cast = { name, sub, start: t, len };
}
function setPlan(fn, delay = 0.3) {
  planFn = fn;
  members.forEach((m) => (m.reactAt = t + delay + Math.random() * 0.3));
}
// 每幀檢查（回傳 true 就移除）
function tick(fn) {
  ticks.push(fn);
}
function tlMark(i, cls) {
  tl.forEach((e, j) => {
    if (j === i) e.cls = cls;
    else if (cls === 'now' && e.cls === 'now') e.cls = 'ok';
  });
  renderTl();
}
function renderTl() {
  $('tlList').innerHTML = tl
    .map((e, i) => `<div class="ev ${e.cls || ''}"><i>${i + 1}</i><span>${e.name}</span></div>`)
    .join('');
  const now = $('tlList').querySelector('.now');
  if (now) now.scrollIntoView({ block: 'nearest' });
}

/* ---------- 衝刺 ---------- */
// 移動速度倍率、持續秒數、冷卻秒數
const SPRINT = { rate: 1.3, len: 10, cd: 60 };
let sprintAt = -Infinity; // 上次發動的時間（跟著 t 走）
const sprintLeft = () => (state === 'running' ? Math.max(0, sprintAt + SPRINT.len - t) : 0);
const sprintWait = () => (state === 'running' ? Math.max(0, sprintAt + SPRINT.cd - t) : 0);
function useSprint() {
  // 自動模式由程式走位，不能用衝刺
  if (state !== 'running' || !player || player.dead || autoOn() || sprintWait() > 0) return;
  sprintAt = t;
}

function placeIdle() {
  buildMembers(cfg.role);
  members.forEach((m) => {
    const p = IDLE[m.id];
    m.x = m.tx = p.x;
    m.z = m.tz = p.z;
  });
  camYaw = 0;
  updateMeHud();
}

function resetWorld() {
  clearFx();
  setArena('square');
  bossHome();
  animReset();
  ether = 0;
}

function start() {
  readCfg();
  resetWorld();
  events = [];
  ticks = [];
  cast = null;
  advice = '';
  finishNote = '';
  planFn = null;
  t = 0;
  sprintAt = -Infinity;
  state = 'running';
  placeIdle();
  if (typeof buildPartyList === 'function') buildPartyList();
  if (typeof showGameHud === 'function') showGameHud();
  $('banner').hidden = true;
  $('cast').hidden = true;
  $('panel').open = false;
  const list = cfg.mode === 'all' ? STEPS : STEPS.filter((x) => x.id === cfg.mode || x.grp === cfg.mode);
  // 單選後段的機制時，先把場地和以太增強層數調成那個時間點的狀態
  const first = STEPS.indexOf(list[0]);
  STEPS.slice(0, first).forEach((s) => s.pre && s.pre());
  tl = list.map((x) => ({ name: x.name }));
  $('timeline').hidden = list.length < 2;
  let i = 0;
  const go = () => {
    if (state !== 'running') return;
    if (i >= list.length) return finish(list.length > 1 ? '全部完成' : list[0].name + ' 完成');
    tlMark(i, 'now');
    list[i].fn(() => {
      tlMark(i, 'ok');
      i++;
      cast = null;
      at(t + 1.2, go);
    });
  };
  at(0.8, go);
  renderTl();
}

/* ---------- 結果 ---------- */
function backToSettings() {
  state = 'idle';
  $('banner').hidden = true;
  $('panel').open = true;
  resetWorld();
  readCfg();
  placeIdle();
  if (typeof hideGameHud === 'function') hideGameHud();
}
function fail(title, reasons) {
  if (state !== 'running') return;
  state = 'done';
  stats.tries++;
  saveStats();
  fx.forEach((f) => (f.fade = false));
  const i = tl.findIndex((e) => e.cls === 'now');
  if (i >= 0) tlMark(i, 'ng');
  const b = $('banner');
  b.className = 'hud box ng';
  b.hidden = false;
  b.innerHTML = `<h2>${title} 失敗</h2>${reasons.map((r) => `<p>${r}</p>`).join('')}<div class="banner-btns"><button class="btn-retry" onclick="start()">再來一次</button><button class="btn-back" onclick="backToSettings()">回設定</button></div>`;
  $('cast').hidden = true;
  updateMeHud();
}
function finish(title) {
  if (state !== 'running') return;
  state = 'done';
  bossAnim.free = true; // 讓王把最後一個動作做完
  stats.tries++;
  stats.clears++;
  saveStats();
  const b = $('banner');
  b.className = 'hud box ok';
  b.hidden = false;
  b.innerHTML = `<h2>${title}</h2>${finishNote ? `<p>${finishNote}</p>` : ''}<div class="banner-btns"><button class="btn-retry" onclick="start()">再來一次</button><button class="btn-back" onclick="backToSettings()">回設定</button></div>`;
  $('cast').hidden = true;
  members.forEach((m) => setTag(m, ''));
  updateMeHud();
}

/* ---------- 共用判定小工具 ---------- */
// 判定：對每個隊員跑 test(m) → 回傳失敗原因字串或空
function judge(title, test) {
  if (state !== 'running') return false;
  const reasons = [];
  members.forEach((m) => {
    const r = test(m);
    if (r) reasons.push(r);
  });
  if (reasons.length) {
    fail(title, reasons);
    return false;
  }
  return true;
}
// 易傷（魔法受傷加重）：給 sec 秒
function giveVuln(m, sec) {
  m.vuln = Math.max(m.vuln, t + sec);
}
const hasVuln = (m) => m.vuln > t;
