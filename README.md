# Copybook Studio · 集字字帖

把**任意书法家的扫描字帖**切成单字，建成可检索的字库，再按 A4 排版成练习字帖，导出可打印的 PDF。

不是一个固定的字帖，是一个**造字帖的工作台**：换一套扫描图、换一份释文，就能做另一个书家的字帖。

仓库里已内置一套做好的字库：**赵孟頫 4551 字形 / 1620 汉字**（行书为主，含楷书），可直接用。

- 只使用真实字形（墨迹/拓本），**不做 AI 生成**
- 字库里没有的字**留空**，并在页面列出清单
- 每个字形都能追到具体作品、页码、第几列第几字

在线预览：启动后打开 <http://127.0.0.1:5180>

> [English](README.en.md) | 中文

---

## 功能总览

| 模块 | 能力 |
|---|---|
| **取字** | 从书法扫描整页定位汉字（hanloc：竖排墨迹 / 碑帖拓片 / 刻本） |
| **对齐** | 框序列 ↔ 释文 的全局 DP 对齐，容许两边有多余项 |
| **净化** | 只留墨迹（去纸色、水印、印章），转成「黑墨 + alpha」，字帖格线能透出来 |
| **字库** | SQLite，按「简体检索键 + 繁体原字」双键索引，记录作品/页码/行列/优先级/是否生成 |
| **选字** | 多作品排序，缺字自动降级到下一档，最后留空 |
| **排版** | 临写（范字+空格）/ 整篇 · 竖排/横排 · 田字格/米字格/无格 · 虚线格 · 字号 10–90mm · A4 |
| **预览** | 网页实时预览，缺字留空并在侧栏列出清单 |
| **导出** | A4 PDF，矢量虚线格，字形等比缩放 |
| **标注** | 缺字清单；AI 生成字（若将来启用）打三角标记并印页脚 |
| **度量** | 覆盖率对照 3500 常用字表 + 六亿字语料字频表 |

---

## 〇、基本用法

### 临写模式（默认）

最左边一格印范字，右边若干空格留着自己写。钢笔用 15–20mm 格，A4 一页排 14 行。

```
┌────┬────┬────┬────┬────┬────┬────┐
│ 之 │    │    │    │    │    │    │   一行一个字
├────┼────┼────┼────┼────┼────┼────┤
│ 而 │    │    │    │    │    │    │
└────┴────┴────┴────┴────┴────┴────┘
```

「整篇排列」则是按输入顺序铺满整页，适合通篇临摹或对照，和传统字帖一样。

### 变体选择

一个字在字库里往往有多个版本——「之」有 **126 版**（赵孟頫写了一百多次），而「而」84 版、「以」56 版。

**在预览里点任意一个字**，左侧会列出该字全部版本（带出处），你可以：

- 点缩略图 → 以后都用这一版
- 点右上角 ✕ → 永久排除这一版（可恢复）
- 「恢复自动选择」→ 回到按作品优先级排序

偏好存在 `data/prefs.json`，重建字库不会丢。

默认选版规则：**你指定的 > 作品优先级 > 质量 > 入库顺序**，被排除的版本跳过。

### 练常用字

输入框下「载入常用字」按钮，按字频从高到低填入 N 个字，**只取字库里真有的**。
字频表是六亿字语料统计的前 3500 字，随仓库分发（`data/freq_common.csv`）。

前 20 个：`的 是 一 不 我 有 个 人 在 就 大 要 以 来 为 上 都 时 也 到`


---

### 字形编辑器（擦除噪点）

扫描件切出来的字，常带印章、水印、上一字的残笔。这类问题不该靠「排除」解决，应该能直接修：

**点预览里的字 → 变体面板 → 缩略图右下角 ✎** 进入编辑器：

- 按住左键涂抹，擦掉多余的墨
- 笔刷 4–48px，撤销 25 步
- 保存时**自动重排**：裁到墨迹边界 → 居中 → 占画布 80%，与全库 4519 个字规格一致
- 编辑过的版本标「已编辑」，可随时**还原原图**

