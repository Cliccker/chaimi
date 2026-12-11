"""国家统计局 CPI 月更抓取（骨架）。

来源：stats.gov.cn CPI 解读 + data.stats.gov.cn 分类指数
  - 每月 9 日左右发布上月 CPI
  - 只记同比/环比，CPI 是指数，不是绝对价格

注意：国家数据接口是非官方文档，端点会改名（2026-06 由
getEsDataByCidAndDt 改为 stream/esData），且有反爬，
直接请求常返回服务异常页。请用浏览器方式获取，失败告警。
"""
# TODO: 实现 CPI 分类指数解析，调用 fetch_common.save_snapshot()
# 快照名：cpi-YYYY-MM.json
raise SystemExit("TODO: 按当月 CPI 发布页结构实现解析后再启用")
