// Isolated loopback Pages build with an actual service worker. Never use a real session.
import {createServer} from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {build} from '../tools/build-pages.mjs';
import {emailHash} from '../src/team.js';
import {SUPABASE_URL} from '../src/config.js';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = build({out:fs.mkdtempSync(path.join(os.tmpdir(),'pilot-sw-')),version:'abcdef0'});
const user = 'offline@example.test';
const file = path.join(root,'max','src','config.js');
fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('TEAM_EMAIL_HASHES = [',"TEAM_EMAIL_HASHES = ['"+await emailHash(user)+"',"));
const mime = {js:'text/javascript',mjs:'text/javascript',html:'text/html',css:'text/css',json:'application/json',webmanifest:'application/manifest+json'};
let serving = true;
const server = createServer((req,res)=>{
  const url = new URL(req.url,'http://127.0.0.1');
  const f = path.join(root,url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname);
  if(!serving || !f.startsWith(root+path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':mime[f.split('.').pop()] || 'application/octet-stream'});
  fs.createReadStream(f).pipe(res);
});
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:'+server.address().port;
  const ctx = await browser.newContext({viewport:{width:320,height:680},hasTouch:true});
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await ctx.route('**/*',r=>new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  await page.addInitScript(({ref,user})=>{
    if(localStorage.getItem('ergolav.profile')) return;

    localStorage.setItem('sb-'+ref+'-auth-token',JSON.stringify({refresh_token:'fixture',access_token:'fixture',
      expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'00000000-0000-4000-8000-000000000001',email:user}}));
  },{ref:new URL(SUPABASE_URL).hostname.split('.')[0],user});
  page.setDefaultTimeout(15000);
  await page.goto(origin+'/max/?pilot=1');
  await page.fill('#pfName','Demo');
  assert.equal(await page.isVisible('#pfAreaWrap'),false);
  await page.tap('#pfSave');
  await page.waitForSelector('#pilotType');
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  serving = false;
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('#pilotType');
  assert.equal(await page.evaluate(()=>navigator.onLine),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  for(const id of ['#mic','#pilotType']){
    const rect = await page.locator(id).boundingBox();
    assert.ok(rect.height>=44 && rect.y + rect.height <= 680, id);
  }
  await page.fill('#client','Test');
  await page.tap('#mic');
  await page.fill('#transcript','Μία μπαταρία νιπτήρα');
  await page.tap('#ctaBtn');
  await page.waitForSelector('#s-lines.on');
  await page.tap('#ctaBtn');
  await page.waitForSelector('#s-pdf.on');
  await page.waitForFunction(()=>document.querySelector('#ctaBtn').textContent.startsWith('Στείλε'));
  await page.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false}));
  await page.click('#ctaBtn');
  await page.click('[data-send=download]');
  await page.click('#pilotConfirm');
  await page.reload();
  await page.tap('#quotesOpen');
  await page.tap('#s-history [data-a=status]:visible');
  await page.tap('[data-set=won]');
  await page.tap('#navBack');
  await page.tap('#jobsOpen');
  await page.click('#s-jobs .wide');
  await page.selectOption('#jobKind','receipt');
  await page.fill('#jobAmount','0,01');
  await page.click('#s-jobs [type=submit]');
  await page.waitForSelector('#s-jobs .card button');
  const balance = await page.innerText('#jobDue');
  await page.reload();
  await page.tap('#jobsOpen');
  await page.click('#s-jobs .wide');
  assert.equal(await page.innerText('#jobDue'),balance);
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('ergolav.max.sent.')).length),1);
  // Προσομοίωση αλλαγής συνεδρίας σε άλλη καρτέλα του ίδιου origin.
  const second = await ctx.newPage();
  await second.goto(origin+'/max/');
  second.setDefaultTimeout(10000);
  second.on('pageerror', e=>errors.push(e.message));
  const fits=async()=>assert.equal(await second.evaluate(()=>document.documentElement.scrollWidth),320);
  await second.waitForSelector('#roleFind');
  await fits();
  await second.tap('#roleFind');
  await second.tap('#requesterHome summary');
  await second.fill('#requesterHome [name=trade]','Υδραυλικός');
  await second.fill('#requesterHome [name=area]','Αθήνα');
  await second.fill('#requesterHome textarea','α'.repeat(399));
  await second.click('#requesterHome details button');
  await second.click('#requesterHome article button');
  await second.waitForSelector('#requesterHome [name=at]');
  await fits();
  await second.tap('#navBack');
  await second.tap('#roleTech');
  await second.tap('#networkOpen');
  await second.waitForSelector('#techNetwork article');
  await fits();
  await second.evaluate(()=>{
    const key=Object.keys(sessionStorage).find(k=>k.startsWith('ergolav.max.network.'));
    sessionStorage.setItem(key,'private-text');
  });
  await second.click('#techNetwork [data-refresh]');
  await second.getByText(/Δεν διαβάζεται η δοκιμή/).waitFor();
  assert.equal(await second.locator('#techNetwork article').count(),0);
  assert.doesNotMatch(await second.innerText('#techNetwork'),/private-text/);
  await second.tap('#navBack');
  await second.tap('#clubOpen');
  await second.locator('#s-club summary').first().click();
  await second.click('[data-perk="0"]');
  await fits();
  assert.match(await second.innerText('#clubTotal'),/4,50/);
  const reload = page.waitForEvent('load');
  await second.evaluate(()=>{
    const key = Object.keys(localStorage).find(k=>k.endsWith('-auth-token'));
    const session = JSON.parse(localStorage.getItem(key));
    session.user = {id:'00000000-0000-4000-8000-000000000002',email:'external@example.test'};
    localStorage.setItem(key,JSON.stringify(session));
  });
  await reload;
  await page.waitForSelector('html.demo-basic');
  assert.equal(await page.locator('#jobsOpen').count(),0);
  assert.equal(await page.locator('#jobDue').count(),0);
  assert.equal(await page.isVisible('#quotesOpen'),false);
  assert.deepEqual(errors,[]);
  console.log('Offline Chrome 320 OK: worker, reload, typing, PDF, confirmation, receipt, reload.');
} finally {
  await browser.close();
  server.close();
  fs.rmSync(root,{recursive:true,force:true});
}
