#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""赵孟頫《真草千字文》册：单字切分工具。

思路：
  1. 用 RGB 三通道同时压暗来取墨迹掩膜（红印章 R 通道高，会被排除；褐色霉斑同理）。
  2. 列投影找竖列，行投影在列内切单字。
  3. 输出每页每列的列框与字框；附带可视图，方便人工核对切得对不对。

用法：python segment_qzw.py <图片目录> <输出json> [--debug <调试图目录>]
"""
import json
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

INK_THRESHOLD = 135  # 三通道都低于此值才算墨
COLOR_SPREAD = 45   # 墨是中性灰黑；泛褐的旧纸 R 明显高于 B，靠这个排除


def ink_mask(img):
    """墨迹掩膜：三通道都暗，且颜色接近中性（排除褐色纸/红印）。

    阈值按每张图自适应：深底刻帖（纸色本身就暗）用固定 135 会把整幅都判成墨，
    所以用「比本图中位灰度暗多少」来定，且不超过固定上限。
    """
    rgb = img.convert("RGB")
    gray = rgb.convert("L")
    hist = gray.histogram()
    total = sum(hist)
    acc, median = 0, 128
    for v in range(256):
        acc += hist[v]
        if acc >= total * 0.5:
            median = v
            break
    thr = min(INK_THRESHOLD, max(60, int(median * 0.68)))
    r, g, b = rgb.split()
    m = r.point(lambda v: 255 if v < thr else 0)
    m = ImageChops.multiply(m, g.point(lambda v: 255 if v < thr else 0))
    m = ImageChops.multiply(m, b.point(lambda v: 255 if v < thr else 0))
    warm = ImageChops.subtract(r, b).point(lambda v: 255 if v < COLOR_SPREAD else 0)
    m = ImageChops.multiply(m, warm)
    return m.filter(ImageFilter.MedianFilter(3))


def _runs(profile, threshold, min_gap, min_len):
    """在一维投影里找出连续的高值区间，合并小间隙。"""
    runs = []
    start = None
    for i, v in enumerate(profile):
        if v > threshold:
            if start is None:
                start = i
        else:
            if start is not None:
                runs.append([start, i])
                start = None
    if start is not None:
        runs.append([start, len(profile)])

    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] <= min_gap:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    return [r for r in merged if r[1] - r[0] >= min_len]


def split_tall_bands(bands, profile, ratio=1.55):
    """行书里上下字连笔时，行投影会把两个字连成一段。
    把明显偏高的段在中间区域的最低点劈开，尽量还原真实字数。"""
    if not bands:
        return bands
    heights = sorted(b - a for a, b in bands)
    med = heights[len(heights) // 2]
    if med <= 0:
        return bands

    out = []
    stack = list(reversed(bands))
    while stack:
        a, b = stack.pop()
        h = b - a
        if h <= med * ratio:
            out.append((a, b))
            continue
        lo = a + int(h * 0.28)
        hi = b - int(h * 0.28)
        if hi <= lo:
            out.append((a, b))
            continue
        # 在中间 44% 区间里找投影最低的一行
        cut = min(range(lo, hi), key=lambda i: profile[i])
        if profile[cut] >= max(2, min(profile[lo:hi]) if hi > lo else 2):
            pass
        stack.append((cut, b))
        stack.append((a, cut))
    out.sort()
    return out


def split_wide_columns(cols, col_prof, ratio=1.65):
    """把明显过宽的列在墨量最低处劈成两列。

    行书里小字落款（如「孟頫再拜」）常和正文列粘在一起，
    投影会当成一条超宽列，里面塞二十来个字，后面全部错位。
    """
    if len(cols) < 2:
        return cols
    widths = sorted(x1 - x0 for x0, x1 in cols)
    med_w = widths[len(widths) // 2] or 1
    out = []
    for x0, x1 in cols:
        w = x1 - x0
        if w <= med_w * ratio:
            out.append((x0, x1))
            continue
        # 在中间 50% 找投影最低的 x 作为切缝
        lo = x0 + int(w * 0.25)
        hi = x1 - int(w * 0.25)
        if hi <= lo:
            out.append((x0, x1))
            continue
        cut = min(range(lo, hi), key=lambda i: col_prof[i])
        # 切缝两侧都要够宽，否则不拆
        if cut - x0 >= med_w * 0.35 and x1 - cut >= med_w * 0.35:
            out.append((x0, cut))
            out.append((cut, x1))
        else:
            out.append((x0, x1))
    return out


def columns_of(mask):
    w, h = mask.size
    col_prof = list(mask.resize((w, 1), Image.BOX).getdata())
    # 自适应阈值：纸色/底色会让整条投影抬高，用高分位数定阈值才能把列分开
    ranked = sorted(col_prof)
    p97 = ranked[min(len(ranked) - 1, int(len(ranked) * 0.97))]
    thr = max(2, int(p97 * 0.08))
    cols = _runs(col_prof, thr, 12, 28)
    cols = split_wide_columns(cols, col_prof)
    out = []
    for x0, x1 in cols:
        strip = mask.crop((x0, 0, x1, h))
        # 列内墨迹的纵向范围，去掉页面上下的空白
        bbox = strip.getbbox()
        if not bbox:
            continue
        y0, y1 = bbox[1], bbox[3]
        sub = strip.crop((0, y0, x1 - x0, y1))
        row_prof = list(sub.resize((1, sub.size[1]), Image.BOX).getdata())
        bands = _runs(row_prof, 2, 6, 20)
        bands = split_tall_bands(bands, row_prof)
        chars = []
        for a, b in bands:
            piece = sub.crop((0, a, x1 - x0, b))
            bb = piece.getbbox()
            if not bb:
                continue
            chars.append(
                {
                    "x0": x0 + bb[0],
                    "y0": y0 + a + bb[1],
                    "x1": x0 + bb[2],
                    "y1": y0 + a + bb[3],
                }
            )
        if chars:
            out.append(
                {
                    "x0": x0,
                    "x1": x1,
                    "chars": chars,
                    "ink": sum(col_prof[x0:x1]),
                }
            )
    return out


def filter_chars(cols):
    """去掉过小/过大的框（噪点、印章、跨列粘连）。"""
    allc = [c for col in cols for c in col["chars"]]
    if not allc:
        return cols
    hs = sorted(c["y1"] - c["y0"] for c in allc)
    med = hs[len(hs) // 2]
    keep = lambda c: 0.45 * med <= (c["y1"] - c["y0"]) <= 1.9 * med and (c["x1"] - c["x0"]) <= 2.2 * med
    for col in cols:
        col["chars"] = [c for c in col["chars"] if keep(c)]
    return [c for c in cols if c["chars"]]


def merge_slivers(cols):
    """把被装订线/污渍劈开的列并回去。

    只在「两列几乎贴在一起」且「其中一列字数少得反常」时合并；
    否则会把小字落款（如「孟頫再拜」四字）并进正文列，导致该列字数虚高、
    整页错位 —— 这在行书尺牍里是常见的坑。
    """
    if not cols:
        return cols
    cols = sorted(cols, key=lambda c: c["x0"])
    widths = sorted(c["x1"] - c["x0"] for c in cols)
    med_w = widths[len(widths) // 2] or 1
    out = []
    for c in cols:
        mergeable = (
            out
            and (len(c["chars"]) < 5 or len(out[-1]["chars"]) < 5)
            and (c["x0"] - out[-1]["x1"]) < med_w * 0.25
        )
        if mergeable:
            prev = out[-1]
            prev["x1"] = max(prev["x1"], c["x1"])
            prev["chars"] = sorted(prev["chars"] + c["chars"], key=lambda k: k["y0"])
        else:
            out.append({"x0": c["x0"], "x1": c["x1"], "chars": list(c["chars"])})
    return out


def split_pages(cols, width):
    """把一开两页的列按中间的装订缝分成左右两页。"""
    if len(cols) < 2:
        return cols, []
    best, best_gap = len(cols) // 2, -1
    for i in range(1, len(cols)):
        gap = cols[i]["x0"] - cols[i - 1]["x1"]
        mid = (cols[i]["x0"] + cols[i - 1]["x1"]) / 2
        if abs(mid - width / 2) < width * 0.28 and gap > best_gap:
            best_gap, best = gap, i
    # cols 是按 x 升序的；右页 = 后半
    return cols[:best], cols[best:]


def main():
    src = sys.argv[1]
    out_json = sys.argv[2]
    debug_dir = None
    if "--debug" in sys.argv:
        debug_dir = sys.argv[sys.argv.index("--debug") + 1]
        os.makedirs(debug_dir, exist_ok=True)
    # 《千字文》首开右半是标题页、需要丢弃；其它作品不要开这个开关
    first_page_title = "--first-page-title" in sys.argv

    pages = []
    for name in sorted(os.listdir(src)):
        if not name.lower().endswith((".jpg", ".jpeg", ".png")):
            continue
        path = os.path.join(src, name)
        img = Image.open(path).convert("RGB")
        mask = ink_mask(img)
        cols = merge_slivers(filter_chars(columns_of(mask)))

        if first_page_title and name.startswith("01"):
            cols = [c for c in cols if c["x0"] < img.size[0] * 0.52]

        # 竖排从右往左；真/草按列两两成组（0,2,4…为真书）
        ordered = sorted(cols, key=lambda c: -c["x0"])
        packed = {
            "side": "page",
            "columns": [
                {"x0": c["x0"], "x1": c["x1"], "chars": c["chars"], "count": len(c["chars"])}
                for c in ordered
            ],
        }
        pages.append(
            {
                "file": name,
                "width": img.size[0],
                "height": img.size[1],
                "page": packed,
                "zhen_columns": len(ordered[0::2]),
            }
        )

        if debug_dir:
            dbg = img.copy()
            d = ImageDraw.Draw(dbg)
            for c in cols:
                d.rectangle([c["x0"], 0, c["x1"], img.size[1]], outline=(0, 160, 255), width=3)
                for ch in c["chars"]:
                    d.rectangle([ch["x0"], ch["y0"], ch["x1"], ch["y1"]], outline=(255, 0, 0), width=3)
            dbg.thumbnail((1100, 1100))
            dbg.save(os.path.join(debug_dir, os.path.splitext(name)[0] + "_boxes.png"))

        print(f"{name}: cols={len(ordered)} counts={[c['count'] for c in packed['columns']]} zhen={len(ordered[0::2])}")

    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(pages, f, ensure_ascii=False, indent=1)
    print("written", out_json)


if __name__ == "__main__":
    main()
