#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 hanloc 的框序列与释文做全局对齐（允许双向跳）。

框序列里可能多出杂框（一个小墨点被当成字），释文里也可能有图上没有的字。
用 DP 求总代价最小的对齐：匹配得分按该框 OCR 字与释文字的相似度给，
跳过一个框或一个释文字各扣固定分。
"""
import argparse
import difflib
import json
import os

import numpy as np


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", nargs="+", required=True, help="hanloc 输出目录，按顺序")
    ap.add_argument("--text", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--band", type=int, default=0, help="位置带宽度（0=不限制）")
    ap.add_argument("--min-ratio", type=float, default=0.45,
                    help="小于中位字高这个比例的框直接丢弃（过滤水印小字）")
    args = ap.parse_args()

    text = open(args.text, encoding="utf-8").read().strip()
    boxes = []
    for pi, d in enumerate(args.pages):
        page = json.load(open(os.path.join(d, "page.json"), encoding="utf-8"))
        by_id = {g["id"]: g for g in page["glyphs"]}
        for fl in page["flows"]:
            for gid in fl["glyph_ids"]:
                g = by_id.get(gid)
                if not g:
                    continue
                boxes.append({
                    "page": pi, "crop": os.path.join(d, "crops", gid + ".png"),
                    "ocr": g.get("char") or "", "quad": g.get("quad"),
                })

    # 先按尺寸过滤：水印小字通常只有正文的 1/5，留着会被当成正文匹配
    if boxes and args.min_ratio > 0:
        def side(b):
            q = b.get("quad") or []
            if not q:
                return 0
            xs = [p[0] for p in q]; ys = [p[1] for p in q]
            return max(max(xs) - min(xs), max(ys) - min(ys))
        sides = sorted(side(b) for b in boxes)
        med = sides[len(sides) // 2]
        before = len(boxes)
        boxes = [b for b in boxes if side(b) >= med * args.min_ratio]
        print(f"尺寸过滤：中位 {med}px，丢弃 {before - len(boxes)} 个过小的框")

    n, m = len(boxes), len(text)
    print(f"框 {n} 个，释文 {m} 字")

    GAP = -1.2
    NEG = -1e9
    dp = np.full((n + 1, m + 1), NEG)
    bk = np.zeros((n + 1, m + 1), dtype=np.int8)
    dp[0][0] = 0.0
    band = args.band
    ratio = m / n if n else 1.0
    for i in range(n + 1):
        lo = 0 if not band else max(0, int(i * ratio) - band)
        hi = m if not band else min(m, int(i * ratio) + band)
        for j in range(lo, hi + 1):
            cur = dp[i][j]
            if cur <= NEG / 2:
                continue
            if i < n and j < m:
                r = difflib.SequenceMatcher(None, boxes[i]["ocr"], text[j]).ratio() if boxes[i]["ocr"] else 0.0
                sc = cur + (0.4 + 2.0 * r)
                if sc > dp[i + 1][j + 1]:
                    dp[i + 1][j + 1] = sc
                    bk[i + 1][j + 1] = 0
            if i < n:
                sc = cur + GAP
                if sc > dp[i + 1][j]:
                    dp[i + 1][j] = sc
                    bk[i + 1][j] = 1          # 跳过框
            if j < m:
                sc = cur + GAP
                if sc > dp[i][j + 1]:
                    dp[i][j + 1] = sc
                    bk[i][j + 1] = 2          # 跳过释文字

    pairs, skipped_boxes, skipped_text = [], [], []
    i, j = n, m
    while i > 0 or j > 0:
        k = bk[i][j]
        if k == 0:
            pairs.append((i - 1, j - 1)); i -= 1; j -= 1
        elif k == 1:
            skipped_boxes.append(i - 1); i -= 1
        else:
            skipped_text.append(text[j - 1]); j -= 1
    pairs.reverse()
    skipped_boxes.reverse()
    skipped_text.reverse()

    print(f"匹配 {len(pairs)} 对，丢弃杂框 {len(skipped_boxes)} 个，释文多出 {len(skipped_text)} 字: {''.join(skipped_text)}")
    for bi in skipped_boxes:
        print(f"   丢弃框: page{boxes[bi]['page']+1} crop={os.path.basename(boxes[bi]['crop'])}, OCR={boxes[bi]['ocr']!r}")

    out = [{
        "crop": boxes[bi]["crop"], "char": text[tj], "page": boxes[bi]["page"] + 1,
        "ocr": boxes[bi]["ocr"], "same": boxes[bi]["ocr"] == text[tj],
    } for bi, tj in pairs]
    json.dump(out, open(args.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"写出 {len(out)} 条 -> {args.out}")


if __name__ == "__main__":
    main()
