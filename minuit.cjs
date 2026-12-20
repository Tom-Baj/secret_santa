const { createServer } = require('node:http')
const { DatabaseSync } = require('node:sqlite')
const { randomBytes, randomInt, createHash } = require('node:crypto')
const { mkdirSync, readFileSync } = require('node:fs')
const { join, extname } = require('node:path')
const { homedir } = require('node:os')

const token = () => randomBytes(32).toString('hex')
const hash = key => createHash('sha256').update(key).digest('hex')
function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
function draw(ids) {
  check(ids.length >= 2 && new Set(ids).size === ids.length, 'Groupe invalide.')
  for (let attempt = 0; attempt < 100; attempt++) {
    const targets = [...ids]
    for (let i = targets.length - 1; i > 0; i--) {
      const j = randomInt(i + 1)
      ;[targets[i], targets[j]] = [targets[j], targets[i]]
    }
    if (targets.every((id,i) => id !== ids[i])) return targets
  }
  check(false, 'Tirage impossible, réessaie.')
}

function createApp(file = ':memory:') {
  const db = new DatabaseSync(file)
  db.exec(`
    CREATE TABLE IF NOT EXISTS guests (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL,
      credential TEXT UNIQUE NOT NULL, joined INTEGER DEFAULT 0,
      wishes TEXT DEFAULT '', target INTEGER UNIQUE REFERENCES guests(id),
      CHECK (id <> target)
    );
    CREATE TABLE IF NOT EXISTS party (
      id INTEGER PRIMARY KEY CHECK(id=1), title TEXT, day TEXT, budget INTEGER, locked INTEGER DEFAULT 0
    );
    INSERT OR IGNORE INTO party VALUES(1,'Christmas Girl','2027-01-09',20,0);
  `)
  const run = (sql,...args) => db.prepare(sql).run(...args)
  const one = (sql,...args) => db.prepare(sql).get(...args)
  const list = () => db.prepare('SELECT id,name,joined FROM guests ORDER BY id').all()
  let initial
  if (!one('SELECT id FROM guests WHERE id=1')) {
    initial = token()
    run('INSERT INTO guests(id,name,credential,joined) VALUES(1,?,?,1)','Tom',hash(initial))
  }
  function renew(id) {
    const key = token()
    check(run('UPDATE guests SET credential=? WHERE id=?',hash(key),id).changes,'Invité introuvable.')
    return key
  }
  function action(key, data) {
    const me = one('SELECT * FROM guests WHERE credential=?', hash(key))
    check(me,'Lien absent ou remplacé. Demande un nouveau lien à Tom.',401)
    const party = one('SELECT * FROM party')
    const admin = me.id === 1
    const members = list()
    const { op, id } = data
    let link, result
    if (op === 'join') {
      check(!party.locked,'Le groupe est fermé.')
      run('UPDATE guests SET joined=1 WHERE id=?',me.id)
    } else if (op === 'open') {
      check(me.joined && party.locked,'Tirage en attente.',403)
      result = one('SELECT name,wishes FROM guests WHERE id=?',me.target)
    } else if (op === 'wishes') {
      check(me.joined && typeof data.text === 'string' && data.text.length <= 600,'Liste invalide.')
      run('UPDATE guests SET wishes=? WHERE id=?',data.text.trim(),me.id)
    } else if (op !== 'state') {
      check(admin,'Accès réservé à Tom.',403)
      if (op === 'renew') {
        check(Number.isSafeInteger(id) && id>1,'Invité invalide.')
        link = renew(id)
      } else {
        check(!party.locked,'Tirage déjà effectué.',409)
        if (op === 'add') {
          const name = typeof data.name === 'string' && data.name.trim().normalize()
          check(name && name.length <= 40,'Prénom invalide.')
          check(!members.some(m=>m.name.toLowerCase()===name.toLowerCase()),'Ajoute une initiale pour distinguer ces deux prénoms.')
          link = token()
          run('INSERT INTO guests(name,credential) VALUES(?,?)',name,hash(link))
        } else if (op === 'remove') {
          check(Number.isSafeInteger(id) && id>1,'Invité invalide.')
          run('DELETE FROM guests WHERE id=?',id)
        } else if (op === 'settings') {
          const {title,day,budget} = data
          check(typeof title==='string' && title.trim() && title.length<=60 && typeof day==='string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
            new Date(day).toISOString().startsWith(day) && Number.isInteger(budget) && budget>0 && budget<=9999,'Vérifie les informations.')
          run('UPDATE party SET title=?,day=?,budget=?',title.trim(),day,budget)
        } else if (op === 'draw') {
          const ids = members.map(m=>m.id)
          check(members.every(m=>m.joined) && JSON.stringify(ids)===JSON.stringify(data.ids),'Vérifie les participants puis confirme à nouveau.',409)
          const targets = draw(ids)
          ids.forEach((g,i)=>run('UPDATE guests SET target=? WHERE id=?',targets[i],g))
          run('UPDATE party SET locked=1')
        } else check(false,'Action inconnue.')
      }
    }
    const profile = one('SELECT name,joined,wishes FROM guests WHERE id=?',me.id)
    return {party:one('SELECT * FROM party'),me:profile,admin,members:profile.joined?list():[],link,result}
  }
  function execute(key, data) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const response = action(key,data)
      db.exec('COMMIT')
      return response
    } catch (e) { db.exec('ROLLBACK'); throw e }
  }
  const server = createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
    try {
      if (req.url==='/api' && req.method==='POST') {
        res.setHeader('Content-Type','application/json')
        let body=''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body+=chunk
          check(body.length<8192,'Requête trop longue.',413)
        }
        let data
        try {data=JSON.parse(body)} catch {check(false,'Requête invalide.')}
        check(data && typeof data.op==='string','Action manquante.')
        res.end(JSON.stringify(execute((req.headers.authorization||'').replace(/^Bearer /,''),data)))
        return
      }
      const path=req.url==='/'?'index.html':req.url.slice(1)
      check(req.method==='GET' && /^(index\.html|assets\/[\w-]+\.(js|css|png))$/.test(path),'Introuvable.',404)
      const content=readFileSync(join(__dirname,'dist',path))
      res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.png':'image/png'})[extname(path)])
      res.end(content)
    } catch(e) {
      res.statusCode=e.status||500
      res.end(JSON.stringify({error:e.status?e.message:'Erreur du serveur.'}))
    }
  })
  return {server,initial,renew,execute,close:()=>db.close()}
}
module.exports={draw,createApp}
async function start(){
  if(process.argv.includes('--dev')){
    const {build}=await import('vite')
    const watcher=await build({build:{watch:{}}})
    await new Promise((resolve,reject)=>watcher.on('event',event=>{
      if(event.code==='END') resolve()
      if(event.code==='ERROR') reject(event.error)
    }))
  }
  process.umask(0o077)
  const dir=process.env.MINUIT_DATA||join(homedir(),'.minuit')
  mkdirSync(dir,{recursive:true})
  const app=createApp(join(dir,'party.sqlite'))
  const port=Number(process.env.PORT||3000)
  const base=process.env.MINUIT_URL||'http://localhost:'+port
  if(process.argv.includes('--recover')){
    console.log('Nouveau lien Tom : '+base+'/#'+app.renew(1))
    app.close()
  } else {
    if(app.initial)console.log('Lien privé de Tom à conserver : '+base+'/#'+app.initial)
    app.server.listen(port,process.env.HOST||'127.0.0.1',()=>console.log('Secret Santa · '+base))
  }
}

if(require.main===module) start().catch(error=>{console.error(error);process.exit(1)})
