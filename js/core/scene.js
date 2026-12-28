/* =====================================================================
 * 場景：渲染器、相機、燈光、哥德鬥技場背景、會變形的地板（方形／長方形／圓形）、場標、王（致命美人）
 * 地板用同一張石磚貼圖（4×4 格，每格 10 公尺），換形狀時重建幾何並照世界座標對齊貼圖。
 * 地板寫入模板緩衝 1，地面範圍只畫在地板上（見 visuals.js 的 groundMat）。
 * 地板底下有一層固定的擂台底座：地板被拆掉（長條）或變圓時，露出來的就是底座的鐵格柵。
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
renderer.toneMappingExposure = 1.05;
$('stage').appendChild(renderer.domElement);

const scene = new T.Scene();
scene.background = new T.Color(0x1a0a20);
scene.fog = new T.FogExp2(0x1a0a20, 0.0065);
const camera = new T.PerspectiveCamera(54, innerWidth / innerHeight, 0.5, 400);

/* ---------- 燈光：冷白頂光＋紫色環境光＋兩側紅、紫補光 ---------- */
scene.add(new T.HemisphereLight(0xcdbcf0, 0x2a1020, 0.75));
const sun = new T.DirectionalLight(0xfff0ea, 1.5);
sun.position.set(-16, 38, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 100 });
scene.add(sun);
[
  [0xff5a80, 24, 14, -20],
  [0x8a6aff, -24, 14, -12],
].forEach(([color, x, y, z]) => {
  const l = new T.DirectionalLight(color, 0.45);
  l.position.set(x, y, z);
  scene.add(l);
});

