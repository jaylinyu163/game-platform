// ── 大厅主逻辑 ────────────────────────────────────────────

const GAME_META = {
  match3:  { icon: '🍬', title: '消消乐',  desc: '三消消除、连击加分！单人挑战高分，或联机比拼谁得分更高。', singleOk: true },
  snake:   { icon: '🐍', title: '贪吃蛇',  desc: '吃食物不断成长，双人联机双蛇对决，碰墙或碰对方即败！', singleOk: true },
  gomoku:  { icon: '⚫', title: '五子棋',  desc: '率先在棋盘上连出五子即获胜，支持 AI 对手或联机对战。', singleOk: true },
  go:      { icon: '🔵', title: '围棋',    desc: '9×9 小棋盘，围地争胜，联机双人对弈。', singleOk: false },
};

let currentGame = null;
let socket = null;
let myRoomCode = null;
let isReady = false;
let isHost = false;

// ── 账号系统 ───────────────────────────────────────────────
let currentUser = null;

async function initAuth() {
  const token = localStorage.getItem('gameToken');
  const guestMode = localStorage.getItem('guestMode');

  if (token) {
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: 'Bearer ' + token }
      });
      if (res.ok) {
        const data = await res.json();
        currentUser = data;
        localStorage.setItem('gameUser', JSON.stringify({ id: data.id, email: data.email, username: data.username }));
        renderLoggedIn(data);
        return;
      }
    } catch {}
    // Token 失效，清除
    localStorage.removeItem('gameToken');
    localStorage.removeItem('gameUser');
  }

  if (guestMode) {
    renderGuest();
  } else {
    // 未登录 → 跳转登录页
    window.location.href = '/login.html';
  }
}

function renderLoggedIn(user) {
  document.getElementById('playerNameDisplay').textContent = user.username;
  document.getElementById('loginStatusIcon').textContent = '✅';
  document.getElementById('editNameBtn').style.display = 'none'; // 账号昵称不在本地改
  document.getElementById('authBtnText').textContent = '🚪 退出';

  // 更新胜场
  let wins = 0;
  if (user.scores) {
    Object.values(user.scores).forEach(s => wins += (s.wins || 0));
  }
  document.getElementById('totalWins').textContent = wins;

  // 更新战绩展示
  const s = user.scores || {};
  setStatVal('best-match3', (s.match3?.best_score || 0));
  setStatVal('best-snake', (s.snake?.best_score || 0));
  setStatVal('best-gomoku', (s.gomoku?.wins || 0));
  setStatVal('best-go', (s.go?.wins || 0));
  setStatVal('stat-match3', (s.match3?.best_score || 0));
  setStatVal('stat-snake', (s.snake?.best_score || 0));
  setStatVal('stat-gomoku', (s.gomoku?.wins || 0));
  setStatVal('stat-go', (s.go?.wins || 0));
  setStatVal('stat-online-wins', wins);
}

function setStatVal(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function renderGuest() {
  currentUser = null;
  document.getElementById('playerNameDisplay').textContent = '游客模式';
  document.getElementById('loginStatusIcon').textContent = '👤';
  document.getElementById('editNameBtn').style.display = 'inline';
  document.getElementById('authBtnText').textContent = '🔑 登录';
  initUI(); // 使用本地存档展示
}

function handleAuthBtn() {
  if (currentUser) {
    // 退出登录
    if (confirm('确认退出登录？')) {
      localStorage.removeItem('gameToken');
      localStorage.removeItem('gameUser');
      localStorage.removeItem('guestMode');
      currentUser = null;
      window.location.href = '/login.html';
    }
  } else {
    window.location.href = '/login.html';
  }
}

// ── 分数上报 ───────────────────────────────────────────────
async function reportScore(game, best_score, wins) {
  const token = localStorage.getItem('gameToken');
  if (!token) return; // 游客不上报
  try {
    await fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ game, best_score, wins })
    });
  } catch {}
}

