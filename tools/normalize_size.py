#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""统一字形在画布里的相对大小。

各作品切出来的字，墨迹占画布的比例从 56% 到 100% 不等；渲染时画布按格子缩放，
于是同一张帖里楷书和大字行书看起来大小不一。

这里把每个字的墨迹边界居中、等比缩放到固定占比，画布统一成 CANVAS。
"""
import argparse
import json
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DATA = os.path.join(ROOT, "data")
WORKS_JSON = os.path.join(DATA, "glyphs_works.json")

CANVAS = 256
FILL = 0.80          # 墨迹最长边占画布的比例
MIN_BBOX = 0.12      # 墨迹小于画布这个比例，视为噪点，不放大
ALPHA_CUT = 40       # 低于这个 alpha 当背景


def normalize(path):
    im = Image.open(path).convert("RGBA")
    a = np.array(im)[:, :, 3]
    ys, xs = np.where(a > ALPHA_CUT)
    if len(ys) == 0:
        return None
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    w, h = x1 - x0, y1 - y0
    if max(w, h) < max(im.width, im.height) * MIN_BBOX:
        return None                      # 太小，别放大成一坨
    crop = im.crop((x0, y0, x1, y1))
    target = int(CANVAS * FILL)
    s = target / max(w, h)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    crop = crop.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.paste(crop, ((CANVAS - nw) // 2, (CANVAS - nh) // 2), crop)
    return canvas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    # 直接遍历磁盘上的字形图，不依赖 works.json（楷书那批不在里面）
    paths = []
    root = os.path.join(DATA, "glyphs")
    for dirpath, _, files in os.walk(root):
        for f in files:
            if f.endswith(".png"):
                paths.append(os.path.join(dirpath, f))
    changed = skipped = 0
    for p in sorted(paths):
        out = normalize(p)
        if out is None:
            skipped += 1
            continue
        if not args.dry_run:
            out.save(p, optimize=True)
        changed += 1
    print(f"归一化 {changed} 个字形，跳过 {skipped} 个（墨迹过小）")
    if args.dry_run:
        print("（dry-run，未写盘）")


if __name__ == "__main__":
    main()
