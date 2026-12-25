import {operate} from './solid.mjs'
import {readSTL,bounds,transform,binarySTL} from './mesh.mjs'
import {build,shapes,stl,initial} from './geometry.mjs'
import {sliced,parseGcode} from './slicer.mjs'
import {deflateRawSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {price} from './pricing.mjs'
for(const shape of Object.keys(shapes)){
 const mesh=build({shape})
 assert.ok(mesh.volume>0)
 const binary=stl(mesh)
 assert.equal(binary.byteLength,84+50*mesh.triangles.length)
 assert.equal(new DataView(binary).getUint32(80,true),mesh.triangles.length)
 const edges=new Map()
 for(const tri of mesh.triangles){
  for(let i=0;i<3;i++){
   const a=tri[i].join(),b=tri[(i+1)%3].join()
   const key=[a,b].sort().join('/')
   const edge=edges.get(key)||[0,0]
   edge[0]++;edge[1]+=a<b?1:-1;edges.set(key,edge)
  }
 }
 assert.ok([...edges.values()].every(([n,d])=>n===2&&!d),shape)
}
assert.ok(Math.abs(build({shape:'block',width:10,height:10,depth:10}).volume-1)<1e-10)
assert.throws(()=>build({shape:'tube',width:10,wall:6}))
const block=await operate({op:'new',size:[60,40,12]})
const through=await operate({op:'hole',p:block,diameter:6,depth:0})
const mountingPlate=await operate({op:'new',shape:'plate',size:[60,40,12],diameter:6,inset:8})
function volume(p){
 let sum=0
 for(let i=0;i<p.length;i+=9){
  const [x,y,z,a,b,c,d,e,f]=p.subarray(i,i+9)
  sum+=x*(b*f-c*e)+y*(c*d-a*f)+z*(a*e-b*d)
 }
 return sum/6
}
assert.ok(Math.abs(volume(block)-volume(through)-Math.PI*9*12)<1)
assert.ok(Math.abs(volume(block)-volume(mountingPlate)-4*Math.PI*9*12)<5)
assert.ok(volume(await operate({op:'face',p:block,index:0,distance:2}))>volume(block))
assert.ok(volume(await operate({op:'face',p:block,index:0,distance:-2}))<volume(block))
function top(p){
 for(let i=0;i<p.length;i+=9)if([2,5,8].every(k=>p[i+k]===12))return i/9
}
const plateTop=top(mountingPlate)
assert.equal((await operate({op:'pick',p:mountingPlate,index:plateTop})).loops.length,5)
const lifted=await operate({op:'face',p:mountingPlate,index:plateTop,distance:3})
assert.ok(Math.abs(volume(lifted)-volume(mountingPlate)*1.25)<.1)
const edge={p:block,index:top(block),radius:2,point:[29,19,12]}
for(const op of ['round','bevel'])for(const perimeter of [true,false]){
 const all=await operate({...edge,op,perimeter})
 const single=await operate({...edge,op,perimeter,nearest:true})
 assert.ok(volume(all)<volume(single)&&volume(single)<volume(block))
 if(!perimeter)assert.ok(Math.abs(volume(block)-volume(all)-48*(op==='round'?4-Math.PI:2))<.6)
}
await assert.rejects(operate({...edge,op:'round',radius:30}))
const pair=await operate({op:'join',p:block,other:block,offset:[30,0,0]})
assert.ok(Math.abs(volume(pair)-90*40*12)<.01)
await assert.rejects(operate({op:'new',shape:'washer',diameter:100}))
const sample=readSTL(stl(build({shape:'tray',width:60,depth:40,height:25})))
assert.deepEqual(bounds(sample).size,[60,40,25])
const edited=transform(sample,bounds(sample).center,[2,-2,2,90,0,0])
assert.deepEqual(bounds(readSTL(binarySTL(edited))).size,[120,50,80])
const ascii='solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 2 0 0\nvertex 0 3 0\nendloop\nendfacet\nendsolid a'
assert.deepEqual(bounds(readSTL(new TextEncoder().encode(ascii).buffer)).size,[2,3,0])
assert.throws(()=>readSTL(new ArrayBuffer(10)))
const data={name:'Кронштейн',count:2,grams:50,rate:1000,hours:2,watts:100,power:5,machine:50000,life:5000,minutes:30,wage:400,pack:20,shipping:0,tax:5,commission:5,target:100,mode:'Прибыль',tech:'FDM'}
assert.equal(price(data).cost,362)
assert.ok(Math.abs(price(data).profit-100)<1e-6)
assert.throws(()=>price({...data,life:0}))
const plate=price({...data,scope:'На весь стол',waste:10,extra:10,extraRate:1000,mins:30})
assert.ok(Math.abs(plate.volume-55)<1e-6)
assert.equal(plate.hours,2.5)
assert.equal(plate.material,65)
assert.equal(price({...data,mode:'Цена',target:1000,discount:10,fixed:50}).profit,398)
assert.equal(price({...data,mode:'Наценка',target:50,base_work:'Нет'}).sale,443)
const snippet='; filament used [g] = 21.5, 2\n; estimated printing time (normal mode) = 2h 30m'
assert.deepEqual(parseGcode(snippet),{grams:23.5,hours:2.5})
const fname=Buffer.from('Metadata/plate_1.gcode'),compressed=deflateRawSync(snippet)
const header=Buffer.alloc(30),directory=Buffer.alloc(46),end=Buffer.alloc(22)
header.writeUInt32LE(0x04034b50);header.writeUInt16LE(fname.length,26)
directory.writeUInt32LE(0x02014b50);directory.writeUInt16LE(8,10);directory.writeUInt32LE(compressed.length,20);directory.writeUInt16LE(fname.length,28)
end.writeUInt32LE(0x06054b50);end.writeUInt32LE(directory.length+fname.length,12);end.writeUInt32LE(header.length+fname.length+compressed.length,16)
assert.deepEqual(await sliced(new File([header,fname,compressed,directory,fname,end],'test.3mf')),{grams:23.5,hours:2.5})
import {fit} from './fit.mjs'
const printer={name:'P',tech:'FDM',bedX:180,bedY:200,bedZ:150,supports:'PLA, PETG'}
const sampleJob={size:[190,160,140],material:'PLA',tech:'FDM'}
assert.equal(fit(printer,sampleJob).rank,1)
assert.equal(fit(printer,{...sampleJob,sliced:true}).rank,3)
assert.equal(fit(printer,{...sampleJob,size:[180,200,150]}).rank,0)
assert.equal(fit(printer,{...sampleJob,material:'ABS'}).rank,3)
assert.equal(fit(printer,{...sampleJob,tech:'SLA'}).rank,3)
assert.equal(fit(printer,{...sampleJob,size:[]}).rank,2)
assert.deepEqual(parseGcode(';MINX:2\n;MINY:3\n;MINZ:0\n;MAXX:22\n;MAXY:33\n;MAXZ:8\n; filament_type = PLA').size,[20,30,8])
import {identities} from './identity.mjs'
import {DatabaseSync} from 'node:sqlite'
{
 const db=new DatabaseSync(':memory:'),sql=s=>db.prepare(s)
 const people=new Map()
 const env={PD_OPERATOR:'Test',PD_CONTACT:'Test',PD_POLICY:'Test',PD_CONSENT:'Test',PD_TERMS:'Test',PD_SMS:'yes',SMSRU_API_ID:'test',PD_PHONE_KEY:'x'.repeat(32),PD_FOREIGN:'yes',VK_ID:'1',YANDEX_ID:'2',YANDEX_SECRET:'demo',GOOGLE_ID:'3',GOOGLE_SECRET:'demo',GITHUB_ID:'4',GITHUB_SECRET:'demo'}
 let code,cookie
 const access=identities({db,sql,env,add:name=>people.set(name,{active:true}),user:k=>people.get(k),transport:async(url,args)=>{
  if(args?.to){code=args.msg.match(/\d{6}/)[0];return {sms:{[args.to]:{status:'OK'}}}}
  if(args){assert.ok(args.code_verifier);return {access_token:'demo',user_id:12}}
  return {id:'test',sub:'test'}
 }})
 const accept={terms:true,privacy:true,version:access.info.version}
 const sms={...accept,action:'sms',phone:'+79000000000'}
 assert.ok((await access.start(sms)).sent)
 await assert.rejects(access.start({...sms,code:'wrong'}))
 assert.match((await access.start({...sms,code})).login,/^sms_/)
 await assert.rejects(access.start({...sms,code}))
 for(const provider of ['google','github','vk','yandex']){
  const flow=await access.start({...accept,action:'oauth',provider},'http://localhost:3030',{setHeader:(k,v)=>cookie=v.split(';')[0]})
  const state=new URL(flow.redirect).searchParams.get('state')
  const req={headers:{host:'localhost:3030',cookie},url:'/auth/'+provider+'?code=demo&device_id=demo&state='+state}
  await assert.rejects(access.finish({...req,headers:{...req.headers,cookie:''}}))
  assert.ok((await access.finish(req)).startsWith(provider+'_'))
  await assert.rejects(access.finish(req))
 }
 assert.equal(sql('SELECT COUNT(*) AS n FROM consents').get().n,5)
 db.close()
}
const password='test-only-secret'
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,ADMIN_PASSWORD:password,PD_PUBLIC_ORIGIN:'https://orders.example.test',PORT:'38317',DB_FILE:':memory:'},stdio:['ignore','pipe','inherit']})
try{
 await once(server.stdout,'data')
 let cookie='',rev=0
 async function call(action,extra={},status=200){
 const r=await fetch('http://127.0.0.1:38317/api',{method:'POST',headers:{'Content-Type':'application/json',cookie},body:JSON.stringify({action,rev,...extra})})
 const body=await r.json()
 assert.equal(r.status,status,JSON.stringify(body))
 if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
 rev=body.rev??rev
 return body
 }
 await call('read',{},401)
 const info=await (await fetch('http://127.0.0.1:38317/access')).json()
 const registration={name:'isolated',password,repeat:password,version:info.version,terms:true,privacy:true}
 await call('register',{...registration,privacy:false},400)
 await call('register',{...registration,terms:false},400)
 await call('register',{...registration,version:'wrong'},400)
 await call('register',registration)
 const newUser=await call('read')
 assert.equal(newUser.shop,'isolated');assert.equal(newUser.system,undefined);assert.equal(newUser.items.length,0)
 await call('platform',{data:{title:'No',message:''}},400)
 await call('login',{name:'admin',password})
 await call('invite',{name:'worker',password})
 const owner=cookie
 await call('save',{kind:'stock',data:{name:'PLA',tech:'FDM',left:120,rate:1000}})
 await call('save',{kind:'orders',data:{...data,stock:1}})
 const stage=stage=>call('stage',{id:2,stage})
 assert.equal((await stage('Печать')).items[1].left,20)
 assert.equal((await stage('Закрыт')).items[1].left,20)
 assert.equal((await stage('Отменён')).items[1].left,120)
 await call('login',{name:'worker',password})
 const worker=cookie
 await call('save',{kind:'settings',data:{name:'test'}},400)
 await call('save',{kind:'orders',data:{...data,stock:1,scope:'На весь стол'}})
 const moved=await call('stage',{id:3,stage:'Печать'})
 assert.equal(moved.items.find(x=>x.id===1).left,70)
 await call('move',{id:1,delta:-71},400)
 await call('move',{id:1,delta:10})
 await call('stage',{id:3,stage:'Сборка заказа'})
 const result=await call('stage',{id:3,stage:'Отменён'})
 assert.equal(result.items.find(x=>x.id===1).left,130)
 await call('toggle',{name:'worker'},400)
 await call('delete',{id:2},400)
 cookie=owner
 await call('toggle',{name:'worker'})
 cookie=worker
 await call('read',{},401)
 cookie=owner
 await call('invite',{name:'studio',password,role:'shop'})
 const studio=await call('login',{name:'studio',password})
 assert.equal(studio.system,undefined)
 await call('platform',{data:{title:'Test',message:''}},400)
 await call('save',{kind:'models',data:{...initial,name:'Vase',tech:'FDM',hours:2}},400)
 assert.equal(studio.items.length,0)
 assert.equal(studio.users.length,1)
 await call('toggle',{name:'worker'},400)
 await call('invite',{name:'helper',password})
 await call('invite',{name:'other',role:'shop',password},400)
 await call('delete',{id:1},400)
 await call('save',{kind:'clients',data:{name:'Private client'}})
 const helper=await call('login',{name:'helper',password})
 assert.equal(helper.items.length,1)
 assert.equal(helper.users,undefined)
 const helperCookie=cookie
 cookie=owner
 assert.ok(!(await call('read')).items.some(x=>x.name==='Private client'))
 const model=await call('save',{kind:'models',data:{...initial,name:'Vase',tech:'FDM',hours:2}})
 assert.ok(model.items[0].grams>0)
 await call('platform',{data:{title:'Test',message:'Hello',paused:true}})
 cookie=helperCookie
 await call('save',{kind:'clients',data:{name:'Client'}},400)
 cookie=owner
 await call('toggle',{name:'studio'})
 cookie=helperCookie
 await call('read',{},401)
 await call('login',{name:'helper',password},400)
 cookie=owner
 await call('password',{current:password,password:'updated-admin-password'})
 await call('read',{},401)
 await call('login',{name:'admin',password:'updated-admin-password'})
 await call('platform',{data:{title:'Workshop',message:'',paused:false}})
 await call('invite',{name:'manager',role:'manager',password})
 const manager=await call('login',{name:'manager',password})
 assert.equal(manager.store.staff,true)
 const managerCookie=cookie
 const printerId=(await call('save',{kind:'printers',data:{...printer,status:'Свободен',speed:20,camera:'usb'}})).items[0].id
 const spool=(await call('save',{kind:'stock',data:{name:'PLA red',material:'PLA',tech:'FDM',left:100,color:'Red',saleRate:2}})).items[0].id
 const offer={name:'Stand',tech:'FDM',size:[40,50,60],grams:20,minutes:0,fixed:250,visible:true,printer:printerId}
 const published=await call('offer',{data:offer})
 assert.equal(published.store.offers[0].options[0].minutes,60)
 const buyer=await call('login',{name:'isolated',password})
 const buyerCookie=cookie
 assert.equal(buyer.store.staff,false)
 await call('offer',{data:offer},400)
 const order={id:buyer.store.offers[0].id,data:{stock:spool,count:2,price:500,minutes:120}}
 await call('buy',{...order,data:{...order.data,price:1}},400)
 const first=(await call('buy',order)).store.orders[0]
 await call('advance',{id:first.id,data:{stage:'Отменён'}})
 const {request}=await import('node:http')
 let clientCookie=''
 const remote=(path,body)=>new Promise((resolve,reject)=>{
  const req=request({hostname:'127.0.0.1',port:38317,path,method:body?'POST':'GET',headers:{host:'orders.example.test',origin:'https://orders.example.test',cookie:clientCookie,'content-type':'application/json'}},res=>{
   if(res.headers['set-cookie'])clientCookie=res.headers['set-cookie'][0].split(';')[0]
   let raw='';res.on('data',x=>raw+=x);res.on('end',()=>resolve({status:res.statusCode,raw}))
  })
  req.on('error',reject);req.end(body?JSON.stringify(body):undefined)
 })
 assert.equal((await remote('/admin')).status,403)
 assert.equal((await remote('/api',{action:'login',name:'manager',password})).status,400)
 const web=JSON.parse((await remote('/api',{action:'login',name:'isolated',password})).raw)
 assert.equal(web.remote,true);assert.equal(web.items.length,0)
 assert.equal((await remote('/api',{action:'offer'})).status,403)
 const second=JSON.parse((await remote('/api',{action:'buy',rev,...order})).raw).store.orders[0]
 await call('read')
 const id=second.id
 const stage2=(stage,status=200)=>call('advance',{id,data:{stage}},status)
 await stage2('Печать',400)
 cookie=managerCookie
 const started=await stage2('Печать')
 assert.equal(started.items.find(x=>x.id===spool).left,60)
 assert.equal(started.items.find(x=>x.id===printerId).status,'Печатает')
 const url='http://127.0.0.1:38317/camera/'+id
 const frame=async(cookie,extra={})=>(await fetch(url,{...extra,headers:{cookie,...extra.headers}})).status
 assert.equal(await frame(buyerCookie),403)
 const live=(await call('broadcast',{id,data:{on:true}})).store.orders[0]
 const jpeg={method:'POST',headers:{'content-type':'image/jpeg','x-stream':live.stream,origin:'http://127.0.0.1:38317'},body:Buffer.from([255,216,255,217])}
 assert.equal(await frame(buyerCookie,jpeg),403)
 assert.equal(await frame(managerCookie,jpeg),200)
 assert.equal(await frame(buyerCookie),200)
 assert.equal((await remote('/camera/'+id)).status,200)
 const outsider=await call('register',{...registration,name:'outsider'})
 assert.equal((await call('read')).store.orders.length,0)
 assert.equal(await frame(cookie),403)
 cookie=managerCookie
 await stage2('Готов')
 assert.equal(await frame(buyerCookie),403)
 await stage2('Выдан')
 const rates=await call('offer',{id:order.id,data:{...offer,fixed:0,rate:4,hourly:100,setup:50}})
 assert.equal(rates.store.offers[0].options[0].unitPrice,140)
 assert.equal(rates.items.find(x=>x.id===printerId).status,'Свободен')
 console.log('OK: sales, rates, reservations, camera access and manager permissions')
 console.log('OK: admin, meshes, STL, workshops, 3MF, pricing, login, stock, stages, permissions and revocation')
}finally{server.kill()}
