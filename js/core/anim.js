/* =====================================================================
 * 王的動畫：每個技能的蓄力與出手、換位置時飛過去、待機拍翅、出手特效與鏡頭震動
 * 只動「看得到的那一層」（bossParts.rig 的各部位），不改王的判定位置與機制時間。
 * 動作排在遊戲時間 t 上，出手的那一格（when）就是判定的時間；失敗時會停在當下的姿勢。
 *
 * 姿勢欄位（角度是弧度，都以「手腳自然垂下」為 0）：
 *   aL／aR 上臂、fL／fR 前臂、lL／lR 大腿、sL／sR 小腿：後面接 x y z
 *     上臂 z 往外抬（左右已鏡射）、x 負值往前；前臂 x 負值往前彎；大腿 x 負值往前抬；小腿 x 正值往後彎
 *   wL／wR 單邊翅膀豎起
 *   bx 身體前傾、hx 低頭、wy 翅膀往前包、wz 翅膀往上抬、yaw 轉身、y 離地高度（公尺）
 *   gL／gR 手上的光（0～1）
 * ===================================================================== */

const bossAnim = {
  clock: 0, // 不受勝敗影響的時間（待機動作、特效用）
  clips: [],
  sparks: [],
  shake: 0,
  yawOff: 0,
  hop: null,
  casting: 0,
  after: 0, // 順利完成後多走的時間：讓最後一個動作做完（失敗時不走，停在當下）
  free: false,
};
const bossLean = { x: 0, z: 0 }; // 半場刀的傾身方向（王的本地座標），由 setLean 設定

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const EASE = {
  io: (v) => v * v * (3 - 2 * v), // 慢起慢停
  in: (v) => v * v * v, // 越來越快（出手）
  out: (v) => 1 - (1 - v) ** 3, // 爆發後收住
};
const wrapAng = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/* ---------- 姿勢 ---------- */
// 左右對稱的姿勢：a 上臂、f 前臂、l 大腿、s 小腿（各 [x, y, z]），其餘欄位照抄
function poseOf({ a, f, l, s, ...rest }) {
  const o = { ...rest };
  Object.entries({ a, f, l, s }).forEach(([k, v]) => {
    if (!v) return;
    ['L', 'R'].forEach((side) => {
      const m = side === 'L' ? 1 : -1;
      o[k + side + 'x'] = v[0] || 0;
      o[k + side + 'y'] = (v[1] || 0) * m;
      o[k + side + 'z'] = (v[2] || 0) * m;
    });
  });
  return o;
}
const POSE = {
  // 縮身蓄力：雙手抱胸、翅膀像披風一樣包起來
  curl: poseOf({ a: [-0.75, 0, 0.1], f: [-1.9, 0, -0.75], l: [-0.55], s: [1.1], bx: 0.28, hx: 0.4, wy: 1.05, wz: -0.1, y: 0.3, gL: 0.7, gR: 0.7 }),
  // 爆發：仰頭、雙手甩開、張翅
  burst: poseOf({ a: [0.3, 0, 1.9], f: [-0.1, 0, 0.35], l: [0.2, 0, 0.12], s: [0.3], bx: -0.25, hx: -0.5, wy: -0.35, wz: 0.4, y: 0.9, gL: 1, gR: 1 }),
  // 吸取以太：雙手平舉、手心向上、浮起
  open: poseOf({ a: [-0.25, 0, 1.25], f: [-0.5, 0, 0.6], l: [0.15], s: [0.45], bx: -0.12, hx: -0.4, wy: -0.2, wz: 0.25, y: 1.2, gL: 1, gR: 1 }),
  // 飛到空中
  soar: poseOf({ a: [0.15, 0, 2.6], f: [0, 0, 0.3], l: [-0.35], s: [1.2], bx: -0.1, hx: 0.35, wy: -0.1, wz: 0.55, y: 5.5, gL: 1, gR: 1 }),
  // 俯衝落地
  land: poseOf({ a: [-0.5, 0, 0.75], f: [-0.35], l: [-1.0, 0, 0.2], s: [1.5], bx: 0.4, hx: -0.25, wy: -0.25, wz: 0.5, y: -0.55 }),
  // 雙手高舉 → 往兩側前方劈下
  armsUp: poseOf({ a: [0.2, 0, 2.7], f: [-0.3, 0, 0.35], l: [0.15], s: [0.4], bx: -0.18, hx: -0.25, wy: -0.25, wz: 0.35, y: 0.7, gL: 1, gR: 1 }),
  strike: poseOf({ a: [-1.0, 0, 0.75], f: [-0.1], l: [-0.2], s: [0.5], bx: 0.3, hx: -0.05, wy: 0.35, wz: 0.1, y: 0.2, gL: 0.6, gR: 0.6 }),
  // 指天 → 往前下方揮
  skyUp: { aRz: -2.8, fRz: -0.1, aLx: 0.2, aLz: 0.5, fLx: -1.0, lLx: -0.3, sLx: 0.7, hx: -0.4, bx: -0.12, wz: 0.25, wy: -0.15, y: 0.6, gR: 1 },
  skyDown: { aRx: -1.05, aRz: -0.2, aLx: 0.4, aLz: 0.6, fLx: -0.8, lLx: -0.2, sLx: 0.5, hx: 0.1, bx: 0.25, wz: 0, wy: 0.25, y: 0.35, gR: 0.7 },
  // 靴踏音：全程浮在空中 → 抬腳 → 靴子往下踏
  hover: { ...poseOf({ a: [0.2, 0, 0.7], f: [-0.5, 0, 0.2], l: [0.1], s: [0.15] }), sRx: 0.5, bx: -0.05, hx: 0.25, wy: -0.15, wz: 0.25, y: 1.9 },
  kneeUp: { ...poseOf({ a: [0.25, 0, 1.25], f: [-0.6, 0, 0.3] }), lRx: -1.75, sRx: 1.65, sLx: 0.2, bx: -0.15, hx: 0.2, wy: -0.2, wz: 0.5, y: 2.3 },
  stomp: { ...poseOf({ a: [0.45, 0, 0.8], f: [-0.4] }), lRx: -0.45, sRx: 0.4, lLx: 0.2, sLx: 0.55, bx: 0.22, hx: 0.3, wy: 0.3, wz: -0.15, y: 1.2 },
  // 雙手托起 → 握拳往回扯
  lift: poseOf({ a: [-0.9, 0, 0.7], f: [-1.0], l: [0.1], s: [0.4], bx: -0.05, hx: -0.15, wy: -0.15, wz: 0.3, y: 0.8, gL: 1, gR: 1 }),
  clench: poseOf({ a: [-0.2, 0, 0.6], f: [-2.1], l: [-0.25], s: [0.7], bx: 0.22, hx: 0.3, wy: 0.5, wz: 0, y: 0.25, gL: 0.8, gR: 0.8 }),
  // 收手 → 雙掌往前推（音波）
  pull: poseOf({ a: [0.7, 0, 0.45], f: [-2.0], l: [-0.1], s: [0.5], bx: -0.2, hx: -0.15, wy: -0.35, wz: 0.2, y: 0.5, gL: 1, gR: 1 }),
  push: poseOf({ a: [-1.45, 0, 0.2], f: [-0.1], l: [0.3], s: [0.4], bx: 0.25, hx: -0.3, wy: 0.4, wz: 0.15, y: 0.4, gL: 1, gR: 1 }),
};
// 橫斬：side = 1 往王的左側揮、-1 往右側；k 是轉身幅度
const slashPose = (side, end, k = 1) => {
  const S = side > 0 ? 'L' : 'R',
    O = side > 0 ? 'R' : 'L';
  return {
    ['a' + S + 'y']: side * (end ? 0.35 : -2.2),
    ['a' + S + 'z']: side * (end ? 1.35 : 1.6),
    ['f' + S + 'x']: end ? -0.05 : -0.7,
    ['a' + O + 'x']: 0.35,
    ['a' + O + 'z']: -side * 0.55,
    ['f' + O + 'x']: -0.8,
    ['l' + S + 'x']: end ? 0.25 : -0.35,
    ['s' + S + 'x']: 0.6,
    ['l' + O + 'x']: end ? -0.35 : 0.2,
    ['s' + O + 'x']: 0.5,
    yaw: side * (end ? 0.75 : -0.7) * k,
    bx: end ? 0.16 : 0.05,
    hx: 0.08,
    wy: end ? -0.2 : 0.3,
    wz: 0.2,
    y: 0.5,
    ['g' + S]: 1,
  };
};

