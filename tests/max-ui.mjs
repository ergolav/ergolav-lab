import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function snapshots(p,dir,pilot,output){
  fs.mkdirSync(output,{recursive:true});
  for(const width of [320,360]) for(const theme of ['light','dark']){
    await p.setViewportSize({width,height:width===320?680:780});
    await p.emulateMedia({colorScheme:theme,reducedMotion:'reduce'});
    await p.reload();
    const snap=async (name,selector,atBottom=false)=>{
      await p.waitForSelector(selector);
      assert.equal(await p.isVisible('.disclaimer'),['app','pilot','home'].includes(name),name+' footer');
      await p.evaluate(async()=>{
        await document.fonts.ready;
        await Promise.all([...document.querySelectorAll('.screen.on img')].map(img=>img.decode()));
        scrollTo(0,0);
      });
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width,name+' overflow');
      assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase()),theme==='dark'?'#15171a':'#e6e7e3');
      if(atBottom) await p.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
      await p.screenshot({path:path.join(output,name+'-'+width+'-'+theme+'.png'),animations:'disabled'});
    };
    if(dir==='app' || pilot){
      await snap(pilot?'pilot':'app','#s-start.on');
      continue;
    }
    await snap('roles','#s-roles.on');
    await p.tap('#roleTech');
    await snap('home','#s-start.on');
    await p.tap('#clubOpen');
    await snap('club','#s-club.on');
    await p.locator('#s-club summary').last().click();
    await snap('comparison','#s-club details[open]',true);
    await p.locator('#s-club summary').first().evaluate(e=>e.scrollIntoView());
    await p.screenshot({path:path.join(output,'benefits-'+width+'-'+theme+'.png')});
    await p.tap('#navBack');
    await p.tap('#networkOpen');
    await snap('network','#techNetwork article');
    const root=p.locator('#techNetwork');
    await root.locator('summary').click();
    await root.locator('[name=trade]').fill('Υδραυλικός');
    await root.locator('[name=area]').fill('Νέα Σμύρνη');
    await root.locator('textarea').fill('Τοποθέτηση σωληνώσεων σε ανακαίνιση μπάνιου.');
    await root.locator('details button').click();
    await root.getByText('Προσομοίωση απάντησης τεχνικού').click();
    await root.locator('[name=at]').fill('2030-01-08T10:30');
    p.once('dialog',d=>d.accept());
    await root.getByText('Ανάθεση και ραντεβού').click();
    await snap('appointment','#techNetwork article');
    await p.evaluate(()=>sessionStorage.clear());
  }
}
