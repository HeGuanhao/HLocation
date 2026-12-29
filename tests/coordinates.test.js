const test = require('node:test');
const assert = require('node:assert/strict');
const {parsePair,fromMap,toMap,formatPoint,coarse,movePoint} = require('../web/places');
test('默认四位，可展开六位，显示不影响发送精度',()=>{
  const p=[30.12345678,114.0012001];
  assert.equal(formatPoint(p),'114.0012，30.1235');
  assert.equal(formatPoint(p,6),'114.001200，30.123457');
  assert.deepEqual(p,[30.12345678,114.0012001]);
  assert.ok(coarse('114.12,30.0000'));
  assert.ok(!coarse('114.1234，30.0000'));
});
test('武汉城区地图坐标转换后回到同一点，全球图保持原值',()=>{
  for(let i=0;i<10;i++) for(let j=0;j<10;j++){
    const pt=[30.34+i*.06,114.04+j*.06];
    const result=toMap(fromMap(...pt,true),true);
    assert.ok(Math.hypot(pt[0]-result[0],pt[1]-result[1])<1e-7);
    assert.deepEqual(fromMap(...pt,false),pt);
    assert.deepEqual(toMap(pt,false),pt);
  }
});
test('微调遵循方向和米数',()=>{
  const p=[30.6,114.3];
  for(const m of [5,10,25,50])for(const dir of ['north','south','west','east']){
    const [a,b]=movePoint(p,dir,m);
    const dy=(a-p[0])*110864, dx=(b-p[1])*95895;
    assert.ok(Math.abs(Math.hypot(dx,dy)-m)<.1);
    assert.ok(({north:dy,south:-dy,west:-dx,east:dx})[dir]>0);
  }
});
test('经度在前，发送时纬度在前',()=>{
  for(const pair of ['121.5，31.2','121.5, 31.2',' 121.5 31.2 ']) assert.deepEqual(parsePair(pair),[31.2,121.5]);
  assert.deepEqual(parsePair('-120, -4'),[-4,-120]);
});
test('拒绝越界和缺失输入',()=>{
  for(const pair of ['31.2,121.5','200,1',',','NaN,12','1,2,3','1e20,3','12,,34']) assert.throws(()=>parsePair(pair));
  assert.throws(()=>parsePair('-120,40',true));
});
test('大陆坐标近似转换',()=>{
  const [lat,lng] = parsePair('116.410244,39.916404',true);
  assert.ok(Math.abs(lat-39.915)<0.00001 && Math.abs(lng-116.404)<0.00001);
});