// 月之半相：壓低身體、一邊翅膀像鐮刀豎起 → 往那一側掃過去
const reapPose = (side, end) => {
  const S = side > 0 ? 'L' : 'R',
    O = side > 0 ? 'R' : 'L';
  return {
    ...slashPose(side, end),
    lLx: -1.15,
    sLx: 1.35,
    lRx: 0.55,
    sRx: 0.75,
    bx: end ? 0.3 : 0.4,
    hx: -0.25,
    y: -0.5,
    ['w' + S]: end ? -0.2 : 1.1,
    ['w' + O]: end ? 0.5 : 0.1,
    wy: end ? 0.5 : -0.2,
    wz: 0,
  };
};

/* ---------- 動作片段 ----------
 * play(when, keys, events)
 *   keys：[相對 when 的秒數, 姿勢（null＝回到待機；可以是函式）, 到達這格的速度曲線]
 *   events：[相對秒數, 函式]，出手特效用 */
function play(when, keys, events = []) {
  bossAnim.clips.push({ when, keys, events: events.map(([s, fn]) => ({ s, fn, done: false })) });
}
const poseVal = (p) => (typeof p === 'function' ? p() : p);
const mixPose = (a, b, k) => {
  const o = {};
  new Set([...Object.keys(a), ...Object.keys(b)]).forEach((key) => (o[key] = (a[key] || 0) + ((b[key] || 0) - (a[key] || 0)) * k));
  return o;
};
// 這個片段在 s 秒時的姿勢與權重（null 的格子權重 0，和待機姿勢混合）
function clipPose(c, s) {
  const K = c.keys;
  let i = 1;
  while (i < K.length - 1 && s > K[i][0]) i++;
  const [s0, a] = K[i - 1],
    [s1, b, ez] = K[i];
  const k = EASE[ez || 'io'](clamp01((s - s0) / (s1 - s0)));
  const pa = poseVal(a),
    pb = poseVal(b);
  return { pose: mixPose(pa || pb || {}, pb || pa || {}, k), w: (pa ? 1 : 0) * (1 - k) + (pb ? 1 : 0) * k };
}

