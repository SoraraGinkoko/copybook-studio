#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用同一套墨迹转换，重刷已入库的行书作品字形。

align_hanloc 产出的 *_align.json 就是「框 → 字」的映射；拿它重新走一遍
import_hanloc.to_ink，就能统一笔画浓淡，不必重新定位。
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_hanloc import to_ink

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATA = os.path.join(ROOT, "data")
WORKS = os.path.join(DATA, "glyphs_works.json")

# slug: (work 名, work_detail, [align json ...])
JOBS = {
    "work_lsfh": ("洛神赋", "赵孟頫《洛神赋》卷·行书·北京故宫博物院藏",
                  ["_data/lsf_align.json"]),
    "work_zzjh": ("止斋记", "赵孟頫《止斋记》卷·大字行楷·上海博物馆藏",
                  ["_data/zzj_align.json"]),
    "work_gql": ("归去来兮辞", "赵孟頫《归去来兮辞》卷·行书",
                 ["_data/gql_align_xu.json", "_data/gql_align_ci.json"]),
    "work_zha2": ("行书十札", "赵孟頫《行书十札·札二》·上海博物馆藏",
                  ["_data/align_work_zha2.json"]),
    "work_zha3h": ("行书十札", "赵孟頫《行书十札·札三》·上海博物馆藏",
                   ["_data/align_work_zha3h.json"]),
    "work_zha4h": ("行书十札", "赵孟頫《行书十札·札四》·上海博物馆藏",
                   ["_data/zha4_align.json"]),
    "work_zha5": ("行书十札", "赵孟頫《行书十札·札五》·上海博物馆藏",
                  ["_data/align_work_zha5.json"]),
    "work_zha6": ("行书十札", "赵孟頫《行书十札·札六》·上海博物馆藏",
                  ["_data/align_work_zha6.json"]),
    "work_zha7h": ("行书十札", "赵孟頫《行书十札·札七》·上海博物馆藏",
                   ["_data/align_work_zha7h.json"]),
}


def main():
    allr = json.load(open(WORKS, encoding="utf-8"))
    total = 0
    for slug, (work, detail, aligns) in JOBS.items():
        parts = []
        for a in aligns:
            if os.path.exists(a):
                parts += json.load(open(a, encoding="utf-8"))
        if not parts:
            print(f"{slug}: 缺 align json，跳过")
            continue
        out_dir = os.path.join(DATA, "glyphs", slug)
        os.makedirs(out_dir, exist_ok=True)
        for f in os.listdir(out_dir):
            if f.endswith(".png"):
                os.remove(os.path.join(out_dir, f))
        recs = []
        for seq, it in enumerate(parts, 1):
            fn = f"{seq:04d}_{it['char']}.png"
            to_ink(it["crop"], os.path.join(out_dir, fn))
            recs.append({
                "char": it["char"], "image": f"glyphs/{slug}/{fn}",
                "work": work, "work_detail": detail,
                "source": "用户提供馆藏扫描", "source_url": "",
                "source_type": "墨迹", "script": "行书", "quality": "clear",
                "page": it["page"], "column": 0, "row": seq,
            })
        prefix = f"glyphs/{slug}/"
        allr = [r for r in allr if not r["image"].startswith(prefix)] + recs
        total += len(recs)
        print(f"{slug}: 重刷 {len(recs)} 字")
    json.dump(allr, open(WORKS, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"合计 {total} 字")


if __name__ == "__main__":
    main()
