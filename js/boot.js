/* =====================================================================
 * 啟動：先載入 Three.js，再依序載入程式檔
 * 程式檔都是一般 <script>（不是 ES module），所以直接雙擊 index.html 也能開。
 * 檔案之間共用全域的函式與常數，下面 APP_FILES 的順序就是執行順序。
 * ===================================================================== */

const APP_FILES = [
  'js/core/constants.js', // 常數、職能、場標、幾何判定
  'js/core/scene.js', // 渲染器、相機、哥德鬥技場、會變形的地板、場標、王
  'js/core/visuals.js', // 共用圖形與特效
  'js/core/anim.js', // 王的動畫與出手特效
  'js/core/members.js', // 8 名隊員（角色模型、頭上職能圖示牌）
  'js/core/engine.js', // 設定、時間軸引擎、成功／失敗
  'js/core/m9.js', // M9S 共用零件
  'js/mechanics/basic.js', // 魅亡之音、硬核之聲、粗暴之雨、月之半相、轉場 AOE、嗜血抓撓
  'js/mechanics/stomp.js', // 血魅的靴踏音
  'js/mechanics/saw.js', // 電鋸階段
  'js/mechanics/aether.js', // 以太流失
  'js/mechanics/weapons.js', // 凶器階段
  'js/mechanics/cage.js', // 籠中地獄
  'js/mechanics/batdance.js', // 血蝠死鬥
  'js/steps.js', // 機制順序清單
  'js/input.js', // 鍵盤、滑鼠、觸控
  'js/main.js', // 每幀更新與主迴圈
  'js/boss_data.js', // 王的模型資料（由 model/vamp.py 產生）
  'js/boss_model.js', // 用模型取代簡易造型的王
];

/* 顯示無法繼續的錯誤，並停止載入後面的檔案 */
window.__fatal = (msg) => {
  const e = document.getElementById('err');
  e.hidden = false;
  e.textContent = msg;
  window.__stopped = true;
};

/* 載入 Three.js：依序嘗試 同站檔案 → cdnjs → jsDelivr → unpkg，每個 6 秒逾時 */
function loadThree(done) {
  const srcs = [
    'three.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/three.js/r152/three.min.js',
    'https://cdn.jsdelivr.net/npm/three@0.152.2/build/three.min.js',
    'https://unpkg.com/three@0.152.2/build/three.min.js',
  ];
  let i = 0;
  (function next() {
    if (window.THREE || i >= srcs.length) return done();
    const sc = document.createElement('script');
    let settled = false;
    const fin = () => {
      if (settled) return;
      settled = true;
      clearTimeout(to);
      window.THREE ? done() : next();
    };
    const to = setTimeout(() => {
      sc.remove();
      fin();
    }, 6000);
    sc.onload = fin;
    sc.onerror = fin;
    sc.src = srcs[i++];
    document.head.appendChild(sc);
  })();
}

/* 本機專用的外觀覆蓋（local/ 不進 git）：只在直接開檔或 localhost 時嘗試，沒有就算了 */
const LOCAL_FILES = ['local/vamp_data.js', 'local/vamp_local.js'];
function loadLocal(files) {
  if (!files.length || !(location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname))) return;
  const sc = document.createElement('script');
  sc.src = files[0];
  sc.onload = () => loadLocal(files.slice(1));
  document.body.appendChild(sc);
}

/* 一個接一個載入（保持順序）；任何一個失敗就停下並顯示訊息 */
function loadApp(files) {
  if (window.__stopped) return;
  if (!files.length) return loadLocal(LOCAL_FILES);
  const sc = document.createElement('script');
  sc.src = files[0];
  sc.onload = () => loadApp(files.slice(1));
  sc.onerror = () => window.__fatal(`程式檔 ${files[0]} 載入失敗，請重新整理。`);
  document.body.appendChild(sc);
}

loadThree(() => {
  if (!window.THREE)
    return window.__fatal(
      '3D 引擎（Three.js）載入失敗：同站檔案與三個 CDN 都連不上。請確認公司網路或擋廣告外掛沒有封鎖，然後重新整理。',
    );
  loadApp(APP_FILES);
});
