# 小飞车 micro:bit 课程

线上：https://juanjin.icu/microbit/

| 位置 | 内容 |
| --- | --- |
| `index.html` | 课程总目录 |
| `01-点亮笑脸.html` … `03-遥控开走.html`、`进阶/` | 入门三课和改装课 |
| `公共/`、`范例/`、`小飞车从0到1.html` | 共用页面、课上截图、整车拆装 |
| `程序/` | 每课的 `.hex` 程序 |
| `前轮转向/` | 单独一门课，线上在 `/microbit/前轮转向/` |
| `car-pxt/` | 小飞车模拟器，线上在 `/microbit/car/` |
| `panel/`、`embed/` | 旧的小飞车课桌，课程页已改用模拟器 |

课程页里「小飞车模拟器」链到 `car/lesson.html?hex=<程序>`，打开就装上那一课的程序；「下载 X.hex」仍是下载，拖进 MICROBIT 磁盘给真车用。`car/` 是部署时放进去的 `car-pxt` 构建结果，仓库里没有，本地构建方法见下。

## MakeCode 小飞车模拟器（car-pxt）

`car-pxt/` 是原生 MakeCode（pxt-microbit 9.1.3）加小飞车部件的模拟器：轮子、超声波、光线、摇杆、颜色卡、灰度、HuskyLens、车灯、舵机、手柄、蓝牙和 WiFi 遥控。课程程序用本仓库的 `程序/`。

```bash
cd car-pxt
npm ci --ignore-scripts --legacy-peer-deps
node build.mjs
node serve.mjs
```

浏览器打开 http://127.0.0.1:3242/microbit/car/lesson.html ，点「我的项目」选课。详见 [car-pxt/README.md](car-pxt/README.md)。

## 面板（旧的小飞车课桌）

MakeCode 继续写程序、编译、下载。这个仓库里的面板用来看见轮子转动、超声波厘米数和传感器数字。

## 怎么打开

不要直接双击 HTML。先在本仓库根目录启动本地服务：

```bash
python3 -m http.server 8765
```

浏览器打开：

http://127.0.0.1:8765/panel/

然后点「驱动电机」「摇杆开车」或「超声波避障」。也可以把 MakeCode 下载的 `.hex` 选进面板。

更细的用法见 [panel/README.md](panel/README.md)。

第一版不做 HuskyLens、舵机、蓝牙、无线电和摄像头。这些在 `car-pxt` 模拟器里有。
