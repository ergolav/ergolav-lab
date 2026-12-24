import {test} from 'node:test';
import assert from 'node:assert/strict';
import {network,DEV,appointment,requestData} from '../src/max-network.js';
import {localNow} from '../src/max-network-ui.js';
const fields={trade:'Ηλεκτρολόγος',area:'Αθήνα',description:'Επισκευή πίνακα'};
const future = '2099-12-01T10:00';
test('simulation is isolated per account, no network, distinct actors and one appointment',async()=>{
  const m=new Map(),store=()=>({getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)});
  let calls=0;
  const create=uid=>network({uid,url:'https://example.test',db:()=>calls++,current:()=>true,store});
  const api=create('me');
  assert.equal(api.local,true);
  for(const kind of ['job','partner']){
    await api.create(kind,fields);
    const {id}= (await api.list()).requests[0];
    await assert.rejects(api.reply(id,'self'));
    await assert.rejects(api.book(id,'missing',future));
    await api.reply(id,'demo',true);
    await assert.rejects(api.reply(id,'demo',true));
    await api.book(id,'demo-tech',future);
    await assert.rejects(api.book(id,'demo-tech',future));
    assert.equal((await api.list()).requests[0].booked,true);
  }
  await api.reply('sample2','tech');
  await assert.rejects(api.reply('sample2','tech'));
  await assert.rejects(api.book('sample2','me',future));
  assert.equal((await create('second').list()).bookings.length,0);
  assert.equal(calls,0);
});
test('dev adapter rejects other account/project and never simulates on real dev',async()=>{
  const conn = {userId:'other',client:{supabaseUrl:DEV}};
  const api = network({uid:'me',url:DEV,db:async()=>conn,current:()=>true});
  await assert.rejects(api.list(),/dev/);
  conn.userId='me';
  conn.client.supabaseUrl='https://example.test';
  await assert.rejects(api.create('job',fields),/dev/);
  conn.client.supabaseUrl=DEV;
  await assert.rejects(api.reply('id','name',true));
  const calls=[];
  conn.client.from=t=>({insert:row=>{calls.push([t,row]);return {error:null};}});
  await api.create('partner',fields);
  await api.reply('id','name');
  await api.book('id','tech',future);
  assert.deepEqual(calls.map(c=>c[0]),['max_requests','max_replies','max_bookings']);
  assert.equal('owner_id' in calls[0][1],false);
  assert.equal('tech_id' in calls[1][1],false);
});
test('invalid inputs and old dates rejected',()=>{
  assert.throws(()=>requestData('other',fields));
  assert.throws(()=>requestData('job',{...fields,description:'     '}));
  assert.throws(()=>appointment('2000-01-01'));
  assert.throws(()=>appointment('invalid'));
});

test('broken session never returns private parser excerpts or overwrites the draft',async()=>{
  for(const raw of ['private-text','{}','{"requests":[null],"replies":[],"bookings":[]}']){
    let writes=0;
    const api=network({uid:'a',current:()=>true,store:()=>({getItem:()=>raw,setItem:()=>writes++})});
    await assert.rejects(api.list(),/^Error: Δεν διαβάζεται/);
    await assert.rejects(api.create('job',fields),/Δεν διαβάζεται/);
    assert.equal(writes,0);
  }
});

test('earliest appointment is written in local time, to the minute',()=>{
  const at=new Date(2026,11,24,9,5,40);
  assert.equal(localNow(at),'2026-12-24T09:05');
  assert.equal(+new Date(localNow(at)),+new Date(2026,11,24,9,5));
});
