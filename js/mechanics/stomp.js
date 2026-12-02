/* =====================================================================
 * 血魅的靴踏音（擴散黃圈＋爆炸蝙蝠）
 * 王跳到場中放鋼鐵 → 場中出現往外擴散的光圈。場上蝙蝠分內環 2 隻（對角）、中環 4 隻、外環 5 隻（正五邊形），
 * 每隻蝙蝠轉 90 度後、光圈碰到時爆炸（半徑 8）。全員身上有【爆炸蝙蝠】：光圈碰到你時你也會爆炸（半徑 8），
 * 被打到的人得到 2 秒魔法易傷，易傷中再被炸到就死。
 * 解法（MMW）：雙 T 在 A1B2 半場、D1D2 在 3CD4 半場，找內環蝙蝠的初始位置（它轉 90 度後爆炸，所以初始位置安全）。
 *  - MT：鋼鐵判定後立刻衝到王腳下撞掉 BUFF，之後待在王身邊。
 *  - ST：一直站在內環蝙蝠的初始點等光圈（吃到 MT 的爆炸沒關係，易傷會在光圈到之前消失）。
 *  - D1D2：先站另一隻內環蝙蝠的初始點，光圈接近時往後退，等內環蝙蝠爆炸後 D1 左、D2 右繞到相鄰標點進圈。
 *  - 遠程：D3 左上、D4 右上、H1 左下、H2 右下，在場邊避開中環／外環蝙蝠，等光圈自己擴散過來。
 * ===================================================================== */

const STOMP = {
  CH_R: 8, // 王的鋼鐵半徑
  V: 2.2, // 光圈擴散速度（公尺／秒）
  BOOM_R: 8, // 蝙蝠與玩家的爆炸半徑
  RINGS: [
    { r: 7, n: 2 },
    { r: 13, n: 4 },
    { r: 19, n: 5 },
  ],
  VULN: 2,
};
// 產生蝙蝠配置：回傳每隻蝙蝠的初始角、轉完的角、所在環
function stompLayout() {
  const rd = pick([1, -1]);
  const inner0 = rand(4) * 45; // 內環：對角的兩個標點方向
  const bats = [];
  STOMP.RINGS.forEach((ring, ri) => {
    const a0 = ri === 0 ? inner0 : rand(ri === 1 ? 4 : 8) * (ri === 1 ? 22.5 : 9);
    for (let k = 0; k < ring.n; k++) {
      const a = norm360(a0 + (k * 360) / ring.n);
      bats.push({ ri, r: ring.r, a, a1: norm360(a + rd * 90) });
    }
  });
  return { rd, bats };
}
// 內環蝙蝠：哪一隻在 A1B2 半場（雙 T 用）、哪一隻在 3CD4 半場（D1D2 用）
function innerAngles(L) {
  const inner = L.bats.filter((b) => b.ri === 0).map((b) => b.a);
  const tSide = inner.find((a) => norm360(a + 45) < 180);
  return { aT: tSide, aD: norm360(tSide + 180) };
}
// 遠程的等待點：在自己的角落附近
// 方形場地：避開中環／外環蝙蝠的爆炸，在角落等光圈自己擴散過來（cross = false）
// 圓形場地：沒有角落可躲外環，改成避開中環、等中環炸完再往場中走、途中撞圈（cross = true）
const STOMP_CORNER = { D3: 315, D4: 45, H1: 225, H2: 135 };
function rangedSpots(L, cross) {
  const booms = L.bats.filter((b) => (cross ? b.ri === 1 : b.ri > 0)).map((b) => posAt(b.a1, b.r));
  const res = {};
  for (const id in STOMP_CORNER) {
    const c = STOMP_CORNER[id];
    let best = null,
      bd = 1e9;
    for (let da = -32; da <= 32; da += 4) {
      const a = c + da,
        R = arenaReach(a);
      for (let r = R; r >= (cross ? 15 : 14); r -= 1.5) {
        const p = posAt(a, r);
        if (booms.some((b) => dist(b, p) < STOMP.BOOM_R + 1.6)) continue;
        // 遠程彼此也要離 8 公尺以上（同時被光圈碰到會互炸）
        if (Object.values(res).some((q) => dist(q, p) < STOMP.BOOM_R + 1.5)) continue;
        const score = Math.abs(da) * 0.08 + (R - r);
        if (score < bd) {
          bd = score;
          best = p;
        }
        break;
      }
    }
    if (!best) return null;
    res[id] = best;
  }
  return res;
}

