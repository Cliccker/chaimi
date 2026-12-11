"""运行一个来源的抓取器并只保存通过校验的快照和检查状态。"""
import argparse
import json
import os
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from fetch_common import ROOT
from validate import validate_file

DATA = ROOT / "data"
SNAPSHOTS = DATA / "snapshots"
STATUS = DATA / "status"
CHINA = timezone(timedelta(hours=8))
SOURCES = ("wholesale", "retail", "cpi", "oil")


def update(source):
    STATUS.mkdir(parents=True, exist_ok=True)
    SNAPSHOTS.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=DATA) as directory:
        staging = Path(directory)
        script = ROOT / "scripts" / f"fetch_{source}.py"
        env = {**os.environ, "CHAIMI_SNAPSHOT_DIR": directory}
        result = subprocess.run([sys.executable, str(script)], env=env, cwd=ROOT, check=False)
        files = sorted(staging.glob(f"{source}-*.json"))
        errors = []
        if result.returncode != 0:
            errors.append(f"{source} 抓取失败（退出码 {result.returncode}）")
        if len(files) != 1:
            errors.append(f"{source} 应生成一份快照，实际生成 {len(files)} 份")
        errors.extend(error for path in files for error in validate_file(path))
        previous = max(SNAPSHOTS.glob(f"{source}-*.json"), default=None)
        if files and previous and files[-1].name < previous.name:
            errors.append(f"{source} 返回了早于已发布监测期的快照")
        status_path = staging / "status.json"
        checked_at = datetime.now(CHINA).date()
        if files and not errors and source == "retail":
            observed = date.fromisoformat(files[0].stem.removeprefix("retail-"))
            lag = (checked_at - observed).days
            working_days = sum((observed + timedelta(days=offset)).weekday() < 5
                               for offset in range(1, max(0, lag) + 1))
            if lag < 0 or working_days > 3:
                errors.append("营口零售监测期在未来或距检查日已超过三个工作日")
        status_path.write_text(json.dumps({"ok": not errors, "checked_at": checked_at.isoformat()}, indent=2) + "\n",
                               encoding="utf-8")
        if not errors:
            files[0].replace(SNAPSHOTS / files[0].name)
        status_path.replace(STATUS / f"{source}.json")
    for error in errors:
        print(error, file=sys.stderr)
    return not errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", choices=SOURCES)
    args = parser.parse_args()
    sys.exit(0 if update(args.source) else 1)
