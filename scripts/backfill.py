"""按来源回补可查的历史，仅新增缺失日期。"""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from fetch_common import ROOT, SNAPSHOT_DIR
from markets import collect
from validate import SOURCES, validate_file


def stage(key, directory, days=1):
    paths = []
    for day, items in sorted(collect(key, days).items()):
        path = directory / f'{key}-{day}.json'
        payload = json.dumps({'items': items}, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
        path.write_text(payload + '\n', encoding='utf-8')
        errors = validate_file(path)
        if errors:
            raise ValueError(errors[0])
        paths.append(path)
    return paths


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', choices=[key for key, value in SOURCES.items() if 'url' in value])
    parser.add_argument('--days', type=int, default=90)
    args = parser.parse_args()
    if args.days < 1:
        parser.error('天数必须为正数')
    SNAPSHOT_DIR.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=ROOT / 'data') as temp:
        paths = stage(args.source, Path(temp), args.days)
        for path in paths:
            target = SNAPSHOT_DIR / path.name
            if not target.exists():
                path.replace(target)
        print(args.source, len(paths), paths[0].name, paths[-1].name)
