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
  function render(){
    if(!current()) return;
    screen.innerHTML=`
      <h1 tabindex="-1">ergolav Club</h1>
      <p class="topbar warn">${note}</p>
      <div class="club-pass"><div><small>ΚΑΡΤΑ ΜΕΛΟΥΣ · DEMO 024</small>
        <h2>${esc(profile()?.name || 'Μέλος')}</h2><span>Δείγμα · Max</span></div>
        <img width="100" height="100" src="${sampleQR}" alt="Δοκιμαστικό QR μέλους 024"></div>
      <div class="card" role="status" id="clubTotal"></div>
      <p class="privacy">Μία δοκιμαστική χρήση ανά κατηγορία τον μήνα. Αποθηκεύεται μόνο στη συσκευή ανά λογαριασμό. Πάτησε ξανά για αναίρεση.</p>
      <h2>Καθημερινά έξοδα</h2>
      ${perks.map(([title,offer,partner,terms,value,calc],i)=>`
        <details class="card"><summary><b>${esc(title)}</b> · ${esc(offer)}</summary>
        <p>${esc(partner)} · ${esc(terms)}</p><p>${esc(calc)} · ${eur(value)}</p>
        <button type="button" class="ghost wide" data-perk="${i}">Δοκιμή χρήσης</button></details>`).join('')}
      <h2>Παροχές προμηθευτών</h2>
      ${deals.map(([title,offer,terms])=>'<details class="card"><summary><b>'+esc(title)+'</b> · '+esc(offer)+'</summary><p>'+esc(terms)+'</p></details>').join('')}
      <h2>Σύγκριση τιμών υλικών</h2>
      <p>Δοκιμαστικό παράδειγμα πριν από ΦΠΑ. Για τα δικά σου υλικά άνοιξε τη σύγκριση στον έλεγχο της προσφοράς.</p>
      ${comparison({name:'Πλακάκι 30×60',mat:1500,qty:12,unit:'τ.μ.'})}`;
    const total=screen.querySelector('#clubTotal');
    function update(index,enable){
      if(!current()) return;
      try{
        const meter=savings(uid);
        if(index!==undefined) meter.set(index,enable);
        total.textContent='Δοκιμαστική εξοικονόμηση · '+meter.month+' · '+eur(meter.total());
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
