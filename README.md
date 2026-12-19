# 数学物理方程 · 讲义（重构版站点）

一套可直接部署到 GitHub Pages 的《数学物理方程》自学讲义网站。内容来自仓库的 16 讲正文与 5 篇预备知识，**学术信息逐字保留**；页面结构、公式排版、交互图、导航与阅读交互全部重做。

- **21 个阅读页 + 1 个首页**：`lectures/1.1/ … 4.5/`、`prep/1/ … prep/5/`
- **56 张交互图**：全部可用，支持播放、滑块、拖拽、重置、放大细看
- **零运行时公式排版**：全部公式在构建期渲染为 SVG，字形路径每页只出现一次
- **零外部请求**：不加载字体 CDN、分析脚本或第三方库；断网后仍可阅读已缓存内容
- **完整的阅读系统**：三栏桌面阅读台、右侧本讲目录、阅读进度、深色模式、四档字号、专注模式、`Ctrl/⌘ K` 全站搜索
- **性能**：详见 [PERFORMANCE.md](PERFORMANCE.md)

> 部署目录就是本文件夹 `site/`。下面的命令都假设当前目录是 `site/`；生成器源码在 `../工具/web/`。

---

## 一、直接部署到 GitHub Pages

### 方式 A：GitHub Actions（推荐，已配好）

1. 在 GitHub 新建仓库（例如 `mpde-notes`）。
2. 把 **本文件夹（`site/`）里的全部内容** 推到仓库根目录，包括隐藏文件：
   - `.nojekyll`
   - `.github/workflows/pages.yml`
3. 打开仓库 **Settings → Pages → Build and deployment**，把 **Source** 设为 **GitHub Actions**。
4. 推送到 `main` 后，`Deploy static site to GitHub Pages` 工作流会自动上传并发布。地址形如 `https://<user>.github.io/<repo>/`。

```bash
cd site
git init -b main
git add .
git commit -m "feat: 重构数学物理方程讲义站点"
git remote add origin git@github.com:<user>/<repo>.git
git push -u origin main
```

站点所有路径均为相对路径（`./`、`../../`），因此放在 `https://<user>.github.io/<repo>/` 子路径下无需改任何配置。绑定自定义域名时，按 GitHub Pages 的提示添加 `CNAME` 即可。

### 方式 B：任意静态托管 / 本地预览

不需要构建步骤，`site/` 就是成品。任何静态服务器都可以直接托管：

```bash
# 在 site/ 目录下
python -m http.server 8000
# 打开 http://127.0.0.1:8000/
```

> 直接双击 `index.html`（`file://`）也能阅读正文、公式与目录；Service Worker、搜索索引和跨页预取需要 HTTP(S) 环境。

### 部署前检查清单

- [ ] 仓库根目录能看到 `.nojekyll`（否则 GitHub Pages 会走 Jekyll，影响不大但没必要）。
- [ ] **Settings → Pages → Source** 选择的是 **GitHub Actions**，而不是 `Deploy from a branch`。
- [ ] 首次部署成功后，在 Safari / Chrome 里刷新一次以确认 Service Worker 已接管（Application → Service Workers）。

---

## 二、站点结构

```
site/
├── index.html                 首页：课程地图、章节卡片、预备知识、继续阅读
├── lectures/
│   ├── 1.1/index.html … 4.5/index.html     16 讲正文
├── prep/
│   ├── 1/index.html … 5/index.html         5 篇预备
├── assets/
│   ├── app.<hash>.js          阅读增强脚本（7.6 KB gzip，load 之后才加载）
│   ├── fig-runtime.<hash>.js  交互图运行时（9.2 KB gzip，按需）
│   ├── 1-1-figs.<hash>.js …   各讲交互图（按讲按需，1.3–13.8 KB gzip）
│   ├── search.<hash>.json     全站搜索索引（36.5 KB gzip，打开搜索时才加载）
│   ├── favicon.svg / favicon.ico / apple-touch-icon.png
├── sw.js                      构建生成的 Service Worker（版本号随产物变化）
├── robots.txt
├── .nojekyll
├── .github/workflows/pages.yml
├── README.md
└── PERFORMANCE.md
```

每个 HTML 页面都是自包含的关键路径：**内联 CSS + 预渲染 SVG 公式 + 服务端渲染的导航/目录/翻页**。增强脚本不参与首屏渲染。

---

