import {test} from 'node:test';
import assert from 'node:assert/strict';
import {athensDay, recordSend, usage, clearUsage} from '../src/pilot-sends.js';

const a = '00000000-0000-4000-8000-000000000001', b = a.slice(0,-1)+'2';
const q = a.slice(0,-1)+'3', r = a.slice(0,-1)+'4';
function memory(){
  const m = new Map();
  return () => ({get length(){return m.size;}, key:i=>[...m.keys()][i],removeItem:k=>m.delete(k),
    getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)});
}
test('Athens midnight and retries across month do not double count',()=>{
  const s = memory(), t = Date.parse('2026-11-30T21:30Z'), next = t+3600000;
  assert.equal(athensDay(t),'2026-11-30');
  assert.equal(athensDay(next),'2026-12-01');
  assert.equal(recordSend(a,q,t,s),'2026-11-30');
  assert.equal(recordSend(a,q,next,s),'2026-11-30');
  assert.equal(usage(a,next,s).count,0);
  assert.equal(usage(a,t,s).count,1);
  assert.equal(s().length,1);
});
test('trial dates inclusive, owner isolation, erasure leaves other records intact',()=>{
  const s = memory(), now = Date.parse('2027-01-04T22:00Z');
  recordSend(a,q,now,s);
  recordSend(a,r,Date.parse('2027-01-18T21:59Z'),s);
  recordSend(b,q,Date.parse('2027-01-18T22:00Z'),s);
  s().setItem('ergolav.quotes','keep');
  assert.deepEqual(usage(a,now,s),{count:2,trial:2,month:'2027-01'});
  assert.equal(usage(b,now,s).trial,0);
  assert.equal(clearUsage(a,s),true);
  assert.equal(usage(a,now,s).count,0);
  assert.equal(usage(b,now,s).count,1);
  assert.equal(s().getItem('ergolav.quotes'),'keep');
});
test('no account, invalid IDs and unavailable storage fail closed',()=>{
  const s = memory(), fail = ()=>{throw Error('blocked');};
  assert.equal(recordSend(null,q,1,s),null);
  assert.equal(recordSend(a,'customer',1,s),null);
  assert.equal(recordSend(a,q,1,fail),null);
  assert.equal(usage(a,1,fail),null);
  assert.equal(clearUsage(a,fail),false);
  assert.equal(s().length,0);
});
