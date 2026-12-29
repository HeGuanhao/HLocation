'use strict';
const $ = id => document.getElementById(id);
const icons = {
  book:'M12 6C8 3 5 4 2 5v14c3-1 6-2 10 1 4-3 7-2 10-1V5c-3-1-6-2-10 1v14',
  phone:'M8 2h8q3 0 3 3v14q0 3-3 3H8q-3 0-3-3V5q0-3 3-3 M10 18h4',
  pin:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  edit:'m4 15 12-12q1-1 2 0l3 3q1 1 0 2L9 20l-6 1z M14 5l5 5',
  refresh:'M20 5v5h-5 M20 10a8 8 0 1 0 0 5',right:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',
  send:'M3 11 21 3l-8 18-2-8-8-2z M11 13l10-10',undo:'M4 10h10a6 6 0 0 1 0 12h-4 M9 5l-5 5 5 5',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
  city:'M2 21h20 M5 21V4l10-2v19 M15 8h5v13 M9 7h2 M9 11h2 M9 15h2',
  plus:'M5 12h14 M12 5v14',minus:'M5 12h14',x:'M6 6l12 12M6 18 18 6',
  focus:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 2v4 M12 18v4 M2 12h4 M18 12h4 M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0'
};
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[el.dataset.icon]+'"/></svg>');

const bridge = window.chrome?.webview;
let phone = {state:bridge?'checking':'offline'}, selected, pin, sentPin, clickTimer, toastTimer;
const guide = {
  checking:[0,'正在检测','正在检查运行环境','请保持手机解锁，稍候。'],
  driver:[0,'未连接 Apple 服务','先准备 Apple 设备组件','打开商店，安装并启动一次“Apple 设备”。已安装时请检查服务是否在运行。','安装 Apple 设备','driver'],
  classic:[0,'未连接 Apple 服务','此电脑未检测到应用商店','从 Apple 下载 64 位 iTunes 安装包，运行并完成安装，然后重新连接手机。已安装时先检查 Apple 服务。','下载 iTunes','itunes'],
  usb:[1,'等待 USB 连接','请连接 iPhone','使用能传输数据的 USB-C 线连接电脑，解锁手机，保持屏幕亮起。','检测连接','check'],
  multiple:[1,'发现多台设备','只保留目标 iPhone','断开其他 Apple 设备后重新检测。','重新检测','check'],
  locked:[1,'无法读取设备','请解锁 iPhone','确保手机已解锁，数据线连接稳定。','重新检测','check'],
  unsupported:[1,'设备不适用','需要支持的 iPhone','本版面向 iOS 17.4 及以上的 iPhone，实际支持取决于系统版本。','重新检测','check'],
  trust:[2,'尚未配对','在手机上信任这台电脑','点“请求信任”，再到 iPhone 点“信任”并输入锁屏密码。只信任自己的电脑。','请求信任','pair'],
  developer:[3,'未开开发者模式','在手机上开启开发者模式','设置 → 隐私与安全 → 开发者模式。开启后重启，解锁并再次确认。找不到开关请点下方按钮。','显示开发者选项','reveal'],
  ready:[5,'已就绪 · USB','可以选择位置了','请保持 USB 连接，发送后到手机地图核对蓝点。'],
  interrupted:[6,'位置状态未知','请检查手机连接','定位会话中断，重新检测后请优先恢复真实定位。','重新检测','check'],
  offline:[0,'设备服务未运行','仅可预览地图','请从已安装的 HLocation 桌面程序打开。']
};
const messages={pair:'请在 iPhone 上点“信任”…',check:'正在检测设备…',set:'正在发送位置…',clear:'正在恢复真实定位…',recover:'正在清除上次中断的定位…',reveal:'正在请求显示开关…'};
let domestic=true,tiles,digits=4,rangeRing;
const map = L.map('map',{zoomControl:false,minZoom:3,maxZoom:20,worldCopyJump:true,scrollWheelZoom:true,
  zoomSnap:1,wheelPxPerZoomLevel:80,attributionControl:true}).setView(cities['武汉'],12);
