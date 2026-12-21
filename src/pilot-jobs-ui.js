import { esc } from './html.js';
import { readJobs, saveJob, workMonth } from './pilot-jobs.js';

const label = {extra:'Έξτρα εργασία',deposit:'Προκαταβολή',receipt:'Είσπραξη'};
const date = at => new Date(at).toLocaleDateString('el-GR',{timeZone:'Europe/Athens'});
const title = ({book,quote}) => 'Προσφορά ' + book.no + (quote?.client ? ' · ' + quote.client : '');

export function mountJobs({viewer,quotes,getQuote,show,cta,eur,preview=false,savings}){
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'jobsOpen';
  button.className = 'ghost';
  button.textContent = 'Εργασίες / εισπράξεις';
  document.getElementById('startGrid').append(button);
  const screen = document.createElement('section');
  screen.id = 's-jobs';
  screen.className = 'screen';
  document.querySelector('main').append(screen);
  let selected = null, version = 0;
  function reset(){
    version++;
    selected = null;
    screen.replaceChildren();
  }
  function open(id, notice = ''){
    reset();
    const uid = viewer();
    const current = version;
    show('s-jobs','Εργασίες');
    cta(null);
    const heading = document.createElement('h1');
    heading.textContent = 'Εργασίες / εισπράξεις';
    heading.tabIndex = -1;
    screen.append(heading);
    heading.focus();
    const msg = document.createElement('p');
    msg.setAttribute('role','status');
    msg.textContent = notice;
    screen.append(msg);
    if(preview){
      const warning = document.createElement('p');
      warning.className = 'topbar warn';
      warning.textContent = 'Δοκιμή Max · Οι κινήσεις μένουν μόνο σε αυτή την καρτέλα, χωριστά από το pilot. Χρησιμοποίησε πλασματικά ποσά.';
      screen.append(warning);
    }
    let list, all;
    try {
      all = quotes();
      list = readJobs(uid,all,preview ? sessionStorage : undefined);
    }
    catch {
      msg.textContent = 'Δεν ήταν δυνατή η ανάγνωση των εργασιών. Έλεγξε τον λογαριασμό και τη μνήμη της συσκευής.';
      return;
    }
    const job = list.find(j => j.id === id);
    if(!job){
      if(preview){
        const report = document.createElement('details');
        report.id='workMonth';
        report.className='card';
        const summary=document.createElement('summary');
        summary.textContent='Ο μήνας μου · Δοκιμή';
        report.append(summary);
        report.ontoggle=()=>{
          if(!report.open || viewer()!==uid || current!==version) return;
          report.replaceChildren(summary);
          const now=new Date();
          const m=workMonth(all,list,now);
          const row=(label,value)=>{
            const p=document.createElement('p');
            p.textContent=label+' · '+value;
            report.append(p);
          };
          row('Μήνας Ελλάδας',m.month);
          row('Νέες προσφορές',m.count);
          row('Από αυτές κλεισμένες',m.won);
          row('Εγκεκριμένα έξτρα με καταχώριση τον μήνα',eur(m.extra));
          row('Εισπράξεις μαζί με προκαταβολές',eur(m.paid));
          if(savings){
            try { row('Υποθετικό όφελος Club',eur(savings(uid,now).total())); }
            catch { row('Club','Η αποθήκευση δεν είναι διαθέσιμη.'); }
          }
        };
        screen.append(report);
      }
      const help = document.createElement('p');
      help.className = 'lede';
      help.textContent = 'Για νέα εργασία πήγαινε στις Προσφορές → Κατάσταση → Κλείστηκε.';
      screen.append(help);
      for(const row of list){
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ghost wide';
        b.textContent = title(row) + ' · ' + (row.sums.due ? 'Υπόλοιπο ' + eur(row.sums.due) : 'Εξοφλήθηκε') +
          (row.sums.pending ? ' · Σε αναμονή ' + eur(row.sums.pending) : '') +
          (row.quote?.status === 'won' ? '' : ' · Εκτός κλεισμένων');
        b.onclick = () => open(row.id);
        screen.append(b);
      }
      return;
    }
    selected = id;
    const {book,sums,quote} = job;
    heading.textContent = title(job);
    const card = document.createElement('div');
    card.className = 'card';
    const line = (k,v) => '<div class="stat"><span>'+k+'</span><b>'+eur(v)+'</b></div>';
    card.innerHTML = '<strong id="jobDue">Υπόλοιπο ' + eur(sums.due) + '</strong>' +
      line('Αρχική συμφωνία',book.base) + line('Εγκεκριμένα έξτρα',sums.extra) +
      line('Σύνολο',sums.total) + line('Έχεις λάβει',sums.paid) + line('Εκκρεμή έξτρα',sums.pending);
    screen.append(card);
    if(quote?.status !== 'won' || quote.sum.total !== book.base){
      const warning = document.createElement('p');
      warning.textContent = 'Η προσφορά άλλαξε ή δεν είναι πια στις κλεισμένες. Κρατήσαμε τα ποσά της εργασίας. Έλεγξέ τα πριν συνεχίσεις.';
      screen.append(warning);
    }
    const form = document.createElement('form');
    form.innerHTML = '<p class="privacy">Μόνο καταγραφή στη συσκευή, χωρίς χρέωση ή έκδοση απόδειξης. Οι κινήσεις μένουν και μετά τη διαγραφή προσφοράς. Μη γράφεις προσωπικά στοιχεία. Ποσά με ΦΠΑ.</p>' +
      '<div class="field"><label for="jobKind">Κίνηση</label><select id="jobKind"><option value="extra">Έξτρα εργασία</option><option value="deposit">Προκαταβολή</option><option value="receipt">Είσπραξη</option></select></div>' +
      '<div class="field"><label for="jobNote">Περιγραφή έξτρα εργασίας</label><input id="jobNote" required maxlength="100" autocomplete="off"></div>' +
      '<div class="field"><label for="jobAmount">Ποσό (€)</label><input id="jobAmount" required inputmode="decimal" autocomplete="off" maxlength="12" placeholder="0,00"></div>' +
      '<button class="primary" type="submit">Καταχώριση</button><p role="alert"></p>';
    screen.append(form);
    const kind = form.querySelector('select'), note = form.querySelector('#jobNote');
    kind.onchange = () => {
      note.parentElement.hidden = kind.value !== 'extra';
      note.required = !note.parentElement.hidden;
    };
    let busy = false;
    async function apply(action){
      if(busy || current !== version || uid !== viewer()) return;
      busy = true;
      try {
        await saveJob(job,action,viewer,getQuote,preview ? sessionStorage : undefined);
        if(current === version && screen.classList.contains('on')) open(id,preview ? 'Η αλλαγή αποθηκεύτηκε στην καρτέλα.' : 'Η αλλαγή αποθηκεύτηκε στη συσκευή.');
      } catch(e){
        const error = form.querySelector('[role=alert]');
        error.textContent = e instanceof DOMException ? 'Δεν αποθηκεύτηκε. Έλεγξε τη μνήμη της συσκευής.' : e.message;
        error.scrollIntoView({block:'center'});
      } finally { busy = false; }
    }
    form.onsubmit = e => {
      e.preventDefault();
      apply({kind:kind.value,note:note.value,input:form.querySelector('#jobAmount').value});
    };
    book.entries.forEach((entry,index) => {
      const row = document.createElement('div');
      row.className = 'card';
      row.innerHTML = '<b>'+label[entry.kind]+' · '+eur(entry.amount)+'</b><p>'+date(entry.at)+'</p>' +
        (entry.kind === 'extra' ? '<p>'+esc(entry.note)+' · '+(entry.approved?'Εγκρίθηκε':'Σε αναμονή')+'</p>' : '');
      function add(text,kind,question){
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.className = 'ghost wide';
        b.onclick = () => { if(confirm(question)) apply({kind,index}); };
        row.append(b);
      }
      if(entry.kind === 'extra' && !entry.approved) add('Ο πελάτης το ενέκρινε','approve','Ενέκρινε ο πελάτης τα επιπλέον '+eur(entry.amount)+';');
      add('Αφαίρεση κίνησης','remove','Αφαίρεση της κίνησης '+eur(entry.amount)+'; Το υπόλοιπο θα υπολογιστεί ξανά.');
      screen.append(row);
    });
  }
  button.onclick = () => open();
  return {reset,back(){ if(selected){ open(); return true; } return false; }};
}
