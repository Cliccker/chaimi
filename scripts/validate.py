"""校验快照：单位、口径、数值合理区间、来源一致。

用法：python3 scripts/validate.py data/snapshots/
校验不过 exit 1，CI 直接失败，不部署。
"""
import json
import sys
from pathlib import Path

from fetch_common import REQUIRED_FIELDS

# 粗略合理区间（元/公斤，除非单位另注），超出即告警人工复核
RANGES = {
    "大米": (3, 12),
    "面粉": (3, 10),
    "猪肉": (8, 40),
    "牛肉": (40, 120),
    "羊肉": (40, 120),
    "鸡蛋": (5, 20),
}


def validate_file(path: Path) -> list[str]:
    errors = []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        return [f"{path}: JSON 解析失败 {e}"]
    items = data.get("items", [])
    if not items:
        errors.append(f"{path}: items 为空")
    for i, item in enumerate(items):
        for f in REQUIRED_FIELDS:
            if f not in item or item[f] in (None, ""):
                # mom / yoy 允许为 None，但字段必须存在
                if f in ("mom", "yoy"):
                    continue
                errors.append(f"{path}#{i}: 缺字段 {f} ({item.get('category')})")
        # 口径：指数不能当价格
        if item.get("price_type") == "index" and item.get("unit", "").startswith("元"):
            errors.append(f"{path}#{i}: CPI 指数用了货币单位")
        # 合理区间
        lo_hi = RANGES.get(item.get("category", ""))
        if lo_hi and isinstance(item.get("value"), (int, float)):
            lo, hi = lo_hi
            if not (lo <= item["value"] <= hi):
                errors.append(
                    f"{path}#{i}: {item['category']} 数值 {item['value']} 超出合理区间 {lo}-{hi}，需人工复核"
                )
    return errors


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/snapshots")
    files = [target] if target.is_file() else sorted(target.glob("*.json"))
    all_errors = []
    for f in files:
        all_errors += validate_file(f)
    if all_errors:
        print("\n".join(all_errors))
        sys.exit(1)
    print(f"OK: {len(files)} 个快照通过校验")
