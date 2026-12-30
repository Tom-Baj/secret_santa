const app = document.querySelector('#app')
const nav = document.querySelector('nav')
const status = document.querySelector('#status')
const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const key = location.hash.slice(1) || sessionStorage.getItem('minuit.key')
if (location.hash) {
  sessionStorage.setItem('minuit.key',key)
  history.replaceState(null,'','/')
}
let state, view = 'home', busy = false
const button = (action,label) => `<button class="button" data-action="${action}">${label}</button>`
const image = open => `<img class="tirage__enveloppe" src="/assets/${open?'invitation':'secret'}.png" alt="">`
const panel = content => `<section class="panel">${content}</section>`

function render() {
  const {party,me,admin,members,result,link} = state
  const date = new Date(party.day+'T12:00').toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'long'})
  const summary = `<div class="infos"><time datetime="${party.day}">${date}</time> ✦ <span>${party.budget} € max.</span></div>`
  let content
  if (!me.joined) {
    content = panel(`<h2>Bienvenue, ${escape(me.name)}</h2><p>Tom t’invite à son Secret Santa.</p>${summary}${button('join','Je participe')}`)
  } else if (view==='group') {
    const pair = state.excluded
    const options = members.map(m=>`<option value="${m.id}">${escape(m.name)}</option>`).join('')
    const exclusion = !admin || party.locked ? '' : pair
      ? `<div class="invite"><h3>Exclusion privée</h3><p>${pair.map(id=>escape(members.find(m=>m.id===id).name)).join(' ↔ ')}</p>
         <small>Ces deux personnes ne peuvent pas se tirer l’une l’autre.</small>
         <button data-action="clearPair">Retirer l’exclusion</button></div>`
      : members.length>=4 ? `<details><summary>Exclure un duo</summary><form id="exclude">
        <label>Première personne <select name="first">${options}</select></label>
        <label>Deuxième personne <select name="second" required><option value="">Choisir</option>${options}</select></label>
        <button class="button">Exclure dans les deux sens</button></form></details>` : ''
    const ready = (!pair || members.length>=4) && members.length>=2 && members.every(m=>m.joined)
    const roster = members.map(m=>`<li><span class="seal">${escape(m.name[0])}</span>
      <div>${escape(m.name)}<small>${m.joined?'Confirmé':'En attente'}</small></div>
      ${admin && m.id!==1?`<button data-renew="${m.id}">Nouveau lien</button>
      ${party.locked?'':`<button data-remove="${m.id}" aria-label="Retirer ${escape(m.name)}">×</button>`}`:''}</li>`).join('')
    const invitation = link?`<div class="invite"><label>Lien personnel à transmettre en privé<input readonly id="url" value="${escape(location.origin)}/#${link}"></label>${button('copy','Copier le lien')}<small>Copie-le avant de quitter cette vue.</small></div>`:''
    content = panel(`<h2>${admin?'Ma soirée':'Invités'}</h2>${summary}${invitation}
      <p>${members.filter(m=>m.joined).length} sur ${members.length} ont confirmé</p>
      <ul>${roster}</ul>${exclusion}
      ${admin&&!party.locked?`
      <form id="add"><label>Prénom de ton ami<input name="name" maxlength="40" required placeholder="Ex. Lou B."></label><button class="button">Créer son invitation</button></form>
      <details><summary>Modifier la soirée</summary><form id="settings">
      <label>Titre<input name="title" value="${escape(party.title)}" maxlength="60" required></label>
      <label>Date<input type="date" name="day" value="${party.day}" required></label>
      <label>Budget en euros<input name="budget" type="number" min="1" max="9999" value="${party.budget}" required></label>
      <button class="button">Enregistrer</button></form></details>
      ${ready?button('draw','Lancer le tirage'):pair && members.length<4?'<p>Il faut quatre personnes pour exclure un duo.</p>':'<p>Il faut au moins deux personnes et toutes les confirmations.</p>'}`:''}
      ${party.locked?button('home','Mon tirage'):button('refresh','Actualiser')}`)
  } else if (view==='list') {
    content = panel(`<h2>Mes idées cadeaux</h2><p>Budget de ${party.budget} € · Ta liste sera visible par la personne qui te tire au sort.</p>
      <form id="wishes"><label>Mes souhaits<textarea name="text" rows="6" maxlength="600" placeholder="Une idée par ligne…">${escape(me.wishes)}</textarea></label>
      <button class="button">Enregistrer ma liste</button></form>`)
  } else {
    const action = result?`<h2>Tu offres un cadeau à</h2><strong>${escape(result.name)}</strong>
      <h3>Ses souhaits</h3><p class="wishes">${escape(result.wishes||'Aucune idée pour le moment.')}</p>${button('home','Masquer le prénom')}`:
      party.locked?`<h2>À qui vas-tu offrir un cadeau ?</h2>${button('open','Ouvrir mon enveloppe')}<p class="caption">Garde ton lien personnel secret.</p>`:
      admin?`<h2>On prépare le tirage ?</h2>${button('group','Gérer ma soirée')}`:
      `<h2>Ton enveloppe se prépare</h2><p>Ta présence est confirmée. Tom te préviendra après le tirage.</p>${button('refresh','Actualiser')}`
    content = `<div class="tirage">${image(!!result)}<section>${action}${summary}</section></div>`
  }
  document.title = party.title + ' · Secret Santa'
  app.innerHTML = `<h1>${escape(party.title)}</h1>${content}`
  nav.innerHTML = me.joined ? [['home','Mon tirage'],['group',admin?'Ma soirée':'Invités'],['list','Ma liste']].map(([id,label])=>
    `<button data-action="${id}" ${view===id?'aria-current="page"':''}>${label}</button>`).join(''):''
  app.focus({preventScroll:true})
}
async function request(op,fields={},next=view) {
  if (busy) return
  busy=true
  status.textContent='Chargement…'
  app.setAttribute('aria-busy','true')
  try {
    const response=await fetch('/api',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({op,...fields})})
    const data=await response.json()
    if(!response.ok) {
      if(response.status===401) state=null
      throw Error(data.error)
    }
    state=data
    view=next
    render()
    status.textContent=['settings','wishes'].includes(op)?'Modifications enregistrées.':''
  } catch(e) {
    if(!state){
      nav.innerHTML=''
      app.innerHTML=panel('<h1>Retrouver mon accès</h1><p>Ouvre le lien reçu de Tom ou demande-lui de le renouveler.</p>'+button('refresh','Réessayer'))
    }
    status.textContent=e instanceof TypeError?'Connexion interrompue. Réessaie.':e.message
  } finally {busy=false;app.removeAttribute('aria-busy')}
}
document.addEventListener('submit',e=>{
  if(!e.target.id)return
  e.preventDefault()
  const data=Object.fromEntries(new FormData(e.target))
  if(data.budget)data.budget=Number(data.budget)
  if(e.target.id==='exclude')return request('exclude',{pair:[Number(data.first),Number(data.second)]})
  request(e.target.id,data)
})
document.addEventListener('click',async e=>{
  const btn=e.target.closest('button')
  if(!btn||busy)return
  const {action,renew,remove}=btn.dataset
  if(action==='help')return document.querySelector('dialog').showModal()
  if(action==='copy'){
    const input=document.querySelector('#url')
    try{await navigator.clipboard.writeText(input.value);status.textContent='Lien copié.'}
    catch{input.select();status.textContent='Copie le texte sélectionné.'}
    return
  }
  if(action==='clearPair' && confirm('Autoriser à nouveau ce duo ?'))return request('exclude',{pair:null})
  if(renew||remove){
    const id=Number(renew||remove)
    const name=state.members.find(m=>m.id===id).name
    if(confirm(renew?'Remplacer le lien de '+name+' ? Son ancien lien sera désactivé.':'Retirer '+name+' de la soirée ?'))request(renew?'renew':'remove',{id})
  }
  if(action==='draw' && confirm('Tirage définitif pour '+state.members.map(m=>m.name).join(', ')+' ? La liste sera verrouillée.'))
    request('draw',{ids:state.members.map(m=>m.id),pair:state.excluded},'home')
  if(['home','group','list','refresh'].includes(action)){
    if(state){delete state.result;delete state.link;view=action==='refresh'?view:action;render()}
    request('state')
  }
  if(['join','open'].includes(action))request(action)
})
window.addEventListener('pagehide',()=>{app.replaceChildren();nav.replaceChildren()})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
window.addEventListener('hashchange',()=>location.reload())
request('state')
