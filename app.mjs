import {price,stages} from './pricing.mjs'
const $=s=>document.querySelector(s),root=$('#root')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll('>','&gt;')
const rub=x=>Number(x).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽'
const nav={home:'Обзор',calc:'Калькулятор',orders:'Заказы',clients:'Клиенты',stock:'Материалы',goods:'Изделия',printers:'Принтеры',templates:'Шаблоны',finance:'Финансы',admin:'Администрирование'}
const brand='<div class="brand"><b>⬡</b>Printdesk</div>'
let state,page='home',draft={},editing=0,board=false
const list=k=>state.items.filter(x=>x.kind===k),find=id=>state.items.find(x=>x.id===+id)
const btn=(a,t,id='',cl='')=>`<button type="button" class="${cl}" data-a="${a}" data-id="${id}">${t}</button>`
const line=(a,b)=>`<div class="line"><span>${esc(a)}</span><strong>${esc(b)}</strong></div>`
const fields={
 clients:{name:'Имя или компания',phone:'Телефон',email:'Email',note:'Комментарий'},
 stock:{name:'Марка и цвет',tech:['Технология','FDM','SLA'],left:['Остаток, г / мл',1000],rate:['Цена, ₽/кг или ₽/л',1500]},
 goods:{name:'Изделие',sku:'Артикул',left:['Остаток, шт.',0],rate:['Себестоимость, ₽',0]},
 printers:{name:'Модель',machine:['Стоимость, ₽',50000],life:['Ресурс, ч',5000],watts:['Мощность, Вт',150],status:['Состояние','Свободен','Печатает','Обслуживание']},
 calc:{name:'Название заказа',client:'Клиент',due:'Срок',count:['Тираж, шт.',1],tech:['Технология','FDM','SLA'],stock:'Материал',grams:['На деталь, г / мл',100],rate:['Цена, ₽/кг или ₽/л',1500],printer:'Принтер',hours:['Часы на деталь',3],machine:['Стоимость принтера, ₽',50000],life:['Ресурс, ч',5000],watts:['Мощность, Вт',150],power:['Тариф, ₽/кВт·ч',6],minutes:['Работа, мин на заказ',0],wage:['Ставка, ₽/ч',500],pack:['Упаковка, ₽',0],shipping:['Доставка, ₽',0],tax:['Налог, %',0],commission:['Комиссия, %',0],mode:['Расчёт','Наценка','Цена','Прибыль'],target:['Наценка % или сумма ₽',40],note:'Комментарий'}
}
function inputs(schema){
 return '<div class="grid">'+Object.entries(schema).map(([k,v])=>{
  const rel={stock:'stock',client:'clients',printer:'printers'}[k]
  const [label,...options]=Array.isArray(v)?v:[v],num=typeof options[0]==='number'
  const value=draft[k]??(num?options[0]:'')
  const choices=rel?[['','Не выбрано'],...list(rel).map(r=>[r.id,r.name])]:options.map(o=>[o,o])
  const control=choices.length&&!num?`<select name="${k}">${choices.map(([id,name])=>`<option value="${esc(id)}" ${id==value?'selected':''}>${esc(name)}</option>`).join('')}</select>`:
  `<input name="${k}" type="${num?'number':k==='due'?'date':'text'}" value="${esc(value)}" ${num?'required min="0" step="any"':k==='name'?'required':''} maxlength="500">`
  return `<label>${label}${control}</label>`
 }).join('')+'</div>'
}
async function api(action,extra={}){
 try{
 const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,rev:state?.rev,...extra})})
 const data=await r.json()
 if(r.status===401){state=null;go('home');return}
 if(!r.ok)throw Error(data.error||'Запрос отклонён')
 state=data
 return true
 }catch(e){alert(e.message);return false}
}
function go(p,d={},id=0){page=p;draft=d;editing=id;render()}
function order(o){
 return `<article><div class="bar"><strong>#${o.id} · ${esc(o.name)}</strong><span class="pill">${rub(o.total.sale)}</span></div>
 <p>${esc(find(o.client)?.name||'Без клиента')} · ${esc(o.count)} шт. · ${esc(o.due||'Без срока')}</p>
 <p>${esc(find(o.printer)?.name)} ${esc(o.note)}</p>
 <div class="row"><select data-stage="${o.id}">${stages.map(x=>`<option ${o.stage===x?'selected':''}>${x}</option>`).join('')}</select>
 ${btn('repeat','Повторить',o.id)}${btn('doc','Документы',o.id)}${state.users&&o.stage==='Отменён'?btn('delete','Удалить',o.id):''}</div></article>`
}
function summary(orders){
 const closed=orders.filter(o=>o.stage==='Закрыт'),sum=k=>rub(closed.reduce((s,o)=>s+o.total[k],0))
 return '<div class="grid">'+[['В работе',orders.filter(o=>!stages.slice(-2).includes(o.stage)).length],['Выручка',sum('sale')],['Себестоимость',sum('cost')],['Прибыль',sum('profit')]].map(([t,x])=>`<div class="card"><small>${t}</small><div class="num">${x}</div></div>`).join('')+'</div>'
}
const empty='<div class="card">Заказов пока нет. Начните с расчёта стоимости печати.</div>'
function content(){
 const orders=list('orders')
 if(page==='home')return summary(orders)+`<div class="split"><section><h2>Последние заказы</h2>${orders.slice(0,5).map(order).join('')||empty}</section><section class="card"><h2>Мастерская</h2>${['printers','clients','stock','goods'].map(k=>line(nav[k],list(k).length)).join('')}<hr><h2>Осталось до 100 г / мл</h2>${list('stock').filter(x=>x.left<=100).map(x=>line(x.name,x.left)).join('')||'Нет позиций'}</section></div>`
 if(page==='finance')return `<p>По дате создания заказа. Денежные показатели учитывают закрытые заказы.</p><div class="row card"><label>С<input type="date" id="from"></label><label>По<input type="date" id="to"></label>${btn('report','Показать')}</div><section id="report"></section>`
 if(page==='calc')return `<div class="split"><form class="card" id="calc"><h2>Параметры печати</h2><label>Извлечь вес и время из G-code<input type="file" accept=".gcode" id="gcode"></label><hr>${inputs(fields.calc)}<div class="row"><button class="primary">Создать заказ</button><button value="template">В шаблоны</button></div></form><section class="card sum" id="sum"></section></div>`
 if(page==='orders')return `<div class="bar"><input id="search" placeholder="Номер, название или клиент">${btn('board',board?'Список':'Канбан')}</div><section id="orders"></section>`
 if(page==='admin'&&state.users)return `<section class="card"><h2>Доступ к мастерской</h2>${state.users.map(u=>`<div class="bar">${esc(u.login)} · ${u.active?'Активен':'Отключён'} ${u.login==='admin'?'Владелец':btn('toggle',u.active?'Отключить':'Включить',esc(u.login))}</div>`).join('')}<form id="invite"><div class="grid"><label>Логин сотрудника<input required name="name" pattern="[A-Za-z0-9_.\\-]{3,32}"></label><label>Пароль от 12 символов<input required type="password" autocomplete="new-password" minlength="12" name="password"></label></div><button>Добавить сотрудника</button></form></section><section class="card"><h2>Журнал действий</h2>${state.audit.map(a=>line(new Date(a.at).toLocaleString('ru-RU')+' · '+a.actor,a.action)).join('')}</section>`
 return (fields[page]?`<form id="entry" class="card">${inputs(fields[page])}<div class="row"><button class="primary">${editing?'Сохранить':'Добавить'}</button>${editing?btn('cancel','Отмена'):''}</div></form>`:'')+
 '<div class="grid">'+list(page).map(x=>`<article><h2>${esc(x.name)}</h2>${page==='templates'?line('Цена',rub(x.total.sale)):Object.entries(fields[page]).slice(1).map(([k,v])=>line(Array.isArray(v)?v[0]:v,x[k])).join('')}<hr><div class="row">${page==='templates'?btn('repeat','Использовать',x.id):btn('edit','Изменить',x.id)}${state.users?btn('delete','Удалить',x.id):''}</div></article>`).join('')+'</div>'
}

