import {randomInt,randomBytes,createHash,createHmac} from 'node:crypto'
const hash=value=>createHash('sha256').update(value).digest('base64url')
const key=()=>randomBytes(32).toString('base64url')
const ensure=(ok,msg='Проверка не пройдена. Начните заново.')=>{if(!ok)throw Error(msg)}
const providers={
 vk:['VK ID','https://id.vk.com/authorize','https://id.vk.com/oauth2/auth'],
 yandex:['Яндекс ID','https://oauth.yandex.ru/authorize','https://oauth.yandex.ru/token','https://login.yandex.ru/info?format=json'],
 google:['Google','https://accounts.google.com/o/oauth2/v2/auth','https://oauth2.googleapis.com/token','https://openidconnect.googleapis.com/v1/userinfo','openid'],
 github:['GitHub','https://github.com/login/oauth/authorize','https://github.com/login/oauth/access_token','https://api.github.com/user']
}
async function request(url,params,headers={}){
 try{
  const response=await fetch(url,{method:params?'POST':'GET',headers:{Accept:'application/json',...headers},body:params?new URLSearchParams(params):undefined,redirect:'error',signal:AbortSignal.timeout(12000)})
  if(!response.ok)throw Error()
  return await response.json()
 }catch{throw Error('Сервис подтверждения недоступен. Повторите позже.')}
}
export function identities({db,sql,add,user,env=process.env,transport=request}){
 db.exec('CREATE TABLE IF NOT EXISTS identities(provider TEXT,subject TEXT,login TEXT UNIQUE,PRIMARY KEY(provider,subject)); CREATE TABLE IF NOT EXISTS consents(login TEXT,at TEXT,method TEXT,version TEXT,document TEXT);')
 const name=env.PD_OPERATOR,contact=env.PD_CONTACT
 const live=!!(name&&contact&&env.PD_POLICY&&env.PD_CONSENT&&env.PD_TERMS)
 const mode=live?'Настроенные документы':'Локальный режим · только для личного тестирования'
 const policy=live?env.PD_POLICY:'Локальная мастерская хранит логин, хеш пароля, версии согласий, журнал операций и загруженные материалы в SQLite на этом компьютере. Владелец компьютера управляет базой. Сеанс использует cookie до 8 часов. Для удаления данных или отзыва согласия обратитесь к владельцу установки. Данные остаются до удаления базы или записей владельцем. Не вводите реальные персональные данные при тестировании.'
 const terms=live?env.PD_TERMS:'Используйте свои файлы. Проверяйте геометрию, настройки и совместимость в слайсере перед запуском принтера. Резервные копии храните отдельно.'
 const consent=live?env.PD_CONSENT:'Согласен на локальное хранение и обработку логина, хеша пароля, записей и отметки согласия владельцем установки для работы тестовой мастерской до удаления данных. Отозвать согласие можно через владельца установки.'
 const doc=JSON.stringify({mode,name,contact,policy,terms,consent}),version=hash(doc)
 const enabled=Object.keys(providers).filter(k=>live&&env[k.toUpperCase()+'_ID']&&(k==='vk'||env[k.toUpperCase()+'_SECRET'])&&(['vk','yandex'].includes(k)||env.PD_FOREIGN==='yes'))
 const sms=!!(live&&env.SMSRU_API_ID&&env.PD_PHONE_KEY?.length>=32&&env.PD_SMS==='yes')
 const info={mode,name,contact,policy,terms,consent,version,sms,providers:enabled.map(k=>[k,providers[k][0]])}
 const pending=new Map(),codes=new Map()
 let sent=[],registrations=[]
 const rate=()=>{
  registrations=registrations.filter(x=>x>Date.now()-600000)
  ensure(registrations.length<20,'Слишком много попыток. Повторите через 10 минут.')
  registrations.push(Date.now())
 }
 function accept(b){
  ensure(b.privacy===true&&b.terms===true&&b.version===version,'Ознакомьтесь с актуальными документами и подтвердите согласие отдельно.')
 }
 function create(method,subject,login,password){
  if(subject){
   const old=sql('SELECT login FROM identities WHERE provider=? AND subject=?').get(method,subject)
   if(old){ensure(user(old.login)?.active,'Доступ отключён');if(!sql('SELECT 1 FROM consents WHERE login=? AND version=?').get(old.login,version))sql('INSERT INTO consents VALUES (?,?,?,?,?)').run(old.login,new Date().toISOString(),method,version,doc);return old.login}
   login=method+'_'+randomBytes(9).toString('hex');password=key()
  }
  db.exec('BEGIN IMMEDIATE')
  try{
   add(login,password,login)
   if(subject)sql('INSERT INTO identities VALUES (?,?,?)').run(method,subject,login)
   sql('INSERT INTO consents VALUES (?,?,?,?,?)').run(login,new Date().toISOString(),method,version,doc)
   db.exec('COMMIT');return login
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 const phoneId=p=>createHmac('sha256',env.PD_PHONE_KEY).update(p).digest('hex')
 async function start(b,origin,res){
  accept(b);rate()
  if(b.action==='register'){
   ensure(typeof b.name==='string'&&typeof b.password==='string'&&b.password===b.repeat,'Проверьте логин и совпадение паролей.')
   return {login:create('local',null,b.name,b.password)}
  }
  if(b.action==='sms'){
   ensure(sms,'Отправка SMS не настроена.')
   const phone=String(b.phone).replace(/[ ()+-]/g,'')
   ensure(/^79\d{9}$/.test(phone),'Введите российский мобильный номер с +7.')
   const id=phoneId(phone),now=Date.now()
   if(b.code!==undefined){
    const rec=codes.get(id)
    ensure(rec&&rec.until>now&&rec.tries>0,'Запросите новый код.')
    rec.tries--
    ensure(rec.code===String(b.code),'Неверный код.')
    codes.delete(id)
    return {login:create('sms',id)}
   }
   sent=sent.filter(r=>r.at>now-3600000)
   ensure(sent.length<10&&sent.filter(r=>r.id===id).length<3&&!sent.some(r=>r.id===id&&r.at>now-60000),'Лимит SMS. Попробуйте позже.')
   sent.push({id,at:now})
   const code=String(randomInt(100000,1000000))
   const data=await transport('https://sms.ru/sms/send',{api_id:env.SMSRU_API_ID,to:phone,msg:'Printdesk: '+code+'. Никому не сообщайте код.',json:1})
   ensure(data.sms?.[phone]?.status==='OK','Провайдер не принял SMS.')
   codes.set(id,{code,tries:5,until:Date.now()+300000})
   return {sent:true}
  }
  const k=b.provider
  ensure(enabled.includes(k),'Способ входа не подключён.')
  const [,base,,,scope]=providers[k],state=key(),verifier=key(),binding=key()
  const args={client_id:env[k.toUpperCase()+'_ID'],redirect_uri:origin+'/auth/'+k,state}
  pending.set(state,{k,binding,verifier,args,until:Date.now()+600000})
  res.setHeader('Set-Cookie','pd_flow='+binding+'; HttpOnly; SameSite=Lax; Path=/auth/; Max-Age=600')
  return {redirect:base+'?'+new URLSearchParams({...args,response_type:'code',code_challenge:hash(verifier),code_challenge_method:'S256',...(scope?{scope}:{})})}
 }
 async function finish(req){
  const u=new URL(req.url,'http://'+req.headers.host),state=u.searchParams.get('state'),p=pending.get(state)
  ensure(p&&p.until>Date.now()&&u.pathname==='/auth/'+p.k&&p.args.redirect_uri===u.origin+u.pathname&&req.headers.cookie?.split('; ').includes('pd_flow='+p.binding))
  pending.delete(state)
  const {k,args,verifier}=p,[,,endpoint,profile]=providers[k],code=u.searchParams.get('code')
  ensure(code)
  const params={...args,code,code_verifier:verifier,grant_type:'authorization_code'}
  if(k==='vk'){params.device_id=u.searchParams.get('device_id');ensure(params.device_id)}
  else{delete params.state;params.client_secret=env[k.toUpperCase()+'_SECRET']}
  const token=await transport(endpoint,params)
  ensure(token.access_token)
  let id=token.user_id
  if(profile){
   const data=await transport(profile,null,{Authorization:(k==='yandex'?'OAuth ':'Bearer ')+token.access_token})
   id=k==='google'?data.sub:data.id
  }
  ensure(id)
  return create(k,hash(k+':'+id))
 }
 setInterval(()=>{for(const map of [codes,pending])for(const [k,v] of map)if(v.until<Date.now())map.delete(k)},60000).unref()
 return {info,start,finish}
}
