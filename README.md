# 小红书智能采集助手 (Xiaohongshu Crawler)

基于 Playwright + Edge/Chromium 的小红书自动化采集工具包。支持扫码登录、推荐流刷取、关键词搜索采集、步进式远程控制四种核心能力。

> ⚠️ **声明**：本工具仅供学习研究使用，请遵守小红书平台规则及相关法律法规，勿用于商业爬虫或数据贩卖。

---

## 特性

- 🔐 **扫码登录**：自动保存/复用 Cookie，避免频繁登录
- 📰 **推荐流采集**：无头模式自动刷推荐流，按关键词+点赞阈值智能筛选
- 🔍 **搜索采集**：指定关键词搜索，自动过滤高赞/高相关帖子并采集详情
- 🎮 **步进式控制器**：可见浏览器人机协同，通过 JSON 文件远程控制每一步操作
- 🛡️ **稳定反爬**：模拟真实点击 (`locator.click()`) + 随机延迟 + 无头模式优化

---

## 前置条件

1. [Node.js](https://nodejs.org/) >= 16
2. [Playwright](https://playwright.dev/)
   ```bash
   npm install
   npx playwright install
   ```
3. 系统已安装 **Microsoft Edge**（macOS 默认路径已内置）或 Chromium

---

## 安装

```bash
git clone https://github.com/zhangwenhao/xhs-crawler.git
cd xhs-crawler
npm install
```

---

## 使用指南

### 1. 扫码登录 (`scripts/login.js`)

启动可见浏览器打开小红书，等待你扫码登录，自动保存 Cookie 到 `/tmp/xhs-state.json`。

```bash
node scripts/login.js
```

> 登录成功后关闭浏览器窗口即可，Cookie 已自动保存。

---

### 2. 推荐流自动采集 (`scripts/feed_crawl.js`)

无头模式自动刷推荐流，内置关键词库（AI、影视、导演、剪辑、AIGC 等），只采集点赞 > 1000 的相关帖子。

```bash
OUTPUT_DIR=./xhs_data node scripts/feed_crawl.js
```

---

### 3. 关键词搜索采集 (`scripts/search_crawl.js`)

无头模式搜索指定关键词，自动筛选高相关/高赞帖子，逐一点击详情页采集。

```bash
KEYWORD=tapnow OUTPUT_DIR=./xhs_data node scripts/search_crawl.js
```

---

### 4. 步进式控制器 (`scripts/controller.js`)

启动可见浏览器并保持打开，通过读写 `xhs_command.json` 实现远程步进控制。

```bash
# 启动控制器
node scripts/controller.js
```

在另一个终端发送指令：

```bash
# 滚动页面
echo '{"action":"scroll","distance":900}' > xhs_command.json

# 截图
echo '{"action":"screenshot","filename":"step1.png"}' > xhs_command.json

# 提取帖子列表
echo '{"action":"extract_posts"}' > xhs_command.json

# 点击包含指定文本的帖子
echo '{"action":"click_by_text","text":"帖子标题"}' > xhs_command.json

# 返回（按 Esc）
echo '{"action":"back"}' > xhs_command.json

# 提取详情页内容
echo '{"action":"extract_detail"}' > xhs_command.json

# 退出
echo '{"action":"exit"}' > xhs_command.json
```

每次执行后，结果会写入 `xhs_result.json`。

---

## 反爬策略

| 策略 | 说明 |
|------|------|
| **模拟真实点击** | 避免直接 `goto` 详情链接，使用 `locator.click()` 模拟用户点击，可稳定绕过搜索页拦截 |
| **无头模式** | `headless: true` 运行时更难被识别为自动化工具，实测 5/5 零拦截 |
| **随机延迟** | 每次滚动和点击后增加 2-5 秒随机等待，降低行为检测风险 |
| **Cookie 复用** | 登录一次后复用 Cookie，减少登录频次 |

---

## 输出文件

每个采集脚本会生成：

- `xhs_*.png` — 页面截图
- `xhs_*.json` — 结构化帖子数据（标题、正文、作者、点赞、标签等）

默认输出到 `./`，可通过 `OUTPUT_DIR` 环境变量修改。

---

## 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `COOKIE_PATH` | `/tmp/xhs-state.json` | Cookie 存储路径 |
| `OUTPUT_DIR` | `./` | 输出目录 |
| `KEYWORD` | `tapnow` | 搜索关键词（仅 `search_crawl.js`） |
| `EXECUTABLE_PATH` | Edge macOS 默认路径 | 浏览器可执行文件路径 |

---

## 项目结构

```
xhs-crawler/
├── scripts/
│   ├── login.js        # 扫码登录
│   ├── feed_crawl.js   # 推荐流采集
│   ├── search_crawl.js # 搜索采集
│   └── controller.js   # 步进式控制器
├── package.json
├── README.md
├── SKILL.md            # WorkBuddy Skill 文档
└── LICENSE
```

---

## 常见工作流

### 工作流 A：全自动采集推荐流
1. `node scripts/login.js`（首次使用）
2. `OUTPUT_DIR=./data node scripts/feed_crawl.js`

### 工作流 B：全自动搜索采集
1. 确保 Cookie 已保存
2. `KEYWORD=libtv OUTPUT_DIR=./data node scripts/search_crawl.js`

### 工作流 C：人机协同步进控制
1. `node scripts/controller.js`
2. 通过 `xhs_command.json` 逐步发送指令，实时观察浏览器窗口

---

## License

MIT © zhangwenhao
