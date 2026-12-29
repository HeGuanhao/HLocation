'use strict';
// Approximate mainland GCJ-02 offsets in degrees. Only used for explicitly selected GCJ input.
function gps(lon,lat) {
  const rad=Math.PI/180, sin=Math.sin, cos=Math.cos;
  function offset(lng,phi){
    const x=lng-105, y=phi-35;
    const wave=(n,a,b,f,g)=>2/3*(a*sin(n*Math.PI*f)+b*sin(n*Math.PI*g));
    const h=wave(x,20,20,6,2)+.1*x*y;
    const dy=-100+2*x+3*y+.2*y*y+.2*Math.sqrt(Math.abs(x))+h+wave(y,20,40,1,1/3)+wave(y,160,320,1/12,1/30);
    const dx=300+x+2*y+.1*x*x+.1*Math.sqrt(Math.abs(x))+h+wave(x,20,40,1,1/3)+wave(x,150,300,1/12,1/30);
    const e=0.006693421622965943, m=1-e*sin(phi*rad)**2, r=6378245/Math.sqrt(m);
    return [dx/(r*cos(phi*rad)*rad),dy*m/(r*(1-e)*rad)];
  }
  let lng=lon, phi=lat;
  for (let i=0;i<4;i++){
    const [dx,dy]=offset(lng,phi); lng=lon-dx;phi=lat-dy;
  }
  return [phi,lng];
}
function parsePair(text, gcj=false){
  const parts=text.trim().split(/\s*[,，]\s*|\s+/);
  if(parts.length!==2 || parts.some(p=>!/^[-+]?\d{1,3}(\.\d+)?$/.test(p)))
    throw new Error('请按“经度，纬度”输入两个数字。');
  const [lon,lat]=parts.map(Number);
  if(Math.abs(lon)>180 || Math.abs(lat)>90) throw new Error('经度范围 ±180，纬度范围 ±90。请检查顺序。');
  if(gcj && (lon<72 || lon>138 || lat<0.8 || lat>56))throw new Error('GCJ-02 转换仅适用于中国大陆，请核对坐标或切换至 GPS。');
  return gcj?gps(lon,lat):[lat,lon];
}

