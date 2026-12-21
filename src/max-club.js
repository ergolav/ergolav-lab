import { perks, deals, sampleQR } from './max-club-data.js';
import { esc } from './html.js';

export function savings(uid, date=new Date(), store=()=>globalThis.localStorage){
  if(!uid) throw Error('Χρειάζεται λογαριασμός.');
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Athens',year:'numeric',month:'2-digit'}).formatToParts(date);
  const part=k=>parts.find(p=>p.type===k).value;
  const month=part('month')+'/'+part('year');
  const key=i=>'ergolav.max.club.'+uid+'.'+month+'.'+i;
  const used=i=>store().getItem(key(i))==='1';
  return {
    month,used,
    total:()=>perks.reduce((sum,p,i)=>sum+(used(i)?p[4]:0),0),
    set(i,value){
      if(!Number.isInteger(i) || i<0 || i>=perks.length) throw Error('Άγνωστη παροχή.');
      if(value) store().setItem(key(i),'1');
      else store().removeItem(key(i));
    }
  };
}

// Οι τρεις υποθετικές τιμές βασίζονται στο ίδιο κόστος ανά μονάδα. Δεν μεταβάλλουμε τη γραμμή.
export function compare({mat,qty}){
  if(!Number.isSafeInteger(mat) || mat<=0 || !Number.isFinite(qty) || qty<=0) return [];
  return [100,95,90].map((rate,i)=>{
    const price=Math.max(1,Math.round(mat*rate/100));
    return {supplier:'Προμηθευτής '+['Α','Β','Γ'][i],price,total:Math.round(price*qty)};
  }).sort((a,b)=>a.price-b.price);
}

// Σειρά ίδια με τις οκτώ κατηγορίες του demo.
const symbols=[
  'M3 21h12M5 21V4h9v17M5 11h9m0 2h2a2 2 0 012 2v2a1.5 1.5 0 003 0V9l-4-4m4 6h-3V7',
  'M14 6a5 5 0 00-5 7l-6 6 2 2 7-6a5 5 0 007-6l-4 3-3-3 3-3z',
  'M21 12a9 9 0 11-18 0 9 9 0 0118 0M17 12a5 5 0 11-10 0 5 5 0 0110 0M12 10v4m-2-2h4',
  'M3 17V6h12v11H9m-6 0h2m10-9h3l3 5v4h-1m-6 0h2m-7 0a2 2 0 11-4 0 2 2 0 014 0m11 0a2 2 0 11-4 0 2 2 0 014 0',
  'M9 4a3 3 0 006 0l6 3-2 5-3-1v9H8v-9l-3 1-2-5z',
  'M4 5h8v7l7 2q2 1 2 5H3zM4 16h16M9 9h3m-3 3h3',
  'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1',
  'M3 4h18v13H3zM7 21v-4m10 4v-4M7 9h10M7 12h6'
];
function icon(path){
  return `<span class="perk-art" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></span>`;
}
function summary(title,offer,path){
  return '<summary>'+icon(path)+'<span><b>'+esc(title)+'</b><span>'+esc(offer)+'</span></span></summary>';
}

