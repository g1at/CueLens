# CueLens · 第三方素材与归属

CueLens 原创程序、文档正文和自绘图表按 [MIT](LICENSE) 发布。下列来源保留各自的许可和署名。上游作者、机构及画面中的人物没有为 CueLens 或分类结果背书。

## 计算组件

Google MediaPipe 的 [Tasks Vision 0.10.32](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.32) 由 npm 在构建时安装。构建器把包中的 JavaScript 和 WebAssembly 运行组件压缩后嵌入本机 HTML。依赖包本身不在 Git 仓库内。保留 [Apache License 2.0 和随附声明](assets/LICENSE)。参见 [MediaPipe 源码](https://github.com/google-ai-edge/mediapipe/tree/v0.10.32) 与[上游许可说明](https://github.com/google-ai-edge/mediapipe/issues/6355)。运行库中使用的 [Eigen 源码](https://gitlab.com/libeigen/eigen/-/tree/4c38131a16803130b66266a912029504f2cf23cd) 可依 [MPL 2.0](https://www.mozilla.org/en-US/MPL/2.0/) 获取，参见[对应版本的依赖声明](https://github.com/google-ai-edge/mediapipe/blob/v0.10.32/WORKSPACE)。

以下 MediaPipe 模型文件按上游 Apache-2.0 许可使用。模型原样保留，仓库文件名已缩短。二者分别输出面部和身体关键点。封面线框图由 [绘图脚本](tools/figures.cjs) 提取 Face Landmarker 内置的标准面部网格，经旋转、投影与着色生成。该网格保留 Apache-2.0 许可，未使用实验参与者的面部数据。

| 本地文件 | Google 原始文件 | SHA-256 |
| --- | --- | --- |
| `assets/face.task` | [Face Landmarker · float16 v1](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) | `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff` |
| `assets/pose.task` | [Pose Landmarker Lite · float16 v1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |

测试依赖 [Playwright Core](https://github.com/microsoft/playwright) 采用 Apache-2.0 许可，不嵌入网页。FFmpeg 仅用于可选的样例再生成，仓库不分发该程序。

## 演示与测试素材

[Intel IoT DevKit · head-pose-face-detection-female.mp4](https://github.com/intel-iot-devkit/sample-videos/blob/master/head-pose-face-detection-female.mp4) 来自 [Intel Sample Videos](https://github.com/intel-iot-devkit/sample-videos)，许可为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。`assets/demo.mp4` 截取原片约第 25 至 76 秒，裁切、缩放并转码为 672 × 378。测试目录中的无声、竖屏、双人拼接、音调测试视频和模拟设备片段也由该素材加工而来。文档中的界面截图含演示画面，画面部分适用相同许可。示例中的人物没有参与陈述实验，截图不展示个人真伪判断。

演示音轨由 [CueLens 测试音生成器](tools/synthetic.cjs) 合成，不包含人物录音或语义。测试所用的变调、静音、PCM 和 WAV 文件用于验证声学计算。动作与测试音彼此独立。

## 研究数据

公开的数值特征和分组标记来自以下 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 数据。仓库只提供分析程序、拟合参数和汇总统计，不再分发源数据表或受限音视频。基于这些数据的权重与汇总文件在此按 CC BY 4.0 提供。复用时请保留原始研究的署名、数据版本和变换说明。

- Yeni Dwi Rahayu、Chastine Fatichah、Anny Yuniarti、Yusti Probowati、Eka Alifia Kusnanti，[关键点与声学特征](https://doi.org/10.5281/zenodo.17421590)和[分组元数据](https://doi.org/10.5281/zenodo.24387696)。CueLens 对两个版本按文件名对齐，进行了质量过滤、特征变换、按参与者与题号分组、模型拟合、校准和指标汇总。[数据提取代码](https://github.com/yenidwirahayu/Indonesian-Deception-Detection-Dataset)用于核对字段。
- Abdullah Alzahrani、Muneeb Ahmad、Eve Gittins，[HRI dataset](https://doi.org/10.5281/zenodo.21490096)。仅用于探索性对照，执行去重、冲突排除及分块验证，未用于拟合部署模型。

可选的原声回放测试引用 Daeglau、Otten、Mirkovic、Grimm、Debener 和 Hohmann 的 [Audiovisual recordings of unscripted monologues](https://doi.org/10.5281/zenodo.8082844)，该素材受 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 约束。仓库不包含这些录音、画面或由它们生成的个人分数。
