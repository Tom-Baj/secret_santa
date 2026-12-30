import { getStore } from '@netlify/blobs'
import { createHash, randomBytes, randomInt } from 'node:crypto'

export const config = { path: '/api' }
const hash = key => createHash('sha256').update(key).digest('hex')
const token = () => randomBytes(32).toString('hex')
const reply = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
function check(ok,message,status=400){
  if(!ok) throw Object.assign(new Error(message),{status})
}

function initial(){
  return {
    party:{title:'Christmas Girl',day:'2027-01-09',budget:20,locked:false},
    guests:[{id:1,name:'Tom',joined:true,wishes:''}], next:2
  }
}

function assign(guests, excluded){
  check(!excluded || guests.length>=4,'Il faut au moins quatre personnes pour exclure un duo.')
  const allowed=(id,i)=>id!==guests[i].id &&
    !(excluded?.includes(id) && excluded.includes(guests[i].id))
  for(let n=0;n<100;n++){
    const order=guests.map(g=>g.id)
    for(let i=order.length-1;i>0;i--){
      const j=randomInt(i+1)
      ;[order[i],order[j]]=[order[j],order[i]]
    }
    if(order.every(allowed)){
      guests.forEach((g,i)=>{g.target=order[i]})
      return
    }
  }
  check(false,'Réessaie le tirage.')
}

// Une seule version pour toute la soirée. Aucun duo ne sort de la fonction.
export async function handle(request,store,adminHash){
  try{
    check(request.method==='POST','Méthode refusée.',405)
    check(/^[a-f0-9]{64}$/.test(adminHash||''),'La soirée attend sa configuration.',503)
    const key=request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
    check(key,'Demande ton lien personnel à Tom.',401)
    const body=await request.text()
    check(body.length<8192,'Requête trop longue.',413)
    let data
    try{data=JSON.parse(body)}catch{check(false,'Requête invalide.')}
    check(typeof data?.op==='string','Action manquante.')
    const {op,id}=data
    const snapshot=await store.getWithMetadata('party',{type:'json',consistency:'strong'})
    const record=snapshot?.data??initial()
    const {party,guests}=record
    const digest=hash(key)
    const admin=digest===adminHash
    const me=admin?guests[0]:guests.find(g=>g.credential===digest)
    check(me,'Lien absent ou remplacé. Demande un nouveau lien à Tom.',401)
    let link,result
    if(op==='join'){
      check(!party.locked,'Le groupe est fermé.')
      me.joined=true
    }else if(op==='wishes'){
      check(me.joined && typeof data.text==='string' && data.text.length<=600,'Liste invalide.')
      me.wishes=data.text.trim()
    }else if(op==='open'){
      check(me.joined && party.locked,'Tirage en attente.',403)
      const target=guests.find(g=>g.id===me.target)
      result={name:target.name,wishes:target.wishes}
    }else if(op!=='state'){
      check(admin,'Accès réservé à Tom.',403)
      if(op!=='renew')check(!party.locked,'Le tirage est déjà fait.',409)
      if(op==='renew'||op==='remove'){
        const index=guests.findIndex(g=>g.id===id)
        check(index>0,'Invité introuvable.')
        if(op==='remove'){
          guests.splice(index,1)
          if(record.excluded?.includes(id))delete record.excluded
        }
        else {link=token();guests[index].credential=hash(link)}
      }else if(op==='add'){
        const name=typeof data.name==='string' && data.name.trim().normalize()
        check(name && name.length<=40,'Prénom invalide.')
        check(!guests.some(g=>g.name.toLowerCase()===name.toLowerCase()),'Ajoute une initiale pour distinguer ces deux prénoms.')
        link=token()
        guests.push({id:record.next++,name,credential:hash(link),joined:false,wishes:''})
      }else if(op==='settings'){
        const {title,day,budget}=data
        check(typeof title==='string' && title.trim() && title.length<=60 &&
          typeof day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
          new Date(day).toISOString().startsWith(day) && Number.isInteger(budget) && budget>0 && budget<=9999,'Vérifie les informations.')
        Object.assign(party,{title:title.trim(),day,budget})
      }else if(op==='exclude'){
        if(data.pair===null)delete record.excluded
        else {
          check(Array.isArray(data.pair) && data.pair.length===2 &&
            data.pair[0]!==data.pair[1] && data.pair.every(id=>guests.some(g=>g.id===id)),
            'Sélectionne deux participants différents.')
          check(guests.length>=4,'Ajoute au moins quatre personnes pour exclure un duo.')
          record.excluded=data.pair
        }
      }else if(op==='draw'){
        check(guests.length>=2 && guests.every(g=>g.joined) &&
          JSON.stringify(data.ids)===JSON.stringify(guests.map(g=>g.id)),'Actualise les participants avant de confirmer.',409)
        check(JSON.stringify(data.pair??null)===JSON.stringify(record.excluded??null),
          'L’exclusion a changé. Actualise avant de confirmer.',409)
        assign(guests,record.excluded)
        party.locked=true
      }else check(false,'Action inconnue.')
    }
    if(op!=='state' && op!=='open'){
      check(!snapshot||snapshot.etag,'Lecture incomplète.',503)
      const condition=snapshot?{onlyIfMatch:snapshot.etag}:{onlyIfNew:true}
      const saved=await store.setJSON('party',record,condition)
      check(saved.modified,'La soirée vient de changer. Actualise avant de réessayer.',409)
    }
    const {name,joined,wishes}=me
    const members=joined?guests.map(({id,name,joined})=>({id,name,joined})):[]
    return reply({party,me:{name,joined,wishes},admin,members,result,link,excluded:admin?record.excluded:undefined})
  }catch(error){
    return reply({error:error.status?error.message:'Service indisponible. Réessaie dans un instant.'},error.status||503)
  }
}

export default async function api(request){
  const adminHash=Netlify.env.get('MINUIT_ADMIN_HASH')
  if(!adminHash)return reply({error:'Configuration de la soirée en attente.'},503)
  return handle(request,getStore({name:'minuit-v1',consistency:'strong'}),adminHash)
}
