const test = require('node:test');
const assert = require('node:assert/strict');
const {parsePair} = require('../web/places');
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
