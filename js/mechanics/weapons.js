/* =====================================================================
 * 凶器階段（肆虐的尖嘯 → 死刑塔＋黑圈 ×3）
 * 場地變成寬 20、長 40 的長方形（2 欄 × 4 排，每格 10 公尺），王固定在場中、變成無目標圈。
 * - 齒輪（5×5）：從東北角、西南角出發，左右兩半各一個，順時針繞圈。每一半分成外側、內側兩條寬 5 的跑道：
 *   右半外側往南、內側往北；左半外側往北、內側往南。
 * - 電鋸（長 10、寬 5）：在第 1、2 排之間與第 3、4 排之間橫向來回，北邊那支從西側、南邊那支從東側出發。
 *   碰到齒輪或電鋸會吃裂傷 DOT（這裡算失敗）。
 * - 每輪：上半場、下半場各一座死刑塔（半徑 3，兩座之間至少隔一排），加一個黑圈（半徑 3，前兩輪一定在中間四格）。
 *   死刑塔踩完變成刺球、黑圈落地變成電杖（雷圈從半徑 3 開始每秒擴大 0.5，踩進去會吃 DOT）。
 * - 每輪之間王會讀【魅亡之音】。
 * 解法（MMW）：MT 固定踩北側的塔、ST 踩南側，D1 幫 MT 打刺球、D2 幫 ST；H1 H2 D3 D4 在中間格子集火電杖。
 * 範圍是查到的數值；齒輪、電鋸的速度（每秒約 4 公尺）和回頭時間是從影片量的。
 * ===================================================================== */

const W_CELL = (c, r) => P(-5 + c * 10, -15 + r * 10);
const WP = { V: 4, DELAY: 6, GEAR: 2.5, SAW_L: 5, SAW_W: 2.5, GZ: 29.5, SX: 27 };
// 齒輪位置：s＝已經走的距離。跑道會延伸到場外（GZ）再折返
function gearPos(right, s) {
  const k = right ? 1 : -1;
  const path = [P(7.5, -WP.GZ), P(7.5, WP.GZ), P(2.5, WP.GZ), P(2.5, -WP.GZ), P(7.5, -WP.GZ)];
  let d = (s + WP.GZ - 20) % 128;
  for (let i = 0; i < 4; i++) {
    const L = dist(path[i], path[i + 1]);
    if (d <= L) {
      const p = lerpP(path[i], path[i + 1], d / L);
      return P(p.x * k, p.z * k); // 左半和右半互為 180 度旋轉
    }
    d -= L;
  }
  return P(7.5 * k, -WP.GZ * k);
}
// 電鋸：北線（k=0）從西側、南線（k=1）從東側出發，左右來回
function saw2Pos(k, s) {
  const L = 2 * WP.SX,
    u = (s + WP.SX - 20) % (2 * L);
  const x = u < L ? -WP.SX + u : 3 * WP.SX - u;
  return k === 0 ? P(x, -10) : P(-x, 10);
}

/* ---------- 看未來幾秒找路（NPC／自動模式用） ----------
 * 在 1 公尺的格子上，每 0.25 秒走一步，找「未來 7 秒都不會被碰到、又盡量靠近目標」的走法。 */
const NAV = { X: 19, Z: 39, N: 28, DT: 0.25 };
const navP = (i) => P((i % NAV.X) - 9, Math.floor(i / NAV.X) - 19);
const navI = (p) => {
  const x = Math.min(9, Math.max(-9, Math.round(p.x))),
    z = Math.min(19, Math.max(-19, Math.round(p.z)));
  return (z + 19) * NAV.X + x + 9;
};
// blockedAt[k][i]：第 k 步時格子 i 會不會被齒輪／電鋸／雷圈碰到
function navRoute(m, goal, blockedAt, extra) {
  const n = NAV.X * NAV.Z;
  const gd = Float64Array.from({ length: n }, (_, i) => dist(navP(i), goal));
  let cost = new Float64Array(n).fill(Infinity);
  // 起點：附近一格內都可以走過去
  const s0 = navI(m);
  cost[s0] = 0;
  const back = [];
  for (let k = 1; k <= NAV.N; k++) {
    const nc = new Float64Array(n).fill(Infinity),
      from = new Int16Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      if (cost[i] === Infinity) continue;
      const cx = i % NAV.X,
        cz = (i / NAV.X) | 0;
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = cx + dx,
            z = cz + dz;
          if (x < 0 || z < 0 || x >= NAV.X || z >= NAV.Z) continue;
          const j = z * NAV.X + x;
          if (blockedAt[k][j]) continue;
          const c = cost[i] + gd[j] + (dx || dz ? 0.05 : 0);
          if (c < nc[j] && !(extra && extra(navP(j), k))) {
            nc[j] = c;
            from[j] = i;
          }
        }
    }
    back.push(from);
    cost = nc;
  }
  let best = -1;
  for (let i = 0; i < n; i++) if (cost[i] < Infinity && (best < 0 || cost[i] < cost[best])) best = i;
  if (best < 0) return null;
  const path = [best];
  for (let k = back.length - 1; k >= 0; k--) path.unshift(back[k][path[0]]);
  return path.map(navP);
}

