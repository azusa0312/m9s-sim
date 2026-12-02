/* =====================================================================
 * 笼中地狱（禁錮塔 ×2 輪）＋音速集聚／音速流散
 * 8 個點位（A、2、B、3、C、4、D、1 方向，離場中 13 公尺）隨機出 4 座塔（不會四正點／四斜點，也不會連續三座）。
 * 每座塔一人踩，踩完被關進荊棘牢籠（離不開）。接著王依序讀【音速集聚】【音速流散】（順序隨機）：
 *   - 流散：點牢籠外的坦克（100 度死刑扇形）、治療、DPS 各一人（45 度扇形），分散。
 *   - 集聚：點牢籠外一人，100 度扇形分攤。
 * 解法（MMW）：第一輪 MT H1 D1 D3 踩、第二輪 ST H2 D2 D4 踩（第二輪的塔在第一輪沒出的四個點）。
 *   坦補從 A 開始順時針找塔（T 優先），DPS 從 1 開始逆時針找塔（D4 > D3 > D2 > D1）。
 *   閒人：兩座塔之間最大的空隙（一定包含兩個標點）當新 12 點。分散：T 在 12 點、H 在左邊空隙、D 在右邊空隙；分攤：全員在 12 點。
 *   （沒被點名的 DPS 去 12 點對面的空隙，這一點是練習場自己的安排。）
 * ===================================================================== */

const CAGE = { R_T: 13, TOWER_R: 2.5, CAGE_R: 3 };
// 4 座塔：一個 3 格空隙＋2、2、1 格空隙（順序隨機）
function cageTowers() {
  const gaps = [3].concat(shuffle([2, 2, 1]));
  const rot = rand(4);
  const g = gaps.slice(rot).concat(gaps.slice(0, rot));
  let p = rand(8);
  const idx = [];
  for (let i = 0; i < 4; i++) {
    idx.push(p % 8);
    p += g[i];
  }
  return idx.sort((a, b) => a - b);
}
// 閒人的 12 點、左／右／對面空隙（角度）
function cageGaps(idx) {
  const gaps = idx.map((a, i) => {
    const b = idx[(i + 1) % 4];
    const len = (b - a + 8) % 8;
    return { from: a, len, mid: norm360(a * 45 + (len * 45) / 2) };
  });
  const k = gaps.findIndex((g) => g.len === 3);
  return { twelve: gaps[k].mid, right: gaps[(k + 1) % 4].mid, opp: gaps[(k + 2) % 4].mid, left: gaps[(k + 3) % 4].mid };
}

