import {choices,quote,steps} from './quote.mjs'
import {randomUUID} from 'node:crypto'
const ok=(x,m='Нет доступа')=>{if(!x)throw Error(m)}
const clean=(v,n=150)=>String(v??'').trim().slice(0,n)
const num=(x,min=0,max=1000000)=>{
 const n=Number(x||0)
 ok(Number.isFinite(n)&&n>=min&&n<=max,'Проверьте числовые поля')
 return n
}
const photos=new Map()
function cameras(){
 const sources={}
 for(const [k,v] of Object.entries(process.env)){
  if(!/^PD_CAM_[A-Z0-9_]+$/.test(k))continue
  try{const u=new URL(v);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)sources[k]=u.href}catch{}
 }
 return sources
}
export function commerce({db,sql,rows,user}){
 db.exec('CREATE TABLE IF NOT EXISTS offers(id INTEGER PRIMARY KEY AUTOINCREMENT,data TEXT);CREATE TABLE IF NOT EXISTS sales(id INTEGER PRIMARY KEY AUTOINCREMENT,buyer TEXT,data TEXT);CREATE INDEX IF NOT EXISTS sales_buyer ON sales(buyer)')
 const sources=cameras()
 const unpack=r=>r&&({...JSON.parse(r.data),id:r.id,buyer:r.buyer})
 const get=id=>unpack(sql('SELECT * FROM sales WHERE id=?').get(Number(id)))
 const card=id=>unpack(sql('SELECT * FROM offers WHERE id=?').get(Number(id)))
 db.exec('CREATE TABLE IF NOT EXISTS managers(login TEXT PRIMARY KEY)')
 const manager=login=>login==='admin'||(user(login)?.shop==='admin'&&!!sql('SELECT 1 FROM managers WHERE login=?').get(login))
 const profile=id=>sql("SELECT data FROM items WHERE kind='printers' AND shop='admin' AND id=?").get(id)
 const sourceFor=p=>p?.camera||'usb'
 const active=id=>sql("SELECT id FROM sales WHERE json_extract(data,'$.printer')=? AND json_extract(data,'$.stage')='Печать'").get(id)
 function catalog(login){
  const staff=manager(login)
  const all=rows('admin')
  const offers=sql('SELECT * FROM offers ORDER BY id DESC').all().map(unpack).filter(c=>staff||c.visible).map(c=>{
   const {id,name,description,photo,tech,size,grams,setup,fixed}=c
   const options=choices(c,all)
   return staff?{...c,options}:{id,name,description,photo,tech,size,grams,setup:fixed?0:setup,options:options.map(({stock,material,color,unitPrice,minutes,max})=>({stock,material,color,unitPrice,minutes,max}))}
  })
  const orders=(staff?sql('SELECT * FROM sales ORDER BY id DESC').all():sql('SELECT * FROM sales WHERE buyer=? ORDER BY id DESC').all(login)).map(unpack)
  return {staff,offers,orders,cameras:staff?Object.keys(sources):[]}
 }
 function move(id,delta){
  const r=sql("SELECT data FROM items WHERE id=? AND kind='stock' AND shop='admin'").get(id)
  ok(r,'Материал не найден')
  const s=JSON.parse(r.data)
  s.left=+(Number(s.left)+delta).toFixed(4)
  ok(s.left>=0,'Недостаточно материала')
  sql('UPDATE items SET data=? WHERE id=?').run(JSON.stringify(s),id)
 }
 function busy(id,status){
  const p=JSON.parse(profile(id).data)
  sql('UPDATE items SET data=? WHERE id=?').run(JSON.stringify({...p,status}),id)
 }
 function mutate(b,login){
  const staff=manager(login),d=b.data||{},all=rows('admin')
  if(b.action==='offer'){
   ok(staff)
   const name=clean(d.name),tech=d.tech==='SLA'?'SLA':'FDM'
   const size=Array.isArray(d.size)?d.size.map(x=>num(x,.001,100000)):[]
   ok(name&&size.length===3,'Укажите название и размеры')
   const c={name,tech,size,description:clean(d.description,800),model:num(d.model),printer:num(d.printer),grams:num(d.grams,.001),minutes:num(d.minutes),rate:num(d.rate),hourly:num(d.hourly),setup:num(d.setup),fixed:num(d.fixed),visible:d.visible===true,photo:clean(d.photo,180001)}
   ok(!c.photo||c.photo.length<=180000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(c.photo),'Некорректная фотография')
   ok(!c.printer||all.some(p=>p.kind==='printers'&&p.id===c.printer),'Выберите принтер')
   ok(c.fixed||c.rate||c.hourly,'Укажите цену или тариф')
   if(b.id){ok(card(b.id));sql('UPDATE offers SET data=? WHERE id=?').run(JSON.stringify(c),b.id)}
   else sql('INSERT INTO offers(data) VALUES(?)').run(JSON.stringify(c))
   return name
  }
  if(b.action==='buy'){
   const c=card(b.id)
   ok(c?.visible,'Карточка недоступна')
   const v=choices(c,all).find(x=>x.stock===+d.stock)
   ok(v,'Материал или принтер уже недоступен')
   const count=num(d.count,1,v.max)
   ok(Number.isInteger(count),'Укажите целое количество')
   const total=quote(c,v,count)
   ok(d.price===total.price&&d.minutes===total.minutes,'Расчёт поменялся. Обновите витрину.')
   move(v.stock,-total.quantity)
   const order={offer:c.id,name:c.name,tech:c.tech,model:c.model,size:c.size,stock:v.stock,material:v.material,color:v.color,printer:v.printer,printerName:v.printerName,reason:v.reason,...total,count,created:Date.now(),stage:steps[0],camera:false}
   const id=sql('INSERT INTO sales(buyer,data) VALUES(?,?)').run(login,JSON.stringify(order)).lastInsertRowid
   return '#'+id
  }
  const o=get(b.id)
  ok(o&&(staff||o.buyer===login))
  const printing=o.stage===steps[1]
  if(b.action==='broadcast'){
   ok(staff&&printing)
   const source=sourceFor(JSON.parse(profile(o.printer).data))
   ok(!d.on||source==='usb'||Object.hasOwn(sources,source),'Камера не настроена')
   if(d.on&&!o.camera){
    const other=sql("SELECT id FROM sales WHERE json_extract(data,'$.camera')=1 AND json_extract(data,'$.source')=? AND id<>?").get(source,o.id)
    ok(!other,'Эту камеру уже смотрит другой заказ. Сначала отключите трансляцию.')
   }
   o.camera=d.on===true;o.source=source;o.stream=randomUUID()
  }else{
   const next=d.stage
   if(next==='Отменён'){
    ok(o.stage===steps[0]||staff&&printing,'Отмена недоступна')
    if(!printing)move(o.stock,o.quantity)
   }else{
    ok(staff&&steps.includes(o.stage)&&steps.indexOf(next)===steps.indexOf(o.stage)+1,'Неверный этап')
    if(next===steps[1]){
     const p=all.find(x=>x.id===o.printer&&x.kind==='printers')
     ok(p&&p.status==='Свободен'&&!active(o.printer),'Освободите назначенный принтер')
     ok(choices({...o,grams:o.quantity/o.count},[p,{id:o.stock,kind:'stock',tech:o.tech,material:o.material,left:o.quantity}]).length,'Профиль принтера изменился. Проверьте совместимость.')
     busy(o.printer,'Печатает');o.started=Date.now()
    }
   }
   if(printing){busy(o.printer,'Свободен');o.ended=Date.now()}
   o.stage=next;o.camera=false
  }
  photos.delete(o.id)
  sql('UPDATE sales SET data=? WHERE id=?').run(JSON.stringify(o),o.id)
  return '#'+o.id
 }
 function guard(r,shop,d){
  if(shop!=='admin'||!r||!['stock','printers'].includes(r.kind))return
  const field=r.kind==='stock'?'stock':'printer'
  const locked=sql("SELECT id FROM sales WHERE json_extract(data,'$."+field+"')=? AND json_extract(data,'$.stage') IN ('В очереди','Печать')").get(r.id)
  if(locked)ok(d&&(r.kind==='stock'?['tech','material','color'].every(k=>r[k]===d[k]):!active(r.id)&&['tech','name','bedX','bedY','bedZ','supports'].every(k=>String(r[k])===String(d[k]))),'Карточка привязана к заказу № '+locked.id)
 }
 async function frame(req,res,login,valid,json){
  const id=Number(req.url.split('/')[2]),o=get(id)
  const allowed=()=>{const x=get(id);return valid()&&x?.stage==='Печать'&&x.camera&&x.stream===o?.stream&&(manager(login)||x.buyer===login)}
  if(!allowed())return json(403,{})
  const usb=o.source==='usb'
  const bytes=async chunks=>{
   const parts=[];let length=0
   for await(const c of chunks){length+=c.length;ok(length<=1200000,'Слишком большой кадр');parts.push(c)}
   const data=Buffer.concat(parts)
   ok(data[0]===255&&data[1]===216&&data.at(-2)===255&&data.at(-1)===217,'Камера не вернула JPEG')
   return data
  }
  let shot=photos.get(id)
  if(req.method==='POST'){
   if(!usb||!manager(login)||req.headers.origin!=='http://'+req.headers.host||req.headers['content-type']!=='image/jpeg'||req.headers['x-stream']!==o.stream)return json(403,{})
   const data=await bytes(req)
   if(!allowed())return json(403,{})
   photos.set(id,{data,at:Date.now()})
   return json(200,{ok:true})
  }
  if(req.method!=='GET')return json(405,{})
  if(!usb&&(!shot||Date.now()-shot.at>1300)){
   try{
    const r=await fetch(sources[o.source],{redirect:'error',signal:AbortSignal.timeout(4000)})
    if(!r.ok||!r.headers.get('content-type')?.startsWith('image/jpeg'))throw Error()
    shot={data:await bytes(r.body),at:Date.now()}
    if(allowed())photos.set(id,shot)
   }catch{return json(503,{})}
  }
  if(!allowed())return json(403,{})
  if(!shot||Date.now()-shot.at>9000)return json(503,{})
  res.writeHead(200,{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'})
  res.end(shot.data)
 }
 setInterval(()=>{for(const [id,v] of photos)if(Date.now()-v.at>9000)photos.delete(id)},10000).unref()
 db.exec("UPDATE sales SET data=json_set(data,'$.camera',json('false')) WHERE json_extract(data,'$.camera')=1")
 return {catalog,mutate,guard,frame,manager}
}
