# 小红书调研助手 .skill

一个基于 Playwright + Edge/Chromium 的小红书自动化采集工具包，支持扫码登录、推荐流刷取、关键词搜索采集、步进式远程控制四种核心能力。

## 前置条件

1. 安装 Node.js 和 Playwright
2. 系统已安装 Microsoft Edge（macOS 默认路径 `/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`）
3. 如使用 Chromium，修改脚本中的 `executablePath`

## 核心能力

### 1. 扫码登录（`scripts/login.js`）
启动可见浏览器打开小红书，等待你扫码登录，自动保存 cookie 到 `/tmp/xhs-state.json`。

```bash
node scripts/login.js
```

### 2. 推荐流自动采集（`scripts/feed_crawl.js`）
无头模式自动刷推荐流，按关键词+点赞阈值筛选帖子，点击进入详情页截图并提取正文。

```bash
OUTPUT_DIR=./xhs_data node scripts/feed_crawl.js
```

### 3. 关键词搜索采集（`scripts/search_crawl.js`）
无头模式搜索指定关键词，自动筛选高相关/高赞帖子，逐一点击详情页采集。

```bash
KEYWORD=tapnow OUTPUT_DIR=./xhs_data node scripts/search_crawl.js
```

### 4. 步进式控制器（`scripts/controller.js`）
启动可见浏览器并保持打开，通过读写 `xhs_command.json` 实现远程步进控制（滚动、截图、点击、返回等）。

```bash
node scripts/controller.js
```

发送命令示例：
```bash
echo '{"action":"scroll","distance":900}' > xhs_command.json
echo '{"action":"screenshot","filename":"step1.png"}' > xhs_command.json
echo '{"action":"extract_posts"}' > xhs_command.json
echo '{"action":"click_by_text","text":"帖子标题"}' > xhs_command.json
echo '{"action":"back"}' > xhs_command.json
```

## 反爬策略

- **避免直接 `goto` 详情链接**：小红书搜索页会直接拦截（"当前笔记暂时无法浏览"）
- **使用 `locator.click()` 模拟真实点击**：可稳定突破风控
- **无头模式更稳**：headless 运行时比 visible 窗口更难被识别为自动化工具
- **添加随机延迟**：每次滚动和点击后增加 2-5 秒随机等待

## 输出文件

每个采集脚本会生成：
- `xhs_*.png` — 页面截图
- `xhs_*.json` — 结构化帖子数据（标题、正文、作者、点赞、标签等）

## 自定义配置

环境变量：
- `COOKIE_PATH` — cookie 文件路径，默认 `/tmp/xhs-state.json`
- `OUTPUT_DIR` — 输出目录，默认 `./`
- `KEYWORD` — 搜索关键词（仅 search_crawl.js）
- `EXECUTABLE_PATH` — 浏览器可执行文件路径

## 常见工作流

### 工作流 A：全自动采集推荐流
1. `node scripts/login.js`（首次使用）
2. `OUTPUT_DIR=./data node scripts/feed_crawl.js`

### 工作流 B：全自动搜索采集
1. 确保 cookie 已保存
2. `KEYWORD=libtv OUTPUT_DIR=./data node scripts/search_crawl.js`

### 工作流 C：人机协同步进控制
1. `node scripts/controller.js`
2. 通过 `xhs_command.json` 逐步发送指令，实时观察浏览器窗口
