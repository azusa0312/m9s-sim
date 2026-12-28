/* 王的外觀：用 model/vamp.py 產生的模型取代 scene.js 的簡易造型。只改外觀，不動判定與時間。 */
(() => {
  const D = window.BOSS_DATA;
  if (!D) return;
  const SCALE = 0.025; // 模型單位是公分
  const buf = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

  // 頂點色同時當一點自發光，暗色衣服在場地上才看得清楚
  const material = (roughness, metalness) => {
    const m = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness, metalness });
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * 0.3;',
      );
    };
    return m;
  };
  const MAT = { matte: material(0.55, 0.05), metal: material(0.3, 0.55), gloss: material(0.25, 0.15) };

  const model = new T.Group();
  const parts = {};
  for (const name of Object.keys(D.parts)) parts[name] = new T.Group();
  for (const [name, { parent, pivot }] of Object.entries(D.parts)) {
    const base = parent ? D.parts[parent].pivot : [0, 0, 0];
    parts[name].position.set(pivot[0] - base[0], pivot[1] - base[1], pivot[2] - base[2]);
    (parent ? parts[parent] : model).add(parts[name]);
  }
  for (const m of D.meshes) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(Float32Array.from(new Int16Array(buf(m.p)), (v) => v / 100), 3));
    geo.setAttribute('color', new T.BufferAttribute(Float32Array.from(new Uint8Array(buf(m.c)), (v) => (v / 255) ** 2), 3));
    geo.setIndex(new T.BufferAttribute(new Uint32Array(buf(m.i)), 1));
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, MAT[m.kind]);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    parts[m.part].add(mesh);
  }
  model.scale.setScalar(SCALE);
  bossParts.pivot.children.forEach((c) => (c.visible = false));
  const mover = new T.Group(); // 動畫的整體位移與轉身（見 js/core/anim.js）
  mover.add(model);
  bossParts.pivot.add(mover);

  // 手腳原本的擺姿 → 自然垂下（-y）要轉多少；動作都以垂下為基準，左右才能對稱
  const piv = (n) => new T.Vector3(...D.parts[n].pivot);
  const DOWN = new T.Vector3(0, -1, 0);
  const toDown = (v) => new T.Quaternion().setFromUnitVectors(v.clone().normalize(), DOWN);
  const rest = {},
    glow = {};
  const glowTex = makeCanvas(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,240,245,1)');
    r.addColorStop(0.3, 'rgba(255,90,140,.75)');
    r.addColorStop(1, 'rgba(255,40,100,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  for (const s of ['L', 'R']) {
    rest['arm' + s] = toDown(piv('fore' + s).sub(piv('arm' + s)));
    // 手的位置：前臂裡離手肘最遠的點往回縮一點
    const hand = new T.Vector3(),
      p = new T.Vector3();
    parts['fore' + s].children.forEach((m) => {
      const a = m.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) if (p.fromBufferAttribute(a, i).lengthSq() > hand.lengthSq()) hand.copy(p);
    });
    rest['fore' + s] = toDown(hand);
    glow[s] = new T.Sprite(
      new T.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
    );
    glow[s].position.copy(hand).multiplyScalar(0.8);
    glow[s].renderOrder = 12;
    glow[s].visible = false;
    parts['fore' + s].add(glow[s]);
  }
  bossParts.rig = { mover, parts, rest, glow };
})();
