import qrcode from './qr-2.0.4.js';

// Η ίδια ακριβώς επαφή για το αρχείο και το QR. Ποτέ το email σύνδεσης.
const clean = value => String(value || '').replace(/[\x00-\x1f\x7f]/g,' ').trim();
const field = value => clean(value).replace(/[\\;,]/g,'\\$&');
export function vcard({name,trade,phone,email,areas}){
  return ['BEGIN:VCARD','VERSION:3.0','FN:'+field(name),'N:'+field(name)+';;;;',
    trade && 'TITLE:'+field(trade),phone && 'TEL;TYPE=WORK:'+field(phone),
    email && 'EMAIL;TYPE=WORK:'+field(email),areas && 'NOTE:'+field(areas),'END:VCARD','']
    .filter(x=>typeof x==='string' && x!=='').join('\r\n')+'\r\n';
}

export function googleReview(value){
  try{
    const url=new URL(value);
    if(url.protocol!=='https:' || url.username || url.password || url.port) return '';
    const ok=(url.hostname==='g.page' && /^\/r\/[\w-]+\/review\/?$/.test(url.pathname)) ||
      (url.hostname==='search.google.com' && url.pathname==='/local/writereview' && /^[\w-]+$/.test(url.searchParams.get('placeid') || ''));
    return ok ? url.href : '';
  }catch{ return ''; }
}

export function contactQR(text){
  qrcode.stringToBytes=s=>Array.from(new TextEncoder().encode(s));
  const qr=qrcode(0,'M');
  qr.addData(text,'Byte');
  qr.make();
  return qr;
}

function draw(canvas,text){
  const qr=contactQR(text);
  const size=qr.getModuleCount(), step=6;
  canvas.width=canvas.height=(size+8)*step;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='black';
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    if(qr.isDark(y,x)) ctx.fillRect((x+4)*step,(y+4)*step,step,step);
  }
}

export function openContact({show,cta,profile,uid,current}){
  if(current()!==uid || !profile) return;
  const screen=document.getElementById('s-contact') || document.createElement('section');
  screen.id='s-contact';
  screen.className='screen';
  if(!screen.isConnected) document.querySelector('main').append(screen);
  screen.innerHTML=`
    <h1 tabindex="-1">Επαγγελματική κάρτα</h1>
    <p class="privacy">Το QR και το αρχείο περιέχουν την επωνυμία, την ειδικότητα και όσα επιλέξεις παρακάτω. Δεν προστίθενται στα PDF.</p>
    <h2></h2>
    <form autocomplete="off">
      <label><input name="phone" type="checkbox"> <span></span></label>
      <label>Επαγγελματικό email (προαιρετικό)<input type="email" name="email" maxlength="100"></label>
      <label>Περιοχές εξυπηρέτησης (προαιρετικό)<input name="areas" maxlength="100"></label>
      <button class="ghost wide" type="submit">Δημιουργία κάρτας</button>
    </form>
    <div id="cardPreview" hidden>
      <canvas role="img" aria-label="QR αποθήκευσης επαγγελματικής επαφής"></canvas>
      <button class="ghost wide" id="downloadVcf" type="button">Αποθήκευση επαφής (.vcf)</button>
    </div>
    <p role="status" tabindex="-1"></p>
    <h2>Ζήτησε αξιολόγηση Google</h2>
    <p class="privacy">Προεπισκόπηση μόνο. Ο σύνδεσμος μένει σε αυτή την καρτέλα. Δεν στέλνεται μήνυμα.</p>
    <label>Σύνδεσμος αξιολόγησης<input id="reviewUrl" type="url" autocomplete="off" maxlength="350" placeholder="https://g.page/r/…/review"></label>
    <button class="ghost wide" id="reviewPrepare" type="button">Ετοίμασε μήνυμα</button>
    <label hidden id="reviewDraft">Μήνυμα για αντιγραφή<textarea rows="7"></textarea></label>
  `;
  const find=s=>screen.querySelector(s);
  find('h2').textContent=[profile.name,profile.trade].filter(Boolean).join(' · ');
  const form=find('form'), {phone,email,areas}=form.elements;
  phone.parentElement.hidden=!profile.phone;
  find('span').textContent='Συμπερίληψη τηλεφώνου '+(profile.phone || '');
  const preview=find('#cardPreview'), status=find('[role=status]');
  let card='';
  form.oninput=()=>{preview.hidden=true; card=''; status.textContent='';};
  form.onsubmit=e=>{
    e.preventDefault();
    if(current()!==uid) return;
    card=vcard({name:profile.name,trade:profile.trade,phone:phone.checked?profile.phone:'',
      email:email.value,areas:areas.value});
    draw(find('canvas'),card);
    preview.hidden=false;
    status.textContent='Η κάρτα είναι έτοιμη. Σκάναρε το QR ή αποθήκευσε την επαφή.';
    status.focus();
  };
  find('#downloadVcf').onclick=()=>{
    if(!card || current()!==uid) return;
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([card],{type:'text/vcard;charset=utf-8'}));
    a.download='ergolav.vcf';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  const key='ergolav.max.review.'+uid;
  const url=find('#reviewUrl'), draft=find('#reviewDraft'), text=find('textarea');
  try{ url.value=googleReview(sessionStorage.getItem(key)); }catch{}
  url.oninput=()=>{
    draft.hidden=true;
    text.value='';
    url.setCustomValidity('');
    try{ sessionStorage.removeItem(key); }catch{}
  };
  find('#reviewPrepare').onclick=()=>{
    if(current()!==uid) return;
    const link=googleReview(url.value);
    if(!link){
      url.setCustomValidity('Βάλε σύνδεσμο g.page/r/…/review ή search.google.com/local/writereview με placeid.');
      url.reportValidity();
      return;
    }
    try{ sessionStorage.setItem(key,link); }catch{}
    draft.hidden=false;
    text.value='Ευχαριστώ για τη συνεργασία! Θα εκτιμούσα μια αξιολόγηση της εμπειρίας σας στο Google.\n\n'+link+'\n\n'+profile.name;
    text.focus();
    text.select();
  };
  show(screen.id,'Κάρτα');
  cta(null);
  find('h1').focus();
}
