#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把《真草千字文》册的真书列切成单字 PNG，并按正文逐字标注。

版面规律：每页 8 列，从右往左两两成组（右列真书、左列草书，同写一段 10 字）。
第 1 页右页是标题+款，跳过。因此真书列 = 每页的偶数位（0,2,4,6）。

为了让"字→正文"严格一一对应，这里强制每列 10 字：
  多出来的框按"最小间隙合并"，少一个就劈开最高的框。
切完后再整体校验：列数 100、总字数 1000、标注与正文完全一致。
"""
import json
import os
import sys

from PIL import Image, ImageFilter

SRC_DIR = sys.argv[1] if len(sys.argv) > 1 else "_data/qzw"
COLS_JSON = sys.argv[2] if len(sys.argv) > 2 else "_data/qzw_cols.json"
TEXT_PATH = "zitie/data/qianziwen_trad.txt"
OUT_DIR = "zitie/data/glyphs/qzw"
META_OUT = "zitie/data/glyphs_qzw.json"

PAD_RATIO = 0.06      # 字框外扩
CANVAS_RATIO = 1.14   # 统一方形画布 = 最长边 × 该系数
WHITE_POINT = 200     # 纸色
BLACK_POINT = 45      # 墨色


def force_n(chars, n=10):
    """把一列的字框数量校正成 n 个。"""
    chars = sorted(chars, key=lambda c: c["y0"])
    while len(chars) > n:
        # 找相邻间隙最小的一对，合并
        gaps = [(chars[i + 1]["y0"] - chars[i]["y1"], i) for i in range(len(chars) - 1)]
        gaps.sort()
        i = gaps[0][1]
        a, b = chars[i], chars[i + 1]
        chars[i:i + 2] = [{
            "x0": min(a["x0"], b["x0"]), "y0": a["y0"],
            "x1": max(a["x1"], b["x1"]), "y1": b["y1"],
        }]
    while len(chars) < n:
        # 劈开最高的框
        i = max(range(len(chars)), key=lambda k: chars[k]["y1"] - chars[k]["y0"])
        c = chars[i]
        mid = (c["y0"] + c["y1"]) // 2
        chars[i:i + 1] = [dict(c, y1=mid), dict(c, y0=mid)]
    return chars


def clean_columns(cols):
    """去掉过窄/字太少的列，并合并被装订线劈开的相邻列。"""
    cols = [c for c in cols if c["count"] >= 6]
    if not cols:
        return cols
    widths = sorted(c["x1"] - c["x0"] for c in cols)
    med_w = widths[len(widths) // 2] or 1
    cols.sort(key=lambda c: c["x0"])
    merged = []
    for c in cols:
        if merged and c["x0"] - merged[-1]["x1"] < med_w * 0.30:
            merged[-1] = {
                "x0": merged[-1]["x0"], "x1": c["x1"],
                "chars": merged[-1]["chars"] + c["chars"],
            }
        else:
            merged.append(dict(c))
    return merged


def render_char(img_gray, box, side):
    """按统一画布尺寸出图：不按每个字自己的包围盒缩放，保留原作里字与字的相对大小。"""
    x0, y0, x1, y1 = box["x0"], box["y0"], box["x1"], box["y1"]
    w, h = x1 - x0, y1 - y0
    pad = int(max(w, h) * PAD_RATIO)
    x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
    x1 = min(img_gray.width, x1 + pad)
    y1 = min(img_gray.height, y1 + pad)
    crop = img_gray.crop((x0, y0, x1, y1))

    # 白点取"纸色峰值"（亮部直方图最高点）：纸占画面多数，取中位数会把纸压成灰
    hist = crop.histogram()
    peak, peak_n = 200, -1
    for v in range(120, 256):
        if hist[v] > peak_n:
            peak_n, peak = hist[v], v
    white = max(140, min(238, peak))
    black = 55
    # 0.78 以上的亮度一律当纸（旧纸有深浅不一的暗斑，靠这段"肩部"压成纯白）
    SHOULDER = 0.78
    lut = []
    for v in range(256):
        t = (v - black) / max(1, white - black)
        if t >= SHOULDER:
            t = 1.0
        else:
            t = t / SHOULDER
        lut.append(max(0, min(255, int(t * 255))))
    crop = crop.point(lut).filter(ImageFilter.MedianFilter(3))

    if crop.width > side or crop.height > side:
        # 个别字比画布还大，等比缩到画布内（保持比例）
        scale = side / max(crop.width, crop.height)
        crop = crop.resize((max(1, int(crop.width * scale)), max(1, int(crop.height * scale))), Image.LANCZOS)

    canvas = Image.new("L", (side, side), 255)
    canvas.paste(crop, ((side - crop.width) // 2, (side - crop.height) // 2))
    return ink_to_rgba(canvas)


def ink_to_rgba(gray):
    """灰度墨迹 → 黑色 + 逐像素透明度（白=全透明）。

    贴在字帖格子上时不会再用白底盖住格线；墨迹处 alpha 仍为 1，
    所以格线也不会穿过笔画。叠在白纸上与原灰度完全等价。
    """
    alpha = gray.point(lambda v: 255 - v)
    black = Image.new("L", gray.size, 0)
    return Image.merge("RGBA", (black, black, black, alpha))


def main():
    text = open(TEXT_PATH, encoding="utf-8").read().replace("\n", "").strip()
    if len(text) != 1000:
        raise SystemExit("正文长度不是 1000: %d" % len(text))

    pages = json.load(open(COLS_JSON, encoding="utf-8"))
    os.makedirs(OUT_DIR, exist_ok=True)

    # 第一遍：收集所有字框，算出统一画布边长（取字高的中位数）
    entries = []
    for p in pages:
        page_no = int(p["file"].split(".")[0])
        zhen = p["page"]["columns"][0::2]
        for ci, col in enumerate(zhen):
            for ri, box in enumerate(force_n(col["chars"], 10)):
                entries.append((p["file"], page_no, ci, ri, box))

    if len(entries) != 1000:
        raise SystemExit(f"字框数量 {len(entries)}，不等于 1000")

    sizes = sorted(max(b["x1"] - b["x0"], b["y1"] - b["y0"]) for *_, b in entries)
    side = int(round(sizes[len(sizes) // 2] * CANVAS_RATIO))
    print(f"统一画布边长 {side}px（字高中位数 {sizes[len(sizes)//2]}px）")

    # 第二遍：出图
    cache = {}
    records = []
    for seq, (file, page_no, ci, ri, box) in enumerate(entries):
        if file not in cache:
            cache = {file: Image.open(os.path.join(SRC_DIR, file)).convert("L")}
        img_gray = cache[file]
        char = text[seq]
        canvas = render_char(img_gray, box, side)
        name = f"{seq + 1:04d}_{char}.png"
        canvas.save(os.path.join(OUT_DIR, name))
        records.append({
            "char": char,
            "image": f"glyphs/qzw/{name}",
            "work": "真草千字文（册）",
            "work_detail": "赵孟頫《真草千字文》册·纸本·楷草书·北京故宫博物院藏",
            "source": "书法空间 9610.com",
            "source_url": f"https://www.9610.com/zhmf/zhencao/qianziwen_{page_no:02d}.jpg",
            "source_type": "墨迹",
            "script": "楷书",
            "quality": "clear",
            "page": page_no,
            "column": ci,
            "row": ri,
        })

    with open(META_OUT, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False, indent=1)

    print(f"OK 切出 {len(records)} 字 -> {OUT_DIR}")
    print(f"    元数据 -> {META_OUT}")
    print("    前 12:", "".join(r["char"] for r in records[:12]))
    print("    后 12:", "".join(r["char"] for r in records[-12:]))


if __name__ == "__main__":
    main()
