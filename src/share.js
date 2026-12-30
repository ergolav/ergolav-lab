// Πραγματική αποστολή: PDF από την προεπισκόπηση → μενού κοινοποίησης του κινητού (Viber, WhatsApp, email…).

let libPromise = null;
function loadPdfLib(){
  if(window.html2pdf) return Promise.resolve(window.html2pdf);
  libPromise ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'vendor/html2pdf.bundle.min.js';
    s.onload = () => ok(window.html2pdf);
    s.onerror = () => { libPromise = null; fail(new Error('Δεν φόρτωσε το εργαλείο PDF. Έλεγξε τη σύνδεση.')); };
    document.head.appendChild(s);
  });
  return libPromise;
}

// Το Safari σε iPhone και iPad βγάζει λευκή εικόνα πάνω από 16,7 εκατ. pixel: μεγάλο έγγραφο (π.χ. ανάλυση με φωτογραφίες) θέλει μικρότερη κλίμακα.
const IOS_PIXELS = 16e6;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** Η κλίμακα που χωράει: 2, ή όσο λιγότερο χρειάζεται. */
export const fitScale = (width, height, max = IOS_PIXELS) => Math.min(2, Math.sqrt(max / Math.max(1, width * height)));

/** Φτιάχνει A4 PDF από το στοιχείο της προεπισκόπησης. */
export async function makePdf(el, filename){
  const html2pdf = await loadPdfLib();
  // Ό,τι δεν μπαίνει στο PDF (κουμπιά, ετικέτες) φεύγει ΠΡΙΝ μετρηθούν οι σελίδες: αλλιώς πιάνει ύψος μόνο στο μέτρημα και η αλλαγή σελίδας κόβει γραμμές και φωτογραφίες.
  if(el.querySelector('[data-html2canvas-ignore]')){
    el = el.cloneNode(true);
    el.querySelectorAll('[data-html2canvas-ignore]').forEach(x => x.remove());
  }
  let work = html2pdf().set({
    margin: [10, 10, 12, 10],
    image: {type: 'jpeg', quality: 0.95},
    html2canvas: {scale: 2, backgroundColor: '#ffffff'},
    jsPDF: {unit: 'mm', format: 'a4', orientation: 'portrait'},
    pagebreak: {mode: ['css', 'legacy']},
  }).from(el);
  if(isIos()) work = work.toContainer().then(function(){
    const c = this.prop.container;
    this.opt.html2canvas = {...this.opt.html2canvas, scale: fitScale(c.offsetWidth, c.scrollHeight)};
  });
  const blob = await work.outputPdf('blob');
  return new File([blob], filename, {type: 'application/pdf'});
}

export const canShareFiles = files => Array.isArray(files)&&files.length>0&&files.every(Boolean)&&!!navigator.canShare?.({files});
export const canShareFile = file => canShareFiles([file]);

/** Share already-prepared files immediately within the click gesture. */
export async function shareFiles(files,{title,text}){
 if(!canShareFiles(files))return 'unsupported';
 try{await navigator.share({files,title,text});return 'shared'}
 catch(e){return e.name==='AbortError'?'cancelled':'unsupported'}
}
export const shareFile = (file,meta) => shareFiles([file],meta);

export function download(file){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