**只擦不补**。补笔等于伪造真迹——缺笔画只能留空或换更好的扫描件。

编辑结果存在 `data/manual/`（覆盖层），**不写进 library.db**（每次重建会 `rmSync` 整库），原图原地不动。

### 记住你的设置

调好的排版参数和上次输入的文字**自动记住**，下次打开原样恢复：

```
练习方式 · 格线 · 字号 · 每行格数 · 每行字数 · 页面
字体筛选 · 楷书补字开关 · 载入常用字数量 · 上次输入的文字
```

- 控件一改，500 毫秒后自动保存；点「生成字帖」时立即保存
- 存在 `data/settings.json`（服务端，清浏览器缓存不丢）
- 调歪了点「恢复默认」，一键回到 18mm / 7 格 / 米字格 / 临写

### 关于「哪些数据跟着仓库走」

| 文件 | 随仓库 | 说明 |
|---|---|---|
| `data/blacklist.json` | ✅ | 已确认的坏样本（印章、粘连）。属数据修复，人人受益 |
| `data/prefs.json` | ❌ | 你选哪个版本。属个人口味，不该强加给别人 |
| `data/settings.json` | ❌ | 你的排版习惯 |
| `data/manual/` | ✅ | 手工修过的字形副本 |

## 一、内置字库（赵孟頫）

| 作品 | 书体 | 字形数 | 优先级 |
|---|---|---|---|
| 《洛神赋》卷（北京故宫博物院藏） | 行书 | 802 | 1 |
| 《止斋记》卷（上海博物馆藏） | 行书 | 678 | 2 |
| 《前后赤壁赋》卷（台北故宫博物院藏） | 行书 | 920 | 2.5 |
| 《归去来兮辞》卷 | 行书 | 530 | 3 |
| 《行书十札》札二·三·四·五·六·七（上海博物馆藏） | 行书 | 531 | 4 |
| 《真草千字文》册（北京故宫博物院藏） | 楷书 | 1000 | 5 |
| HCSU 赵孟頫楷书（拓本） | 楷书 | 90 | 6 |
| **合计** | | **4551 字形 / 1620 汉字** | |

### 选字顺序

```
行书：洛神赋 → 止斋记 → 归去来兮辞 → 行书十札
  ↓ 行书都没有
楷书：真草千字文 → HCSU 拓本
  ↓ 都没有
留空（页面列出缺字）
```

实现见 `tools/build_library.js` 的 `workPriority()`：行书基准 0、楷书基准 100，再加各作品序号，数字越小越优先。界面上也可以按书体或单件作品筛选。

**这套顺序写在 `build_library.js` 的 `WORK_RANK` 里，换成别的书家时按自己的偏好改即可。**

### 覆盖率实测

对照《现代汉语常用字表 3500》与「六亿知乎语料字频表」（`tools/coverage_report.js`）：

| 指标 | 数值 |
|---|---|
| 按使用频次加权覆盖 | **75.8%** |
| 覆盖汉字总数 | 1620 |

写白话文仍会缺字，约每十个字缺两三个。缺的都是现代汉语虚词（这、你、么、们、什、些、她、把、怎…）——古典书家的传世作品里本就没有这些字。这是**语体边界**，换任何一位古人都一样，不是数据量问题。

**适用内容**：古文、诗词、对联、题字、座右铭。

---

## 一·五、获取与安装（两种方式）

仓库约 60 MB，其中 44 MB 是 3631 张单字 PNG。按需要选一种：

### 方式 A：完整仓库（推荐，开箱即用）

```bash
git clone https://github.com/SoraraGinkoko/copybook-studio.git
cd copybook-studio
npm install          # 只有 pdf-lib + opencc-js 两个依赖
双击 启动字帖.bat
```

克隆下来即可用，浏览器打开 <http://127.0.0.1:5180>，所有字形都在。

### 方式 B：只要代码，字库自己造

```bash
git clone --depth 1 https://github.com/SoraraGinkoko/copybook-studio.git
cd copybook-studio
# 删掉内置示例数据（会删 44 MB 图 + 字库）
rm -rf data/glyphs data/glyphs.db data/glyphs_works.json data/glyphs_qzw.json
npm install
```

