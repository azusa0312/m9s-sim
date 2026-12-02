/* =====================================================================
 * 機制清單：全程模式依這個順序執行，也可在「練習範圍」單選（id）或選整段（grp）
 * 順序照 MMW 攻略組文件的文字版時間軸。
 * pre：單選後段機制時，先把場地形狀和以太增強層數調成那個時間點的狀態。
 * ===================================================================== */

const STEPS = [
  // 開場＋電鋸
  { id: 'voice', grp: 'p1', name: '魅亡之音', fn: (n) => killerVoice(n) },
  { id: 'hc1', grp: 'p1', name: '硬核之聲（雙 T 死刑）', fn: (n) => hardcore(n) },
  { id: 'stomp1', grp: 'p1', name: '血魅的靴踏音（方形場地）', fn: (n) => vampStomp(n) },
  { id: 'rain1', grp: 'p1', name: '粗暴之雨 ×3', fn: (n) => brutalRain(n, 3) },
  { id: 'saw', grp: 'p1', name: '電鋸階段（前進＋月之半相＋冲出 ×4）', fn: (n) => sawPhase(n) },
  // 切披薩
  { id: 'crowd1', grp: 'p2', name: '全場殺傷（以太 +4）', fn: (n) => crowdKill(n), pre: () => (ether += 4) },
  { id: 'finale1', grp: 'p2', name: '致命的閉幕曲（場地變圓）', fn: (n) => finaleFatale(n), pre: () => setArena('round') },
  { id: 'aether', grp: 'p2', name: '以太流失（切披薩＋十字／叉字）', fn: (n) => aetherletting(n) },
  { id: 'hc2', grp: 'p2', name: '硬核之聲（雙 T 死刑）', fn: (n) => hardcore(n) },
  { id: 'stomp2', grp: 'p2', name: '血魅的靴踏音（圓形場地）', fn: (n) => vampStomp(n) },
  { id: 'moon1', grp: 'p2', name: '月之半相', fn: (n) => halfMoon(n) },
  { id: 'rain2', grp: 'p2', name: '粗暴之雨 ×4', fn: (n) => brutalRain(n, 4) },
  { id: 'thirst1', grp: 'p2', name: '貪欲無厭（場地恢復）', fn: (n) => insatiable(n), pre: () => setArena('square') },
  // 凶器
  { id: 'weapons', grp: 'p3', name: '凶器階段（死刑塔＋黑圈 ×3）', fn: (n) => weaponsPhase(n) },
  // 笼中地狱～血蝠死斗
  { id: 'crowd2', grp: 'p4', name: '全場殺傷（以太 +4 → 8 層）', fn: (n) => crowdKill(n), pre: () => (ether += 4) },
  { id: 'finale2', grp: 'p4', name: '致命的閉幕曲（場地變圓）', fn: (n) => finaleFatale(n), pre: () => setArena('round') },
  { id: 'cage', grp: 'p4', name: '笼中地狱 ×2＋音速集聚／流散', fn: (n) => hellInACell(n) },
  { id: 'bat', grp: 'p4', name: '血蝠死斗＋嗜血抓挠 ×2', fn: (n) => bloodyBat(n) },
  { id: 'rain3', grp: 'p4', name: '粗暴之雨 ×5', fn: (n) => brutalRain(n, 5) },
  { id: 'stomp3', grp: 'p4', name: '血魅的靴踏音（圓形場地）', fn: (n) => vampStomp(n) },
  { id: 'moon2', grp: 'p4', name: '月之半相・強化', fn: (n) => halfMoon(n) },
  { id: 'hc3', grp: 'p4', name: '硬核之聲・強化', fn: (n) => hardcore(n) },
  { id: 'scratch', grp: 'p4', name: '嗜血抓挠', fn: (n) => bloodyScratch(n) },
  { id: 'thirst2', grp: 'p4', name: '貪欲無厭（場地恢復）', fn: (n) => insatiable(n), pre: () => setArena('square') },
  { id: 'crowd3', grp: 'p4', name: '全場殺傷', fn: (n) => crowdKill(n), pre: () => (ether += 4) },
  { id: 'enrage', grp: 'p4', name: '致命的閉幕曲（狂暴）', fn: (n) => finaleEnrage(n) },
];

// 「練習範圍」選單直接由 STEPS 產生，保證選單和全程順序一致
{
  const sel = $('mode');
  STEPS.forEach((s, i) => {
    const o = document.createElement('option');
    o.value = s.id;
    o.textContent = `${String(i + 1).padStart(2, '0')}　${s.name}`;
    sel.appendChild(o);
  });
}
