"""地方报价。逐页核对表头、报告期和单位，再按监测期分组。"""
import re
import subprocess
import time
from collections import defaultdict
from datetime import date, timedelta
from urllib.parse import urlencode, urljoin

import requests
from bs4 import BeautifulSoup

from fetch_common import HEADERS
from validate import SOURCES, valid_url

TITLES = {'sanya': '部分农贸市场主要农副产品零售价格当日行情表', 'farm': '常年蔬菜田间地头收购价格',
          'huadu': '菜篮子”商品价格监测表', 'hunan': '全省重要民生商品价格监测情况'}


def compact(text):
    return ''.join(text.split()).replace('∕', '/').replace('／', '/')


def dates(text):
    return [date(int(y), int(m), int(d)).isoformat() for y, m, d in re.findall(r'(\d{4})年(\d+)月(\d+)日', text)]


def group(name):
    if re.search('鱼', name):
        return '水产'
    if re.search('肉|鸡|排骨', name):
        return '肉蛋'
    if name in ('苹果', '香蕉', '西瓜'):
        return '水果'
    if name.endswith(('米', '粉', '油', '米）')) and name != '玉米':
        return '粮油'
    return '蔬菜'


def quote(key, url, period, name, spec, value, unit, *, channel='', kind=None, published=None):
    source = SOURCES[key]
    return dict(source_id=source['id'], source_name=source['name'], region=source['region'],
                price_type=kind or source['types'][0], channel=channel, category=name, product_id=name,
                group=group(name) if key in ('hunan', 'huadu') else '蔬菜', spec=spec or '未分级',
                period=period, published_at=published or period, value=float(value), unit=unit,
                source_url=url, mom=None, yoy=None, evidence=f'{channel} {name} {spec} {value} {unit}'.strip())


def beijing(get, days):
    menu = get(SOURCES['beijing']['url']).json()['mapList'][0]['Vegetables']
    if len(menu) < 25:
        raise ValueError('北京蔬菜目录不完整')
    periods = defaultdict(list)
    for item in menu:
        code = item['ItemCode']
        if not re.fullmatch(r'E\d{6}', code):
            raise ValueError(code)
        base = f'https://project.fgw.beijing.gov.cn/bmcx/{code}/'
        payload = get(base + 'data.json').json()
        latest = date.fromisoformat(payload[0]['PriceDate'])
        start = latest - timedelta(days=days - 1)
        seen = set()
        month = latest.replace(day=1)
        url = base + 'index.html'
        while True:
            records = payload[2]['tableList']
            for row in records:
                day = date.fromisoformat(row['PriceDate'])
                if day in seen or day < start:
                    continue
                if day > latest or row['ItemName'] != item['ItemName'] or compact(row['ItemUnit']) != '元/500克':
                    raise ValueError(f'北京 {code} 品种、日期或单位异常')
                seen.add(day)
                for field, channel in zip(('Price02', 'Price03', 'Price04'), SOURCES['beijing']['channels'], strict=True):
                    if row[field] in (None, '-', '') or float(row[field]) == 0:
                        continue
                    kind = 'wholesale' if field == 'Price02' else 'retail'
                    periods[day.isoformat()].append(quote('beijing', url, day.isoformat(), row['ItemName'],
                        row['ItemLevel'], row[field], '元/500克', channel=channel, kind=kind))
            if latest not in seen:
                raise ValueError(f'{code} 缺少最新记录')
            if min(seen) <= start or month <= start:
                break
            month = (month - timedelta(days=1)).replace(day=1)
            url = base + f'data_{month:%Y%m}.json'
            payload = get(url).json()
            if payload[0]['PriceDate'] != month.strftime('%Y-%m'):
                raise ValueError('历史文件月份不符')
    return periods


