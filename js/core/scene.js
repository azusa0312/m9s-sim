/* =====================================================================
 * 場景：渲染器、相機、燈光、會變形的地板（方形／長方形／圓形）、場標、王（致命美人）
 * 地板用同一張石磚貼圖（4×4 格，每格 10 公尺），換形狀時重建幾何並照世界座標對齊貼圖。
 * 地板寫入模板緩衝 1，地面範圍只畫在地板上（見 visuals.js 的 groundMat）。
 * ===================================================================== */

let renderer;
try {
  renderer = new T.WebGLRenderer({ antialias: true, stencil: true, logarithmicDepthBuffer: true });
} catch (e) {
  window.__fatal('無法建立 WebGL，請開啟瀏覽器硬體加速。');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
$('stage').appendChild(renderer.domElement);

const scene = new T.Scene();
scene.background = new T.Color(0x0d0518);
scene.fog = new T.FogExp2(0x0d0518, 0.013);
const camera = new T.PerspectiveCamera(54, innerWidth / innerHeight, 0.1, 220);
scene.add(new T.HemisphereLight(0xd8b0f0, 0x1a0820, 0.7));
const pLight1 = new T.PointLight(0xff80a0, 0.6, 50);
pLight1.position.set(0, 8, 0);
scene.add(pLight1);
const pLight2 = new T.PointLight(0x9060ff, 0.35, 60);
pLight2.position.set(-15, 12, -15);
scene.add(pLight2);
const pLight3 = new T.PointLight(0x9060ff, 0.35, 60);
pLight3.position.set(15, 12, 15);
scene.add(pLight3);
const sun = new T.DirectionalLight(0xffeef4, 1.4);
sun.position.set(-14, 36, 16);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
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

/* ---------- 哥德式石柱迴廊背景 ---------- */
(function buildGothicBg() {
  const pillarMat = new T.MeshStandardMaterial({ color: 0x2a1a28, roughness: 0.85, metalness: 0.1 });
  const archMat = new T.MeshStandardMaterial({ color: 0x231520, roughness: 0.9, metalness: 0.05 });
  const glowMat = new T.MeshBasicMaterial({ color: 0x9040c0, transparent: true, opacity: 0.12, side: T.DoubleSide });
  var N = 14, R = 38, H = 26, pR = 0.55;
  for (var i = 0; i < N; i++) {
    var a = (i / N) * Math.PI * 2;
    var x = Math.cos(a) * R, z = Math.sin(a) * R;
    var pillar = new T.Mesh(new T.CylinderGeometry(pR, pR * 1.15, H, 8), pillarMat);
    pillar.position.set(x, H / 2, z);
    pillar.castShadow = true;
    scene.add(pillar);
    var cap = new T.Mesh(new T.ConeGeometry(pR * 1.6, 2.2, 4), pillarMat);
    cap.position.set(x, H + 1.1, z);
    cap.rotation.y = Math.PI / 4;
    scene.add(cap);
    var base = new T.Mesh(new T.CylinderGeometry(pR * 1.4, pR * 1.7, 1, 8), pillarMat);
    base.position.set(x, 0.5, z);
    scene.add(base);
    if (i % 2 === 0) {
      var beam = new T.Mesh(new T.PlaneGeometry(0.25, H * 1.2), glowMat);
      beam.position.set(x, H * 0.6, z);
      beam.lookAt(0, H * 0.6, 0);
      scene.add(beam);
      var b2 = beam.clone();
      b2.rotation.y += Math.PI / 2;
      scene.add(b2);
    }
    var a2 = ((i + 1) / N) * Math.PI * 2;
    var x2 = Math.cos(a2) * R, z2 = Math.sin(a2) * R;
    var mx = (x + x2) / 2, mz = (z + z2) / 2;
    var span = Math.hypot(x2 - x, z2 - z);
    var lintel = new T.Mesh(new T.BoxGeometry(span, 0.5, 0.7), archMat);
    lintel.position.set(mx, H - 0.25, mz);
    lintel.rotation.y = Math.atan2(z2 - z, x2 - x);
    scene.add(lintel);
    var peak = new T.Mesh(new T.ConeGeometry(0.45, 2.5, 4), archMat);
    peak.position.set(mx, H + 1.25, mz);
    peak.rotation.y = Math.PI / 4;
    scene.add(peak);
  }
  var wallGeo = new T.RingGeometry(R - 1.2, R + 1.2, 64);
  wallGeo.rotateX(-Math.PI / 2);
  var wall = new T.Mesh(wallGeo, new T.MeshStandardMaterial({ color: 0x1a0e18, roughness: 1 }));
  wall.position.y = 0.02;
  scene.add(wall);
})();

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

/* ---------- 王：致命美人（擬人版 · 哥德吸血鬼女王） ---------- */
const boss = new T.Group();
const bossParts = {};
{
  const pivot = new T.Group(); // 傾身用（半場刀時往安全側偏）
  boss.add(pivot);
  bossParts.pivot = pivot;
  // ---- 材質 ----
  const dm = new T.MeshStandardMaterial({ color: 0x1c0d18, roughness: 0.4, metalness: 0.35, emissive: 0x0a0008, emissiveIntensity: 0.3 });
  const rm = new T.MeshStandardMaterial({ color: 0xc8173f, roughness: 0.45, emissive: 0x4a0015, emissiveIntensity: 0.4 });
  const sm = new T.MeshStandardMaterial({ color: 0xf1d2cf, roughness: 0.55 });
  const am = new T.MeshStandardMaterial({ color: 0x2a1025, roughness: 0.3, metalness: 0.6, emissive: 0x1a0510, emissiveIntensity: 0.3 });
  const gm = new T.MeshStandardMaterial({ color: 0x180a14, roughness: 0.5, metalness: 0.3 });
  const gemMat = new T.MeshStandardMaterial({ color: 0xff2050, emissive: 0xff1040, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.8 });
  // ---- 臉部 Canvas 貼圖 ----
  const faceTex = (function () {
    const S = 256, cv = document.createElement('canvas'), g = cv.getContext('2d');
    cv.width = cv.height = S;
    g.fillStyle = '#f1d2cf'; g.fillRect(0, 0, S, S);
    // 頂部髮色漸層
    g.fillStyle = '#c8173f'; g.fillRect(0, 0, S, 70);
    const hGrad = g.createLinearGradient(0, 62, 0, 92);
    hGrad.addColorStop(0, '#c8173f'); hGrad.addColorStop(1, 'rgba(200,23,63,0)');
    g.fillStyle = hGrad; g.fillRect(0, 62, S, 30);
    // 腮紅
    [[105, 110], [151, 110]].forEach(function (p) {
      const gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], 22);
      gr.addColorStop(0, 'rgba(210,90,100,0.35)'); gr.addColorStop(1, 'rgba(210,90,100,0)');
      g.fillStyle = gr; g.fillRect(p[0] - 25, p[1] - 25, 50, 50);
    });
    // 眼睛（左右）
    [[-1], [1]].forEach(function (side) {
      const ex = 128 + side[0] * 20, ey = 102;
      g.save(); g.translate(ex, ey); g.scale(side[0], 1);
      // 眼白
      g.beginPath(); g.moveTo(-11, 0);
      g.quadraticCurveTo(-5, -7, 4, -6); g.quadraticCurveTo(12, -4, 12, 0);
      g.quadraticCurveTo(9, 5, 2, 6); g.quadraticCurveTo(-7, 5, -11, 0); g.closePath();
      g.fillStyle = '#f4f2f0'; g.fill(); g.save(); g.clip();
      // 虹膜
      g.fillStyle = '#b01030'; g.beginPath(); g.arc(1, 0, 5.5, 0, Math.PI * 2); g.fill();
      // 豎瞳
      g.fillStyle = '#12040a'; g.beginPath(); g.ellipse(1, 0, 1.8, 4.5, 0, 0, Math.PI * 2); g.fill();
      // 高光
      g.fillStyle = '#fff'; g.beginPath(); g.arc(3.5, -2.5, 2, 0, Math.PI * 2); g.fill();
      g.restore();
      // 眼線
      g.strokeStyle = '#1a0510'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(-12, 0);
      g.quadraticCurveTo(-5, -8, 5, -7); g.quadraticCurveTo(13, -5, 13, 0); g.stroke();
      g.restore();
    });
    // 眉毛
    g.strokeStyle = '#4a1520'; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(97, 90); g.quadraticCurveTo(108, 85, 120, 88); g.stroke();
    g.beginPath(); g.moveTo(159, 90); g.quadraticCurveTo(148, 85, 136, 88); g.stroke();
    // 鼻子
    g.strokeStyle = 'rgba(120,60,80,0.25)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(127, 106); g.lineTo(125, 114); g.stroke();
    g.beginPath(); g.moveTo(129, 106); g.lineTo(131, 114); g.stroke();
    // 嘴唇
    g.fillStyle = '#903040'; g.beginPath(); g.moveTo(119, 122);
    g.quadraticCurveTo(128, 117, 137, 122); g.quadraticCurveTo(128, 127, 119, 122); g.fill();
    g.fillStyle = '#7a2838'; g.beginPath(); g.moveTo(119, 122);
    g.quadraticCurveTo(128, 129, 137, 122); g.quadraticCurveTo(128, 125, 119, 122); g.fill();
    return canvasTex(cv);
  })();
  const fm = new T.MeshStandardMaterial({ map: faceTex, roughness: 0.5, metalness: 0.05 });
  // ---- 裙擺（哥德風長裙 · LatheGeometry）----
  const dp = [
    new T.Vector2(0.02, 0.15), new T.Vector2(1.3, 0.25), new T.Vector2(1.15, 0.6),
    new T.Vector2(0.85, 1.1), new T.Vector2(0.6, 1.6), new T.Vector2(0.42, 2.1),
    new T.Vector2(0.36, 2.45),
  ];
  const dressMesh = new T.Mesh(new T.LatheGeometry(dp, 16), dm);
  // 裙擺裝飾邊
  const hemRing = new T.Mesh(new T.TorusGeometry(1.3, 0.04, 4, 24), am);
  hemRing.position.y = 0.25; hemRing.rotation.x = Math.PI / 2;
  // ---- 上身（收腰 · LatheGeometry）----
  const bp = [
    new T.Vector2(0.37, 2.44), new T.Vector2(0.44, 2.75), new T.Vector2(0.46, 3.0),
    new T.Vector2(0.42, 3.2), new T.Vector2(0.32, 3.4), new T.Vector2(0.19, 3.58),
  ];
  const bodiceMesh = new T.Mesh(new T.LatheGeometry(bp, 16), dm);
  // 胸甲裝飾
  const chestPlate = new T.Mesh(new T.BoxGeometry(0.4, 0.35, 0.08), am);
  chestPlate.position.set(0, 2.9, 0.38);
  const chestGem = new T.Mesh(new T.OctahedronGeometry(0.06), gemMat);
  chestGem.position.set(0, 2.95, 0.44);
  // ---- 腰帶 ----
  const belt = new T.Mesh(new T.TorusGeometry(0.38, 0.055, 6, 16), am);
  belt.position.y = 2.47; belt.rotation.x = Math.PI / 2;
  const beltGem = new T.Mesh(new T.OctahedronGeometry(0.08), gemMat);
  beltGem.position.set(0, 2.47, 0.38);
  // ---- 領口（高領）----
  const collar = new T.Mesh(new T.CylinderGeometry(0.22, 0.34, 0.2, 10), am);
  collar.position.y = 3.58;
  const collarBack = new T.Mesh(new T.BoxGeometry(0.5, 0.55, 0.06), am);
  collarBack.position.set(0, 3.78, -0.2); collarBack.rotation.x = 0.2;
  // ---- 頸部 ----
  const neck = new T.Mesh(new T.CylinderGeometry(0.11, 0.15, 0.3, 8), sm);
  neck.position.y = 3.76;
  // ---- 頭部（帶臉部貼圖）----
  const headMesh = new T.Mesh(new T.SphereGeometry(0.36, 20, 14), fm);
  headMesh.position.y = 4.12; headMesh.rotation.y = -Math.PI / 2;
  // 耳朵
  const earL = new T.Mesh(new T.SphereGeometry(0.07, 6, 4), sm);
  earL.position.set(-0.34, 4.1, 0); earL.scale.set(0.5, 1, 0.8);
  const earR = earL.clone(); earR.position.x = 0.34;
  // 眼睛光暈（遠距離可見）
  const eGlow = new T.MeshStandardMaterial({ color: 0xff1030, emissive: 0xff2040, emissiveIntensity: 1.5, roughness: 0.1 });
  const eyeL = new T.Mesh(new T.SphereGeometry(0.04, 6, 4), eGlow);
  eyeL.position.set(-0.12, 4.13, 0.3);
  const eyeR = eyeL.clone(); eyeR.position.x = 0.12;
  // ---- 頭髮 ----
  const hairMain = new T.Mesh(new T.ConeGeometry(0.5, 2.0, 6), rm);
  hairMain.position.set(0, 3.5, -0.12); hairMain.rotation.x = Math.PI;
  const hairTip = new T.Mesh(new T.ConeGeometry(0.22, 1.0, 5), rm);
  hairTip.position.set(0, 2.8, -0.25); hairTip.rotation.x = Math.PI + 0.25;
  const hairTip2 = new T.Mesh(new T.ConeGeometry(0.15, 0.7, 4), rm);
  hairTip2.position.set(0.15, 2.5, -0.3); hairTip2.rotation.set(Math.PI + 0.3, 0.2, 0);
  // 瀏海
  const bangL = new T.Mesh(new T.ConeGeometry(0.1, 0.55, 4), rm);
  bangL.position.set(-0.18, 3.95, 0.25); bangL.rotation.set(Math.PI + 0.3, 0, 0.2);
  const bangR = bangL.clone(); bangR.position.x = 0.18; bangR.rotation.z = -0.2;
  // 垂髮
  const sideL = new T.Mesh(new T.ConeGeometry(0.1, 1.1, 4), rm);
  sideL.position.set(-0.34, 3.6, 0.05); sideL.rotation.set(Math.PI, 0, -0.12);
  const sideR = sideL.clone(); sideR.position.x = 0.34; sideR.rotation.z = 0.12;
  // ---- 角 ----
  const hornL = new T.Mesh(new T.ConeGeometry(0.09, 0.75, 4), rm);
  hornL.position.set(-0.26, 4.6, 0); hornL.rotation.set(-0.15, 0, 0.5);
  const hornR = hornL.clone(); hornR.position.x = 0.26; hornR.rotation.z = -0.5;
  // 額頭寶石
  const crown = new T.Mesh(new T.OctahedronGeometry(0.13), gemMat);
  crown.position.set(0, 4.55, 0.07);
  // ---- 肩甲 ----
  const shL = new T.Mesh(new T.OctahedronGeometry(0.32), am);
  shL.position.set(-0.52, 3.42, 0); shL.scale.set(1.2, 0.5, 0.75);
  const shR = shL.clone(); shR.position.x = 0.52;
  // ---- 手臂 ----
  const uaL = new T.Mesh(new T.CylinderGeometry(0.085, 0.1, 0.65, 6), sm);
  uaL.position.set(-0.58, 3.0, 0); uaL.rotation.z = 0.15;
  const uaR = uaL.clone(); uaR.position.x = 0.58; uaR.rotation.z = -0.15;
  const faL = new T.Mesh(new T.CylinderGeometry(0.065, 0.09, 0.6, 6), gm);
  faL.position.set(-0.63, 2.4, 0); faL.rotation.z = 0.08;
  const faR = faL.clone(); faR.position.x = 0.63; faR.rotation.z = -0.08;
  // 手指爪
  const hndL = new T.Mesh(new T.SphereGeometry(0.065, 6, 4), sm);
  hndL.position.set(-0.65, 2.07, 0);
  const hndR = hndL.clone(); hndR.position.x = 0.65;
  const clawMat = new T.MeshStandardMaterial({ color: 0x2a0818, roughness: 0.3, metalness: 0.5 });
  const mkClaws = function (cx) {
    const cg = new T.Group();
    for (let i = -1; i <= 1; i++) {
      const c = new T.Mesh(new T.ConeGeometry(0.015, 0.12, 3), clawMat);
      c.position.set(cx + i * 0.03, 1.98, 0.03); c.rotation.x = 0.5;
      cg.add(c);
    }
    return cg;
  };
  const clawL = mkClaws(-0.65), clawR = mkClaws(0.65);
  // ---- 蝙蝠翅膀（強化版）----
  const wingMat = new T.MeshStandardMaterial({
    color: 0xa0122e, roughness: 0.45, side: T.DoubleSide,
    transparent: true, opacity: 0.9, emissive: 0x3a0010, emissiveIntensity: 0.4,
  });
  const boneMat = new T.MeshStandardMaterial({ color: 0x3a0818, roughness: 0.5 });
  const mkWing = function (s) {
    const sh = new T.Shape();
    sh.moveTo(0, 0);
    sh.lineTo(s * 1.2, 0.8); sh.lineTo(s * 2.5, 1.8); sh.lineTo(s * 3.4, 1.2);
    sh.lineTo(s * 3.8, -0.1); sh.lineTo(s * 3.0, -0.4); sh.lineTo(s * 2.4, -1.4);
    sh.lineTo(s * 1.8, -0.5); sh.lineTo(s * 1.2, -1.8); sh.lineTo(s * 0.7, -0.7);
    sh.lineTo(0, -0.5);
    const w = new T.Mesh(new T.ShapeGeometry(sh), wingMat);
    w.position.set(s * 0.3, 3.5, -0.4); w.rotation.y = s * 0.3;
    const b1 = new T.Mesh(new T.CylinderGeometry(0.04, 0.02, 3.2, 4), boneMat);
    b1.position.set(s * 1.7, 0.7, 0.05); b1.rotation.z = s * -0.4; w.add(b1);
    const b2 = new T.Mesh(new T.CylinderGeometry(0.04, 0.02, 2.5, 4), boneMat);
    b2.position.set(s * 1.3, -0.6, 0.05); b2.rotation.z = s * 0.3; w.add(b2);
    const b3 = new T.Mesh(new T.CylinderGeometry(0.03, 0.015, 2.0, 4), boneMat);
    b3.position.set(s * 0.5, -0.3, 0.05); b3.rotation.z = s * 0.6; w.add(b3);
    pivot.add(w);
    return w;
  };
  bossParts.wingR = mkWing(1);
  bossParts.wingL = mkWing(-1);
  // ---- 組裝 ----
  const parts = [
    dressMesh, hemRing, bodiceMesh, chestPlate, chestGem, belt, beltGem,
    collar, collarBack, neck, headMesh, earL, earR, eyeL, eyeR,
    hairMain, hairTip, hairTip2, bangL, bangR, sideL, sideR,
    hornL, hornR, crown, shL, shR,
    uaL, uaR, faL, faR, hndL, hndR, clawL, clawR,
  ];
  parts.forEach(function (m) { m.castShadow = true; });
  pivot.add.apply(pivot, parts);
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
