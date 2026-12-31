# 在 X 上把文章加入 GlossCase 待读

在电脑浏览器里收藏一条帖子，等 X 的书签变为已选中，页面下方会提示「已加入待读清单」。也可以点帖子旁的纸袋加号，只存入本机。两种操作都不要求 GlossCase 窗口开着。

## 首次连接

1. 先把整个 Windows 便携文件夹或 Mac 的 GlossCase.app 放在固定位置。打开 GlossCase，点左下角「本地资料库 → X 浏览器扩展」。
2. 选正在用的 Chrome 或 Edge，点「准备本机连接」。看到「本机连接已准备」后，复制窗口里显示的扩展文件夹路径。
3. 在浏览器地址栏输入 `chrome://extensions` 或 `edge://extensions`。开启「开发者模式」，点「加载已解压的扩展程序」，选择刚刚复制的 **GlossCase-X** 整个文件夹。具体按钮见 [Chrome 的加载说明](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) 和 [Edge 的加载说明](https://learn.microsoft.com/en-us/microsoft-edge/extensions/getting-started/extension-sideloading)。
4. 刷新原先打开的 X 网页。点浏览器扩展菜单里的「GlossCase · X 待读」，检查右上角是否显示「已连接本机」。把它固定在工具栏，能更方便地单独保存或重试。

桌面端的「本机连接已准备」表示接收程序和扩展文件已就位。每个要使用的浏览器个人资料仍需单独加载一次。Windows 的扩展目录为 `%LOCALAPPDATA%\org.glosscase.reader\browser\GlossCase-X`。macOS 的目录为 `~/Library/Application Support/org.glosscase.reader/browser/GlossCase-X`，也可以在选择目录时按 ⌘⇧G 粘贴路径。

## 日常使用

| 想做什么 | 操作与结果 |
| --- | --- |
| 同时加入 X 书签和待读 | 在已加载扩展的 X 网页中点击原生书签。扩展等页面确认选中后才尝试写入。 |
| 只加入待读 | 点帖子的纸袋加号，或打开文章详情，再点工具栏里的「加入待读」。可关闭「同步新加的 X 书签」。 |
| 补收旧书签 | 到 X 的书签列表，逐条点想保留的帖子旁的纸袋。翻阅列表不会批量导入。 |
| 保存长文 | 先展开正文再点纸袋。折叠或仅有预览时先收链接和可见摘要。再次保存同一链接可补充缺失的正文。 |
| 取消 X 书签 | GlossCase 中的文章、文件夹、进度、星标和笔记都保留。 |
| 再次收藏 | 同一帖子 ID 只保留一条。仅存文库的内容会加入待读，已读内容保留归档，回收站中的内容仍需手动恢复。 |
| 手机或其他设备上的书签 | 不会自动收进这台电脑。可在电脑上打开对应帖子后单独保存。 |

扩展保存能从当前页面识别的作者、标题、原链接、可见摘要及可提取的纯文本。看不到标题或正文时，先保留链接。正文超过 5 万个字符时只留摘要和链接。图片、视频、引用帖和评论不会单独下载，正文中的 GitHub 链接也不会拆成其他待读条目。X 文章独立链接与分享它的帖子可能拥有不同的 ID。

## 排错与停用

- **没看到纸袋**。先刷新 X 标签页，确认当前浏览器个人资料已启用扩展，并允许它在 X 上运行。X 页面结构可能变化。如果书签按钮未出现、点击后很快离开页面或没有看到 GlossCase 提示，打开该帖详情，再用工具栏加入待读。
- **未连接**。检查桌面端是否选对浏览器。移动过便携版、更新了版本或从另一个副本启动时，在要使用的位置点「更新本机连接」。回浏览器的扩展管理页，点 GlossCase 的刷新按钮，再刷新 X 页。点扩展右上角的连接状态可重新检查。
- **待同步**。接收程序暂时不可用时，扩展在当前浏览器的本地存储中保留最多 24 条，图标显示数量。修复连接后点「重新同步」，浏览器下次启动时也会重试。满 24 条后，新内容不会覆盖之前的暂存条目。先处理队列，再手动添加未收下的内容。
- **停用**。只停自动同步可关掉弹窗里的开关。如需移除扩展，先同步或清空未送达的内容，再从浏览器移除扩展。在桌面端选对应浏览器，点「断开本机连接 → 确认断开」。这会影响该浏览器在本机当前系统用户下的所有个人资料。已经保存的条目和共享的扩展文件夹会保留。

## 数据和权限

扩展仅在清单中列出的 X、Twitter 网页运行内容脚本，对用户的点击作出响应。它不调用 X 接口，不读取 Cookie，也不需要开发者密钥或云服务。浏览器的 `activeTab` 权限用于用户打开扩展时判断当前页是否为可保存的 X 链接。用户能在登录状态下看到的私密文字也可能被保存。SQLite 文库和浏览器内的暂存内容均按本机普通数据存放。

浏览器用 [Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) 按次启动 `glosscase-x`，通过标准输入输出传递一条消息。接收程序只接受此扩展 ID 的连接，支持连接检查和写入单条 X 内容。它不提供文库查询、删除或通用命令接口。桌面端只在打开期间检查本地变更标记，无需常驻服务或监听网络端口。

如需从命令行管理，使用与桌面版和接收程序在同一目录里的 `glosscase-cli extension status chrome`、`glosscase-cli extension install chrome` 或 `glosscase-cli extension remove chrome`。将 `chrome` 换成 `edge` 可管理 Edge。Windows 使用当前用户的 NativeMessagingHosts 注册项，macOS 在对应浏览器的用户目录中写入清单，详见 [Chrome 文档](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) 与 [Edge 文档](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/native-messaging)。设置了 `GLOSSCASE_DATA_DIR` 的独立测试文库禁止改动日常浏览器注册。
