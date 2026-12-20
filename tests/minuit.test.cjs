const test=require('node:test')
const assert=require('node:assert/strict')
const {mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {draw,createApp}=require('../minuit.cjs')

test('une seule attribution par personne et aucun auto-cadeau',()=>{
  for(const n of [2,3,6,12]){
    const ids=Array.from({length:n},(_,i)=>i)
    for(let i=0;i<100;i++){
      const targets=draw(ids)
      assert.deepEqual(new Set(targets),new Set(ids))
      assert(targets.every((t,j)=>t!==ids[j]))
    }
  }
  assert.throws(()=>draw([1]))
  assert.throws(()=>draw([1,1]))
})

test('invitations, droits, double confirmation et redémarrage',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'minuit-'))
  const file=join(dir,'test.sqlite')
  let app=createApp(file)
  const {server,initial}=app
  t.after(()=>{server.close();app.close();rmSync(dir,{recursive:true})})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url='http://127.0.0.1:'+server.address().port
  const post=async(key,op,fields={})=>{
    const res=await fetch(url+'/api',{method:'POST',headers:{Authorization:'Bearer '+key},body:JSON.stringify({op,...fields})})
    return {code:res.status,...await res.json()}
  }
  assert.equal((await post('bad','state')).code,401)
  const a=(await post(initial,'add',{name:'Lou'})).link
  assert.equal((await post(a,'state')).members.length,0)
  assert.equal((await post(a,'add',{name:'Inès'})).code,403)
  const b=(await post(initial,'add',{name:'Lou B.'})).link
  const ids=[1,2,3]
  await post(a,'join')
  assert.equal((await post(initial,'draw',{ids})).code,409)
  await post(b,'join')
  assert.equal((await post(a,'draw',{ids})).code,403)
  assert.equal((await post(a,'open')).code,403)
  await post(a,'wishes',{text:'Un livre'})
  assert.equal((await post(initial,'draw',{ids:[1,2]})).code,409)
  const responses=await Promise.all([post(initial,'draw',{ids}),post(initial,'draw',{ids})])
  assert.deepEqual(responses.map(r=>r.code).sort(),[200,409])
  const names=[]
  for(const key of [initial,a,b]){
    const res=await post(key,'open',{id:2})
    assert.notEqual(res.result.name,res.me.name)
    if(res.result.name==='Lou')assert.equal(res.result.wishes,'Un livre')
    names.push(res.result.name)
    assert(res.members.every(m=>Object.keys(m).sort().join()==='id,joined,name'))
    assert.equal((await post(key,'state')).result,undefined)
  }
  assert.equal(new Set(names).size,3)
  assert.equal((await post(initial,'remove',{id:2})).code,409)
  const replacement=(await post(initial,'renew',{id:2})).link
  assert.equal((await post(a,'open')).code,401)
  app.close()
  app=createApp(file)
  assert.equal(app.execute(replacement,{op:'open'}).result.name,names[1])
})
