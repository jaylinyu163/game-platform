const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const JWT_SECRET = process.env.JWT_SECRET || 'game_platform_secret_2024';
const PORT = process.env.PORT || 3000;

// ── 数据库初始化 ───────────────────────────────────────────
const db = new Database(path.join(__dirname, 'game_data.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    username TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    game TEXT NOT NULL,
    best_score INTEGER DEFAULT 0,
    wins INTEGER DEFAULT 0,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, game)
  );
`);

// ── 工具函数 ───────────────────────────────────────────────
function calcTotalScore(scoreRows) {
  let total = 0;
  scoreRows.forEach(r => {
    if (r.game === 'match3') total += r.best_score * 1;
    else if (r.game === 'snake') total += r.best_score * 2;
    else if (r.game === 'gomoku') total += r.wins * 100;
    else if (r.game === 'go') total += r.wins * 120;
    total += r.wins * 50; // 联机胜场加成
  });
  return total;
}

function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未登录' });
  }
  try {
    req.user = jwt.verify(auth.slice(7), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Token 无效或已过期' });
  }
}

// ── 中间件 ─────────────────────────────────────────────────
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── 认证 API ───────────────────────────────────────────────
// 注册
app.post('/api/auth/register', (req, res) => {
  const { email, username, password } = req.body;
  if (!email || !username || !password)
    return res.status(400).json({ error: '请填写所有字段' });
  if (!/^[1-9]\d{4,10}@qq\.com$/.test(email))
    return res.status(400).json({ error: '请输入有效的 QQ 邮箱（格式：xxxxx@qq.com）' });
  if (username.length < 2 || username.length > 12)
    return res.status(400).json({ error: '昵称长度 2-12 位' });
  if (password.length < 6)
    return res.status(400).json({ error: '密码至少 6 位' });

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) return res.status(400).json({ error: '该邮箱已被注册' });

  const hash = bcrypt.hashSync(password, 10);
  const result = db.prepare(
    'INSERT INTO users (email, username, password_hash) VALUES (?, ?, ?)'
  ).run(email, username, hash);

  const token = jwt.sign({ id: result.lastInsertRowid, email, username }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token, user: { id: result.lastInsertRowid, email, username } });
});

// 登录
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ error: '请填写邮箱和密码' });

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash))
    return res.status(401).json({ error: '邮箱或密码错误' });

  const token = jwt.sign(
    { id: user.id, email: user.email, username: user.username },
    JWT_SECRET, { expiresIn: '30d' }
  );
  res.json({ token, user: { id: user.id, email: user.email, username: user.username } });
});

// 获取当前用户信息 + 分数
app.get('/api/auth/me', authMiddleware, (req, res) => {
  const user = db.prepare('SELECT id, email, username, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: '用户不存在' });

  const scoreRows = db.prepare('SELECT * FROM scores WHERE user_id = ?').all(req.user.id);
  const scoreMap = {};
  scoreRows.forEach(r => { scoreMap[r.game] = { best_score: r.best_score, wins: r.wins }; });

  res.json({ ...user, scores: scoreMap, total_score: calcTotalScore(scoreRows) });
});

// ── 分数上报 API ───────────────────────────────────────────
app.post('/api/scores', authMiddleware, (req, res) => {
  const { game, best_score, wins } = req.body;
  const validGames = ['match3', 'snake', 'gomoku', 'go'];
  if (!validGames.includes(game))
    return res.status(400).json({ error: '无效的游戏类型' });

  const existing = db.prepare('SELECT * FROM scores WHERE user_id = ? AND game = ?').get(req.user.id, game);
  if (existing) {
    const newBest = Math.max(existing.best_score, best_score || 0);
    const newWins = existing.wins + (wins || 0);
    db.prepare(
      'UPDATE scores SET best_score = ?, wins = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND game = ?'
    ).run(newBest, newWins, req.user.id, game);
  } else {
    db.prepare(
      'INSERT INTO scores (user_id, game, best_score, wins) VALUES (?, ?, ?, ?)'
    ).run(req.user.id, game, best_score || 0, wins || 0);
  }
  res.json({ ok: true });
});

// ── 排行榜 API ─────────────────────────────────────────────
app.get('/api/leaderboard', (req, res) => {
  const game = req.query.game; // 可选：'match3'|'snake'|'gomoku'|'go'|不传=综合

  if (game) {
    // 单游戏榜
    const rows = db.prepare(`
      SELECT u.id, u.username, u.created_at,
             COALESCE(s.best_score,0) as best_score,
             COALESCE(s.wins,0) as wins
      FROM users u
      LEFT JOIN scores s ON s.user_id = u.id AND s.game = ?
      ORDER BY best_score DESC, wins DESC
      LIMIT 50
    `).all(game);
    return res.json(rows.map((r, i) => ({ rank: i + 1, ...r })));
  }

  // 综合榜：先取所有 scores，按用户聚合计算总分
  const allScores = db.prepare(`
    SELECT s.user_id, s.game, s.best_score, s.wins, u.username, u.created_at
    FROM scores s
    JOIN users u ON u.id = s.user_id
  `).all();

  // 包含没有分数的用户也显示
  const allUsers = db.prepare('SELECT id, username, created_at FROM users').all();
  const userMap = {};
  allUsers.forEach(u => { userMap[u.id] = { ...u, scoreRows: [] }; });
  allScores.forEach(s => {
    if (userMap[s.user_id]) userMap[s.user_id].scoreRows.push(s);
  });

  const result = Object.values(userMap).map(u => {
    const totalScore = calcTotalScore(u.scoreRows);
    const scoreMap = {};
    u.scoreRows.forEach(r => { scoreMap[r.game] = { best_score: r.best_score, wins: r.wins }; });
    return { id: u.id, username: u.username, created_at: u.created_at, total_score: totalScore, scores: scoreMap };
  });

  result.sort((a, b) => b.total_score - a.total_score);
  res.json(result.slice(0, 50).map((r, i) => ({ rank: i + 1, ...r })));
});

// ── 房间管理（联机） ───────────────────────────────────────
const rooms = {};

function generateCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

io.on('connection', (socket) => {
  console.log(`[connect] ${socket.id}`);

  socket.on('create_room', ({ gameType, playerName }) => {
    let code;
    do { code = generateCode(); } while (rooms[code]);
    rooms[code] = {
      code, gameType,
      players: [{ id: socket.id, name: playerName || '玩家1', ready: false }],
      started: false, createdAt: Date.now()
    };
    socket.join(code);
    socket.roomCode = code;
    socket.playerName = playerName || '玩家1';
    socket.emit('room_created', { code, room: sanitizeRoom(rooms[code]) });
  });

  socket.on('join_room', ({ code, playerName }) => {
    const room = rooms[code];
    if (!room) { socket.emit('error', { msg: '房间不存在，请检查邀请码' }); return; }
    if (room.players.length >= 2) { socket.emit('error', { msg: '房间已满' }); return; }
    if (room.started) { socket.emit('error', { msg: '游戏已开始' }); return; }
    room.players.push({ id: socket.id, name: playerName || '玩家2', ready: false });
    socket.join(code);
    socket.roomCode = code;
    socket.playerName = playerName || '玩家2';
    io.to(code).emit('player_joined', { room: sanitizeRoom(room) });
  });

  socket.on('player_ready', () => {
    const room = rooms[socket.roomCode];
    if (!room) return;
    const p = room.players.find(p => p.id === socket.id);
    if (p) p.ready = true;
    io.to(socket.roomCode).emit('room_update', { room: sanitizeRoom(room) });
    if (room.players.length === 2 && room.players.every(p => p.ready)) {
      room.started = true;
      io.to(socket.roomCode).emit('game_start', {
        gameType: room.gameType,
        players: room.players.map(p => ({ id: p.id, name: p.name })),
        room: sanitizeRoom(room)
      });
    }
  });

  socket.on('game_action', (data) => {
    if (!socket.roomCode || !rooms[socket.roomCode]) return;
    socket.to(socket.roomCode).emit('game_action', { ...data, fromId: socket.id });
  });

  socket.on('game_over', (data) => {
    const code = socket.roomCode;
    if (!code || !rooms[code]) return;
    io.to(code).emit('game_over', data);
    rooms[code].started = false;
    rooms[code].players.forEach(p => p.ready = false);
  });

  socket.on('chat_msg', ({ msg }) => {
    if (!socket.roomCode) return;
    io.to(socket.roomCode).emit('chat_msg', {
      from: socket.playerName || '玩家', msg,
      time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    });
  });

  socket.on('disconnect', () => {
    const code = socket.roomCode;
    if (code && rooms[code]) {
      io.to(code).emit('player_left', { msg: `${socket.playerName || '玩家'} 已离开` });
      rooms[code].players = rooms[code].players.filter(p => p.id !== socket.id);
      if (rooms[code].players.length === 0) delete rooms[code];
      else {
        rooms[code].started = false;
        rooms[code].players.forEach(p => p.ready = false);
        io.to(code).emit('room_update', { room: sanitizeRoom(rooms[code]) });
      }
    }
  });
});

function sanitizeRoom(room) {
  return {
    code: room.code, gameType: room.gameType,
    players: room.players.map(p => ({ name: p.name, ready: p.ready })),
    started: room.started
  };
}

// 定期清理超时房间
setInterval(() => {
  const now = Date.now();
  Object.keys(rooms).forEach(code => {
    if (now - rooms[code].createdAt > 30 * 60 * 1000) delete rooms[code];
  });
}, 5 * 60 * 1000);

// ── 启动 ───────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`\n🎮 游戏平台已启动: http://localhost:${PORT}\n`);
});
