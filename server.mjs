import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {price,stages} from './pricing.mjs'
const db=new DatabaseSync(process.env.DB_FILE||'printdesk.sqlite')
db.exec(`CREATE TABLE IF NOT EXISTS users(login TEXT PRIMARY KEY,hash TEXT,active INTEGER);
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT,data TEXT);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,at TEXT,actor TEXT,action TEXT);
CREATE TABLE IF NOT EXISTS meta(rev INTEGER);
INSERT INTO meta SELECT 0 WHERE NOT EXISTS(SELECT 1 FROM meta)`)
const sql=q=>db.prepare(q), token=()=>randomBytes(32).toString('hex')
const fail=m=>{throw Error(m)}
function add(login,password){
 if(!/^[a-zA-Z0-9_.-]{3,32}$/.test(login)||typeof password!=='string'||password.length<12||password.length>256)fail('Логин 3–32 латинских символа, пароль 12–256 символов')
 if(user(login))fail('Логин занят')
 const salt=token()
 sql('INSERT INTO users VALUES(?,?,1)').run(login,salt+':'+scryptSync(password,salt,64).toString('hex'))
}
const user=name=>sql('SELECT * FROM users WHERE login=?').get(name)
if(!user('admin')){
 const key=process.env.ADMIN_PASSWORD||token().slice(0,24)
 add('admin',key)
 if(!process.env.ADMIN_PASSWORD)console.log('Сохраните пароль admin, показывается один раз:',key)
}
const sessions=new Map(), port=Number(process.env.PORT||3030)
const rows=()=>sql('SELECT * FROM items ORDER BY id DESC').all().map(r=>({...JSON.parse(r.data),id:r.id,kind:r.kind}))
const rev=()=>sql('SELECT rev FROM meta').get().rev
function view(login){
 return {login,rev:rev(),items:rows(),...(login==='admin'?{users:sql('SELECT login,active FROM users').all(),audit:sql('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all()}: {})}
}
function mutate(b,login){
 if(b.rev!==rev())fail('Данные изменились. Обновите страницу')
 const all=rows(),find=id=>all.find(x=>x.id===Number(id))
 const change=(r,d)=>sql('UPDATE items SET data=? WHERE id=?').run(JSON.stringify({...r,...d}),r.id)
 const r=find(b.id),d=b.data||{}
 let detail=''
 if(b.action==='invite'||b.action==='toggle'){
  if(login!=='admin'||b.name==='admin')fail('Нет доступа')
  if(b.action==='invite')add(b.name,b.password)
  else{
   sql('UPDATE users SET active=1-active WHERE login=?').run(b.name)
   for(const [k,s] of sessions)if(s.login===b.name)sessions.delete(k)
  }
  detail=b.name
 }else if(b.action==='stage'&&r?.kind==='orders'&&stages.includes(b.stage)){
  const stock=find(r.stock)
  const used=s=>stages.indexOf(s)>=4&&s!=='Отменён'
  if(stock&&used(b.stage)!==used(r.stage)){
   const left=Number(stock.left)+(used(r.stage)?1:-1)*r.count*r.grams
   if(left<0)fail('Не хватает материала на складе')
   change(stock,{left})
  }
  change(r,{stage:b.stage})
  detail='#'+r.id+' '+b.stage
 }else if(b.action==='delete'&&r&&login==='admin'){
  if(all.some(i=>[i.stock,i.client,i.printer].some(x=>Number(x)===r.id)))fail('Запись используется')
  if(r.kind==='orders'&&r.stage!=='Отменён')fail('Сначала отмените заказ')
  sql('DELETE FROM items WHERE id=?').run(r.id)
  detail=r.name
 }else if(b.action==='save'&&['orders','clients','stock','printers','templates','goods'].includes(b.kind)){
  if(typeof d.name!=='string'||!d.name.trim()||Object.values(d).some(v=>!['string','number'].includes(typeof v)||String(v).length>500))fail('Проверьте поля')
  if(b.kind==='orders'||b.kind==='templates'){
   if(d.stock){
    const stock=find(d.stock)
    if(stock?.kind!=='stock'||stock.tech!==d.tech)fail('Проверьте тип материала')
    d.rate=stock.rate
   }
   d.total=price(d)
   d.stage=stages[0]
   d.created=new Date().toISOString()
  }else if(['left','rate','machine','life','watts'].some(k=>k in d&&!(Number(d[k])>=0&&Number(d[k])<=1e9)))fail('Неверное число')
  if(b.id){
   if(!r||r.kind!==b.kind||r.kind==='orders')fail('Недоступно')
   change(r,d)
  }else sql('INSERT INTO items(kind,data) VALUES(?,?)').run(b.kind,JSON.stringify(d))
  detail=b.kind+' '+d.name
 }else fail('Действие недоступно')
 sql('INSERT INTO audit(at,actor,action) VALUES(?,?,?)').run(new Date().toISOString(),login,b.action+' '+detail)
 db.exec('UPDATE meta SET rev=rev+1')
}
let attempts=[]
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
 const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 try{
  if(!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host))return json(403,{})
  const files={'/':'index.html','/app.mjs':'app.mjs','/pricing.mjs':'pricing.mjs','/style.css':'style.css'}
  if(Object.hasOwn(files,req.url)){
   res.setHeader('Content-Type',(req.url==='/'?'text/html':req.url.endsWith('css')?'text/css':'text/javascript')+'; charset=utf-8')
   return res.end(readFileSync(new URL(files[req.url],import.meta.url)))
  }
  if(req.url!=='/api'||req.method!=='POST'||req.headers['content-type']!=='application/json'||(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host))return json(403,{})
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){raw+=chunk;if(raw.length>32000)fail('Запрос слишком большой')}
  const b=JSON.parse(raw),sid=req.headers.cookie?.match(/(?:^|; )pd=([a-f0-9]+)/)?.[1]
  if(b.action==='login'){
   attempts=attempts.filter(t=>Date.now()-t<60000)
   if(attempts.length>=10)fail('Повторите через минуту')
   attempts.push(Date.now())
   const u=user(b.name),[salt,hash]=u?.hash.split(':')||[]
   if(!u?.active||!timingSafeEqual(scryptSync(b.password,salt,64),Buffer.from(hash,'hex')))fail('Вход отклонён')
   const id=token()
   sessions.set(id,{login:b.name,until:Date.now()+28800000})
   res.setHeader('Set-Cookie','pd='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800')
   return json(200,view(b.name))
  }
  if(b.action==='logout')sessions.delete(sid)
  const s=sessions.get(sid)
  if(!s||s.until<Date.now()||!user(s.login)?.active)return json(401,{})
  if(b.action!=='read'){
   db.exec('BEGIN IMMEDIATE')
   try{mutate(b,s.login);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  }
  json(200,view(s.login))
 }catch(e){json(400,{error:e.code?'Ошибка данных':e.message})}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))