function canvasTex(cv) {
  const t = new T.CanvasTexture(cv);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function makeCanvas(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'));
  return canvasTex(cv);
}

// 固定亂數：每次開啟場景長得一樣
let sceneSeed = 9;
const srnd = (a = 1, b) => {
  sceneSeed = (sceneSeed * 16807) % 2147483647;
  const v = sceneSeed / 2147483647;
  return b === undefined ? v * a : a + v * (b - a);
};

/* ---------- 天空：暗紫漸層、星點、血月 ---------- */
{
  const map = makeCanvas(2048, 1024, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 1024);
    [
      [0, '#0b0618'],
      [0.3, '#241038'],
      [0.46, '#5a1c4a'],
      [0.52, '#2a0f26'],
      [1, '#10060f'],
    ].forEach(([k, c]) => grad.addColorStop(k, c));
    g.fillStyle = grad;
    g.fillRect(0, 0, 2048, 1024);
    for (let i = 0; i < 420; i++) {
      g.fillStyle = `rgba(255,225,245,${srnd(0.15, 0.8)})`;
      g.beginPath();
      g.arc(srnd(2048), srnd(400), srnd(0.5, 1.6), 0, 7);
      g.fill();
    }
  });
  scene.add(
    new T.Mesh(
      new T.SphereGeometry(300, 40, 24),
      new T.MeshBasicMaterial({ map, side: T.BackSide, fog: false, toneMapped: false }),
    ),
  );
  const moon = makeCanvas(512, 512, (g) => {
    const halo = g.createRadialGradient(256, 256, 120, 256, 256, 256);
    halo.addColorStop(0, 'rgba(255,70,100,.55)');
    halo.addColorStop(1, 'rgba(255,40,90,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, 512, 512);
    g.beginPath();
    g.arc(256, 256, 130, 0, 7);
    g.clip();
    const disc = g.createRadialGradient(215, 210, 10, 256, 256, 140);
    disc.addColorStop(0, '#ffc2b8');
    disc.addColorStop(0.6, '#e8566a');
    disc.addColorStop(1, '#8c1f3c');
    g.fillStyle = disc;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(110,15,45,${srnd(0.08, 0.22)})`;
      g.beginPath();
      g.arc(srnd(130, 380), srnd(130, 380), srnd(6, 34), 0, 7);
      g.fill();
    }
  });
  const m = new T.Sprite(
    new T.SpriteMaterial({ map: moon, transparent: true, depthWrite: false, fog: false, toneMapped: false }),
  );
  m.position.set(-55, 78, -230);
  m.scale.setScalar(95);
  scene.add(m);
}

/* ---------- 鬥技場：階梯看台、觀眾螢光棒、尖拱彩窗、石柱、吊燈 ----------
 * 都放在離場中 34 公尺以外，看台低於鏡頭，轉視角時不會擋到場地。 */
{
  const stone = [0x35243a, 0x2c1e32, 0x3d2a42].map((c) => new T.MeshStandardMaterial({ color: c, roughness: 0.95 }));
  const GROUND = -7;
  const pit = new T.Mesh(
    new T.CircleGeometry(140, 64).rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0x1c1020, roughness: 1 }),
  );
  pit.position.y = GROUND;
  scene.add(pit);

  // 看台：8 階，由內往外越來越高
  const ROWS = 8,
    IN = 35,
    STEP = 2.6,
    rise = (i) => -5.4 + i * 0.95;
  for (let i = 0; i < ROWS; i++) {
    const r = IN + i * STEP;
    const top = new T.Mesh(new T.RingGeometry(r, r + STEP, 80).rotateX(-Math.PI / 2), stone[i % 2]);
    top.position.y = rise(i);
    const h = i ? 0.95 : rise(0) - GROUND;
    const front = new T.Mesh(new T.CylinderGeometry(r, r, h, 80, 1, true), stone[2]);
    front.material.side = T.DoubleSide;
    front.position.y = rise(i) - h / 2;
    scene.add(top, front);
  }
  // 觀眾：黑影＋一點螢光（全部用 InstancedMesh，只多兩次繪製）
  const COUNT = 1500,
    o = new T.Object3D(),
    c = new T.Color();
  const folk = new T.InstancedMesh(
    new T.LatheGeometry(
      [[0.34, -0.75], [0.42, 0.2], [0.36, 0.4], [0.12, 0.48], [0.22, 0.62], [0.22, 0.8], [0, 0.95]].map(
        ([x, y]) => new T.Vector2(x, y),
      ),
      7,
    ),
    new T.MeshStandardMaterial({ color: 0x24162c, roughness: 1 }),
    COUNT,
  );
  const sticks = new T.InstancedMesh(
    new T.BoxGeometry(0.09, 0.55, 0.09),
    new T.MeshBasicMaterial({ color: 0xffffff }),
    COUNT,
  );
  const neon = [0xff4a90, 0xb060ff, 0xff3a4a, 0x7a7aff];
  for (let i = 0; i < COUNT; i++) {
    const row = i % ROWS,
      r = IN + (row + 0.55) * STEP,
      a = srnd(Math.PI * 2),
      s = srnd(0.8, 1.15);
    o.position.set(Math.sin(a) * r, rise(row) + 0.7 * s, Math.cos(a) * r);
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(s);
    o.updateMatrix();
    folk.setMatrixAt(i, o.matrix);
    o.position.set(Math.sin(a + 0.012) * (r - 0.3), rise(row) + srnd(1.7, 2.2), Math.cos(a + 0.012) * (r - 0.3));
    o.rotation.set(srnd(-0.5, 0.5), 0, srnd(-0.6, 0.6));
    o.scale.setScalar(srnd() < 0.55 ? 1 : 0.001);
    o.updateMatrix();
    sticks.setMatrixAt(i, o.matrix);
    sticks.setColorAt(i, c.setHex(neon[Math.floor(srnd(4))]).multiplyScalar(srnd(0.45, 0.9)));
  }
  // 預設的外框只算單一個體，會被誤判成在畫面外
  folk.frustumCulled = sticks.frustumCulled = false;
  scene.add(folk, sticks);

  // 尖拱彩窗的外牆
  const windowTex = makeCanvas(256, 512, (g) => {
    g.fillStyle = '#2a1a2e';
    g.fillRect(0, 0, 256, 512);
    const arch = (x0, x1, y0, y1) => {
      const mid = (x0 + x1) / 2,
        sh = y0 + (x1 - x0) * 0.8;
      g.beginPath();
      g.moveTo(x0, y1);
      g.lineTo(x0, sh);
      g.quadraticCurveTo(x0, y0 + 20, mid, y0);
      g.quadraticCurveTo(x1, y0 + 20, x1, sh);
      g.lineTo(x1, y1);
      g.closePath();
    };
    arch(44, 212, 40, 440);
    g.fillStyle = '#120914';
    g.fill();
    g.save();
    arch(56, 200, 60, 428);
    g.clip();
    const glass = ['#b3204a', '#7a2aa8', '#d0406a', '#4c2a9a', '#8c1838'];
    for (let y = 50; y < 440; y += 36)
      for (let x = 56; x < 200; x += 36) {
        g.fillStyle = glass[Math.floor(srnd(glass.length))];
        g.beginPath();
        g.moveTo(x + 18, y);
        g.lineTo(x + 36, y + 18);
        g.lineTo(x + 18, y + 36);
        g.lineTo(x, y + 18);
        g.fill();
        g.fillStyle = glass[Math.floor(srnd(glass.length))];
        g.fillRect(x + 27, y + 27, 18, 18);
      }
    const glow = g.createLinearGradient(0, 60, 0, 428);
    glow.addColorStop(0, 'rgba(255,190,220,.35)');
    glow.addColorStop(1, 'rgba(10,0,20,.55)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 256, 512);
    g.restore();
    g.strokeStyle = '#1a0e1c';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(128, 50);
    g.lineTo(128, 430);
    g.moveTo(56, 200);
    g.lineTo(200, 200);
    g.moveTo(56, 320);
    g.lineTo(200, 320);
    g.stroke();
  });
  const N = 20,
    WALL_R = IN + ROWS * STEP + 2,
    WALL_H = 26,
    width = 2 * WALL_R * Math.tan(Math.PI / N);
  const wallMat = new T.MeshStandardMaterial({
    map: windowTex, emissiveMap: windowTex, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 1,
  });
  const wallGeo = new T.PlaneGeometry(width, WALL_H);
  const shaft = new T.CylinderGeometry(0.9, 1.1, WALL_H + 3, 8);
  const block = new T.BoxGeometry(3, 1.6, 3);
  const spire = new T.ConeGeometry(1.7, 7, 4);
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI * 2,
      b = (i / N) * Math.PI * 2,
      y = rise(ROWS - 1);
    const wall = new T.Mesh(wallGeo, wallMat);
    wall.position.set(Math.sin(a) * WALL_R, y + WALL_H / 2, Math.cos(a) * WALL_R);
    wall.lookAt(0, wall.position.y, 0);
    scene.add(wall);
    const pr = WALL_R / Math.cos(Math.PI / N) - 0.6;
    [
      [shaft, (WALL_H + 3) / 2],
      [block, 0.8],
      [block, WALL_H + 3],
      [spire, WALL_H + 7.2],
    ].forEach(([geo, dy]) => {
      const m = new T.Mesh(geo, stone[2]);
      m.position.set(Math.sin(b) * pr, y + dy, Math.cos(b) * pr);
      m.rotation.y = geo === spire ? b + Math.PI / 4 : b;
      scene.add(m);
    });
  }
}

/* ---------- 擂台底座：鐵格柵（地板拆掉才看得到）、石造側面、四角燈柱 ---------- */
const BASE_Y = -1.5;
{
  const HALF = 23;
  const grate = makeCanvas(1024, 1024, (g) => {
    g.fillStyle = '#120b14';
    g.fillRect(0, 0, 1024, 1024);
    const k = 1024 / (HALF * 2);
    g.lineWidth = 5;
    for (let i = 0; i <= HALF * 2; i += 1) {
      g.strokeStyle = i % 5 === 3 ? '#2c2030' : '#1d1320';
      g.beginPath();
      g.moveTo(i * k, 0);
      g.lineTo(i * k, 1024);
      g.moveTo(0, i * k);
      g.lineTo(1024, i * k);
      g.stroke();
    }
    const heat = g.createRadialGradient(512, 512, 60, 512, 512, 720);
    heat.addColorStop(0, 'rgba(150,20,60,.10)');
    heat.addColorStop(1, 'rgba(150,20,60,.20)');
    g.fillStyle = heat;
    g.fillRect(0, 0, 1024, 1024);
  });
  const deck = new T.Mesh(
    new T.PlaneGeometry(HALF * 2, HALF * 2).rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial({ map: grate, roughness: 0.7, metalness: 0.3 }),
  );
  deck.position.y = BASE_Y;
  deck.receiveShadow = true;
  const body = new T.Mesh(
    new T.BoxGeometry(HALF * 2 + 1, 5.4, HALF * 2 + 1),
    new T.MeshStandardMaterial({ color: 0x33233a, roughness: 0.9 }),
  );
  body.position.y = BASE_Y - 0.05 - 2.7;
  scene.add(deck, body);
  // 底座邊緣的矮石欄＋霓虹燈條；高度低於地板，不會被當成可以走的範圍
  const curb = new T.MeshStandardMaterial({ color: 0x4a3650, roughness: 0.85 });
  const tube = new T.MeshBasicMaterial({ color: 0xc03a78 });
  for (let i = 0; i < 4; i++) {
    const side = new T.Group();
    const rail = new T.Mesh(new T.BoxGeometry(HALF * 2 + 1.6, 1, 1.2), curb);
    rail.position.set(0, BASE_Y + 0.4, HALF);
    rail.receiveShadow = true;
    const light = new T.Mesh(new T.BoxGeometry(HALF * 2, 0.14, 0.14), tube);
    light.position.set(0, BASE_Y + 0.75, HALF + 0.65);
    side.add(rail, light);
    side.rotation.y = (i * Math.PI) / 2;
    scene.add(side);
  }
  const post = new T.CylinderGeometry(0.55, 0.8, 4, 6);
  const flame = new T.OctahedronGeometry(0.62);
  const flameMat = new T.MeshBasicMaterial({ color: 0xff6a9a });
  [-1, 1].forEach((sx) =>
    [-1, 1].forEach((sz) => {
      const p = new T.Mesh(post, curb);
      p.position.set(sx * HALF, BASE_Y + 2, sz * HALF);
      p.castShadow = true;
      const f = new T.Mesh(flame, flameMat);
      f.position.set(sx * HALF, BASE_Y + 4.7, sz * HALF);
      f.scale.y = 1.5;
      scene.add(p, f);
    }),
  );
}

/* ---------- 地板貼圖：暗灰紫石磚＋裂紋，發光紫線分出 10 公尺的格子 ----------
 * 底色刻意壓暗、壓灰，紅／粉紅／黃色的預兆才跳得出來。 */
function floorTexture() {
  const W = 2048,
    k = W / 40;
  return makeCanvas(W, W, (g) => {
    g.fillStyle = '#40364a';
    g.fillRect(0, 0, W, W);
    // 每塊 2.5 公尺的石磚：深淺不同、左上亮右下暗的倒角
    const S = 2.5 * k,
      tones = ['#443a4e', '#3d3347', '#483e53', '#393043', '#41374b'];
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 16; j++) {
        const x = i * S,
          y = j * S;
        g.fillStyle = tones[Math.floor(srnd(tones.length))];
        g.fillRect(x, y, S, S);
        g.fillStyle = 'rgba(225,205,240,.13)';
        g.fillRect(x + 3, y + 3, S - 6, 4);
        g.fillRect(x + 3, y + 3, 4, S - 6);
        g.fillStyle = 'rgba(8,2,12,.32)';
        g.fillRect(x + 3, y + S - 8, S - 6, 5);
        g.fillRect(x + S - 8, y + 3, 5, S - 6);
        g.strokeStyle = 'rgba(14,6,18,.8)';
        g.lineWidth = 4;
        g.strokeRect(x, y, S, S);
      }
    // 污漬與磨損
    for (let i = 0; i < 170; i++) {
      const x = srnd(W),
        y = srnd(W),
        r = srnd(40, 190),
        rg = g.createRadialGradient(x, y, 0, x, y, r);
      const rgb = srnd() < 0.5 ? '120,104,132' : '14,6,20';
      rg.addColorStop(0, `rgba(${rgb},${srnd(0.06, 0.2)})`);
      rg.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = rg;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = `rgba(${srnd() < 0.5 ? '205,190,220' : '10,4,14'},${srnd(0.05, 0.22)})`;
      g.fillRect(srnd(W), srnd(W), srnd(1, 4), srnd(1, 4));
    }
    // 裂紋：從隨機點曲折延伸
    for (let i = 0; i < 60; i++) {
      let x = srnd(W),
        y = srnd(W),
        a = srnd(Math.PI * 2);
      g.strokeStyle = `rgba(12,4,16,${srnd(0.4, 0.75)})`;
      g.lineWidth = srnd(1.5, 3.5);
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 7; s++) {
        a += srnd(-0.7, 0.7);
        x += Math.cos(a) * srnd(10, 32);
        y += Math.sin(a) * srnd(10, 32);
        g.lineTo(x, y);
      }
      g.stroke();
    }
    // 10 公尺的大格：外層光暈＋中間亮線
    [
      ['rgba(170,90,235,.14)', 26],
      ['rgba(180,105,240,.30)', 11],
      ['rgba(222,180,255,.85)', 4],
    ].forEach(([style, width]) => {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.beginPath();
      for (let i = 0; i <= 40; i += 10) {
        g.moveTo(i * k, 0);
        g.lineTo(i * k, W);
        g.moveTo(0, i * k);
        g.lineTo(W, i * k);
      }
      g.stroke();
    });
    // 場中的蝙蝠紋章（很淡，不和預兆混淆）；外圈半徑 7 剛好穿過場標
    g.save();
    g.translate(W / 2, W / 2);
    g.strokeStyle = 'rgba(255,150,195,.26)';
    g.lineWidth = 4;
    [3.2, 6.8, 7.2].forEach((r) => {
      g.beginPath();
      g.arc(0, 0, r * k, 0, 7);
      g.stroke();
    });
    g.fillStyle = 'rgba(12,2,16,.42)';
    g.scale(k * 2.8, k * 2.8);
    g.beginPath();
    g.moveTo(0, -0.16);
    [1, -1].forEach((s) => {
      const pts = [
        [0.07, -0.32], [0.14, -0.12], [0.42, -0.3], [0.98, -0.22], [0.8, 0.22],
        [0.58, 0.08], [0.42, 0.3], [0.24, 0.12], [0, 0.46],
      ];
      (s > 0 ? pts : pts.slice(0, -1).reverse()).forEach(([x, y]) => g.lineTo(x * s, y));
    });
    g.closePath();
    g.fill();
    g.restore();
  });
}
const floorMap = floorTexture();
const floorMat = new T.MeshStandardMaterial({
  color: 0xc4bcc8, // 再壓暗一點，預兆更清楚
  map: floorMap,
  bumpMap: floorMap,
  bumpScale: 0.04,
  roughness: 0.82,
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

/* ---------- 場地邊緣：石板側面、亮線、往內的光暈、往上的光幕 ---------- */
// 光幕漸層：下亮上淡（場標光柱共用）
const beamTex = makeCanvas(4, 128, (g) => {
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,.75)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
});
const glowMat = (color, opacity, extra = {}) =>
  new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: T.DoubleSide, ...extra });
const EDGE = {
  side: new T.MeshStandardMaterial({ color: 0x5a4664, roughness: 0.9, side: T.DoubleSide }),
  line: glowMat(0xffd0e4, 0.95),
  halo: glowMat(0xff5aa0, 0.15),
  curtain: glowMat(0xff5aa0, 0.3, { map: beamTex, blending: T.AdditiveBlending }),
};
let edge = null;
const wmGroups = []; // 場標（換場地形狀時要顯示／隱藏）
// 沿著外框（pts：[x, z] 依序一圈）拉出一條帶子；at0／at1 回傳兩側的頂點座標
function edgeBand(pts, at0, at1, mat, order) {
  const pos = [],
    uv = [],
    idx = [];
  pts.forEach((p, i) => {
    pos.push(...at0(p), ...at1(p));
    uv.push(i, 0, i, 1);
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new T.Mesh(geo, mat);
  m.renderOrder = order;
  edge.add(m);
}

/* ---------- 場地形狀 ---------- */
// shape：'square'（40×40）、'rect'（box 指定範圍）、'round'（半徑 20）
const ARENA = { shape: 'square', x0: -20, x1: 20, z0: -20, z1: 20 };
function setArena(shape, box) {
  ARENA.shape = shape;
  const b = box || { x0: -20, x1: 20, z0: -20, z1: 20 };
  Object.assign(ARENA, b);
  let geo, pts;
  const cx = (b.x0 + b.x1) / 2,
    cz = (b.z0 + b.z1) / 2,
    w = b.x1 - b.x0,
    h = b.z1 - b.z0;
  if (shape === 'round') {
    geo = new T.CircleGeometry(ROUND_R, 128).rotateX(-Math.PI / 2);
    pts = Array.from({ length: 129 }, (_, i) => {
      const a = (i / 128) * Math.PI * 2;
      return [Math.cos(a) * ROUND_R, Math.sin(a) * ROUND_R];
    });
  } else {
    geo = new T.PlaneGeometry(w, h).rotateX(-Math.PI / 2).translate(cx, 0, cz);
    pts = [
      [b.x0, b.z0],
      [b.x1, b.z0],
      [b.x1, b.z1],
      [b.x0, b.z1],
      [b.x0, b.z0],
    ];
  }
  floor.geometry.dispose();
  floor.geometry = worldUV(geo);

  if (edge) {
    scene.remove(edge);
    edge.children.forEach((m) => m.geometry.dispose());
  }
  edge = new T.Group();
  scene.add(edge);
  // 外框往內縮 d 公尺（負數＝往外）
  const inset = (d, y) =>
    shape === 'round'
      ? ([x, z]) => [x * (1 - d / ROUND_R), y, z * (1 - d / ROUND_R)]
      : ([x, z]) => [x - Math.sign(x - cx) * d, y, z - Math.sign(z - cz) * d];
  edgeBand(pts, inset(0, BASE_Y), inset(0, 0), EDGE.side, 0);
  edgeBand(pts, inset(0.95, 0.03), inset(0.12, 0.03), EDGE.halo, 2);
  edgeBand(pts, inset(0.14, 0.05), inset(-0.08, 0.05), EDGE.line, 2);
  edgeBand(pts, inset(0, 0.02), inset(0, 1.1), EDGE.curtain, 2);
  // 場標所在的地板被拆掉時一起收起來，不要浮在半空
  wmGroups.forEach((g) => (g.visible = inArena(g.position)));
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

/* ---------- 飄浮的紅紫火星 ---------- */
const embers = (() => {
  const n = 420,
    pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([srnd(-34, 34), srnd(-3, 16), srnd(-34, 34)], i * 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  const pts = new T.Points(
    geo,
    new T.PointsMaterial({ color: 0xff7ab0, size: 0.1, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
})();
function updateScene(dt) {
  const p = embers.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + dt * (0.35 + (i % 5) * 0.12);
    p.setY(i, y > 16 ? y - 19 : y);
  }
  p.needsUpdate = true;
}

/* ---------- 場標：地面圖樣＋光柱＋浮空字牌 ---------- */
function markTex(lbl, col, square, ground) {
  return makeCanvas(256, 256, (g) => {
    const shape = (r) => {
      g.beginPath();
      if (square) g.rect(128 - r, 128 - r, r * 2, r * 2);
      else g.arc(128, 128, r, 0, 7);
    };
    g.shadowColor = col;
    g.shadowBlur = 18;
    g.strokeStyle = col;
    shape(ground ? 104 : 80);
    g.fillStyle = ground ? col + '3c' : 'rgba(14,10,16,.72)';
    g.fill();
    g.lineWidth = 12;
    g.stroke();
    if (ground) {
      shape(82);
      g.lineWidth = 3;
      g.stroke();
    }
    g.font = '900 ' + (ground ? 112 : 104) + 'px system-ui,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = ground ? col : '#fff';
    g.fillText(lbl, 128, 136);
  });
}
// 這裡的場標離場中只有 7 公尺、彼此很近，所以比鎖刃場的小一號、光柱淡一點
Object.entries(WAYMARKS).forEach(([l, w]) => {
  const mg = new T.Group();
  const decal = new T.Mesh(
    new T.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2),
    glowMat(0xffffff, 1, { map: markTex(l, w.col, w.sq, true) }),
  );
  decal.position.y = 0.04;
  decal.renderOrder = 1;
  const beam = new T.Mesh(
    w.sq
      ? new T.CylinderGeometry(1.38, 1.38, 1.9, 4, 1, true, Math.PI / 4)
      : new T.CylinderGeometry(0.98, 0.98, 1.9, 32, 1, true),
    glowMat(w.col, 0.32, { map: beamTex, blending: T.AdditiveBlending }),
  );
  beam.position.y = 0.97;
  const sign = new T.Sprite(
    new T.SpriteMaterial({ map: markTex(l, w.col, w.sq, false), transparent: true, depthWrite: false }),
  );
  sign.scale.set(1.2, 1.2, 1);
  sign.position.y = 3.1;
  mg.add(decal, beam, sign);
  mg.position.set(w.x, 0, w.z);
  scene.add(mg);
  wmGroups.push(mg);
});
setArena('square');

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
// 這裡只設定目標，實際飄過去的動作在 anim.js
function setLean(dirW) {
  const th = boss.rotation.y;
  bossLean.x = dirW ? Math.cos(th) * dirW.x - Math.sin(th) * dirW.z : 0;
  bossLean.z = dirW ? Math.sin(th) * dirW.x + Math.cos(th) * dirW.z : 0;
}
