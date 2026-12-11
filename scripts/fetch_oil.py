"""从国家发展改革委新闻发布栏目采集最新成品油调价事件。"""
import argparse
import re
from datetime import date, datetime, time, timedelta, timezone
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

from fetch_common import HEADERS, retry, save_snapshot

LISTING = "https://www.ndrc.gov.cn/xwdt/xwfb/"
CHINA_TIME = timezone(timedelta(hours=8))
TITLE = re.compile(
    r"^(\d{4})年(\d{1,2})月(\d{1,2})日.*成品油价格.*(?:调整|调控)"
)
UNCHANGED = re.compile(r"(?:不作|不做|暂不|不予)(?:调整|调价)")
EFFECTIVE = re.compile(
    r"自\s*(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日\s*(\d{1,2})(?:时|:(\d{2}))起"
)
AMOUNTS = r"([上下])调\s*(\d+)元[、，,]\s*(\d+)元"
ACTUAL_CHANGE = re.compile(r"实际(?:分别)?" + AMOUNTS)
STANDARD_CHANGE = re.compile(r"每吨分别" + AMOUNTS)


def fetch_page(url):
    response = requests.get(url, headers=HEADERS, timeout=20)
    response.raise_for_status()
    if not response.url.startswith(LISTING):
        raise ValueError(f"国家发展改革委公告地址异常：{response.url}")
    return BeautifulSoup(response.content, "html.parser")


def find_notices(backfill):
    # 新闻发布栏目按发布时间倒序排列，翻页以覆盖头版未保留调价公告的情况。
    notices = {}
    for suffix in ("", "index_1.html", "index_2.html"):
        listing = fetch_page(LISTING + suffix)
        entries = listing.select(".list .u-list li > a[href]")
        if not entries:
            raise ValueError(f"国家发展改革委新闻发布列表为空：{LISTING + suffix}")
        for entry in entries:
            title = entry.get("title") or entry.get_text(strip=True)
            match = TITLE.match(title)
            if not match:
                continue
            link = urljoin(LISTING, entry["href"])
            if not re.fullmatch(re.escape(LISTING) + r"\d{6}/t\d{8}_\d+\.html", link):
                raise ValueError(f"成品油公告链接格式异常：{link}")
            period = date(*(int(part) for part in match.groups()))
            notices.setdefault(period, (link, title))
        if notices and not backfill:
            break
    if not notices:
        raise ValueError("国家发展改革委新闻发布栏目前三页无成品油调整公告")
    periods = sorted(notices) if backfill else [max(notices)]
    return [(period, *notices[period]) for period in periods]


def parse_notice(page, period, url, listed_title):
    title = page.select_one("h2.article_title")
    published = page.select_one(".shezhi .time")
    body = page.select_one(".Custom_UnionStyle")
    if title is None or title.get_text(strip=True) != listed_title or not published or not body:
        raise ValueError(f"成品油公告正文或元数据异常：{url}")
    published_at = re.fullmatch(r"发布时间[：:]\s*(\d{4})/(\d{2})/(\d{2})", published.get_text(strip=True))
    if not published_at:
        raise ValueError(f"成品油公告发布日期格式异常：{url}")

    paragraphs = body.get_text("\n", strip=True).splitlines()
    # 只保留本次决议段，避免把正文提到的上一次调整解释为本次事件。
    unchanged = bool(UNCHANGED.search(listed_title))
    evidence = next((paragraph for paragraph in paragraphs if (
        UNCHANGED.search(paragraph) if unchanged else re.search(r"每吨|[上下]调", paragraph)
    )), None)
    if not evidence:
        raise ValueError(f"成品油公告缺少明确的调价证据：{url}")

    event = {
        "status": "unchanged" if unchanged else "adjusted",
        "period": period.isoformat(),
        "published_at": date(*(int(part) for part in published_at.groups())).isoformat(),
        "effective_at": None,
        "source": {"name": "国家发展和改革委员会", "url": url},
        "evidence": evidence,
    }
    if unchanged:
        return event

    effective = EFFECTIVE.search(evidence)
    if effective:
        year, month, day, hour, minute = effective.groups()
        effective_date = date(int(year or period.year), int(month), int(day))
        effective_time = datetime.combine(effective_date, time(), tzinfo=CHINA_TIME)
        event["effective_at"] = (effective_time + timedelta(hours=int(hour), minutes=int(minute or 0))).isoformat()

    # 调控公告同时列出按机制测算的幅度和实际调幅，取实际调幅。
    amounts = ACTUAL_CHANGE.search(evidence) or STANDARD_CHANGE.search(evidence)
    if amounts:
        direction, gasoline, diesel = amounts.groups()
        sign = -1 if direction == "下" else 1
        event["changes"] = {"gasoline": sign * int(gasoline), "diesel": sign * int(diesel), "unit": "元/吨"}
    return event


def collect(backfill):
    return [
        parse_notice(fetch_page(url), period, url, title)
        for period, url, title in find_notices(backfill)
    ]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--backfill", action="store_true", help="补录新闻发布栏目前三页的全部调价公告")
    args = parser.parse_args()
    for event in retry(lambda: collect(args.backfill)):
        print(save_snapshot(f"oil-{event['period']}.json", event))
