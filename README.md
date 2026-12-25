<p align="center">
  <img src="public/assets/brand/meridian-mark.png" width="96" alt="Meridian Logo" />
</p>

<h1 align="center">Meridian · 子午视界</h1>

<p align="center">
  <strong>聚合全球科技资讯、GitHub 热榜与主要股市指数。</strong><br/>
  好奇为眼，真实为岸，此刻为帆。
</p>

---

## 这是什么

Meridian 是一个自动运转的科技资讯聚合站：

- **每天 3 轮自动抓取** 23 家国际顶级科技媒体（TechCrunch、The Verge、MIT Technology Review、Ars Technica、Hacker News、STAT、36Kr……），覆盖 商业、科技产品、AI 大模型、编程、工具推荐、健康 6 大分类
- **GitHub Trending 官方榜单**今日 / 本周 / 本月三周期热榜，真实 Star 数与周期增量，不估算、不补零
- **AI 全程中文化**：标题、摘要、文章正文、项目 README 全部由大模型翻译润色（Qwen-MT 翻译 + GLM-4-Flash 摘要），产品名、代码、链接保留原文可核验
- **点开即读**：服务端后台预取正文和 README 并缓存，详情页毫秒级打开，沉浸式中文阅读
- **真实数据原则**：只展示真实抓到的内容，抓不到就空着，绝不用示例数据凑数

## 全球行情

桌面端点击雷达上方的行情摘要，手机点底栏「行情」，也可直接打开 `/markets`。默认显示标普 500 股指期货。覆盖 21 个现货指数和 3 个股指期货参考序列。期货可能有换月及基准价差异，不应直接当作可成交价。

- `GET /api/markets` 批量读取行情。看板在前台约每 10 秒查询一次，首页摘要每分钟更新。新浪财经优先，腾讯和东方财富约 30 秒复查。若新浪缺失或落后超过 60 秒，选时间最新的一整行。展开报价下方的来源可以核对可用站点。时间按北京时间显示，表示行情源的更新时间，并不保证交易所实时性。
- `GET /api/markets/history?id=103.ES00Y&range=day` 返回分时，`month` 为 30 个交易日，`1y`、`5y`、`10y` 为长周期。分时约每分钟重取分钟线，期间用本页收到的相邻报价更新末点，停市时不模拟变化。网络异常时使用带提示的短期缓存、实际采样或当日高低区间。其他周期每五分钟复查。
- 历史数据来自新浪财经、腾讯行情、东方财富和 Naver Finance。长周期按品种标注采样粒度，季线以季度标识，最后一期可能尚未结束。加拿大 TSX 长期日线不足时使用[历史年末记录](https://en.wikipedia.org/wiki/S%26P/TSX_Composite_Index#Annual_returns)及新浪年度最后一个有效点。其余历史不足的品种会标明实际区间。
- `GET /api/markets/constituents?id=103.ES00Y` 使用标的现货指数。按 [Stock Analysis](https://stockanalysis.com/list/) 可匹配公司的总市值排序，合并同名股类，展示当日涨跌。股价在 A 股、美股、港股优先向新浪查询。个股栏每 30 秒复查，Stock Analysis 列表缓存 5 分钟，实际更新取决于来源。其余市场以列表中的报价为准。
- `server/index-members.json` 仅保存成分代码、核对日期和原始链接，不保存价格和排名。A 股用中证指数、国证指数公布的名单，部分国际指数取自各自页面链接中的公开成分表。名单为快照，指数调样后需要更新。美股主要指数及澳洲标普 200 直接读取指数列表，纳斯达克综合、台湾加权及韩国综合采用对应交易所的普通股列表近似筛选。个股表用于了解主要公司动态，不代表指数权重或官方实时排名。
- `server/markets.mjs` 独立于新闻调度器和翻译服务，由 `server/feedApi.mjs` 接入。静态托管时需要另配 Node API。公开发布前请逐一核对数据展示与分发许可，包括[东方财富法律声明](https://about.eastmoney.com/home/legal)。

## 为什么用它

| 以前的姿势 | 用 Meridian 后 |
|---|---|
| 每天刷五六个英文科技站 | 打开一页，6 大分类尽收眼底 |
| 英文长文啃不动 | AI 翻译成自然流畅的中文，附要点摘要 |
| GitHub 热榜全是英文简介 | 简介和 README 都是中文，30 秒判断值不值得看 |
| 各站更新节奏不一 | 每天 02:00 / 10:00 / 18:00（北京时间）准时更新 |

## 运转机制

- 调度器每天 02:00 / 10:00 / 18:00 三个整点触发全量抓取（`server/scheduler.mjs`）
- RSS 优先，抓不到正文走 HTTP，再不行用 Scrapling 真实 Chrome 兜底（`scripts/scrape_live.py`）
- 摘要失败自动回退全量翻译，保证详情页永远有中文内容
- 每月 1 号 02:00 抓取前彻底清空数据库，重新抓取一轮，保持内容新鲜

## 视觉体验

Spline 3D 交互机器人、GSAP 动效、响应式三栏控制台布局，支持 `prefers-reduced-motion` 自动降动效。

## 技术栈

React 19 + Vite 6 前端 · 原生 Node.js 后端 · SQLite（better-sqlite3）持久化 · Python Scrapling 真实 Chrome 抓取 · 阿里云百炼 Qwen-MT / 智谱 GLM-4-Flash 中文化 · Docker 一键部署

## 本地运行

```bash
npm install
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env   # 填入 TRANSLATION_API_KEY（阿里云百炼）
npm run dev:all        # 打开 http://localhost:5173
```

## 部署

需要真实 Chrome 环境，不适用 Serverless，推荐自有 VPS + Docker：

```bash
docker build -t meridian-live .
docker run -d --name meridian-live --restart unless-stopped --init \
  --env-file .env -v meridian-data:/app/data -p 4173:4173 meridian-live
```

本项目生产环境使用 `npm run deploy` 一键发版（main 分支代码 → rsync → 服务器重建镜像 → 重启容器）。

## 验证

提交前运行 `npm run check:commit`。脚本用 Gitleaks 扫描暂存差异和完整快照，用 npm audit 检查 Node 依赖，用 uv 和 pip-audit 检查 Linux 下解析的 Python 依赖，并在临时目录内执行干净安装、构建及测试。运行环境需要 Node 22、Python 3.12、已安装项目依赖的 `.venv`、uv、Gitleaks 和 pip-audit。可以通过 `PIP_AUDIT` 指定 pip-audit 的路径。依赖审计会向软件仓库查询软件包名和版本，源码扫描在本机运行。

```bash
npm run build
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests
```

视觉验收记录在 `design-qa.md`，线上部署架构图见 [docs/INFRASTRUCTURE.md](docs/INFRASTRUCTURE.md)，代码内部架构见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。
