import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emailHash, isTeam, pilotFor, flagsFor} from '../src/team.js';
import * as config from '../src/config.js';

test('pilot URL cannot enable Max for /app/, a guest or an external account', async () => {
  const email = 'pilot@example.test';
  for(const internal of [false,true]){
    const cfg = {...config, INTERNAL_BUILD:internal, TEAM_EMAIL_HASHES:[await emailHash(email)]};
    for(const user of [null, 'else@example.test', email]){
      const team = await isTeam(user, cfg);
      assert.equal(pilotFor(team, '?pilot=1', cfg), internal && user === email);
      for(const query of ['', '?pilot=0', '?pilot=true']) assert.equal(pilotFor(team,query,cfg),false);
      if(!internal || user !== email){
        assert.equal(flagsFor(team,cfg),cfg);
        assert.equal(cfg.DEMO_MODE,true);
        assert.equal(cfg.CLIENTS_ENABLED,false);
        assert.equal(cfg.SIGNATURE_ENABLED,false);
      }
    }
  }
  assert.equal(pilotFor(true,'?pilot=1',config),false);
});