def wuxi_history(key, get, period, rows, days):
    # Only use curves anchored to the same day's published average. Some curves
    # contain conflicting quotes on a single day. Never pick one arbitrarily.
    products = set('西红柿 黄瓜 土豆 大白菜 白萝卜 胡萝卜 冬瓜 韭菜 菠菜 苦瓜 大葱 大蒜 菜心 圆茄 生菜 山药 娃娃菜 西葫芦 茭白 荷兰豆 白菜'.split())
    market = 'wxcy1026' if key == 'chaoyang' else 'wxthcs'
    periods = defaultdict(list)
    periods[period] = rows
    for row in rows:
        name = row['category']
        if name not in products or row['spec'] != '未分级':
            continue
        query = urlencode(dict(mid=1, sname=name, marketname=market, sItemSpec=''))
        url = 'https://www.chinachaoyang.com/PriceShow.aspx?' + query
        html = get(url).content.decode('utf-8')
        if BeautifulSoup(html, 'html.parser').title.get_text(strip=True) != '-' + name:
            continue
        prices = defaultdict(set)
        for day, value in re.findall(r"<set name='([0-9-]+)' value='([0-9.]+)'", html):
            prices[day].add(float(value))
        if row['value'] not in prices.get(period, set()):
            continue
        for day, values in prices.items():
            age = (date.fromisoformat(period) - date.fromisoformat(day)).days
            if len(values) == 1 and 0 < age < days and min(values) > 0:
                periods[day].append(quote(key, url, day, name, row['spec'], min(values), row['unit']))
    return periods


def wuxi(key, get, days):
    base = SOURCES[key]['url']
    rows = []
    page = 1
    while True:
        url = base if page == 1 else f'{base}?PageNo={page}&Type=1'
        soup = BeautifulSoup(get(url).content, 'html.parser', from_encoding='utf-8')
        text = compact(soup.get_text())
        stamp = re.search(r'发布时间：(\d+)/(\d+)/(\d+)', text)
        count = re.search(r'共有(\d+)条显示第(\d+)条到第(\d+)条', text)
        title = '朝阳蔬菜市场' if key == 'chaoyang' else '超市零售价格'
        if not stamp or not count or title not in soup.title.text or '单位：元/公斤' not in text or '最高价最低价均价' not in text:
            raise ValueError(f'{url} 表头异常')
        day = date(*map(int, stamp.groups())).isoformat()
        total, first, last = map(int, count.groups())
        if page == 1:
            period, expected = day, total
        if (period, expected, len(rows) + 1) != (day, total, first) or not first <= last <= total <= 1000:
            raise ValueError(f'{url} 分页不一致')
        for tr in soup.select('tr[onclick^="opdlg"]'):
            name, spec, high, low, value, _ = [cell.get_text(strip=True) for cell in tr.select('td')]
            if not float(low) <= float(value) <= float(high):
                raise ValueError(f'{name} 均价超出高低价范围')
            rows.append(quote(key, url, day, name, spec, value, '元/公斤'))
        if len(rows) != last:
            raise ValueError(f'{url} 缺少报价')
        if last == total:
            return wuxi_history(key, get, day, rows, days) if days > 1 else {day: rows}
        page += 1


