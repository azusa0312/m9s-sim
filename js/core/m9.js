/* =====================================================================
 * M9S 共用零件：王的位置／傾身、以太增強層數、全體 AOE（含換場地）、
 * 半場範圍、分攤點名、延遲黑圈、安全點搜尋、蝙蝠模型、交錯扇形（嗜血抓撓）。
 * ===================================================================== */

/* ---------- 王的位置與朝向 ---------- */
const bossSt = { x: 0, z: 0, face: 180 };
function placeBoss(x, z, face = bossSt.face) {
  const { x: x0, z: z0 } = bossSt,
    r0 = boss.rotation.y;
  Object.assign(bossSt, { x, z, face });
  boss.position.set(x, 0, z);
  const d = dirOf(face);
  boss.rotation.y = Math.atan2(d.x, d.z);
  animBossMoved(x - x0, z - z0, r0 - boss.rotation.y); // 畫面上飛過去，不瞬間移動
}
const bPos = () => ({ x: bossSt.x, z: bossSt.z });
function bossHome() {
  placeBoss(0, 0, 180);
  setLean(null);
  boss.visible = true;
}
// 王移動（跳躍）：dur 秒內移到 (x,z)
function moveBoss(x, z, dur, face = bossSt.face) {
  const x0 = bossSt.x,
    z0 = bossSt.z,
    t0 = t;
  tick(() => {
    const k = Math.min(1, (t - t0) / dur);
    placeBoss(x0 + (x - x0) * k, z0 + (z - z0) * k, face);
    boss.position.y = Math.sin(k * Math.PI) * 4;
    return k >= 1;
  });
}

/* ---------- 以太增強（王的 BUFF 層數） ---------- */
// 全場殺傷每次 +4；8 層起月之半相、硬核之聲強化
let ether = 0;
const enhanced = () => ether >= 8;

/* ---------- 全體 AOE（可附帶換場地） ---------- */
function raidwide(next, name, sub, len, onHit, anim = animScream) {
  bossHome();
  anim(t + len);
  setCast(name, sub, len);
  advice = '全體 AOE，不用移動（治療注意血量、開團減）。';
  setPlan((m) => arenaClamp({ x: IDLE[m.id].x, z: IDLE[m.id].z }));
  at(t + len, () => {
    if (state !== 'running') return;
    screenFlash();
    if (onHit) onHit();
    next();
  });
}

/* ---------- 範圍圖形 ---------- */
// 半場：dot(p - o, n) > c 的區域（畫成很大的矩形）
function halfMesh(o, n, c, color, op = 0.42) {
  const d = { x: -n.z, z: n.x };
  const o2 = add(add(o, n, c + 30), d, -40);
  return lineMesh(o2, d, 80, 30, color, op);
}
// 無限長直線（十字／叉字裂痕）
function infLineMesh(o, d, hw, color, op) {
  return lineMesh(add(o, d, -60), d, 120, hw, color, op);
}

/* ---------- 分攤（可多段） ---------- */
function stackMark(m, color = '#fff6c8', text = '分攤') {
  setTag(m, text, color);
  const ring = ringMesh(0, 0, 2.6, 3.0, 0xfff1a8, 0.85, 0.1);
  omen(ring, 60);
  m._stackRing = ring;
  tick(() => {
    if (!ring.parent) return true;
    ring.position.set(m.x, 0.1, m.z);
    return false;
  });
  return ring;
}
function clearStack(m) {
  setTag(m, '');
  if (m._stackRing) removeFx(m._stackRing);
  m._stackRing = null;
}
// 一次分攤判定：tg 周圍 r 內至少 need 人
function stackHit(title, tg, need, r = 6) {
  strongFlash(circleMesh(tg.x, tg.z, r, 0xfff1a8, 0.55));
  const n = members.filter((o) => dist(o, tg) <= r).length;
  if (n >= need) return true;
  const out = members.filter((o) => dist(o, tg) > r);
  return judge(title, (m) =>
    out.includes(m) ? `${who(m)} 沒有進 ${tg.id} 的分攤（${where(m)}）：全員要一起吃，人數不夠會被吸走以太。` : '',
  );
}

