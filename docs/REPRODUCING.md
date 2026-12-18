# CueLens · 复现实验

有三种核查方式。只需阅读结果或运行网页时，可以跳过数据下载。以下命令都从仓库根目录执行。完整训练会重写 `research/` 下的部分基线和汇总文件，建议使用单独的仓库副本。

| 要核查的问题 | 需要的输入 | 入口 |
| --- | --- | --- |
| 报告与部署参数是否对应 | 仓库内权重、汇总和绘图脚本 | `npm run report` |
| 浏览器能否离线运行、声学计算是否一致 | 仓库内合成测试音和授权样片 | `npm run test:browser`、`python research/parity.py` |
| 数据分组、拟合与性能能否重现 | 上游公开特征表，含约 18 GB 的关键点表 | [从公开特征开始](#从公开特征开始) |

## 环境和快速检查

开发验证环境为 Node.js 24.19.0、桌面版 Chrome、Python 3.12.14 和 NumPy 2.5.2。网页构建支持 Node.js 22 及以上。浏览器测试使用 `playwright-core` 和系统 Chrome。Python 只用于数值对照和重训。以下示例采用 PowerShell。

```powershell
npm ci --ignore-scripts
npm run build
npm test
npm run test:browser
npm run report
git diff -- docs/EVALUATION.md docs/figures
```

- [浏览器测试入口](../tests/run.cjs)使用文件播放、本机服务和模拟端点。测试对摄像头、麦克风和窗口捕获调用设置拦截。为覆盖手臂全部入镜的分支，部分用例替换了姿态检测器输出的关节坐标。分类概率仍由应用计算。
- [验证报告生成器](../tools/compare.cjs)检查模型选择和指标对应关系。[绘图脚本](../tools/figures.cjs)使用权重形状、分档统计和预先计算的重采样结果。重绘不执行训练。封面取自标准面部网格和合成波形。
- 可用 `node tools/screenshot.cjs` 重新截取离线示例。截图时间受解码和调度影响，像素级差异属正常现象。

在 Python 虚拟环境中运行下列命令。`parity.py` 用独立实现的 FFT、梅尔滤波与多项式回归对照前端的 48 项候选声学特征，输入为 16 kHz 单声道有符号 16 位小端 PCM。测试阈值为最大绝对差小于 0.0001。

```powershell
$env:PYTHONUTF8 = "1"
$env:OPENBLAS_NUM_THREADS = "1"
$env:OMP_NUM_THREADS = "1"
$env:MKL_NUM_THREADS = "1"
python -m pip install numpy==2.5.2
python research/parity.py
```

## 从公开特征开始

阅读 [数据来源与许可](../THIRD_PARTY_NOTICES.md) 后，下载 Rahayu 等的[声学与关键点特征](https://doi.org/10.5281/zenodo.17421590)及[分组表](https://doi.org/10.5281/zenodo.24387696)。两个版本按同一文件名对齐，不能合并计作两批独立参与者。完整基线还包含 [HRI](https://doi.org/10.5281/zenodo.21490096) 探索对照，后者缺少可用于按人隔离的编号，未参与部署参数的拟合。无需申请或下载原始录音和录像。

```powershell
curl.exe -fL "https://zenodo.org/api/records/17421590/files/AudioDataset_Features.csv/content" -o research/audio.csv
curl.exe -fL "https://zenodo.org/api/records/24387696/files/MultimodalDataset_Full.csv/content" -o research/meta.csv
curl.exe -fL "https://zenodo.org/api/records/21490096/files/HRI_dataset.xlsx/content" -o research/HRI_dataset.xlsx
python research/datasets.py
python research/selection.py
python research/points.py
```

[数据检查](../research/datasets.py)验证文件指纹、标签和每人每题的一真一假配对。[关键点脚本](../research/points.py)按 32 MiB 分块读取 `LandmarkDataset.csv`，核对 18,048,818,620 字节、MD5 `33a6c4796880b95f179af3c524a962e9` 与 647,871 帧。若手头已有相同版本，可将最后一条命令换成 `python research/points.py "../data/LandmarkDataset.csv"`。本地文件也需完成全表校验。

> [!CAUTION]
> `research/derived/` 会保存分块坐标、逐段特征、预测和训练缓存。这些数据与三个下载文件均被 Git 忽略。请勿把工作目录整体打包上传。

### 训练和验证回归基线

```powershell
python research/extract.py
python research/fit_all.py
python research/verify_export.py
```

[视觉提取器](../research/extract.cjs)直接调用网页的跟踪与几何特征实现。表中没有逐帧时间戳，使用帧数和音频长度估计 30 或 60 fps，画面宽高比假定为 16∶9。主实验选取陈述中央最多 8 秒的画面。整段声音统计来自上游特征表。`first`、`early` 和 `last` 只移动视觉窗口，不能度量截短音频的影响。

[逻辑回归](../research/fit_all.py)在各训练分区中平衡两种真假陈述顺序。输出为 [基线参数](../research/models.json)、[验证记录](../research/validation.json) 和 [回归推理误差](../research/parity.json)。仅需声音基线时，可以在 `selection.py` 后运行 `python research/fit_all.py --audio` 和 `python research/verify_export.py --audio`，无需处理关键点。

### 训练和验证神经网络

已有仓库提供的 `research/selection.json`、`research/models.json` 时，可以在准备好两份 CSV 和 `points.py` 的输出后直接从这一节开始。

```powershell
python research/extract.py --deep
python research/deepfit.py
python research/recheck.py
python research/deepexport.py
python research/deepcheck.py
```

1. [分组与训练](../research/deepfit.py)隔离外层测试人群，在训练人群内部生成跨人预测，用于校准和组合权重估计。五折按 40、39、39、39、39 人划分。每轮都核对旧版回归指标。中断后可用 `python research/deepfit.py --resume` 复用摘要一致且文件齐全的已完成组合。
2. [网络实现](../research/deepnet.py)使用 Adam，批量 192，每个网络更新 96 步。分支网络的种子为 1247、9601、41081，时序候选分别加 23。后者还使用声学白化和同人同题的配对损失，比较时不能把差异全部归因于卷积。
3. [稳定性复查](../research/recheck.py)在固定输入下改变参与者分组。初始筛选标准见 [PLAN.md](../research/PLAN.md)。复测后追加的否决条件及其影响见 [评估报告](EVALUATION.md)。
4. [参数导出](../research/deepexport.py)以参与者为单位进行 2,000 次配对重采样，写出 `research/benchmark.json` 和 `research/deployed.json`。后者与根目录 `models.json` 分开保存，重新训练不会自动替换应用权重。
5. [跨实现检查](../research/deepcheck.py)将完整精度的 Python 输出与 [JavaScript 分类器](../src/inference.js) 的基线、候选和默认输出逐项对照。最大概率差须小于 0.0000001。`accepted` 额外统计网页范围检查后仍可用的样本数，评估表没有按此条件删去困难样本。

### 如何核对复现结果

```powershell
Get-FileHash -Algorithm SHA256 models.json, research/deployed.json
git diff --stat -- research
node build.cjs CueLens-retrained.html research/deployed.json
```

不同系统、浮点库和 JSON 序列化可能带来字节差异。先比较分组、样本数、选定模型、准确率与 Brier，再检查推理误差。请保留原始对照，单独记录更改的数据版本、随机种子、代码提交和训练环境。

| [benchmark.json](../research/benchmark.json) 中的字段 | 解释 |
| --- | --- |
| `modes.idFull.summary.people` | 按人留出，全信号回归与分支网络分别答对 544 和 560 段 |
| `modes.idFull.summary.questions` | 同时换人、换题，在每个训练分区内重选声学特征，分别答对 473 和 476 段 |
| `modes.idFull.summary.fixed` | 换人、换题，固定使用已选的 26 个声学输入。存在全数据选择偏差，作为补充对照 |
| `modes.idFull.paired.people.dense` | 分支网络相对回归的准确率差及配对区间 |
| `modes.idFull.byQuestion` | 按题号拆分的结果，用于检查题目依赖 |

20 轮换题测试中，7 轮选择 MFCC 差分统计，8 轮选择频谱特征，5 轮选择全部候选声学特征。具体选择见 [selection.json](../research/selection.json) 的 `selectedInsideFolds.newQuestions`。相同的验证集还用于模型筛选，这些结果只支持内部比较。外部效度需要用独立录制、独立入组的数据另行检验。
