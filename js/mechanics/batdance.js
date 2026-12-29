/* =====================================================================
 * 血蝠死鬥（分攤塔＋蝙蝠轉轉轉）＋嗜血抓撓 ×2
 * 場地兩側出現兩座 4 人分攤塔（A・C 或 B・D）。踩塔後各出現一隻蝙蝠，和踩那座塔的 4 人連線；
 * 離連線的蝙蝠太遠會受到高額傷害。兩隻蝙蝠同時順時針或逆時針繞王轉 180 度，
 * 同時王連續 5 次【嗜血抓撓】：8 道 30 度的扇形（縫只有 15 度寬），每次轉 22.5 度（打完的那片就是下一次的安全區）。
 * 蝙蝠轉到 135 度時頭上出現【鋼鐵】（實心圓）或【月環】（環形）預兆，轉完 180 度後判定。
 * 之後重複一輪（蝙蝠可能繼續同方向，也可能反轉）。
 * 解法（MMW）：MT 組（MT H1 D1 D3）踩 A 或 D 的塔、ST 組（ST H2 D2 D4）踩 B 或 C 的塔。
 *   跟著自己的蝙蝠，靠近王躲扇形；鋼鐵：站在王的目標圈上（蝙蝠和王之間），月環：貼到蝙蝠腳下。
 * ===================================================================== */

