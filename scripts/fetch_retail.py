"""商务部商务预报零售价周更抓取（骨架）。

来源：商务部商务预报 cif.mofcom.gov.cn
  - 生活必需品市场监测系统，每周分省/市发布
  - 大米、面粉、食用油、猪肉、牛肉、鸡蛋等零售价

注意：该站对裸请求会返回 403，CI 里请用浏览器 UA + 重试，
仍失败则让任务失败告警，不要用旧数据冒充新数据。
"""
# TODO: 实现 cif.mofcom.gov.cn 最新一周文章解析，调用 fetch_common.save_snapshot()
# 快照名：retail-YYYY-MM-DD.json
raise SystemExit("TODO: 按商务预报最新一周文章结构实现解析后再启用")
