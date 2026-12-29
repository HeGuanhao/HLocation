const lessons = [
  ['安装驱动','在 Windows 上准备 Apple 设备支持',['打开商店','Apple 设备','安装并打开'],[
    '点主界面的“安装 Apple 设备”，或在 Microsoft Store 搜索“Apple 设备”（Apple Devices），确认发布者是 Apple Inc.。',
    '点“获取”或“安装”，按 Windows 提示确认。完成后先打开一次“Apple 设备”，再回到 HLocation 点“重新检测”。',
    '没有商店的 LTSC 电脑可以点“下载 iTunes”，从 Apple 官网下载 iTunes64Setup.exe（约 193 MB）。核对发布者是 Apple，运行安装向导并按提示确认。它会安装完整 iTunes 和手机支持组件。能识别手机的电脑无须重复安装。'
  ],'HLocation 已内置定位所需的 Python 环境。Apple 驱动由官方安装程序管理。',['https://support.apple.com/zh-cn/118290','Apple 官方下载说明']],
  ['连接手机','用数据线连接一台 iPhone',['解锁 iPhone','USB 接入电脑','检查连接'],[
    '用支持数据传输的 USB-C 线直接连接电脑和 iPhone。部分充电线只能充电，建议优先用手机随附的数据线。',
    '解锁手机并保持屏幕亮起。如果手机询问是否允许连接配件，确认是自己的电脑后允许连接。',
    '打开“Apple 设备”，确认侧栏有这台手机。若没有，请换线或换 USB 口，先拔掉其他 iPhone 和 iPad，再点“重新检测”。'
  ],'首次连接可能需要数秒。使用期间请保持数据线连接。',['https://support.apple.com/zh-cn/108643','电脑无法识别 iPhone 时的处理方法']],
  ['信任电脑','在 iPhone 上授权这台电脑',['请求信任','手机点“信任”','输入锁屏密码'],[
    '确保电脑归你控制。点 HLocation 的“请求信任”，或在“Apple 设备”侧栏选中手机并按提示点“信任”。',
    '查看 iPhone 屏幕。出现“要信任此电脑吗？”时点“信任”，只在手机上输入锁屏密码。HLocation 不需要你的密码或 Apple 账户。',
    '等待左侧状态更新。没有弹窗时先解锁、重插数据线并重新检测。之前已信任的电脑可能直接跳过此步。'
  ],'若误点了“不信任”，请先重连。最后才考虑在“设置 → 通用 → 传输或还原 iPhone → 还原”中还原位置与隐私，这会重置其他信任及 App 隐私授权。',['https://support.apple.com/zh-cn/109054','了解信任权限和撤销方法']],
  ['开发者模式','显示并开启开发者模式',['设置','隐私与安全','开发者模式'],[
    '先完成信任。在 iPhone 上打开“设置 → 隐私与安全”，向下滑到安全相关选项，找到“开发者模式”。',
    '看不到开关时，在 HLocation 点“显示开发者选项”，再退出并重新打开手机设置。此按钮只请求显示开关，不会自动开启。',
    '了解提示后打开开关。系统会说明此模式会降低设备安全性。保存未完成的工作，再点“重新启动”。'
  ],'只在需要测试时开启。如果是受管理的设备且此项被禁用，请咨询设备管理员。',['https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device','Apple 开发者模式说明']],
  ['重启与确认','重启后还需要确认一次',['解锁','确认开启','重新检测'],[
    '等待手机重启，期间状态暂时显示未连接是正常现象。重启后先在 iPhone 上输入锁屏密码。',
    '看到“打开开发者模式？”时点“打开”或“启用”，按提示再次输入锁屏密码。如果取消，需返回上一步重新开启。',
    '重新连接数据线并保持解锁，必要时再次信任。回到 HLocation 点“重新检测”，看到“已就绪”后再进行模拟。'
  ],'版本和语言可能导致菜单文字略有不同。没有确认提示时，先检查开关是否已开启。'],
  ['地图选点','用鼠标设置想去的位置',['拖动平移','滚轮缩放','单击设定'],[
    '按住鼠标左键拖动地图，滚轮或右下角加减按钮缩放，双击放大。默认高德地图打开武汉，支持城市跳转和高德坐标。全球地图可搜索地名。',
    '就绪后默认单击地图发送坐标，拖动图钉松开也会发送。搜索和输入坐标只做预览。关掉“单击地图立即改定位”后，需点“应用所选位置”。',
    '从高德粘贴坐标请选择 GCJ-02，按经度、纬度顺序输入。默认显示四位小数，点击“显示六位”可展开，发送时保留计算精度。',
    '选点后点“精细选点”放大。虚线圈半径 50 米，仅供参考。选好每步距离，点击方向按钮微调，再点“应用所选位置”。'
  ],'定位可能影响多款 App。导航、叫车、点餐配送或共享实时位置前请恢复真实定位。'],
  ['验证与恢复','核实效果并安全结束',['核对蓝点','恢复真实定位','再拔数据线'],[
    '看到“已发送”后，打开 iPhone 自带地图，点定位箭头看蓝点。必要时在“设置 → 隐私与安全 → 定位服务”允许地图使用位置。',
    '再打开要测试的应用，查看应用内定位结果。应用可能缓存旧位置、识别模拟来源或采用其他信号，电脑无法保证它采用坐标。',
    '拔线后电脑无法再向手机发送指令。请先恢复并核对蓝点再拔线。若意外中断，请用同一台电脑、同一 Windows 账户打开本程序并接回原手机，解锁后程序会尝试清除模拟。仍异常时请重启手机并再次核实。'
  ],'不再测试时可关闭“开发者模式”并按手机提示重启。卸载程序不会撤销手机对电脑的信任。'],
  ['常见问题','定位不变或地图空白',['检查设备','核实坐标','重新连接'],[
    '如果一直未就绪，依次检查“Apple 设备”能否看到手机、信任状态、开发者模式和重启确认。退出其他正在调试这台手机的工具。',
    '底图空白时检查网络后点“重新加载”。地址搜索没有结果时可改用较短的地名、常用城市或手动输入坐标。地图取点依赖在线底图。',
    '若蓝点一直未移动，请点“恢复真实定位”并重新检测。iOS 27.2.1 的实际兼容性需真机确认。请记录提示中的错误名，勿分享设备序列号或密码。'
  ],'本程序不修改 App，不处理第三方平台的风控。系统收到模拟请求与应用采用该位置是两件事。'],
  ['数据与隐私','哪些数据会离开本机',['本机控制','在线地图','按需搜索'],[
    '电脑通过 USB 与手机通信。模拟期间，本机 HLocation\\Recovery 中保留设备标识的摘要用于断线恢复，不写入坐标或明文序列号。清除指令发出后删除对应标记。',
    '底图由高德地图或 OpenStreetMap 提供，服务能看到网络地址和浏览区域。仅在全球地图下手动搜索地名时，才向 Nominatim 发送该搜索词。请勿输入隐私信息。',
    'WebView2 的地图缓存保存在当前用户的本地应用数据目录 HLocation\\MapCache。卸载不会删除这些缓存、Apple 组件或配对记录。'
  ],'地图基于 Leaflet 和 OpenStreetMap 贡献者的数据。第三方组件说明见安装目录中的 NOTICE.txt。',['https://www.openstreetmap.org/copyright','OpenStreetMap 许可与署名']]
];

let page = 0;
function showGuide(index) {
  page = index;
  const [label, title, flow, steps, note, url] = lessons[page];
  const el = id => document.getElementById(id);
  el('nav').innerHTML = lessons.map(([name], i) =>
    '<button class="' + (i === page ? 'current' : '') + '"><em>0' + (i + 1) + '</em>' + name + '</button>').join('');
  [...el('nav').children].forEach((button, i) => button.onclick = () => showGuide(i));
  el('chapter').textContent = title;
  el('lesson').innerHTML = '<div class="diagram"><strong>'+flow.join('</strong> → <strong>')+'</strong></div>'+
    '<ol><li>'+steps.join('</li><li>')+'</li></ol><p>'+note+'</p>'+
    (url ? '<a target="_blank" rel="noopener" href="'+url[0]+'">'+url[1]+' ↗</a>' : '');
  el('prev').disabled = !page;
  el('prev').onclick = () => showGuide(page - 1);
  el('next').textContent = page === lessons.length - 1 ? '完成' : '下一步';
  el('next').onclick = () => page === lessons.length - 1 ? el('manual').close() : showGuide(page + 1);
  el('close').onclick = () => el('manual').close();
  if (!el('manual').open) el('manual').showModal();
  el('manual').scrollTop = 0;
}
