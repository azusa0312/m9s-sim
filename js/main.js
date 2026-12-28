/* =====================================================================
 * 每幀更新：玩家／NPC 移動、跳躍、讀條與 HUD、提示圈、相機，最後啟動主迴圈
 * ===================================================================== */

let dtRun = 0;
// 可走範圍：依目前的場地形狀；被關進牢籠的人只能在牢籠裡走
function clampArena(p) {
  arenaClamp(p);
  if (p.cage) {
    const d = dist(p, p.cage);
    if (d > p.cage.r) {
      p.x = p.cage.x + ((p.x - p.cage.x) * p.cage.r) / d;
      p.z = p.cage.z + ((p.z - p.cage.z) * p.cage.r) / d;
    }
  }
  return p;
}
function moveToward(m, dt) {
  const dx = m.tx - m.x,
    dz = m.tz - m.z,
    d = Math.hypot(dx, dz);
  if (d < 1e-3) return;
  const s = Math.min(d, SPEED * dt);
  m.x += (dx / d) * s;
  m.z += (dz / d) * s;
}
// 跳躍：只有外觀，不影響判定（跟遊戲一樣）
function jump() {
  if (!player || player.dead || player.y > 0.01) return;
  player.vy = 7.5;
}
function updateJump(m, dt) {
  if (m.y <= 0 && m.vy <= 0) return;
  m.vy -= 24 * dt;
  m.y = Math.max(0, m.y + m.vy * dt);
  if (m.y === 0) m.vy = 0;
}
// 自動模式：玩家角色也照攻略走（設定面板勾選，或測試掛鉤 window.__autopilot）
const autoOn = () => cfg.auto || window.__autopilot;
function updatePlayer(dt) {
  if (player.dead || autoOn()) return;
  let f = 0,
    r = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1;
  if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyD || keys.ArrowRight) r += 1;
  if (keys.KeyA || keys.ArrowLeft) r -= 1;
  f -= touchMove.y;
  r += touchMove.x;
  const l = Math.hypot(f, r);
  if (l < 0.05) return;
  if (l > 1) {
    f /= l;
    r /= l;
  }
  const fx_ = -Math.sin(camYaw),
    fz = -Math.cos(camYaw),
    rx = Math.cos(camYaw),
    rz = -Math.sin(camYaw);
  const spd = SPEED * (sprintLeft() > 0 ? SPRINT.rate : 1);
  player.x += (fx_ * f + rx * r) * spd * dt;
  player.z += (fz * f + rz * r) * spd * dt;
  clampArena(player);
}
function updateNpcs(dt) {
  members.forEach((m) => {
    if ((m.isPlayer && !autoOn()) || m.dead) return;
    if (state === 'running' && planFn && t >= m.reactAt) {
      const p = planFn(m);
      if (p) {
        const c = clampArena({ x: p.x, z: p.z });
        m.tx = c.x;
        m.tz = c.z;
      }
    }
    moveToward(m, dt);
    clampArena(m);
  });
}
function updateCastHud() {
  const c = $('cast');
  if (state !== 'running' || (!cast && !advice)) {
    c.hidden = true;
    return;
  }
  c.hidden = false;
  if (cast) {
    $('castName').innerHTML = `${cast.name}<span>${cast.sub}</span>`;
    $('castFill').style.width = Math.min(100, ((t - cast.start) / cast.len) * 100) + '%';
  } else {
    $('castName').innerHTML = '<span>準備</span>';
    $('castFill').style.width = '0%';
  }
  $('advice').textContent = (cfg.hintMe || cfg.auto) && !player.dead ? advice : '';
}
// 提示圈：玩家該站的位置（金色）
const hintRing = new T.Group();
hintRing.add(ringMesh(0, 0, 0.5, 0.75, 0xffd34a, 0.95, 0.12), circleMesh(0, 0, 0.18, 0xffd34a, 0.95, 0.12));
hintRing.renderOrder = 10;
hintRing.children.forEach((c) => (c.renderOrder = 10));
hintRing.visible = false;
scene.add(hintRing);
function updateHint() {
  // 自動模式也顯示（標出角色接下來要去的位置）；測試掛鉤不顯示
  if (!(cfg.hintMe || cfg.auto) || state !== 'running' || !planFn || window.__autopilot) {
    hintRing.visible = false;
    return;
  }
  const p = planFn(player);
  if (!p) return;
  const c = clampArena({ x: p.x, z: p.z });
  hintRing.visible = true;
  hintRing.position.set(c.x, 0, c.z);
  const s = 1 + Math.sin(performance.now() / 200) * 0.12;
  hintRing.scale.set(s, 1, s);
}
function updateMeHud() {
  if (!player) return;
  $('meRole').textContent = `${player.id}・${GROUP_NAME[player.grp]}${cfg.auto ? '（自動）' : ''}`;
  const left = player.vuln - t;
  $('meDeb').innerHTML =
    (left > 0 && state === 'running' ? `<span class="deb">魔法受傷加重 ${left.toFixed(1)}s</span>` : '') +
    (state === 'running' && ether > 0 ? `<span class="deb eth">王：以太增強 ${ether} 層${ether >= 8 ? '（強化）' : ''}</span>` : '');
  $('meRec').textContent = `通過 ${stats.clears} / 嘗試 ${stats.tries}`;
}
/* ---------- 遊戲 HUD ---------- */
function buildPartyList() {
  var el = $('partyList');
  if (!el) return;
  el.innerHTML = '';
  ['MT','ST','H1','H2','D1','D2','D3','D4'].forEach(function(id) {
    var info = ROLE_INFO[id];
    var m = byId(id);
    var div = document.createElement('div');
    div.className = 'pt-row' + (m && m.isPlayer ? ' pt-me' : '');
    div.id = 'pt-' + id;
    var jc = info.tank ? 'tank' : (info.sup && !info.tank ? 'heal' : 'dps');
    div.innerHTML = '<span class="pt-job ' + jc + '">' + id + '</span><span class="pt-hp"><span class="pt-fill"></span></span>';
    el.appendChild(div);
  });
}
function updatePartyList() {
  if (!members.length) return;
  members.forEach(function(m) {
    var el = document.getElementById('pt-' + m.id);
    if (el) el.classList.toggle('pt-dead', m.dead);
  });
}
function showGameHud() {
  var el = $('gameHud');
  if (el) el.hidden = false;
}
function hideGameHud() {
  var el = $('gameHud');
  if (el) el.hidden = true;
}
function drawMinimap() {
  var cv = $('minimap');
  if (!cv || !cv.offsetWidth) return;
  var g = cv.getContext('2d');
  var W = cv.width, H = cv.height;
  var S = W / 48;
  var cx = W / 2, cy = H / 2;
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(13,5,24,0.85)';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,90,160,0.6)';
  g.lineWidth = 1.5;
  if (ARENA.shape === 'round') {
    g.beginPath();
    g.arc(cx, cy, ROUND_R * S, 0, Math.PI * 2);
    g.stroke();
  } else {
    g.strokeRect(cx + ARENA.x0 * S, cy + ARENA.z0 * S, (ARENA.x1 - ARENA.x0) * S, (ARENA.z1 - ARENA.z0) * S);
  }
  Object.entries(WAYMARKS).forEach(function(e) {
    var w = e[1];
    g.fillStyle = w.col + '88';
    g.beginPath();
    g.arc(cx + w.x * S, cy + w.z * S, 2.5, 0, Math.PI * 2);
    g.fill();
  });
  if (boss.visible) {
    g.fillStyle = '#ff4a6a';
    g.beginPath();
    g.arc(cx + bossSt.x * S, cy + bossSt.z * S, 4, 0, Math.PI * 2);
    g.fill();
  }
  members.forEach(function(m) {
    if (m.dead) return;
    var mx = cx + m.x * S, mz = cy + m.z * S;
    if (m.isPlayer) {
      g.fillStyle = '#e9c46a';
      g.beginPath();
      g.arc(mx, mz, 3.5, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = '#' + ROLE_INFO[m.id].col.toString(16).padStart(6, '0') + 'cc';
      g.beginPath();
      g.arc(mx, mz, 2, 0, Math.PI * 2);
      g.fill();
    }
  });
  g.fillStyle = '#ff5a5a';
  g.font = 'bold 10px sans-serif';
  g.textAlign = 'center';
  g.fillText('N', cx, 10);
}
function updateSprintHud() {
  const left = sprintLeft(),
    wait = sprintWait();
  $('sprint').classList.toggle('on', left > 0);
  $('sprint').classList.toggle('wait', left <= 0 && wait > 0);
  $('sprintCd').textContent = left > 0 ? Math.ceil(left) : wait > 0 ? Math.ceil(wait) : '';
}

function updateCamera() {
  const tx = player.x,
    tz = player.z,
    cp = Math.cos(camPitch);
  camera.position.set(
    tx + Math.sin(camYaw) * cp * camDist,
    Math.sin(camPitch) * camDist + 1 + player.y * 0.5,
    tz + Math.cos(camYaw) * cp * camDist,
  );
  // 王出手時的鏡頭震動
  const k = bossAnim.shake * 0.35;
  camera.position.x += (Math.random() - 0.5) * k;
  camera.position.y += (Math.random() - 0.5) * k;
  camera.lookAt(tx, 1.8 + player.y * 0.5, tz);
}

/* 推進一步模擬：時間軸事件、移動、特效 */
function simulate(dt) {
  dtRun = state === 'running' ? dt : 0;
  if (state === 'running') {
    t += dt;
    while (state === 'running' && events.length && events[0].at <= t) {
      const e = events.shift();
      e.fn();
    }
    if (state === 'running') ticks = ticks.filter((fn) => !fn());
  }
  updateBossAnim(dt);
  updateScene(dt);
  updatePlayer(dt);
  updateNpcs(dt);
  members.forEach((m) => {
    updateJump(m, dt);
    m.obj.position.set(m.x, m.y, m.z);
    animateMember(m, dt);
  });
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    if (state === 'running' && t > f.until) {
      scene.remove(f.obj);
      fx.splice(i, 1);
      continue;
    }
    if (f.fade && f.obj.material)
      f.obj.material.opacity = (f.op0 || 0.55) * Math.max(0, 1 - (t - f.born) / (f.until - f.born));
  }
}

/* 畫面：相機、HUD、渲染 */
function render() {
  updateCamera();
  updateHint();
  updateCastHud();
  updateMeHud();
  updatePartyList();
  drawMinimap();
  updateSprintHud();
  renderer.render(scene, camera);
}

/* 主迴圈。window.__substeps 只給自動測試用（一幀跑多步，加快模擬） */
const clock = new T.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const steps = window.__substeps || 1;
  for (let i = 0; i < steps; i++) simulate(dt);
  render();
  requestAnimationFrame(frame);
}

readCfg();
placeIdle();
requestAnimationFrame(frame);
