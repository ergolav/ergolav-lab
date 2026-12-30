// Μικρό PNG για την υπογραφή: μία απόχρωση σε 4 διαφάνειες, 2 bit ανά pixel. Το PNG του canvas κρατά 32 bit ανά pixel και βγαίνει 5 έως 10
// φορές βαρύτερο, και η μνήμη της εφαρμογής (~5 εκατ. χαρακτήρες) γέμιζε με 130 έως 250 υπογραφές. Χωρίς DOM και χωρίς αναμονή: το
// CompressionStream λείπει από iPhone πριν το iOS 16.4 και δεν δίνει αποτέλεσμα αμέσως.

const u32 = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255];
function crc32(b){
  let c = -1;
  for(const x of b){ c ^= x; for(let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); }
  return ~c >>> 0;
}
function adler32(b){
  let x = 1, y = 0;
  for(const v of b){ x = (x + v) % 65521; y = (y + x) % 65521; }
  return (y << 16 | x) >>> 0;
}

/** zlib με σταθερό Huffman (RFC 1950, 1951): επαναλήψεις 3 έως 258 bytes, έως 32 KB πίσω. */
export function deflate(data){
  const out = [0x78, 0x01], head = new Map(), prev = new Int32Array(data.length);
  let acc = 0, n = 0;
  const bits = (v, count) => { for(let i = 0; i < count; i++){ acc |= (v >>> i & 1) << n; if(++n === 8){ out.push(acc); acc = n = 0; } } };
  const code = (v, count) => { for(let i = count - 1; i >= 0; i--) bits(v >>> i & 1, 1); };      // οι κωδικοί Huffman μπαίνουν ανάποδα
  const symbol = s => s < 144 ? code(48 + s, 8) : s < 256 ? code(400 + s - 144, 9) : s < 280 ? code(s - 256, 7) : code(192 + s - 280, 8);
  const length = l => {
    if(l === 258) return symbol(285);
    let v = l - 3, e = 0;
    while(v >= 8 << e) e++;
    symbol(257 + 4 * e + (v >> e)); bits(v & (1 << e) - 1, e);
  };
  const distance = d => {
    let v = d - 1, e = 0;
    while(v >= 4 << e) e++;
    code(2 * e + (v >> e), 5); bits(v & (1 << e) - 1, e);
  };
  const key = i => data[i] << 16 | data[i + 1] << 8 | data[i + 2];
  const add = i => { if(i + 2 < data.length){ prev[i] = head.get(key(i)) ?? -1; head.set(key(i), i); } };
  bits(1, 1); bits(1, 2);
  for(let i = 0; i < data.length;){
    let best = 0, from = 0;
    if(i + 2 < data.length) for(let j = head.get(key(i)) ?? -1, tries = 64; j >= 0 && i - j <= 32768 && tries--; j = prev[j]){
      let l = 0;
      while(l < 258 && i + l < data.length && data[j + l] === data[i + l]) l++;
      if(l > best){ best = l; from = j; }
    }
    if(best < 3){ symbol(data[i]); add(i++); continue; }
    length(best); distance(i - from);
    for(const end = i + best; i < end; i++) add(i);
  }
  symbol(256);
  if(n) out.push(acc);
  return Uint8Array.from([...out, ...u32(adler32(data))]);
}

/** alpha: διαφάνεια 0 έως 255 ανά pixel, γραμμή γραμμή. Επιστρέφει data URL. */
export function smallPng(alpha, width, height, [r, g, b] = [17, 17, 17]){
  const row = Math.ceil(width / 4), now = new Uint8Array(row), last = new Uint8Array(row), raw = new Uint8Array((row + 1) * height);
  for(let y = 0; y < height; y++){
    now.fill(0);
    for(let x = 0; x < width; x++) now[x >> 2] |= Math.round(alpha[y * width + x] / 85) << 6 - 2 * (x & 3);
    raw[y * (row + 1)] = 2;                                     // φίλτρο «διαφορά από την πάνω γραμμή»
    for(let i = 0; i < row; i++) raw[y * (row + 1) + 1 + i] = now[i] - last[i];
    last.set(now);
  }
  const chunk = (type, body) => { const c = [...type].map(x => x.charCodeAt(0)).concat(Array.from(body)); return [...u32(body.length), ...c, ...u32(crc32(c))]; };
  const png = [137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk('IHDR', [...u32(width), ...u32(height), 2, 3, 0, 0, 0]),
    ...chunk('PLTE', [r, g, b, r, g, b, r, g, b, r, g, b]), ...chunk('tRNS', [0, 85, 170, 255]),
    ...chunk('IDAT', deflate(raw)), ...chunk('IEND', [])];
  let s = '';
  for(const x of png) s += String.fromCharCode(x);
  return 'data:image/png;base64,' + btoa(s);
}
