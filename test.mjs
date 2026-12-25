import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {price} from './pricing.mjs'
const data={name:'Кронштейн',count:2,grams:50,rate:1000,hours:2,watts:100,power:5,machine:50000,life:5000,minutes:30,wage:400,pack:20,shipping:0,tax:5,commission:5,target:100,mode:'Прибыль',tech:'FDM'}
assert.equal(price(data).cost,362)
assert.ok(Math.abs(price(data).profit-100)<1e-6)
assert.throws(()=>price({...data,life:0}))
const password='test-only-secret'
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,ADMIN_PASSWORD:password,PORT:'38317',DB_FILE:':memory:'},stdio:['ignore','pipe','inherit']})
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
 await call('toggle',{name:'worker'},400)
 await call('delete',{id:2},400)
 cookie=owner
 await call('toggle',{name:'worker'})
 cookie=worker
 await call('read',{},401)
 console.log('OK: pricing, login, stock, stages, permissions and revocation')
}finally{server.kill()}
