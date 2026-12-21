// Χειρόγραφο βιβλίο έργου του εσωτερικού Max. Όλα τα ποσά είναι τελικά, σε λεπτά.
import { athensDate } from './dates.js';
import { UUID } from './history.js';

const valid = id => typeof id === 'string' && UUID.test(id);
const money = n => Number.isSafeInteger(n) && n >= 0 && n < 1e11;
const prefix = uid => 'ergolav.max.job.' + uid + '.';
const problem = () => { throw Error('Δεν μπορώ να διαβάσω την εργασία. Δεν άλλαξε τίποτα.'); };

export function parseAmount(input){
  const m = /^(\d{1,9})(?:[,.](\d{1,2}))?$/.exec(String(input).trim());
  if(!m) return null;
  const cents = Number(m[1])*100 + Number((m[2] || '').padEnd(2,'0'));
  return cents > 0 ? cents : null;
}

export function totals(book){
  if(!money(book?.base) || !Array.isArray(book.entries) || !Number.isSafeInteger(book.no) || book.no < 1) problem();
  let extra = 0, pending = 0, paid = 0;
  for(const e of book.entries){
    if(!money(e?.amount) || !e.amount || !Number.isSafeInteger(e.at) || e.at <= 0 || e.at > 8640000000000000) problem();
    if(e.kind === 'extra'){
      if(typeof e.note !== 'string' || !e.note.trim() || e.note.length > 100 || typeof e.approved !== 'boolean') problem();
      if(e.approved) extra += e.amount;
      else pending += e.amount;
    } else if(e.kind === 'deposit' || e.kind === 'receipt') paid += e.amount;
    else problem();
  }
  const total = book.base + extra;
  if(!money(total) || !money(pending) || !money(paid)) problem();
  if(paid > total) throw Error('Το ποσό ξεπερνά το υπόλοιπο της εργασίας.');
  return {extra, pending, total, paid, due:total-paid};
}

export function change(book, action, at = Date.now()){
  totals(book);
  const entries = book.entries.slice();
  if(action.kind === 'approve' || action.kind === 'remove'){
    const e = entries[action.index];
    if(!Number.isInteger(action.index) || !e) problem();
    if(action.kind === 'remove') entries.splice(action.index,1);
    else {
      if(e.kind !== 'extra' || e.approved) problem();
      entries[action.index] = {...e, approved:true};
    }
  } else {
    const amount = parseAmount(action.input);
    if(!amount) throw Error('Γράψε θετικό ποσό χωρίς διαχωριστικό χιλιάδων, π.χ. 120,50.');
    const e = {kind:action.kind,amount,at};
    if(e.kind === 'extra'){
      e.note = String(action.note ?? '').trim();
      if(!e.note || e.note.length > 100) throw Error('Γράψε περιγραφή της έξτρα εργασίας έως 100 χαρακτήρες.');
      e.approved = false;
    }
    entries.push(e);
  }
  const next = {...book,entries};
  totals(next);
  return next;
}

// Δεν γράφουμε ποτέ στην προσφορά ή στην υπογραφή. Το αρχικό ποσό παγώνει στην πρώτη καταχώριση.
export function readJobs(uid, quotes, store = globalThis.localStorage){
  if(!valid(uid)) problem();
  const p = prefix(uid), byId = new Map(), jobs = [];
  for(const q of quotes) if(valid(q.id)) byId.set(q.id,q);
  for(let i=0;i<store.length;i++){
    const key = store.key(i);
    if(!key?.startsWith(p)) continue;
    const id = key.slice(p.length);
    if(!valid(id)) continue;
    const raw = store.getItem(key);
    let book;
    try { book = JSON.parse(raw); } catch { problem(); }
    const quote = byId.get(id);
    jobs.push({uid,id,quote,raw,book,sums:totals(book)});
    byId.delete(id);
  }
  for(const [id,quote] of byId){
    if(quote.status !== 'won') continue;
    const book = {no:quote.no,base:quote.sum.total,entries:[]};
    jobs.push({uid,id,quote,raw:null,book,sums:totals(book)});
  }
  return jobs.sort((a,b)=>b.book.no-a.book.no);
}

export async function saveJob(job,action,viewer,getQuote,store = globalThis.localStorage,locks = globalThis.window?.navigator?.locks){
  if(!valid(job?.uid) || !valid(job.id)) problem();
  const key = prefix(job.uid)+job.id;
  const commit = () => {
    const q = getQuote(job.id);
    if(viewer() !== job.uid || store.getItem(key) !== job.raw ||
      (job.raw === null && (q?.status !== 'won' || q.sum.total !== job.book.base))){
      throw Error('Η εργασία άλλαξε. Άνοιξέ την ξανά.');
    }
    const next = change(job.book,action);
    if(!next.entries.length) store.removeItem(key);
    else store.setItem(key,JSON.stringify(next));
  };
  if(locks?.request) await locks.request(key,async () => commit());
  else commit();
}

export function workMonth(quotes,jobs,now){
  const month=athensDate(+now).slice(0,7);
  const recent=entry=>athensDate(entry.at).startsWith(month);
  const created=quotes.filter(recent);
  const result={month,count:created.length,won:created.filter(q=>q.status==='won').length,extra:0,paid:0};
  for(const {book} of jobs){
    for(const entry of book.entries.filter(recent)){
      if(entry.kind==='extra'){
        if(entry.approved) result.extra+=entry.amount;
      } else result.paid+=entry.amount;
    }
  }
  return result;
}
