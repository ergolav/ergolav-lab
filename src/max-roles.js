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
    <h1 tabindex="-1">Τι θέλεις να κάνεις;</h1>
    <p class="lede">Ένας λογαριασμός για τους δύο ρόλους. Μπορείς να αλλάξεις ρόλο από την αρχική.</p>
    <button class="role-option" id="roleTech" type="button"><b>Είμαι τεχνικός</b><span>Φτιάξε προσφορές και οργάνωσε πελάτες και εργασίες.</span></button>
    <button class="role-option" id="roleFind" type="button"><b>Ψάχνω τεχνικό</b><span>Για το σπίτι, την πολυκατοικία ή το εργοτάξιό σου.</span></button>`);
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