const BAT = { TOWER_R: 6, ORBIT: 12, TETHER: 10, CH_R: 7, DN_IN: 4, DN_OUT: 15 };
function bloodyBat(next) {
  bossHome();
  const v = variant('batVar', ['AC', 'BD']);
  const aM0 = v === 'AC' ? 0 : 270,
    aS0 = v === 'AC' ? 180 : 90;
  const towers = { M: posAt(aM0, 12), S: posAt(aS0, 12) };
  const ids = ROLE_IDS;
  const gi = (m) => GROUP_IDS[m.grp].indexOf(m.id);
  const T0 = t,
    TT = T0 + 6.2; // 塔判定；之後的間隔照實戰時間軸
  setCast('血蝠死鬥', `兩座 4 人分攤塔：MT 組踩${dirName(aM0)}（${v === 'AC' ? 'A' : 'D'}）、ST 組踩${dirName(aS0)}（${v === 'AC' ? 'C' : 'B'}）`, 6.2);
  advice = 'MT 組（MT H1 D1 D3）踩 A 或 D 的塔、ST 組（ST H2 D2 D4）踩 B 或 C 的塔；之後跟著自己的蝙蝠躲扇形。';
  Object.values(towers).forEach((p) => {
    omen(ringMesh(p.x, p.z, BAT.TOWER_R - 0.3, BAT.TOWER_R, 0xffd0e0, 0.95, 0.1), 6.25);
    omen(circleMesh(p.x, p.z, BAT.TOWER_R, 0xff7ab0, 0.25, 0.09), 6.25);
    omen(floatLabel('4 人', '#ffd0e0', p.x, p.z, 2.4, 1), 6.25);
  });
  setPlan((m) => add(towers[m.grp], dirOf(gi(m) * 90 + 45), 1.3));

  // 蝙蝠角度：rounds[i] = { ts, te, a0, rd }
  const phi0 = rand(16) * 22.5;
  const rd1 = pick([1, -1]),
    rd2 = pick([1, -1]) * rd1;
  const R = [
    { ts: TT + 5.5, te: TT + 17.1, rd: rd1 },
    { ts: TT + 23.5, te: TT + 35.1, rd: rd2 },
  ];
  const batAng = (g, tt) => {
    let a = g === 'M' ? aM0 : aS0;
    for (const r of R) {
      const k = Math.min(1, Math.max(0, (tt - r.ts) / (r.te - r.ts)));
      a += r.rd * 180 * k;
    }
    return norm360(a);
  };
  const hitT = (k) => (k < 5 ? TT + 7.1 + SCR_T[k] : TT + 25.1 + SCR_T[k - 5]);
  const aoeT = [TT + 19.3, TT + 37.4];
  const kinds = [{ M: pick(['ch', 'dn']), S: pick(['ch', 'dn']) }, { M: pick(['ch', 'dn']), S: pick(['ch', 'dn']) }];

  // 目前要準備的是第幾下扇形（或蝙蝠 AOE）
  const phase = () => {
    for (let k = 0; k < 10; k++) {
      if (k === 5 && t < aoeT[0] + 0.05 && t > hitT(4)) return { aoe: 0 };
      if (t < hitT(k) + 0.05) return { k };
    }
    if (t < aoeT[1] + 0.05) return { aoe: 1 };
    return { done: true };
  };
  const spot = (m) => {
    const ph = phase();
    if (ph.done) return posAt(batAng(m.grp, t), 5);
    if (ph.aoe !== undefined) {
      const ba = batAng(m.grp, aoeT[ph.aoe]);
      return kinds[ph.aoe][m.grp] === 'ch' ? posAt(ba + (gi(m) - 1.5) * 5, 4.2) : add(posAt(ba, BAT.ORBIT), dirOf(gi(m) * 90), 1.2);
    }
    const a = scratchSafe(phi0, ph.k, batAng(m.grp, hitT(ph.k)));
    return posAt(a, 5.5 + gi(m) * 0.7);
  };

  at(TT, () => {
    if (state !== 'running') return;
    Object.values(towers).forEach((p) => strongFlash(circleMesh(p.x, p.z, BAT.TOWER_R, 0xffd0e0, 0.55)));
    const ok = judge('血蝠死鬥（分攤塔）', (m) => {
      const own = towers[m.grp],
        oth = towers[m.grp === 'M' ? 'S' : 'M'];
      if (dist(m, oth) <= BAT.TOWER_R) return `${who(m)} 踩到另一組的塔（${where(m)}）：MT 組踩 A／D、ST 組踩 B／C。`;
      if (dist(m, own) > BAT.TOWER_R) return `${who(m)} 沒有進自己組的分攤塔：${GROUP_NAME[m.grp]}踩${dirName(angOfPt(own))}的塔，4 人一起吃。`;
      return '';
    });
    if (!ok) return;
    // 蝙蝠與連線
    ['M', 'S'].forEach((g) => {
      const b = batModel(1.5);
      addFx(b, 38.5, false);
      const lines = GROUP_IDS[g].map((id) => {
        const l = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]), new T.LineBasicMaterial({ color: 0xff9ad0 }));
        addFx(l, 38.5, false);
        return { l, m: byId(id) };
      });
      tick(() => {
        if (!b.parent) return true;
        const p = posAt(batAng(g, t), BAT.ORBIT);
        b.position.set(p.x, 0, p.z);
        b.rotation.y = t * 2;
        lines.forEach(({ l, m }) => {
          l.geometry.setFromPoints([new T.Vector3(p.x, 1.6, p.z), new T.Vector3(m.x, 1.0, m.z)]);
        });
        return false;
      });
    });
    setCast('嗜血抓撓', '5 連交錯扇形：跟著蝙蝠，每次走進剛打完的那一片', 7.1);
    advice = '跟著自己的蝙蝠、靠近王；每一下打完，走進剛剛被打的那一片扇形。';
    setPlan(spot, 0.1);
    [0, 5].forEach((k) => at(hitT(k) - 3, () => state === 'running' && omen(scratchMesh(phi0, k, 0.25), 3.05)));
  });
  animClench(TT, 2.6);
  // 扇形
  for (let k = 0; k < 10; k++) {
    animClaw(hitT(k), k);
    at(hitT(k), () => {
      if (state !== 'running') return;
      if (k === 5) setCast('嗜血抓撓', '第二輪：蝙蝠可能反方向轉', 2);
      strongFlash(scratchMesh(phi0, k, 0.5));
      judge(`嗜血抓撓（第 ${(k % 5) + 1} 下）`, (m) => {
        if (inScratch(m, phi0, k)) return `${who(m)} 被扇形打到（${where(m)}）：每一下打完，走進剛剛被打的那一片（靠近王比較好躲）。`;
        const bp = posAt(batAng(m.grp, t), BAT.ORBIT);
        if (dist(m, bp) > BAT.TETHER) return `${who(m)} 離自己的蝙蝠太遠（${dist(m, bp).toFixed(1)} 公尺）：要跟著連線的蝙蝠一起轉。`;
        return '';
      });
    });
  }
  // 蝙蝠的鋼鐵／月環
  [0, 1].forEach((i) => {
    at(aoeT[i] - 5.1, () => {
      if (state !== 'running') return;
      ['M', 'S'].forEach((g) => {
        const kd = kinds[i][g];
        const icon = kd === 'ch' ? circleMesh(0, 0, 1.2, 0xff8a3a, 0.9, 0.12) : ringMesh(0, 0, 0.8, 1.4, 0xa070ff, 0.95, 0.12);
        omen(icon, 5.15);
        const lbl = floatLabel(kd === 'ch' ? '鋼鐵' : '月環', kd === 'ch' ? '#ffb070' : '#c8a0ff', 0, 0, 3.4, 1.1);
        omen(lbl, 5.15);
        tick(() => {
          if (!icon.parent) return true;
          const p = posAt(batAng(g, t), BAT.ORBIT);
          icon.position.set(p.x, 0.12, p.z);
          lbl.position.set(p.x, 3.4, p.z);
          return false;
        });
      });
      advice = `蝙蝠頭上：MT 組${kinds[i].M === 'ch' ? '鋼鐵' : '月環'}、ST 組${kinds[i].S === 'ch' ? '鋼鐵' : '月環'}。鋼鐵站王的目標圈上、月環貼到蝙蝠腳下。`;
    });
    at(aoeT[i], () => {
      if (state !== 'running') return;
      const bats = ['M', 'S'].map((g) => ({ g, p: posAt(batAng(g, t), BAT.ORBIT), k: kinds[i][g] }));
      bats.forEach((b) =>
        strongFlash(b.k === 'ch' ? circleMesh(b.p.x, b.p.z, BAT.CH_R, 0xff8a3a, 0.5) : ringMesh(b.p.x, b.p.z, BAT.DN_IN, BAT.DN_OUT, 0xa070ff, 0.5)),
      );
      const ok = judge(`蝙蝠的${i ? '第二次' : '第一次'}鋼鐵／月環`, (m) => {
        for (const b of bats) {
          const d = dist(m, b.p);
          const name = b.g === m.grp ? '自己的' : '另一組的';
          if (b.k === 'ch' && d < BAT.CH_R) return `${who(m)} 被${name}蝙蝠鋼鐵打到（${where(m)}）：鋼鐵要站在王的目標圈上（蝙蝠和王之間）。`;
          if (b.k === 'dn' && d > BAT.DN_IN && d < BAT.DN_OUT)
            return `${who(m)} 被${name}蝙蝠月環打到（${where(m)}）：${b.g === m.grp ? '月環要貼到蝙蝠腳下' : '另一組的月環很大，會蓋到大半個目標圈'}。`;
        }
        return '';
      });
      if (ok && i === 1) at(t + 0.5, () => state === 'running' && next());
    });
  });
}
