import {test} from 'node:test';
import assert from 'node:assert/strict';
import {athensDay, recordSend, usage, clearUsage, monthSends, monthWeeks, sendsLine, inMonth} from '../src/pilot-sends.js';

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

test('monthSends: ίδιος μήνας με το usage σε ώρα Ελλάδας, νεότερες πρώτα, μόνο του ίδιου λογαριασμού, μόνο ανάγνωση', () => {
  const s = memory(), nov = Date.parse('2026-11-30T21:59Z'), dec = Date.parse('2026-11-30T22:00Z'), later = Date.parse('2026-12-20T10:00Z');
  recordSend(a, q, nov, s); recordSend(a, r, dec, s); recordSend(a, b, later, s); recordSend(b, q, later, s);
  s().setItem('ergolav.max.sent.' + a + '.όχι-uuid', '2026-12-01');
  const before = s().length;
  assert.deepEqual(monthSends(a, nov, s), [{id: q, date: '2026-11-30'}]);
  assert.deepEqual(monthSends(a, dec, s), [{id: b, date: '2026-12-20'}, {id: r, date: '2026-12-01'}]);
  for(const t of [nov, dec, later]) assert.equal(monthSends(a, t, s).length, usage(a, t, s).count);
  assert.deepEqual(monthSends(b, later, s), [{id: q, date: '2026-12-20'}]);
  assert.equal(s().length, before);
  assert.equal(monthSends(null, dec, s), null); assert.equal(monthSends(a, dec, () => { throw Error('blocked'); }), null);
  s().setItem('ergolav.max.sent.' + a + '.' + a, 'χαλασμένο'); assert.equal(monthSends(a, dec, s), null); assert.equal(usage(a, dec, s), null);
});
test('γραμμή αρχικής: ενικός, πληθυντικός, κανένα, και οι δώδεκα μήνες με το όνομά τους', () => {
  assert.equal(sendsLine({count: 1, month: '2026-12'}), '1 προσφορά τον Δεκέμβριο');
  assert.equal(sendsLine({count: 3, month: '2026-12'}), '3 προσφορές τον Δεκέμβριο');
  assert.equal(sendsLine({count: 0, month: '2026-12'}), 'Καμία ακόμα αυτόν τον μήνα');
  assert.equal(sendsLine(null), 'Δεν υπάρχουν διαθέσιμες μετρήσεις');
  assert.equal(inMonth('2027-01'), 'τον Ιανουάριο');
  assert.equal(new Set(Array.from({length: 12}, (_, i) => inMonth('2027-' + String(i + 1).padStart(2, '0')))).size, 12);
});
test('εβδομάδες του μήνα: Δευτέρα με Κυριακή, καλύπτουν κάθε μέρα μία φορά, και οι μελλοντικές ξεχωρίζουν', () => {
  const list = ['01', '06', '07', '13', '31'].map(d => ({id: a, date: '2026-12-' + d})), w = monthWeeks(list, '2026-12-14');
  assert.deepEqual(w.map(x => [x.from, x.to, x.count, x.future]), [[1, 6, 2, false], [7, 13, 2, false], [14, 20, 0, false], [21, 27, 0, true], [28, 31, 1, true]]);
  for(const m of ['2026-02', '2027-02', '2028-02', '2027-08', '2026-06']){
    const weeks = monthWeeks([], m + '-01'), last = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate();
    assert.equal(weeks[0].from, 1); assert.equal(weeks.at(-1).to, last); assert.ok(weeks.length >= 4 && weeks.length <= 6);
    weeks.slice(1).forEach((x, i) => assert.equal(x.from, weeks[i].to + 1));
  }
});
