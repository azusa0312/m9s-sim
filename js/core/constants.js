/* =====================================================================
 * 常數、職能、場標與小工具
 * 座標：x 往東為正、z 往南為正（北 = -z）。角度一律「由北起順時針」的度數。
 * 場地會變形：方形 40×40（地板 4×4 格，每格 10 公尺）→ 長方形（電鋸／凶器階段）→ 圓形（閉幕曲後）。
 * 分組照 MMW 攻略組：MT 組（MT・H1・D1・D3）、ST 組（ST・H2・D2・D4）。
 * ===================================================================== */

const $ = (id) => document.getElementById(id);
const T = THREE;

const SPEED = 6;
const TILE = 10; // 地板一格 10 公尺
const ROUND_R = 20; // 圓形場地半徑
const TARGET_R = 4; // 王腳下目標圈半徑
const GROUP_NAME = { M: 'MT 組', S: 'ST 組' };
const ROLE_INFO = {
  MT: { grp: 'M', col: 0x4f8dff, tank: 1, sup: 1, melee: 1 },
  ST: { grp: 'S', col: 0x4f8dff, tank: 1, sup: 1, melee: 1 },
  H1: { grp: 'M', col: 0x47c27a, sup: 1 },
  H2: { grp: 'S', col: 0x47c27a, sup: 1 },
  D1: { grp: 'M', col: 0xe0565b, melee: 1 },
  D2: { grp: 'S', col: 0xe0565b, melee: 1 },
  D3: { grp: 'M', col: 0xe0565b },
  D4: { grp: 'S', col: 0xe0565b },
};
const ROLE_IDS = Object.keys(ROLE_INFO);
const GROUP_IDS = { M: ['MT', 'H1', 'D1', 'D3'], S: ['ST', 'H2', 'D2', 'D4'] };

// 場標「標準 1A2」：全部標在離場中 7 公尺（最大近戰距離）
// A 北、2 東北、B 東、3 東南、C 南、4 西南、D 西、1 西北
const WM_R = 7;
const WM_ORDER = ['A', '2', 'B', '3', 'C', '4', 'D', '1']; // 由北順時針，每 45 度一個
const WM_COL = { A: '#ff5a5a', B: '#ffd84a', C: '#4ab4ff', D: '#c77dff', 1: '#ff5a5a', 2: '#ffd84a', 3: '#4ab4ff', 4: '#c77dff' };
const WAYMARKS = {};
WM_ORDER.forEach((k, i) => {
  const a = (i * 45 * Math.PI) / 180;
  WAYMARKS[k] = { x: Math.sin(a) * WM_R, z: -Math.cos(a) * WM_R, col: WM_COL[k], sq: /\d/.test(k) ? 1 : 0, ang: i * 45 };
});

// 開場／待機站位：王在場中，坦克在北、近戰在王身邊、遠程在南
const IDLE = {
  MT: { x: -1.2, z: -5 },
  ST: { x: 1.2, z: -5 },
  D1: { x: -4, z: 2.5 },
  D2: { x: 4, z: 2.5 },
  H1: { x: -5, z: 10 },
  H2: { x: 5, z: 10 },
  D3: { x: -8, z: 7 },
  D4: { x: 8, z: 7 },
};

const P = (x, z) => ({ x, z });
const dirOf = (a) => {
  const r = (a * Math.PI) / 180;
  return { x: Math.sin(r), z: -Math.cos(r) };
};
const posAt = (a, r, c = { x: 0, z: 0 }) => {
  const d = dirOf(a);
  return { x: c.x + d.x * r, z: c.z + d.z * r };
};
const angOfPt = (p, c = { x: 0, z: 0 }) => {
  const a = (Math.atan2(p.x - c.x, -(p.z - c.z)) * 180) / Math.PI;
  return (a + 360) % 360;
};
const angDiff = (a, b) => {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
};
const norm360 = (a) => ((a % 360) + 360) % 360;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const rlen = (p) => Math.hypot(p.x, p.z);
const rand = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[rand(arr.length)];
const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const who = (m) => (m.isPlayer ? m.id + '（你）' : m.id);
const dot = (a, b) => a.x * b.x + a.z * b.z;
const sub = (a, b) => ({ x: a.x - b.x, z: a.z - b.z });
const add = (a, b, k = 1) => ({ x: a.x + b.x * k, z: a.z + b.z * k });
const norm = (v) => {
  const l = Math.hypot(v.x, v.z) || 1;
  return { x: v.x / l, z: v.z / l };
};
const lerpP = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });

// 方位文字（給失敗訊息用）
const DIR8 = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
const dirName = (a) => DIR8[Math.round(norm360(a) / 45) % 8];
function where(p) {
  if (Math.hypot(p.x, p.z) < 4.5) return '場中';
  return dirName(angOfPt(p));
}

/* ---------- 幾何判定 ---------- */
// 線段型（矩形）範圍：起點 o、方向 d（單位向量）、長 len、半寬 hw
function inLine(p, o, d, len, hw) {
  const vx = p.x - o.x,
    vz = p.z - o.z;
  const along = vx * d.x + vz * d.z;
  const side = Math.abs(vx * -d.z + vz * d.x);
  return along >= -0.3 && along <= len && side <= hw;
}
// 無限長直線（兩頭都延伸）：通過 o、方向 d、半寬 hw
function inInfLine(p, o, d, hw) {
  const vx = p.x - o.x,
    vz = p.z - o.z;
  return Math.abs(vx * -d.z + vz * d.x) <= hw;
}
// 半場：dot(p - o, n) > c
const inHalf = (p, o, n, c = 0) => dot(sub(p, o), n) > c;
// 扇形：頂點 o、朝向角 a（度）、半角 half（度）
function inCone(p, o, a, half, len = 60) {
  if (dist(p, o) > len) return false;
  if (dist(p, o) < 0.3) return true;
  return angDiff(angOfPt(p, o), a) <= half;
}
