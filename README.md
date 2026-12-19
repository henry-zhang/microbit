# 小飞车面板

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

第一版不做 HuskyLens、舵机、蓝牙、无线电和摄像头。没有部署到任何网站。