export function mountClub({show,cta,profile,uid,current,eur,lines}){
  const button=document.createElement('button');
  button.type='button';
  button.id='clubOpen';
  button.className='ghost wide';
  button.textContent='Club · Προνόμια και εξοικονόμηση';
  const home=document.getElementById('s-start'), switcher=home.querySelector('.role-change');
  if(switcher) switcher.after(button);
  else home.prepend(button);
  const screen=document.createElement('section');
  screen.className='screen';
  screen.id='s-club';
  document.querySelector('main').append(screen);
  const note = 'Δοκιμαστικά δεδομένα · Οι εκπτώσεις και οι συνεργάτες είναι υποθετικοί. Η κάρτα δεν εξαργυρώνεται.';
  function comparison(row){
    const offers=compare(row);
    if(!offers.length) return '';
    return '<details class="card"><summary>'+esc(row.name)+' · '+row.qty+' '+esc(row.unit)+'</summary>'+
      offers.map(o=>'<p><b>'+o.supplier+'</b> · '+eur(o.price)+' / '+esc(row.unit)+' · Σύνολο '+eur(o.total)+'</p>').join('')+
      '<p>Διαφορά στο σύνολο '+eur(offers.at(-1).total-offers[0].total)+'</p></details>';
  }
  const prices=document.createElement('details');
  prices.id='clubCompare';
  prices.className='card';
  prices.innerHTML='<summary>Club · Σύγκριση υλικών (δοκιμή)</summary><p>Υποθετικά κόστη για την ίδια ποσότητα, πριν από ΦΠΑ. Δεν αλλάζουν την προσφορά. Ο προμηθευτής δεν εμφανίζεται στο PDF.</p><div></div>';
  prices.ontoggle=()=>{
    if(prices.open && current()) prices.querySelector('div').innerHTML=lines().map(comparison).join('') || '<p>Έλεγξε πρώτα τις ποσότητες και τις τιμές.</p>';
  };
  document.getElementById('lines').after(prices);
  const invalidate=()=>{prices.open=false;prices.querySelector('div').replaceChildren();};
  function example(row){
    const offers=compare(row);
    return '<details class="card club-example">'+
      summary(row.name,row.qty+' '+row.unit+' · χωρίς ΦΠΑ','M3 20h18M6 16v-5m6 5V4m6 12V8')+
      offers.map(o=>'<div class="club-price"><span>'+o.supplier+'<small>'+eur(o.price)+' / '+row.unit+'</small></span><strong>'+eur(o.total)+'</strong></div>').join('')+
      '<div class="club-price">Διαφορά<strong>'+eur(offers.at(-1).total-offers[0].total)+'</strong></div></details>';
  }
  function render(){
    if(!current()) return;
    screen.innerHTML=`
      <h1 tabindex="-1">ergolav Club</h1>

      <div class="club-pass"><div><small>ΚΑΡΤΑ ΜΕΛΟΥΣ</small>
        <h2>${esc(profile()?.name || 'Μέλος')}</h2><span>MAX &nbsp; / &nbsp; DEMO 024</span></div>
        <img width="100" height="100" src="${sampleQR}" alt="Δοκιμαστικό QR μέλους 024"></div>
      <div class="card" role="status" id="clubTotal"></div>
      <p class="club-note">${note}</p>
      <h2>Καθημερινά έξοδα</h2>
      <p class="privacy">Μία χρήση ανά κατηγορία τον μήνα, μόνο στη συσκευή ανά λογαριασμό. Πάτησε ξανά για αναίρεση.</p>
      ${perks.map(([title,offer,partner,terms,value,calc],i)=>`
        <details class="card">${summary(title,offer,symbols[i])}
        <p>${esc(partner)} · ${esc(terms)}</p><p>${esc(calc)} · ${eur(value)}</p>
        <button type="button" class="ghost wide" data-perk="${i}">Δοκιμή χρήσης</button></details>`).join('')}
      <h2>Παροχές προμηθευτών</h2>
      ${deals.map(([title,offer,terms])=>'<details class="card">'+summary(title,offer,'M3 4h10l8 8-9 9-9-9zM8 8h1')+'<p>'+esc(terms)+'</p></details>').join('')}
      <h2>Σύγκριση τιμών υλικών</h2>
      <p>Δοκιμαστικό παράδειγμα πριν από ΦΠΑ. Για τα δικά σου υλικά άνοιξε τη σύγκριση στον έλεγχο της προσφοράς.</p>
      ${example({name:'Πλακάκι 30×60',mat:1500,qty:12,unit:'τ.μ.'})}`;
    const total=screen.querySelector('#clubTotal');
    function update(index,enable){
      if(!current()) return;
      try{
        const meter=savings(uid);
        if(index!==undefined) meter.set(index,enable);
        total.innerHTML='<span>Εξοικονόμηση · '+meter.month+'<small>Δοκιμαστική χρήση</small></span><strong>'+eur(meter.total())+'</strong>';
        for(const b of screen.querySelectorAll('[data-perk]')){
          const i=Number(b.dataset.perk),used=meter.used(i);
          b.setAttribute('aria-pressed',String(used));
          b.textContent=used?'✓ Χρησιμοποιήθηκε · Αναίρεση':'Δοκιμή χρήσης';
          b.setAttribute('aria-label',b.textContent+' · '+perks[i][0]);
          b.onclick=()=>update(i,!used);
        }
      } catch {
        total.textContent='Η αποθήκευση δεν είναι διαθέσιμη. Έλεγξε τη μνήμη της συσκευής.';
        total.scrollIntoView({block:'center'});
      }
    }
    update();
    show('s-club','Club');
    cta(null);
    screen.querySelector('h1').focus();
  }
  button.onclick=render;
  return {invalidate};
}