然后按「二、工作流」从自己的扫描图开始做字库。
**注意**：`tools/build_library.js` 里的 `WORK_RANK` 是给内置赵孟頫字库排的序，换成自己的书家时要改。

### 两种方式对比

| | 方式 A | 方式 B |
|---|---|---|
| 体积 | ~60 MB | ~5 MB（克隆时仍会拉全量，取决于 git 深度） |
| 是否含字形图 | 是（3631 张） | 否 |
| 能否直接生成 PDF | 能 | 需先自己做字库 |
| 适用 | 想直接用 | 想换成自己的书家 |

## 二、工作流

```
放图 → 定位(hanloc) → 对齐释文(DP) → 转墨迹 → 建库 → 上线
```

### 1. 放图

把扫描图丢进 `素材\<书家或作品>\`（本机现在叫 `行书素材\`），文件名随意。

启动监听后，新图会**按到达顺序**自动改名成 `01.jpg`、`02.jpg`…：

```powershell
node tools/watch_rename.js "素材\归去来兮辞"
```

图上要求：**单字高度 ≥ 150px**（图高 ÷ 每列字数）。低于这个数打印会糊。
水印、印章、纸色深浅都无所谓——最后只留墨迹。

### 2. 定位：hanloc

用开源项目 [hanloc](https://github.com/Fusyong/locate-Chinese-character) 做整页汉字定位。它专为竖排、碑帖、墨迹设计，输出四点外框 + 拉正后的单字图。

```powershell
$env:PYTHONPATH="..\_data\hanloc\src;..\_data\py312lib"
py -3.12 -m hanloc locate "素材\归去来兮辞\01.jpg" --profile modelbook --out "_data\gql_hl\01"
```

`--profile` 选 `modelbook`（墨迹，会先去朱印）或 `stele`（碑帖拓片）。

输出目录里有 `page.json`（行/字/语流）、`overlay.png`（框的可视化）、`crops/`（单字图）。

### 3. 对齐 + 导入：一条命令

```powershell
py -3.12 tools/import_letter.py `
  --letter 归去来兮辞 `
  --pages _data\gql_hl\01 _data\gql_hl\02 `
  --text _data\gql_text.txt `
  --slug work_gql
