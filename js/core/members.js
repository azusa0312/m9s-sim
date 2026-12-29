/* =====================================================================
 * 隊員：8 人的角色模型（依職能拿不同武器）、頭頂職能圖示、走路動作、建立隊伍
 * ===================================================================== */

let members = [],
  player = null;

const memberGeo = {
  leg: new T.CylinderGeometry(0.09, 0.11, 0.55, 8).translate(0, -0.27, 0),
  torso: new T.CylinderGeometry(0.27, 0.19, 0.6, 10),
  belt: new T.CylinderGeometry(0.22, 0.22, 0.1, 10),
  skirt: new T.CylinderGeometry(0.2, 0.34, 0.28, 10, 1, true),
  arm: new T.CylinderGeometry(0.07, 0.065, 0.55, 8).translate(0, -0.25, 0),
  shoulder: new T.SphereGeometry(0.12, 10, 8),
  head: new T.SphereGeometry(0.2, 14, 10),
  hair: new T.SphereGeometry(0.22, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
  cape: new T.CylinderGeometry(0.24, 0.42, 0.85, 10, 1, true, Math.PI * 0.6, Math.PI * 0.8),
  blade: new T.BoxGeometry(0.08, 0.8, 0.03).translate(0, 0.45, 0),
  guard: new T.BoxGeometry(0.28, 0.06, 0.08),
  shield: new T.CylinderGeometry(0.3, 0.3, 0.07, 6).rotateX(Math.PI / 2),
  pole: new T.CylinderGeometry(0.03, 0.03, 1.5, 6),
  orb: new T.OctahedronGeometry(0.13),
  tip: new T.ConeGeometry(0.09, 0.34, 6),
  hatBrim: new T.CylinderGeometry(0.34, 0.34, 0.04, 14),
  hatTop: new T.ConeGeometry(0.2, 0.46, 12),
  fist: new T.SphereGeometry(0.11, 8, 6),
  gun: new T.BoxGeometry(0.1, 0.14, 0.7),
};
const std = (color, rough = 0.6, metal = 0.1, extra = {}) =>
  new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const skinMat = std(0xf0c4a0, 0.8);
const darkMat = std(0x2b2630, 0.8);
const steelMat = std(0xd8dde8, 0.3, 0.7);
const woodMat = std(0x8a5a34, 0.8);
const goldMat = std(0xe9c46a, 0.35, 0.6);
const HAIR = { MT: 0x8a3b22, ST: 0x26222e, H1: 0xe8e4f0, H2: 0xc99a4a, D1: 0x3a2a20, D2: 0x9a2f3a, D3: 0x3b2a55, D4: 0xb86b2a };

function part(geo, mat, parent, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
// 角色面向 +z
function buildFigure(id, color) {
  const fig = new T.Group();
  const cloth = std(color, 0.6, 0.15);
  const deep = std(new T.Color(color).multiplyScalar(0.45).getHex(), 0.8, 0.05, { side: T.DoubleSide });
  const legs = [-1, 1].map((s) => part(memberGeo.leg, darkMat, fig, s * 0.12, 0.56, 0));
  part(memberGeo.torso, cloth, fig, 0, 0.88, 0);
  part(memberGeo.belt, goldMat, fig, 0, 0.6, 0);
  part(memberGeo.skirt, deep, fig, 0, 0.5, 0);
  part(memberGeo.cape, deep, fig, 0, 0.72, -0.02);
  const arms = [-1, 1].map((s) => {
    const a = new T.Group();
    a.position.set(s * 0.3, 1.1, 0);
    a.rotation.z = s * 0.18;
    part(memberGeo.arm, cloth, a);
    part(memberGeo.shoulder, steelMat, a);
    part(memberGeo.fist, skinMat, a, 0, -0.55, 0).scale.setScalar(0.7);
    fig.add(a);
    return a;
  });
  part(memberGeo.head, skinMat, fig, 0, 1.39, 0);
  part(memberGeo.hair, std(HAIR[id], 0.7), fig, 0, 1.42, -0.015).rotation.x = -0.35;

  const [left, right] = [arms[1], arms[0]];
  const hold = (parent) => {
    const g = new T.Group();
    g.position.set(0, -0.55, 0.05);
    parent.add(g);
    return g;
  };
  if (id === 'MT' || id === 'ST') {
    const sh = hold(left);
    part(memberGeo.shield, steelMat, sh, 0.06, 0.1, 0.12);
    part(memberGeo.shield, cloth, sh, 0.06, 0.1, 0.15).scale.set(0.62, 0.62, 1);
    const sw = hold(right);
    sw.rotation.x = 0.5;
    part(memberGeo.blade, steelMat, sw);
    part(memberGeo.guard, goldMat, sw, 0, 0.05, 0);
  } else if (id === 'H1' || id === 'H2' || id === 'D3' || id === 'D2') {
    const st = hold(right);
    st.rotation.x = 0.18;
    part(memberGeo.pole, id === 'D2' ? steelMat : woodMat, st, 0, 0.25, 0);
    if (id === 'D2') part(memberGeo.tip, steelMat, st, 0, 1.15, 0).scale.set(1, 1.6, 0.5);
    else {
      const glow = id === 'D3' ? 0xb77bff : 0x9dffc4;
      part(memberGeo.orb, std(glow, 0.3, 0.1, { emissive: glow, emissiveIntensity: 0.9 }), st, 0, 1.08, 0);
    }
  } else if (id === 'D4') {
    const gun = hold(right);
    part(memberGeo.gun, darkMat, gun, 0, 0, 0.2);
    part(memberGeo.pole, steelMat, gun, 0, 0.02, 0.62).rotation.x = Math.PI / 2;
    gun.children[1].scale.set(1.3, 0.35, 1.3);
  } else {
    arms.forEach((a) => part(memberGeo.fist, goldMat, a, 0, -0.55, 0).scale.setScalar(1.15));
  }
  if (id === 'D3') {
    part(memberGeo.hatBrim, deep, fig, 0, 1.55, 0);
    part(memberGeo.hatTop, deep, fig, 0, 1.78, -0.02).rotation.x = -0.15;
  }
  return { fig, legs, arms };
}

/* ---------- 頭頂職能圖示：盾＝坦克、十字＝治療、劍＝輸出 ---------- */
const badgeCache = {};
function badgeTex(id, color, isPlayer) {
  const key = id + isPlayer;
  if (badgeCache[key]) return badgeCache[key];
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 168;
  const g = cv.getContext('2d');
  const c = new T.Color(color);
  const rgb = (k) => '#' + c.clone().multiplyScalar(k).getHexString();
  const box = (x, y, w, h, r) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  const grad = g.createLinearGradient(0, 8, 0, 104);
  grad.addColorStop(0, rgb(1.05));
  grad.addColorStop(1, rgb(0.42));
  box(14, 6, 100, 100, 20);
  g.fillStyle = grad;
  g.fill();
  g.lineWidth = isPlayer ? 10 : 5;
  g.strokeStyle = isPlayer ? '#ffd870' : 'rgba(255,255,255,.85)';
  g.stroke();
  g.fillStyle = '#fff';
  g.strokeStyle = 'rgba(0,0,0,.35)';
  g.lineWidth = 3;
  g.beginPath();
  if (ROLE_INFO[id].tank) {
    g.moveTo(64, 24);
    g.lineTo(92, 34);
    g.quadraticCurveTo(90, 72, 64, 90);
    g.quadraticCurveTo(38, 72, 36, 34);
  } else if (id[0] === 'H') {
    [
      [52, 24], [76, 24], [76, 44], [96, 44], [96, 68], [76, 68],
      [76, 88], [52, 88], [52, 68], [32, 68], [32, 44], [52, 44],
    ].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  } else {
    [
      [92, 20], [96, 38], [66, 68], [74, 76], [66, 84], [58, 76], [46, 90], [36, 80],
      [50, 68], [42, 60], [50, 52], [58, 60], [74, 24],
    ].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.font = '900 44px system-ui,"Noto Sans TC",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 9;
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(8,4,8,.92)';
  const text = isPlayer ? id + ' 你' : id;
  g.strokeText(text, 64, 140);
  g.fillStyle = isPlayer ? '#ffd870' : '#fff';
  g.fillText(text, 64, 140);
  return (badgeCache[key] = canvasTex(cv));
}

const discGeo = new T.CircleGeometry(0.42, 32).rotateX(-Math.PI / 2);
const ringGeo = new T.RingGeometry(0.46, 0.58, 32).rotateX(-Math.PI / 2);
const arrowGeo = new T.ConeGeometry(0.16, 0.32, 3).rotateX(Math.PI / 2);

function makeMember(id, isPlayer) {
  const info = ROLE_INFO[id],
    grp = new T.Group();
  const { fig, legs, arms } = buildFigure(id, info.col);
  fig.scale.setScalar(1.08);
  // 腳下圈：自己是金色加方向箭頭
  const face = new T.Group();
  const flat = (geo, color, opacity, y) => {
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    m.position.y = y;
    face.add(m);
    return m;
  };
  const col = isPlayer ? 0xffd870 : info.col;
  flat(discGeo, col, 0.18, 0.07);
  flat(ringGeo, col, isPlayer ? 1 : 0.8, 0.08);
  flat(arrowGeo, col, isPlayer ? 1 : 0.8, 0.09).position.z = 0.72;
  face.add(fig);
  const lbl = new T.Sprite(new T.SpriteMaterial({ map: badgeTex(id, info.col, isPlayer), transparent: true, depthWrite: false }));
  lbl.scale.set(0.86, 1.13, 1).multiplyScalar(isPlayer ? 1.12 : 1);
  // 圖示牌以底邊為錨點、點名文字接在它上面：鏡頭不管多斜都不會蓋到頭或互相重疊
  lbl.position.y = 1.95;
  lbl.center.set(0.5, 0);
  const tag = makeLabel('', '#fff');
  tag.position.y = 1.95;
  tag.scale.multiplyScalar(1.2);
  tag.center.set(0.5, -lbl.scale.y / tag.scale.y);
  tag.visible = false;
  [lbl, tag].forEach((s) => {
    s.material.depthTest = false; // 王再大也看得到名牌
    s.renderOrder = 20;
  });
  grp.add(face, lbl, tag);
  scene.add(grp);
  return {
    id,
    grp: info.grp,
    tank: !!info.tank,
    isPlayer,
    obj: grp,
    face,
    fig,
    legs,
    arms,
    stride: 0,
    px: 0,
    pz: 0,
    tag,
    x: 0,
    z: 0,
    y: 0,
    vy: 0,
    vuln: 0,
    cage: null, // 籠中地獄：被關進牢籠時 { x, z, r }
    boomed: false,
    tx: 0,
    tz: 0,
    slash: -1,
    dead: false,
    reactAt: 0,
    jit: Math.random() * 0.5 - 0.25,
  };
}
// 走路擺手擺腳；移動時面向前進方向，站著時面向王
function animateMember(m, dt) {
  const dx = m.x - m.px,
    dz = m.z - m.pz,
    d = Math.hypot(dx, dz);
  m.px = m.x;
  m.pz = m.z;
  const moving = d > 0.01 && d < 2;
  const want = moving ? Math.atan2(dx, dz) : Math.atan2(boss.position.x - m.x, boss.position.z - m.z);
  const diff = Math.atan2(Math.sin(want - m.face.rotation.y), Math.cos(want - m.face.rotation.y));
  m.face.rotation.y += diff * (1 - Math.exp(-dt * 14));
  m.stride = moving ? m.stride + d * 2.6 : m.stride * Math.exp(-dt * 10);
  const sw = moving ? Math.sin(m.stride) * 0.7 : 0;
  m.legs[0].rotation.x = sw;
  m.legs[1].rotation.x = -sw;
  m.arms[0].rotation.x = -sw * 0.45;
  m.arms[1].rotation.x = sw * 0.45;
}
function setTag(m, text, color, slash) {
  m._slashTag = !!slash;
  if (!text) {
    m.tag.visible = false;
    return;
  }
  m.tag.material.map = labelTex(text, color);
  m.tag.material.needsUpdate = true;
  m.tag.visible = true;
}
function buildMembers(myId) {
  members.forEach((m) => scene.remove(m.obj));
  members = ROLE_IDS.map((id) => makeMember(id, id === myId));
  player = members.find((m) => m.isPlayer);
}
const byId = (id) => members.find((m) => m.id === id);
