import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseAmount, totals, change, readJobs, saveJob, workMonth} from '../src/pilot-jobs.js';

const uid = '00000000-0000-4000-8000-000000000001', other = uid.slice(0,-1)+'2';
const q = {id:uid.slice(0,-1)+'3',no:42,status:'won',sum:{total:50000},client:'Sensitive',signature:{name:'Customer'}};
const book = {base:50000,no:42,entries:[]};
function memory(){
  const m = new Map();
  return {get length(){return m.size;}, key:i=>[...m.keys()][i],removeItem:k=>m.delete(k),
    getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
}

test('integer cents reject ambiguous thousands, rounding, invalid and non-positive amounts',()=>{
  assert.equal(parseAmount('0,01'),1);
  assert.equal(parseAmount(' 32.5 '),3250);
  for(const s of ['0','-1','1,002','1.000,20','1e2','1 000','NaN','','9999999999','2.']) assert.equal(parseAmount(s),null);
});
test('pending extra excluded, confirmed extra and receipts reconcile exactly',()=>{
  const pending = change(book,{kind:'extra',input:'60,10',note:'Επιπλέον εργασία'});
  assert.equal(totals(pending).due,50000);
  assert.equal(totals(pending).pending,6010);
  const approved = change(pending,{kind:'approve',index:0});
  assert.equal(totals(pending).extra,0);
  assert.throws(()=>change(approved,{kind:'approve',index:0}));
  const deposit = change(approved,{kind:'deposit',input:'100'});
  const paid = change(deposit,{kind:'receipt',input:'460,10'});
  assert.deepEqual(totals(paid),{extra:6010,pending:0,paid:56010,total:56010,due:0});
  assert.throws(()=>change(paid,{kind:'receipt',input:'0,01'}));
  assert.throws(()=>change(paid,{kind:'remove',index:0}));
  assert.equal(totals(change(paid,{kind:'remove',index:1})).due,10000);
  assert.equal(book.entries.length,0);
});
test('only won quotes, per user, survives deleted quote, rejects stale writes and never copies customer or signature',async()=>{
  const s = memory(), quotes = [q,{...q,id:other,status:'sent'}];
  const [job] = readJobs(uid,quotes,s);
  assert.equal(readJobs(uid,quotes,s).length,1);
  const save = (user,quote) => saveJob(job,{kind:'receipt',input:'50'},()=>user,()=>quote,s);
  await assert.rejects(save(other,q));
  await assert.rejects(save(uid,null));
  await assert.rejects(save(uid,{...q,sum:{total:12000}}));
  await save(uid,q);
  await assert.rejects(save(uid,q));
  assert.doesNotMatch(s.getItem(s.key(0)),/Sensitive|Customer|signature/);
  assert.equal(readJobs(other,[],s).length,0);
  const [saved] = readJobs(uid,[],s);
  assert.equal(saved.sums.due,45000);
  assert.equal(readJobs(uid,[{...q,sum:{total:42}}],s)[0].book.base,50000);
  await saveJob(saved,{kind:'remove',index:0},()=>uid,()=>null,s);
  assert.equal(s.length,0);
});
test('corrupt data, blocked storage and invalid viewer cannot produce a fake balance',async()=>{
  const s = memory(), [job] = readJobs(uid,[q],s);
  assert.throws(()=>readJobs(null,[q],s));
  s.setItem=()=>{throw Error('quota');};
  await assert.rejects(saveJob(job,{kind:'deposit',input:'20'},()=>uid,()=>q,s));
  assert.equal(s.length,0);
  assert.throws(()=>totals({...book,entries:[{kind:'receipt',amount:-1,at:1}]}));
  assert.throws(()=>change(book,{kind:'extra',input:'2',note:' '}));
});

test('Max report uses Athens month of entry, excludes pending extras and counts deposits once',()=>{
  const at=Date.parse('2026-11-30T22:00Z');
  const quotes=[{at:at-1,status:'won'},{at,status:'won'},{at,status:'draft'}];
  const entries=[{at:at-1,kind:'receipt',amount:900},{at,kind:'receipt',amount:200},
    {at,kind:'deposit',amount:30},{at,kind:'extra',amount:100,approved:true},{at,kind:'extra',amount:90,approved:false}];
  assert.deepEqual(workMonth(quotes,[{book:{entries}}],new Date(at)),{month:'2026-12',count:2,won:1,extra:100,paid:230});
});