function render(){
 if(!state){root.innerHTML=`<form id="login" class="card login">${brand}<h2>Вход в мастерскую</h2><label>Логин<input required name="name" autocomplete="username"></label><label>Пароль<input type="password" required name="password" autocomplete="current-password"></label><button class="primary">Войти</button></form>`;return}
 root.innerHTML=`<aside>${brand}${Object.entries(nav).filter(([k])=>k!=='admin'||state.users).map(([k,v])=>btn('nav',v,k,page===k?'active':'')).join('')}<hr>${btn('logout','Выйти · '+esc(state.login))}</aside><main><div class="bar"><h1>${nav[page]}</h1>${page!=='calc'?btn('nav','＋ Новый расчёт','calc','primary'):''}</div>${content()}</main><dialog></dialog>`
 if(page==='calc')calc()
 if(page==='orders')showOrders()
 if(page==='finance')report()
}
function report(){
 const orders=list('orders').filter(o=>{const day=new Date(o.created).toLocaleDateString('sv-SE');return day>=$('#from').value&&day<=($('#to').value||'9999')})
 $('#report').innerHTML=summary(orders)+'<div class="card"><h2>Прибыль по закрытым заказам</h2>'+orders.filter(o=>o.stage==='Закрыт').map(o=>line('#'+o.id+' '+o.name,rub(o.total.profit))).join('')+'</div>'
}
function showOrders(){
 const q=$('#search').value.toLowerCase()
 const orders=list('orders').filter(o=>('#'+o.id+' '+o.name+' '+(find(o.client)?.name||'')).toLowerCase().includes(q))
 $('#orders').innerHTML=board?'<div class="board">'+stages.map(s=>`<div class="lane"><h3>${s}</h3>${orders.filter(o=>o.stage===s).map(order).join('')}</div>`).join('')+'</div>':orders.map(order).join('')||(q?'Ничего не найдено':empty)
}
function calc(){
 const f=$('#calc'),e=f.elements,stock=find(e.stock.value)
 e.rate.readOnly=!!stock
 if(stock)e.rate.value=stock.rate
 try{
 const p=price(Object.fromEntries(new FormData(f)))
 $('#sum').innerHTML=`<small>Цена за весь заказ</small><div class="num">${rub(p.sale)}</div>${[['Материал',p.material],['Электроэнергия',p.energy],['Износ',p.wear],['Работа',p.work],['Упаковка и доставка',+e.pack.value + +e.shipping.value],['Себестоимость',p.cost],['Налог и комиссия',p.fees],['Прибыль',p.profit]].map(([k,v])=>line(k,rub(v))).join('')}`
 }catch(err){$('#sum').textContent=err.message}
}
root.oninput=e=>{if(page==='calc')calc();if(e.target.id==='search')showOrders()}
root.onchange=async({target:t})=>{
 if(t.dataset.stage){if(await api('stage',{id:t.dataset.stage,stage:t.value}))render();else t.value=find(t.dataset.stage).stage}
 if(t.name==='printer'&&t.value){for(const k of ['machine','life','watts'])$('#calc').elements[k].value=find(t.value)[k];calc()}
 if(t.id==='gcode'&&t.files.length){
 const file=t.files[0],s=await file.slice(0,150000).text()+await file.slice(-150000).text()
 const g=s.match(/filament used \[g\]\s*=\s*([\d.]+)/i),sec=s.match(/;TIME:(\d+)/i),dur=s.match(/estimated printing time[^=]*=([^\r\n]+)/i)?.[1]
 const h=sec?sec[1]/3600:dur?['h','m','s'].reduce((a,u,i)=>a+Number(dur.match(new RegExp('(\\d+)'+u))?.[1]||0)/60**i,0):0
 if(g)$('#calc').elements.grams.value=g[1]
 if(h)$('#calc').elements.hours.value=h.toFixed(4)
 if(!g||!h)alert('Часть параметров не найдена. Проверьте вес и время вручную.')
 calc()
 }
}
root.onsubmit=async e=>{
 e.preventDefault()
 const f=e.target,data=Object.fromEntries(new FormData(f))
 if(['login','invite'].includes(f.id)){if(await api(f.id,data))go(f.id==='login'?'home':'admin');return}
 const kind=page==='calc'?(e.submitter?.value==='template'?'templates':'orders'):page
 if(await api('save',{kind,data,id:editing}))go(kind)
}
function doc(o,type='Коммерческое предложение'){
 const dialog=$('dialog')
 dialog.innerHTML=`<div class="row">${['Коммерческое предложение','Счёт','Акт'].map(k=>btn('paper',k,o.id)).join('')}</div><hr><h2>${type} № ${o.id}</h2><p>${new Date().toLocaleDateString('ru-RU')}</p><p contenteditable="true">Исполнитель и реквизиты — заполните перед печатью</p><p contenteditable="true">Заказчик — ${esc(find(o.client)?.name||'укажите имя')}</p>${line(o.name+' × '+o.count,rub(o.total.sale))}${line('Итого',rub(o.total.sale))}<p contenteditable="true">${type==='Акт'?'Работы приняты. Подписи сторон __________________':'Условия и срок выполнения __________________'}</p>${btn('print','Печать / PDF')} ${btn('close','Закрыть')}`
 if(!dialog.open)dialog.showModal()
}
root.onclick=async e=>{
 const {a,id}=e.target.dataset
 if(!a)return
 if(a==='nav')go(id)
 if(a==='logout')await api('logout')
 if(a==='board'){board=!board;render()}
 if(a==='repeat')go('calc',find(id))
 if(a==='edit')go(page,find(id),+id)
 if(a==='cancel')go(page)
 if(a==='report')report()
 if(a==='delete'&&confirm('Удалить запись?')&&await api('delete',{id}))go(page)
 if(a==='toggle'&&await api('toggle',{name:id}))render()
 if(a==='doc'||a==='paper')doc(find(id),a==='paper'?e.target.textContent:undefined)
 if(a==='close')$('dialog').close()
 if(a==='print')window.print()
}
if(await api('read'))render()
