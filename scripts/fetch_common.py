"""柴米油盐：抓取公共工具。

设计原则：
- 官方源没有稳定公开 API，且对裸 curl / 无头请求会拦截，
  所以每个抓取器都要：带浏览器 UA、重试、失败时明确报错、不编数字。
- 抓到的数据先写快照 JSON，再由 validate.py 校验，校验不过不入库、不发布。
"""
import json
import os
import time
from pathlib import Path

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"
    ),
    "Accept": "text/html,application/json,*/*",
    "Accept-Language": "zh-CN,zh;q=0.9",
}

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT_DIR = Path(os.environ.get("CHAIMI_SNAPSHOT_DIR", ROOT / "data" / "snapshots"))

# 每条价格必须带齐的字段
REQUIRED_FIELDS = [
    "category",      # 品类，如 大米 / 猪肉 / 92号汽油
    "spec",          # 规格，如 粳米 / 后腿肉
    "price_type",    # retail | wholesale | index
    "value",         # 数值
    "unit",          # 元/公斤 | 元/升 | 指数(上年同月=100)
    "region",        # 全国 | 北京 | 河北 ...
    "period",        # 监测周期，如 2026-12-07 至 2026-12-13
    "published_at",  # 来源发布日期
    "mom",           # 环比，可为 None
    "yoy",           # 同比，可为 None
    "source_url",    # 来源链接
    "source_name",   # 来源名称
]


def save_snapshot(name: str, payload: dict) -> Path:
    SNAPSHOT_DIR.mkdir(parents=True, exist_ok=True)
    path = SNAPSHOT_DIR / name
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    return path


def retry(fn, tries: int = 2, delay: float = 5.0):
    """失败重试一次；仍失败就抛错，让 Actions 告警，不要静默用旧数据冒充新数据。"""
    last = None
    for i in range(tries):
        try:
            return fn()
        except Exception as e:  # noqa: BLE001
            last = e
            if i < tries - 1:
                time.sleep(delay)
    raise last
