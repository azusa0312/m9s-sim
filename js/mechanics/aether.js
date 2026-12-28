/* =====================================================================
 * 以太流失（切披薩＋十字／叉字點名）
 * 圓形場地被 8 條線分成 8 片 45 度的扇形（扇形中心在正點、斜點）。扇形從 AC 或 BD 方向開始，
 * 兩片相對的一起打，順時針或逆時針一次轉一片，4 次打滿全場（每 2.1 秒一次）。
 * 同時 8 個人分 4 次、每次 1 名坦補＋1 名 DPS 被點名放圓形 AOE（半徑 6），判定後在原地留下十字或叉字裂痕，
 * 14.4 秒後依放下的順序、兩個兩個爆炸成整條直線（寬 10）。
 * 解法（MMW）：全員先站在場邊、兩片扇形的交界線上（MT ST 在北、D3 D4、H1 H2、D1 D2 依序往南），
 * 左右微調橫穿扇形（等旁邊那片打完就走進去）；點名直接在交界線的場邊放。
 * 全部放在交界線上的話，不管十字還是叉字都打不到場中，最後全員到王腳下。
 * ===================================================================== */

// 每個人的交界線角度（場邊）
const PIZZA_LINE = { MT: 337.5, ST: 22.5, D4: 67.5, H2: 112.5, D2: 157.5, D1: 202.5, H1: 247.5, D3: 292.5 };
const PIZZA = { R: 18.2, OFF: 4, MARK_R: 6, HW: 5, GAP: 2.1, FUSE: 14.4 };
const crackDirs = (kind) => (kind === '+' ? [0, 90] : [45, 135]);
function aetherletting(next) {
  bossHome();
  const dir = variant('pizzaVar', ['CW', 'CCW']) === 'CW' ? 1 : -1;
  const th0 = pick([0, 90]); // 從 AC 或 BD 開始
  const T1 = t + 13; // 第一次扇形
  const sectors = (k) => [norm360(th0 + dir * 45 * k), norm360(th0 + dir * 45 * k + 180)];
  const fireAt = (k) => T1 + PIZZA.GAP * k;
  const markAt = (k) => T1 + 2 * (k + 1); // 第 k 次點名判定
  const secTime = {};
  for (let k = 0; k < 4; k++) sectors(k).forEach((a) => (secTime[a] = fireAt(k)));
  setCast('以太流失', `扇形從 ${th0 === 0 ? 'A・C' : 'B・D'} 開始${dir > 0 ? '順' : '逆'}時針轉；8 人都會被點名，放在場邊`, 13);
  advice = '去場邊自己的交界線上，先站晚打的那一側；旁邊那片扇形打完就橫穿進去。';
  const spotFor = (m) => {
    const b = PIZZA_LINE[m.id];
    const L = norm360(b - 22.5),
      R = norm360(b + 22.5);
    const lFirst = secTime[L] < secTime[R];
    const tFirst = Math.min(secTime[L], secTime[R]);
    if (t > markAt(3) + 0.1) return posAt(b, 0.5); // 全部放完：回王腳下
    // 先站晚打的那一側，早打的那片打完就穿過去；兩側都只離交界線一步
    const onR = t < tFirst + 0.05 ? lFirst : !lFirst;
    return posAt(b + (onR ? PIZZA.OFF : -PIZZA.OFF), PIZZA.R);
  };
  setPlan(spotFor);
  for (let k = 0; k < 4; k++) {
    animPizza(fireAt(k), k, sectors(k)[0]);
    animClench(markAt(k) + PIZZA.FUSE, 1.1); // 裂痕兩個兩個引爆
  }
  // 扇形：讀條 9 秒，地上早早就看得到；快打的那一組加亮
  for (let k = 0; k < 4; k++) {
    at(fireAt(k) - 9, () => {
      if (state !== 'running') return;
      sectors(k).forEach((a) => omen(coneMesh(P(0, 0), a, 22.5, 20, 0xff9a3a, 0.16), 9.05));
    });
    at(fireAt(k) - 2.1, () => {
      if (state !== 'running') return;
      sectors(k).forEach((a) => omen(coneMesh(P(0, 0), a, 22.5, 20, 0xff6a2a, 0.24), 2.15));
    });
    at(fireAt(k), () => {
      if (state !== 'running') return;
      const ss = sectors(k);
      ss.forEach((a) => strongFlash(coneMesh(P(0, 0), a, 22.5, 20, 0xff9a3a, 0.5)));
      judge(`以太流失（第 ${k + 1} 次扇形）`, (m) => {
        const a = ss.find((a) => inCone(m, P(0, 0), a, 22.5, 40) && rlen(m) > 0.3);
        return a !== undefined
          ? `${who(m)} 被${dirName(a)}的扇形打到（${where(m)}）：站在交界線旁邊，等旁邊那片打完再穿進去。`
          : '';
      });
    });
  }
  // 點名：4 次，每次 1 名坦補＋1 名 DPS，8 人都會輪到
  const sups = shuffle(['MT', 'ST', 'H1', 'H2']),
    dps = shuffle(['D1', 'D2', 'D3', 'D4']);
  for (let k = 0; k < 4; k++) {
    const ids = [sups[k], dps[k]];
    const marks = [];
    at(markAt(k) - 5, () => {
      if (state !== 'running') return;
      ids.forEach((id) => {
        const m = byId(id);
        setTag(m, `點名 ${k + 1}`, '#c9a0ff');
        const c = ringMesh(0, 0, PIZZA.MARK_R - 0.25, PIZZA.MARK_R, 0xb070ff, 0.9, 0.1);
        omen(c, 5.05);
        tick(() => {
          if (!c.parent) return true;
          c.position.set(m.x, 0.1, m.z);
          return false;
        });
      });
    });
    at(markAt(k), () => {
      if (state !== 'running') return;
      const tg = ids.map(byId);
      tg.forEach((m) => {
        setTag(m, '');
        strongFlash(circleMesh(m.x, m.z, PIZZA.MARK_R, 0xb070ff, 0.5));
        const mk = { p: P(m.x, m.z), kind: pick(['+', 'x']), id: m.id, m };
        const g = new T.Group();
        crackDirs(mk.kind).forEach((a) => g.add(lineMesh(add(mk.p, dirOf(a), -1.6), dirOf(a), 3.2, 0.25, 0xffb040, 0.95, 0.11)));
        addFx(g, 999, false);
        mk.mesh = g;
        marks.push(mk);
      });
      judge('以太流失（點名）', (m) => {
        const src = tg.find((o) => o !== m && dist(o, m) <= PIZZA.MARK_R);
        if (src) return `${who(m)} 被 ${src.id} 的點名打到（${where(m)}）：點名半徑 6 公尺，要和別人分開。`;
        const mk = marks.find((q) => q.m === m);
        if (mk && crackDirs(mk.kind).some((a) => inInfLine(P(0, 0), mk.p, dirOf(a), PIZZA.HW + 0.3)))
          return `${who(m)} 的${mk.kind === '+' ? '十字' : '叉字'}裂痕會掃到場中（${where(m)}）：點名要放在場邊、貼著兩片扇形的交界線，偏掉的話最後王腳下就不安全。`;
        return '';
      });
      if (state === 'running' && k === 3) {
        setCast('裂痕爆炸', '依放下的順序，兩個兩個爆炸成整條直線：全員到王腳下', PIZZA.FUSE);
        advice = '全員到王腳下（場中），十字和叉字都打不到。';
      }
    });
    // 裂痕爆炸：十字＝南北＋東西兩條，叉字＝兩條斜線
    const boom = markAt(k) + PIZZA.FUSE;
    at(boom - 3, () => {
      if (state !== 'running') return;
      marks.forEach((mk) => crackDirs(mk.kind).forEach((a) => omen(infLineMesh(mk.p, dirOf(a), PIZZA.HW, 0xc070ff, 0.2), 3.05)));
    });
    at(boom, () => {
      if (state !== 'running') return;
      marks.forEach((mk) => {
        removeFx(mk.mesh);
        crackDirs(mk.kind).forEach((a) => strongFlash(infLineMesh(mk.p, dirOf(a), PIZZA.HW, 0xc070ff, 0.5)));
      });
      const ok = judge(`以太流失（第 ${k + 1} 組裂痕爆炸）`, (m) => {
        const mk = marks.find((q) => crackDirs(q.kind).some((a) => inInfLine(m, q.p, dirOf(a), PIZZA.HW)));
        return mk ? `${who(m)} 被${mk.kind === '+' ? '十字' : '叉字'}裂痕的直線打到（${where(m)}）：直線寬 10 公尺，放完點名要回到王腳下。` : '';
      });
      if (ok && k === 3) next();
    });
  }
}
