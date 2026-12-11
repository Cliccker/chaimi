"""采集国家统计局公开发布的居民消费价格月报。"""
import argparse
import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

from fetch_common import HEADERS, retry, save_snapshot

LISTING = "https://www.stats.gov.cn/sj/zxfb/"
SOURCE = "国家统计局"
CATEGORIES = ("食品", "粮食", "食用油", "鲜菜", "猪肉", "牛肉", "羊肉", "水产品",
              "蛋类", "奶类", "鲜果", "水电燃料", "交通工具用能源")


def get_html(session, url):
    response = session.get(url, timeout=20)
    response.raise_for_status()
    return BeautifulSoup(response.content.decode("utf-8-sig"), "html.parser")


def fetch_snapshot(month):
    title_prefix = f"{month.year}年{month.month}月份居民消费价格同比"
    period = month.strftime("%Y-%m")
    with requests.Session() as session:
        session.headers.update(HEADERS)
        for number in range(6):
            listing = get_html(session, LISTING if not number else f"{LISTING}index_{number}.html")
            links = {urljoin(LISTING, link["href"]) for link in listing.select("a[href]")
                     if link.get_text(strip=True).startswith(title_prefix)}
            if len(links) > 1:
                raise ValueError(f"找到多份 {period} CPI 月报")
            if links:
                source_url = links.pop()
                report = get_html(session, source_url)
                break
        else:
            raise ValueError(f"国家统计局暂未找到 {period} CPI 月报")

    title = report.select_one('meta[name="ArticleTitle"]')
    published = report.select_one('meta[name="PubDate"]')
    if not title or not title["content"].startswith(title_prefix) or not published:
        raise ValueError(f"CPI 月报标题或发布日期无法核对：{period}")
    published_at = datetime.strptime(published["content"].split()[0], "%Y/%m/%d").date()
    if published_at.replace(day=1) <= month:
        raise ValueError(f"CPI 月报发布日期早于统计期末：{period}")

    for table in report.select("table"):
        rows = [[re.sub(r"\s+", "", cell.get_text()) for cell in row.select("td,th")]
                for row in table.select("tr")]
        if rows and rows[0][1:3] == ["环比涨跌幅（%）", "同比涨跌幅（%）"]:
            break
    else:
        raise ValueError("CPI 月报缺少同比和环比表")

    items = []
    for cells in rows[1:]:
        if len(cells) < 3:
            continue
        category = cells[0].removeprefix("其中：")
        if category not in CATEGORIES:
            continue
        monthly, annual = (Decimal(cell) for cell in cells[1:3])
        items.append(dict(product_id=category, category=category, spec="居民消费价格指数", group="指数",
                          price_type="index", value=float(100 + annual), unit="上年同月=100",
                          region="全国", period=period, published_at=published_at.isoformat(),
                          mom=float(monthly), yoy=float(annual), source_url=source_url,
                          source_name=SOURCE, source_id="nbs-cpi",
                          evidence=f"{category}：环比 {cells[1]}%，同比 {cells[2]}%"))
    if sorted(row["category"] for row in items) != sorted(CATEGORIES):
        raise ValueError("CPI 月报的食品或能源分类不完整")
    return {"items": items}


if __name__ == "__main__":
    today = datetime.now(timezone(timedelta(hours=8))).date()
    preceding_month = (today.replace(day=1) - timedelta(days=1)).strftime("%Y-%m")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--month", default=preceding_month, metavar="YYYY-MM")
    args = parser.parse_args()
    month = date.fromisoformat(f"{args.month}-01")
    payload = retry(lambda: fetch_snapshot(month))
    print(save_snapshot(f"cpi-{args.month}.json", payload))