function hellInACell(next) {
  bossHome();
  const ids = ROLE_IDS;
  const idx1 = cageTowers();
  const idx2 = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => !idx1.includes(i));
  const R1 = { soak: ['MT', 'H1', 'D3', 'D1'], idx: idx1 };
  const R2 = { soak: ['ST', 'H2', 'D4', 'D2'], idx: idx2 };
  let round = 0;
  const runRound = (rd, after) => {
    // 指派：T、H 從 A 順時針（索引小的先），DPS 從 1 逆時針（索引大的先）
    const [tk, hl, dHi, dLo] = rd.soak;
    const asg = { [tk]: rd.idx[0], [hl]: rd.idx[1], [dHi]: rd.idx[3], [dLo]: rd.idx[2] };
    const tw = {};
    for (const id in asg) tw[id] = posAt(asg[id] * 45, CAGE.R_T);
    const free = ids.filter((id) => !rd.soak.includes(id));
    const G = cageGaps(rd.idx);
    const T0 = t;
    round++;
    setCast(`笼中地狱（第 ${round} 輪）`, `${rd.soak.join('・')} 踩塔：坦補從 A 順時針、DPS 從 1 逆時針找塔`, 6);
    advice = `踩塔組：坦補從 A 開始順時針（T 先）、DPS 從 1 開始逆時針（D4＞D3＞D2＞D1）。閒人：找兩座塔之間最大的空隙當 12 點（${dirName(G.twelve)}）。`;
    const towerMesh = [];
    Object.values(tw).forEach((p) => {
      towerMesh.push(omen(ringMesh(p.x, p.z, CAGE.TOWER_R - 0.3, CAGE.TOWER_R, 0xff5a7a, 0.95, 0.1), 6.05));
      towerMesh.push(omen(circleMesh(p.x, p.z, CAGE.TOWER_R, 0xff5a7a, 0.28, 0.09), 6.05));
    });
    let mode = 'pre', marked = {};
    const freePos = (id) => {
      const fi = free.indexOf(id);
      if (mode === 'stack' || mode === 'pre') return posAt(G.twelve + (fi - 1.5) * 4, 8 + (fi % 2) * 1.2);
      // 分散
      const m = byId(id);
      if (m.tank) return posAt(G.twelve, 10);
      if (ROLE_INFO[id].sup) return posAt(G.left, 10);
      return id === marked.D ? posAt(G.right, 10) : posAt(G.opp, 8);
    };
    // 牢籠裡的人：往遠離扇形的方向扭一下
    const cagePos = (id) => {
      const p = tw[id];
      const a = angOfPt(p);
      const aims = mode === 'spread' ? [G.twelve, G.left, G.right] : [G.twelve];
      const near = aims.reduce((b, x) => (angDiff(x, a) < angDiff(b, a) ? x : b), aims[0]);
      const sgn = norm360(a - near) <= 180 ? 1 : -1;
      return add(add(p, dirOf(a + 90 * sgn), 2.1), dirOf(a), 0.9);
    };
    setPlan((m) => (rd.soak.includes(m.id) ? (m.cage ? cagePos(m.id) : tw[m.id]) : freePos(m.id)));

    at(T0 + 6, () => {
      if (state !== 'running') return;
      Object.entries(tw).forEach(([id, p]) => strongFlash(circleMesh(p.x, p.z, CAGE.TOWER_R, 0xff5a7a, 0.55)));
      const ok = judge(`笼中地狱（第 ${round} 輪踩塔）`, (m) => {
        const inT = Object.entries(tw).filter(([, p]) => dist(m, p) <= CAGE.TOWER_R);
        if (rd.soak.includes(m.id) && !inT.length)
          return `${who(m)} 沒有踩塔：這一輪 ${rd.soak.join('・')} 踩，你的塔在${dirName(asg[m.id] * 45)}（坦補從 A 順時針、DPS 從 1 逆時針）。`;
        if (!rd.soak.includes(m.id) && inT.length) return `${who(m)} 這一輪不用踩塔，卻站進${where(m)}的塔：多人踩同一座塔會出事。`;
        for (const [, p] of inT) {
          const n = members.filter((o) => dist(o, p) <= CAGE.TOWER_R).length;
          if (n > 1) return `${where(p)}的塔有 ${n} 人：一座塔只能一個人踩（照「坦補 A 順時針、DPS 1 逆時針」分配）。`;
        }
        return '';
      });
      if (!ok) return;
      // 關進牢籠
      rd.soak.forEach((id) => {
        const m = byId(id);
        const p = tw[id];
        m.cage = { x: p.x, z: p.z, r: CAGE.CAGE_R };
        addFx(ringMesh(p.x, p.z, CAGE.CAGE_R - 0.25, CAGE.CAGE_R, 0x9a1030, 0.95, 0.1), 10.8, false);
      });
      const order = shuffle(['spread', 'stack']);
      castCone(order[0], () => castCone(order[1], () => {
        rd.soak.forEach((id) => (byId(id).cage = null));
        after();
      }));
    });
    // 一次音速集聚／流散
    const castCone = (kind, done) => {
      mode = kind;
      marked = {};
      const fm = free.map(byId);
      if (kind === 'spread') {
        marked.T = fm.find((m) => m.tank).id;
        marked.H = fm.find((m) => ROLE_INFO[m.id].sup && !m.tank).id;
        marked.D = pick(fm.filter((m) => !ROLE_INFO[m.id].sup)).id;
        setTag(byId(marked.T), '死刑', '#ff8080');
        setTag(byId(marked.H), '分散', '#c9a0ff');
        setTag(byId(marked.D), '分散', '#c9a0ff');
        setCast('音速流散', `點 ${marked.T}（100 度死刑）、${marked.H}、${marked.D}（45 度）：T 在 12 點、H 左、D 右`, 5);
        advice = `分散：${marked.T} 在 12 點（${dirName(G.twelve)}）、${marked.H} 去左邊空隙（${dirName(G.left)}）、${marked.D} 去右邊空隙（${dirName(G.right)}）。牢籠裡的人往遠離扇形的方向扭。`;
      } else {
        marked.S = pick(fm).id;
        stackMark(byId(marked.S));
        setCast('音速集聚', `點 ${marked.S}：100 度扇形分攤，閒人全部到 12 點`, 5);
        advice = `分攤：閒人全部到 12 點（${dirName(G.twelve)}）；牢籠裡的人往遠離 12 點的方向扭，避免被扇形打到。`;
      }
      setPlan((m) => (rd.soak.includes(m.id) ? cagePos(m.id) : freePos(m.id)), 0.2);
      at(t + 5, () => {
        if (state !== 'running') return;
        const o = P(0, 0);
        if (kind === 'spread') {
          const cones = [
            { id: marked.T, half: 50 },
            { id: marked.H, half: 22.5 },
            { id: marked.D, half: 22.5 },
          ].map((c) => ({ ...c, a: angOfPt(byId(c.id)) }));
          cones.forEach((c) => {
            setTag(byId(c.id), '');
            strongFlash(coneMesh(o, c.a, c.half, 26, c.half > 30 ? 0xff4060 : 0xb070ff, 0.45));
          });
          const ok = judge('音速流散', (m) => {
            const c = cones.find((c) => c.id !== m.id && inCone(m, o, c.a, c.half, 30));
            if (!c) return '';
            return m.cage
              ? `${who(m)} 在牢籠裡被 ${c.id} 的扇形打到（${where(m)}）：在牢籠裡往遠離扇形的方向扭一下。`
              : `${who(m)} 被 ${c.id} 的${c.half > 30 ? '死刑' : '分散'}扇形打到（${where(m)}）：T 在 12 點、H 在左邊空隙、D 在右邊空隙，其他人別站在他們的方向上。`;
          });
          if (ok) at(t + 0.3, done);
        } else {
          const tg = byId(marked.S);
          const a = angOfPt(tg);
          clearStack(tg);
          strongFlash(coneMesh(o, a, 50, 26, 0xfff1a8, 0.45));
          const ok = judge('音速集聚', (m) => {
            const inC = inCone(m, o, a, 50, 30);
            if (m.cage && inC) return `${who(m)} 在牢籠裡被分攤扇形打到（${where(m)}）：往遠離 12 點的方向扭。`;
            if (!m.cage && !inC) return `${who(m)} 沒有進分攤（${where(m)}）：閒人全部到 12 點（${dirName(G.twelve)}）一起吃。`;
            return '';
          });
          if (ok) at(t + 0.3, done);
        }
      });
    };
  };
  runRound(R1, () =>
    runRound(R2, () => {
      setCast('延遲黑圈', '兩輪延遲爆炸的黑圈：走開', 4);
      advice = '地上的黑圈會延遲爆炸，走開。';
      const b1 = blackCircles(4, 4, '延遲黑圈（第一輪）');
      const c1 = {};
      setPlan((m) => (c1[m.id] = c1[m.id] || safeSpot(P(m.x, m.z), [b1.hazard])));
      at(t + 4.5, () => {
        if (state !== 'running') return;
        const b2 = blackCircles(4, 4, '延遲黑圈（第二輪）');
        const c2 = {};
        setPlan((m) => (c2[m.id] = c2[m.id] || safeSpot(P(m.x, m.z), [b2.hazard])));
        at(t + 4.3, () => state === 'running' && next());
      });
    }),
  );
}