def bulletin(key, url, soup):
    published = soup.select_one('meta[name="PubDate"]')['content'][:10]
    title = compact(soup.title.text)
    if TITLES[key] not in title:
        raise ValueError(f'{url} 公告标题不符')
    table = [[compact(td.get_text()) for td in tr.find_all('td', recursive=False)] for tr in soup.select('tr')]
    period = ' 至 '.join(dates(title))
    if key == 'huadu':
        match = re.search(r'计价单位：元/斤报价日期：(\d+年\d+月\d+日)', compact(soup.get_text()))
        if not match or '花都区菜篮子平均零售价' not in table[0][3]:
            raise ValueError('花都区表头异常')
        period = dates(match[1])[0]
    if key == 'hunan' and (len(dates(title)) != 2 or table[0][2] != '本期平均价'):
        raise ValueError('湖南周报表头异常')
    if key == 'farm' and table[1][:5] != ['商品名称', '产地', '规格', '单位', '今日均价']:
        raise ValueError('田间收购表头异常')
    if key == 'sanya' and (table[2] != ['蔬菜'] or table[3][-4:] != SOURCES[key]['channels']):
        raise ValueError('三亚市场列异常')
    rows = []
    for cells in table[4 if key == 'sanya' else 1:]:
        unit = '元/500克'
        if key == 'sanya':
            if len(cells) == 1:
                break
            if len(cells) not in (8, 9) or cells[-5] != unit:
                continue
            name, spec = cells[-7:-5]
            for channel, price in zip(SOURCES[key]['channels'], cells[-4:], strict=True):
                if re.fullmatch(r'\d+(\.\d+)?', price):
                    rows.append(quote(key, url, period, name, spec, price, unit, channel=channel, published=published))
            continue
        if key == 'farm':
            if len(cells) < 5 or cells[3] != unit or not re.fullmatch(r'\d+(\.\d+)?', cells[4]):
                continue
            name, area, grade, _, price = cells[:5]
            spec = area + grade
        elif key == 'huadu':
            if len(cells) != 5 or not cells[0].isdigit() or re.search(r'升|[Ll]|桶装', cells[2]):
                continue
            _, name, spec, price, _ = cells
        else:
            if len(cells) != 9 or cells[0] in ('仔猪', '生猪'):
                continue
            name, spec, price = cells[:3]
            if spec.endswith('5升'):
                unit = '元/5升'
            elif not spec.endswith('500克'):
                continue
        rows.append(quote(key, url, period, name, spec, price, unit, published=published))
    if len(rows) < {'farm': 4, 'sanya': 80, 'hunan': 15, 'huadu': 18}[key]:
        raise ValueError(f'{url} 报价过少')
    return period.split(' 至 ')[-1], rows


def collect(key, days=1):
    source = SOURCES[key]
    with requests.Session() as session:
        session.headers.update(HEADERS)

        def get(url):
            if not valid_url(url, source['hosts'][0]):
                raise ValueError(url)
            time.sleep(.2)
            if key == 'hunan':
                # Some OpenSSL builds cannot negotiate this site's EC parameters.
                return subprocess.check_output([
                    'curl', '--fail', '--silent', '--show-error', '--max-time', '20', url])
            response = session.get(url, timeout=18, allow_redirects=False)
            if response.status_code != 200:
                raise ValueError(f'{url} HTTP {response.status_code}')
            return response

        if key == 'beijing':
            return beijing(get, days)
        if key in ('chaoyang', 'supermarket'):
            return wuxi(key, get, days)

        def html(url):
            response = get(url)
            return response if key == 'hunan' else response.content

        result = {}
        pages = min(days, 200) if key in ('sanya', 'farm') else 1
        for page in range(1, pages + 1):
            listing_url = source['url'] if page == 1 else urljoin(source['url'], f'dhlist_{page}.shtml')
            listing = BeautifulSoup(html(listing_url), 'html.parser', from_encoding='utf-8')
            links = dict.fromkeys(urljoin(listing_url, a['href']) for a in listing.select('a[href]')
                                  if TITLES[key] in a.get('title', a.get_text()))
            for url in links:
                try:
                    body = html(url)
                    day, rows = bulletin(key, url, BeautifulSoup(body, 'html.parser', from_encoding='utf-8'))
                except (subprocess.CalledProcessError, ValueError, IndexError, AttributeError) as error:
                    if not result:
                        raise
                    print(f'跳过无法核验的历史公告 {url} {error}')
                    continue
                if result and (date.fromisoformat(max(result)) - date.fromisoformat(day)).days >= days:
                    return result
                if day in result and rows != result[day]:
                    raise ValueError(f'{day} 存在多个公告，请核对')
                result[day] = rows
                if days == 1:
                    return result
        if not result:
            raise ValueError(f'{key} 未找到报价')
        return result
