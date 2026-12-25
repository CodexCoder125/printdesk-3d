import {build,shapes,initial,stl} from './geometry.mjs'
import {viewer} from './viewer.mjs'
const $=s=>document.querySelector(s),root=$('#root')
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const pages={studio:'Конструктор 3D',library:'Мои модели',overview:'Обзор мастерской',managers:'Менеджеры',site:'Настройки сайта',events:'Журнал действий'}
let state,page='studio',draft={},preview,mesh,timer,dirty=false,busy=false
const action=(id,label,cl='',value='')=>`<button type="button" class="${cl}" data-action="${id}" data-value="${esc(value)}">${label}</button>`
const list=()=>state.items.filter(x=>x.kind==='models'&&x.shape)
const value=(k,fallback='')=>esc(draft[k]??initial[k]??fallback)
function note(msg){
 clearTimeout(timer);$('#toast').textContent=msg;timer=setTimeout(()=>$('#toast').textContent='',4500)
}
async function api(action,extra={}){
 if(busy)return false
 busy=true
 try{
  const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,rev:state?.rev,...extra})})
  const data=await res.json()
  if(res.status===401){state=null;render();return false}
  if(!res.ok)throw Error(data.error||'Не удалось сохранить изменения')
  state=data
  return true
 }catch(e){note(e.message);return false}finally{busy=false}
}
const params={
 width:['Диаметр, мм',1,1000],depth:['Глубина, мм',1,1000],height:['Высота, мм',1,1000],wall:['Стенка, мм',.1,500],base:['Дно, мм',.1,500],
 twist:['Поворот, °',-180,180],ribs:['Число рёбер',0,48],relief:['Рельеф, мм',0,50],sides:['Грани',3,64],density:['Плотность, г/см³',.01,25],hours:['Время печати, ч',0,100000]
}
function studio(){
 return `<form id="studio" class="workspace"><section class="preview">
 <div class="stage"><canvas aria-label="Вращаемая трёхмерная модель"></canvas>
 <div class="badge">3D　/　мм</div><div class="zoom">${action('plus','＋')}${action('minus','−')}${action('reset','Сбросить вид')}</div>
 <div class="hint">Тяни для вращения · Колесо для масштаба</div></div>
 <div id="metrics"></div><div class="row">${action('solid','Отверстия и грани','outline')}${action('download','↓ Скачать STL','outline')}${action('new','＋ Новая модель')}</div>
 <p>Расход рассчитан для сплошной детали. Перед печатью проверь вес, время и поддержки в слайсере.</p></section>
 <section class="box"><h2>Параметры модели</h2>
 <label>Название<input required maxlength="100" name="name" value="${value('name','Спиральная ваза')}"></label>
 <label>Форма<select name="shape">${Object.entries(shapes).map(([k,v])=>`<option value="${k}" ${k===value('shape')?'selected':''}>${v}</option>`).join('')}</select></label>
 <label id="custom">Радиусы снизу вверх, мм<input name="profile" value="${value('profile')}" maxlength="280"><small>Через запятую, например 25, 40, 30, 18</small></label>
 <div class="pair">${Object.entries(params).map(([k,[name,min,max]])=>`<label data-param="${k}"><span>${name}</span><input required type="number" min="${min}" max="${max}" step="${['ribs','sides'].includes(k)?1:'any'}" name="${k}" value="${value(k,3)}"></label>`).join('')}</div>
 <div class="pair"><label>Технология<select name="tech"><option>FDM</option><option ${draft.tech==='SLA'?'selected':''}>SLA</option></select></label><label>Группа<input name="group" value="${value('group','3D-студия')}"></label></div>
 <p id="error" role="alert"></p>
 <button class="primary">${draft.id?'Сохранить изменения':'Сохранить в каталог'}</button>
 ${draft.id?action('copy','Сохранить копию'):''}
 </section></form>`
}
function update(){
 const f=$('#studio'),d=Object.fromEntries(new FormData(f)),s=d.shape
 const circular=['vase','pot','custom'].includes(s)
 $('#custom').hidden=s!=='custom'
 const visible={width:s!=='custom',depth:['tray','block'].includes(s),wall:circular||s==='tray'||s==='tube',base:circular||s==='tray',sides:s==='polygon',twist:circular,ribs:circular,relief:circular}
 for(const [k,show] of Object.entries(visible)){
  const input=f.elements[k]
  input.closest('label').hidden=!show
  input.required=show
  if(!show)input.value=initial[k]
 }
 $('[data-param=width] span').textContent=visible.depth?'Ширина, мм':circular?'Диаметр без рёбер, мм':'Диаметр, мм'
 try{
  mesh=build(Object.fromEntries(new FormData(f)))
  $('#metrics').innerHTML=[['Объём',mesh.volume.toFixed(2)+' см³'],['Масса',mesh.grams.toFixed(2)+' г'],['Треугольники',mesh.triangles.length.toLocaleString('ru-RU')]].map(([k,v])=>`<div><small>${k}</small><strong>${v}</strong></div>`).join('')
  $('#error').textContent=''
 }catch(e){mesh=null;$('#metrics').textContent=$('#error').textContent=e.message}
 preview.set(mesh)
}
const operations={save:'Сохранение',move:'Движение склада',toggle:'Изменение доступа',invite:'Создание аккаунта',delete:'Удаление',platform:'Настройки сайта',password:'Смена пароля'}
function content(){
 if(page==='studio')return studio()
 if(page==='library')return `<div class="row">${action('new','＋ Создать модель','primary')}<a href="/#models">Весь каталог →</a></div><div class="cards">${list().map(x=>`<article class="box"><small>${esc(shapes[x.shape])} · ${esc(x.tech)}</small><h2>${esc(x.name)}</h2><p>Высота ${esc(x.height)} мм · ${esc(x.grams)} ${x.tech==='SLA'?'мл':'г'}</p><div class="row">${action('edit','Открыть','outline',x.id)}${action('file','↓ STL','',x.id)}${action('remove','Удалить','danger',x.id)}</div></article>`).join('')||'<p>Сохранённые проекты появятся здесь.</p>'}</div>`
 if(page==='managers')return `<section class="box"><div class="row"><a href="/#store">Управлять витриной →</a><a href="/#jobs">Заказы и камеры →</a></div><h2>Доступ к мастерской</h2>
 <p>Менеджер работает с общим складом, моделями, принтерами, витриной, заказами и трансляциями. Настройки сайта и управление доступом остаются у администратора.</p>
 <form id="invite"><label>Тип доступа<select name="role"><option value="manager">Менеджер мастерской</option><option value="shop">Клиент с отдельным кабинетом</option></select></label><div class="pair"><label>Логин<input required name="name" minlength="3" maxlength="32" autocomplete="off"></label><label>Пароль от 12 символов<input required type="password" name="password" minlength="12" maxlength="256" autocomplete="new-password"></label></div><button class="primary">Создать аккаунт</button></form>
 ${state.users.filter(u=>u.manager||u.shop===u.login&&u.login!=='admin').map(u=>'<div class="line"><b>'+(u.manager?'Менеджер · ':'Клиент · ')+esc(u.login)+'</b>'+action('toggleManager',u.active?'Отключить доступ':'Восстановить доступ','',u.login)+'</div>').join('')}</section>`
 if(page==='events')return `<section class="box">${state.system.events.filter(e=>e.operation!=='stage').map(e=>`<div class="line"><span>${new Date(e.at).toLocaleString('ru-RU')}</span><b>${esc(e.actor)}</b><span>${esc(operations[e.operation]||e.operation)}</span></div>`).join('')||'Пока нет действий'}</section>`
 if(page==='overview')return `<div class="cards">${[['Модели','models'],['Принтеры','printers'],['Материалы','stock'],['Готовые изделия','goods']].map(([title,k])=>`<article class="box"><small>${title}</small><strong>${state.items.filter(x=>x.kind===k).length}</strong></article>`).join('')}</div><div class="box"><h2>Моя мастерская</h2><div class="row"><a href="/#models">Каталог моделей →</a>${action('new','＋ Создать модель','primary')}</div></div>`
 return `<div class="workspace"><form class="box" id="platform"><h2>Моя мастерская</h2><label>Название сайта<input required name="title" maxlength="32" value="${esc(state.site.title)}"></label><label>Заметка на главной<textarea name="message" maxlength="280" rows="4">${esc(state.site.message)}</textarea></label><button class="primary">Сохранить</button></form>
 <form class="box" id="password"><h2>Смена пароля admin</h2><label>Текущий пароль<input required name="current" type="password" autocomplete="current-password"></label><label>Новый пароль<input required name="password" type="password" minlength="12" maxlength="256" autocomplete="new-password"></label><p>После изменения потребуется войти заново.</p><button class="primary">Изменить пароль</button></form></div>`
}

