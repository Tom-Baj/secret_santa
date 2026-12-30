const test=require('node:test')
const assert=require('node:assert/strict')
const {mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {createHash,randomBytes}=require('node:crypto')
test('Netlify Blobs : accès privés, état persistant, conflit, tirage et remplacement',async t=>{
  const {BlobsServer}=await import('@netlify/blobs/server')
  const {getStore}=await import('@netlify/blobs')
  const {handle}=await import('../netlify/functions/api.mjs')
  const directory=mkdtempSync(join(tmpdir(),'minuit-test-'))
  const server=new BlobsServer({directory,token:'test'})
  const {address}=await server.start()
  t.after(async()=>{await server.stop();rmSync(directory,{recursive:true})})
  const store=getStore({name:'test',siteID:'test',apiURL:address,token:'test',consistency:'strong'})
  const tom=randomBytes(32).toString('hex')
  const hash=createHash('sha256').update(tom).digest('hex')
  async function send(key,op,fields={},source=store){
    const req=new Request('http://localhost/api',{method:'POST',headers:{Authorization:'Bearer '+key},body:JSON.stringify({op,...fields})})
    const response=await handle(req,source,hash)
    return {code:response.status,...await response.json()}
  }
  assert.equal((await send('bad','state')).code,401)
  const first=await send(tom,'add',{name:'Lou'})
  assert.equal(first.code,200,first.error)
  const a=first.link
  const b=(await send(tom,'add',{name:'Léa'})).link
  const ids=[1,2,3]
  assert.equal((await send(tom,'draw',{ids})).code,409)
  for(const key of [a,b])assert.equal((await send(key,'join')).code,200)
  assert.equal((await send(a,'draw',{ids})).code,403)
  await send(a,'wishes',{text:'Un livre'})
  assert.equal((await send(a,'exclude',{pair:[1,2]})).code,403)
  assert.equal((await send(tom,'exclude',{pair:[1,2]})).code,400)
  for(const name of ['C','D','E','F']){
    const guest=await send(tom,'add',{name})
    ids.push(guest.members.at(-1).id)
    await send(guest.link,'join')
  }
  const pair=[1,2]
  assert.deepEqual((await send(tom,'exclude',{pair})).excluded,pair)
  assert.equal((await send(a,'state')).excluded,undefined)
  assert.equal((await send(tom,'draw',{ids})).code,409)
  const stale=await store.getWithMetadata('party',{type:'json'})
  assert.equal((await send(tom,'draw',{ids,pair})).code,200)
  const oldStore={getWithMetadata:async()=>stale,setJSON:store.setJSON.bind(store)}
  assert.equal((await send(tom,'draw',{ids,pair},oldStore)).code,409)
  const names=[]
  for(const key of [tom,a,b]){
    const res=await send(key,'open')
    assert.equal(res.code,200)
    assert.notEqual(res.result.name,res.me.name)
    if(res.result.name==='Lou')assert.equal(res.result.wishes,'Un livre')
    if(key===tom||key===a)assert(!["Tom","Lou"].includes(res.result.name))
    names.push(res.result.name)
    assert(res.members.every(m=>Object.keys(m).sort().join()==='id,joined,name'))
    assert.equal((await send(key,'state')).result,undefined)
  }
  assert.equal(new Set(names).size,3)
  const replacement=(await send(tom,'renew',{id:2})).link
  assert.equal((await send(a,'state')).code,401)
  assert.equal((await send(replacement,'open')).result.name,names[1])
})