## 三、内容与阅读体验

### 信息层级

- **开篇导语**：每讲开头的引用块自动提升为导语，左侧细线引导，公式与粗体完整保留。
- **小节标题**：`一、二、…` 自动拆成序号 + 标题，序号居中显示为 `01 / 02 / …`；小节之间用发丝线和短蓝线分隔。
- **三级标题**：`3.1` 这类编号自动变成轻量标签。
- **“这一讲之后”** 变为收尾区；**“与课件的页码对照”** 统一成为单个可展开的附录（源码里包在 `:::fold` 里的表格会被自动摊平，不再嵌套两层折叠）。
- **行内公式与独立公式**：构建期 MathJax SVG（全局字形缓存），页面不再加载 MathJax / marked。公式与正文没有任何 hover 效果。

### 内容组件

| 源码写法 | 新呈现 |
| --- | --- |
| `:::fig f2 \| 标题 \| 图注` | 交互图卡片：`交互图 f2` 标签、标题、Canvas、控件栏、读图说明；支持**重置**与**放大**（`Esc` 退出），进入视口前用同高占位避免布局跳动 |
| `:::derive 标题 \| 目标` | 推导块：路线/符号/手上/要得到 → 编号步骤（动作 → 公式 → 依据/用到的恒等式/概念）→ 先猜再看 |
| `:::check 问题 \| 提示` 与单行 `:::check 问 \| 答` | “停下来想一想”折叠问答，展开后显示答案 |
| `:::aside 标题 \| 副标题`、`:::fold …` | 选读 / 资料折叠块，副标题不再丢失 |
| `:::patch 标题` | 松绿色“即时补丁”块 |
| 表格 | 可横向滚动的书版表格，自适应深色模式 |

### 导航与交互

- **左栏（≥1120px 常驻）**：课程品牌、搜索入口、四章十六讲 + 五篇预备，当前讲高亮；窄屏变为抽屉。
- **顶栏**：面包屑、搜索、`Aa` 字号（小/标准/大/特大）、深浅色切换、专注模式（`F` 切换）。
- **右栏（≥1360px）**：本讲目录随滚动高亮，底部阅读进度环 + 状态文字。
- **翻页**：每讲末尾有上一讲/下一讲卡片，`[` / `]` 可直接翻讲；跨章时提示“进入第 2 章”。
- **阅读记忆**：记录每页滚动位置、上次读到的讲、已读小节（读完 85% 自动标记）；首页按钮变为“继续阅读 4.3”，卡片上标出“上次读到 / 已读”。
- **全站搜索**：`Ctrl/⌘ K` 或 `/` 打开命令面板，搜索讲题、小节和正文片段；`↑ ↓` 选择，`Enter` 打开，`Esc` 关闭。
- **交叉引用**：正文里的“图 f2”“2.1 图 f6”“1.2 §一”“4.2 例 4.2.1”“第 1.5 讲”会自动变成可点击链接（全站 56 处，构建时校验锚点存在）。
- **源码路径**：正文中的 `00-预备/ch1-01-偏导数.md` 会变成指向新站的“预备篇 · 偏导数”链接。
- **深色模式**：`mpde.theme` 存于 `localStorage`，首屏前由一段约 300 字节的内联脚本恢复，无闪烁；交互图卡片始终保持纸面配色。

### 键盘快捷键

| 按键 | 作用 |
| --- | --- |
| `Ctrl/⌘ K` 或 `/` | 打开搜索 |
| `↑` `↓` `Enter` | 在搜索结果中选择 / 打开 |
| `Esc` | 关闭搜索 / 抽屉 / 放大图 / 字号面板 |
| `F` | 专注模式（隐藏左右栏） |
| `[` / `]` | 上一讲 / 下一讲 |

---

## 四、性能设计（摘要）

完整的实测数据、方法、原始表与“100× 目标”的达标说明见 **[PERFORMANCE.md](PERFORMANCE.md)**。核心措施：