function vampStomp(next) {
  // 配置必須讓四個遠程都找得到安全點（找不到就重抽）
  const cross = ARENA.shape === 'round';
  let L, rs;
  for (let i = 0; i < 200; i++) {
    L = stompLayout();
    rs = rangedSpots(L, cross);
    if (rs) break;
  }
  if (!rs) rs = Object.fromEntries(Object.entries(STOMP_CORNER).map(([id, a]) => [id, posAt(a, arenaReach(a))]));
  const { aT, aD } = innerAngles(L);
  const T0c = t + 5; // 鋼鐵
  const T0 = T0c + 0.5; // 光圈開始擴散
  const R = () => Math.max(0, (t - T0) * STOMP.V);
  const boomAt = (r) => T0 + r / STOMP.V;
  const maxR = ARENA.shape === 'round' ? ROUND_R : 28.5;
  const tInner = boomAt(7);

  bossHome();
  moveBoss(0, 0, 0.8);
  setCast('血魅的靴踏音', '鋼鐵 → 光圈往外擴散：碰到蝙蝠和你都會爆炸', 5);
  advice = cross
    ? '雙 T 在 A1B2 半場、D1D2 在 3CD4 半場，找內環蝙蝠的初始位置；遠程避開中環蝙蝠，等中環炸完往場中走、途中撞圈（圓形場地沒有角落躲外環）。'
    : '雙 T 在 A1B2 半場、D1D2 在 3CD4 半場，找內環蝙蝠的初始位置；遠程去自己的角落，避開蝙蝠等光圈。';
  members.forEach((m) => {
    m.boomed = false;
    setTag(m, '蝙蝠', '#f0a0d0');
  });
  // 蝙蝠模型：先在初始位置，爆炸前 2 秒開始轉 90 度
  L.bats.forEach((b) => {
    b.texp = boomAt(b.r);
    b.mesh = batModel(1.2);
    addFx(b.mesh, b.texp - t + 0.2, false);
    const p = posAt(b.a, b.r);
    b.mesh.position.set(p.x, 0, p.z);
    tick(() => {
      if (!b.mesh.parent) return true;
      const k = Math.min(1, Math.max(0, (t - (b.texp - 2)) / 2));
      const q = posAt(b.a + L.rd * 90 * k, b.r);
      b.mesh.position.set(q.x, 0, q.z);
      b.mesh.rotation.y = t * 3;
      return false;
    });
    at(b.texp - 1.2, () => state === 'running' && omen(circleMesh(posAt(b.a1, b.r).x, posAt(b.a1, b.r).z, STOMP.BOOM_R, 0xff6ab0, 0.18), 1.25));
  });
  const ch = omen(circleMesh(0, 0, STOMP.CH_R, 0xff7a3a, 0.35), 5.05);

  // NPC 站位
  const wait = {
    MT: posAt(aT, STOMP.CH_R + 0.8),
    ST: posAt(aT, STOMP.CH_R + 0.8),
    D1: posAt(aD, STOMP.CH_R + 0.8),
    D2: posAt(aD, STOMP.CH_R + 0.8),
  };
  const side = { D1: -1, D2: 1 }; // D1 左（逆時針）、D2 右（順時針），以面向場中為準
  setPlan((m) => {
    if (rs[m.id]) return cross && t > T0 + 13 / STOMP.V + 0.05 ? posAt(angOfPt(rs[m.id]), 9) : rs[m.id];
    if (t < T0c) return add(wait[m.id], dirOf(m.id === 'MT' || m.id === 'D1' ? aT - 90 : aT + 90), 0.6);
    // 內環蝙蝠轉完後的爆炸會蓋到場中，MT 撞完先回到初始點附近，內環炸完再回王身邊
    if (m.id === 'MT') return !m.boomed ? posAt(aT, 0.8) : t < tInner + 0.1 ? posAt(aT - 8, 6.2) : posAt(aT, 3);
    if (m.id === 'ST') return m.boomed ? posAt(aT + 6, 3.2) : posAt(aT, 7.5);
    // D1 D2
    const s = side[m.id];
    if (t < tInner - 1.3) return posAt(aD + s * 6, 7.6);
    if (t < tInner + 0.1) return posAt(aD + s * 30, 11.5);
    return m.boomed ? posAt(aD + s * 50, 3.5) : posAt(aD + s * 50, 4);
  });

  at(T0c, () => {
    if (state !== 'running') return;
    removeFx(ch);
    strongFlash(circleMesh(0, 0, STOMP.CH_R, 0xff7a3a, 0.55));
    judge('血魅的靴踏音（鋼鐵）', (m) =>
      dist(m, P(0, 0)) < STOMP.CH_R ? `${who(m)} 被王的鋼鐵打到（${where(m)}）：鋼鐵半徑約 ${STOMP.CH_R} 公尺，先站在外面。` : '',
    );
  });
  // 光圈
  const ringFx = ringMesh(0, 0, 0.94, 1, 0xfff0a0, 0.9, 0.12);
  ringFx.renderOrder = 9;
  addFx(ringFx, maxR / STOMP.V + 6.5, false);
  ringFx.visible = false;
  const boomPlayer = (m) => {
    m.boomed = true;
    setTag(m, '');
    strongFlash(circleMesh(m.x, m.z, STOMP.BOOM_R, 0xffb040, 0.4));
    const c = { x: m.x, z: m.z };
    const hit = members.filter((o) => dist(o, c) <= STOMP.BOOM_R);
    const dead = hit.filter((o) => hasVuln(o));
    if (dead.length)
      return fail(
        '血魅的靴踏音',
        dead.map((o) =>
          o === m
            ? `${who(o)} 在易傷還沒消失時撞到光圈（${where(o)}）：剛被別人的爆炸打到，要等 2 秒易傷消失再撞。`
            : `${who(o)} 被 ${m.id} 的爆炸打到時身上還有易傷（${where(o)}）：連吃兩次爆炸會死，要和其他人錯開。`,
        ),
      );
    hit.forEach((o) => giveVuln(o, STOMP.VULN));
  };
  tick(() => {
    if (state !== 'running') return true;
    if (t < T0) return false;
    const r = R();
    ringFx.visible = true;
    ringFx.scale.set(Math.max(0.01, r), 1, Math.max(0.01, r));
    members.forEach((m) => {
      if (!m.boomed && rlen(m) <= r) boomPlayer(m);
    });
    return r > maxR + 1;
  });
  // 蝙蝠爆炸
  const byTime = {};
  L.bats.forEach((b) => (byTime[b.texp.toFixed(2)] = (byTime[b.texp.toFixed(2)] || []).concat(b)));
  Object.values(byTime).forEach((list) =>
    at(list[0].texp, () => {
      if (state !== 'running') return;
      const ps = list.map((b) => posAt(b.a1, b.r));
      ps.forEach((p) => strongFlash(circleMesh(p.x, p.z, STOMP.BOOM_R, 0xff4aa0, 0.45)));
      const ringName = ['內環', '中環', '外環'][list[0].ri];
      judge('血魅的靴踏音（蝙蝠爆炸）', (m) => {
        const p = ps.find((p) => dist(p, m) <= STOMP.BOOM_R);
        return p
          ? `${who(m)} 被${ringName}蝙蝠的爆炸打到（${where(m)}）：蝙蝠會轉 90 度再爆炸，${list[0].ri === 0 ? '內環蝙蝠的初始位置才是安全點' : '要提前看它轉到哪裡'}。`
          : '';
      });
    }),
  );
  at(T0 + (maxR + 1) / STOMP.V + 0.3, () => {
    if (state !== 'running') return;
    members.forEach((m) => setTag(m, ''));
    next();
  });
}
