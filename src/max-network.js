import { newId } from './history.js';

export const DEV = 'https://xykffuqjeruljtwpbrdf.supabase.co';
const sample = () => ({
  requests:[
    {id:'sample1',owner_id:'demo-owner',kind:'job',trade:'Υδραυλικός',area:'Παγκράτι',description:'Επισκευή διαρροής στο κοινόχρηστο δίκτυο.'},
    {id:'sample2',owner_id:'demo-crew',kind:'partner',trade:'Ηλεκτρολόγος',area:'Κυψέλη',description:'Χρειάζομαι δεύτερο τεχνικό για ανακαίνιση δύο διαμερισμάτων.'}
  ],replies:[],bookings:[]
});
function clean(text,min,max){
  const value = String(text || '').trim();
  if(value.length < min || value.length > max) throw Error('Έλεγξε τα πεδία και το μήκος του κειμένου.');
  return value;
}
export function requestData(kind,fields){
  if(!['job','partner'].includes(kind)) throw Error('Άγνωστος τύπος αιτήματος.');
  return {kind,trade:clean(fields.trade,2,50),area:clean(fields.area,2,60),description:clean(fields.description,5,400)};
}
export function appointment(value, now=Date.now()){
  const time = new Date(value);
  if(!Number.isFinite(+time) || +time <= now) throw Error('Διάλεξε μελλοντική ημερομηνία και ώρα.');
  return time.toISOString();
}

export function network({uid, url, db, current, store=()=>globalThis.sessionStorage}){
  if(!uid) throw Error('Χρειάζεται σύνδεση.');
  const local = url !== DEV;
  const key = 'ergolav.max.network.' + uid;
  const check = () => { if(!current()) throw Error('Άλλαξε ο λογαριασμός.'); };
  async function client(){
    check();
    const conn = await db();
    check();
    if(conn?.userId !== uid || conn.client?.supabaseUrl?.replace(/\/$/,'') !== DEV) throw Error('Απαιτείται σύνδεση στη dev.');
    return conn.client;
  }
  async function result(query){
    const {data,error} = await query;
    check();
    if(error) throw Error('Η ενέργεια δεν ολοκληρώθηκε. Κάνε ανανέωση και έλεγξε την πρόσβαση στη dev.');
    return data;
  }
  function read(){
    check();
    const raw = store().getItem(key);
    return raw ? JSON.parse(raw) : sample();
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
        if(simulate) throw Error('Μη διαθέσιμη προσομοίωση.');
        return result((await client()).from('max_replies').insert(row));
      }
      const data = read(), request = data.requests.find(r=>r.id===id);
      const tech_id = simulate ? 'demo-tech' : uid;
      if(!request || request.booked || simulate !== (request.owner_id===uid) ||
        data.replies.some(r=>r.request_id===id && r.tech_id===tech_id)) throw Error('Η απάντηση δεν είναι διαθέσιμη.');
      data.replies.push({...row,tech_id});
      save(data);
    },
    async book(id,tech,value){
      const row = {request_id:id,tech_id:tech,appointment:appointment(value)};
      if(!local) return result((await client()).from('max_bookings').insert(row));
      const data = read(), request = data.requests.find(r=>r.id===id);
      if(!request || request.owner_id!==uid || request.booked ||
        !data.replies.some(r=>r.request_id===id && r.tech_id===tech)) throw Error('Δεν μπορεί να γίνει ανάθεση.');
      request.booked = true;
      data.bookings.push(row);
      save(data);
    }
  };
}
