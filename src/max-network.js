import { newId } from './history.js';

export const DEV = 'https://xykffuqjeruljtwpbrdf.supabase.co';
export class NetworkNotice extends Error {}
/** Ο τεχνικός της προσομοίωσης: απαντά στα αιτήματα που γράφονται ως πελάτης στην ίδια καρτέλα. */
export const DEMO_TECH = 'demo-tech';
const sample = () => ({
  requests:[
    {id:'sample1',owner_id:'demo-owner',kind:'job',trade:'Υδραυλικός',area:'Παγκράτι',description:'Επισκευή διαρροής στο κοινόχρηστο δίκτυο.'},
    {id:'sample2',owner_id:'demo-crew',kind:'partner',trade:'Ηλεκτρολόγος',area:'Κυψέλη',description:'Χρειάζομαι δεύτερο τεχνικό για ανακαίνιση δύο διαμερισμάτων.'}
  ],replies:[],bookings:[]
});
function clean(text,min,max){
  const value = String(text || '').trim();
  if(value.length < min || value.length > max) throw new NetworkNotice('Έλεγξε τα πεδία και το μήκος του κειμένου.');
  return value;
}
export function requestData(kind,fields){
  if(!['job','partner'].includes(kind)) throw new NetworkNotice('Άγνωστος τύπος αιτήματος.');
  return {kind,trade:clean(fields.trade,2,50),area:clean(fields.area,2,60),description:clean(fields.description,5,400)};
}
export function appointment(value, now=Date.now()){
  const time = new Date(value);
  if(!Number.isFinite(+time) || +time <= now) throw new NetworkNotice('Διάλεξε μελλοντική ημερομηνία και ώρα.');
  return time.toISOString();
}

export function network({uid, url, db, current, store=()=>globalThis.sessionStorage}){
  if(!uid) throw new NetworkNotice('Χρειάζεται σύνδεση.');
  const local = url !== DEV;
  const key = 'ergolav.max.network.' + uid;
  const check = () => { if(!current()) throw new NetworkNotice('Άλλαξε ο λογαριασμός.'); };
  async function client(){
    check();
    const conn = await db();
    check();
    if(conn?.userId !== uid || conn.client?.supabaseUrl?.replace(/\/$/,'') !== DEV) throw new NetworkNotice('Απαιτείται σύνδεση στη dev.');
    return conn.client;
  }
  async function result(query){
    const {data,error} = await query;
    check();
    if(error) throw new NetworkNotice('Η ενέργεια δεν ολοκληρώθηκε. Κάνε ανανέωση και έλεγξε την πρόσβαση στη dev.');
    return data;
  }
  function read(){
    check();
    const raw = store().getItem(key);
    if(raw==null) return sample();
    try {
      const data=JSON.parse(raw);
      if(['requests','replies','bookings'].every(k=>Array.isArray(data[k]) &&
        data[k].every(row=>row && typeof row==='object' && !Array.isArray(row)))) return data;
    } catch { /* Never display parser text, which may contain a private fragment. */ }
    throw new NetworkNotice('Δεν διαβάζεται η δοκιμή. Άνοιξε το Max σε νέα καρτέλα.');
  }
  function save(data){
    check();
    store().setItem(key,JSON.stringify(data));
  }
  return {
    local,uid,
    async list(){
      if(local) return read();
      const c = await client();
      const [requests,replies,bookings] = await Promise.all([
        result(c.from('max_requests').select('*').order('created_at',{ascending:false})),
        result(c.from('max_replies').select('*')), result(c.from('max_bookings').select('*'))
      ]);
      return {requests,replies,bookings};
    },
    async create(kind,fields){
      const row = requestData(kind,fields);
      if(!local) return result((await client()).from('max_requests').insert(row));
      const data = read();
      data.requests.unshift({...row,id:newId(),owner_id:uid});
      save(data);
    },
    async reply(id,name,simulate=false){
      const row = {request_id:id,alias:clean(name,2,40)};
      if(!local){
        if(simulate) throw new NetworkNotice('Μη διαθέσιμη προσομοίωση.');
        return result((await client()).from('max_replies').insert(row));
      }
      const data = read(), request = data.requests.find(r=>r.id===id);
      const tech_id = simulate ? DEMO_TECH : uid;
      if(!request || request.booked || simulate !== (request.owner_id===uid) ||
        data.replies.some(r=>r.request_id===id && r.tech_id===tech_id)) throw new NetworkNotice('Η απάντηση δεν είναι διαθέσιμη.');
      data.replies.push({...row,tech_id});
      save(data);
    },
    async book(id,tech,value){
      const row = {request_id:id,tech_id:tech,appointment:appointment(value)};
      if(!local) return result((await client()).from('max_bookings').insert(row));
      const data = read(), request = data.requests.find(r=>r.id===id);
      if(!request || request.owner_id!==uid || request.booked ||
        !data.replies.some(r=>r.request_id===id && r.tech_id===tech)) throw new NetworkNotice('Δεν μπορεί να γίνει ανάθεση.');
      request.booked = true;
      data.bookings.push(row);
      save(data);
    }
  };
}
