# GlossCase

把 X 书签、技术博客、论文和 AI 对话放进同一个待读清单。在原文旁记录疑问、讨论与结论，读完可以导出一份离线笔记。

[快速上手](docs/quickstart.md) · [连接 X 浏览器扩展](docs/x-extension.md) · [开发与构建](#开发) · [测试指南](docs/verification.md)

![GlossCase 阅读工作区，展示内置示例文章](docs/screens/library.png)

## 在 X 上点一次就收进待读

1. 构建桌面版后，进入「本地资料库 → X 浏览器扩展」，选择 Chrome 或 Edge，点「准备本机连接」。
2. 在浏览器的扩展管理页加载桌面版导出的 **GlossCase-X** 文件夹，刷新已打开的 X 页面。
3. 新增 X 书签时，扩展会等页面确认收藏，再写入本地待读。只想收进 GlossCase，可以点帖子旁的纸袋加号，或用浏览器工具栏里的「加入待读」。

桌面版关闭时也能收录。连接中断时，浏览器会在本机暂存最多 24 条。同一帖重复保存只保留一条，取消 X 书签不会删除本地文章。自动同步仅覆盖启用扩展的浏览器中新点的书签。详见[扩展权限和排错](docs/x-extension.md)。

## 整理与共读

- **待读与星标**　把内容加入待读，或仅存文库。星标独立标记重点，移出待读会保留批注、分类和进度。
- **整段保存**　粘贴 AI 对话时，可以挑选其中的文章链接，也可以把整段对话作为一条记录。提取链接时默认跳过 GitHub 仓库、源文件和 Gist。
- **文件夹**　拖到侧栏文件夹即可归类。拖动中按空格，可以展开大文件夹选择目标。按 Esc 取消，放下后支持撤销。
- **批注**　划选原文，把问题复制到常用 AI，再把回答和自己的结论写回原段落。文章与笔记独立于订阅源，退订后仍可阅读。

![文件夹总览，展示示例文库中的三个分类](docs/screens/folders.png)

界面支持六套主题、浅色和深色模式、可调清单宽度与减少动态效果。参阅[设计规范](DESIGN.md)与[交互说明](docs/motion.md)。

## 从第一篇文章开始

完成 Windows 构建后，打开 `out/GlossCase-0.5.0/GlossCase.exe`。便携版包含 WebView2 加载库和 X 接收程序 `glosscase-x.exe`，移动时请保留整个目录并更新本机连接。运行环境需有 Microsoft Edge WebView2 Runtime。本仓库提供源码，不包含已签名的安装程序。

- 在主窗口按 **Ctrl+V** 或 **⌘V** 粘贴一段 AI 对话。预览识别的链接，调整标题、文件夹和是否联网补题名，再确认保存。也能单独存整段对话。支持 Markdown、网页富文本、CSV、常见的 X 书签 JSON、arXiv 编号与 DOI。文件可直接拖进窗口。
- 首次打开空文库时，会载入 13 篇与智能体和工程实践相关的链接、中文导读和共读问题。点「提取正文」后保存网页文字。PDF 使用原文链接，arXiv 提取作者和摘要。需要登录或无法提取的页面，可以手动粘贴正文。
- 在「管理订阅」选择来源，也可以输入 RSS 或 Atom 地址、导入 OPML。12 个预置源默认关闭。初次同步只保存历史索引，点击「订阅更新 → 往期试排」预览筛选效果。订阅支持手动刷新、导出 OPML 和退订。
- 阅读时划选一段原文，复制共读问题到常用 AI，将对方回答和自己的判断分栏保存。悬停在高亮处查看批注。导出单文件 HTML 可以离线悬停、跳转、折叠讨论，也支持 Markdown。摘录位置不唯一时保留原句，避免误标。
- 在「本地资料库」可查看回收站、重试缺失标题、备份整库。退订不会移除文章或批注。

| 操作 | Windows | macOS |
|---|---|---|
| 添加待读 | Ctrl+N | ⌘N |
| 搜索标题、来源、链接、摘要和笔记 | Ctrl+K | ⌘K |
| 选择上一篇或下一篇 | ↑ / ↓ | ↑ / ↓ |
| 将粘贴内容加入待读或保存笔记 | Ctrl+Enter | ⌘Enter |
| 拖动时展开或收起全部文件夹 | 空格 | 空格 |
| 退出总览、取消拖动或关闭弹窗 | Esc | Esc |

## 订阅与精选

在「订阅更新」里填入关注词，例如 `Agent, Codex, Harness`。按标题、来源或摘要做任一词匹配，最多 15 组。

「今日精选」在最近 24 小时新发现的文章中，按关注词、标题命中、发布时间、报道来源数及实验和案例词排序，同名内容折叠。最多选 5 篇，同一来源标签至多 2 篇。每条有简短理由。试排可以使用历史内容，两个入口都不会自动把条目搬进待读。一个视图最多考察最近 3,000 条符合初步条件的候选，完整内容仍可在各来源翻阅。

启动和窗口可见时检查订阅，默认 4 小时到期，定时检查约每 15 分钟判断一次。启动最多取 32 个到期来源，桌面刷新并发上限为每批两个。关闭程序后不常驻，不注册系统任务，也没有关窗推送。再次打开会补查到期来源。应用使用本地规则选文，未接入云端模型或跨设备自动同步。

## 开发

项目由 Tauri 2、Rust、SQLite、React、TypeScript 和 Vite 构成。依赖版本固定在 Cargo.lock 与 package-lock.json。开发建议使用 Node.js 22.18 以上的 22.x 或兼容的新版本、npm 和当前稳定版 Rust。Windows 需要 C++ 工具链和 WebView2，macOS 需要 Xcode 命令行工具。当前 Windows x64 构建采用 Rust GNU 工具链。

```sh
npm ci
npm run desktop
```

Windows 可执行 `pwsh -File scripts/build-windows.ps1`，已有完整缓存时可加 `-Offline`。请确保 Rust 工具链可从 PATH 调用。生成带版本号的 `out/GlossCase-<版本号>/` 和 Windows 便携 ZIP。重新打包时请先关闭正在使用该输出文件夹的实例。开发期可通过环境变量 `GLOSSCASE_DATA_DIR` 指向单独的测试目录。

macOS 解压源码包后在项目根目录执行以下命令，按当前 Mac 架构构建。脚本会安装锁定依赖并先运行测试。它不会上传、签名发布或修改系统安全设置。

```sh
bash scripts/build-macos.command
```

预期生成 `target/release/bundle/macos/GlossCase.app` 和 `out/GlossCase-<架构>-macOS.zip`。macOS 原生构建仍需在 Mac 上验证。

### 验证命令

```sh
npm run build
npm test
cargo test --release --locked -p glosscase-core
cargo build --release --locked -p glosscase-core --bins
npx playwright install chromium webkit
npm run test:ui
```

Windows 上运行 `npm run test:extension` 可以验证浏览器与原生接收程序。使用 Playwright Chromium 或将 `GLOSSCASE_EXTENSION_CHROME` 指向 Chrome for Testing。测试使用临时浏览器配置、测试专用的本机连接和独立文库，拦截所有页面请求，用本地示例模拟 X，不需要账号。

第二种浏览器的测试可运行 `GLOSSCASE_BROWSER=webkit npm run test:ui`。PowerShell 用 `$env:GLOSSCASE_BROWSER='webkit'` 后执行同一 npm 命令。测试只在本机 127.0.0.1 临时提供前端资源。正式应用直接载入内嵌资源，调用本机 Rust 命令，无需手动启动服务器。单独运行 `npm run dev` 只能启动前端，日常开发用 `npm run desktop`。

### 代码入口

| 目录 | 职责 |
|---|---|
| [src/Topbar.tsx](src/Topbar.tsx) 与 [src/shell.css](src/shell.css) | 原生顶栏、快捷搜索、新建菜单和侧栏布局 |
| [src/ThemePicker.tsx](src/ThemePicker.tsx) 与 [src/palettes.css](src/palettes.css) | 主题面板、配色预览、明暗模式和本机偏好 |
| [src/main.tsx](src/main.tsx) 与 [src/Capture.tsx](src/Capture.tsx) | 文库、全局粘贴、拖放、导入预览和分页 |
| [src/FolderShelf.tsx](src/FolderShelf.tsx) 与 [src/folders.css](src/folders.css) | 文件夹总览、筛选、排序、纸页和翻盖 |
| [src/Reader.tsx](src/Reader.tsx) 与 [src/bridge.ts](src/bridge.ts) | 阅读进度、原文选区、共读问题、笔记和 HTML / Markdown 导出 |
| [src/Subscriptions.tsx](src/Subscriptions.tsx) 与 [src/data](src/data) | 订阅选择、OPML、起步文章 |
| [src/motion](src/motion) 与 [artwork](artwork) | 弹簧动画、列表重排和本地插画 |
| [crates/library/src](crates/library/src) | 网址去重、网页和 RSS 解析、SQLite、订阅筛选与 CLI |
| [src-tauri/src/main.rs](src-tauri/src/main.rs) | 原生文件对话框、外部浏览器、备份与本机命令 |
| [extension](extension) · [本机接收程序](crates/library/src/browser.rs) | X 网页的书签确认、手动添加、浏览器暂存和单条入库 |
| [tests](tests) | URL 解析、桌面界面流程及离线导出回归 |

### 存储与隐私

- 数据在 Windows 的 `%LOCALAPPDATA%\org.glosscase.reader\glosscase.sqlite3` 或 macOS 的 `~/Library/Application Support/org.glosscase.reader/glosscase.sqlite3`。内容与笔记独立于订阅来源，两者以条目 ID 关联。备份含正文、讨论和订阅地址，普通 SQLite 文件未加密。
- 迁移到另一台机器时，用应用内备份生成新文件。目标端先退出 GlossCase，使用全新空目录，将副本命名为 `glosscase.sqlite3`。通过 `GLOSSCASE_DATA_DIR` 选择该目录启动核对。不要让两台机器同时写同一个数据库，不要覆盖已有库或只复制运行中主文件。
- 粘贴阶段本地解析。联网补题名只请求所选链接，不发送完整对话。手动联网提取 X 帖子时使用 FxTwitter，服务可见帖子 ID。X 扩展通过页面读取所选内容，不联网补题名，不扫描浏览器收藏夹、Cookie 或历史书签。Savory 文件导入适配已验证常见 JSON 结构，具体扩展版本仍需真实导出样本核对。
- 文字抓取不执行来源页面脚本，不提供登录态和付费内容访问。网页、动态内容、PDF 或变更后的源格式可能无法完整提取。图片、PDF 页级定位和自动双语翻译不在此版范围。

命令行工具与桌面版共用本地文库。可执行 `glosscase-cli list queue`、`glosscase-cli save URL` 或 `glosscase-cli check-due`。最后一个命令单次检查到期订阅后退出。
