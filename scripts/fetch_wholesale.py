"""采集农业农村部市场与信息化司的全国批发日报。"""
import argparse
import re
import sys
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

from fetch_common import HEADERS, retry, save_snapshot

BULLETINS = "https://scs.moa.gov.cn/jcyj/"
SYSTEM = "https://pfsc.agri.cn/"
SOURCE = "农业农村部市场与信息化司"
INDEX = "农产品批发价格200指数"
NUM = r"[0-9]+(?:\.[0-9]+)?"
PRICES = {
    "猪肉": ("猪肉", "肉蛋"), "牛肉": ("牛肉", "肉蛋"),
    "羊肉": ("羊肉", "肉蛋"), "鸡蛋": ("鸡蛋", "肉蛋"),
    "白条鸡": ("白条鸡", "肉蛋"), "28种蔬菜": ("蔬菜", "蔬菜"),
    "6种水果": ("水果", "水果"), "鲫鱼": ("鲫鱼", "水产"),
    "鲤鱼": ("鲤鱼", "水产"), "白鲢鱼": ("白鲢鱼", "水产"),
    "大带鱼": ("大带鱼", "水产"),
}
CHINA = timezone(timedelta(hours=8))


def get_html(session, url):
    response = session.get(url, timeout=20)
    response.raise_for_status()
    return BeautifulSoup(response.content.decode("utf-8-sig"), "html.parser")


def ministry_report(session, period):
    listing = get_html(session, BULLETINS)
    links = {
        urljoin(BULLETINS, link["href"])
        for link in listing.select("a[href][title]")
        if INDEX in link["title"] and link.get_text(strip=True).endswith(period)
        and re.fullmatch(r"\./\d{6}/t\d{8}_\d+\.htm", link["href"])
    }
    if len(links) != 1:
        raise ValueError(f"农业农村部官方栏目未找到唯一的 {period} 批发日报")
    source_url = links.pop()
    bulletin = get_html(session, source_url)
    date_meta = bulletin.select_one('meta[name="PubDate"]')
    paragraph = bulletin.select_one(".TRS_Editor p")
    if not date_meta or date_meta["content"].split()[0] != period or not paragraph:
        raise ValueError(f"批发日报正文缺失或发布日期与 {period} 不符")
    return source_url, paragraph.get_text()


def system_report(session, period):
    response = session.post(urljoin(SYSTEM, "api/FarmDaily/list"),
                            json={"pageNum": 1, "pageSize": 20}, timeout=20)
    response.raise_for_status()
    payload = response.json()
    if payload.get("code") != 200 or not isinstance(payload.get("content", {}).get("list"), list):
        raise ValueError("全国农产品批发市场价格信息系统未返回批发日报列表")
    reports = [row for row in payload["content"]["list"]
               if row.get("daylyDate", "").split(" ", 1)[0] == period]
    if len(reports) != 1:
        raise ValueError(f"价格信息系统未找到唯一的 {period} 批发日报")
    report = reports[0]
    if (report.get("source") != SOURCE or INDEX not in report.get("counclesion", "")
            or report.get("createDate", "").split(" ", 1)[0] != period
            or not re.fullmatch(r"[a-f0-9]{32}", report.get("id", ""))):
        raise ValueError("价格信息系统日报的来源、标识或发布日期不符")
    source_url = f"{SYSTEM}#/analysisReportDetial?id={report['id']}&topTabActive=0"
    return source_url, report["countentstr"]


def parse_report(day, source_url, text):
    period = day.isoformat()
    text = re.sub(r"\s+", "", text)
    if f"据农业农村部监测，{day.month}月{day.day}日" not in text or "全国农产品批发市场" not in text:
        raise ValueError(f"批发日报未标明 {period} 的全国市场监测值")

    def parse_item(label, category, spec, group, price_type, unit, pattern):
        match = re.search(pattern, text)
        if match is None:
            raise ValueError(f"{period} 批发日报缺少{label}的{unit}数值")
        return dict(product_id=label, category=category, spec=spec, group=group,
                    price_type=price_type, value=float(match[1]), unit=unit,
                    region="全国", period=period, published_at=period, mom=None,
                    yoy=None, source_url=source_url, source_name=SOURCE,
                    source_id="moa-wholesale", evidence=match[0])

    items = [parse_item(INDEX, INDEX, "全国批发价格指数", "指数", "index", "指数点",
                        rf'“{INDEX}”为({NUM})')]
    for label, (category, group) in PRICES.items():
        spec = f"{label}平均" if label != category else "批发均价"
        items.append(parse_item(label, category, spec, group, "wholesale", "元/公斤",
                                rf"{label}(?:平均价格为)?({NUM})元/公斤"))
    return {"items": items}


def fetch_snapshot(day):
    with requests.Session() as session:
        session.headers.update(HEADERS)
        try:
            return parse_report(day, *ministry_report(session, day.isoformat()))
        except (requests.RequestException, KeyError, TypeError, ValueError) as error:
            print(f"部委日报栏目读取失败，尝试批发价格信息系统的同一日报：{error}", file=sys.stderr)
        return parse_report(day, *system_report(session, day.isoformat()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", type=date.fromisoformat, default=datetime.now(CHINA).date(),
                        help="采集日期（北京时间，默认今天）")
    args = parser.parse_args()
    payload = retry(lambda: fetch_snapshot(args.date))
    print(save_snapshot(f"wholesale-{args.date}.json", payload))