// ── 存档（本地）──────────────────────────────────────────
const SAVE_KEY = 'gamePlatformSave';
function loadSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } }
function writeSave(data) { const s = loadSave(); Object.assign(s, data); localStorage.setItem(SAVE_KEY, JSON.stringify(s)); }
function getSave(key, def = 0) { return loadSave()[key] ?? def; }

// ── 昵称（游客模式）───────────────────────────────────────
function getPlayerName() {
  if (currentUser) return currentUser.username;
  return getSave('playerName') || '游客' + Math.floor(Math.random() * 9000 + 1000);
}

function showNameModal() {
  if (currentUser) return; // 账号用户不改
  document.getElementById('nameInput').value = getPlayerName();
  document.getElementById('nameModal').style.display = 'flex';
}
function saveName() {
  const v = document.getElementById('nameInput').value.trim();
  if (!v) return;
  writeSave({ playerName: v });
  document.getElementById('playerNameDisplay').textContent = v;
  closeModal('nameModal');
  showToast('昵称已保存 ✅');
}

// ── 本地战绩展示（游客模式）───────────────────────────────
function initUI() {
  const save = loadSave();
  setStatVal('best-match3', save.best_match3 || 0);
  setStatVal('best-snake', save.best_snake || 0);
  setStatVal('best-gomoku', save.win_gomoku || 0);
  setStatVal('best-go', save.win_go || 0);
  setStatVal('stat-match3', save.best_match3 || 0);
  setStatVal('stat-snake', save.best_snake || 0);
  setStatVal('stat-gomoku', save.win_gomoku || 0);
  setStatVal('stat-go', save.win_go || 0);
  setStatVal('stat-online-wins', save.online_wins || 0);
  setStatVal('stat-total-games', save.total_games || 0);
  document.getElementById('totalWins').textContent = save.online_wins || 0;
  document.getElementById('playerNameDisplay').textContent = getPlayerName();
}

// ── 打开游戏模态框 ─────────────────────────────────────────
function openGame(gameType) {
  currentGame = gameType;
  const meta = GAME_META[gameType];
  document.getElementById('modalGameIcon').textContent = meta.icon;
  document.getElementById('modalGameTitle').textContent = meta.title;
  document.getElementById('modalGameDesc').textContent = meta.desc;
  document.getElementById('onlinePanel').style.display = 'none';
  document.getElementById('createPanel').style.display = 'none';
  document.getElementById('joinPanel').style.display = 'none';
  document.getElementById('waitingRoom').style.display = 'none';
  document.getElementById('modalError').style.display = 'none';
  const singleBtn = document.querySelector('.btn-single');
  singleBtn.style.display = meta.singleOk ? '' : 'none';
  document.getElementById('gameModal').style.display = 'flex';
}

// ── 单人模式 ───────────────────────────────────────────────
function startSinglePlayer() {
  closeModal('gameModal');
  navigateToGame(currentGame, { mode: 'single' });
}

// ── 联机面板 ───────────────────────────────────────────────
function showOnlinePanel(type) {
  document.getElementById('onlinePanel').style.display = 'block';
  document.getElementById('createPanel').style.display = type === 'create' ? 'block' : 'none';
  document.getElementById('joinPanel').style.display = type === 'join' ? 'block' : 'none';
  document.getElementById('waitingRoom').style.display = 'none';
}

// ── Socket 连接 ────────────────────────────────────────────
function ensureSocket() {
  if (socket && socket.connected) return;
  socket = io();
  bindSocketEvents();
}

