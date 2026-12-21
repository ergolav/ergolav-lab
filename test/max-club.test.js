import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deals,perks,sampleQR} from '../src/max-club-data.js';
import {compare,savings} from '../src/max-club.js';

test('Club includes all eight categories and supplier benefits and a local sample card',()=>{
  assert.deepEqual(perks.map(p=>p[0]),['Καύσιμα','Συνεργεία αυτοκινήτων','Βουλκανιζατέρ','Ενοικιάσεις van','Ρουχισμός εργασίας','Επαγγελματικά υποδήματα','Τυπογραφεία','Επιγραφές οχημάτων']);
  assert.equal(deals.length,8);
  assert.match(sampleQR,/^data:image\/gif;base64,/);
});
test('Club totals count only a single use per member and Athens month, allow undo',()=>{
  const data=new Map(),storage=()=>({setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k),removeItem:k=>data.delete(k)});
  const t=Date.parse('2026-11-30T21:30Z');
  const a=savings('A',t,storage);
  a.set(0,true);
  a.set(0,true);
  assert.equal(a.total(),450);
  assert.equal(savings('B',t,storage).total(),0);
  assert.equal(savings('A',t+3600000,storage).total(),0);
  a.set(1,true);
  assert.equal(a.total(),1950);
  a.set(0,false);
  assert.equal(a.total(),1500);
  assert.throws(()=>a.set(-1,true));
});
test('comparison uses integer cents and never writes into quote rows',()=>{
  const row=Object.freeze({name:'Test',qty:1.5,mat:1000});
  assert.deepEqual(compare(row).map(o=>o.total),[1350,1425,1500]);
  assert.deepEqual(compare({...row,mat:0}),[]);
  assert.deepEqual(compare({...row,qty:NaN}),[]);
  assert.equal(row.mat,1000);
  assert.equal(row.supplier,undefined);
});
