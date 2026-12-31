# 验证指南

在仓库根目录运行以下命令。先安装 [README](../README.md) 所列工具链。

```sh
npm ci
npm test
cargo test --release --locked -p glosscase-core
cargo build --release --locked -p glosscase-core --bins
npm run build
npm run test:ui
```

## 界面

[测试环境](../tests/fixture.ts) 用临时目录启动 Rust CLI，配合真实 SQLite 文库。文件选择、备份与打开原文等系统操作由测试接口代替。不要将个人数据库、笔记、导入样本或浏览器配置复制到项目中。

- [待读与星标](../tests/queue.spec.ts) 覆盖整段对话的保存、GitHub 链接过滤、归档保留与拖放入队。
- [界面与布局](../tests/layout.spec.ts) 检查拖动、取消、窗口缩放和阅读定位。
- [扩展设置](../tests/x-settings.spec.ts) 验证 Chrome 与 Edge 的设置界面，区分本机连接准备与浏览器加载。

切换到 WebKit 时，先安装对应的 Playwright 浏览器，再设置 `GLOSSCASE_BROWSER=webkit`。该测试用于跨浏览器检查桌面界面。macOS 的应用打包与本机连接仍需在 Mac 上验证。

## X 到待读

在 Windows 上运行 `npm run test:extension`。需要 Playwright Chromium 或通过 `GLOSSCASE_EXTENSION_CHROME` 指定 Chrome for Testing。接收程序默认从 `target/release` 加载。

[扩展集成测试](../tests/x-browser.mjs) 使用独立浏览器配置、本地模拟网页和临时注册项，覆盖书签确认、手动加入、重复收录、暂存和重启重试。测试不需要 X 账号。线上页面结构可能变化，真实站点行为应单独检查。

交付前还可以在独立文库中写一条未保存的批注，再收录文章。检查清单自动更新、原文位置和草稿保留，并确认笔记归到最初选择的条目。