/* ---------- 出手特效 ----------
 * 都很短、偏白粉色、不畫在地上的大面積，避免和機制範圍混淆；用 clock 計時，失敗後也會自己消失。 */
function spark(obj, life, step) {
  scene.add(obj);
  bossAnim.sparks.push({ obj, born: bossAnim.clock, life, step });
}
function dropSpark(d) {
  scene.remove(d.obj);
  d.obj.traverse((o) => o.material && o.material.dispose());
}
const addMat = (color, opacity) =>
  new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending });
function animShake(amp) {
  bossAnim.shake = Math.max(bossAnim.shake, amp);
}
// 衝擊波：細圈往外擴
const waveGeo = new T.RingGeometry(0.94, 1, 72).rotateX(-Math.PI / 2);
function waveFx(r = 9, y = 0.16, color = 0xffb0d0) {
  const m = new T.Mesh(waveGeo, addMat(color, 0.8));
  m.position.set(boss.position.x, y, boss.position.z);
  m.renderOrder = 6;
  spark(m, 0.55, (u) => {
    const s = r * (0.1 + 0.9 * EASE.out(u));
    m.scale.set(s, 1, s);
    m.material.opacity = 0.8 * (1 - u);
  });
}
// 刀光：兩頭尖的弧形，掃向世界方向 ang
const arcGeo = (() => {
  const N = 28,
    pos = [],
    idx = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N - 0.5) * 2.6,
      w = Math.sin((i / N) * Math.PI) * 0.34;
    pos.push(Math.sin(a) * (1 - w), 0, Math.cos(a) * (1 - w), Math.sin(a), 0, Math.cos(a));
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
})();
function arcFx(ang, r = 5, y = 3, side = 1) {
  const m = new T.Mesh(arcGeo, addMat(0xff4a66, 0.95));
  const d = dirOf(ang),
    a0 = Math.atan2(d.x, d.z);
  m.position.set(boss.position.x, y, boss.position.z);
  m.rotation.order = 'YXZ';
  m.renderOrder = 12;
  spark(m, 0.38, (u) => {
    m.rotation.set(0.18, a0 + side * (EASE.out(u) - 0.75) * 1.3, 0);
    m.scale.setScalar(r * (0.6 + 0.5 * EASE.out(u)));
    m.material.opacity = 0.95 * (1 - u) ** 1.5;
  });
}
// 血幕（月之半相）：暗紅色的羽狀簾幕，從王那條分界線往 dirW 掃過半場
const veilTex = makeCanvas(512, 128, (g) => {
  for (let i = 0; i < 190; i++) {
    const x = Math.random() * 512,
      h = 40 + Math.random() * 88;
    const gr = g.createLinearGradient(0, 128 - h, 0, 128);
    const c = pick(['150,8,30', '210,24,48', '70,2,14', '255,70,90']);
    gr.addColorStop(0, `rgba(${c},0)`);
    gr.addColorStop(1, `rgba(${c},.75)`);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x, 128);
    g.quadraticCurveTo(x + 4, 128 - h * 0.6, x + 14, 128 - h);
    g.quadraticCurveTo(x + 16, 128 - h * 0.5, x + 12, 128);
    g.fill();
  }
});
const veilGeo = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0);
function veilFx(dirW) {
  const alongX = Math.abs(dirW.z) > 0.5; // 分界線的走向
  const [a0, a1] = alongX ? [ARENA.x0, ARENA.x1] : [ARENA.z0, ARENA.z1];
  const mid = alongX ? (ARENA.z0 + ARENA.z1) / 2 : (ARENA.x0 + ARENA.x1) / 2;
  const half = alongX ? (ARENA.z1 - ARENA.z0) / 2 : (ARENA.x1 - ARENA.x0) / 2;
  const sgn = alongX ? dirW.z : dirW.x;
  for (let i = 0; i < 3; i++) {
    const m = new T.Mesh(
      veilGeo,
      new T.MeshBasicMaterial({ map: veilTex, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }),
    );
    m.rotation.y = alongX ? 0 : Math.PI / 2;
    m.renderOrder = 11;
    spark(m, 0.6, (u) => {
      const p = mid + sgn * half * EASE.out(clamp01(u * 1.25 - i * 0.12));
      // 圓形場地越靠邊越窄，血幕不超出場外
      const w = ARENA.shape === 'round' ? 2 * Math.sqrt(Math.max(0.01, ROUND_R ** 2 - p * p)) : a1 - a0;
      m.scale.set(w, 7 - i, 1);
      m.position.set(alongX ? (a0 + a1) / 2 : p, 0.05, alongX ? p : (a0 + a1) / 2);
      m.material.opacity = 0.9 * Math.min(1, u * 8) * (1 - u);
    });
  }
}
// 光柱：硬核之聲命中坦克
const pillarGeo = new T.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0);
function pillarFx(p, r = 2.2) {
  const m = new T.Mesh(pillarGeo, addMat(0xff4aa0, 0.9));
  m.material.map = beamTex;
  m.position.set(p.x, 0.05, p.z);
  m.renderOrder = 12;
  spark(m, 0.5, (u) => {
    m.scale.set(r * (0.5 + 0.6 * EASE.out(u)), 9, r * (0.5 + 0.6 * EASE.out(u)));
    m.material.opacity = 0.9 * (1 - u);
  });
}
// 光彈：從 from 飛到 toFn()，dur 秒命中
const boltGeo = new T.CylinderGeometry(0.16, 0.02, 2.2, 8).rotateX(Math.PI / 2);
function boltFx(from, toFn, dur, color = 0xff5a7a) {
  const m = new T.Mesh(boltGeo, addMat(color, 1));
  m.renderOrder = 12;
  const at_ = (u) => new T.Vector3(...toFn()).sub(from).multiplyScalar(u).add(from);
  spark(m, dur, (u) => {
    m.position.copy(at_(u));
    m.lookAt(at_(u + 1));
  });
}
// 吸收：光點從四周飛進胸口，持續 len 秒
const moteGeo = new T.OctahedronGeometry(0.13);
function gatherFx(len, n = 46, color = 0xff6ab0) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2,
      r = 7 + Math.random() * 9,
      h = 0.4 + Math.random() * 5,
      delay = Math.random() * 0.6;
    const m = new T.Mesh(moteGeo, addMat(color, 0));
    m.renderOrder = 12;
    spark(m, len, (u) => {
      const k = clamp01((u - delay) / 0.4),
        q = 1 - EASE.in(k),
        aa = a + k * 1.4;
      m.position.set(boss.position.x + Math.sin(aa) * r * q, 4 + (h - 4) * q, boss.position.z + Math.cos(aa) * r * q);
      m.material.opacity = k > 0 && k < 1 ? 0.9 : 0;
    });
  }
}
const handAt = (side) => {
  const h = bossParts.rig && bossParts.rig.glow[side];
  return h ? h.getWorldPosition(new T.Vector3()) : new T.Vector3(boss.position.x, 3.5, boss.position.z);
};
// 世界方位角 ang（由北順時針）換成轉身量：讓王在畫面上面向那裡
const yawTo = (ang) => {
  const d = dirOf(ang);
  return wrapAng(Math.atan2(d.x, d.z) - boss.rotation.y);
};

