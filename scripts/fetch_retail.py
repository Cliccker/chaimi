"""采集营口市发改委发布的农副产品市场零售参考价格。"""
import argparse
import re
from datetime import date
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

from fetch_common import HEADERS, retry, save_snapshot

SITE = "https://www.yingkou.gov.cn"
LISTING = f"{SITE}/EWB_YK_Mid/rest/lightfrontaction/getpageinfolist"
COLUMN = "006004"
SITE_GUID = "7eb5f7f1-9041-43ad-8e13-8fcb82ea831a"
SOURCE = "营口市发改委"
TITLE = "农副产品市场零售参考价格表"
HEADER = "零售价（500克、元）"
NOTE = "注：价格信息来源于市发改委农副产品价格监测点平均价格"
ARTICLE_PATH = re.compile(r"/006/006004/([0-9]{8})/[a-f0-9-]{36}\.html")
PERIOD_LINE = re.compile(rf"{SOURCE}\s*([0-9]{{4}})年([0-9]{{1,2}})月([0-9]{{1,2}})日")
PRODUCT_GROUPS = {
    "粮油": "大米 面粉 豆油",
    "肉蛋": "猪肉 牛肉 羊肉 鸡肉 鸡蛋",
    "蔬菜": "菠菜 芹菜 大白菜 白萝卜 黄瓜 土豆 青椒 圆葱 西红柿 蒜薹 菜花 韭菜 茄子 油菜 胡萝卜 豆角",
    "其他": "鲜奶",
}
GROUP = {name: group for group, names in PRODUCT_GROUPS.items() for name in names.split()}


def listing_entries(session):
    # The government column uses this endpoint to load its archive by page.
    response = session.post(LISTING, json={
        "token": "",
        "params": {"siteGuid": SITE_GUID, "categoryNum": COLUMN, "pageIndex": "0"},
    }, timeout=20)
    response.raise_for_status()
    payload = response.json()
    if payload["status"]["code"] != 100 or not isinstance(payload["custom"]["data"], list):
        raise ValueError("营口价情监测栏目未返回有效列表")

    entries = []
    for entry in payload["custom"]["data"]:
        if entry["realtitle"] != TITLE:
            continue
        published_at = date.fromisoformat(entry["infodate"])
        path = entry["infourl"]
        match = ARTICLE_PATH.fullmatch(path)
        if entry["categorynum"] != COLUMN or not match or match[1] != published_at.strftime("%Y%m%d"):
            raise ValueError(f"营口零售公告链接或发布日期无效：{path}")
        entries.append((published_at, urljoin(SITE, path)))
    if not entries:
        raise ValueError("营口价情监测栏目未找到零售参考价格表")
    return sorted(set(entries), reverse=True)


def parse_bulletin(html, published_at, source_url):
    soup = BeautifulSoup(html, "html.parser")
    for name, expected in (("ArticleTitle", TITLE), ("ContentSource", SOURCE),
                           ("PubDate", published_at.isoformat())):
        meta = soup.select_one(f'meta[name="{name}"]')
        if not meta or meta.get("content") != expected:
            raise ValueError(f"营口零售公告的 {name} 不符：{source_url}")

    tables = soup.select("#ivs_content table")
    if len(tables) != 1:
        raise ValueError(f"营口零售公告缺少唯一价格表：{source_url}")
    rows = [[cell.get_text(" ", strip=True) for cell in row.find_all(["td", "th"], recursive=False)]
            for row in tables[0].select("tr")]
    if (len(rows) < 6 or rows[0] != [TITLE] or len(rows[1]) != 1
            or rows[2] != ["商品名称", "规格、等级（牌号）", HEADER]
            or rows[3] != ["当日价格", "前日价格", "涨跌幅%"] or rows[-1] != [NOTE]):
        raise ValueError(f"营口零售价格表表头或监测口径不符：{source_url}")

    match = PERIOD_LINE.fullmatch(rows[1][0])
    if not match:
        raise ValueError(f"营口零售价格表缺少监测日期：{source_url}")
    period = date(*(int(part) for part in match.groups()))
    if period > published_at:
        raise ValueError(f"营口零售价格表监测日期晚于发布日期：{source_url}")

    items = []
    seen = set()
    for row_number, row in enumerate(rows[4:-1], start=1):
        if len(row) != 5 or not row[1] or not re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", row[2]):
            raise ValueError(f"营口零售价格表商品行无效：{source_url} {row}")
        name, spec, raw_value, _, _ = row
        product_id = "猪肉" if name == "鲜猪肉" else name
        value = float(raw_value)
        if product_id in seen or product_id not in GROUP or not 0 < value < float("inf"):
            raise ValueError(f"营口零售价格表商品未知、重复或价格无效：{source_url} {row}")
        seen.add(product_id)
        # The oil row gives a bottled specification but no pack size or pricing basis.
        if name == "豆油" and spec == "桶装一级浸出":
            continue
        evidence = f"{TITLE}第 {row_number} 条｜{name}｜{spec}｜当日价格 {raw_value}｜{HEADER}｜{NOTE}"
        item = dict(category=product_id, product_id=product_id, group=GROUP[product_id], spec=spec,
                    price_type="retail", value=value, unit="元/500克", region="营口",
                    period=period.isoformat(), published_at=published_at.isoformat(), mom=None,
                    yoy=None, source_url=source_url, source_name=SOURCE, source_id="yingkou-retail",
                    evidence=evidence)
        if name == "鲜奶" and spec == "袋装/500ml":
            item.update(unit="元/500毫升", original_value=value, original_unit="元/500ml")
        items.append(item)
    if not items:
        raise ValueError(f"营口零售价格表缺少可用价格：{source_url}")
    return period, {"items": items}


def fetch_snapshots(count):
    snapshots = {}
    with requests.Session() as session:
        session.headers.update(HEADERS)
        entries = listing_entries(session)
        for published_at, source_url in entries:
            # A later observation cannot be in a bulletin published before our cutoff.
            if len(snapshots) >= count and published_at < sorted(snapshots, reverse=True)[count - 1]:
                break
            response = session.get(source_url, timeout=20)
            response.raise_for_status()
            if response.url != source_url:
                raise ValueError(f"营口零售公告重定向：{source_url} → {response.url}")
            period, snapshot = parse_bulletin(response.content, published_at, source_url)
            snapshots.setdefault(period, snapshot)
    if len(snapshots) < count:
        raise ValueError(f"营口价情监测栏目仅找到 {len(snapshots)} 个有效监测日期，请求 {count} 个")
    return sorted(snapshots.items(), reverse=True)[:count]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--count", type=int, default=1, help="采集最近几个监测日期（默认 1 个，限栏目首页）")
    args = parser.parse_args()
    if args.count < 1:
        parser.error("--count 必须为正整数")
    for period, payload in retry(lambda: fetch_snapshots(args.count)):
        print(save_snapshot(f"retail-{period}.json", payload))
