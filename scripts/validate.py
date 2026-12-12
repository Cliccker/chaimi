"""校验要公开发布的数据。用法：python scripts/validate.py data/snapshots"""
import json
import math
import re
import sys
from datetime import date, datetime
from pathlib import Path
from urllib.parse import urlparse

from fetch_common import REQUIRED_FIELDS, ROOT

SOURCES = json.loads((ROOT / "data/catalog/sources.json").read_text(encoding="utf-8"))
PRICE_SOURCES = {source["id"]: source for source in SOURCES.values()}
PRICE_UNITS = {"元/公斤", "元/500克", "元/500毫升", "元/升", "元/个", "元/瓶", "元/袋", "元/5升"}
INDEX_UNITS = {"指数点", "上年同月=100"}
GROUPS = {"粮油", "肉蛋", "蔬菜", "水果", "水产", "其他", "指数"}
FILE_SOURCES = {key: source["id"] for key, source in SOURCES.items()}
EXTRA_FIELDS = {"source_id", "product_id", "group", "evidence"}


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def valid_url(value, host=None):
    if not isinstance(value, str):
        return False
    url = urlparse(value)
    return (url.scheme == "https" and url.username is None and url.password is None
            and (url.hostname == host if host else bool(url.hostname and url.hostname.endswith(".gov.cn"))))


def period_end(value):
    if re.fullmatch(r"\d{4}-\d{2}", value):
        normalized = date.fromisoformat(value + "-01")
        return normalized
    periods = value.split(" 至 ")
    dates = [date.fromisoformat(part) for part in periods]
    if len(dates) > 2 or dates[-1] < dates[0] or any(str(day) != part for day, part in zip(dates, periods)):
        raise ValueError(f"监测期无效：{value}")
    return dates[-1]


def require_text(row, fields):
    for field in fields:
        if not isinstance(row.get(field), str) or not row[field].strip():
            raise ValueError(f"{field} 缺失或为空")


def check_price(row, source_id):
    require_text(row, (set(REQUIRED_FIELDS) | EXTRA_FIELDS) - {"value", "mom", "yoy"})
    source = PRICE_SOURCES[source_id]
    hosts, region, kinds = source["hosts"], source["region"], source["types"]
    if row.get("channel", "") not in source.get("channels", [""]):
        raise ValueError("监测渠道不符")
    if (row["source_id"] != source_id or row["region"] != region
            or not any(valid_url(row["source_url"], host) for host in hosts)):
        raise ValueError("来源、地区与快照类型不一致")
    kind = row["price_type"]
    if source_id == "beijing" and (row["channel"] == "批发市场") != (kind == "wholesale"):
        raise ValueError("北京市场渠道与价种不符")
    if kind not in kinds or row["group"] not in GROUPS:
        raise ValueError("未知价格口径或商品类别")
    if row["unit"] not in (INDEX_UNITS if kind == "index" else PRICE_UNITS):
        raise ValueError(f"{kind} 不可使用单位 {row['unit']}")
    if not finite(row.get("value")) or row["value"] <= 0:
        raise ValueError("价格或指数须为有限正数")
    for field in ("mom", "yoy"):
        if field not in row or (row[field] is not None and not finite(row[field])):
            raise ValueError(f"{field} 必须存在，值为有限数字或 null")
    if period_end(row["period"]) > date.fromisoformat(row["published_at"]):
        raise ValueError("监测期晚于发布日期")


def series_key(row):
    fields = ("source_id", "region", "product_id", "spec", "price_type", "unit")
    return (row.get("channel", ""),) + tuple(row[key] for key in fields)


def check_oil(row, period):
    require_text(row, ("status", "period", "published_at", "evidence"))
    if row["period"] != period or date.fromisoformat(row["published_at"]) < date.fromisoformat(period):
        raise ValueError("成品油公告日期与文件名不符")
    source = row["source"]
    require_text(source, ("name", "url"))
    if not valid_url(source["url"], "www.ndrc.gov.cn"):
        raise ValueError("成品油事件需链接国家发改委公告")
    if row["status"] == "adjusted":
        if row["effective_at"] is not None:
            effective = datetime.fromisoformat(row["effective_at"])
            if effective.tzinfo is None or effective.date() < date.fromisoformat(period):
                raise ValueError("调价公告的生效时间无效")
        changes = row["changes"]
        if changes["unit"] != "元/吨" or any(
            not finite(changes.get(key)) or not changes[key] for key in ("gasoline", "diesel")
        ):
            raise ValueError("调价事件缺少有效调价金额")
    elif row["status"] != "unchanged" or row["effective_at"] is not None or row.get("changes"):
        raise ValueError("成品油公告状态不一致")


def validate_file(path):
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        match = re.fullmatch(r"([a-z_]+)-(\d{4}-\d{2}(?:-\d{2})?)", path.stem)
        if not match or not isinstance(payload, dict):
            raise ValueError("快照文件名或内容结构无效")
        kind, period = match.groups()
        period_end(period)
        if kind not in SOURCES:
            raise ValueError("未知来源")
        if (len(period) == 7) != (kind == "cpi"):
            raise ValueError("快照日期粒度与来源不符")
        if kind == "oil":
            check_oil(payload, period)
            return []
        if not isinstance(payload.get("items"), list) or not payload["items"]:
            raise ValueError("items 为空或不是数组")
        seen = set()
        for row in payload["items"]:
            check_price(row, FILE_SOURCES[kind])
            if row["period"].split(" 至 ")[-1] != period:
                raise ValueError(f"快照名与监测期不符：{row['period']}")
            key = series_key(row)
            if key in seen:
                raise ValueError(f"重复的价格：{row['category']} {row['spec']}")
            seen.add(key)
    except (AttributeError, KeyError, OverflowError, TypeError, ValueError, OSError) as error:
        return [f"{path}: {error}"]
    return []


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/snapshots")
    files = [target] if target.is_file() else sorted(target.glob("*.json"))
    errors = [error for file in files for error in validate_file(file)]
    if not files:
        errors.append(f"{target}: 没有快照")
    if errors:
        sys.exit("\n".join(errors))
    print(f"OK: {len(files)} 个快照通过校验")
