import { network, NetworkNotice, DEMO_TECH } from './max-network.js';
import { esc } from './html.js';

/** Τώρα, σε τοπική ώρα, όπως το γράφει ένα πεδίο datetime-local. */
export const localNow = (now=new Date()) => new Date(+now-now.getTimezoneOffset()*60e3).toISOString().slice(0,16);

export function mountNetwork({show,cta,screen,requester,connection}){
  const api = network(connection);
  const tech = screen('s-network','<h1 tabindex="-1">Network</h1><div id="techNetwork"></div>');
  for(const s of [tech,requester]) s.classList.add('network-ui');
  const open = document.createElement('button');
  open.type='button';
  open.id='networkOpen';
  open.className='ghost wide';
  open.textContent='Network · Δουλειές και συνεργασίες';
  document.getElementById('s-start').querySelector('.role-change').after(open);
  const help = api.local
    ? 'Δοκιμή σε αυτή την καρτέλα. Οι αγγελίες και απαντήσεις δεν αποστέλλονται. Χρησιμοποίησε μόνο πλασματικά στοιχεία.'
    : 'Δοκιμαστική βάση dev. Τα μέλη βλέπουν τις αγγελίες. Μην γράφεις προσωπικά στοιχεία ή διεύθυνση.';
  const glyph=path=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="'+path+'"/></svg>';
  function board(root,kind){
    const partner = kind==='partner';
    root.className='network-board';
    root.innerHTML = `
      <p class="topbar warn">${help}</p>
      <details class="card">
        <summary>${partner?'Νέα αγγελία συνεργασίας':'Νέο αίτημα'}</summary>
        <form>
          <div class="field"><label>Ειδικότητα<input name="trade" required minlength="2" maxlength="50" placeholder="π.χ. Υδραυλικός"></label></div>
          <div class="field"><label>Περιοχή στην Αθήνα<input name="area" required minlength="2" maxlength="60" placeholder="π.χ. Παγκράτι"></label></div>
          <div class="field"><label>Περιγραφή<textarea name="description" rows="3" required minlength="5" maxlength="400"></textarea></label></div>
          <button type="submit" class="primary">${api.local?'Προσθήκη στη δοκιμή':'Δημοσίευση στη dev'}</button>
        </form>
      </details>
      <button class="ghost wide" type="button" data-refresh>Ανανέωση</button>
      <p role="status" tabindex="-1"></p><div data-posts></div>`;
    const refresh=root.querySelector('[data-refresh]');
    refresh.setAttribute('aria-label','Ανανέωση');
    refresh.title='Ανανέωση';
    refresh.innerHTML=glyph('M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0115 3M4 13a8 8 0 0015 3');
    root.prepend(refresh);
    root.querySelector('summary').insertAdjacentHTML('afterbegin',glyph('M12 5v14M5 12h14'));
    if(api.local) root.querySelector('.warn').textContent='Δοκιμή μόνο στην καρτέλα. Χωρίς αποστολή. Βάλε μόνο πλασματικά στοιχεία.';
    // Τα αληθινά αιτήματα είναι στην άλλη έκδοση: χωρίς αυτό, όποιος τα περιμένει εδώ βλέπει μόνο παραδείγματα.
    if(connection.requests) root.querySelector('.warn').insertAdjacentHTML('afterend',
      partner ? '<a class="ghost wide net-real" href="?preview=play&amp;job=">Δες τα αληθινά αιτήματα πελατών</a>' : '<a class="ghost wide net-real" href="?preview=play">Στείλε αληθινό αίτημα</a>');
    const posts = root.querySelector('[data-posts]'), status = root.querySelector('[role=status]');
    const form = root.querySelector('form');
    let busy = false, alias = '';      // alias: το ψευδώνυμο γράφεται μία φορά, μόνο στη μνήμη της σελίδας
    async function run(action, success=''){
      if(busy) return;
      busy=true;
      const focusResult=!!action || root.contains(document.activeElement);
      let committed=false;
      const controls=root.querySelectorAll('button,input,textarea');
      controls.forEach(b=>b.disabled=true);
      status.textContent='Φόρτωση…';
      root.setAttribute('aria-busy','true');
      try {
        if(action){ await action(); committed=true; }
        const data = await api.list();
        if(!connection.current()){ posts.replaceChildren(); return; }
        posts.replaceChildren();
        const mine = data.requests.filter(r=>r.owner_id===api.uid && r.kind===kind);
        function group(text,rows,asTech=false){
          const h = document.createElement('h2');
          const count=document.createElement('span');
          count.textContent=String(rows.length);
          h.replaceChildren(text,' ',count);
          posts.append(h);
          for(const row of rows) posts.append(card(row,data,asTech));
        }
        if(mine.length) group(partner?'Οι συνεργασίες μου':'Τα αιτήματά μου',mine);
        // Στην προσομοίωση πελάτης και τεχνικός είναι ο ίδιος λογαριασμός: το αίτημα που έγραψε ως πελάτης φαίνεται και εδώ.
        if(partner) group('Δουλειές και συνεργασίες',data.requests.filter(r=>r.owner_id===api.uid ? api.local && r.kind==='job' :
          !r.booked || data.bookings.some(b=>b.request_id===r.id && b.tech_id===api.uid)),true);
        status.textContent = success || (posts.querySelector('article') ? '' : partner ? 'Δεν υπάρχουν ακόμα καταχωρίσεις.' : 'Δεν έχεις αίτημα ακόμα. Πάτα «Νέο αίτημα» για το πρώτο.');
      } catch(e){
        if(!action || committed || !connection.current()) posts.replaceChildren();
        status.textContent=committed ? 'Η ενέργεια αποθηκεύτηκε. Πάτησε Ανανέωση για να δεις τις αλλαγές.'
          : e instanceof NetworkNotice ? e.message : 'Η ενέργεια απέτυχε. Έλεγξε τη σύνδεση και τον διαθέσιμο χώρο.';
      } finally {
        busy=false;
        controls.forEach(b=>b.disabled=false);
        root.removeAttribute('aria-busy');
        if(focusResult && root.closest('.screen.on') &&
           (document.activeElement===document.body || root.contains(document.activeElement))){
          if(!status.textContent) status.textContent='Η λίστα ανανεώθηκε.';
          status.focus();
        }
      }
    }
    /** asTech: όπως το βλέπει ο τεχνικός, κι ας είναι δικό του αίτημα (μόνο στην προσομοίωση). */
    function card(row,data,asTech=false){
      const el = document.createElement('article');
      const own = row.owner_id===api.uid, mine = own && !asTech, me = own ? DEMO_TECH : api.uid;
      const replies = data.replies.filter(r=>r.request_id===row.id);
      const booking = data.bookings.find(b=>b.request_id===row.id);
      el.className='card';
      el.innerHTML = `<small>${row.kind==='partner'?'Συνεργασία τεχνικών':'Εργασία'} · ${esc(row.area)}</small>
        <h3>${esc(row.trade)}</h3><p>${esc(row.description)}</p>`;
      const type=row.kind==='partner'?'Συνεργασία':own && asTech?'Δικό σου αίτημα':'Αίτημα';
      const symbol=booking?'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M9 15l2 2 4-4':
        row.kind==='partner'?'M12 8a3.5 3.5 0 11-7 0 3.5 3.5 0 017 0M2 20a6.5 6.5 0 0113 0M16 5a3 3 0 010 6m1 3a5 5 0 015 5':
        'M3 10l9-7 9 7v11h-7v-7h-4v7H3z';
      el.dataset.kind=booking?'booked':row.kind;
      el.querySelector('small').innerHTML=glyph(symbol)+'<span>'+type+'</span><span>'+esc(row.area)+'</span>';
      if(booking){
        const who = replies.find(r=>r.tech_id===booking.tech_id);
        const info=document.createElement('p');
        const assigned='Ανάθεση · '+(mine?who?.alias || 'Τεχνικός':'Σε εσένα');
        const date=new Date(booking.appointment).toLocaleString('el-GR',{dateStyle:'medium',timeStyle:'short'});
        info.className='appointment';
        const time=document.createElement('time');
        time.dateTime=booking.appointment;
        time.textContent=date;
        info.append(assigned,document.createElement('br'),'Ραντεβού',time);
        el.append(info);
      } else if(row.booked) el.append('Έγινε ανάθεση.');
      else if(mine){
        if(!replies.length){
          el.append('Αναμονή απαντήσεων');
          if(api.local){
            const b=document.createElement('button');
            b.type='button'; b.className='ghost wide'; b.textContent='Προσομοίωση απάντησης τεχνικού';
            b.onclick=()=>run(()=>api.reply(row.id,'Τεχνικός Α',true),'Νέα δοκιμαστική απάντηση.');
            el.append(b);
          }
        }
        for(const reply of replies){
          const f=document.createElement('form');
          f.innerHTML=`<b>${esc(reply.alias)} · Διαθέσιμος</b>
            <div class="field"><label>Ραντεβού · τοπική ώρα<input name="at" type="datetime-local" required></label></div>
            <button type="submit" class="primary">Ανάθεση και ραντεβού</button>`;
          // Παρελθόν δεν διαλέγεται: το λέει το ίδιο το πεδίο, πριν από την επιβεβαίωση.
          const at=f.elements.namedItem('at'), soonest=()=>{ at.min=localNow(); };
          soonest();
          at.onfocus=soonest;
          f.onsubmit=e=>{
            e.preventDefault();
            if(confirm('Ανάθεση στον τεχνικό '+reply.alias+' για το επιλεγμένο ραντεβού;'))
              run(()=>api.book(row.id,reply.tech_id,at.value),'Η ανάθεση ολοκληρώθηκε.');
          };
          el.append(f);
        }
      } else if(replies.some(r=>r.tech_id===me)) el.append('Δήλωσες διαθεσιμότητα.');
      else {
        const f=document.createElement('form');
        f.innerHTML='<div class="field"><label>Ψευδώνυμο τεχνικού<input name="alias" minlength="2" maxlength="40" required autocomplete="off"></label></div><button class="primary" type="submit">Είμαι διαθέσιμος</button>';
        const name=f.elements.namedItem('alias');
        name.value=alias;
        f.onsubmit=e=>{ e.preventDefault(); run(async()=>{ await api.reply(row.id,name.value,own); alias=name.value.trim(); },'Η διαθεσιμότητα καταχωρίστηκε.'); };
        el.append(f);
      }
      for(const b of el.querySelectorAll('button')){
        const alias=b.closest('form')?.querySelector('b')?.textContent;
        b.setAttribute('aria-label',[b.textContent,row.trade,row.area,alias].filter(Boolean).join(' · '));
      }
      return el;
    }
    form.onsubmit=e=>{
      e.preventDefault();
      const fields=Object.fromEntries(new FormData(form));
      run(async()=>{
        await api.create(kind,fields);
        form.reset();
        form.parentElement.open=false;
      },'Η καταχώριση αποθηκεύτηκε.');
    };
    root.querySelector('[data-refresh]').onclick=()=>run();
    return ()=>run();
  }
  const loadTech=board(tech.querySelector('#techNetwork'),'partner');
  requester.querySelector('.lede').textContent='Βρες τεχνικό για το έργο σου στην Αθήνα.';
  const loadMine=board(requester.querySelector('#requesterHome'),'job');
  open.onclick=()=>{show('s-network','Network');cta(null);tech.querySelector('h1').focus();loadTech();};
  return loadMine;
}
