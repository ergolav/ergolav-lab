// Run from repo root. Requires playwright and Chromium. Synthetic accounts, local build, no external requests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {build} from '../tools/build-pages.mjs';
import {emailHash} from '../src/team.js';
import {SUPABASE_URL} from '../src/config.js';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const team = 'pilot@example.test';
const hash = await emailHash(team);
const ref = new URL(SUPABASE_URL).hostname.split('.')[0];
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
const out = build({out:fs.mkdtempSync(path.join(os.tmpdir(),'pilot-')), version:'abc1234'});
try {
  for(const [dir,user,query,pilot] of [
    ['app',team,'?pilot=1',false], ['max','other@example.test','?pilot=1',false],
    ['max',team,'',false], ['max',team,'?pilot=1',true]
  ]){
    const p = await browser.newPage({viewport:{width:360,height:780},hasTouch:true,serviceWorkers:'block'});
    p.setDefaultTimeout(4000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/*', route => {
      const url = new URL(route.request().url());
      if(url.origin !== 'http://localhost:8710') return route.abort();
      const f = path.join(out,url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname);
      if(!f.startsWith(out+path.sep) || !fs.existsSync(f)) return route.abort();
      if(f.endsWith('config.js')) return route.fulfill({contentType:'text/javascript',
        body:fs.readFileSync(f,'utf8').replace('TEAM_EMAIL_HASHES = [',"TEAM_EMAIL_HASHES = ['"+hash+"',")});
      return route.fulfill({path:f});
    });
    await p.addInitScript(({ref,user})=>{
      localStorage.setItem('sb-'+ref+'-auth-token',JSON.stringify({refresh_token:'fixture',access_token:'fixture',
        expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'00000000-0000-4000-8000-000000000001',email:user}}));
      localStorage.setItem('ergolav.profile',JSON.stringify({name:'Test'}));
    },{ref,user});
    await p.goto('http://localhost:8710/'+dir+'/'+query);
    await p.waitForSelector('#s-start.on');
    await p.waitForSelector('#demoBar');
    assert.equal(await p.isVisible('#pilotType'),pilot);
    assert.equal(await p.isVisible('#statsOpen'),dir==='max' && user===team && !pilot);
    if(pilot){
      assert.equal(await p.isVisible('#mapOpen'),false);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await p.tap('#quotesOpen');
      await p.waitForSelector('#calEmpty');
      await p.tap('#navBack');
      await p.tap('#clientsOpen');
      await p.waitForSelector('#clientsEmpty');
      await p.tap('#navBack');
      await p.tap('#pilotType');
      await p.waitForSelector('#transcript');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'transcript');
    } else assert.equal(await p.isVisible('#quotesOpen'),false);
    assert.deepEqual(errors,[]);
    console.log(dir, user===team?'team':'external',query,'OK');
    await p.close();
  }
} finally {
  await browser.close();
  fs.rmSync(out,{recursive:true,force:true});
}
