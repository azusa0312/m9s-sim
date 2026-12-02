/* =====================================================================
 * 以太流失（切披薩＋十字／叉字點名）
 * 圓形場地被 8 條線分成 8 片 45 度的扇形（扇形中心在正點、斜點）。扇形從 AC 或 BD 方向開始，
 * 兩片相對的一起打，順時針或逆時針一次轉一片，4 次打滿全場。
 * 同時每次點名 1 名坦補＋1 名 DPS 放圓形 AOE，判定後在原地留下十字或叉字裂痕，最後裂痕爆炸成整條直線。
 * 解法（MMW）：全員先站在場邊、兩片扇形的交界線上（MT ST 在北、D3 D4、H1 H2、D1 D2 依序往南），
 * 左右微調橫穿扇形（等旁邊那片打完就走進去）；點名直接在場邊放。最後全員到王腳下（場中一定安全）。
 * ===================================================================== */

// 每個人的交界線角度（場邊）
const PIZZA_LINE = { MT: 337.5, ST: 22.5, D4: 67.5, H2: 112.5, D2: 157.5, D1: 202.5, H1: 247.5, D3: 292.5 };
const PIZZA_R = 17.5;
function aetherletting(next) {
  bossHome();
  const dir = variant('pizzaVar', ['CW', 'CCW']) === 'CW' ? 1 : -1;
  const th0 = pick([0, 90]); // 從 AC 或 BD 開始
  const T1 = t + 5,
    GAP = 2.2;
  // 第 k 次打的兩片扇形中心
  const sectors = (k) => [norm360(th0 + dir * 45 * k), norm360(th0 + dir * 45 * k + 180)];
  const fireAt = (k) => T1 + GAP * k;
  // 每片扇形什麼時候打
  const lastMark = T1 + 1.1 + 4.4; // 第二次點名判定
  const secTime = {};
  for (let k = 0; k < 4; k++) sectors(k).forEach((a) => (secTime[a] = fireAt(k)));
  setCast('以太流失', `扇形從 ${th0 === 0 ? 'A・C' : 'B・D'} 開始${dir > 0 ? '順' : '逆'}時針轉；點名在場邊放`, 5);
  advice = '去場邊自己的交界線上；旁邊那片扇形打完就橫穿進去。';
  // 站位：在交界線 b 的兩側。先站「晚打」的那一片，等「早打」的那片打完再穿進去
  const spotFor = (m) => {
    const b = PIZZA_LINE[m.id];
    const L = norm360(b - 22.5),
      R = norm360(b + 22.5);
    const first = secTime[L] < secTime[R] ? L : R,
      later = first === L ? R : L;
    const tFirst = secTime[first],
      tLater = secTime[later];
    if (t < tFirst + 0.05) return posAt(b + (later === R ? 9 : -9), PIZZA_R);
    // 早打的那片打完就穿進去，一直待在場邊到扇形全部打完、點名也放完
    if (t < Math.max(tLater, fireAt(3), lastMark) + 0.3) return posAt(b + (first === R ? 9 : -9), PIZZA_R);
    return posAt(b, 1.5); // 全部打完：回王腳下
  };
  setPlan(spotFor);
  // 扇形預兆：打之前 2.4 秒出現
  for (let k = 0; k < 4; k++) {
    at(fireAt(k) - 2.4, () => {
      if (state !== 'running') return;
      sectors(k).forEach((a) => omen(coneMesh(P(0, 0), a, 22.5, 22, 0xff9a3a, 0.28), 2.45));
    });
    at(fireAt(k), () => {
      if (state !== 'running') return;
      const ss = sectors(k);
      ss.forEach((a) => strongFlash(coneMesh(P(0, 0), a, 22.5, 22, 0xff9a3a, 0.5)));
      judge(`以太流失（第 ${k + 1} 次扇形）`, (m) => {
        const a = ss.find((a) => inCone(m, P(0, 0), a, 22.5, 30) && rlen(m) > 0.8);
        return a !== undefined
          ? `${who(m)} 被${dirName(a)}的扇形打到（${where(m)}）：站在交界線上，等旁邊那片打完再穿進去。`
          : '';
      });
    });
  }
  // 點名：兩次，各 1 名坦補＋1 名 DPS
  const sups = shuffle(['MT', 'ST', 'H1', 'H2']),
    dps = shuffle(['D1', 'D2', 'D3', 'D4']);
  const waves = [
    [sups[0], dps[0]],
    [sups[1], dps[1]],
  ];
  const marks = [];
  const MARK_R = 5;
  waves.forEach((w, wi) => {
    const when = T1 + 1.1 + wi * 4.4;
    at(when - 4, () => {
      if (state !== 'running') return;
      w.forEach((id) => {
        const m = byId(id);
        setTag(m, '點名', '#c9a0ff');
        const c = ringMesh(0, 0, MARK_R - 0.25, MARK_R, 0xb070ff, 0.9, 0.1);
        omen(c, 4.05);
        tick(() => {
          if (!c.parent) return true;
          c.position.set(m.x, 0.1, m.z);
          return false;
        });
      });
    });
    at(when, () => {
      if (state !== 'running') return;
      const tg = w.map(byId);
      tg.forEach((m) => {
        setTag(m, '');
        strongFlash(circleMesh(m.x, m.z, MARK_R, 0xb070ff, 0.5));
        const kind = pick(['+', 'x']);
        marks.push({ p: { x: m.x, z: m.z }, kind });
        const g = new T.Group();
        const dirs = kind === '+' ? [0, 90] : [45, 135];
        dirs.forEach((a) => g.add(lineMesh(add(P(m.x, m.z), dirOf(a), -1.6), dirOf(a), 3.2, 0.25, 0xe0b0ff, 0.95, 0.11)));
        addFx(g, 999, false);
        marks[marks.length - 1].mesh = g;
      });
      judge('以太流失（點名）', (m) => {
        const own = tg.includes(m);
        if (own && rlen(m) < PIZZA_R - 3) return `${who(m)} 的點名放在場內（${where(m)}）：點名要放在場邊，之後的十字／叉字才打不到場中。`;
        const src = tg.find((o) => o !== m && dist(o, m) <= MARK_R);
        return src ? `${who(m)} 被 ${src.id} 的點名打到（${where(m)}）：點名的人要和別人分開。` : '';
      });
    });
  });
  // 裂痕爆炸：十字＝南北＋東西兩條，叉字＝兩條斜線
  const tBoom = fireAt(3) + 3.6;
  at(tBoom - 2.5, () => {
    if (state !== 'running') return;
    setCast('裂痕爆炸', '十字／叉字裂痕會變成整條直線：全員到王腳下', 2.5);
    advice = '全員到王腳下（場中），十字和叉字都打不到。';
    marks.forEach((mk) =>
      (mk.kind === '+' ? [0, 90] : [45, 135]).forEach((a) => omen(infLineMesh(mk.p, dirOf(a), 2.5, 0xc070ff, 0.25), 2.55)),
    );
  });
  at(tBoom, () => {
    if (state !== 'running') return;
    const lines = [];
    marks.forEach((mk) => {
      removeFx(mk.mesh);
      (mk.kind === '+' ? [0, 90] : [45, 135]).forEach((a) => {
        lines.push({ o: mk.p, d: dirOf(a), kind: mk.kind });
        strongFlash(infLineMesh(mk.p, dirOf(a), 2.5, 0xc070ff, 0.55));
      });
    });
    const ok = judge('以太流失（裂痕爆炸）', (m) => {
      const l = lines.find((l) => inInfLine(m, l.o, l.d, 2.5));
      return l ? `${who(m)} 被${l.kind === '+' ? '十字' : '叉字'}裂痕的直線打到（${where(m)}）：最後要回到王腳下。` : '';
    });
    if (ok) next();
  });
}
