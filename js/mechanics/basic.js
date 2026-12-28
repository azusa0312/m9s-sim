/* =====================================================================
 * 基本機制（全程會重複出現）：
 * 魅亡之音、硬核之聲（雙 T 範圍死刑，8 層強化）、粗暴之雨（多段分攤）、
 * 月之半相（看王偏向哪邊，8 層強化）、全場殺傷／閉幕曲／貪欲無厭／肆虐的尖嘯（換場地）、嗜血抓挠
 * ===================================================================== */

function killerVoice(next) {
  raidwide(next, '魅亡之音', '全屏 AOE', 5);
}

/* ---------- 硬核之聲：點 1、2 仇的範圍死刑（附魔法易傷，重疊即死） ---------- */
const HC_R = { normal: 6, big: 15 };
function hardcore(next) {
  bossHome();
  const big = enhanced();
  const r = big ? HC_R.big : HC_R.normal;
  const spot = big
    ? { MT: posAt(315, 18.5), ST: posAt(45, 18.5) }
    : { MT: P(-6, -11), ST: P(6, -11) };
  const tanks = [byId('MT'), byId('ST')];
  setCast(big ? '硬核之聲・強化' : '硬核之聲', big ? '雙 T 超大範圍死刑：坦克分別去西北、東北角落' : '雙 T 範圍死刑：MT 左、ST 右，在場地北側分開', 5);
  advice = big
    ? '強化版死刑範圍非常大：MT 去西北、ST 去東北，其他人全部到南邊。'
    : 'MT 去北側偏左、ST 去北側偏右，兩個死刑不能重疊；其他人到南邊。';
  animHardcore(t + 5, tanks);
  tanks.forEach((m) => setTag(m, '死刑', '#ff8080'));
  const others = ROLE_IDS.filter((id) => id !== 'MT' && id !== 'ST');
  setPlan((m) => {
    if (spot[m.id]) return spot[m.id];
    const i = others.indexOf(m.id);
    return P((i % 3) * 2 - 2, (big ? 14 : 9) + Math.floor(i / 3) * 2);
  });
  at(t + 5, () => {
    if (state !== 'running') return;
    tanks.forEach((tk) => {
      setTag(tk, '');
      strongFlash(circleMesh(tk.x, tk.z, r, 0xff4060, 0.5));
    });
    judge(big ? '硬核之聲・強化' : '硬核之聲', (m) => {
      const hits = tanks.filter((tk) => dist(tk, m) <= r);
      if (m.tank && hits.length > 1) return `${who(m)} 被兩個死刑重疊打到（${where(m)}）：MT、ST 要離開 ${r} 公尺以上。`;
      if (!m.tank && hits.length) return `${who(m)} 被 ${hits[0].id} 的死刑打到（${where(m)}）：死刑範圍半徑 ${r} 公尺，非坦克要離坦克遠一點（到南邊）。`;
      return '';
    }) && (ARENA.shape === 'round' ? pulse('硬核之聲後的黑圈', 0.9, next) : next());
  });
}

/* ---------- 黑圈（圓形場地限定）：wait 秒後出現 8 個，再 4 秒爆炸 ---------- */
function pulse(label, wait, next) {
  setPlan((m) => arenaClamp({ x: IDLE[m.id].x, z: IDLE[m.id].z }));
  at(t + wait, () => {
    if (state !== 'running') return;
    setCast('延遲黑圈', '8 個黑圈延遲爆炸：走開', 4);
    advice = '地上的黑圈（半徑 5）會延遲爆炸，走到沒有黑圈的地方。';
    animClench(t + 4);
    const bc = blackCircles(BLACK_N, 4, label);
    const cache = {};
    setPlan((m) => (cache[m.id] = cache[m.id] || safeSpot(P(m.x, m.z), [bc.hazard])), 0.2);
    at(t + 4.1, () => state === 'running' && next());
  });
}

/* ---------- 粗暴之雨：隨機點一名治療，全員在場中多段分攤 ---------- */
function brutalRain(next, n) {
  bossHome();
  const tg = byId(pick(['H1', 'H2']));
  stackMark(tg);
  animRain(t + 5, n, tg);
  setCast('粗暴之雨', `${tg.id} 點名分攤 ×${n}：全員到場中集合`, 5);
  advice = `全員集合到 ${tg.id} 身邊分攤（一共 ${n} 段）。`;
  const ids = ROLE_IDS;
  setPlan((m) => (m === tg ? P(0, 5) : add(P(0, 5), dirOf(ids.indexOf(m.id) * 45), 1.4)));
  const hit = (k) =>
    at(t + (k === 0 ? 5 : 1), () => {
      if (state !== 'running') return;
      if (!stackHit(`粗暴之雨（第 ${k + 1} 段）`, tg, 8)) return;
      if (k + 1 < n) return hit(k + 1);
      clearStack(tg);
      next();
    });
  hit(0);
}

