/* =====================================================================
 * 場景：渲染器、相機、燈光、會變形的地板（方形／長方形／圓形）、場標、王（致命美人）
 * 地板用同一張石磚貼圖（4×4 格，每格 10 公尺），換形狀時重建幾何並照世界座標對齊貼圖。
 * 地板寫入模板緩衝 1，地面範圍只畫在地板上（見 visuals.js 的 groundMat）。
 * ===================================================================== */

let renderer;
try {
  renderer = new T.WebGLRenderer({ antialias: true, stencil: true });
} catch (e) {
  window.__fatal('無法建立 WebGL，請開啟瀏覽器硬體加速。');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
$('stage').appendChild(renderer.domElement);

const scene = new T.Scene();
scene.background = new T.Color(0x14070f);
scene.fog = new T.Fog(0x14070f, 45, 110);
const camera = new T.PerspectiveCamera(54, innerWidth / innerHeight, 0.1, 220);
scene.add(new T.HemisphereLight(0xffe0ee, 0x2a0c1c, 0.9));
const sun = new T.DirectionalLight(0xfff0f4, 1.25);
sun.position.set(-14, 34, 16);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 100 });
scene.add(sun);

function canvasTex(cv) {
  const t = new T.CanvasTexture(cv);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ---------- 地板貼圖：紫灰色石磚，粗線分出 10 公尺的格子 ---------- */
function floorTexture() {
  const W = 1024,
    k = W / 40,
    cv = document.createElement('canvas');
  cv.width = cv.height = W;
  const g = cv.getContext('2d');
  g.fillStyle = '#3b2d3d';
  g.fillRect(0, 0, W, W);
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '230,200,230' : '15,5,15'},${Math.random() * 0.08})`;
    g.fillRect(Math.random() * W, Math.random() * W, Math.random() * 7 + 1, Math.random() * 7 + 1);
  }
  // 細磚縫
  g.strokeStyle = 'rgba(20,8,20,.35)';
  g.lineWidth = 2;
  for (let i = 0; i <= 40; i += 2.5) {
    g.beginPath();
    g.moveTo(i * k, 0);
    g.lineTo(i * k, W);
    g.moveTo(0, i * k);
    g.lineTo(W, i * k);
    g.stroke();
  }
  // 10 公尺的大格（影片裡發光的紫線）
  g.strokeStyle = 'rgba(200,120,255,.75)';
  g.lineWidth = 5;
  for (let i = 0; i <= 40; i += 10) {
    g.beginPath();
    g.moveTo(i * k, 0);
    g.lineTo(i * k, W);
    g.moveTo(0, i * k);
    g.lineTo(W, i * k);
    g.stroke();
  }
  // 場中的花紋圈（目標圈附近）
  g.strokeStyle = 'rgba(255,120,170,.25)';
  g.lineWidth = 3;
  [4, 7].forEach((r) => {
    g.beginPath();
    g.arc(W / 2, W / 2, r * k, 0, 7);
    g.stroke();
  });
  return canvasTex(cv);
}
const floorMat = new T.MeshStandardMaterial({
  map: floorTexture(),
  roughness: 0.85,
  metalness: 0.05,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: T.AlwaysStencilFunc,
  stencilZPass: T.ReplaceStencilOp,
});
// 依世界座標設定 UV（貼圖固定覆蓋 -20..20），換形狀時格子位置不變
function worldUV(geo) {
  const pos = geo.attributes.position,
    uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + 20) / 40, 1 - (pos.getZ(i) + 20) / 40);
  uv.needsUpdate = true;
  return geo;
}
const floor = new T.Mesh(new T.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), floorMat);
floor.receiveShadow = true;
floor.renderOrder = -1;
scene.add(floor);
// 場地外：深色的看台地面
const outside = new T.Mesh(
  new T.PlaneGeometry(240, 240).rotateX(-Math.PI / 2),
  new T.MeshStandardMaterial({ color: 0x220a18, roughness: 1 }),
);
outside.position.y = -0.6;
scene.add(outside);
// 場地邊緣的發光線
const edgeMat = new T.LineBasicMaterial({ color: 0xff5aa0, transparent: true, opacity: 0.95 });
let edgeLine = null;

/* ---------- 場地形狀 ---------- */
// shape：'square'（40×40）、'rect'（box 指定範圍）、'round'（半徑 20）
const ARENA = { shape: 'square', x0: -20, x1: 20, z0: -20, z1: 20 };
function setArena(shape, box) {
  ARENA.shape = shape;
  const b = box || { x0: -20, x1: 20, z0: -20, z1: 20 };
  Object.assign(ARENA, b);
  let geo;
  const pts = [];
  if (shape === 'round') {
    geo = new T.CircleGeometry(ROUND_R, 96).rotateX(-Math.PI / 2);
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      pts.push(new T.Vector3(Math.cos(a) * ROUND_R, 0.06, Math.sin(a) * ROUND_R));
    }
  } else {
    const w = b.x1 - b.x0,
      h = b.z1 - b.z0;
    geo = new T.PlaneGeometry(w, h).rotateX(-Math.PI / 2).translate((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
    [
      [b.x0, b.z0],
      [b.x1, b.z0],
      [b.x1, b.z1],
      [b.x0, b.z1],
      [b.x0, b.z0],
    ].forEach(([x, z]) => pts.push(new T.Vector3(x, 0.06, z)));
  }
  floor.geometry.dispose();
  floor.geometry = worldUV(geo);
  if (edgeLine) scene.remove(edgeLine);
  edgeLine = new T.Line(new T.BufferGeometry().setFromPoints(pts), edgeMat);
  edgeLine.renderOrder = 2;
  scene.add(edgeLine);
}
// 把位置限制在場地內（邊緣留 0.5 公尺）
function arenaClamp(p) {
  const M = 0.5;
  if (ARENA.shape === 'round') {
    const d = Math.hypot(p.x, p.z),
      R = ROUND_R - M;
    if (d > R) {
      p.x *= R / d;
      p.z *= R / d;
    }
  } else {
    p.x = Math.min(ARENA.x1 - M, Math.max(ARENA.x0 + M, p.x));
    p.z = Math.min(ARENA.z1 - M, Math.max(ARENA.z0 + M, p.z));
  }
  return p;
}
const inArena = (p) => {
  const q = arenaClamp({ x: p.x, z: p.z });
  return dist(p, q) < 1e-6;
};
// 從場中往方向 a 能走到的最遠距離
function arenaReach(a) {
  if (ARENA.shape === 'round') return ROUND_R - 0.6;
  const d = dirOf(a);
  let k = 1e9;
  if (d.x > 1e-6) k = Math.min(k, (ARENA.x1 - 0.6) / d.x);
  if (d.x < -1e-6) k = Math.min(k, (ARENA.x0 + 0.6) / d.x);
  if (d.z > 1e-6) k = Math.min(k, (ARENA.z1 - 0.6) / d.z);
  if (d.z < -1e-6) k = Math.min(k, (ARENA.z0 + 0.6) / d.z);
  return k;
}
setArena('square');

/* ---------- 場標 ---------- */
function markTex(lbl, col, square) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = col + '55';
  g.strokeStyle = col;
  g.lineWidth = 7;
  if (square) {
    g.fillRect(14, 14, 100, 100);
    g.strokeRect(14, 14, 100, 100);
  } else {
    g.beginPath();
    g.arc(64, 64, 52, 0, 7);
    g.fill();
    g.stroke();
  }
  g.fillStyle = '#fff';
  g.font = '900 64px system-ui,sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(lbl, 64, 68);
  return canvasTex(cv);
}
const wmMeshes = [];
Object.entries(WAYMARKS).forEach(([l, w]) => {
  const m = new T.Mesh(
    new T.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: markTex(l, w.col, w.sq), transparent: true, depthWrite: false }),
  );
  m.position.set(w.x, 0.04, w.z);
  m.renderOrder = 1;
  scene.add(m);
  wmMeshes.push(m);
});

/* ---------- 王：致命美人（紅髮、黑色禮服、蝙蝠翅膀） ---------- */
const boss = new T.Group();
const bossParts = {};
{
  const pivot = new T.Group(); // 傾身用（半場刀時往安全側偏）
  boss.add(pivot);
  bossParts.pivot = pivot;
  const dress = new T.MeshStandardMaterial({ color: 0x1c0d18, roughness: 0.45, metalness: 0.3 });
  const red = new T.MeshStandardMaterial({ color: 0xc8173f, roughness: 0.5, emissive: 0x3a0010 });
  const skin = new T.MeshStandardMaterial({ color: 0xf1d2cf, roughness: 0.6 });
  const skirt = new T.Mesh(new T.ConeGeometry(1.3, 2.4, 20), dress);
  skirt.position.y = 1.2;
  const torso = new T.Mesh(new T.CylinderGeometry(0.42, 0.55, 1.4, 16), dress);
  torso.position.y = 3.0;
  const head = new T.Mesh(new T.SphereGeometry(0.42, 20, 16), skin);
  head.position.y = 4.05;
  const hair = new T.Mesh(new T.ConeGeometry(0.62, 1.7, 16), red);
  hair.position.set(0, 3.6, -0.18);
  hair.rotation.x = Math.PI;
  const horn = new T.Mesh(new T.ConeGeometry(0.1, 0.5, 8), red);
  horn.position.set(0.25, 4.5, 0);
  horn.rotation.z = -0.4;
  const horn2 = horn.clone();
  horn2.position.x = -0.25;
  horn2.rotation.z = 0.4;
  [skirt, torso, head, hair, horn, horn2].forEach((m) => (m.castShadow = true));
  pivot.add(skirt, torso, head, hair, horn, horn2);
  // 蝙蝠翅膀（兩片三角形）
  const wingMat = new T.MeshStandardMaterial({
    color: 0xa0122e,
    roughness: 0.5,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.9,
    emissive: 0x2a0008,
  });
  const mkWing = (s) => {
    const sh = new T.Shape();
    sh.moveTo(0, 0);
    sh.lineTo(s * 2.8, 1.4);
    sh.lineTo(s * 3.2, -0.2);
    sh.lineTo(s * 2.3, -0.6);
    sh.lineTo(s * 1.6, -1.6);
    sh.lineTo(s * 0.9, -0.9);
    sh.lineTo(0, -0.4);
    const w = new T.Mesh(new T.ShapeGeometry(sh), wingMat);
    w.position.set(s * 0.3, 3.4, -0.35);
    w.rotation.y = s * 0.35;
    pivot.add(w);
    return w;
  };
  bossParts.wingR = mkWing(1);
  bossParts.wingL = mkWing(-1);
  // 腳下目標圈
  const tr = new T.Mesh(
    new T.RingGeometry(TARGET_R - 0.3, TARGET_R, 64).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0xff4a6a, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  tr.position.y = 0.06;
  tr.renderOrder = 3;
  boss.add(tr);
  bossParts.ring = tr;
}
scene.add(boss);

// 傾身：往世界方向 dir（單位向量）偏；null 回正
function setLean(dirW) {
  const pv = bossParts.pivot;
  if (!dirW) {
    pv.rotation.set(0, 0, 0);
    pv.position.set(0, 0, 0);
    return;
  }
  const th = boss.rotation.y,
    lx = Math.cos(th) * dirW.x - Math.sin(th) * dirW.z,
    lz = Math.sin(th) * dirW.x + Math.cos(th) * dirW.z;
  pv.rotation.set(lz * 0.4, 0, -lx * 0.4);
  pv.position.set(lx * 2.5, 0, lz * 2.5); // 整個人也飄到那一側，看得比較清楚
}
