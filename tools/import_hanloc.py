#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 hanloc 的定位结果导入字库。

hanloc 给的是「四点外框 + 阅读顺序 + 拉正后的字图」，这里只做三件事：
  1. 按语流顺序取出每个字的裁图（hanloc 已裁好，质量比等分切更稳）；
  2. 按人工确认的页码-释文区间贴上标签（宁可少，不许错）；
  3. 转成「黑墨 + alpha」写法，写记录。
"""
import argparse
import json
import os
import shutil
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATA = os.path.join(ROOT, "data")
WORKS_JSON = os.path.join(DATA, "glyphs_works.json")
SIDE = 280


def to_ink(src, dst):
    im = Image.open(src).convert("L")
    if im.width > SIDE or im.height > SIDE:
        s = SIDE / max(im.width, im.height)
        im = im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS)
    # 自适应阈值：纸色越深、墨色越浅，阈值跟着走；抗锯齿只留很窄一段，
    # 否则笔画会被压成半透明灰（含纸纹的扫描尤其明显）
    a = np.array(im).astype(np.float32)
    med = float(np.median(a))              # 纸色
    p1 = float(np.percentile(a, 1))        # 最深墨
    span = max(30.0, med - p1)
    thr = med - span * 0.30                # 比纸暗 30% 即算墨
    soft = span * 0.16                     # 窄抗锯齿带
    alpha_arr = np.clip((thr - a) / max(1.0, soft) * 255, 0, 255).astype(np.uint8)
    alpha = Image.fromarray(alpha_arr, mode="L")
    black = Image.new("L", im.size, 0)
    rgba = Image.merge("RGBA", (black, black, black, alpha))
    canvas = Image.new("RGBA", (SIDE, SIDE), (0, 0, 0, 0))
    canvas.paste(rgba, ((SIDE - rgba.width) // 2, (SIDE - rgba.height) // 2), rgba)
    canvas.save(dst, optimize=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True, help="JSON: [{out, text_from, text_to}, ...]")
    ap.add_argument("--text", required=True)
    ap.add_argument("--slug", required=True)
    ap.add_argument("--work", default="行书十札")
    ap.add_argument("--detail", default="")
    ap.add_argument("--script", default="行书")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    text = open(args.text, encoding="utf-8").read().strip()
    spec = json.load(open(args.spec, encoding="utf-8"))

    plan = []
    for item in spec:
        page = json.load(open(os.path.join(item["out"], "page.json"), encoding="utf-8"))
        order = []
        for fl in page["flows"]:
            order.extend(fl["glyph_ids"])
        by_id = {g["id"]: g for g in page["glyphs"]}
        ids = [i for i in order if i in by_id]
        n = len(ids)
        want = item["text_to"] - item["text_from"]
        print(f"{item['out']}: {n} 字，释文区间 [{item['text_from']}:{item['text_to']}] 共 {want} 字")
        if n != want:
            print(f"   !! 数量不符，跳过")
            continue
        for k, gid in enumerate(ids):
            plan.append({
                "crop": os.path.join(item["out"], "crops", gid + ".png"),
                "char": text[item["text_from"] + k],
                "page": item["page"],
                "idx": k,
            })

    print(f"\n合计 {len(plan)} 字，释文 {len(text)} 字")
    if args.dry_run:
        return

    out_dir = os.path.join(DATA, "glyphs", args.slug)
    os.makedirs(out_dir, exist_ok=True)
    for old in os.listdir(out_dir):
        if old.endswith(".png"):
            os.remove(os.path.join(out_dir, old))

    records = []
    for seq, it in enumerate(plan, 1):
        fname = f"{seq:04d}_{it['char']}.png"
        to_ink(it["crop"], os.path.join(out_dir, fname))
        records.append({
            "char": it["char"], "image": f"glyphs/{args.slug}/{fname}",
            "work": args.work, "work_detail": args.detail or args.work,
            "source": "用户提供馆藏扫描", "source_url": "",
            "source_type": "墨迹", "script": args.script, "quality": "clear",
            "page": it["page"], "column": 0, "row": it["idx"],
        })

    allr = json.load(open(WORKS_JSON, encoding="utf-8")) if os.path.exists(WORKS_JSON) else []
    prefix = f"glyphs/{args.slug}/"
    allr = [r for r in allr if not r["image"].startswith(prefix)] + records
    json.dump(allr, open(WORKS_JSON, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"写入 {len(records)} 字 -> {out_dir}")


if __name__ == "__main__":
    main()