let goodTiles = 0, badTiles = 0;
function switchMap(){
  clearTimeout(clickTimer);
  const c=map.getCenter().wrap(),center=fromMap(c.lat,c.lng,domestic);
  if(tiles)tiles.remove();
  domestic=$('source').value==='cn';
  $('tilesError').hidden=true;
  $('query').placeholder=domestic?'搜索武汉商圈、餐馆、城市或坐标':'搜索城市、地标或地址';
  if(!$('pair').value)$('crs').value=domestic?'gcj':'gps';
  $('results').hidden=true;$('query').value='';
  map.setView(toMap(center,domestic),map.getZoom(),{animate:false});
  const layer=Wuhan.mapTiles(domestic);
  const credit='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap 贡献者</a>';
  layer.options.attribution=domestic?'© 高德地图 · GCJ-02 ｜ 武汉地标 '+credit:credit;
  tiles=layer;
  layer.on('loading',()=>goodTiles=badTiles=0);
  layer.on('tileload',()=>{if(tiles===layer){goodTiles++;$('tilesError').hidden=true;}});
  layer.on('tileerror',()=>{if(tiles===layer && ++badTiles>=3 && !goodTiles)$('tilesError').hidden=false;});
  layer.addTo(map);
  updateDistricts();
  if(pin)pin.setLatLng(toMap(selected.coords,domestic));
  render();
}
L.control.scale({imperial:false}).addTo(map);
new ResizeObserver(()=>map.invalidateSize()).observe($('map'));
$('reload').onclick = ()=>{ $('tilesError').hidden=true; tiles.redraw(); };
$('plus').onclick = ()=>map.zoomIn();
$('minus').onclick = ()=>map.zoomOut();
$('locate').onclick = ()=>{ if(selected) map.setView(toMap(selected.coords,domestic), Math.max(16,map.getZoom())); else map.setView(domestic?cities['武汉']:gps(114.3055,30.5928),12); };
const markerIcon = L.divIcon({className:'marker',iconSize:[34,42],iconAnchor:[17,42],
  html:'<svg class="pin" viewBox="0 0 34 42"><path fill="#096c5e" stroke="white" stroke-width="2.4" d="M17 40C13 33 2 26 2 17a15 15 0 0 1 30 0c0 9-11 16-15 23Z"/><circle fill="#fff" cx="17" cy="17" r="6"/></svg>'});
