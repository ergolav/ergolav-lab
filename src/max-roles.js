// Μόνο διακοσμητικά SVG. Το πλήρες όνομα κάθε επιλογής μένει στο κείμενο.
export const helmet = `<g stroke="#142d5c" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">
  <g transform="rotate(12 131 44)">
    <rect x="114" y="12" width="46" height="59" rx="4" fill="#547ad2"/>
    <rect x="119" y="17" width="36" height="49" rx="1" fill="#fff"/>
    <rect x="128" y="9" width="18" height="10" rx="3" fill="#aec8ff"/>
    <path d="M124 29l2 2 4-5m-6 14 2 2 4-5m-6 14 2 2 4-5" stroke="#1b9479"/>
    <path d="M135 29h14m-14 11h12m-12 11h9" stroke="#547ad2"/>
  </g>
  <path d="M55 65v-7a34 34 0 0 1 68 0v7z" fill="#ffbf47"/>
  <path d="M101 26q18 16 11 38h11q3-26-22-38" fill="#ed922c" stroke="none"/>
  <path d="M79 49l-3-24q13-7 26 0l-3 24" fill="#ffdb7c"/>
  <path d="M65 50q1-8 7-13" stroke="white" stroke-width="4"/>
  <rect x="49" y="59" width="80" height="11" rx="5" fill="#ffd46a"/>
  <path d="M58 70l12 6h37l12-6z" fill="#e58a29"/>
  <path d="M75 64h28" stroke="#fff1b7"/>
</g>`;
export const house = `<g stroke="#142d5c" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">
  <path d="M61 40v33h61V40L92 16z" fill="#fff"/>
  <path d="M106 27V14h10v22" fill="#86b2f6"/>
  <path d="M53 41l39-31 38 31-6 7-32-26-33 26z" fill="#557ede"/>
  <path d="M85 73V50h14v23" fill="#7bd6b8"/>
  <rect x="68" y="49" width="10" height="11" rx="1" fill="#bdd5ff"/>
  <path d="M60 73h71M52 73h-6" />
  <circle cx="92" cy="36" r="4" fill="#ffcf67"/>
  <path d="M136 59l16 16" stroke-width="10"/><path d="M136 59l16 16" stroke="#f8bb4d" stroke-width="5"/>
  <circle cx="124" cy="47" r="20" fill="#26aa90"/>
  <circle cx="124" cy="47" r="15" fill="#d9fff6"/>
  <path d="M116 46l6 6 10-11" stroke="#167864" stroke-width="3"/>
</g>`;
export function option(id,title,description,art){
  return `<button class="role-option" id="${id}" type="button">
    <span class="role-art" aria-hidden="true">
      <svg viewBox="0 0 200 88" fill="none">
        <circle cx="100" cy="51" r="46" fill="var(--paper)" opacity=".55"/>
        <ellipse cx="101" cy="75" rx="65" ry="5" fill="currentColor" opacity=".14"/>
        <path d="M28 34h10m-5-5v10m129 15h8m-4-4v8M67 13h6m-3-3v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        ${art}
      </svg>
    </span>
    <span class="role-copy"><b>${title}</b><span>${description}</span></span>
    <svg aria-hidden="true" class="role-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
  </button>`;
}

// Επιλογή προβολής, ποτέ δικαίωμα πρόσβασης ή αλλαγή λογαριασμού.
export function mountRoles({show,cta,technician,networkModule,connection}){
  const screen = (id,html) => {
    const el = document.createElement('section');
    el.className = 'screen';
    el.id = id;
    el.innerHTML = html;
    document.querySelector('main').append(el);
    return el;
  };
  const chooser = screen('s-roles',`
    <h1 tabindex="-1">Τι θες να κάνεις;</h1>
    <p class="lede">Άλλαξε ρόλο όποτε θέλεις με τον ίδιο λογαριασμό.</p>
    ${option('roleTech','Είμαι τεχνικός','Οργάνωσε προσφορές, πελάτες και εργασίες.',helmet)}
    ${option('roleFind','Ψάχνω τεχνικό','Βρες τεχνικό για το σπίτι, την πολυκατοικία ή το έργο σου.',house)}`);
  const requester = screen('s-requester',`
    <h1 tabindex="-1">Ψάχνω τεχνικό</h1>
    <p class="lede">Εδώ θα εμφανίζονται τα αιτήματά σου και οι απαντήσεις των τεχνικών.</p>
    <div id="requesterHome"></div>`);
  function enter(el,step){
    show(el.id,step);
    cta(null);
    if(el.classList.contains('on')) el.querySelector('h1').focus();
  }
  function choose(){ enter(chooser,'Επιλογή ρόλου'); }
  function find(){ enter(requester,'Αιτήματα'); loadMine?.(); }
  chooser.querySelector('#roleTech').onclick = technician;
  chooser.querySelector('#roleFind').onclick = find;
  for(const id of ['s-start','s-profile','s-requester']){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ghost role-change';
    b.textContent = 'Αλλαγή ρόλου';
    b.onclick = choose;
    document.getElementById(id).prepend(b);
  }
  const loadMine = networkModule?.mountNetwork({show,cta,screen,requester,connection});
  return {choose,find};
}
