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
  for(const [dir,user,query,pilot,clubOnly] of [
    ['app',team,'?pilot=1',false], ['max','other@example.test','?pilot=1',false],
    ['max',team,'',false,true], ['max',team,'',false], ['max',team,'?pilot=1',true]
  ]){
    const p = await browser.newPage({viewport:{width:360,height:780},hasTouch:true,serviceWorkers:'block'});
    p.setDefaultTimeout(4000);
    const errors = [], pilotRequests = [];
    p.on('request',r=>{ if(new URL(r.url()).pathname.includes('/src/pilot-')) pilotRequests.push(r.url()); });
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/*', route => {
      const url = new URL(route.request().url());
      // Εξωτερικά: 503 αντί για κομμένη σύνδεση, αλλιώς ο συγχρονισμός λέει στην εφαρμογή ότι δεν υπάρχει σήμα, και κλείνει η φωνή.
      if(url.origin !== 'http://localhost:8710') return route.fulfill({status:503,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},contentType:'application/json',body:'{}'});
      const f = path.join(out,url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname);
      if(!f.startsWith(out+path.sep) || !fs.existsSync(f)) return route.abort();
      if(f.endsWith('config.js')) return route.fulfill({contentType:'text/javascript',
        body:fs.readFileSync(f,'utf8').replace('WORKBENCH_ENABLED: true','WORKBENCH_ENABLED: '+!clubOnly).replace('ROLES_ENABLED: true','ROLES_ENABLED: '+!clubOnly).replace('TEAM_EMAIL_HASHES = [',"TEAM_EMAIL_HASHES = ['"+hash+"',")});
      return route.fulfill({path:f});
    });
    await p.addInitScript(({ref,user})=>{
      window.SpeechRecognition = class {
        start(){ setTimeout(()=>this.onresult?.({results:[Object.assign([{transcript:'Μία μπαταρία νιπτήρα'}],{isFinal:true})]}),50); }
        stop(){ setTimeout(()=>this.onend?.(),10); }
        abort(){ this.stop(); }
      };
      localStorage.setItem('sb-'+ref+'-auth-token',JSON.stringify({refresh_token:'fixture',access_token:'fixture',
        expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'00000000-0000-4000-8000-000000000001',email:user}}));
      localStorage.setItem('ergolav.profile',JSON.stringify({name:'Test'}));
    },{ref,user});
    await p.goto('http://localhost:8710/'+dir+'/'+query);
    if(process.env.MAX_SHOTS){
      if(user===team && !clubOnly){
        const {snapshots}=await import('./max-ui.mjs');
        await snapshots(p,dir,pilot,process.env.MAX_SHOTS);
        assert.deepEqual(errors,[]);
      }
      await p.close();
      continue;
    }
    if(clubOnly){
      await p.tap('#clubOpen');
      await p.waitForSelector('#s-club.on');
      assert.equal(await p.locator('#networkOpen,#s-roles,.role-change,#jobsOpen').count(),0);
      assert.deepEqual(errors,[]);
      console.log('max Club only OK');
      await p.close();
      continue;
    }
    if(dir==='max' && user===team && !pilot){
      assert.deepEqual(errors,[]);
      await p.tap('#roleFind');
      await p.waitForSelector('#s-requester.on');
      async function post(root){
        await p.tap(root+' summary');
        await p.fill(root+' [name=area]','Παγκράτι');
        await p.fill(root+' [name=trade]','Υδραυλικός');
        await p.fill(root+' textarea','<img src=x> Δοκιμή');
        await p.click(root+' details button');
        await p.waitForSelector(root+' article');
        assert.equal(await p.locator(root+' article img').count(),0);
      }
      await post('#requesterHome');
      await p.tap('#requesterHome article button');
      // Ραντεβού στο παρελθόν: το λέει το πεδίο, πριν ρωτήσει «σίγουρα;».
      await p.fill('#requesterHome [name=at]','2020-05-01T14:30');
      let asked=0; const count=d=>{ asked++; void d.dismiss(); };
      p.on('dialog',count);
      await p.click('#requesterHome article form button');
      assert.equal(await p.locator('#requesterHome [name=at]:invalid').count(),1);
      assert.equal(asked,0);
      p.off('dialog',count);
      await p.fill('#requesterHome [name=at]','2099-05-01T14:30');
      p.once('dialog',d=>d.accept());
      await p.click('#requesterHome article form button');
      await p.getByText(/Ανάθεση · Τεχνικός Α/).waitFor();
      assert.equal(await p.locator('#requesterHome [role=status]:focus').count(),1);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
      await p.tap('#navBack');
      await p.tap('#roleTech');
      await p.tap('#clubOpen');
      assert.equal(await p.locator('#s-club [data-perk]').count(),8);
      assert.equal(await p.locator('#s-club details').count(),17);
      assert.ok(await p.locator('.club-pass img').evaluate(img=>img.naturalWidth>0));
      await p.locator('#s-club summary').first().click();
      await p.click('[data-perk="0"]');
      assert.match(await p.innerText('#clubTotal'),/4,50/);
      await p.tap('#navBack');
      await p.tap('#networkOpen');
      await post('#techNetwork');
      await p.locator('#techNetwork [name=alias]').first().fill('Δοκιμή');
      await p.getByText('Είμαι διαθέσιμος').first().click();
      await p.getByText('Δήλωσες διαθεσιμότητα.').waitFor();
      assert.equal(await p.locator('#techNetwork [name=alias]').first().inputValue(),'Δοκιμή');      // το ψευδώνυμο γράφεται μία φορά
      await p.emulateMedia({colorScheme:'dark'});
      assert.equal(await p.locator('#techNetwork [name=alias]').first().evaluate(e=>getComputedStyle(e).colorScheme),'dark');
      await p.emulateMedia({colorScheme:'light'});
      await p.tap('#navBack');
      await p.tap('#s-start .role-change');
      await p.tap('#roleTech');
      await p.fill('#client','Test');
      await p.tap('#mic');
      await p.waitForFunction(()=>document.querySelector('#transcript').textContent.includes('μπαταρία'));
      await p.tap('#ctaBtn');
      await p.waitForFunction(()=>document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές');
      await p.tap('#ctaBtn');
      assert.equal(await p.isVisible('.disclaimer'),true);
      await p.click('#clubCompare > summary');
      await p.waitForSelector('#clubCompare details');
      await p.click('#clubCompare details summary');
      assert.match(await p.innerText('#clubCompare'),/Προμηθευτής Α/);
      await p.tap('#ctaBtn');
      await p.waitForSelector('#s-pdf.on');
      assert.doesNotMatch(await p.innerText('#pdf'),/Προμηθευτής [ΑΒΓ]/);
      assert.doesNotMatch(await p.evaluate(()=>localStorage['ergolav.quotes']),/Προμηθευτής [ΑΒΓ]/);
      await p.reload();
      await p.tap('#roleTech');
    } else {
      await p.waitForSelector('#s-start.on');
      assert.equal(await p.locator('#contactOpen,#s-roles,.role-change,#networkOpen,#clubOpen,#clubCompare').count(),0);
    }
    await p.waitForSelector('#s-start.on');
    await p.waitForSelector('#demoBar');
    assert.equal(await p.isVisible('#pilotType'),pilot);
    assert.equal(await p.isVisible('#statsOpen'),dir==='max' && user===team && !pilot);
    if(pilot){
      assert.equal(await p.locator('#mapOpen').count(),0);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await p.tap('#quotesOpen');
      await p.waitForSelector('#calEmpty');
      await p.tap('#navBack');
      await p.tap('#clientsOpen');
      await p.waitForSelector('#clientsEmpty');
      await p.tap('#navBack');
      await p.fill('#client','Test');
      await p.tap('#pilotType');
      await p.waitForSelector('#transcript');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'transcript');
      await p.tap('#navBack');
      await p.tap('#mic');
      await p.waitForFunction(()=>document.querySelector('#transcript').textContent.includes('μπαταρία'));
      await p.tap('#ctaBtn');
      await p.waitForFunction(()=>document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές');
      await p.tap('#ctaBtn');
      await p.waitForSelector('#s-lines.on');
      await p.tap('#ctaBtn');
      await p.waitForSelector('#s-pdf.on');
      await p.tap('#signOpen');
      await p.fill('#signName','Test User');
      const area = await p.locator('#signCanvas').boundingBox();
      await p.mouse.move(area.x+10,area.y+10);
      await p.mouse.down();
      await p.mouse.move(area.x+90,area.y+70,{steps:10});
      await p.mouse.move(area.x+150,area.y+25,{steps:10});
      await p.mouse.up();
      await p.tap('#signSave');
      await p.waitForSelector('#signPad',{state:'hidden'});
      const keys = () => p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('ergolav.max.sent.')).length);
      const quote = () => p.evaluate(()=>JSON.parse(localStorage['ergolav.quotes'])[0]);
      assert.ok((await quote()).signature);
      await p.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false, configurable:true,writable:true}));
      await p.waitForFunction(()=>document.querySelector('#ctaBtn').textContent.startsWith('Στείλε'),null,{timeout:20000});
      await p.evaluate(()=>{navigator.canShare=()=>true; navigator.share=async()=>{throw new DOMException('Cancel','AbortError');};});
      await p.click('#ctaBtn');
      assert.equal(await keys(),0);
      assert.equal(await p.isVisible('#s-pdf'),true);
      await p.evaluate(()=>{navigator.canShare=()=>false;});
      await p.click('#ctaBtn');
      await p.waitForSelector('#sheet.on');
      const download = p.waitForEvent('download',{timeout:15000});
      await p.tap('[data-send=download]');
      const file = await download;
      assert.equal(file.suggestedFilename().endsWith('.pdf'),true);
      assert.equal(fs.readFileSync(await file.path()).subarray(0,5).toString(),'%PDF-');
      assert.equal(await keys(),0);
      assert.equal((await quote()).status,'draft');
      await p.tap('#pilotConfirm');
      assert.equal(await keys(),1);
      const first = await quote();
      assert.equal(first.status,'sent');
      await p.evaluate(()=>{navigator.canShare=()=>true; navigator.share=async()=>{};});
      await p.tap('#resend');
      await p.waitForSelector('#pilotConfirm:enabled');
      await p.tap('#pilotConfirm');
      assert.equal(await keys(),1);
      assert.equal((await quote()).id, first.id);
      await p.reload();
      await p.tap('#quotesOpen');
      await p.tap('#s-history [data-a=status]:visible');
      await p.tap('[data-set=won]');
      await p.tap('#navBack');
      await p.tap('#jobsOpen');
      const job = p.locator('#s-jobs button.wide').first();
      await job.click();
      const due = () => p.locator('#jobDue').innerText();
      const base = await due();
      await p.fill('#jobNote','<img src=x> Δοκιμή');
      await p.fill('#jobAmount','100,50');
      await p.click('#s-jobs [type=submit]');
      await p.waitForSelector('#s-jobs .card button');
      assert.equal(await due(),base);
      assert.equal(await p.locator('#s-jobs img').count(),0);
      p.once('dialog',d=>d.accept());
      await p.getByText('Ο πελάτης το ενέκρινε').click();
      await p.waitForSelector('#s-jobs .card button:nth-of-type(2)',{state:'detached'});
      assert.notEqual(await due(),base);
      await p.selectOption('#jobKind','deposit');
      await p.fill('#jobAmount','100,50');
      await p.click('#s-jobs [type=submit]');
      await p.waitForFunction(t=>document.querySelector('#jobDue').textContent===t,base);
      assert.deepEqual((await quote()).signature,first.signature);
      await p.tap('#navBack');
      await p.tap('#navBack');
      await p.waitForSelector('#s-start.on');
    } else {
      if(dir!=='max' || user!==team) assert.equal(await p.isVisible('#quotesOpen'),false);
      if(dir === 'app'){
        await p.fill('#client','Test');
        await p.tap('#mic');
        await p.waitForFunction(()=>document.querySelector('#transcript').textContent.includes('μπαταρία'));
        await p.tap('#ctaBtn');
        await p.waitForFunction(()=>document.querySelector('#ctaBtn').textContent === 'Βγάλε τιμές');
        await p.tap('#ctaBtn');
        await p.waitForSelector('#s-lines.on');
        await p.tap('#ctaBtn');
        await p.waitForFunction(()=>document.querySelector('#ctaBtn').textContent.startsWith('Στείλε'),null,{timeout:20000});
        await p.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false}));
        await p.click('#ctaBtn');
        await p.click('[data-send=download]');
        await p.waitForSelector('#s-done.on');
        assert.equal(await p.evaluate(()=>JSON.parse(localStorage['ergolav.quotes'])[0].status),'sent');
        assert.equal(await p.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('ergolav.max.'))),false);
      }
      if(dir==='max' && user===team){
        await p.tap('#contactOpen');
        await p.fill('#s-contact [name=email]','demo@example.test');
        await p.click('#s-contact form button');
        await p.waitForSelector('#cardPreview canvas');
        await p.fill('#s-contact [name=email]','');
        assert.equal(await p.isVisible('#cardPreview'),false);
        await p.fill('#reviewUrl','https://g.page.example.test/r/fake/review');
        await p.click('#reviewPrepare');
        assert.equal(await p.isVisible('#reviewDraft'),false);
        await p.tap('#navBack');
        assert.ok(!pilotRequests.some(url=>url.includes('pilot-sends')));
        await p.tap('#jobsOpen');
        await p.click('#workMonth summary');
        await p.getByText(/Υποθετικό όφελος Club/).waitFor();
        await p.tap('#navBack');
        await p.waitForSelector('#s-start.on');
      }else{
        assert.deepEqual(pilotRequests,[]);
        assert.equal(await p.locator('#jobsOpen').count(),0);
      }
      assert.equal(await p.locator('#pilotConfirm').count(),0);
    }
    assert.deepEqual(errors,[]);
    console.log(dir, user===team?'team':'external',query,'OK');
    await p.close();
  }
} finally {
  await browser.close();
  fs.rmSync(out,{recursive:true,force:true});
}