```

它做三件事：

1. 把所有页的框按阅读顺序排成一串；
2. 和释文做**全局 DP 对齐**，允许两边跳（框可能多出杂点，释文可能多出图上没有的字），匹配得分看该框的 OCR 字与释文字的相似度；
3. 转成「黑墨 + alpha」写入 `data/glyphs/<slug>/`，并出对照图 `_data/check_<slug>.png`。

**必须看图核对**。对照图里每格一个字、下面是标注，错位一眼能看出。

> 关键经验：**分段对齐**比整卷一次对齐稳。
> 一次跑 500 多字时，贪心匹配会让文字位置提前耗尽，末尾几个框被误判成杂框丢掉。
> 归去来兮辞踩过这个坑：末尾「复奚疑」被丢，改成序/辞两段分别对齐后解决。

### 4. 建库

```powershell
node tools/build_library.js
```

生成 `data/glyphs.db`，按「简体检索键 + 繁体原字」双键索引。

### 5. 上线

双击 `启动字帖.bat`，浏览器开 <http://127.0.0.1:5180>。
关闭用 `关闭字帖.bat`。

---

## 三、换成别的书家

整个流程没有一行代码写死赵孟頫，换人只需要：

1. 把扫描图放进 `素材\<新书家>\`，跑 `watch_rename.js`
2. 写一份释文（纯汉字，标点会被忽略）
3. 对每张图跑 `hanloc locate --profile modelbook`
4. 跑 `import_letter.py`（`--work` 填新书家/作品名，`--script` 填书体）
5. 在 `build_library.js` 的 `WORK_RANK` / `SCRIPT_BASE` 里补上新作品和它的排序
6. `node tools/build_library.js` 重建

字库里可以**同时存在多个书家**，用界面上的「字体」下拉切换。

---

## 四、AI 生成字形的处理（备用方案）

当前字库里**没有任何生成字形**。若将来要补字并接受 AI 生成，机制已经预留好：

- 数据库每条记录带 `generated` 标志
- 生成的字在预览里**红色描边 + 右上角三角**
- 导出 PDF 时格子里画空心三角，页脚印 `AI-generated`
- 数据层可随时筛出全部生成字

评估过的生成方案（均未采用）：

| 项目 | 结论 |
|---|---|
| [zi2zi-JiT](https://github.com/kaonashi-tyc/zi2zi-JiT) | 方向对口（字体风格迁移 DiT），但预训练权重在 Google Drive，本机连不上；HF 镜像仓库是空的；从零训练要 2000 epoch × 30 万图，不现实 |
| [CalliGAN](https://github.com/JeanWU/CalliGAN) | TensorFlow 1，环境难搭 |
| FontDiffuser | 权重同样在 Google Drive |

**结论：字形要么是真迹，要么留空。**

---

## 五、目录结构

```
copybook-studio/
├─ server.js              本机 HTTP 服务（端口 5180）
├─ lib/
│  ├─ glyphdb.js          字形检索（按书体/作品/优先级，含手动编辑覆盖）
│  ├─ layout.js           排版计算（临写/整篇、格线、翻页、缺字）
│  ├─ pdf.js              A4 PDF 渲染（pdf-lib，虚线格）
│  ├─ prefs.js            选版偏好 + 坏样本黑名单
│  └─ manual.js           手动编辑后字形的覆盖层
├─ public/                前端（原生 JS，无框架）
├─ tools/
│  ├─ watch_rename.js     监听素材目录，按到达顺序改名
│  ├─ align_hanloc.py     hanloc 结果 ↔ 释文 的 DP 对齐
│  ├─ import_hanloc.py    转墨迹（黑墨 + alpha）
│  ├─ import_letter.py    一札一条龙：对齐 + 导入 + 出对照图
│  ├─ build_library.js    建 SQLite 字库（含选字优先级）
│  ├─ coverage_report.js  覆盖率实测（对照 3500 常用字 + 字频表）
│  ├─ segment_qzw.py      规整书页备用：分列分字
│  ├─ crop_qzw.py         规整书页备用：切字
│  └─ make_trad_text.js   释文 简→繁
├─ data/
│  ├─ library.db          字库（SQLite）
│  ├─ blacklist.json      坏样本排除（随仓库）
│  ├─ prefs.json          个人选版（不随仓库）
│  ├─ settings.json       个人排版设置（不随仓库）
│  ├─ freq_common.csv     3500 常用字频表
│  ├─ manual/             手动修过的字形副本
│  ├─ glyphs_works.json   各作品字形清单（来源、页码、行列）
│  └─ glyphs/             切好的单字 PNG（黑墨 + alpha）
├─ samples/               示例 PDF
├─ 启动字帖.bat / 关闭字帖.bat
└─ README.md
```

外部依赖（不在仓库内）：

- `_data/hanloc/`：hanloc 源码
- `_data/py312lib/`：Python 3.12 依赖（rapidocr、onnxruntime、opencv、numpy、Pillow）
- `行书素材/`（README 里简称 `素材/`）：原始扫描图，体积大，不入库

---

## 六、已知限制

1. **款识/题跋会污染对齐**。《行书十札·札一》第三页含乾隆御笔题跋（近两百字小字），DP 会把题跋字当正文匹配，整页错位。处理办法：先裁掉题跋那半页，或整札跳过。
2. **深底刻帖难定位**。纸色亮度低于 130 的拓片，hanloc 检出率下降（札七 138 字只检出 111 字）。
3. **行草连笔无法完美切分**。等分切、墨块合并都试过，都会错位；hanloc 的四点外框是目前最好的方案，但仍有个别字带邻字残笔。
4. **白话文缺字**。见覆盖率说明，这是语体边界。

---

## 七、第三方组件与出处

本项目没有自研算法，全部能力建立在下列开源组件与公开数据之上。

### 7.1 直接依赖（运行时）

| 组件 | 许可 | 用在哪 |
|---|---|---|
| [Node.js](https://nodejs.org/) `node:sqlite` | 内置模块 | 字库存储 |
| [pdf-lib](https://github.com/Hopding/pdf-lib) | MIT | 生成 A4 PDF、矢量格线、嵌 PNG |
| [opencc-js](https://github.com/nk2028/opencc-js) | Apache-2.0 | 简繁转换（检索键、释文转换） |
| [numpy](https://numpy.org/) | BSD-3 | DP 对齐矩阵 |
| [Pillow](https://python-pillow.org/) | MIT-CMU | 切字、转墨迹、对照图 |

### 7.2 外部工具（切字核心）

| 组件 | 许可 | 说明 |
|---|---|---|
| **[hanloc](https://github.com/Fusyong/locate-Chinese-character)** | 见仓库 | **本项目的切字环节靠它**。提供 `modelbook`（墨迹）/`stele`（碑帖）版式，输出四点外框、阅读顺序和拉正后的单字图 |
| [RapidOCR](https://github.com/RapidAI/RapidOCR)（hanloc 依赖） | Apache-2.0 | 定位时识别字形；本项目只把它当"锚点"，识别结果不参与最终标注 |
| [ONNX Runtime](https://onnxruntime.ai/) | MIT | RapidOCR 推理 |
| [OpenCV](https://opencv.org/) headless | Apache-2.0 | hanloc 内部 |

> 在 hanloc 之前，本项目试过自己写分列 / 等分切 / 墨块合并，**全部失败**——行草连笔把字粘在一起，等分切必然错位。现在 `segment_qzw.py` + `crop_qzw.py` 只保留给千字文那种规整书页备用。

### 7.3 数据来源

| 内容 | 来源 | 说明 |
|---|---|---|
| 《洛神赋》《止斋记》《归去来兮辞》《行书十札》 | 用户提供的馆藏扫描 | 公有领域作品 |
| 《真草千字文》册 | 书法空间 [9610.com](https://www.9610.com/) | 公有领域作品，图片仅供学习 |
| 赵孟頫楷书 90 字 | [Tongji209/HCSU](https://huggingface.co/datasets/Tongji209/HCSU) | CC BY-NC 4.0，**非商用** |
| 3500 常用字表 | [jinghu-moon/Simplified-Chinese-Characters](https://github.com/jinghu-moon/Simplified-Chinese-Characters) | 覆盖率对照基准 |
| 六亿字语料字频表 | [forfudan/chinese-characters-frequency](https://github.com/forfudan/chinese-characters-frequency) | 覆盖率加权基准 |

赵孟頫（1254–1322）为元代书家，作品已进入公有领域；上述图片的版权状态以各来源声明为准，本项目仅用于个人临摹学习，**不得商用**（HCSU 部分为 CC BY-NC 4.0）。

### 7.4 评估过但未采用的组件

| 组件 | 结论 |
|---|---|
| [LL0mc/calligraphy_chopping_tool](https://github.com/LL0mc/calligraphy_chopping_tool) | 跑通但只适用于**硬笔字帖 PDF**（横排、规整网格、纯二值图）。手札是竖排连笔照片，它的预处理和分列逻辑失灵，第 1 页 45 个字只检出 2 个。**未采用**，只借鉴了它的校对界面思路 |
| [zi2zi-JiT](https://github.com/kaonashi-tyc/zi2zi-JiT) | 权重拿不到，从零训练不现实 |
| [CalliGAN](https://github.com/JeanWU/CalliGAN) | TensorFlow 1，环境难搭 |
| FontDiffuser | 权重在 Google Drive |

---

## 八、开发说明

本项目的工程实现（代码、切字流程、对齐算法、踩坑与修复）在 **DeepSeek 的 `deepseek-flash` 模型**辅助下完成，运行于 DeepSeek Harness。

- 模型承担：写代码、调参、分析失败原因、设计对齐算法、整理文档
- 人工承担：提供书法扫描、判断字形对错、确定选字优先级、决定数据取舍

所有字形均来自真实扫描，**没有模型生成的字形**。