/* ---------- 月之半相：王偏向的那一側先安全，打完對穿 ---------- */
// opt：{ o: 分界點, s: 王偏向（先安全）的方向, axis: 'EW'|'NS', spots: (m, side) => 位置 }
function halfMoon(next, opt = {}) {
  const big = enhanced();
  const lean = opt.s || (variant('moonVar', ['E', 'W']) === 'E' ? P(1, 0) : P(-1, 0));
  const o = opt.o || P(0, 0);
  if (!opt.o) {
    placeBoss(0, 0, 180); // 王固定在場中，分界線通過場中；身體飄向先安全的那一側
  }
  setLean(lean);
  const c = big ? -TARGET_R : 0;
  const cross = big ? TARGET_R + 2 : 2.5;
  const n1 = { x: -lean.x, z: -lean.z }; // 第一下打的方向（王的另一側）
  const sideTxt = where(add(P(0, 0), lean, 12));
  animSlash(t + 5, n1, true);
  animSlash(t + 8, lean);
  setCast(big ? '月之半相・強化' : '月之半相', `王偏向${sideTxt}側：先打另一側，再打${sideTxt}側`, 5);
  advice = big
    ? `強化版：範圍會蓋過王的目標圈。先站王偏向的${sideTxt}側、目標圈外面，打完再從目標圈外繞到另一側。`
    : `看王偏向哪邊：先站${sideTxt}側，第一下打完馬上穿到另一側。`;
  const ids = ROLE_IDS;
  const spread = (m, sgn) => {
    if (opt.spots) return opt.spots(m, sgn);
    const i = ids.indexOf(m.id);
    const along = { x: -lean.z, z: lean.x };
    return add(add(bPos(), lean, sgn * (cross + 1 + (i % 2) * 1.5)), along, (Math.floor(i / 2) - 1.5) * 2.4);
  };
  setPlan((m) => spread(m, 1));
  at(t + 5, () => {
    if (state !== 'running') return;
    const ob = opt.o ? o : bPos();
    strongFlash(halfMesh(ob, n1, c, 0xff8a3a, 0.5));
    const ok = judge('月之半相（第一下）', (m) =>
      inHalf(m, ob, n1, c)
        ? `${who(m)} 被第一下打到（${where(m)}）：王偏向${sideTxt}側，那一側先安全${big ? '（強化版範圍會蓋過目標圈，要站在目標圈外）' : ''}。`
        : '',
    );
    if (!ok) return;
    advice = '馬上對穿到另一側！';
    setPlan((m) => spread(m, -1), 0.1);
    at(t + 3, () => {
      if (state !== 'running') return;
      strongFlash(halfMesh(ob, lean, c, 0xff8a3a, 0.5));
      setLean(null);
      const ok2 = judge('月之半相（第二下）', (m) =>
        inHalf(m, ob, lean, c) ? `${who(m)} 被第二下打到（${where(m)}）：第一下打完要立刻穿到另一側${big ? '，而且要離開目標圈' : ''}。` : '',
      );
      if (ok2) next();
    });
  });
}

/* ---------- 轉場 AOE ---------- */
function crowdKill(next) {
  raidwide(next, '全場殺傷', '全屏 AOE，王吸收以太：以太增強 +4 層', 5.8, () => (ether += 4), animDrain);
}
// 致命的閉幕曲：場地變圓形，同時出現延遲爆炸的黑圈
function finaleFatale(next) {
  bossHome();
  animFinale(t + 6.1);
  setCast('致命的閉幕曲', '全屏 AOE：場地變成圓形，躲開延遲黑圈', 6.1);
  advice = '場地會變圓形；地上的黑圈會延遲爆炸，走開。';
  setPlan((m) => arenaClamp({ x: IDLE[m.id].x, z: IDLE[m.id].z }));
  at(t + 6.1, () => {
    if (state !== 'running') return;
    screenFlash();
    setArena('round');
    pulse('延遲黑圈', 0.9, next);
  });
}
function insatiable(next) {
  raidwide(next, '貪欲無厭', '全屏 AOE：場地恢復成方形', 6, () => setArena('square'), animDrain);
}
function finaleEnrage(next) {
  raidwide(
    (n) => {
      finishNote = '練習場到此結束：實戰要在【致命的閉幕曲】（狂暴）讀完前打倒王。';
      next(n);
    },
    '致命的閉幕曲',
    '狂暴：讀完全滅',
    10,
    null,
    (when) => animFinale(when, 4),
  );
}

/* ---------- 嗜血抓挠（單獨出現時）：5 次交錯扇形，貼著王左右穿 ---------- */
function bloodyScratch(next) {
  bossHome();
  const phi0 = rand(8) * 45;
  setCast('嗜血抓挠', '5 連交錯扇形：每次打完就穿進剛打完的扇形', 3);
  advice = '靠近王比較好躲：每一下打完，走進剛剛被打的那一片扇形。';
  const ids = ROLE_IDS;
  const spotFor = (m, k) => {
    const base = m.tank ? 0 : 180;
    const a = scratchSafe(phi0, k, base + (ids.indexOf(m.id) % 2 ? 23 : -23));
    return posAt(a, 5.5 + (ids.indexOf(m.id) % 4) * 0.7);
  };
  SCR_T.forEach((s, i) => animClaw(t + 3 + s, i));
  let k = 0;
  setPlan((m) => spotFor(m, k));
  omen(scratchMesh(phi0, 0, 0.25), 3.05);
  const hit = () =>
    at(t + (k === 0 ? 3 : SCR_T[k] - SCR_T[k - 1]), () => {
      if (state !== 'running') return;
      strongFlash(scratchMesh(phi0, k, 0.5));
      const ok = judge(`嗜血抓挠（第 ${k + 1} 下）`, (m) =>
        inScratch(m, phi0, k) ? `${who(m)} 被第 ${k + 1} 下扇形打到（${where(m)}）：每一下打完，走進剛剛被打的那一片。` : '',
      );
      if (!ok) return;
      k++;
      if (k >= 5) return next();
      setPlan((m) => spotFor(m, k), 0.1);
      hit();
    });
  hit();
}