/* ---------- 各技能的動作（when＝判定時間） ---------- */
// 尖嘯（魅亡之音、肆虐的尖嘯）：縮身包翅 → 仰頭張翅
function animScream(when, big = 1) {
  play(
    when,
    [[-1.7, null], [-1.0, POSE.curl], [-0.22, POSE.curl], [0, POSE.burst, 'out'], [0.75, POSE.burst], [1.3, null]],
    [
      [0, () => (waveFx(10 * big, 3.4), waveFx(15 * big), animShake(0.35 * big))],
      [0.18, () => waveFx(17 * big, 3.4)],
    ],
  );
}
// 全場殺傷、貪欲無厭：浮空張開雙手吸取以太 → 收進胸口 → 釋放
function animDrain(when) {
  play(
    when,
    [[-3.6, null], [-2.9, POSE.open], [-0.75, POSE.open], [-0.35, POSE.curl], [-0.15, POSE.curl], [0, POSE.burst, 'out'], [0.7, POSE.burst], [1.25, null]],
    [
      [-2.9, () => gatherFx(2.6)],
      [0, () => (waveFx(16), waveFx(10, 3.4), animShake(0.4))],
    ],
  );
}
// 致命的閉幕曲：飛到高空 → 俯衝砸地，場地跟著變形
function animFinale(when, wait = 0) {
  play(
    when,
    [[-2.9 - wait, null], [-2.2 - wait, POSE.curl], [-1.5 - wait, POSE.soar, 'out'], [-0.28, POSE.soar], [0, POSE.land, 'in'], [0.6, POSE.land], [1.2, null]],
    [
      [-1.5 - wait, () => gatherFx(1.2 + wait, 40, 0xff4a6a)],
      [0, () => (waveFx(19), waveFx(12, 0.5), animShake(0.7))],
    ],
  );
}
// 硬核之聲：雙手高舉 → 同時劈向兩名坦克
function animHardcore(when, targets) {
  play(
    when,
    [[-2.0, null], [-1.3, POSE.armsUp], [-0.4, POSE.armsUp], [-0.24, POSE.strike, 'in'], [0.45, POSE.strike], [1.0, null]],
    [
      [-0.27, () => targets.forEach((m) => boltFx(handAt(boltSide(m)), () => [m.x, 1, m.z], 0.27))],
      [0, () => (targets.forEach((m) => pillarFx(m)), animShake(0.4))],
    ],
  );
}
// 目標在王的哪一側，就從哪隻手發出
const boltSide = (p) => (Math.sin(wrapAng(Math.atan2(p.x - boss.position.x, p.z - boss.position.z) - boss.rotation.y)) > 0 ? 'L' : 'R');
// 粗暴之雨：指天 → 每一段往下揮一次，光彈從空中落在被點名的人身上
function animRain(when, n, tg) {
  const keys = [[-1.8, null], [-1.1, POSE.skyUp]],
    ev = [];
  for (let k = 0; k < n; k++) {
    keys.push([k - 0.32, POSE.skyUp], [k - 0.1, POSE.skyDown, 'in'], [k + 0.2, POSE.skyDown]);
    if (k + 1 < n) keys.push([k + 0.5, POSE.skyUp]);
    ev.push([k - 0.28, () => rainFx(tg)], [k, () => animShake(0.28)]);
  }
  keys.push([n - 0.2, null]);
  play(when, keys, ev);
}
function rainFx(tg) {
  for (let i = 0; i < 7; i++) {
    const dx = (Math.random() - 0.5) * 5,
      dz = (Math.random() - 0.5) * 5;
    boltFx(new T.Vector3(tg.x + dx - 3, 15, tg.z + dz), () => [tg.x + dx, 0.2, tg.z + dz], 0.2 + Math.random() * 0.12, 0xffa0c8);
  }
}
// 月之半相：dirW＝這一下打的那一側（世界方向），王一直待在另一側（安全的那一側）。
// first＝第一下：打完後王會閃到剛打過的那一側，準備掃第二下。
function animSlash(when, dirW, first) {
  const ang = angOfPt(dirW),
    side = Math.sin(yawTo(ang)) >= 0 ? 1 : -1;
  play(
    when,
    // 第一下讀條時就擺好架勢，看得出要往哪邊掃
    [[first ? -4.4 : -1.9, null], [first ? -3.6 : -1.3, reapPose(side, false)], [-0.18, reapPose(side, false)], [0.02, reapPose(side, true), 'in'], [0.5, reapPose(side, true)], [1.0, null]],
    [
      [-0.05, () => (veilFx(dirW), arcFx(ang, 8, 2.6, side), animShake(0.45))],
      [0.6, () => first && setLean(dirW)],
    ],
  );
}
// 嗜血抓撓：左右手輪流抓，每一下轉身
function animClaw(when, k) {
  const side = k % 2 ? -1 : 1;
  play(
    when,
    [[-0.75, null], [-0.42, slashPose(side, false, 1.3)], [-0.14, slashPose(side, false, 1.3)], [0.02, slashPose(side, true, 1.3), 'in'], [0.35, slashPose(side, true, 1.3)], [0.8, null]],
    [
      [
        -0.05,
        () => {
          [0, 120, 240].forEach((a) => arcFx(bossSt.face + a, 6, 2.2 + a / 200, side));
          animShake(0.25);
        },
      ],
    ],
  );
}
// 靴踏音：讀條時就浮到空中 → 抬腳往下踏 → 光圈擴散時仍懸在空中
function animStomp(when) {
  play(
    when,
    [[-4, null], [-3.2, POSE.hover], [-1.4, POSE.hover], [-0.8, POSE.kneeUp], [-0.2, POSE.kneeUp], [0, POSE.stomp, 'in'], [0.5, POSE.stomp], [1.2, POSE.hover], [8, POSE.hover], [9, null]],
    [[0, () => (waveFx(10), waveFx(6, 0.5), animShake(0.65))]],
  );
}
// 指揮刑具（前進、落塔）：指天 → 往前揮下
function animCommand(when) {
  play(
    when,
    [[-1.7, null], [-1.0, POSE.skyUp], [-0.25, POSE.skyUp], [0, POSE.skyDown, 'in'], [0.45, POSE.skyDown], [1.0, null]],
    [[0, () => animShake(0.3)]],
  );
}
// 牢籠、裂痕、黑圈：雙手托起 → 握拳往回扯
function animClench(when, wind = 1.6) {
  play(when, [[-wind, null], [-wind * 0.55, POSE.lift], [-0.2, POSE.lift], [0, POSE.clench, 'in'], [0.4, POSE.clench], [0.9, null]], [[0, () => animShake(0.25)]]);
}
// 以太流失：左右手輪流把扇形甩出去；最後一下才放下手
function animPizza(when, k, ang) {
  const side = k % 2 ? -1 : 1;
  const turn = (end) => () => ({ ...slashPose(side, end), yaw: yawTo(ang) + side * (end ? 0.3 : -0.9) });
  play(
    when,
    [[-1.0, null], [-0.5, turn(false)], [-0.16, turn(false)], [0.02, turn(true), 'in'], [0.4, turn(true)], [0.95, null]],
    [[-0.05, () => (arcFx(ang, 7, 2.8, side), arcFx(ang + 180, 7, 2.8, side), animShake(0.28))]],
  );
}
// 音速集聚：轉向被點名的人 → 雙掌推出音波
function animPush(when, tg) {
  const aim = (p) => () => ({ ...p, yaw: yawTo(angOfPt(tg, bossSt)) });
  play(
    when,
    [[-1.9, null], [-1.2, aim(POSE.pull)], [-0.22, aim(POSE.pull)], [0, aim(POSE.push), 'out'], [0.45, aim(POSE.push)], [1.0, null]],
    [
      [
        0,
        () => {
          const a = angOfPt(tg, bossSt);
          [5, 8, 11].forEach((r, i) => arcFx(a, r, 2.6 + i * 0.3, 0));
          animShake(0.35);
        },
      ],
    ],
  );
}

