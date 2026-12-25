import {openEditor,original} from './editor.mjs'
import {parseMesh,bounds,transform} from './mesh.mjs'
import {display} from './render3d.mjs'
async function saveMesh(data,file,id,copy){
 let response
 if(file){
  const meta=new TextEncoder().encode(JSON.stringify({rev:state.rev,data}))
  const prefix=new Uint8Array(4)
  new DataView(prefix.buffer).setUint32(0,meta.length,true)
  response=await fetch('/mesh/upload',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:new Blob([prefix,meta,file])})
 }else response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'mesh',data,source:id,id:copy?0:id,rev:state.rev})})
 const result=await response.json()
 if(!response.ok)throw Error(result.error||'Не удалось сохранить модель. Проверьте вход в мастерскую.')
 state=result;go('models')
}
function openMesh(file,item){
 return openEditor({file,item,save:saveMesh,download:saveBlob})
}
function importFile(file){
 if(!file)return
 if(!/\.(stl|3mf)$/i.test(file.name)){alert('Выберите STL или 3MF');return}
 openMesh(file)
}
async function showImported(canvas,x){
 try{
  const data=await parseMesh(await original(x))
  if(!canvas.isConnected)return
  preview=display(canvas)
  preview.set(transform(data,bounds(data).center,x.edit))
 }catch(e){if(canvas.isConnected)canvas.replaceWith(document.createTextNode(e.message))}
}
import {sliced} from './slicer.mjs'
const $=s=>document.querySelector(s),root=$('#root')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll('>','&gt;')
const brand='<div class="brand"><b>⬡</b>Printdesk</div>'
const list=k=>state.items.filter(x=>x.kind===k),find=id=>state.items.find(x=>x.id===+id)
const btn=(a,t,id='',cl='')=>`<button type="button" class="${cl}" data-a="${a}" data-id="${id}">${t}</button>`
const line=(a,b)=>`<div class="line"><span>${esc(a)}</span><strong>${esc(b)}</strong></div>`
const day=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
function calendarView(){
 const y=month.getFullYear(),m=month.getMonth(),start=1-(new Date(y,m,1).getDay()+6)%7
 const events=list('calendar')
 return `<div class="bar">${btn('prev','‹')}<h2>${month.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</h2>${btn('next','›')}${btn('today','Сегодня')}</div>
 <div class="days">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(x=>'<b>'+x+'</b>').join('')}${Array.from({length:42},(_,i)=>{
 const d=new Date(y,m,start+i),date=day(d)
 return `<div class="${d.getMonth()!==m?'muted':''} ${day(new Date())===date?'now':''}">${btn('date',d.getDate(),date)}${events.filter(x=>x.due===date).map(x=>btn('edit',esc((x.time||'')+' '+x.name),x.id,'event')).join('')}</div>`}).join('')}</div>`
}
async function api(action,extra={}){
 try{
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,rev:state?.rev,...extra})})
 const data=await r.json()
 if(r.status===401){state=null;go('home');return}
 if(!r.ok)throw Error(data.error||'Запрос отклонён')
 state=data;document.title=state.site.title+" · Мастерская"
 return true
 }catch(e){alert(e.message);return false}
}
import {build,shapes,stl} from './geometry.mjs'
import {viewer} from './viewer.mjs'
const nav={home:'Моя мастерская',models:'Каталог моделей',calendar:'Календарь',printers:'Принтеры',dryers:'Осушители',baths:'Ультразвуковые ванны',lamps:'UV-LED лампы',stations:'UV-станции',stock:'Филаменты и смолы',goods:'Готовые изделия',parts:'Запчасти'}
let state,page='home',draft={},editing=0,month=new Date(),techFilter='',preview
const tech=['Технология','FDM','SLA']
const aux={name:'Модель',watts:['Мощность, Вт',100],note:'Описание'}
const fields={
 models:{name:'Название',group:'Группа',tech,grams:['Расход, г / мл',100],hours:['Время, ч',3],note:'Примечания'},
 calendar:{name:'Событие',due:'Дата',time:'Время',note:'Описание'},
 printers:{name:'Модель',tech,group:'Группа',life:['Ресурс, ч',5000],watts:['Мощность, Вт',150],status:['Состояние','Свободен','Печатает','Обслуживание']},
 dryers:aux,baths:aux,lamps:aux,stations:aux,
 stock:{name:'Марка и цвет',tech,left:['Остаток, г / мл',1000],brand:'Бренд',color:'Цвет',shelf:'Полка'},
 goods:{name:'Изделие',sku:'Артикул',left:['Остаток, шт.',0]},
 parts:{name:'Название',shelf:'Полка',left:['Остаток',1]}
}
const featured=()=>list('models').find(x=>x.imported||Object.hasOwn(shapes,x.shape))
const studio=(x,label='＋ Создать 3D-модель')=>state.system?`<a class="adminLink" href="/admin${x?'#model-'+x.id:''}">${label}</a>`:''
function home(){
 const model=featured()
 const events=list('calendar').filter(x=>x.due>=day(new Date())).sort((a,b)=>a.due.localeCompare(b.due))
 return `<section class="personalHero card"><div><small>${model?'ПОСЛЕДНЯЯ 3D-МОДЕЛЬ':'ПРИМЕР ИЗ КОНСТРУКТОРА'}</small><h2>${esc(model?.name||'Спиральная ваза')}</h2>
 <p>${model?.imported?esc(model.size.join(' × '))+' мм · '+esc(model.filename):model?esc(model.tech)+' · '+esc(model.height)+' мм · '+esc(model.grams)+(model.tech==='SLA'?' мл':' г'):'Поверни модель мышью или пальцем. В конструкторе можно изменить форму, размеры и сохранить STL.'}</p>
 <div class="row">${model?.imported?btn('mesh','Открыть в редакторе',model.id,'primary'):studio(model,'Открыть в конструкторе')}${btn('nav','Все модели','models')}</div></div><canvas aria-label="Модель 3D"></canvas></section>
 <div class="grid">${['models','printers','stock','goods'].map(k=>`<button class="card quick" data-a="nav" data-id="${k}">${nav[k]}<span class="num">${list(k).length}</span></button>`).join('')}</div>
 <div class="split"><section class="card"><div class="bar"><h2>Мои модели</h2>${btn('nav','Каталог →','models')}</div>${list('models').slice(0,6).map(x=>`<div class="line">${btn('result',esc(x.name),x.id)}<span>${esc(x.tech)} · ${esc(x.hours)} ч</span></div>`).join('')||'Сохранённые модели появятся здесь.'}</section>
 <section><div class="card"><h2>Принтеры</h2>${list('printers').map(x=>line(x.name,x.status)).join('')||btn('nav','Добавить принтер','printers')}</div><div class="card"><h2>Ближайшие события</h2>${events.slice(0,5).map(x=>line(x.name,x.due)).join('')||btn('nav','Открыть календарь','calendar')}</div></section></div>`
}
function inputs(schema){
 return '<div class="grid">'+Object.entries(schema).map(([k,v])=>{
 const [label,...opts]=Array.isArray(v)?v:[v],num=typeof opts[0]==='number'
 const value=draft[k]??(num?opts[0]:'')
 const control=opts.length&&!num?`<select name="${k}">${opts.map(o=>`<option ${o===value?'selected':''}>${o}</option>`).join('')}</select>`:
 `<input name="${k}" type="${num?'number':k==='due'?'date':k==='time'?'time':'text'}" value="${esc(value)}" ${num?'required min="0" step="any"':k==='name'||k==='due'?'required':''} maxlength="500">`
 return `<label>${label}${control}</label>`
 }).join('')+'</div>'
}
function go(p,d={},id=0){
 page=Object.hasOwn(nav,p)?p:'home';draft=d;editing=id;techFilter='';render();scrollTo(0,0)
}
function content(){
 if(page==='home')return home()
 const filter=['models','stock'].includes(page)
 const data=list(page).filter(x=>!techFilter||techFilter===x.tech)
 return (page==='calendar'?calendarView():'')+
 (filter?`<div class="bar"><div class="row">${['','FDM','SLA'].map(t=>btn('filter',t||'Все',t,t===techFilter?'active':'')).join('')}</div>${page==='models'?studio():''}</div>`:'')+
 (page==='models'&&state.users?`<label id="meshDrop"><strong>Загрузить 3D-модель</strong><span>Перетащи STL или 3MF сюда · до 80 МБ</span><b>Выбрать файл</b><input id="meshInput" type="file" accept=".stl,.3mf" aria-label="Загрузить 3D-модель"></label>`:'')+
 (page==='models'?`<details class="card" ${editing?'open':''}><summary>Карточка без геометрии · данные слайсера</summary>`:'')+
 `<form class="card" id="entry">${page==='models'?'<label class="drop">Заполнить вес и время из G-code или 3MF<input type="file" id="gcode" accept=".gcode,.3mf"></label>':''}
 ${inputs(fields[page])}<div class="row"><button class="primary">${editing?'Сохранить':page==='models'?'Добавить в каталог':'Добавить'}</button>${editing?btn('cancel','Отмена'):''}</div></form>${page==='models'?'</details>':''}
 <div class="grid">${data.map(x=>`<article>${x.imported?`<small>${esc(x.filename.split('.').pop().toUpperCase())} · ${esc(x.size.join(' × '))} мм</small>`:''}<h2>${esc(x.name)}</h2>${Object.entries(fields[page]).slice(1).filter(([k])=>x[k]!==undefined&&x[k]!=='').map(([k,v])=>line(Array.isArray(v)?v[0]:v,x[k])).join('')}<hr><div class="row">${page==='stock'?btn('receive','Приход',x.id)+btn('issue','Списание',x.id):''}${x.imported?btn('mesh','Смотреть и редактировать',x.id,'primary'):x.shape?studio(x,'Конструктор')+btn('stl','↓ STL',x.id):btn('edit','Изменить',x.id)}${state.users?btn('delete','Удалить',x.id):''}</div></article>`).join('')}</div>`
}
function render(){
 preview?.close();preview=null
 if(!state){root.innerHTML=`<form id="login" class="card login">${brand}<h2>Вход в мастерскую</h2><label>Логин<input required name="name" autocomplete="username"></label><label>Пароль<input type="password" required name="password" autocomplete="current-password"></label><button class="primary">Войти</button></form>`;return}
 root.innerHTML=`<aside class="${state.system?'owner':''}">${brand.replace('Printdesk',()=>esc(state.site.title))}${studio(null,'⬡　Админ-панель')}
 ${Object.entries(nav).map(([k,v],i)=>(['printers','stock'].includes(k)?'<hr>':'')+`<button title="${v}" data-a="nav" data-id="${k}" class="${page===k?'active':''}"><i>${Array.from('⌂◇▧▨≋≈☼◉◍▩⚙')[i]}</i><span>${v}</span></button>`).join('')}${state.users?'<hr>'+btn('export','Экспорт JSON'):''}</aside>
 <header>${btn('menu','☰')}${state.system?'<a class="adminShort" href="/admin">Админ-панель</a>':''}<b>${nav[page]}</b><input id="global" placeholder="Поиск…" autocomplete="off"><div id="found"></div>${btn('logout',esc(state.login)+' · Выйти')}</header>
 <main>${state.site.message?`<div class="news">${esc(state.site.message)}</div>`:''}<div class="bar"><h1>${nav[page]}</h1>${page==='home'?studio():''}</div>${content()}</main>
 <footer>${['home','models','stock','printers'].map((k,i)=>btn('nav',['Главная','Модели','Склад','Принтеры'][i],k)).join('')}${btn('menu','Разделы')}</footer>`
 if(page==='models'&&$('#meshInput')){
  const zone=$('#meshDrop')
  zone.ondragover=e=>{e.preventDefault();zone.classList.add('dragging')}
  zone.ondragleave=()=>zone.classList.remove('dragging')
  zone.ondrop=e=>{e.preventDefault();zone.classList.remove('dragging');importFile(e.dataTransfer.files[0])}
 }
 if(page==='home'&&featured()?.imported)showImported($('canvas'),featured())
 else if(page==='home'){preview=viewer($('canvas'));preview.set(build(featured()||{}))}
}
root.oninput=e=>{
 if(e.target.id!=='global')return
 const q=e.target.value.toLowerCase().trim()
 $('#found').innerHTML=q?state.items.filter(x=>Object.hasOwn(fields,x.kind)&&(x.name+' '+x.id).toLowerCase().includes(q)).slice(0,10).map(x=>btn('result',esc(nav[x.kind]+' · '+x.name),x.id)).join('')||'Нет результатов':''
}
root.onchange=async({target:t})=>{
 if(t.id==='meshInput'){const file=t.files[0];t.value='';importFile(file);return}
 if(t.id!=='gcode'||!t.files.length)return
 try{
 const file=t.files[0],{grams,hours}=await sliced(file)
 if(!t.isConnected)return
 const f=t.form.elements
 if(!f.name.value)f.name.value=file.name.replace(/\.[^.]+$/,'')
 if(grams){f.grams.value=grams;f.tech.value='FDM'}
 if(hours)f.hours.value=hours.toFixed(5)
 if(!grams||!hours)alert('Проверьте вес и время вручную. Часть данных не найдена.')
 }catch(e){alert(e.message)}
}
root.onsubmit=async e=>{
 e.preventDefault()
 const data=Object.fromEntries(new FormData(e.target))
 if(e.target.id==='login'){if(await api('login',data))go('home');return}
 if(await api('save',{kind:page,data,id:editing}))go(page)
}
function saveBlob(data,name){
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data]));link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}
root.onclick=async e=>{
 const {a,id}=e.target.closest('button')?.dataset||{}
 if(!a)return
 if(a==='menu'){document.body.classList.toggle('expanded');return}
 document.body.classList.remove('expanded')
 if(a==='nav')go(id)
 if(a==='logout'){sessionStorage.removeItem('draft-'+state.login);await api('logout')}
 if(a==='filter'){techFilter=id;draft=id?{tech:id}:{};editing=0;render()}
 if(a==='cancel')go(page)
 if(a==='mesh'||(a==='result'&&find(id)?.imported)){openMesh(null,find(id));return}
 if(a==='edit'||a==='result'){
  const x=find(id)
  if(x.shape&&state.system)location.href='/admin#model-'+x.id
  else if(x.shape)go('models')
  else go(x.kind,x,x.id)
 }
 if(a==='delete'&&confirm('Удалить запись?')&&await api('delete',{id}))go(page)
 if(a==='prev'||a==='next'||a==='today'){month=a==='today'?new Date():new Date(month.getFullYear(),month.getMonth()+(a==='prev'?-1:1),1);go('calendar')}
 if(a==='date'){go('calendar',{due:id});$('#entry').elements.name.focus()}
 if(a==='receive'||a==='issue'){const n=Number(prompt('Количество, г / мл'));if(n>0&&await api('move',{id,delta:a==='issue'?-n:n}))go('stock')}
 if(a==='stl')saveBlob(stl(build(find(id))),'model-'+id+'.stl')
 if(a==='export'&&state.users)saveBlob(JSON.stringify(state.items.filter(x=>Object.hasOwn(fields,x.kind)),null,2),'printdesk-'+day(new Date())+'.json')
}
if(await api('read'))go(location.hash==='#models'?'models':'home')

