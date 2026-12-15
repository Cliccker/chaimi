# 柴米油盐

你有多久没关心粮食和蔬菜了？查常买的菜和粮油多少钱、比上一次涨了还是跌了，看看各地哪些蔬果在上市，再找到油价、电费和天然气的本地查询入口。

[打开柴米油盐](https://cliccker.github.io/chaimi/)

## 网站上的数据

| 内容 | 覆盖范围 | 检查时间（北京时间） | 发布来源 |
| --- | --- | --- | --- |
| 批发均价和批发价格 200 指数 | 全国农产品批发市场。日报中的蔬菜和水果均价分别覆盖 28 种和 6 种 | 工作日 15:00 | [农业农村部市场与信息化司](https://scs.moa.gov.cn/jcyj/) · [全国农产品批发市场价格信息系统同源日报](https://pfsc.agri.cn/#/analysisReport) |
| 农副产品零售参考价 | 营口市发改委监测点。按发布表格的规格和单位展示，价基不清的桶装豆油和袋装鲜奶暂缺 | 工作日 17:20 | [营口市价情监测](https://www.yingkou.gov.cn/006/006004/about.html) |
| 北京蔬菜 | 31 种蔬菜，按批发市场、农贸市场、超市分列 | 每天 18:35 | [北京价格](https://project.fgw.beijing.gov.cn/bmcx/E000005/index.html) |
| 无锡市场报价 | 朝阳蔬菜市场批发均价、集团超市零售均价 | 每天 18:35 | [批发](https://www.chinachaoyang.com/Price.aspx) · [超市](https://www.chinachaoyang.com/ChaoShi/Price.aspx) |
| 三亚蔬菜 | 四个农贸市场的零售价、田间地头收购均价 | 每天 18:35 | [三亚市发改委](https://fg.sanya.gov.cn/fgwsite/jgjc/dhlist.shtml) |
| 广州花都区 | 区级零售均价，跳过价基不清的桶装油 | 每天 18:35 | [花都区发改局](https://www.huadu.gov.cn/zfxxgkml/gzshdqfzhggj/) |
| 湖南民生商品 | 省级集市周均价，仅采集明确标注 500 克或 5 升的食品 | 每天 18:35 | [湖南省发改委](https://fgw.hunan.gov.cn/fgw/jgjc11/newxxgklist.html) |
| 食品 CPI | 全国月报，展示同比和环比百分比 | 每月 10 至 15 日 10:00 检查上月月报 | [国家统计局数据发布](https://www.stats.gov.cn/sj/zxfb/) |
| 成品油 | 全国调价或搁浅公告。地方最高零售价以当地有效文件为准 | 每天 18:00 检查公告，有新公告才新增记录 | [国家发展改革委新闻发布](https://www.ndrc.gov.cn/xwdt/xwfb/) |
| 蔬果上市 | 按已核验的产地、品种、年份和上市窗口展示，区分已上市和预计上市 | 有可复核的公告时补充 | [南京市农业农村局](https://nyncj.nanjing.gov.cn/nygzdt/)等 |
| 电费、燃气与地方油价查询 | 首批为北京官方查询指南。其他地区提供查询方法 | 政策或官方入口变化时复核 | [北京市发展改革委价格查询](https://fgw.beijing.gov.cn/bmcx/djcx/jzldj/) |

价格涨跌取同来源、地区、品种、规格和价格口径的上一条可比观测。页面标明实际基期，单位可精确换算时保留原始计价依据。零售监测价是监测点的参考均价，官方地方油价是相应油品的零售上限。季节卡片记录产地上市信息，关联价格另标监测地区和时间。

## 小游戏

进入 `#game` 时才加载 `site/games/`。新增玩法时，在 `index.js` 的 `games` 数组注册名称和 `start(root, context)`。玩法在 `root` 内渲染，返回一个判断本局是否进行中的函数，供切换玩法时确认。`context` 提供行情数据、展示工具和共享题库。

`questions.js` 负责抽题。每局抽 5 种食材，提交答案后按食材记录 30 分钟，同一浏览器的两种玩法共用记录。新题不足时从最早答过的食材开始补齐。浏览器禁用本地存储时，记录只在当前页面有效。

`price.js` 负责答题和结算。「自己猜价」按平均偏移率评分。「判断标价」的规则在 `judgment.js`，以分为单位，在实际价上下 30% 范围内生成标价。高、低、相等各有三分之一概率，每题答对得 20 分。

## 本地运行

需要 Python 3.11 或更新版本。安装抓取依赖并构建静态站：

```bash
python -m pip install -r scripts/requirements.txt
python scripts/validate.py data/snapshots
python scripts/build_site.py _site
python -m http.server 8000 --directory _site
```

打开 [本地预览](http://localhost:8000/)。可用以下命令重新采集，各抓取器生成原始来源可追溯的 JSON 快照：

```bash
python scripts/fetch_wholesale.py --date 2026-12-11
python scripts/fetch_retail.py --count 5
python scripts/fetch_cpi.py --month 2026-11
python scripts/fetch_oil.py
python scripts/fetch_oil.py --backfill
```

## 多来源与历史价格

首页按食品归组，每种价种优先展示最近监测期的一组报价。只有同地区、同期、同名同规格且可换算的报价才显示区间。展开可查看其余市场。点击单品进入 `/#/product/tomato` 等详情，在图例中勾选渠道。时间范围以选中序列的最后监测日为终点，周报按期末绘图。历史明细保留原始单位和来源。图表使用原生 SVG，支持触摸及左右方向键。

```bash
python scripts/update_data.py markets
python scripts/update_data.py beijing
python scripts/backfill.py beijing --days 90
python scripts/backfill.py chaoyang --days 31
```

`markets` 逐一更新已注册的地方采集任务，某个来源失败后继续执行其余任务。湖南采集依赖系统 curl。回补只新增缺失的日期，实际范围取决于来源公开的目录。北京支持按月回溯，无锡重点蔬菜的曲线需与当日报价相符，同日冲突记录跳过。花都区和湖南从当前目录读取。历史查询页可能滚动更新，快照保存当时的日期、数值和原链接。

新增来源时，在 `data/catalog/sources.json` 注册任务名、来源 ID、地区、允许的域名与价种、更新周期及超期天数。有多个市场时还需登记 `channels`。在 `scripts/markets.py` 实现采集与表头校验，按监测期末返回报价列表。新增任务须核对原网页、单位、可用范围与发布条件。单独运行更新命令并检查来源状态后再启用定时采集。

在 `data/catalog/products.json` 维护稳定 ID、标准名和别名。未登记的名称使用原名及其散列 ID，按品类选择备用插画。详见 [SVG 绘制说明](site/assets/products/AGENTS.md)。构建后的 `/gallery.html` 提供插画尺寸预览。首页读取 `data.json`，单品页按需读取 `data/history/<id>.json`。

## 更新和复核

- GitHub Actions 采集到临时目录，验证来源、日期、口径、单位、数值和重复记录后才替换快照。抓取失败会重试一次，工作流最终报错，保留上期数据并发布检查状态。营口监测日期超过三个工作日仍未更新时，采集会报错。节假日无批发日报时也会保留原监测期。
- 自动采集写入 `data/snapshots/`，检查结果写入 `data/status/`。合并后的最新数据由 `scripts/build_site.py` 生成站内 JSON。人工提交和自动抓取均通过 GitHub Actions 更新 Pages。
- 在 `data/catalog/` 补充上市记录和能源查询指南。可用 Agent 从官方文章或 PDF 中提取候选字段，并附原文短引、页码或表格行号。人工逐条复核机构、日期、地理范围、价种、计价单位和适用条件，再将可核实的条目提交到仓库。候选没有经过复核时留在发布目录之外。
- 在 [Actions](https://github.com/Cliccker/chaimi/actions) 选择相应来源并运行工作流可立即检查。失败时从日志查看请求、解析或校验错误。

若 GitHub 托管运行器被官网拒绝访问，可在能正常打开官方页面的电脑上运行同一套程序。以下以全国批发为例。程序写入带原始来源链接的快照和检查状态，提交到 `main` 后 Pages 会重新部署。

```bash
python scripts/update_data.py wholesale
python scripts/validate.py data/snapshots
```
