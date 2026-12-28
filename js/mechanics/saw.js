/* =====================================================================
 * 電鋸階段（肆虐的尖嘯 → 致命刑具）
 * 左右兩側地板被拆掉，場地剩寬 20、長 40 的長方形。北側（A 點場邊）出現一排致命刑具（4 支電鋸，
 * 由西到東 1～4 號，各佔 5 公尺寬），每次【前進】往南推一格（10 公尺），被壓到的人直接死。
 * 每次【冲出】兩兩一組發出直線（整條往南），先發光的那組先打；同時王在場邊放【月之半相】：
 *   第一下 ＝ 半場刀第一下＋第一組直線，第二下 ＝ 半場刀第二下（另一半）＋第二組直線。
 * 前兩次半場刀是上下（南北）半場，王在場地東或西側；第三、四次是左右半場，王在場地最南側。
 * 解法：先看半場刀的安全側，再找第一組電鋸沒打的那一列；第一下打完斜穿一格到對角（左右半場時可能要穿兩格）。
 * ===================================================================== */

const SAW_LANES = [-7.5, -2.5, 2.5, 7.5]; // 1～4 號電鋸那一列的中心 x
const SAW_HW = 2.5;
let sawFront = -20;
function sawPhase(next) {
  const kind = variant('sawVar', ['13', '14']); // 13 出：1・3 一組；14 出：1・4 一組
  const pairs = kind === '13' ? [[0, 2], [1, 3]] : [[0, 3], [1, 2]];
  const ids = ROLE_IDS;
  bossHome();
  animScream(t + 5.9, 1.2);
  setCast('肆虐的尖嘯', '全屏 AOE：左右兩側地板被拆除，進入電鋸階段', 5.9);
  advice = '場地會剩中間一長條，北邊會出現電鋸，往南邊集合。';
  setPlan((m) => P((ids.indexOf(m.id) % 4) * 3 - 4.5, 6 + Math.floor(ids.indexOf(m.id) / 4) * 2));
  // 電鋸模型：一排鋸齒
  const saws = new T.Group();
  SAW_LANES.forEach((x) => {
    const mat = new T.MeshStandardMaterial({ color: 0xd8d0dc, metalness: 0.7, roughness: 0.3, emissive: 0x000000 });
    const g = new T.Group();
    for (let i = 0; i < 4; i++) {
      const s = new T.Mesh(new T.ConeGeometry(0.35, 3.2, 6), mat);
      s.position.set(x - 1.8 + i * 1.2, 1.6, 0);
      s.castShadow = true;
      g.add(s);
    }
    g.userData.mat = mat;
    saws.add(g);
  });
  const glow = (lanes, on) =>
    lanes.forEach((i) => {
      const m = saws.children[i].userData.mat;
      m.emissive.setHex(on ? 0x3a8cff : 0);
      m.emissiveIntensity = on ? 1.4 : 0;
    });
  sawFront = -20;
  const deadZone = { mesh: null };
  const setFront = (z) => {
    sawFront = z;
    saws.position.z = z;
    if (deadZone.mesh) removeFx(deadZone.mesh);
    deadZone.mesh = null;
    if (z > -20) {
      deadZone.mesh = rectMesh(-10, 10, -20, z, 0x120008, 0.85, 0.075);
      addFx(deadZone.mesh, 999, false);
    }
    setArena('rect', { x0: -10, x1: 10, z0: z, z1: 20 });
  };

  const T1 = t + 5.9; // 換場地的時間；之後的間隔照實戰時間軸
  at(T1, () => {
    if (state !== 'running') return;
    screenFlash();
    setArena('rect', { x0: -10, x1: 10, z0: -20, z1: 20 });
    saws.position.z = -20;
    addFx(saws, 999, false);
    bossOff();
  });
  // 王在場外：x、z 位置與面向
  const bossOff = (x = 14, z = 0) => {
    placeBoss(x, z, angOfPt(P(0, z), P(x, z)));
  };

  /* ---------- 前進 ---------- */
  const advance = (when, z) => {
    at(when - 5, () => {
      if (state !== 'running') return;
      animCommand(when);
      setCast('前進', `致命刑具往南推進一格：站在 z < ${z} 的人會被壓死`, 5);
      advice = '電鋸要往前推了：離開最北邊那一格！';
      setPlan((m) => {
        const i = ROLE_IDS.indexOf(m.id);
        return P((i % 4) * 3 - 4.5, (z + 20) / 2 + (Math.floor(i / 4) - 0.5) * 2.5);
      });
      omen(rectMesh(-10, 10, sawFront, z, 0x6a0020, 0.4, 0.08), 5.05);
    });
    at(when, () => {
      if (state !== 'running') return;
      judge('致命刑具（前進）', (m) => (m.z < z + 0.3 ? `${who(m)} 被前進的電鋸壓到（${where(m)}）：電鋸推進前要先往南離開那一格。` : ''));
      setFront(z);
    });
  };

  /* ---------- 冲出＋月之半相 ---------- */
  // axis：'NS' 上下半場（王在東／西側），'EW' 左右半場（王在最南側）
  const wave = (when, axis, n) => {
    const order = shuffle([0, 1]);
    const p1 = pairs[order[0]],
      p2 = pairs[order[1]];
    let sHalf; // 第一下打的半場：'N'/'S'/'W'/'E'
    at(when - 5, () => {
      if (state !== 'running') return;
      const z0 = sawFront,
        mid = (z0 + 20) / 2;
      if (axis === 'NS') {
        const bx = pick([-14, 14]);
        sHalf = pick(['N', 'S']);
        const safe = sHalf === 'N' ? 'S' : 'N';
        placeBoss(bx, mid + (safe === 'N' ? -3 : 3), bx > 0 ? 270 : 90);
        setLean(safe === 'N' ? P(0, -1) : P(0, 1));
      } else {
        sHalf = pick(['W', 'E']);
        const safe = sHalf === 'W' ? 'E' : 'W';
        placeBoss(safe === 'E' ? 3 : -3, 23, 0);
        setLean(safe === 'E' ? P(1, 0) : P(-1, 0));
      }
      // 第一下斬 sHalf 那一半，3 秒後斬另一半
      const hitDir = { N: P(0, -1), S: P(0, 1), W: P(-1, 0), E: P(1, 0) }[sHalf];
      animSlash(when, hitDir, true);
      animSlash(when + 3, P(-hitDir.x, -hitDir.z));
      const safeTxt = { N: '北', S: '南', W: '西', E: '東' }[sHalf === 'N' ? 'S' : sHalf === 'S' ? 'N' : sHalf === 'W' ? 'E' : 'W'];
      setCast('月之半相＋冲出', `第 ${n} 次：王偏向${safeTxt}側 → ${safeTxt}半場先安全；${p1.map((i) => i + 1).join('・')} 號電鋸先發光`, 5);
      advice = `先站${safeTxt}半場、而且不在 ${p1.map((i) => i + 1).join('・')} 號電鋸那一列；第一下打完斜穿到另一半、第二組電鋸以外的那一列。`;
      glow(p1, true);
      const halfHit = (p, h) => {
        const mid2 = (sawFront + 20) / 2;
        return h === 'N' ? p.z < mid2 : h === 'S' ? p.z > mid2 : h === 'W' ? p.x < 0 : p.x > 0;
      };
      const laneHit = (p, pr) => pr.some((i) => Math.abs(p.x - SAW_LANES[i]) < SAW_HW);
      const other = { N: 'S', S: 'N', W: 'E', E: 'W' };
      // 安全的列：不在電鋸組 pr、也不在被打的左右半場 h 裡
      const laneInHalf = (i, h) => (h === 'W' ? SAW_LANES[i] < 0 : h === 'E' ? SAW_LANES[i] > 0 : false);
      const safeLanes = (h, pr) => [0, 1, 2, 3].filter((i) => !pr.includes(i) && !laneInHalf(i, h));
      const zIn = (h) => {
        const mid2 = (sawFront + 20) / 2;
        if (h === 'N') return (sawFront + mid2) / 2;
        if (h === 'S') return (mid2 + 20) / 2;
        return (sawFront + 20) / 2;
      };
      const l1 = safeLanes(sHalf, p1),
        l2 = safeLanes(other[sHalf], p2);
      const zs1 = axis === 'NS' ? zIn(other[sHalf]) : zIn('X'),
        zs2 = axis === 'NS' ? zIn(sHalf) : zIn('X');
      const lane1 = l1[0] !== undefined && l1.length > 1 ? (Math.abs(SAW_LANES[l1[0]]) < Math.abs(SAW_LANES[l1[1]]) ? l1[0] : l1[1]) : l1[0];
      const lane2 = l2.reduce((b, i) => (Math.abs(SAW_LANES[i] - SAW_LANES[lane1]) < Math.abs(SAW_LANES[b] - SAW_LANES[lane1]) ? i : b), l2[0]);
      const jit = (m) => {
        const i = ids.indexOf(m.id);
        return P(((i % 3) - 1) * 1.1, (Math.floor(i / 3) - 1) * 1.6);
      };
      setPlan((m) => add(P(SAW_LANES[lane1], zs1), jit(m)));
      at(when, () => {
        if (state !== 'running') return;
        glow(p1, false);
        p1.forEach((i) => strongFlash(rectMesh(SAW_LANES[i] - SAW_HW, SAW_LANES[i] + SAW_HW, sawFront, 20, 0x5aa8ff, 0.55)));
        const hb = { N: [-10, 10, sawFront, (sawFront + 20) / 2], S: [-10, 10, (sawFront + 20) / 2, 20], W: [-10, 0, sawFront, 20], E: [0, 10, sawFront, 20] }[sHalf];
        strongFlash(rectMesh(...hb, 0xff8a3a, 0.5));
        const ok = judge(`月之半相＋冲出（第 ${n} 次・第一下）`, (m) => {
          if (halfHit(m, sHalf)) return `${who(m)} 被半場刀第一下打到（${where(m)}）：王偏向的那一側先安全。`;
          if (laneHit(m, p1)) return `${who(m)} 被 ${p1.map((i) => i + 1).join('・')} 號電鋸的直線打到（x=${m.x.toFixed(1)}）：先發光的那組先打。`;
          return '';
        });
        if (!ok) return;
        glow(p2, true);
        advice = `馬上穿到另一半、${l2.map((i) => i + 1).join('・')} 號那一列！`;
        setPlan((m) => add(P(SAW_LANES[lane2], zs2), jit(m)), 0.1);
        at(t + 3, () => {
          if (state !== 'running') return;
          glow(p2, false);
          setLean(null);
          p2.forEach((i) => strongFlash(rectMesh(SAW_LANES[i] - SAW_HW, SAW_LANES[i] + SAW_HW, sawFront, 20, 0x5aa8ff, 0.55)));
          const h2 = other[sHalf];
          const hb2 = { N: [-10, 10, sawFront, (sawFront + 20) / 2], S: [-10, 10, (sawFront + 20) / 2, 20], W: [-10, 0, sawFront, 20], E: [0, 10, sawFront, 20] }[h2];
          strongFlash(rectMesh(...hb2, 0xff8a3a, 0.5));
          judge(`月之半相＋冲出（第 ${n} 次・第二下）`, (m) => {
            if (halfHit(m, h2)) return `${who(m)} 被半場刀第二下打到（${where(m)}）：第一下打完要立刻穿到另一半。`;
            if (laneHit(m, p2)) return `${who(m)} 被 ${p2.map((i) => i + 1).join('・')} 號電鋸的直線打到（x=${m.x.toFixed(1)}）：第二下要站在第一組電鋸的那一列。`;
            return '';
          });
        });
      });
    });
  };

  advance(T1 + 7.2, -10);
  wave(T1 + 14.4, 'NS', 1);
  advance(T1 + 24.6, 0);
  wave(T1 + 31.8, 'NS', 2);
  advance(T1 + 41.9, 10);
  wave(T1 + 49.1, 'EW', 3);
  wave(T1 + 59.2, 'EW', 4);
  // 前進前的站位：南邊
  at(T1 + 0.2, () => setPlan((m) => P((ids.indexOf(m.id) % 4) * 3 - 4.5, 8 + Math.floor(ids.indexOf(m.id) / 4) * 3)));
  at(T1 + 64, () => {
    if (state !== 'running') return;
    setCast('致命刑具', 'DPS 檢查：輸出足夠的話，第四次前進前電鋸就被打掉', 5);
    advice = '';
    setLean(null);
  });
  at(T1 + 71.3, () => {
    if (state !== 'running') return;
    removeFx(saws);
    if (deadZone.mesh) removeFx(deadZone.mesh);
    bossHome();
    animScream(t + 5.9, 1.2);
    setCast('肆虐的尖嘯', '全屏 AOE：場地恢復', 5.9);
    setPlan((m) => IDLE[m.id]);
  });
  at(T1 + 77.2, () => {
    if (state !== 'running') return;
    screenFlash();
    setArena('square');
    sawFront = -20;
    next();
  });
}
