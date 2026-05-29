# 🏡 欢乐游戏小镇

一个漫画卡通风格的网页多人小游戏平台，支持账号注册/登录、全服排行榜、100人同时在线！

## 🎮 包含游戏

| 游戏 | 单人 | 双人联机 | 说明 |
|------|------|---------|------|
| 🍬 消消乐 | ✅ | ✅ | 60秒三消挑战，联机比拼分数 |
| 🐍 贪吃蛇 | ✅ | ✅ | 双蛇同场，碰墙/碰对手即败 |
| ⚫ 五子棋 | ✅ (VS AI) | ✅ | 15×15 棋盘，含 AI 对手 |
| 🔵 围棋 | ❌ | ✅ | 9×9 小棋盘，提子计分 |

## 🆕 新功能

- **账号系统**：QQ 邮箱注册/登录，无需验证码
- **排行榜**：综合总榜 + 各游戏分榜，实时刷新
- **数据持久化**：SQLite 数据库，分数永久保存

## 🚀 本地启动

```bash
npm install
node server.js
# 访问 http://localhost:3000
```

---

## 🌐 部署到公网（Railway 免费）

### 步骤一：把代码上传到 GitHub

```bash
cd game-platform

# 初始化 Git 仓库
git init
git add .
git commit -m "🎮 初始提交：欢乐游戏小镇"

# 在 GitHub 创建新仓库，然后：
git remote add origin https://github.com/你的用户名/game-platform.git
git branch -M main
git push -u origin main
```

### 步骤二：Railway 一键部署

1. 访问 [railway.app](https://railway.app) → 点击 **Start a New Project**
2. 选择 **Deploy from GitHub repo**
3. 选择刚才创建的 `game-platform` 仓库
4. Railway 自动检测 Node.js 并开始构建

### 步骤三：设置环境变量

在 Railway 项目面板 → **Variables** → 添加：

| 变量名 | 值 |
|--------|-----|
| `JWT_SECRET` | 任意随机字符串，如 `my_super_secret_2024` |
| `PORT` | `3000`（Railway 会自动覆盖，可不填）|

### 步骤四：获取公网域名

- 部署成功后，进入 **Settings → Domains**
- 点击 **Generate Domain** → 获得 `xxx.railway.app` 域名
- 把这个链接发给好友，即可全球访问！

### ⚠️ 注意事项

Railway 免费版：
- 每月 500 小时运行时间（约 20 天）
- SQLite 数据库文件在每次重新部署时**会被重置**
- 如需持久化数据，建议在 Railway 添加 **PostgreSQL** 插件（也有免费额度）

---

## 👥 好友联机方法

1. 玩家A：选择游戏 → 点击「创建房间」→ 获得 **6位邀请码**
2. 把邀请码发给好友
3. 玩家B：选同款游戏 → 点击「加入房间」→ 输入邀请码
4. 双方点击「准备就绪」→ 游戏自动开始！

## 🛠 技术栈

- **前端**: 原生 HTML5 + CSS3 + Canvas + Vanilla JS
- **后端**: Node.js + Express + Socket.IO
- **认证**: JWT（30天有效期）+ bcrypt 密码加密
- **数据库**: SQLite（better-sqlite3）
- **通信**: WebSocket 实时双向通信
