# 设计资料怎么用在 GlossCase

## 0.4.1 阅读排版

这轮参考 [Impeccable](https://github.com/pbakaus/impeccable) 与 [Taste Skill](https://github.com/Leonxlnx/taste-skill) 的布局和交互建议。用同一篇起步文章比较两个版本，保留已有的图标、主题、文件夹和紧凑列表。

| 实际使用时遇到的问题 | 调整 |
|---|---|
| 扫描清单时要跳过每行来源 | 标题在上、来源在下，双行标题平衡换行。标准模式保留笔记数和星标。 |
| 小窗口首屏留给正文的空间少，宽屏上的工具分得太开 | 依据可用高度收短封面，限制长文行宽，在大屏上让阅读工具靠近文本。见 [清单分隔线](../src/ListDivider.tsx)。 |
| 读长文时，改变清单宽度会跳到别的段落 | 拖动即调整，双击可复原。记录正在读的段落和段内位置。 |
| 空筛选出现两个提示，空笔记页的操作相距过远 | 空结果合为一处提示，保留筛选位置。笔记页两个操作并排。 |
| 文件夹少时，超宽屏上的卡片间距过大 | 总览工具和文件夹共用一组左右边距。文件夹数量多时再铺开网格，搜索不挪动工具栏。 |

## 0.4 图标与主题

下表列出了设计参考和对应的实现。

| 资料 | 本次取舍 | 对应位置 |
|---|---|---|
| [VoltAgent · awesome-design-md](https://github.com/VoltAgent/awesome-design-md) | 参考 Apple、Linear、Notion 的浅色表面、分隔线和文字层级。用同一幅阅读界面评估冷暖变化，保留 GlossCase 的蓝紫纸袋。 | [主题色表](../src/palettes.css) |
| [Vercel · Web Design Guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines) | 核对按钮名称、焦点、关闭弹层后的返回位置、减少动态效果和明暗设置。 | [主题面板](../src/ThemePicker.tsx) · [外观测试](../tests/appearance.spec.ts) |
| [Google Labs · Stitch Skills](https://github.com/google-labs-code/stitch-skills) | 借用设计规范和 React 组件的拆分思路。现有项目已有 React 源码和生产界面，不需要连接 Stitch 或重新生成整页。 | [项目设计规范](../DESIGN.md) |
| [Jakub Krehel · Skills](https://github.com/jakubkrehel/skills) | 采用 better-colors、better-accessibility 与 better-motion 的检查方法。把预览、选中态、正文和交互色按用途分开，用两种引擎测量颜色。 | [颜色定义](../src/palettes.css) · [测量脚本](../tests/appearance.spec.ts) |
| [Ibelick · UI Skills](https://github.com/ibelick/ui-skills) | 从目录定位到 [实际技能库](https://github.com/ibelick/skills)，参考 baseline-ui、fixing-motion-performance 和 fixing-accessibility。图标沿用现有 SVG 播放器，不引入第二套动效引擎。 | [图标播放器](../src/motion/Motion.tsx) |
| [Dammyjay93 · Interface Design](https://github.com/Dammyjay93/interface-design) | 记录颜色角色、间距、图标尺度、光照和行为，给后续改版留一份项目内部依据。 | [DESIGN.md](../DESIGN.md) |
| [Unslop Anything](https://github.com/erkamyaman/unslop-anything) | 按照真实窗口检查按钮、遮挡和重复信息。去掉空笔记页重复的数字，保留「新建笔记」和「回到阅读」。 | [笔记界面](../src/Reader.tsx) |
| [Benji Taylor · Stageshow](https://github.com/benjitaylor/skills) | 用于安排演示顺序和局部特写。展示用的光标、放大与说明留在演示文件中。 | 动效演示，应用运行时没有演示逻辑 |
| [Felipe Basurto · Unslop UI](https://github.com/felipebasurto/unslop-ui) | 配色面板只显示六个真实预览和当前选择，避免附加标签、无意义状态点和重复解释。 | [主题面板](../src/ThemePicker.tsx) |
| [Blader · Humanizer](https://github.com/blader/humanizer) | 用在文案复核。笔记空状态直接告诉读者可以新建笔记，也可以回到原文选句。 | [Reader.tsx](../src/Reader.tsx) |

## 截图问题与改动

| 原来的问题 | 改动与复验 |
|---|---|
| 两个侧栏入口容易混淆 | [侧栏开关](../src/icons/gc-sidebar.svg) 显示边栏和方向箭头。[总览](../src/icons/gc-folders.svg) 同时展示四只小文件夹。展开、收起、打开总览分别检查。 |
| 「阅读」「笔记」仍使用通用轮廓 | 改用 [翻页](../src/icons/gc-read.svg) 和 [落笔](../src/icons/gc-notes.svg)，同时替换阅读导引、正文提取、写笔记、返回阅读和空白页上的同类图标。选中态还保留文字加粗和移动底板。 |
| 新图标有灰色展示背景 | [原始图片](../artwork/GlossCase.png) 完整保留。用 [图标打包脚本](../scripts/brand.mjs) 统一生成顶栏、启动页、浏览器图标、ICO 和 ICNS。 |
| 改色可能只改到主按钮 | 窗口、纸面、导航、弹窗、焦点、提示、拖动反馈和波纹同步使用颜色变量。用户设定的文件夹颜色单独保存。 |

## 上一轮资料

上一份清单有些技能来自同一个仓库。按仓库合并后共 14 个，13 个有可读资料。下面列出阅读范围和取舍，未将这些仓库安装为运行依赖。

| 阅读范围 | 与本项目的关系 |
|---|---|
| [Taste](https://github.com/Leonxlnx/taste-skill) 的 craft、[Impeccable](https://github.com/pbakaus/impeccable) 的 audit 和 polish、[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | 复核三栏密度、焦点顺序和阅读区的视觉重心。 |
| [Emil](https://github.com/emilkowalski/skills) 的 apple-design、gestures 和 improve-animations、[Icon Design](https://github.com/Jaksenc/icon-design) 的矢量构造和界面尺寸 | 检查拖放目标、松手反馈、弹层、图标留白和缩小后的辨识度。 |
| [Hallmark](https://github.com/Nutlope/hallmark)、[No Slop UI](https://github.com/LeoStehlik/no-slop-ui)、[Design Anti Slop](https://github.com/prathameshagrawal/design-anti-slop)、[No Slop Design](https://github.com/agshinrajabov/no-slop-design)、[Uizze](https://github.com/uizze/uizze) | 检查重复信息与不必要的装饰。官网的大标题和展示卡片没有搬进阅读区。 |
| [Anthropic Skills](https://github.com/anthropics/skills) 的 frontend-design、canvas-design、theme-factory 和 algorithmic-art | 参考版式层级和主题组织。延续现有波纹素材，阅读时无需持续绘制背景。 |
| [Ibelick Skills](https://github.com/ibelick/skills) 的 extract-taste、find-references、baseline-ui、[VoltAgent](https://github.com/VoltAgent/awesome-design-md) 中的 Apple 与 Linear | 结合界面组件、示例文章和窄窗口测试检查密度与动效。 |

阅读分段控件和侧栏开关有独立的渲染和动效测试。文件夹三档翻盖、纸张回弹与原有图标的复用情况见 [动效来源](motion.md)。

[Jonnyhlkw/unslop](https://github.com/Jonnyhlkw/unslop) 在上轮和本轮复查时均返回 404，未把它列为已使用的资料。
