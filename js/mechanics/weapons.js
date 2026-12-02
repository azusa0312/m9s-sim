/* =====================================================================
 * 凶器階段（肆虐的尖嘯 → 死刑塔＋黑圈 ×3）
 * 場地變成寬 20、長 40 的長方形（2 欄 × 4 排，每格 10 公尺），王固定在場中、變成無目標圈。
 * - 齒輪：從東北角、西南角出發，沿著左右兩半（各一欄）的外框順時針繞圈。
 * - 電鋸：在第 1、2 排之間與第 3、4 排之間的線上左右來回。碰到齒輪或電鋸會吃裂傷 DOT（這裡算失敗）。
 * - 每輪：上半場、下半場各一座死刑塔（兩座之間至少隔一排），加一個黑圈（前兩輪一定在中間四格）。
 *   死刑塔踩完變成刺球、黑圈落地變成電杖（會擴散雷圈，踩進去會吃 DOT）。
 * 解法（MMW）：MT 固定踩北側的塔、ST 踩南側，D1 幫 MT 打刺球、D2 幫 ST；H1 H2 D3 D4 在中間格子集火電杖。
 * ===================================================================== */

const W_CELL = (c, r) => P(-5 + c * 10, -15 + r * 10);
const GEAR_R = 2,
  GEAR_V = 3.6;
const SAW2 = { hl: 2.5, hw: 0.9, v: 4.5 };
// 齒輪位置：沿著一欄的外框順時針走（right：x 0..10；left：x -10..0）
function gearPos(right, s) {
  const x0 = right ? 0 : -10,
    x1 = x0 + 10;
  // 從起點角落開始的順時針路徑：右欄從東北角往南；左欄從西南角往北
  const path = right
    ? [P(x1, -20), P(x1, 20), P(x0, 20), P(x0, -20), P(x1, -20)]
    : [P(x0, 20), P(x0, -20), P(x1, -20), P(x1, 20), P(x0, 20)];
  const per = 100;
  let d = ((s % per) + per) % per;
  for (let i = 0; i < 4; i++) {
    const L = dist(path[i], path[i + 1]);
    if (d <= L) return lerpP(path[i], path[i + 1], d / L);
    d -= L;
  }
  return path[0];
}
// 電鋸：在 z = ±10 的線上左右來回（-8..8）
function saw2Pos(k, s) {
  const span = 16,
    u = (((s + k * span) % (2 * span)) + 2 * span) % (2 * span);
  const x = u < span ? -8 + u : 8 - (u - span);
  return P(x, k === 0 ? -10 : 10);
}