/* ---------- 王被移動時：飛過去、轉身不瞬間切換 ---------- */
function animBossMoved(dx, dz, dRot) {
  if (Math.abs(dRot) > 0.25) bossAnim.yawOff = wrapAng(bossAnim.yawOff + dRot);
  const d = Math.hypot(dx, dz);
  if (d > 3) bossAnim.hop = { dx, dz, start: bossAnim.clock, h: Math.min(4, 1 + d * 0.15) };
}
function animReset() {
  const A = bossAnim;
  A.clips = [];
  A.sparks.forEach(dropSpark);
  A.sparks = [];
  A.shake = A.yawOff = 0;
  A.hop = null;
  A.after = 0;
  A.free = false;
}

/* ---------- 血球：王吸收以太後浮在身旁，層數越高越大 ---------- */
const bloodOrb = new T.Group();
{
  const core = new T.Mesh(
    new T.IcosahedronGeometry(1, 3),
    new T.MeshStandardMaterial({ color: 0x8a0820, emissive: 0xd01038, emissiveIntensity: 0.6, roughness: 0.15, metalness: 0.2 }),
  );
  bloodOrb.add(core);
  [1.25, 1.45].forEach((r, i) => {
    const m = new T.Mesh(new T.TorusGeometry(r, 0.035, 6, 48), addMat(0xff4a70, 0.7));
    m.rotation.set(1.1 + i, i * 0.8, 0);
    bloodOrb.add(m);
  });
  bloodOrb.position.set(3.4, 5, -1.4);
  bloodOrb.visible = false;
}
boss.add(bloodOrb);
let orbSize = 0;
function updateOrb(dt) {
  orbSize += ((ether > 0 ? 0.55 + Math.min(ether, 12) * 0.07 : 0) - orbSize) * (1 - Math.exp(-dt * 3));
  bloodOrb.visible = orbSize > 0.05;
  if (!bloodOrb.visible) return;
  const c = bossAnim.clock;
  bloodOrb.scale.setScalar(orbSize * (1 + Math.sin(c * 3) * 0.04));
  bloodOrb.position.y = 5 + Math.sin(c * 1.3) * 0.25;
  bloodOrb.children[1].rotation.z = c * 0.9;
  bloodOrb.children[2].rotation.y = -c * 0.7;
}

