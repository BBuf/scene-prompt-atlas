# 用 GPT 复原 · 场景 Prompt 手册

[打开在线手册](https://bbuf.github.io/scene-prompt-atlas/) · [下载全部 64 题](https://bbuf.github.io/scene-prompt-atlas/prompts.txt) · [下载动漫建筑 16 题](https://bbuf.github.io/scene-prompt-atlas/anime.txt)

同样要拍得像实景，复原圆明园得看水系，复原墨家机关城得看水流能否带动机关。这本手册收录 64 个场景，每题给出原始 Prompt、建议版、修改理由和复看样片时值得留意的细节。

[![场景手册预览，当前选中《秦时明月》墨家机关城](preview.png)](https://bbuf.github.io/scene-prompt-atlas/#55)

## 从一题开始

| 题材 | 选题数 | 示例 |
| --- | ---: | --- |
| 动漫建筑 | 16 | [龙骨村](https://bbuf.github.io/scene-prompt-atlas/#49) · [灯塔](https://bbuf.github.io/scene-prompt-atlas/#50) · [墨家机关城](https://bbuf.github.io/scene-prompt-atlas/#55) |
| 古建与城市 | 23 | [老伦敦桥](https://bbuf.github.io/scene-prompt-atlas/#03) · [盛唐长安](https://bbuf.github.io/scene-prompt-atlas/#24) |
| 画卷与园林 | 3 | [《清明上河图》全卷](https://bbuf.github.io/scene-prompt-atlas/#02) · [圆明园全园](https://bbuf.github.io/scene-prompt-atlas/#23) |
| 诗文意境 | 7 | [《滕王阁序》](https://bbuf.github.io/scene-prompt-atlas/#28) · [《前赤壁赋》](https://bbuf.github.io/scene-prompt-atlas/#30) |
| 历史现场 | 8 | [庞贝的第一炉面包](https://bbuf.github.io/scene-prompt-atlas/#36) |
| 历史假设 | 2 | [阿房宫](https://bbuf.github.io/scene-prompt-atlas/#21) |
| 原创想象 | 5 | [火星第一家菜市场](https://bbuf.github.io/scene-prompt-atlas/#48) |

- 按作品、地点或编号搜索。用左右方向键在当前结果中切换题目。
- 点「手册原版」或「建议版」查看差异。57 题调整了开头，7 题沿用原句。可以分别复制全文、开头和复审建议。
- 点「展示」隐藏目录和说明，按 `Esc` 退出。公开作品时，建议展示实际使用过的输入。
- 分享地址栏里的链接会保留题号和版本。可对照 [龙骨村原版](https://bbuf.github.io/scene-prompt-atlas/#49/original) 和 [建议版](https://bbuf.github.io/scene-prompt-atlas/#49)。

网页在浏览器内完成检索和复制，无需登录或 API 密钥。手册提供创作文本和样片检查建议，生成视频及复审由使用者在自己的工具中执行。

## 本地使用

下载仓库后直接打开 [`docs/index.html`](docs/index.html) 即可离线查看。两份 TXT 与网页放在同一目录，方便离线下载。也可以在仓库根目录运行本地服务器。

```sh
python3 -m http.server --bind 127.0.0.1 --directory docs 8000
```

浏览器打开 [本地手册](http://127.0.0.1:8000/)。

## 修改与构建

- [`data/handbook.json`](data/handbook.json) 保存题材、选题、公共结尾和首页快捷入口。新增选题时分配一个尚未使用的正整数 `id`，保持已有编号不变，以免分享链接失效。
- `lead` 为原版开头，`rec` 为建议版开头。省略 `rec` 表示沿用原句。构建时自动拼接公共画质要求和题材对应的盲评要求。
- [`src/`](src/) 包含页面模板、样式和交互逻辑。[`scripts/build.py`](scripts/build.py) 使用 Python 3 标准库生成完整网页和两份下载文本。
- [`tests/`](tests/) 检查原有题号、文本导出、数据转义、重复编号和生成文件的一致性。

修改数据或页面源码后，在仓库根目录执行以下命令。

```sh
python3 scripts/build.py
python3 scripts/build.py --check
python3 -m unittest discover -s tests -v
```

## 部署到 GitHub Pages

将源码和生成的 `docs/` 一起提交到 `main` 分支。在仓库 **Settings → Pages** 选择 **Deploy from a branch**，指定 `main` 和 `/docs`。后续更新时重新构建并提交生成文件即可。

## 许可

项目代码采用 [MIT 许可证](LICENSE)。手册中的作品名称用于说明选题。本仓库未附带相关作品的影视片段、模型或美术素材。
