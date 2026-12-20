# 小飞车原生 MakeCode 实验版

在此目录执行 `npm ci --ignore-scripts --legacy-peer-deps`，然后 `node build.mjs`。测试脚本另需 `npx playwright install chromium` 或本机 Chrome。
课程 HEX 从上一级的 `程序/`（公开仓库 henry-zhang/microbit）或 `deploy/portal/microbit/程序/`（juanjin.icu 仓库）读取；后者还按课程页 `index.html` 排「我的项目」，否则按 `course-projects.json` 的顺序。
使用 npm 预编译目标生成静态站点，不依赖本地 PXT 开发 API。
`node serve.mjs` 在 3242 端口启动预览，和线上 nginx 一样应答 `/api/gh/`。
打开 http://127.0.0.1:3242/microbit/car/lesson.html 测试避障，追加 `?motor` 测试单轮。
课程页上方有「首页、新建、导入、我的项目」。首页回到课程总目录 `/microbit/`（本地预览也会提供课程页）。我的项目列出本课程全部 HEX：课号、名称、文件名和大小，点一项就会装上。刷新课程页会重新导入示例；自己保存的作品在「我的项目」→「查看已保存的项目」，也可以下载 HEX。

构建先写到 `course-build-next`，完成后再替换 `course-build`，构建期间本地预览不会 404。
`node all-lessons.mjs [站点根 URL]` 逐课打开全部 HEX，任何 4xx/5xx、请求失败或模拟器未启动都算失败；`WORKERS=4` 可并行（本地预览默认逐课，即 1）。它用普通 Chrome 的 UA，因为线上 CDN 会限速 HeadlessChrome。
`node check.mjs` 在 Chrome 中验证真实课程、停止和下载。`node nav-test.mjs` 验证课程页入口。可追加不带末尾斜杠的站点根 URL 验证线上。
`node publish.mjs`（仅 juanjin.icu 仓库，发布到 CloudBase）试跑，确认发布后加 `--publish`。仅上传课程构建目录，保留远端其他文件。
线上 MakeCode 向本站 `/api/gh/` 解析课程扩展。构建把 `gh/` 里的扩展快照放进 `api/gh/`，服务器按 `nginx-api-gh.conf` 应答（装为 `/etc/nginx/snippets/makecode-gh-locations.conf`，在 juanjin.icu 的 server 里 include），不再访问 GitHub，也不受其每小时 60 次的限额。
每次 `node build.mjs` 先运行 `sync-gh.mjs`：用 git 直接从 GitHub 取扩展（不经 makecode.com，也不占 GitHub API 限额），未锁版本的按 MakeCode 的规则（最新 semver 标签，否则 HEAD）升到最新，写回 `gh/`；某个扩展超时（默认 30 秒，`CAR_GH_TIMEOUT_MS` 可调）或失败就沿用本地快照。`CAR_GH_OFFLINE=1` 跳过联网。
课程用到新扩展时运行 `node sync-gh.mjs 作者/仓库[#版本]` 加入快照；`all-lessons.mjs` 报 `/api/gh/` 404 就说明缺了哪个。
编辑器的中文界面文字在 `translations/zh-CN`，构建放到 `/microbit/car/translations/`，并把 PXT 的翻译地址和本机预览的接口地址改到本站；只有 `node fetch-translations.mjs` 刷新译文时才访问 makecode.com。构建同时关闭微软遥测。
下载向导、首页横幅等图片首次构建从 makecode.microbit.org 下载，之后用 `node_modules/.makecode-assets` 里的缓存。
`node deploy.mjs` 需要环境变量或上一级/本目录 `.env` 里的 `SSH_IP`、`SSH_USER`、`SSH_PASS`（`.env` 不进 Git），并装有 `sshpass`、`rsync`；它构建并试跑上传到 juanjin.icu，确认后加 `--publish` 上传并核对线上模拟器版本和扩展快照；`--no-build` 直接上传现有构建。
构建会带上 MakeCode 下载向导用的连接示意图，包括 `connect-microbit.gif`，以及首页横幅、站点图标、教程目录和教程卡片图片。

`prepare.mjs` 仅向本目录安装的 PXT micro:bit 9.1.3 模拟器追加硬件适配，重复运行不会重复追加。
不改课程 HEX 和扩展源码。模拟器只显示当前程序用到的部件：电机才出现轮子，超声波、摇杆、光线、电位器、红外同理。
导入或改积木时先显示「正在准备小飞车」，等当前程序真正启动后再露出对应部件。空白项目和没用到小飞车部件的程序仍显示默认主板。停止后轮子留在原处，速度显示为 0。
按课程 SuperBitV2 b45bfd5 的接口模拟：PCA9685 写入驱动 M1/M3；P9 回波为距离乘 58 微秒；
摇杆 P1P2、光线 P0、电位器 P4、红外 P5。光线旁的「天黑」「天亮」把读数设为 150 和 950。
颜色卡按 I2C 0x53 的原始读数模拟，五路灰度按 0x50 寄存器 0x1A 的位图模拟，HuskyLens 按 0x32 的协议帧应答 1 号色块。
P12 的 RGB 车灯和 PCA9685 S1 舵机角度显示在板子下方。GHBit 手柄用 P1P2、P8、P13–P16；无线车上程序可用「手柄发来」按钮收信号。
蓝牙课先点「连接」，再用 App 按钮发送命令；WiFi 摄像头课开机约 10 秒后再按遥控按钮。

适配 iPad Air：横屏在侧栏直接点按；竖屏 MakeCode 会把模拟器缩成小窗，只显示板子和轮子，点全屏后操作。
`node test.mjs` 之外，iPad 用 WebKit 和触控以 820×1180、1180×820 两种尺寸验证过点按与按住。

`npm test` 使用仓库的 Playwright 和本机 Chrome，以模拟的 PXT 对象验证接口。
完整验收还需在原生编辑器检查：避障课 10 cm 时双轮 100，9 cm 时左 100 右 0，
B 键停车；电机课修改速度后重新运行；停止后轮子不再动；下载 HEX 并在架空真车核对。
