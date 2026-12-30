// Πεδίο υπογραφής πλήρους οθόνης (SIGNATURE_ENABLED): δάχτυλο (ή γραφίδα/ποντίκι) σε canvas με pointer events, ώστε να
// δουλεύει ίδια σε iOS και Android. «Καθαρισμός», «Αποθήκευση», «Άκυρο». Η εικόνα αποθηκεύεται ως μικρό PNG (src/small-png.js: μαύρη
// γραμμή σε διάφανο φόντο, κομμένο στο μέρος που έχει υπογραφή, ≤ 600 px πλάτος) — βλ. MAX_PNG στο src/signature.js.
import { acceptText, looksSigned, MAX_PNG } from './signature.js';
import { smallPng } from './small-png.js';

const $ = id => document.getElementById(id);

/** onSave({png, name}) → μήνυμα σφάλματος (string) ή τίποτα (κλείνει). */
export function mountSignaturePad({onSave}){
  const pad = $('signPad'), cv = $('signCanvas'), ctx = cv.getContext('2d');
  let strokes = [], cur = null, box = null;

  function size(){
    const r = cv.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function line(c, s, w){
    c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = '#111';
    c.beginPath();
    s.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y));
    if(s.length === 1) c.lineTo(s[0].x + 0.1, s[0].y);
    c.stroke();
  }
  function draw(){
    ctx.clearRect(0, 0, cv.width, cv.height);
    for(const s of strokes) line(ctx, s, 2.6);
    $('signEmpty').hidden = strokes.length > 0;
  }
  const point = e => { const r = cv.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    cv.setPointerCapture?.(e.pointerId);
    cur = [point(e)]; strokes.push(cur); draw();
  });
  cv.addEventListener('pointermove', e => {
    if(!cur) return;
    e.preventDefault();
    // Ενδιάμεσα σημεία (γρήγορη κίνηση δαχτύλου) όπου υπάρχουν.
    for(const ev of e.getCoalescedEvents?.() ?? [e]) cur.push(point(ev));
    draw();
  });
  const end = () => { cur = null; };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('lostpointercapture', end);

  /** PNG μόνο με το κομμάτι που έχει υπογραφή· μικραίνει ώσπου να χωρά στο όριο. '' χωρίς υπογραφή. */
  function exportPng(){
    if(!strokes.length) return '';
    const pts = strokes.flat(), pad8 = 8;
    const x0 = Math.min(...pts.map(p => p.x)) - pad8, y0 = Math.min(...pts.map(p => p.y)) - pad8;
    const w = Math.max(...pts.map(p => p.x)) + pad8 - x0, h = Math.max(...pts.map(p => p.y)) + pad8 - y0;
    for(const max of [600, 450, 320, 240]){
      const k = Math.min(1, max / w), out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(w * k)); out.height = Math.max(1, Math.round(h * k));
      const c = out.getContext('2d');
      c.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
      for(const s of strokes) line(c, s, 2.6);
      const {data} = c.getImageData(0, 0, out.width, out.height), alpha = new Uint8Array(data.length / 4);
      for(let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
      const url = smallPng(alpha, out.width, out.height);
      if(url.length <= MAX_PNG) return url;
    }
    return 'too-big';
  }

  function close(){ pad.hidden = true; document.documentElement.classList.remove('sign-open'); window.removeEventListener('resize', size); }
  $('signClear').onclick = () => { strokes = []; draw(); $('signErr').hidden = true; };
  $('signCancel').onclick = close;
  $('signSave').onclick = () => {
    const png = exportPng();
    const err = strokes.length && !looksSigned(strokes) ? 'Αυτό είναι μόνο ένα σημάδι. Πάτα «Καθαρισμός» και υπόγραψε κανονικά.'
      : png === 'too-big' ? 'Η υπογραφή βγήκε πολύ μεγάλη. Πάτα «Καθαρισμός» και υπόγραψε ξανά.' : onSave({png, name: $('signName').value});
    if(err){ $('signErr').textContent = err; $('signErr').hidden = false; return; }
    close();
  };

  return {
    /** Ανοίγει για την προσφορά q. eur: μορφή ποσού της εφαρμογής. name: έτοιμο όνομα (ο πελάτης της προσφοράς). */
    open(q, eur, {name = ''} = {}){
      box = q;
      strokes = []; cur = null;
      $('signText').textContent = acceptText(q, eur);
      $('signName').value = name;
      $('signErr').hidden = true;
      pad.hidden = false;
      document.documentElement.classList.add('sign-open');
      size();
      window.addEventListener('resize', size);
    },
    get quote(){ return box; },
    close,
  };
}