function weaponsPhase(next) {
  bossHome();
  animScream(t + 5.9, 1.2);
  setCast('肆虐的尖嘯', '全屏 AOE：場地變成長條，進入凶器階段', 5.9);
  advice = '場地會剩中間兩欄；角落會出現齒輪、格子線上有電鋸，碰到會吃裂傷。';
  const ids = ROLE_IDS;
  setPlan((m) => P(ids.indexOf(m.id) % 2 ? 5 : -5, -3 + Math.floor(ids.indexOf(m.id) / 2) * 2));
  const T1 = t + 5.9;
  const run = (tt) => Math.max(0, tt - T1 - WP.DELAY) * WP.V; // 換場地 6 秒後才開始動
  const hz = {
    gears: (tt = t) => [gearPos(true, run(tt)), gearPos(false, run(tt))],
    saws: (tt = t) => [saw2Pos(0, run(tt)), saw2Pos(1, run(tt))],
  };
  const hitGear = (g, p, mg) => Math.abs(g.x - p.x) < WP.GEAR + mg && Math.abs(g.z - p.z) < WP.GEAR + mg;
  const hitSaw = (s, p, mg) => Math.abs(s.x - p.x) < WP.SAW_L + mg && Math.abs(s.z - p.z) < WP.SAW_W + mg;

  /* ---------- NPC 走位 ---------- */
  let goals = {},
    zones = [], // { p, r, t0, t1, only }：這段時間內不能踩的圓（only：只有這個人要在裡面）
    fields = []; // 雷圈
  const ROD = { R0: 3, GROW: 0.5, WAIT: 3, LIFE: 9 };
  const rodR = (f, tt) => ROD.R0 + Math.max(0, tt - f.t0 - ROD.WAIT) * ROD.GROW;
  // mg：和齒輪／電鋸保持的距離。先找離得遠的走法，找不到才靠近一點
  const grids = {};
  const buildGrid = (mg) => {
    if (grids[mg] && grids[mg].t === t) return grids[mg].g;
    const grid = [];
    grids[mg] = { t, g: grid };
    for (let k = 0; k <= NAV.N; k++) {
      const tt = t + k * NAV.DT;
      const gs = hz.gears(tt),
        ss = hz.saws(tt);
      const fs = fields.filter((f) => tt < f.t1);
      const b = new Uint8Array(NAV.X * NAV.Z);
      for (let i = 0; i < b.length; i++) {
        const p = navP(i);
        if (gs.some((g) => hitGear(g, p, mg)) || ss.some((s) => hitSaw(s, p, mg)) || fs.some((f) => dist(f.p, p) < rodR(f, tt) + 0.8)) b[i] = 1;
      }
      grid.push(b);
    }
    return grid;
  };
  const planNav = (m) => {
    const g = goals[m.id];
    if (!g) return null;
    if (!m.nav || t - m.nav.t >= 0.5 || m.nav.key !== g) {
      const zs = zones.filter((z) => z.t1 > t);
      const extra = (p, k) => {
        const tt = t + k * NAV.DT;
        return zs.some((z) => tt >= z.t0 && tt <= z.t1 && (z.only === m.id ? dist(z.p, p) > z.r - 0.7 : dist(z.p, p) < z.r + 0.7));
      };
      const path = navRoute(m, g, buildGrid(1.4), extra) || navRoute(m, g, buildGrid(0.8), extra) || navRoute(m, g, buildGrid(0.5));
      m.nav = { t, key: g, path };
    }
    if (!m.nav.path) return g;
    const k = (t - m.nav.t) / NAV.DT,
      i = Math.min(NAV.N - 1, Math.floor(k));
    return m.nav.path[i + 1];
  };
  // 模型
  const gearMeshes = [0, 1].map(() => {
    const g = new T.Group();
    const mat = new T.MeshStandardMaterial({ color: 0xcfc6d6, metalness: 0.7, roughness: 0.3, emissive: 0x200810 });
    const disc = new T.Mesh(new T.CylinderGeometry(WP.GEAR, WP.GEAR, 0.4, 16), mat);
    disc.rotation.x = Math.PI / 2;
    disc.position.y = WP.GEAR;
    g.add(disc);
    for (let i = 0; i < 10; i++) {
      const tooth = new T.Mesh(new T.BoxGeometry(0.5, 0.6, 0.45), mat);
      const a = (i / 10) * Math.PI * 2;
      tooth.position.set(Math.cos(a) * (WP.GEAR + 0.2), WP.GEAR + Math.sin(a) * (WP.GEAR + 0.2), 0);
      tooth.rotation.z = a;
      g.add(tooth);
    }
    return g;
  });
  const sawMeshes = [0, 1].map(() => {
    const g = new T.Group();
    const mat = new T.MeshStandardMaterial({ color: 0xe2dbe6, metalness: 0.8, roughness: 0.25, emissive: 0x401020 });
    const bar = new T.Mesh(new T.BoxGeometry(WP.SAW_L * 2, 0.8, 1.2), mat);
    bar.position.y = 0.6;
    g.add(bar);
    for (let i = 0; i < 9; i++) {
      const s = new T.Mesh(new T.ConeGeometry(0.4, 1.8, 5), mat);
      s.position.set(-WP.SAW_L + 0.6 + i * 1.1, 1.7, 0);
      g.add(s);
    }
    return g;
  });
  // 地上的紅色方塊＝實際會碰到的範圍
  gearMeshes.forEach((g) => g.add(rectMesh(-WP.GEAR, WP.GEAR, -WP.GEAR, WP.GEAR, 0xff2040, 0.3, 0.08)));
  sawMeshes.forEach((g) => g.add(rectMesh(-WP.SAW_L, WP.SAW_L, -WP.SAW_W, WP.SAW_W, 0xff2040, 0.3, 0.08)));

  at(T1, () => {
    if (state !== 'running') return;
    screenFlash();
    setArena('rect', { x0: -10, x1: 10, z0: -20, z1: 20 });
    bossParts.ring.visible = false;
    gearMeshes.forEach((g) => addFx(g, 999, false));
    sawMeshes.forEach((g) => addFx(g, 999, false));
    tick(() => {
      if (state !== 'running') return true;
      if (!gearMeshes[0].parent) return true;
      const gs = hz.gears(),
        ss = hz.saws();
      gs.forEach((p, i) => {
        gearMeshes[i].position.set(p.x, 0, p.z);
        gearMeshes[i].children[0].rotation.y = t * 4;
        gearMeshes[i].visible = Math.abs(p.z) < 26;
      });
      ss.forEach((p, i) => {
        sawMeshes[i].position.set(p.x, 0, p.z);
        sawMeshes[i].visible = Math.abs(p.x) < 24;
      });
      if (t < T1 + 1) return false;
      for (const m of members) {
        if (gs.some((g) => hitGear(g, m, 0))) {
          fail('凶器（齒輪）', [`${who(m)} 被齒輪碾到（${where(m)}）：齒輪在左右兩半各自順時針繞圈，跑道寬 5 公尺，站到它現在不走的那條跑道。`]);
          return true;
        }
        const s = ss.find((s) => hitSaw(s, m, 0));
        if (s) {
          fail('凶器（電鋸）', [`${who(m)} 被電鋸割到（${where(m)}）：電鋸在第 ${s.z < 0 ? '1、2' : '3、4'} 排之間的線上來回，格子線兩邊各 2.5 公尺都會被割到。`]);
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
  const HOLE_R = 3;
  const offs = { H1: P(-1.6, -1.2), H2: P(1.6, -1.2), D3: P(-1.6, 1.4), D4: P(1.6, 1.4) };
  const HIT = [12.2, 30.3, 48.4]; // 三輪死刑塔的判定時間（以換場地為 0）
  rounds.forEach((rd, k) => {
    const TH = T1 + HIT[k],
      T0 = TH - 7;
    at(T0, () => {
      if (state !== 'running') return;
      animCommand(TH);
      setCast(`死刑塔＋黑圈（第 ${k + 1} 輪）`, 'MT 踩北側塔、ST 踩南側塔；其他人到中間格子、避開黑圈', 7);
      advice = 'MT 北塔、ST 南塔，D1 跟 MT、D2 跟 ST；H1 H2 D3 D4 在中間沒有黑圈的格子。隨時看齒輪走哪條跑道、電鋸在哪。';
      Object.entries(rd.towers).forEach(([id, p]) => {
        omen(ringMesh(p.x, p.z, TOWER_R - 0.3, TOWER_R, 0xff4050, 0.95, 0.1), 7.05);
        omen(circleMesh(p.x, p.z, TOWER_R, 0xff4050, 0.25, 0.09), 7.05);
        omen(floatLabel(id === 'MT' ? '北塔' : '南塔', '#ffb0b0', p.x, p.z, 2.2, 1), 7.05);
        zones.push({ p, r: TOWER_R, t0: TH - 0.6, t1: TH + 0.2, only: id });
      });
      zones.push({ p: rd.black, r: HOLE_R, t0: TH - 0.6, t1: TH + 1 });
      omen(circleMesh(rd.black.x, rd.black.z, HOLE_R, 0x150010, 0.85, 0.085), 7.05);
      omen(ringMesh(rd.black.x, rd.black.z, HOLE_R - 0.25, HOLE_R, 0xff3070, 0.9, 0.09), 7.05);
      goals = {};
      ids.forEach((id) => {
        if (id === 'MT' || id === 'ST') return (goals[id] = rd.towers[id]);
        if (id === 'D1' || id === 'D2') {
          // 站在塔外靠場中的斜角，幫坦克打刺球
          const tw = rd.towers[id === 'D1' ? 'MT' : 'ST'];
          return (goals[id] = add(tw, P(-Math.sign(tw.x) * 3, -Math.sign(tw.z) * 3)));
        }
        goals[id] = add(rd.group, offs[id]);
      });
      if (planFn !== planNav) setPlan(planNav); // 之後各輪只換目標，走位不中斷
    });
    at(TH, () => {
      if (state !== 'running') return;
      Object.values(rd.towers).forEach((p) => strongFlash(circleMesh(p.x, p.z, TOWER_R, 0xff4050, 0.6)));
      strongFlash(circleMesh(rd.black.x, rd.black.z, HOLE_R, 0x8a1050, 0.6));
      const ok = judge(`死刑塔＋黑圈（第 ${k + 1} 輪）`, (m) => {
        for (const [id, p] of Object.entries(rd.towers)) {
          const inT = dist(m, p) <= TOWER_R;
          if (m.id === id && !inT) return `${who(m)} 沒有踩${id === 'MT' ? '北' : '南'}側的死刑塔：MT 固定踩北側、ST 踩南側，空塔會團滅。`;
          if (m.id !== id && inT) return `${who(m)} 站進${id === 'MT' ? '北' : '南'}側的死刑塔（${where(m)}）：死刑塔只給坦克踩。`;
        }
        if (dist(m, rd.black) <= HOLE_R) return `${who(m)} 被黑圈打到（${where(m)}）：黑圈落地前要離開那一格。`;
        return '';
      });
      if (!ok) return;
      setCast('刺球＋電杖', 'D1 幫 MT、D2 幫 ST 打刺球；遠程集火電杖，雷圈會越來越大', 4);
      advice = '刺球要在讀完前打掉；雷圈會慢慢擴大，站在外面打電杖。繼續閃齒輪和電鋸。';
      Object.values(rd.towers).forEach((p) => {
        const ball = new T.Mesh(new T.IcosahedronGeometry(1.1, 0), new T.MeshStandardMaterial({ color: 0x8a8090, metalness: 0.6, emissive: 0x401010 }));
        ball.position.set(p.x, 1.3, p.z);
        addFx(ball, 10, false);
      });
      const rod = new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 3, 8), new T.MeshStandardMaterial({ color: 0xd0a0ff, emissive: 0x7020c0 }));
      rod.position.set(rd.black.x, 1.5, rd.black.z);
      const f = { p: rd.black, t0: t + 1, t1: t + 1 + ROD.LIFE };
      fields.push(f);
      addFx(rod, 1 + ROD.LIFE, false);
      const mesh = circleMesh(rd.black.x, rd.black.z, 1, 0x9a50ff, 0.3, 0.09);
      addFx(mesh, 1 + ROD.LIFE, false);
      mesh.visible = false;
      tick(() => {
        if (state !== 'running' || t >= f.t1) return true;
        if (t < f.t0) return false;
        const r = rodR(f, t);
        mesh.visible = true;
        mesh.scale.set(r, 1, r);
        const bad = members.find((m) => dist(m, f.p) < r);
        if (bad) {
          fail('凶器（電杖雷圈）', [`${who(bad)} 走進電杖的雷圈（${where(bad)}）：雷圈會慢慢擴大，站在外面打電杖。`]);
          return true;
        }
        return false;
      });
    });
    // 每輪之間的魅亡之音
    if (k < 2) {
      at(TH + 4, () => {
        if (state !== 'running') return;
        animScream(TH + 9);
        setCast('魅亡之音', '全屏 AOE：不用移動，繼續閃齒輪和電鋸', 5);
      });
      at(TH + 9, () => state === 'running' && screenFlash());
    }
  });
  const TEnd = T1 + 72.4;
  at(TEnd - 5.9, () => {
    if (state !== 'running') return;
    animScream(TEnd, 1.2);
    setCast('肆虐的尖嘯', '全屏 AOE：場地恢復，清除所有凶器', 5.9);
    advice = '撐到場地恢復，齒輪和電鋸還在動。';
  });
  at(TEnd, () => {
    if (state !== 'running') return;
    screenFlash();
    gearMeshes.concat(sawMeshes).forEach((g) => removeFx(g));
    bossParts.ring.visible = true;
    setArena('square');
    setPlan((m) => IDLE[m.id]);
    next();
  });
}
