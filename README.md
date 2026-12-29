# HLocation

在 Windows 地图上选择坐标，通过 USB 为自己的 iPhone 发送开发测试用的位置模拟请求。支持拖动地图、滚轮缩放、单击选点和拖动图钉。没有接手机时也能看地图、搜索地名和预览坐标。

[下载 1.0.5 Windows x64 安装包](https://github.com/HeGuanhao/HLocation/releases/download/v1.0.5-beta.1/HLocation-1.0.5-x64.msi) · [预发布说明与校验文件](https://github.com/HeGuanhao/HLocation/releases/tag/v1.0.5-beta.1)

**1.0.5 测试版** 使用详细街道图，国内底图支持第 19 级原始地图。点搜索框可快速预览武汉核心商圈，也可以输入“武汉大悦城”“光谷创新天地”或已收录的餐馆名称。点紫色商圈标签或搜索结果只会预览，按“应用所选位置”才会发送。

**1.0.4 源码版** 修复安装进度页中文裁切，默认将 HLocation 添加到当前用户的开始菜单。首次从旧版升级时会提供这个选项，取消勾选后，后续修复和升级会保留选择。升级前请先恢复真实定位并关闭程序。桌面快捷方式和开机启动仍可独立设置。

**1.0.3 测试版** 包含武汉街道图、精细选点和断线恢复保护。已验证 Windows 安装流程、桌面地图和模拟设备上的连接逻辑。尚未在 iOS 27.2.1 真机上验证。应用可能拒绝、缓存或忽略模拟位置。“已发送”只代表开发服务的请求已完成，请在手机上检查结果。

![HLocation 在 Windows 上显示地图和连接引导](docs/map.png)

## 首次使用

1. 在 Windows 10 / 11 x64 上运行 MSI 安装包。保留开始菜单选项，安装后按 Windows 键输入 `HLocation` 即可找到应用。若旧版只创建了桌面图标，可以将其复制到 Win + R 打开的 `shell:programs` 文件夹。安装包未做代码签名，使用前请核对 SHA-256。无需另外安装 Python。
2. 启动程序，点左上区域的 **使用指南**。如果缺少 Apple 手机支持，点 **安装 Apple 设备**，在 [Microsoft Store](https://apps.microsoft.com/detail/9np83lwlpz9k) 完成安装并打开一次。没有应用商店时，程序提供 [Apple 官方 Windows 版 iTunes](https://www.apple.com/itunes/) 下载入口。它包含完整 iTunes 和设备支持组件。已能识别 iPhone 时无需重复安装。若没有 WebView2 运行时，请按启动提示安装 [Microsoft Evergreen 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。
3. 用支持数据传输的 USB 线连接一台 iPhone，保持解锁。点 **请求信任**，在手机上点 **信任** 并输入锁屏密码。只在自己控制的电脑上操作。详见 [Apple 的信任提示说明](https://support.apple.com/zh-cn/109054)。
4. 打开 iPhone 的 **设置 → 隐私与安全 → 开发者模式**。找不到时先点程序的 **显示开发者选项**，然后重新打开设置。了解安全提示后自行决定是否开启。重启后还要解锁、确认开启，再回到电脑重新检测。详见 [Apple 开发者模式说明](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device)。
5. 等待 **已就绪**。拖动平移、滚轮缩放或双击放大。默认单击地图、拖动图钉松手都会发送位置。关闭 **单击地图立即改定位** 后，点 **应用所选位置** 才会发送。地名搜索、坐标输入和方向微调始终先预览。选点后点 **精细选点** 可查看半径 50 米的参考圈，每步可平移 5、10、25 或 50 米。默认显示四位小数，可切换六位。发送使用内部计算值，显示精度不代表真机定位精度。
6. 打开手机地图，点定位箭头核对蓝点。用完先点 **恢复真实定位**，在手机上核实后再拔线。拔线后电脑无法向手机发指令，不能保证立即恢复。若 1.0.3 模拟期间意外断开，请用同一台电脑和 Windows 账户运行本程序，单独接回原机并解锁。程序会尝试清除模拟，再请你确认真实位置。若仍异常，请手动恢复，必要时重启手机并复核。旧版升级前请先清除模拟，旧版没有断线记录。无需继续测试时可关闭开发者模式。

![分步引导示例](docs/guide.png)

## 适用范围和隐私

- 面向支持相关开发服务的 iPhone，程序设置的最低版本为 iOS 17.4。请在使用期间保持 USB 连接。连接故障可参阅 [Apple 故障排查](https://support.apple.com/zh-cn/108643)。
- 默认打开武汉的高德底图。手动输入按 **经度，纬度** 排列。中国大陆的高德、腾讯坐标请选择 GCJ-02 近似转换。GPS 原始坐标请选择 WGS-84。百度 BD-09 不适用。
- 定位会影响其他使用系统位置的应用。导航、叫车、配送或位置共享前务必恢复并核实。工具仅供有授权的开发和测试，不提供规避第三方检测功能，请遵守适用规则。
- 设备控制由桌面端和本机子进程完成，无需登录 HLocation，不开局域网控制端口。程序不保存选点历史。本机 `%LOCALAPPDATA%\HLocation\Recovery` 保存待清除设备的标识摘要，不含原始序列号、名称和位置。清除指令发出后移除标记。Apple 和开发工具会在本机管理配对记录。卸载不会移除 Apple 驱动、信任记录或 WebView2 缓存。
- 国内在线底图来自[高德地图](https://www.amap.com/)，全球底图与武汉地标数据来自 [OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)。武汉地标索引可离线搜索，覆盖范围与底图不同，店铺可能变动。地图请求会显示浏览区域和网络地址。在全球地图手动搜索地名时会将关键词发给 [Nominatim](https://nominatim.openstreetmap.org/)。请勿输入敏感信息。在线服务不可用时仍可手动输入坐标。

## 构建与测试

使用 Windows x64、PowerShell 7、带启动器的 Python 3.12 x64、.NET Framework 4.8、Visual Studio C++ x64 工具链、Windows SDK 和 WiX 4.0.6（含同版本 WixToolset.UI.wixext）。如 WiX 未加入 PATH，可通过环境变量 `HLOCATION_WIX` 和 `HLOCATION_WIX_UI` 分别指定 wix.exe 和扩展 DLL 的绝对路径。

```powershell
py -3.12 -m unittest discover -s tests
node --test tests\coordinates.test.js
.\build.ps1
.\tests\installer.ps1
.\tests\desktop.ps1
```

构建脚本校验下载的嵌入式 Python、WebView2 SDK 和已锁定的 Python 包，输出到 `output`。仅测试坐标解析需要 Node.js。可在没有安装 HLocation 的测试机上执行 `tests\msi.ps1`，它会在临时目录进行真实安装、修复和卸载。提交故障反馈前请移除手机标识、精确位置与配对信息。

## 许可

项目采用 [GPL-3.0-or-later](LICENSE)。安装程序界面改编自同作者的 HShell。设备连接使用 [pymobiledevice3](https://github.com/doronz88/pymobiledevice3)，地图使用 [Leaflet](https://leafletjs.com/)。相关依赖保留各自许可，见 [NOTICE.txt](NOTICE.txt)。本项目与 Apple、Microsoft 和第三方应用提供方无隶属或合作关系。
