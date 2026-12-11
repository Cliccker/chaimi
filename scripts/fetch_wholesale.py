"""农业农村部批发价日更抓取（骨架）。

来源：全国农产品批发市场价格信息系统 pfsc.agri.cn
  - 农产品批发价格200指数、猪牛羊肉、鸡蛋、28种蔬菜、6种水果批发均价
  - 工作日每天 14 时后发布当日数据

注意：该站对裸请求会拦截/跳转，CI 里如遇 403/302，
请改用带浏览器 UA + 重试，仍失败则让任务失败告警，
不要用旧数据冒充新数据，也不要编数字。
具体解析逻辑按当日页面结构实现，输出见 fetch_common.REQUIRED_FIELDS。
"""
# TODO: 实现 pfsc.agri.cn 当日页面解析，调用 fetch_common.save_snapshot()
# 快照名：wholesale-YYYY-MM-DD.json
raise SystemExit("TODO: 按 pfsc.agri.cn 当日页面结构实现解析后再启用")