function notify(text) {
  clearTimeout(toastTimer);
  $('toast').textContent=text; $('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,3500);
}
const fmt=coords=>formatPoint(coords,digits);
function showRange(){
  if(rangeRing){rangeRing.remove();rangeRing=null;}
  if(selected && map.getZoom()>=17){
    rangeRing=L.circle(toMap(selected.coords,domestic),{radius:50,interactive:false,
      weight:1.5,color:'#07594e',dashArray:'5 5',fillOpacity:0.06}).addTo(map);
  }
}
map.on('zoomend',showRange);
const ready=()=>phone.state==='ready' && !!bridge;
const blocked=()=>phone.review || (phone.pending && !phone.active);
const direct=()=>ready() && $('direct').checked && !phone.busy && !blocked();
function render(){
  const [step,status,title,hint,action] = guide[phone.state] || guide.offline;
  document.body.classList.toggle('ready',ready());
  document.body.classList.toggle('direct',direct());
  $('model').textContent = phone.name || (phone.state==='checking'?'正在检测设备':'尚未连接 iPhone');
  $('state').textContent = (phone.version?'iOS '+phone.version+' · ':'')+(messages[phone.busy] || status);
  $('check').disabled=!bridge || !!phone.busy || phone.state==='offline';
  $('steps').innerHTML=['驱动','连接','信任','开发者'].map((name,i)=>
    '<button class="'+(step>i?'done':step===i?'now':'')+'">'+(step>i?'✓ ':'')+name+'</button>').join('');
  [...$('steps').children].forEach((button,i)=>button.onclick=()=>showGuide(i));
  $('head').textContent=title; $('hint').textContent=hint;
  $('fix').hidden = !action; $('fix').textContent=action || ''; $('fix').disabled=!!phone.busy;
  $('altDriver').hidden=!['driver','classic'].includes(phone.state);
  $('altDriver').textContent=phone.state==='classic'?'也可以查看 Apple 设备商店页面 ↗':'没有应用商店？下载 Apple 官方 iTunes ↗';
  $('note').textContent=phone.note || '';
  $('note').hidden=!phone.note || ['driver','classic'].includes(phone.state);
  $('note').classList.toggle('ok',ready()&&!phone.pending);
  $('pending').hidden=!blocked();
  $('pending').textContent=phone.review?'确认真实位置前已暂停发送。若位置仍异常，请再点“恢复真实定位”或重启手机。':
    phone.other?'当前手机与中断的设备不符。请接回原手机。':
    phone.busy==='recover'?'正在尝试恢复真实定位，请勿拔线。':
    '上次模拟尚未清除。请在本机接回原手机并解锁，程序会尝试恢复。';
  $('verified').hidden=!phone.review;
  $('verified').disabled=!!phone.busy;
  $('apply').disabled=!ready() || !selected || !!phone.busy || blocked();
  $('apply').querySelector('span').textContent=phone.busy==='set'?messages.set:'应用所选位置';
  $('clear').disabled=!ready() || !!phone.busy || !!phone.other;
  $('modeText').textContent=blocked()?'暂停发送 · 请先核实真实定位':direct()?'单击地图即可改定位':ready()?(messages[phone.busy]||'预览选点 · 手动应用'):'地图预览 · 连接就绪后可应用';
  $('modeHint').textContent=$('direct').checked?'手机就绪后，单击或拖动图钉松手即发送。平移和缩放不会改定位。':'选点只会预览。确认位置后，点下方按钮发送到 iPhone。';
  $('place').textContent=selected?.name || '在地图上选择位置';
  $('coords').textContent=selected?'GPS   '+fmt(selected.coords):'点击地图，或输入想去的坐标';
  $('mapCoords').hidden=!selected || !domestic;
  if(selected)$('mapCoords').textContent='高德  '+fmt(toMap(selected.coords,true));
  $('precision').hidden=$('fine').hidden=!selected;
  $('precision').textContent=digits===4?'显示六位':'显示四位';
  $('accuracy').hidden=!selected?.coarse;
  $('accuracy').textContent='输入不足四位小数，可能偏离目标。请放大地图，拖动图钉核对。';
  showRange();
  $('active').hidden=!phone.active;
  if (sentPin) { sentPin.remove(); sentPin=null; }
  if(phone.active) {
    $('active').textContent='已发送 GPS  '+fmt(phone.active);
    if(!selected || map.distance(selected.coords,phone.active)>0.1)
      sentPin=L.circleMarker(toMap(phone.active,domestic),{radius:7,weight:3,color:'#fff',fillColor:'#096c5e',fillOpacity:1,interactive:false}).addTo(map);
  }
}
function send(action,extra={}){
  if(!bridge || phone.busy)return;
  bridge.postMessage({action,generation:phone.generation,...extra});
  if (messages[action]) { phone.busy=action;render(); }
}
function apply(){
  if (!selected || $('apply').disabled) return;
  const [lat,lon]=selected.coords;
  send('set',{lat,lon});
}
function select(coords,name='地图选点',auto=false,zoom=0,coarse=false){
  const p=L.latLng(toMap(coords,domestic)).wrap();
  if(!Number.isFinite(p.lat)||!Number.isFinite(p.lng)||Math.abs(p.lat)>90) return;
  selected={coords,name,coarse};
  if(!pin){
    pin=L.marker(p,{draggable:true,icon:markerIcon,title:'拖动调整位置',autoPan:true}).addTo(map);
    pin.on('dragend',()=>{const a=pin.getLatLng().wrap();select(fromMap(a.lat,a.lng,domestic),'图钉选点',true);});
  }else pin.setLatLng(p);
  if(zoom) map.setView(p,zoom,{animate:false});
  render();
  if(auto && direct()) apply();
  else if(auto && phone.busy)notify('当前请求处理中，新选点仅预览。待完成后可点应用。');
}
map.on('click',e=>{
  clearTimeout(clickTimer);
  const generation=phone.generation, immediate=direct();
  const a=e.latlng.wrap();
  clickTimer=setTimeout(()=>select(fromMap(a.lat,a.lng,domestic),'地图选点',immediate && phone.generation===generation),340);
});
map.on('dblclick dragstart zoomstart',()=>clearTimeout(clickTimer));
$('precision').onclick=()=>{digits=digits===4?6:4;render();};
$('detailZoom').onclick=()=>{
  map.setView(toMap(selected.coords,domestic),Math.max(map.getZoom(),18),{animate:false});
  notify('虚线圈半径 50 米，仅作距离参考');
};
for(const button of document.querySelectorAll('[data-move]')){
  button.onclick=()=>{
    clearTimeout(clickTimer);
    const next=movePoint(selected.coords,button.dataset.move,Number($('step').value));
    select(next,'微调预览',false,Math.max(map.getZoom(),18),selected.coarse);
    notify('已微调，点“应用所选位置”发送');
  };
}
$('apply').onclick=apply;
$('clear').onclick=()=>{clearTimeout(clickTimer);send('clear');};
$('verified').onclick=()=>{clearTimeout(clickTimer);send('verified');};
$('direct').onchange=render;
$('guide').onclick=()=>showGuide(0);
$('detail').onclick=()=>showGuide(guide[phone.state]?.[0] || 0);
$('check').onclick=()=>send('check');
$('fix').onclick=()=>send(guide[phone.state][5]);
$('altDriver').onclick=()=>send(phone.state==='classic'?'driver':'itunes');
bridge?.addEventListener('message',e=>{
  const last=phone;
  phone=e.data;
  if((phone.review && !last.review) || (blocked() && last.active)){
    clearTimeout(clickTimer);
    $('direct').checked=false;
    document.querySelector('.body').scrollTop=0;
  }
  render();
  if(last.busy==='set' && !phone.busy && phone.active)notify('坐标已发送，请用手机地图核对');
  if(last.busy==='clear' && !phone.busy && !phone.pending && phone.state==='ready')notify('已发送恢复指令，请用手机地图核对');
});
$('source').onchange=switchMap;
function previewDistrict(place){
  clearTimeout(clickTimer);
  $('results').hidden=true;
  $('cityList').hidden=true;
  $('query').value=place.name;
  select(place.coords,place.name,false,Wuhan.zoom(place));
  notify('已预览，点“应用所选位置”发送');
}
const updateDistricts=Wuhan.attach(map,()=>domestic,toMap,previewDistrict);
switchMap();
setupSearch();
bridge?.postMessage({action:'status'});