const cities={
  '北京':[39.9042,116.4074],'上海':[31.2304,121.4737],'广州':[23.1291,113.2644],'深圳':[22.5431,114.0579],
  '杭州':[30.2741,120.1551],'成都':[30.5728,104.0668],'重庆':[29.563,106.5516],'武汉':[30.5928,114.3055],
  '南京':[32.0603,118.7969],'苏州':[31.2989,120.5853],'西安':[34.2658,108.9541],'长沙':[28.2282,112.9388],
  '郑州':[34.7466,113.6254],'天津':[39.0842,117.201],'青岛':[36.0671,120.3826],'济南':[36.6512,117.12],
  '厦门':[24.4798,118.0894],'福州':[26.0745,119.2965],'宁波':[29.8683,121.544],'合肥':[31.8206,117.2272],
  '昆明':[25.0389,102.7183],'贵阳':[26.647,106.63],'南宁':[22.817,108.367],'南昌':[28.682,115.858],
  '沈阳':[41.8057,123.4315],'大连':[38.914,121.615],'哈尔滨':[45.8,126.535],'长春':[43.817,125.324]
};
function toMap(coords,domestic){
  const [lat,lon]=coords;
  if(!domestic || lon<72 || lon>138 || lat<0.8 || lat>56)return coords;
  let a=lat,b=lon;
  for(let i=0;i<3;i++){
    const [y,x]=gps(b,a);
    a+=lat-y; b+=lon-x;
  }
  return [a,b];
}
function fromMap(lat,lon,domestic){
  return domestic && lon>=72 && lon<=138 && lat>=0.8 && lat<=56?gps(lon,lat):[lat,lon];
}
// Translate the stored GPS point in metres on the local WGS-84 ellipsoid.
function movePoint([lat,lon],direction,metres){
  const rad=Math.PI/180, phi=lat*rad, e=0.00669437999014;
  const m=1-e*Math.sin(phi)**2, n=6378137/Math.sqrt(m);
  const east=direction==='east'?1:direction==='west'?-1:0;
  const north=direction==='north'?1:direction==='south'?-1:0;
  const deltaLat=north*metres/(rad*n*(1-e)/m);
  const deltaLon=east*metres/(rad*n*Math.cos(phi));
  return [lat+deltaLat,((lon+deltaLon+540)%360)-180];
}
function formatPoint([lat,lon],digits=4){
  return lon.toFixed(digits)+'，'+lat.toFixed(digits);
}
function coarse(text){
  return text.trim().split(/\s*[,，]\s*|\s+/).some(n=>(n.split('.')[1]||'').length<4);
}
if(typeof module==='object')module.exports={gps,parsePair,toMap,fromMap,movePoint,formatPoint,coarse};
function setupSearch(){
  $('edit').onclick=()=>{
    $('editor').hidden=!$('editor').hidden;
    if(!$('editor').hidden){$('pair').focus();$('pair').select();$('editor').scrollIntoView({block:'nearest'});}
  };
  $('editor').onsubmit=e=>{
    e.preventDefault();
    try{
      const gcj=$('crs').value==='gcj';
      select(parsePair($('pair').value,gcj),gcj?'高德坐标 · 近似转换':'手动坐标',false,18,coarse($('pair').value));
      $('editor').hidden=true;
      $('error').textContent='';
      notify('已预览，点“应用所选位置”发送');
    }catch(err){ $('error').textContent=err.message; }
  };
  const hide=()=>{$('results').hidden=true;$('cityList').hidden=true;};
  document.addEventListener('pointerdown',e=>{if (!e.target.closest('.top'))hide();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
  $('cities').onclick=()=>{
    $('results').hidden=true;
    $('cityList').hidden=!$('cityList').hidden;
  };
  function visitCity(name){
    hide(); $('query').value=name;
    map.setView(domestic?cities[name]:fromMap(...cities[name],true),13);
    notify('已移至'+name+'，请单击地图选择具体位置');
  }
  for(const name of Object.keys(cities)){
    const button=document.createElement('button');
    button.textContent=name;button.onclick=()=>visitCity(name);
    $('cityList').append(button);
  }
  const cache=new Map();
  let last=-Infinity;
  const results=$('results');
  function hint(t){
    const line=document.createElement('small');line.textContent=t;
    results.replaceChildren(line);results.hidden=false;
  }
  function localPlaces(query,submit){
    const center=map.getCenter().wrap();
    const hits=Wuhan.search(query,fromMap(center.lat,center.lng,domestic));
    if(!hits.length)return false;
    if(submit&&(hits.length===1||(hits[0].exact&&!hits[1].exact))){
      previewDistrict(hits[0].place);return true;
    }
    hint('武汉地标 · 选择后仅预览');
    for(const hit of hits){
      const item=document.createElement('button'),detail=document.createElement('span');
      item.textContent=hit.place.name;
      detail.textContent=hit.detail;
      item.appendChild(detail);
      item.onclick=()=>previewDistrict(hit.place);
      results.appendChild(item);
    }
    return true;
  }
  $('query').onfocus=()=>{
    if(!domestic||$('query').value.trim())return;
    hide();hint('武汉商圈 · 选择后仅预览');
    const list=document.createElement('div');
    list.className='wh-options';
    for(const place of Wuhan.featured.slice(0,8)){
      const item=document.createElement('button');
      item.textContent=place.name;
      item.onclick=()=>previewDistrict(place);
      list.appendChild(item);
    }
    results.appendChild(list);
  };
  $('query').oninput=()=>{
    hide();
    const query=$('query').value.trim();
    if(domestic&&query&&!/^[0-9+.,，\s-]+$/.test(query))localPlaces(query,false);
  };
  $('search').onsubmit=async e=>{
    e.preventDefault();hide();
    const query=$('query').value.trim();
    if(!query)return;
    const city=query.replace(/市$/,'');
    if(Object.hasOwn(cities,city))return visitCity(city);
    if(/^[0-9+.,，\s-]+$/.test(query)){
      try{select(parsePair(query,domestic),domestic?'高德坐标':'GPS 坐标',false,18,coarse(query));notify('已预览，点“应用所选位置”发送');}
      catch(err){hint(err.message);}
      return;
    }
    if(domestic){
      if(localPlaces(query,true))return;
      hint('没有匹配到收录的武汉地标。可换个关键词，或从高德拾取器复制经纬度。');
      const link=document.createElement('a');
      link.href='https://lbs.amap.com/tools/picker/';link.target='_blank';link.rel='noopener';
      link.textContent='打开高德坐标拾取器 ↗';results.append(link);return;
    }
    if(!cache.has(query)){
      if(performance.now()-last<1200 || $('find').disabled)return notify('请稍后再搜索');
      last=performance.now();$('find').disabled=true; hint('正在搜索…');
      try {
        const params=new URLSearchParams({q:query,format:'jsonv2',limit:6,'accept-language':'zh-CN,zh,en'});
        const res=await fetch('https://nominatim.openstreetmap.org/search?'+params,
          {signal:AbortSignal.timeout(11000),credentials:'omit'});
        if(!res.ok)throw new Error();
        const data=await res.json();
        if (!Array.isArray(data))throw new Error();
        cache.set(query,data);
      }catch{
        if(query===$('query').value.trim() && !results.hidden)hint('未能连接搜索服务，请用常用城市、地图选点或输入坐标。');
        return;
      }finally{$('find').disabled=false;}
      if(query!==$('query').value.trim() || results.hidden)return;
    }
    const rows=cache.get(query);
    hint(rows.length?'选择结果仅预览 · © OpenStreetMap 贡献者':'没有匹配地点，请尝试城市名加地标。');
    for(const row of rows){
      const item=document.createElement('button');
      item.textContent=row.display_name;
      item.onclick=()=>{
        hide();
        $('query').value=row.name||row.display_name;
        select([Number(row.lat),Number(row.lon)],$('query').value,false,row.addresstype==='city'?13:17);
        notify('已预览，点“应用所选位置”发送');
      };
      results.append(item);
    }
  };
}