function weaponsPhase(next) {
  bossHome();
  setCast('肆虐的尖嘯', '全屏 AOE：場地變成長條，進入凶器階段', 3);
  advice = '場地會剩中間兩欄；角落會出現齒輪、格子線上有電鋸，碰到會吃裂傷。';
  const ids = ROLE_IDS;
  setPlan((m) => P(ids.indexOf(m.id) % 2 ? 5 : -5, -3 + Math.floor(ids.indexOf(m.id) / 2) * 2));
  const T1 = t + 3;
  let tz = 0; // 齒輪／電鋸開始動的時間
  const hz = {
    gears: () => [gearPos(true, (t - tz) * GEAR_V), gearPos(false, (t - tz) * GEAR_V)],
    saws: () => [saw2Pos(0, (t - tz) * SAW2.v), saw2Pos(1, (t - tz) * SAW2.v)],
  };
  // 未來 dt 秒內，線段 a→b 會不會碰到齒輪或電鋸（NPC 穿越前先等）
  const pathBlocked = (a, b) => {
    for (let k = 0; k <= 15; k++) {
      const tt = t + k * 0.15,
        p = lerpP(a, b, Math.min(1, (k * 0.15 * SPEED) / Math.max(0.1, dist(a, b))));
      const gs = [gearPos(true, (tt - tz) * GEAR_V), gearPos(false, (tt - tz) * GEAR_V)];
      const ss = [saw2Pos(0, (tt - tz) * SAW2.v), saw2Pos(1, (tt - tz) * SAW2.v)];
      if (gs.some((g) => dist(g, p) < GEAR_R + 1.5)) return true;
      if (ss.some((s) => Math.abs(s.z - p.z) < SAW2.hw + 1.0 && Math.abs(s.x - p.x) < SAW2.hl + 1.2)) return true;
    }
    return false;
  };
  let goals = {};
  // NPC 走格子：一次只穿一條格子線，先走到下一格的中心；穿線前若齒輪／電鋸快到了，就在格子裡面等
  const cellOf = (p) => ({ c: p.x < 0 ? 0 : 1, r: Math.min(3, Math.max(0, Math.floor((p.z + 20) / 10))) });
  const planWithWait = (m) => {
    const g = goals[m.id];
    if (!g) return null;
    const a = cellOf(m),
      b = cellOf(g);
    if (a.c === b.c && a.r === b.r) return g;
    const nxt = a.r !== b.r ? { c: a.c, r: a.r + Math.sign(b.r - a.r) } : { c: b.c, r: a.r };
    const wp = W_CELL(nxt.c, nxt.r);
    const ctr = W_CELL(a.c, a.r);
    const inside = Math.abs(m.x - ctr.x) < 2.6 && Math.abs(m.z - ctr.z) < 2.6;
    if (inside && pathBlocked(m, wp)) return P(m.x, m.z);
    return wp;
  };
  // 模型
  const gearMeshes = [0, 1].map(() => {
    const g = new T.Group();
    const mat = new T.MeshStandardMaterial({ color: 0xcfc6d6, metalness: 0.7, roughness: 0.3, emissive: 0x200810 });
    const disc = new T.Mesh(new T.CylinderGeometry(GEAR_R, GEAR_R, 0.4, 16), mat);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = GEAR_R;
    g.add(disc);
    for (let i = 0; i < 10; i++) {
      const tooth = new T.Mesh(new T.BoxGeometry(0.5, 0.6, 0.45), mat);
      const a = (i / 10) * Math.PI * 2;
      tooth.position.set(Math.cos(a) * (GEAR_R + 0.2), GEAR_R + Math.sin(a) * (GEAR_R + 0.2), 0);
      tooth.rotation.z = a;
      g.add(tooth);
    }
    return g;
  });
  const sawMeshes = [0, 1].map(() => {
    const g = new T.Group();
    const mat = new T.MeshStandardMaterial({ color: 0xe2dbe6, metalness: 0.8, roughness: 0.25, emissive: 0x401020 });
    const bar = new T.Mesh(new T.BoxGeometry(SAW2.hl * 2, 0.8, SAW2.hw), mat);
    bar.position.y = 0.6;
    g.add(bar);
    for (let i = 0; i < 7; i++) {
      const s = new T.Mesh(new T.ConeGeometry(0.25, 1.1, 5), mat);
      s.position.set(-SAW2.hl + 0.4 + i * 0.7, 1.4, 0);
      g.add(s);
    }
    return g;
  });

  at(T1, () => {
    if (state !== 'running') return;
    screenFlash();
    setArena('rect', { x0: -10, x1: 10, z0: -20, z1: 20 });
    bossParts.ring.visible = false;
    tz = t;
    gearMeshes.forEach((g) => addFx(g, 999, false));
    sawMeshes.forEach((g) => addFx(g, 999, false));
    tick(() => {
      if (state !== 'running') return true;
      if (!gearMeshes[0].parent) return true;
      hz.gears().forEach((p, i) => {
        gearMeshes[i].position.set(p.x, 0, p.z);
        gearMeshes[i].rotation.y = i ? Math.PI / 2 : 0;
        gearMeshes[i].children[0].rotation.y = t * 4;
      });
      hz.saws().forEach((p, i) => sawMeshes[i].position.set(p.x, 0, p.z));
      // 碰到齒輪／電鋸
      const gs = hz.gears(),
        ss = hz.saws();
      for (const m of members) {
        const g = gs.find((g) => dist(g, m) < GEAR_R + 0.3);
        if (g) {
          fail('凶器（齒輪）', [`${who(m)} 被齒輪碾到（${where(m)}）：齒輪沿著左右兩欄的外框順時針繞圈，穿過格子線前先看它在哪。`]);
          return true;
        }
        const s = ss.find((s) => Math.abs(s.z - m.z) < SAW2.hw / 2 + 0.3 && Math.abs(s.x - m.x) < SAW2.hl + 0.3);
        if (s) {
          fail('凶器（電鋸）', [`${who(m)} 被電鋸割到（${where(m)}）：電鋸在第 ${s.z < 0 ? '1、2' : '3、4'} 排之間的線上來回，等它過去再穿。`]);
          return true;
        }
      }
      return false;
    });
  });

  /* ---------- 三輪死刑塔＋黑圈 ---------- */
  const rounds = [0, 1, 2].map((k) => {
    const [ru, rl] = pick([[0, 2], [0, 3], [1, 3]]); // 兩座塔之間至少隔一排
    const cu = rand(2),
      cl = rand(2);
    const towers = { MT: W_CELL(cu, ru), ST: W_CELL(cl, rl) };
    const occupied = [`${cu},${ru}`, `${cl},${rl}`];
    const cand = [];
    for (let c = 0; c < 2; c++) for (let r = k < 2 ? 1 : 0; r <= (k < 2 ? 2 : 3); r++) if (!occupied.includes(`${c},${r}`)) cand.push([c, r]);
    const [bc, br] = pick(cand);
    const black = W_CELL(bc, br);
    // 集火組的格子：中間四格裡，沒有塔也沒有黑圈的那一格（離黑圈遠一點優先）
    const free = [];
    for (let c = 0; c < 2; c++)
      for (let r = 1; r <= 2; r++) if (!occupied.includes(`${c},${r}`) && !(c === bc && r === br)) free.push(W_CELL(c, r));
    free.sort((a, b) => dist(b, black) - dist(a, black));
    return { towers, black, group: free[0] || W_CELL(bc ? 0 : 1, br) };
  });
  const TOWER_R = 3;
  const offs = {
    MT: P(0, 0),
    ST: P(0, 0),
    D1: P(1.8, 1.8),
    D2: P(-1.8, -1.8),
    H1: P(-1.6, -1.2),
    H2: P(1.6, -1.2),
    D3: P(-1.6, 1.4),
    D4: P(1.6, 1.4),
  };
  rounds.forEach((rd, k) => {
    const T0 = T1 + 3 + k * 12;
    at(T0, () => {
      if (state !== 'running') return;
      setCast(`死刑塔＋黑圈（第 ${k + 1} 輪）`, 'MT 踩北側塔、ST 踩南側塔；其他人到中間格子、避開黑圈', 9);
      advice = 'MT 北塔、ST 南塔，D1 跟 MT、D2 跟 ST；H1 H2 D3 D4 在中間沒有黑圈的格子。穿格子線前看齒輪和電鋸。';
      Object.entries(rd.towers).forEach(([id, p]) => {
        omen(ringMesh(p.x, p.z, TOWER_R - 0.3, TOWER_R, 0xff4050, 0.95, 0.1), 9.05);
        omen(circleMesh(p.x, p.z, TOWER_R, 0xff4050, 0.25, 0.09), 9.05);
        omen(floatLabel(id === 'MT' ? '北塔' : '南塔', '#ffb0b0', p.x, p.z, 2.2, 1), 9.05);
      });
      omen(circleMesh(rd.black.x, rd.black.z, BLACK_R, 0x150010, 0.85, 0.085), 9.05);
      omen(ringMesh(rd.black.x, rd.black.z, BLACK_R - 0.25, BLACK_R, 0xff3070, 0.9, 0.09), 9.05);
      goals = {};
      ids.forEach((id) => {
        if (id === 'MT' || id === 'ST') return (goals[id] = rd.towers[id]);
        if (id === 'D1' || id === 'D2') {
          // 站在塔外的斜角，幫坦克打刺球
          const tw = rd.towers[id === 'D1' ? 'MT' : 'ST'];
          return (goals[id] = add(tw, P(-Math.sign(tw.x) * 2.4, -Math.sign(tw.z) * 2.4)));
        }
        goals[id] = add(rd.group, offs[id]);
      });
      setPlan(planWithWait);
    });
    at(T0 + 9, () => {
      if (state !== 'running') return;
      Object.entries(rd.towers).forEach(([id, p]) => strongFlash(circleMesh(p.x, p.z, TOWER_R, 0xff4050, 0.6)));
      strongFlash(circleMesh(rd.black.x, rd.black.z, BLACK_R, 0x8a1050, 0.6));
      const ok = judge(`死刑塔＋黑圈（第 ${k + 1} 輪）`, (m) => {
        for (const [id, p] of Object.entries(rd.towers)) {
          const inT = dist(m, p) <= TOWER_R;
          if (m.id === id && !inT) return `${who(m)} 沒有踩${id === 'MT' ? '北' : '南'}側的死刑塔：MT 固定踩北側、ST 踩南側，空塔會團滅。`;
          if (m.id !== id && inT) return `${who(m)} 站進${id === 'MT' ? '北' : '南'}側的死刑塔（${where(m)}）：死刑塔只給坦克踩。`;
        }
        if (dist(m, rd.black) <= BLACK_R) return `${who(m)} 被黑圈打到（${where(m)}）：黑圈落地前要離開那一格。`;
        return '';
      });
      if (!ok) return;
      // 刺球、電杖（電杖會擴散雷圈，約 3.5 秒後被遠程打掉）
      Object.values(rd.towers).forEach((p) => {
        const ball = new T.Mesh(new T.IcosahedronGeometry(0.9, 0), new T.MeshStandardMaterial({ color: 0x8a8090, metalness: 0.6, emissive: 0x401010 }));
        ball.position.set(p.x, 1.2, p.z);
        addFx(ball, 6, false);
      });
      const rod = new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 3, 8), new T.MeshStandardMaterial({ color: 0xd0a0ff, emissive: 0x7020c0 }));
      rod.position.set(rd.black.x, 1.5, rd.black.z);
      addFx(rod, 3.5, false);
      const t0 = t;
      const field = circleMesh(rd.black.x, rd.black.z, 1, 0x9a50ff, 0.3, 0.09);
      addFx(field, 3.5, false);
      tick(() => {
        if (state !== 'running' || !field.parent) return true;
        const r = Math.min(4.6, 1.5 + (t - t0) * 0.6);
        field.scale.set(r, 1, r);
        const bad = members.find((m) => dist(m, rd.black) < r);
        if (bad) {
          fail('凶器（電杖雷圈）', [`${who(bad)} 走進電杖的雷圈（${where(bad)}）：雷圈會慢慢擴大，站在外面打電杖。`]);
          return true;
        }
        return false;
      });
    });
  });
  const TEnd = T1 + 3 + 3 * 12;
  at(TEnd, () => {
    if (state !== 'running') return;
    setCast('肆虐的尖嘯', '全屏 AOE：場地恢復，清除所有凶器', 3);
    advice = '';
  });
  at(TEnd + 3, () => {
    if (state !== 'running') return;
    screenFlash();
    gearMeshes.concat(sawMeshes).forEach((g) => removeFx(g));
    bossParts.ring.visible = true;
    setArena('square');
    setPlan((m) => IDLE[m.id]);
    next();
  });
}
