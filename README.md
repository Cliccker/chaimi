# chaimi — 柴米油盐

关心柴米油盐，从权威数据源看和我们生活息息相关的必需品价格。

一个公开的、开源的、持续跑下去的项目：先试运行半年。

## 这是什么

- **全国视角，不绑定任何城市**：默认全国均价 / 全国指数，省份、城市只做筛选和对比。
- **数据尽量全**：粮油、肉蛋菜、水果水产、能源（成品油、电、气）。
- **只用权威源，不用促销价**：商务部、农业农村部、国家统计局、国家发改委。
- **口径分开**：零售价、批发价、价格指数是三件事，不混着比。

## 数据源与更新频率

| 数据 | 来源 | 更新频率 | 说明 |
|---|---|---|---|
| 零售价：大米、面粉、食用油、肉蛋等 | 商务部商务预报 `cif.mofcom.gov.cn` | 每周 | 分省/市发布，元/公斤、元/升 |
| 批发价：农产品批发价格200指数、猪牛羊肉、鸡蛋、28种蔬菜、6种水果 | 农业农村部全国农产品批发市场价格信息系统 `pfsc.agri.cn` | 工作日每天 | 批发均价，元/公斤 |
| 价格指数：粮食、食用油、猪肉、鲜菜、鲜果等 CPI 分类 | 国家统计局国家数据 `data.stats.gov.cn` / `stats.gov.cn` | 每月 | 只有同比/环比，没有绝对价 |
| 成品油：92/95号汽油、柴油全国均价 | 国家发改委调价公告 | 每 10 个工作日，调价时更新 | 事件驱动 |
| 电、气 | 各省发改委目录价 | 政策调整时更新 | 没有全国统一价，按省维护 |

每条价格必须带齐 7 个字段：品类规格、价格类型（零售/批发/指数）、数值、单位、地区、监测周期+发布日期、环比/同比、来源链接。

## 自动化是怎么跑的

不是前端实时调官方接口——官方站大多没有公开 API，而且对直接请求会拦截（实测：国家统计局返回服务异常页，商务预报返回 403）。

所以用 **定时任务 + 抓取 + 快照 + 校验**：

```
GitHub Actions 定时触发
  ├─ 工作日 15:00  scripts/fetch_wholesale.py   → data/snapshots/wholesale-YYYY-MM-DD.json
  ├─ 每周六 09:00  scripts/fetch_retail.py      → data/snapshots/retail-YYYY-MM-DD.json
  │                 （同时检查成品油调价）
  ├─ 每月 10 日     scripts/fetch_cpi.py         → data/snapshots/cpi-YYYY-MM.json
  └─ 校验通过 → 提交快照 → 触发部署 → 网站自动更新
```

校验四道关：单位、口径（零售/批发/指数分开）、数值合理区间、来源一致。
抓不到就失败告警、保留上一期快照、页面标注“未更新”，**绝不编数字**。

## 部署

- 网站是静态站，读 `data/snapshots/` 里最新的快照 JSON 渲染。
- 推荐部署：GitHub Pages / Cloudflare Pages / Vercel，三选一，数据更新提交后自动重新部署。
- 本地预览：直接打开 `site/index.html`，或 `python3 -m http.server`。

## 本地运行抓取

```bash
pip install -r scripts/requirements.txt
python3 scripts/fetch_wholesale.py --date 2026-12-11
python3 scripts/fetch_retail.py --week 2026-12-07
python3 scripts/fetch_cpi.py --month 2026-11
python3 scripts/validate.py data/snapshots/
```

## 不做清单

- 不用促销价、电商价
- 不混批发价和零售价
- 不预测未来价格
- 不编造没有来源的本地价
- 不把 CPI 指数当成绝对价格

## 许可证

MIT License，见 `LICENSE`。