function bindSocketEvents() {
  socket.on('room_created', ({ code, room }) => {
    myRoomCode = code;
    isHost = true;
    showWaitingRoom(room);
  });

  socket.on('player_joined', ({ room }) => {
    updateWaitingRoom(room);
    document.getElementById('readyBtn').style.display = 'block';
    document.getElementById('waitingHint').textContent = '🎉 好友已加入！点击"准备就绪"开始游戏';
  });

  socket.on('room_update', ({ room }) => updateWaitingRoom(room));

  socket.on('game_start', (payload) => {
    closeModal('gameModal');
    navigateToGame(payload.gameType, { mode: 'online', roomCode: myRoomCode, players: payload.players });
  });

  socket.on('player_left', ({ msg }) => {
    showError(msg);
    isReady = false;
    document.getElementById('readyBtn').classList.remove('is-ready');
  });

  socket.on('chat_msg', ({ from, msg, time }) => {
    const area = document.getElementById('chatArea');
    const div = document.createElement('div');
    div.className = 'chat-msg';
    div.innerHTML = `<span class="from">${from}</span>: ${msg} <span class="time">${time}</span>`;
    area.appendChild(div);
    area.scrollTop = area.scrollHeight;
  });

  socket.on('error', ({ msg }) => showError(msg));
}

function createRoom() {
  ensureSocket();
  socket.emit('create_room', { gameType: currentGame, playerName: getPlayerName() });
}

function joinRoom() {
  const code = document.getElementById('roomCodeInput').value.trim().toUpperCase();
  if (code.length !== 6) { showError('请输入6位邀请码'); return; }
  ensureSocket();
  myRoomCode = code;
  isHost = false;
  socket.emit('join_room', { code, playerName: getPlayerName() });
  socket.once('player_joined', ({ room }) => {
    showWaitingRoom(room);
    document.getElementById('readyBtn').style.display = 'block';
  });
}

function showWaitingRoom(room) {
  document.getElementById('createPanel').style.display = 'none';
  document.getElementById('joinPanel').style.display = 'none';
  document.getElementById('waitingRoom').style.display = 'block';
  document.getElementById('displayRoomCode').textContent = room.code;
  updateWaitingRoom(room);
  if (isHost) {
    document.getElementById('readyBtn').style.display = room.players.length >= 2 ? 'block' : 'none';
    document.getElementById('waitingHint').textContent = room.players.length < 2
      ? '⏳ 等待好友加入...' : '🎉 好友已加入！点击"准备就绪"开始游戏';
  }
}

function updateWaitingRoom(room) {
  const list = document.getElementById('playersList');
  list.innerHTML = '';
  room.players.forEach(p => {
    const chip = document.createElement('div');
    chip.className = 'player-chip' + (p.ready ? ' ready' : '');
    chip.textContent = (p.ready ? '✅ ' : '⏳ ') + p.name;
    list.appendChild(chip);
  });
  if (room.players.length >= 2 && isHost) {
    document.getElementById('readyBtn').style.display = 'block';
  }
}

function toggleReady() {
  if (!socket) return;
  isReady = !isReady;
  const btn = document.getElementById('readyBtn');
  btn.textContent = isReady ? '❌ 取消准备' : '✅ 准备就绪';
  btn.classList.toggle('is-ready', isReady);
  socket.emit('player_ready');
}

function copyRoomCode() {
  if (!myRoomCode) return;
  navigator.clipboard.writeText(myRoomCode).then(() => showToast('邀请码已复制！发给好友吧 🎉'));
}

function sendChat() {
  const input = document.getElementById('chatInput');
  const msg = input.value.trim();
  if (!msg || !socket) return;
  socket.emit('chat_msg', { msg });
  input.value = '';
}

function navigateToGame(gameType, opts) {
  // 把 reportScore 函数名挂到 sessionStorage（游戏页面完成后回调）
  sessionStorage.setItem('gameOpts', JSON.stringify(opts));
  if (socket) sessionStorage.setItem('socketId', socket.id);
  window.location.href = `/games/${gameType}.html`;
}

// ── 工具 ───────────────────────────────────────────────────
function closeModal(id) { document.getElementById(id).style.display = 'none'; }
function showError(msg) {
  const el = document.getElementById('modalError');
  el.textContent = '⚠️ ' + msg;
  el.style.display = 'block';
}

let toastTimer = null;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

document.querySelectorAll('.modal-overlay').forEach(el => {
  el.addEventListener('click', (e) => { if (e.target === el) el.style.display = 'none'; });
});

// ── 全局 reportScore 供游戏页面用 ─────────────────────────
window.reportScore = reportScore;

// ── 启动 ───────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  initAuth();
});
