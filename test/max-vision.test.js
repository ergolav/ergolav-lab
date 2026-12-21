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
  assert.deepEqual(visionFor(true,'',{...flags,MAX_FLAGS:{...flags.MAX_FLAGS,ROLES_ENABLED:false}}),{...off,workbench:true,club:true});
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
  assert.deepEqual(visionFor(false,'',{...clubOnly,ROLES_ENABLED:true,NETWORK_ENABLED:true}),{...off,roles:true,network:true,club:true});
});

test('workbench requires team, internal build and flag, independent of roles and Club',()=>{
  const cfg={...max,MAX_FLAGS:{WORKBENCH_ENABLED:true}};
  assert.deepEqual(visionFor(true,'',cfg),{...off,workbench:true});
  assert.equal(visionFor(false,'',{...cfg,WORKBENCH_ENABLED:true}).workbench,false);
  assert.equal(visionFor(true,'',{...cfg,INTERNAL_BUILD:false,WORKBENCH_ENABLED:true}).workbench,false);
  assert.equal(visionFor(true,'?workbench=1',{...max,MAX_FLAGS:{}}).workbench,false);
});