function render(){
 preview?.close();preview=null
 if(!state?.system){
  root.innerHTML=`<section class="box login"><h1>Админ-панель</h1><p>Войдите в основной кабинет под учётной записью admin.</p><a href="/">Открыть кабинет →</a></section>`;return
 }
 document.title=pages[page]+' · '+state.site.title
 root.innerHTML=`<aside><a href="/" class="brand"><b>⬡</b> ${esc(state.site.title)}</a><h3>Админ-панель</h3>
 <nav>${Object.entries(pages).map(([k,title])=>action('page',title,page===k?'active':'',k)).join('')}</nav><a href="/">← В мастерскую</a></aside>
 <main><header><h1>${pages[page]}</h1><div class="row">${action('refresh','Обновить')}<a href="/">Кабинет ↗</a></div></header>${content()}</main>`
 if(page==='studio'){preview=viewer($('canvas'));update()}
}
function go(p,d={}){
 page=p;draft=d;dirty=false;render();scrollTo(0,0)
}
function download(model,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([stl(model)],{type:'model/stl'}))
 a.download=(name||'printdesk').replace(/[^a-zа-яё0-9_-]/gi,'_')+'.stl';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
async function save(copy=false){
 const form=$('#studio')
 if(!mesh||!form.reportValidity())return
 const data=Object.fromEntries(new FormData(form))
 if(copy)data.name+=' — копия'
 const id=copy?0:draft.id||0
 if(await api('save',{id,kind:'models',data})){
  const saved=id?list().find(x=>x.id===id):list()[0]
  go('studio',saved);note('Модель сохранена в каталоге')
 }
}
root.oninput=e=>{
 if(e.target.form?.id==='studio'){
  dirty=true
  if(e.target.name==='shape'&&!draft.id&&['Спиральная ваза',...Object.values(shapes)].includes(e.target.form.elements.name.value))e.target.form.elements.name.value=shapes[e.target.value]
  update()
 }
}
root.onsubmit=async e=>{
 e.preventDefault()
 const f=e.target,data=Object.fromEntries(new FormData(f))
 if(f.id==='studio'){await save();return}
 if(f.id==='platform')data.paused=state.site.paused
 if(await api(f.id,f.id==='platform'?{data}:data)){
  if(f.id==='password'){location.href='/';return}
  render();note('Изменения сохранены')
 }
}
root.onclick=async e=>{
 const b=e.target.closest('button[data-action]')
 if(!b)return
 const {action:a,value:v}=b.dataset
 const x=list().find(x=>x.id===Number(v))
 if(['new','page','refresh'].includes(a)&&dirty&&!confirm('Выйти без сохранения модели?'))return
 if(a==='toggleManager'&&await api('toggle',{name:v}))render()
 if(a==='page')go(v)
 if(a==='edit')go('studio',x)
 if(a==='new')go('studio')
 if(a==='copy')await save(true)

 if(a==='solid'&&mesh&&$('#studio').reportValidity()){
  const {openEditor,persist}=await import('./editor.mjs')
  const f=$('#studio').elements
  await openEditor({
   file:new File([stl(mesh)],f.name.value+'.stl'),
   item:{name:f.name.value,tech:f.tech.value,group:f.group.value,hours:f.hours.value},
   items:state.items,catalog:state.items.filter(o=>o.kind==='models'),
   download:(bytes,name)=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([bytes]));a.download=name;a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),2000)
   },
   save:async(...args)=>{state=await persist(state,...args);note('Сохранено в каталоге мастерской')}
  })
 }
 if(a==='download'&&mesh)download(mesh,$('#studio').elements.name.value)
 if(a==='file')download(build(x),x.name)
 if(a==='plus'||a==='minus')preview.magnify(a==='plus'?1.2:1/1.2)
 if(a==='reset')preview.reset()
 if(a==='remove'&&confirm('Удалить '+x.name+' из каталога?')&&await api('delete',{id:x.id}))render()
 if(a==='refresh'&&await api('read'))go(page,draft.id?list().find(x=>x.id===draft.id):{})
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}})
if(await api('read')){
 const x=list().find(o=>'#model-'+o.id===location.hash)
 go('studio',x||{})
}
