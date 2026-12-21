import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as config from '../src/config.js';
import {visionFor} from '../src/team.js';
const off = {workbench:false,roles:false,network:false,club:false};
const max = {...config,INTERNAL_BUILD:true};

test('vision flags never select public demo, non-team or pilot',()=>{
  const flags = {...max,MAX_FLAGS:{...max.MAX_FLAGS,NETWORK_ENABLED:true,CLUB_ENABLED:true}};
  assert.deepEqual(visionFor(true,'',flags),{workbench:true,roles:true,network:true,club:true});
  assert.deepEqual(visionFor(false,'',flags),off);
  assert.deepEqual(visionFor(true,'',config),off);
  for(const query of ['?pilot=1','?pilot=1&network=1','?pilot=0&pilot=1','?club=1&pilot=1']){
    assert.deepEqual(visionFor(true,query,flags),off);
  }

});
test('public defaults off and no URL opt-in',()=>{
  assert.equal(config.ROLES_ENABLED,false);
  assert.equal(config.NETWORK_ENABLED,false);
  assert.equal(config.CLUB_ENABLED,false);
  assert.deepEqual(visionFor(false,'?roles=1&club=1&network=1',config),off);
  assert.equal(visionFor(true,'',max).roles,true);
});

test('independent Club rollout before Network, still excluded from pilot',()=>{
  const clubOnly={...config, CLUB_ENABLED:true};
  assert.deepEqual(visionFor(false,'',clubOnly),{...off,club:true});
  assert.deepEqual(visionFor(false,'?pilot=1',clubOnly),off);
  assert.equal(visionFor(true,'?workbench=1',{...max,MAX_FLAGS:{}}).workbench,false);
=======
  assert.deepEqual(visionFor(false,'',{...clubOnly,ROLES_ENABLED:true,NETWORK_ENABLED:true}),{roles:true,network:true,club:true});
});
