import {commerce} from './commerce.mjs'
import {identities} from './identity.mjs'
import {build,initial} from './geometry.mjs'
import {createServer} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {price,stages,used} from './pricing.mjs'
if(process.loadEnvFile&&process.env.DB_FILE!==':memory:'){try{process.loadEnvFile('.env')}catch(e){if(e.code!=='ENOENT')throw e}}
const db=new DatabaseSync(process.env.DB_FILE||'printdesk.sqlite')
db.exec(`CREATE TABLE IF NOT EXISTS users(login TEXT PRIMARY KEY,hash TEXT,active INTEGER);
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT,data TEXT);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,at TEXT,actor TEXT,action TEXT);
CREATE TABLE IF NOT EXISTS meta(rev INTEGER);
INSERT INTO meta SELECT 0 WHERE NOT EXISTS(SELECT 1 FROM meta)`)
const sql=q=>db.prepare(q), token=()=>randomBytes(32).toString('hex')
const fail=m=>{throw Error(m)}
for(const table of ['users','items','audit']){
 if(!sql('PRAGMA table_info('+table+')').all().some(c=>c.name==='shop'))db.exec("ALTER TABLE "+table+" ADD COLUMN shop TEXT NOT NULL DEFAULT 'admin'")
}
db.exec("CREATE TABLE IF NOT EXISTS platform(id INTEGER PRIMARY KEY, data TEXT)")
db.exec("CREATE TABLE IF NOT EXISTS originals(id INTEGER PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, bytes BLOB NOT NULL)")
const config=()=>JSON.parse(sql('SELECT data FROM platform WHERE id=1').get()?.data||'{"title":"Printdesk","message":"","paused":false}')
function systemInfo(){
 return {counts:sql('SELECT shop,kind,count(*) AS n FROM items GROUP BY shop,kind').all(),
  events:sql('SELECT at,actor,shop,substr(action,1,instr(action,\' \')-1) AS operation FROM audit ORDER BY id DESC LIMIT 150').all()}
}
function add(login,password,shop='admin'){
 if(!/^[a-zA-Z0-9_.-]{3,32}$/.test(login)||typeof password!=='string'||password.length<12||password.length>256)fail('Логин 3–32 латинских символа, пароль 12–256 символов')
 if(user(login))fail('Логин занят')
 const salt=token()
 sql('INSERT INTO users(login,hash,active,shop) VALUES(?,?,1,?)').run(login,salt+':'+scryptSync(password,salt,64).toString('hex'),shop)
}
const user=name=>sql('SELECT * FROM users WHERE login=?').get(name)
if(!user('admin')){
 const key=process.env.ADMIN_PASSWORD||token().slice(0,24)
 add('admin',key)
 if(!process.env.ADMIN_PASSWORD)console.log('Сохраните пароль admin, показывается один раз:',key)
}
const sessions=new Map(), port=Number(process.env.PORT||3030)
const rows=(shop='admin')=>sql('SELECT * FROM items WHERE shop=? ORDER BY id DESC').all(shop).map(r=>({...JSON.parse(r.data),id:r.id,kind:r.kind}))
const legacy={'Оценка':'Согласование','Ожидает оплаты':'Подтверждён','В очереди':'Подтверждён','Постобработка':'Сборка заказа','Контроль':'Сборка заказа','Передан':'В доставке'}
for(const x of rows())if(x.kind==='orders'&&Object.hasOwn(legacy,x.stage))sql('UPDATE items SET data=? WHERE id=?').run(JSON.stringify({...x,stage:legacy[x.stage]}),x.id)
const rev=()=>sql('SELECT rev FROM meta').get().rev
const store=commerce({db,sql,rows,user})
function view(login,remote=false){
 if(remote)return {remote:true,login,site:{title:config().title},rev:rev(),items:[],store:store.catalog(login)}
 const {shop}=user(login)
 const users=login==='admin'?sql('SELECT login,active,shop,EXISTS(SELECT 1 FROM managers m WHERE m.login=users.login) AS manager FROM users').all():sql('SELECT login,active,shop FROM users WHERE shop=?').all(shop)
 return {login,shop,store:store.catalog(login),site:config(),...(login==='admin'?{system:systemInfo()}:{}),rev:rev(),items:rows(shop),...(shop===login?{users,audit:sql('SELECT * FROM audit WHERE shop=? ORDER BY id DESC LIMIT 100').all(shop)}:{})}
}
function mutate(b,login){
 if(b.rev!==rev())fail('Данные изменились. Обновите страницу')
 const {shop}=user(login),owner=shop===login
 const all=rows(shop),find=id=>all.find(x=>x.id===Number(id))
 const change=(r,d)=>sql('UPDATE items SET data=? WHERE id=?').run(JSON.stringify({...r,...d}),r.id)
 const r=find(b.id),d=b.data||{}
 let detail=''
 if(config().paused&&login!=='admin')fail('Сайт временно доступен только для просмотра')
 if(['offer','buy','advance','broadcast'].includes(b.action)){
  detail=store.mutate(b,login)
 }else if(b.action==='mesh'){
  if(!owner&&!store.manager(login))fail('Нет доступа')
  const src=find(b.source)
  if(b.id&&(!r?.imported||r.kind!=='models'||r.id!==src?.id))fail('Модель не найдена')
  if(!b.bytes&&(!src?.imported||src.kind!=='models'))fail('Исходник не найден')
  const name=d.name?.trim(),filename=b.bytes?d.filename:src.filename
  if(!name||name.length>160||typeof filename!=='string'||filename.length>300||!/[.](stl|3mf)$/i.test(filename))fail('Проверьте название')
  if(!Array.isArray(d.edit)||d.edit.length!==6||!d.edit.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=10000&&(i>=3||Math.abs(v)>=0.00001)))fail('Проверьте масштаб и углы')
  if(!Number.isInteger(d.faces)||d.faces<1||d.faces>1500000||!Array.isArray(d.size)||d.size.length!==3||!d.size.every(v=>Number.isFinite(v)&&v>=0&&v<=2e8))fail('Проверьте геометрию')
  const record=JSON.stringify({name,filename,cc:Number(d.cc)||0,material:String(d.material||'').slice(0,100),imported:true,edit:d.edit,faces:d.faces,size:d.size,tech:d.tech==='SLA'?'SLA':'FDM',group:String(d.group||'').slice(0,120),note:String(d.note||'').slice(0,500),hours:Number(d.hours)||0,grams:Number(d.grams)||0})
  if(b.id)sql('UPDATE items SET data=? WHERE id=? AND shop=?').run(record,r.id,shop)
  else{
   const id=sql("INSERT INTO items(kind,data,shop) VALUES('models',?,?)").run(record,shop).lastInsertRowid
   if(b.bytes)sql('INSERT INTO originals VALUES(?,?)').run(id,b.bytes)
   else if(!sql('INSERT INTO originals SELECT ?,bytes FROM originals WHERE id=?').run(id,src.id).changes)fail('Нет исходного файла')
  }
  detail=name
 }else if(b.action==='platform'){
  if(login!=='admin')fail('Нет доступа')
  if(typeof d.title!=='string'||!d.title.trim()||d.title.length>32||typeof d.message!=='string'||d.message.length>280)fail('Проверьте название и сообщение')
  sql('INSERT OR REPLACE INTO platform VALUES(1,?)').run(JSON.stringify({title:d.title.trim(),message:d.message,paused:d.paused===true}))
  detail='Настройки сайта'
 }else if(b.action==='password'){
  if(login!=='admin')fail('Нет доступа')
  const [salt,hash]=user(login).hash.split(':')
  if(!timingSafeEqual(scryptSync(b.current,salt,64),Buffer.from(hash,'hex')))fail('Неверный текущий пароль')
  if(typeof b.password!=='string'||b.password.length<12||b.password.length>256)fail('Пароль от 12 до 256 символов')
  const next=token()
  sql('UPDATE users SET hash=? WHERE login=?').run(next+':'+scryptSync(b.password,next,64).toString('hex'),login)
  for(const [k,v] of sessions)if(v.login===login)sessions.delete(k)
  detail='Смена пароля'
 }else if(b.action==='invite'||b.action==='toggle'){
  if(!owner||b.name===login)fail('Нет доступа')
  if(b.action==='invite'){
   if(['shop','manager'].includes(b.role)&&login!=='admin')fail('Нет доступа')
   add(b.name,b.password,b.role==='shop'?b.name:shop)
   if(b.role==='manager')sql('INSERT INTO managers(login) VALUES(?)').run(b.name)
  }
  else{
   const target=user(b.name)
   if(!target||(login!=='admin'&&target.shop!==shop))fail('Нет доступа')
   sql('UPDATE users SET active=1-active WHERE login=?').run(b.name)
   for(const [k,s] of sessions)if(s.login===b.name||s.shop===b.name)sessions.delete(k)
  }
  detail=b.name
 }else if(b.action==='move'&&r?.kind==='stock'){
  const left=Number(r.left)+b.delta
  if(!Number.isFinite(left)||left<0||left>1e9)fail('Проверьте остаток')
  change(r,{left})
  detail=r.name+' '+b.delta
 }else if(b.action==='stage'&&r?.kind==='orders'&&stages.includes(b.stage)){
  const stock=find(r.stock)

  if(stock&&used(b.stage)!==used(r.stage)){
   const left=Number(stock.left)+(used(r.stage)?1:-1)*(r.total.volume??r.count*r.grams)
   if(left<0)fail('Не хватает материала на складе')
   change(stock,{left})
  }
  change(r,{stage:b.stage})
  detail='#'+r.id+' '+b.stage
 }else if(b.action==='delete'&&r&&owner){
  store.guard(r,shop)
  if(all.some(i=>[i.stock,i.client,i.printer].some(x=>Number(x)===r.id)))fail('Запись используется')
  if(r.kind==='orders'&&r.stage!=='Отменён')fail('Сначала отмените заказ')
  sql('DELETE FROM items WHERE id=?').run(r.id)
  detail=r.name
 }else if(b.action==='save'&&['settings','markets','models','calendar','dryers','baths','lamps','stations','parts','orders','clients','stock','printers','templates','goods'].includes(b.kind)){
  store.guard(r,shop,d)
  if(r?.imported||d.imported)fail('Используйте редактор 3D')
  if(b.kind==='settings'&&!owner)fail('Нет доступа')
  if(b.kind==='stock'&&r&&d.tech!==r.tech&&all.some(x=>+x.stock===r.id))fail('Материал используется в заказе')
  if(typeof d.name!=='string'||!d.name.trim()||Object.entries(d).some(([k,v])=>k==='photo'?!!v&&(!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(v)||v.length>180000):!['string','number'].includes(typeof v)||String(v).length>500))fail('Проверьте поля')
  if(b.kind==='models'&&(d.shape||r?.shape)){
   if(login!=='admin')fail('Изменять геометрию может только администратор')
   if(!d.shape)fail('Откройте модель в конструкторе')
   const mesh=build(d)
   d.grams=Number((d.tech==='SLA'?mesh.volume:mesh.grams).toFixed(3))
   if(!['FDM','SLA'].includes(d.tech)||!(Number(d.hours)>=0&&Number(d.hours)<=100000))fail('Проверьте технологию и время')
  }
  if(b.kind==='orders'||b.kind==='templates'){
   if(d.stock){
    const stock=find(d.stock)
    if(stock?.kind!=='stock'||stock.tech!==d.tech)fail('Проверьте тип материала')
    d.rate=stock.rate
   }
   d.total=price(d)
   d.stage=stages[0]
   d.created=new Date().toISOString()
  }else if(['left','rate','speed','saleRate','bedX','bedY','bedZ','mx','my','mz','life','watts',...(b.kind==='models'?[]:['machine'])].some(k=>k in d&&!(Number(d[k])>=0&&Number(d[k])<=1e9)))fail('Неверное число')
  if(b.id){
   if(!r||r.kind!==b.kind||r.kind==='orders')fail('Недоступно')
   change(r,d)
  }else sql('INSERT INTO items(kind,data,shop) VALUES(?,?,?)').run(b.kind,JSON.stringify(d),shop)
  detail=b.kind+' '+d.name
 }else fail('Действие недоступно')
 sql('INSERT INTO audit(at,actor,action,shop) VALUES(?,?,?,?)').run(new Date().toISOString(),login,b.action+' '+detail,shop)
 db.exec('UPDATE meta SET rev=rev+1')
}
const identity=identities({db,sql,add,user})
const external=process.env.PD_PUBLIC_ORIGIN||''
if(external&&(!external.startsWith('https://')||new URL(external).origin!==external))throw Error('PD_PUBLIC_ORIGIN должен быть HTTPS-адресом без завершающего слеша')
function signIn(res,login,remote=false){
 const id=token()
 sessions.set(id,{remote,shop:user(login).shop,login,until:Date.now()+28800000})
 res.setHeader('Set-Cookie','pd='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800'+(remote?'; Secure':''))
}
let attempts=[]
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
 const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 try{
  const remote=!!external&&'https://'+req.headers.host===external
  if(!remote&&!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host))return json(403,{})
  if(remote){
   if(req.method==='POST'&&req.headers.origin!==external)return json(403,{})
   if(req.url==='/admin'||req.url.startsWith('/mesh/')||req.url.startsWith('/auth/'))return json(403,{})
  }
  const files={'/orders.mjs':'orders.mjs','/quote.mjs':'quote.mjs','/orders.css':'orders.css','/entry.mjs':'entry.mjs','/fit.mjs':'fit.mjs','/tools.mjs':'tools.mjs','/solid.mjs':'solid.mjs','/manifold.mjs':'manifold.mjs','/manifold.wasm':'manifold.wasm','/mesh.mjs':'mesh.mjs','/editor.mjs':'editor.mjs','/render3d.mjs':'render3d.mjs','/admin':'admin.html','/admin.mjs':'admin.mjs','/admin.css':'admin.css','/geometry.mjs':'geometry.mjs','/viewer.mjs':'viewer.mjs','/':'index.html','/app.mjs':'app.mjs','/slicer.mjs':'slicer.mjs','/pricing.mjs':'pricing.mjs','/style.css':'style.css'}
  if(Object.hasOwn(files,req.url)){
   res.setHeader('Content-Type',req.url.endsWith('.wasm')?'application/wasm':(files[req.url].endsWith('.html')?'text/html':req.url.endsWith('css')?'text/css':'text/javascript')+'; charset=utf-8')
   return res.end(readFileSync(new URL(files[req.url],import.meta.url)))
  }
  if(req.method==='GET'&&req.url==='/access')return json(200,remote?{remote:true,providers:[],sms:false}:identity.info)
  if(req.method==='GET'&&req.url.startsWith('/auth/')){
   res.setHeader('Referrer-Policy','no-referrer')
   try{
    const login=await identity.finish(req)
    signIn(res,login);res.writeHead(303,{Location:'/'})
   }catch{res.writeHead(303,{Location:'/#auth-error'})}
   return res.end()
  }
  const sid=req.headers.cookie?.match(/(?:^|; )pd=([a-f0-9]+)/)?.[1]
  const session=sessions.get(sid)
  if(session&&!!session.remote!==remote)return json(401,{})
  if(/^\/camera\/\d+$/.test(req.url)||req.url==='/pulse'){
   const valid=()=>session&&sessions.get(sid)===session&&session.until>Date.now()&&user(session.login)?.active&&user(session.shop)?.active
   if(!valid())return json(401,{})
   if(req.url==='/pulse')return json(200,{rev:rev()})
   return await store.frame(req,res,session.login,valid,json)
  }
  if(req.url.startsWith('/mesh/')){
   if(!session||session.until<Date.now()||!user(session.login)?.active||!user(session.shop)?.active)return json(401,{})
   if(req.method==='GET'&&/^[/]mesh[/][0-9]+$/.test(req.url)){
    const item=sql('SELECT bytes FROM originals JOIN items USING(id) WHERE shop=? AND id=?').get(session.shop,Number(req.url.slice(6)))
    if(!item)return json(404,{})
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment','X-Content-Type-Options':'nosniff'})
    return res.end(item.bytes)
   }
   if((session.login!==session.shop&&!store.manager(session.login))||req.url!=='/mesh/upload'||req.method!=='POST'||req.headers.origin!=='http://'+req.headers.host||req.headers['content-type']!=='application/octet-stream')return json(403,{})
   const chunks=[]
   let length=0
   for await(const chunk of req){length+=chunk.length;if(length>80*1024*1024+16388)fail('Файл превышает 80 МБ');chunks.push(chunk)}
   const raw=Buffer.concat(chunks),len=raw.readUInt32LE(0),bytes=raw.subarray(4+len)
   if(!len||len>16384||!bytes.length||bytes.length>80*1024*1024)fail('Ошибка загрузки')
   const {data,rev:version}=JSON.parse(raw.subarray(4,4+len).toString())
   if(sessions.get(sid)!==session||session.until<Date.now())return json(401,{})
   db.exec('BEGIN IMMEDIATE')
   try{mutate({action:'mesh',bytes,data,rev:version},session.login);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
   return json(200,view(session.login))
  }
  if(req.url!=='/api'||req.method!=='POST'||req.headers['content-type']!=='application/json'||(!remote&&req.headers.origin&&req.headers.origin!=='http://'+req.headers.host))return json(403,{})
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){raw+=chunk;if(raw.length>215000)fail('Запрос слишком большой')}
  const b=JSON.parse(raw)
  if(b.action==='mesh')delete b.bytes
  if(remote&&!['login','read','logout','advance','buy'].includes(b.action))return json(403,{error:'Только для клиентов'})
  if(['register','sms','oauth'].includes(b.action)){
   if(config().paused)fail('Регистрация временно отключена')
   const result=await identity.start(b,'http://'+req.headers.host,res)
   if(!result.login)return json(200,result)
   signIn(res,result.login)
   return json(200,{ok:true})
  }
  if(b.action==='login'){
   attempts=attempts.filter(t=>Date.now()-t<60000)
   if(attempts.length>=10)fail('Повторите через минуту')
   attempts.push(Date.now())
   const u=user(b.name),[salt,hash]=u?.hash.split(':')||[]
   if(!u?.active||!user(u.shop)?.active||!timingSafeEqual(scryptSync(b.password,salt,64),Buffer.from(hash,'hex')))fail('Вход отклонён')
   if(remote&&u.shop==='admin')fail('Для сотрудников нужен локальный вход')
   signIn(res,b.name,remote)
   return json(200,view(b.name,remote))
  }
  if(b.action==='logout')sessions.delete(sid)
  const s=sessions.get(sid)
  if(!s||s.until<Date.now()||!user(s.login)?.active||!user(s.shop)?.active)return json(401,{})
  if(b.action!=='read'){
   db.exec('BEGIN IMMEDIATE')
   try{mutate(b,s.login);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  }
  json(200,view(s.login,remote))
 }catch(e){json(400,{error:e.code?'Ошибка данных':e.message})}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))
