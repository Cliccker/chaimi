"""验证已保存的数据并构建 GitHub Pages 静态目录。"""
import argparse
import hashlib
import json
import re
import shutil
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

from fetch_common import ROOT
from validate import SOURCES, finite, period_end, require_text, series_key, valid_url, validate_file

DATA = ROOT / "data"
CONVERSIONS = {"元/500克": ("元/公斤", 2), "元/500毫升": ("元/升", 2)}


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def catalog(name):
    rows = load(DATA / "catalog" / f"{name}.json")
    seen = set()
    for row in rows:
        require_text(row, ("id", "area", "product", "evidence"))
        require_text(row["source"], ("name", "url"))
        if not valid_url(row["source"]["url"]) or row["id"] in seen:
            raise ValueError(f"{name} 来源或编号无效：{row['id']}")
        seen.add(row["id"])
        if name == "season":
            start, end = (period_end(row[key]) for key in ("start", "end"))
            published = date.fromisoformat(row["published_at"])
            if (start > end or start.year != row["year"] or row["status"] not in {"observed", "expected"}
                    or (row["status"] == "observed" and start > published)):
                raise ValueError(f"上市窗口或状态无效：{row['id']}")
        elif not isinstance(row.get("directions"), list) or not row["directions"] or any(
            not isinstance(step, str) or not step.strip() for step in row["directions"]
        ):
            raise ValueError(f"查询步骤无效：{row['id']}")
        elif "caps" in row:
            effective = datetime.fromisoformat(row["effective_at"])
            if (effective.tzinfo is None or date.fromisoformat(row["verified_at"]) < effective.date()
                    or not isinstance(row["caps"], list) or not row["caps"]):
                raise ValueError(f"燃油限价缺少有效的生效和核对日期：{row['id']}")
            for cap in row["caps"]:
                require_text(cap, ("product", "unit"))
                if cap["unit"] != "元/升" or not finite(cap.get("value")) or cap["value"] <= 0:
                    raise ValueError(f"燃油限价或单位无效：{row['id']}")
    return rows


def product_directory():
    products = load(DATA / "catalog/products.json")
    names = {}
    for slug, product in products.items():
        if not re.fullmatch(r"[a-z][a-z0-9-]*", slug):
            raise ValueError(slug)
        for name in [product["name"], *product["aliases"]]:
            if name in names:
                raise ValueError(f"重复商品名：{name}")
            names[name] = slug
    return products, names


def product_icon(slug, row):
    if (ROOT / "site/assets/products" / f"{slug}.svg").is_file():
        return slug
    name = row["category"]
    for pattern, icon in [
        ("番茄", "tomato"), ("南瓜", "pumpkin"), ("萝卜", "radish"), ("洋葱", "onion"),
        ("芹", "celery"), ("茄$", "eggplant"), ("土豆", "potato"), ("蒜苔|蒜苗", "garlic-shoot"),
        ("鸡蛋", "egg"), ("光鸡", "whole-chicken"), ("菇", "mushroom"), ("玉米", "corn"),
        ("豆角|四季豆|扁豆|刀豆|长豆", "bean"), ("花菜", "cauliflower"), ("白菜|娃娃菜", "cabbage"),
        ("椒", "pepper"), ("黄瓜|青瓜", "cucumber"), ("葱", "scallion"), ("蒜", "garlic"),
        ("面粉", "flour"), ("油$", "oil"), ("姜", "ginger"), ("包菜", "round-cabbage"),
    ]:
        if re.search(pattern, name):
            return icon
    return {"粮油": "rice", "肉蛋": "pork", "水果": "apple", "水产": "carp"}.get(row["group"], "generic")


def public_data(output):
    files = sorted((DATA / "snapshots").glob("*.json"))
    if not files:
        raise ValueError("缺少可发布的快照")
    errors = [error for file in files for error in validate_file(file)]
    if errors:
        raise ValueError("\n".join(errors))

    statuses = {}
    for path in sorted((DATA / "status").glob("*.json")):
        status = load(path)
        if path.stem not in SOURCES or type(status.get("ok")) is not bool:
            raise ValueError(f"无法识别的检查状态：{path}")
        date.fromisoformat(status["checked_at"])
        statuses[path.stem] = status

    products, names = product_directory()
    histories = defaultdict(list)
    series = defaultdict(list)
    oil = []
    for file in files:
        kind, period = file.stem.split("-", 1)
        snapshot = load(file)
        stale = statuses.get(kind, {}).get("ok") is False
        if kind == "oil":
            oil.append({**snapshot, "stale": stale})
            continue
        for row in snapshot["items"]:
            unit, _ = CONVERSIONS.get(row["unit"], (row["unit"], 1))
            key = (*series_key(row)[:-1], unit)
            if series[key] and series[key][-1]["period"] == row["period"]:
                raise ValueError(f"相同监测期出现重复报价：{file.name} {row['product_id']}")
            series[key].append({**row, "kind": kind, "stale": stale})

    prices = []
    for rows in series.values():
        current = rows[-1]
        if current["price_type"] == "index":
            prices.append(current)
            continue
        name = current["category"]
        slug = names.get(name, "item-" + hashlib.sha256(name.encode()).hexdigest()[:16])
        product = products.setdefault(slug, {"name": name, "aliases": []})
        product["icon"] = product_icon(slug, current)
        _, display_factor = CONVERSIONS.get(current["unit"], (current["unit"], 1))
        history = []
        for row in rows:
            _, stored_factor = CONVERSIONS.get(row["unit"], (row["unit"], 1))
            amount = Decimal(str(row["value"])) * stored_factor / display_factor
            history.append({"value": float(amount), "period": row["period"], "source_url": row["source_url"],
                            "original": row["value"], "unit": row["unit"], "published_at": row["published_at"]})
        summary = {**current, "slug": slug, "previous": history[-2] if len(history) > 1 else None}
        prices.append(summary)
        histories[slug].append({**summary, "history": history})
    directory = output / "data/history"
    directory.mkdir(exist_ok=True, parents=True)
    for slug, entries in histories.items():
        (directory / f"{slug}.json").write_text(json.dumps(entries, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for older_notice in oil[:-1]:
        older_notice["stale"] = False
    return {"prices": prices, "products": products, "sources": SOURCES, "seasons": catalog("season"), "energy": catalog("energy"),
            "oil": list(reversed(oil)), "statuses": statuses}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    payload = json.dumps(public_data(args.output), ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    shutil.copytree(ROOT / "site", args.output, dirs_exist_ok=True, ignore=shutil.ignore_patterns("AGENTS.md"))
    (args.output / "data.json").write_text(payload + "\n", encoding="utf-8")
