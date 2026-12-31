# GlossCase

GlossCase 是一款本地优先的桌面阅读器。把 X 书签、技术博客、论文和 AI 对话收进同一份待读清单，读完后将原文、讨论和自己的批注一起导出。

[从源码运行](#从源码运行) · [使用指南](docs/quickstart.md) · [连接 X 扩展](docs/x-extension.md) · [文件夹预览](docs/screens/folders.png)

![GlossCase 阅读工作区，左侧是文件夹和待读清单，右侧是文章与笔记](docs/screens/library.png)

## 收进待读

- 粘贴一段 **AI 对话**，挑出想读的链接，或把整段对话存成一条记录。也可以直接粘贴文章链接、arXiv 编号或 DOI。
- 在 Chrome 或 Edge 中启用扩展后，新加的 **X 书签** 会自动进入待读清单。只想存到本机，点帖子旁的纸袋加号即可。两种方式都无需打开桌面版。
- 订阅 **RSS 或 Atom**，设置关注词。「今日精选」从最近 24 小时的更新中选出最多 5 篇，由你决定哪些加入待读。退订后，文章和笔记仍留在文库里。

## 在原文旁做笔记

选中一段原文，点「复制共读问题」，粘贴到常用的 AI 工具。讨论后回到原文，点「写批注」，把回答放进「AI 讨论」，把自己的判断写进「我的笔记」。

导出的 **HTML** 文件可以离线阅读。把鼠标移到高亮处，就能看到对应的批注。要继续编辑，可以导出为 **Markdown**。

## 从源码运行

准备 Node.js 22.18+、npm 和稳定版 Rust。Windows 还需 C++ 工具链和 WebView2，macOS 需要 Xcode 命令行工具。

在仓库根目录运行以下命令，启动桌面版。

```sh
npm ci
npm run desktop
```

打包脚本会将压缩包写入 `out/`。

- **Windows x64**　`pwsh -File scripts/build-windows.ps1`
- **macOS**　`bash scripts/build-macos.command`（尚未在 Mac 上验证）

## 数据与隐私

文库和备份保存在本机，默认不加密，也不会自动跨设备同步。GlossCase 不调用云端 AI。联网补全标题时只请求选中的链接，手动提取 X 正文时会将帖子 ID 发给 FxTwitter。

[测试指南](docs/verification.md) · [设计规范](DESIGN.md)