1. **公式构建期预渲染**：MathJax（本地 `vendor/tex-svg.js`）在构建时运行一次，启用 `fontCache: 'global'`，每页只输出一份字形 `<defs>`。2.1 的 363 个公式让单页从 2.60 MB 降到 0.98 MB（gzip 283 KB → 97 KB）。
2. **CSS 内联**：67 KB CSS（gzip 13 KB）直接写入 `<head>`，首屏少一个阻塞请求。
3. **关键路径零业务 JS**：`<head>` 只有约 300 字节的内联脚本（恢复主题 + 注册 `load` 后延迟加载 `app.js`）。正文、公式、目录、锚点、问答、翻页链接在无 JS 时全部可用。`app.js`（7.6 KB gzip）在 `load` 后 80ms 调度、最迟 400ms 空闲超时后注入（实测约 0.43s 后搜索/进度/交互图全部可用）。
4. **交互图按需**：运行时 9.2 KB gzip + 每讲 1.3–13.8 KB gzip 只在距视口 900px 内才加载；空闲后的动画循环完全休眠（`rAF` 回调 301 次/5s → 0 次/5s）。
5. **无 Web 字体**：标题使用系统宋体栈（Noto Serif SC / 思源宋体 / Songti SC / STSong / SimSun），省掉 105 KB 字体与字体切换重排，CLS 从 0.11–0.37 降到 0。
6. **内容哈希 + Service Worker + 下一讲预取**：预取在 `load` 后约 1 秒的空闲时间进行；再次打开走 SWR，下一讲命中缓存时导航传输 0 KB，断网可读。
7. **交互图占位锁定纵横比**：`aspect-ratio: 1 / var(--lab-ratio)` 与运行时画布高度一致，加载前后页面高度不跳。

---

## 五、修改内容并重新生成

源仍然是 `mpde/` 里的 Markdown 与 `*.figs.js`（与旧单文件离线版共用同一份源）。改完后在 `mpde/` 目录运行：

```bash
C:\Users\19932\AppData\Local\Programs\Python\Python312\python.exe 工具/web/build_web.py
```

- 输出目录：`mpde/site/`（本文件夹）
- 生成器：`mpde/工具/web/build_web.py`（Markdown/公式/页面/搜索索引/Service Worker）
  - `render.py`：自定义块、推导块、交叉引用、图注内公式
  - `mathbuild.py`：Playwright + MathJax 批量渲染，按页缓存到 `mpde/build/web_math_cache.json`
  - `assets/site.css`、`assets/app.js`、`assets/fig-runtime-core.js`：设计系统与交互
- 构建只重建 `assets/`、`lectures/`、`prep/` 和 `index.html`；本 README、PERFORMANCE.md、`.github/` 会保留。
- 新站生成器不修改旧单文件页面；旧版 `工具/build.py` 仍可独立工作。

> 依赖：Python 3.12、`markdown-it-py`、`beautifulsoup4`（测试用）、`playwright`（Chromium）。公式与交互图源文件不在站点内重复保存，避免“两份真相”。

### 重新跑性能对比

```bash
# 在 mpde/ 目录，开两个终端分别启动 gzip 静态服务器
python 工具/web/bench_server.py . 8831
python 工具/web/bench_server.py site 8832
# 第三个终端
python 工具/web/bench_web.py
# 结果写到 build/bench_raw.json
```

---

## 六、验收记录（2026-12-19）

- **页面**：16 讲 + 5 篇预备 + 1 首页，共 22 页；结构计数与源 Markdown 完全一致（`:::fig` 56/56、`:::derive`、`:::check`、表格、独立/行内公式逐项对齐）。
- **公式**：构建期 MathJax 0 个 `merror`；无残留占位符。
- **交互图**：16 讲逐页加载 56/56 张图，逐张执行播放、复选框、分段按钮、画布拖拽、重置，控制台 0 错误。
- **链接**：1028 个 `<a>` 中所有站内文件链接、小节锚点、图锚点、前后翻页全部解析成功（0 死链）；22 页无重复 `id`、无残留 Markdown / 占位符。
- **响应式**：390 / 768 / 1024 / 1280 / 1440 / 1920 宽度下无横向溢出；移动端抽屉、搜索、字号、深色模式可用。
- **离线**：Service Worker 安装成功；读完 1.1 后断网，预取的 1.2 可直接打开。
- **无外部请求**：仅同源 `index.html`、`app.js`、`favicon`、按需资源；无字体/分析/第三方脚本。

---

## 七、许可与来源

- 讲义正文与交互图：来自本仓库 `mpde` 项目的原始内容。
- 公式字体（MathJax TeX 字形路径）随构建产物内嵌，遵循 MathJax / TeX 字体相关开源许可。
- 图标与首页图版为本站原创内联 SVG。