/* ---------- 隨機延遲黑圈（閉幕曲、籠中地獄之後的小 AOE） ---------- */
const BLACK_R = 5;
const BLACK_N = 8; // 一組 8 個，讀條 4 秒
function blackCircles(n, delay, label) {
  const spots = [];
  let guard = 0;
  while (spots.length < n && guard++ < 400) {
    const p = ARENA.shape === 'round' ? posAt(Math.random() * 360, 4 + Math.random() * 14) : P(Math.random() * 36 - 18, Math.random() * 36 - 18);
    if (!inArena(p) || spots.some((s) => dist(s, p) < 7)) continue;
    spots.push(p);
  }
  spots.forEach((s) => omen(circleMesh(s.x, s.z, BLACK_R, 0x220010, 0.75, 0.08), delay + 0.05));
  const hazard = (p) => spots.some((s) => dist(s, p) < BLACK_R + 1.2);
  at(t + delay, () => {
    if (state !== 'running') return;
    spots.forEach((s) => strongFlash(circleMesh(s.x, s.z, BLACK_R, 0x8a1050, 0.6)));
    judge(label, (m) => {
      const s = spots.find((s) => dist(s, m) < BLACK_R);
      return s ? `${who(m)} 被延遲爆炸的黑圈打到（${where(s)}）：看到黑圈就走開。` : '';
    });
  });
  return { spots, hazard };
}

/* ---------- 安全點：在網格上找離 pref 最近、不在任何危險範圍內的點 ---------- */
function safeSpot(pref, hazards, extra) {
  let best = null,
    bd = 1e9;
  for (let x = -19; x <= 19; x += 1)
    for (let z = -19; z <= 19; z += 1) {
      const p = P(x, z);
      if (!inArena(p)) continue;
      if (hazards.some((h) => h(p))) continue;
      if (extra && !extra(p)) continue;
      const d = dist(p, pref);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
  return best || pref;
}

/* ---------- 蝙蝠模型 ---------- */
const batMat = new T.MeshStandardMaterial({ color: 0x2a0d24, roughness: 0.4, emissive: 0x5a1040, emissiveIntensity: 0.7 });
const batWingMat = new T.MeshStandardMaterial({ color: 0xd07ab0, side: T.DoubleSide, roughness: 0.5, emissive: 0x501030 });
function batModel(scale = 1) {
  const g = new T.Group();
  const body = new T.Mesh(new T.SphereGeometry(0.35, 12, 10), batMat);
  body.scale.set(1, 1.2, 1);
  g.add(body);
  [-1, 1].forEach((s) => {
    const sh = new T.Shape();
    sh.moveTo(0, 0);
    sh.lineTo(s * 1.1, 0.45);
    sh.lineTo(s * 1.0, -0.2);
    sh.lineTo(s * 0.6, -0.05);
    sh.lineTo(s * 0.4, -0.35);
    const w = new T.Mesh(new T.ShapeGeometry(sh), batWingMat);
    g.add(w);
  });
  g.position.y = 1.6;
  const root = new T.Group();
  root.add(g);
  root.scale.setScalar(scale);
  root.renderOrder = 6;
  return root;
}

/* ---------- 嗜血抓撓：從王身上打出 8 道 30 度扇形，每次轉 22.5 度（安全的縫只有 15 度寬） ---------- */
const SCR_HALF = 15;
const SCR_T = [0, 2.35, 4.65, 6.95, 9.25]; // 5 下的時間（以第一下為 0）
// 第 k 下打的扇形中心角（8 個）
const scratchSet = (phi0, k) => Array.from({ length: 8 }, (_, j) => norm360(phi0 + k * 22.5 + j * 45));
function scratchMesh(phi0, k, op) {
  const g = new T.Group();
  scratchSet(phi0, k).forEach((a) => g.add(coneMesh(bPos(), a, SCR_HALF, 32, 0xff3050, op)));
  g.material = g.children[0].material;
  return g;
}
const inScratch = (p, phi0, k) => scratchSet(phi0, k).some((a) => inCone(p, bPos(), a, SCR_HALF, 40));
// 第 k 下的安全扇形中，最接近角度 a 的中心角
function scratchSafe(phi0, k, a) {
  const c = scratchSet(phi0, k + 1);
  return c.reduce((b, x) => (angDiff(x, a) < angDiff(b, a) ? x : b), c[0]);
}