/* ---------- 每幀 ---------- */
const _q = new T.Quaternion(),
  _e = new T.Euler();
function updateBossAnim(dt) {
  const A = bossAnim;
  A.clock += dt;
  A.yawOff *= Math.exp(-dt * 9);
  A.shake *= Math.exp(-dt * 8);
  if (A.shake < 0.004) A.shake = 0;

  // 特效
  A.sparks = A.sparks.filter((d) => {
    const u = (A.clock - d.born) / d.life;
    if (u >= 1) {
      dropSpark(d);
      return false;
    }
    d.step(u);
    return true;
  });

  // 動作片段：後開始的蓋過先開始的
  if (A.free) A.after += dt;
  const now = t + A.after;
  let pose = {},
    weight = 0;
  A.clips = A.clips.filter((c) => {
    const s = now - c.when;
    c.events.forEach((e) => {
      if (!e.done && s >= e.s) {
        e.done = true;
        if (s < e.s + 0.3) e.fn();
      }
    });
    if (s >= c.keys[c.keys.length - 1][0]) return false;
    if (s >= c.keys[0][0]) {
      const p = clipPose(c, s);
      pose = weight ? mixPose(pose, p.pose, p.w) : p.pose;
      weight = Math.max(weight, p.w);
    }
    return true;
  });

  // 半場刀的傾身：平滑飄到那一側（數值同 setLean 原本的設定）
  const pv = bossParts.pivot,
    kl = 1 - Math.exp(-dt * 7);
  pv.rotation.x += (bossLean.z * 0.4 - pv.rotation.x) * kl;
  pv.rotation.z += (-bossLean.x * 0.4 - pv.rotation.z) * kl;
  pv.position.x += (bossLean.x * 2.5 - pv.position.x) * kl;
  pv.position.z += (bossLean.z * 2.5 - pv.position.z) * kl;

  updateOrb(dt);
  const rig = bossParts.rig;
  if (!rig) return; // 模型資料還沒載入
  const v = (k) => (pose[k] || 0) * weight,
    idle = 1 - weight,
    c = A.clock;
  const casting = state === 'running' && cast && t < cast.start + cast.len ? 1 : 0;
  A.casting += (casting - A.casting) * (1 - Math.exp(-dt * 6));
  const raise = A.casting * idle;

  // 整體：浮空、轉身、換位置
  let ox = 0,
    oz = 0,
    oy = Math.max(-0.6, v('y')) + (0.18 + Math.sin(c * 1.8) * 0.1) * idle,
    fly = clamp01(v('y') / 3);
  if (A.hop) {
    const u = (A.clock - A.hop.start) / 0.6;
    if (u >= 1) A.hop = null;
    else {
      const rem = 1 - EASE.io(u),
        ry = -boss.rotation.y,
        wx = -A.hop.dx * rem,
        wz = -A.hop.dz * rem;
      ox = wx * Math.cos(ry) + wz * Math.sin(ry);
      oz = -wx * Math.sin(ry) + wz * Math.cos(ry);
      oy += Math.sin(Math.PI * u) * A.hop.h;
      fly = 1;
    }
  }
  rig.mover.position.set(ox, oy, oz);
  rig.mover.rotation.y = A.yawOff + v('yaw');

  const P_ = rig.parts;
  // 手臂：先把模型原本的擺姿轉回自然垂下（權重跟著動作），再套用姿勢
  const limb = (part, key, ix = 0, iz = 0) => {
    P_[part].quaternion.setFromEuler(_e.set(v(key + 'x') + ix, v(key + 'y'), v(key + 'z') + iz));
    if (rig.rest[part]) P_[part].quaternion.multiply(_q.identity().slerp(rig.rest[part], weight));
  };
  limb('armL', 'aL', 0, 0.9 * raise + Math.sin(c * 1.5) * 0.03 * idle);
  limb('armR', 'aR', 0, -0.5 * raise - Math.sin(c * 1.5 + 0.6) * 0.03 * idle);
  limb('foreL', 'fL');
  limb('foreR', 'fR');
  limb('legL', 'lL', Math.sin(c * 1.8) * 0.05 * idle);
  limb('legR', 'lR', Math.sin(c * 1.8 + 1.2) * 0.05 * idle);
  limb('shinL', 'sL');
  limb('shinR', 'sR');
  P_.body.rotation.x = v('bx') + Math.sin(c * 1.8) * 0.015;
  P_.head.rotation.set(v('hx') - 0.08 * raise, Math.sin(c * 0.7) * 0.06 * idle, 0);
  P_.hair.rotation.x = -v('bx') * 0.4 + Math.sin(c * 1.6) * 0.02;
  // 翅膀：飛行時拍得快、幅度大
  A.flap = (A.flap || 0) + dt * (2.2 + 9 * fly);
  const beat = Math.sin(A.flap),
    wy = v('wy') + beat * (0.1 + 0.1 * fly) + 0.18 * raise,
    wz = v('wz') + beat * 0.3 * fly;
  P_.wingL.rotation.set(0, -wy, wz + v('wL'));
  P_.wingR.rotation.set(0, wy, -wz - v('wR'));
  // 衣擺：身體往前傾、落下時往後飄
  P_.coatL.rotation.x = P_.coatR.rotation.x = Math.sin(c * 1.6) * 0.04 + v('bx') * 0.5 + 0.35 * fly;
  // 手上的光
  ['L', 'R'].forEach((s) => {
    const g = Math.max(v('g' + s), 0.35 * raise);
    rig.glow[s].visible = g > 0.02;
    rig.glow[s].material.opacity = g * (0.8 + 0.2 * Math.sin(c * 22));
    rig.glow[s].scale.setScalar((42 + 26 * g) * (1 + 0.08 * Math.sin(c * 17)));
  });
}
