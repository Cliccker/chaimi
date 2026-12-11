# 柴米油盐

查常买的菜和粮油多少钱、比上一次涨了还是跌了，看看各地哪些蔬果在上市，再找到油价、电费和天然气的本地查询入口。

[打开柴米油盐](https://cliccker.github.io/chaimi/)

## 网站上的数据

| 内容 | 覆盖范围 | 检查时间（北京时间） | 官方来源 |
| --- | --- | --- | --- |
| 批发均价和批发价格 200 指数 | 全国农产品批发市场。日报中的蔬菜和水果均价分别覆盖 28 种和 6 种 | 工作日 15:00 | [农业农村部市场与信息化司](https://scs.moa.gov.cn/jcyj/) · [全国农产品批发市场价格信息系统同源日报](https://pfsc.agri.cn/#/analysisReport) |
| 农副产品零售参考价 | 营口市发改委监测点。按发布表格的规格和单位展示，价基不清的桶装豆油和袋装鲜奶暂缺 | 工作日 17:20 | [营口市价情监测](https://www.yingkou.gov.cn/006/006004/about.html) |
| 食品 CPI | 全国月报，展示同比和环比百分比 | 每月 10 至 15 日 10:00 检查上月月报 | [国家统计局数据发布](https://www.stats.gov.cn/sj/zxfb/) |
| 成品油 | 全国调价或搁浅公告。地方最高零售价以当地有效文件为准 | 每天 18:00 检查公告，有新公告才新增记录 | [国家发展改革委新闻发布](https://www.ndrc.gov.cn/xwdt/xwfb/) |
| 蔬果上市 | 按已核验的产地、品种、年份和上市窗口展示，区分已上市和预计上市 | 有可复核的公告时补充 | [南京市农业农村局](https://nyncj.nanjing.gov.cn/nygzdt/)等 |
| 电费、燃气与地方油价查询 | 首批为北京官方查询指南。其他地区提供查询方法 | 政策或官方入口变化时复核 | [北京市发展改革委价格查询](https://fgw.beijing.gov.cn/bmcx/djcx/jzldj/) |

价格涨跌取同来源、地区、品种、规格和价格口径的上一条可比观测。页面标明实际基期，单位可精确换算时保留原始计价依据。零售监测价是监测点的参考均价，官方地方油价是相应油品的零售上限。季节卡片记录产地上市信息，关联价格另标监测地区和时间。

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
