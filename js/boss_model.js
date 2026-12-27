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
  bossParts.pivot.add(model);

  // 待機：呼吸、拍翅、衣擺晃動；讀條時舉手張翅
  let raise = 0,
    last = performance.now();
  function animate() {
    const now = performance.now(),
      s = now / 1000,
      dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const goal = state !== 'idle' && cast ? 1 : 0;
    raise += (goal - raise) * Math.min(1, dt * 6);
    const flap = Math.sin(s * 2.2) * (0.1 + 0.05 * raise) + 0.18 * raise;
    parts.wingL.rotation.y = -flap;
    parts.wingR.rotation.y = flap;
    parts.coatL.rotation.x = parts.coatR.rotation.x = Math.sin(s * 1.6) * 0.04;
    parts.body.position.y = D.parts.body.pivot[1] + Math.sin(s * 1.8) * 0.8;
    parts.head.rotation.x = -0.08 * raise;
    parts.armL.rotation.z = 0.9 * raise;
    parts.armR.rotation.z = -0.5 * raise;
  }
  const draw = render;
  render = function () {
    animate();
    draw();
  };
})();
