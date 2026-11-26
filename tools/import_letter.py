#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""一札一条龙：hanloc 结果 → DP 对齐释文 → 转墨迹 → 写记录 → 出对照图。"""
import argparse
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_hanloc import to_ink

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATA = os.path.join(ROOT, "data")
WORKS = os.path.join(DATA, "glyphs_works.json")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--letter", required=True, help="札名，如 札五")
    ap.add_argument("--pages", nargs="+", required=True)
    ap.add_argument("--text", required=True, help="释文 txt，整札")
    ap.add_argument("--slug", required=True)
    args = ap.parse_args()

    align = os.path.join("_data", f"align_{args.slug}.json")
    r = subprocess.run(
        [sys.executable, os.path.join(ROOT, "tools", "align_hanloc.py"),
         "--pages", *args.pages, "--text", args.text, "--out", align],
        capture_output=True, text=True, encoding="utf-8")
    print(r.stdout.strip())
    if r.returncode != 0:
        print(r.stderr[-800:])
        return
    if not os.path.exists(align):
        return

    items = json.load(open(align, encoding="utf-8"))
    out_dir = os.path.join(DATA, "glyphs", args.slug)
    os.makedirs(out_dir, exist_ok=True)
    for f in os.listdir(out_dir):
        if f.endswith(".png"):
            os.remove(os.path.join(out_dir, f))

    records = []
    for seq, it in enumerate(items, 1):
        fn = f"{seq:04d}_{it['char']}.png"
        to_ink(it["crop"], os.path.join(out_dir, fn))
        records.append({
            "char": it["char"], "image": f"glyphs/{args.slug}/{fn}",
            "work": "行书十札",
            "work_detail": f"赵孟頫《行书十札·{args.letter}》·上海博物馆藏",
            "source": "用户提供馆藏扫描", "source_url": "",
            "source_type": "墨迹", "script": "行书", "quality": "clear",
            "page": it["page"], "column": 0, "row": seq,
        })

    allr = json.load(open(WORKS, encoding="utf-8"))
    allr = [x for x in allr if not x["image"].startswith(f"glyphs/{args.slug}/")] + records
    json.dump(allr, open(WORKS, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{args.letter}: 写入 {len(records)} 字")

    font = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 15)
    per, CELL = 15, 100
    rows = (len(records) + per - 1) // per
    im = Image.new("RGB", (CELL * per, CELL * rows + 16), "white")
    d = ImageDraw.Draw(im)
    for i, rec in enumerate(records):
        g = Image.open(os.path.join(DATA, rec["image"])).convert("RGBA")
        bg = Image.new("RGB", g.size, "white")
        bg.paste(g, (0, 0), g)
        bg.thumbnail((CELL - 8, CELL - 8))
        x, y = (i % per) * CELL, (i // per) * CELL + 14
        im.paste(bg, (x + 4, y + 2))
        d.text((x + 4, y + CELL - 14), rec["char"], fill="red", font=font)
    sheet = os.path.join(ROOT, "..", "_data", f"check_{args.slug}.png")
    im.save(sheet)
    print(f"对照图: {sheet}")


if __name__ == "__main__":
    main()
