"""运行一个来源的抓取器并只保存通过校验的快照和检查状态。"""
import argparse
import json
import os
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from fetch_common import ROOT, retry
from validate import SOURCES, series_key, validate_file

DATA = ROOT / "data"
SNAPSHOTS = DATA / "snapshots"
STATUS = DATA / "status"
CHINA = timezone(timedelta(hours=8))
MARKETS = [key for key, source in SOURCES.items() if "url" in source]


def check_changes(previous, current, partial=False):
    old = {series_key(row): row["value"] for row in json.loads(previous.read_text())["items"]}
    items = json.loads(current.read_text())["items"]
    if not partial and len(items) < len(old) * .6:
        raise ValueError("报价数量减少超过 40%，请核对表格")
    for row in items:
        before = old.get(series_key(row))
        if before and not .2 <= row["value"] / before <= 5:
            raise ValueError(f'{row["category"]} 价格相差超过五倍，请复核')


def update(source):
    STATUS.mkdir(parents=True, exist_ok=True)
    SNAPSHOTS.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=DATA) as directory:
        staging = Path(directory)
        errors = []
        files = []
        try:
            if source in MARKETS:
                from backfill import stage
                files = retry(lambda: stage(source, staging, 2 if source == "beijing" else 1))
            else:
                script = ROOT / "scripts" / f"fetch_{source}.py"
                env = {**os.environ, "CHAIMI_SNAPSHOT_DIR": directory}
                subprocess.run([sys.executable, str(script)], env=env, cwd=ROOT, check=True)
                files = sorted(staging.glob(f"{source}-*.json"))
                if len(files) != 1:
                    raise ValueError(f"{source} 应生成一份快照，实际生成 {len(files)} 份")
                errors.extend(error for path in files for error in validate_file(path))
        except Exception as error:
            errors.append(f"{source} 采集失败：{error}")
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
        if source in MARKETS and not errors:
            latest = date.fromisoformat(files[-1].stem.split("-", 1)[1])
            if not 0 <= (checked_at - latest).days <= SOURCES[source]["lag"]:
                errors.append("监测日期异常或更新超期")
            # 北京各品种分批发布。仅写入完整的前一日和当日，避免覆盖更早快照。
            files = [path for path in files if path == files[-1] or source == "beijing" and
                     date.fromisoformat(path.stem.split("-", 1)[1]) == latest - timedelta(days=1)]
        if not errors and previous and source not in ("oil", "cpi"):
            try:
                for path in files:
                    existing = SNAPSHOTS / path.name
                    if source == "beijing" and existing.exists():
                        old = json.loads(existing.read_text())["items"]
                        new = json.loads(path.read_text())["items"]
                        merged = {series_key(row): row for row in old + new}
                        content = json.dumps({"items": list(merged.values())}, ensure_ascii=False, separators=(",", ":"))
                        path.write_text(content + "\n", encoding="utf-8")
                    check_changes(existing if existing.exists() else previous, path, partial=source == "beijing")
            except ValueError as error:
                errors.append(str(error))
        status = {"ok": not errors, "checked_at": checked_at.isoformat()}
        prior = STATUS / f"{source}.json"
        if errors:
            status["error"] = "采集或校验失败，保留上期报价"
            if prior.exists():
                last = json.loads(prior.read_text())
                status["last_success"] = last.get("last_success") or (last["checked_at"] if last["ok"] else None)
        else:
            status["last_success"] = status["checked_at"]
        status_path.write_text(json.dumps(status, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if not errors:
            for path in files:
                path.replace(SNAPSHOTS / path.name)
        status_path.replace(STATUS / f"{source}.json")
    for error in errors:
        print(error, file=sys.stderr)
    return not errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", choices=[*SOURCES, "markets"])
    args = parser.parse_args()
    jobs = MARKETS if args.source == "markets" else [args.source]
    results = [update(job) for job in jobs]
    sys.exit(0 if all(results) else 1)
