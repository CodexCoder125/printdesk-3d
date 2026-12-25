import {sliced} from './slicer.mjs'
import {price,stages,used} from './pricing.mjs'
const $=s=>document.querySelector(s),root=$('#root')
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll('>','&gt;')
const rub=x=>(Math.round((Number(x)+Math.abs(Number(x))*Number.EPSILON)*100)/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽'
const nav={home:'Главная',calc:'Калькулятор',templates:'Шаблоны',orders:'Заказы',calendar:'Календарь',kanban:'Канбан',markets:'Маркетплейсы',clients:'Клиенты',docs:'Документы',finance:'Аналитика',printers:'Принтеры',dryers:'Осушители',baths:'Ультразвуковые ванны',lamps:'UV-LED лампы',stations:'UV-станции',models:'Каталог моделей',goods:'Склад изделий',stock:'Филаменты и смолы',parts:'Запчасти',admin:'Команда и доступ',settings:'Настройки'}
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

const baseNames={material:'Материал',energy:'Электричество',wear:'Амортизация',work:'Работа',pack:'Упаковка и доставка',supplies:'Расходники'}
const aux={name:'Модель',watts:['Мощность, Вт',100],hourly:['Износ, ₽/ч',5],note:'Описание'}
const tech=['Технология','FDM','SLA']
const settings={power:fields.calc.power,wage:fields.calc.wage,modelRate:['Моделирование, ₽/ч',500],paintRate:['Покраска, ₽/ч',500],waste:['Допуск брака, %',0],target:['Наценка, %',40],tax:fields.calc.tax,acquiring:['Эквайринг, %',0],round:['Округление вверх, шаг ₽',0]}
const bases=Object.fromEntries(Object.entries(baseNames).map(([k,v])=>['base_'+k,[v,'Да','Нет']]))
Object.assign(fields,{
 models:{name:'Название',group:'Группа',tech,grams:['Расход, г / мл',100],hours:['Время, ч',3],note:'Примечания'},
 dryers:aux,baths:aux,lamps:aux,stations:aux,
 parts:{name:'Название',shelf:'Полка',left:['Остаток',1],rate:['Цена, ₽',0]},
 markets:{name:'Название площадки',commission:['Комиссия, %',0],fixed:['Фиксированная плата, ₽',0]},
 calendar:{name:'Событие',due:'Дата',time:'Время',note:'Описание'},
 settings:{...settings,...bases}
})
Object.assign(fields.clients,{discount:['Скидка, %',0],address:'Адрес'})
Object.assign(fields.printers,{tech,group:'Группа'})
Object.assign(fields.stock,{brand:'Бренд',color:'Цвет',shelf:'Полка'})
Object.assign(fields.calc,settings,bases,{
 source:['Источник материала','Вручную','Со склада','По типу (прикидка)'],materialType:['Тип материала','PLA','PETG','ABS','TPU','ASA','Стандартная смола','ABS-like'],model:'Каталог моделей',scope:['Объём расчёта','На 1 шт','На весь стол'],mins:['Минуты',0],extra:['Доп. расход, г / мл',0],extraRate:['Доп. материал, ₽/кг или ₽/л',0],
 aux:'Постобработка / сушка',auxHours:['Работа оборудования, ч',0],auxW:['Мощность, Вт',0],auxCost:['Износ, ₽/ч',0],
 modelTime:['Моделирование, мин',0],paintTime:['Покраска, мин',0],supplies:['Расходники, ₽',0],
 delivery:['Способ доставки','Самовывоз','СДЭК','Почта России','Boxberry','Яндекс Доставка','Курьер'],
 discount:['Скидка',0],discountType:['Вид скидки','%','₽'],complexity:['Сложность, %',0],market:'Маркетплейс',fixed:['Фиксированная плата, ₽',0],
 date:'Дата продажи',tags:'Теги',target:['Наценка % или сумма ₽',40]
})
const day=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
let month=new Date(),filter='',techFilter=''
const defaults=()=>{const v=list('settings')[0]||{};return Object.fromEntries(Object.keys(fields.settings).filter(k=>k in v).map(k=>[k,v[k]]))}
function drafts(){
 const stored=JSON.parse(sessionStorage.getItem('draft-'+state.login)||'[]')
 return Array.isArray(stored)?stored:[stored]
}
function draftList(){
 const dialog=$('dialog')
 dialog.innerHTML='<div class="bar"><h2>Черновики</h2>'+btn('close','Закрыть')+'</div>'+
 (drafts().map((x,i)=>`<div class="bar"><span>${esc(x.name||'Без названия')} · ${esc(x.tech)} · ${esc(x.count)} шт.</span><div>${btn('loadDraft','Открыть',i)} ${btn('delDraft','Удалить',i)}</div></div>`).join('')||'<p>Пока нет черновиков</p>')+'<small>До 12 черновиков в текущей вкладке. При выходе из аккаунта они удаляются.</small>'
 if(!dialog.open)dialog.showModal()
}
function calculator(){
 const group=(title,keys,extra='',advanced=false)=>`<details open class="card ${advanced?'expert':''}"><summary>${title}</summary>${extra}${inputs(Object.fromEntries(keys.split(' ').map(k=>[k,fields.calc[k]])))}</details>`
 return `<div class="bar tools"><div>${btn('nav','Шаблоны','templates')} <button form="calc" value="template">＋ Сохранить расчёт как шаблон</button></div><div>${btn('draft','Сохранить черновик')} ${btn('restore','Черновики ('+drafts().length+')')} ${btn('cancel','↺ Начать заново')}</div></div>
 <div class="split"><form id="calc"><label class="mode"><input type="checkbox" id="advanced" ${draft.mode&&draft.mode!=='Наценка'?'checked':''}> Расширенный режим <small>База наценки и дополнительные расходы</small></label>
 <div class="tabs">${['FDM','SLA'].map(t=>`<label><input type="radio" name="tech" value="${t}" ${(draft.tech||'FDM')===t?'checked':''}><span>${t}</span></label>`).join('')}</div>
 ${group('Модель','name model count scope',`<div class="row photo"><img id="preview" alt="" ${draft.photo?'src="'+esc(draft.photo)+'"':''}><label>Фото модели<input type="file" id="picture" accept="image/jpeg,image/png,image/webp"></label><input type="hidden" name="photo" value="${esc(draft.photo)}">${btn('clearPhoto','Убрать фото')}</div>`)}
 ${group('Материал','source stock materialType grams rate waste','<label class="drop">Выберите G-code или нарезанный 3MF для заполнения веса и времени<input type="file" accept=".gcode,.3mf" id="gcode"></label><small>В режиме «По типу» цены примерные. Для точного расчёта укажите свою цену.</small>')}
 ${group('Дополнительный материал','extra extraRate','',true)}
 ${group('Оборудование','printer hours mins machine life watts power aux auxHours auxW auxCost')}
 ${group('Работа','minutes wage modelTime modelRate paintTime paintRate')}
 ${group('Расходники и упаковка','supplies pack shipping delivery')}
 ${group('Продажа','client discount discountType market commission fixed tax acquiring mode target')}
 ${group('База наценки',Object.keys(bases).join(' ')+' complexity round','',true)}
 ${group('Детали заказа','date due tags note')}
 <div class="row"><button class="primary">Создать заказ</button><button value="template">В шаблоны</button></div></form>
 <section class="sticky"><div class="mode">Укажите клиента и срок сдачи заказа. ${btn('focusDue','Указать')}</div><div class="card sum" id="sum"></div><button class="primary wide" form="calc">Создать заказ</button></section></div>`
}
function calendarView(){
 const y=month.getFullYear(),m=month.getMonth(),start=1-(new Date(y,m,1).getDay()+6)%7
 const events=[...list('calendar'),...list('orders').filter(o=>o.stage!=='Отменён')]
 return `<div class="bar">${btn('prev','‹')}<h2>${month.toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</h2>${btn('next','›')}${btn('today','Сегодня')}</div>
 <div class="days">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(x=>'<b>'+x+'</b>').join('')}${Array.from({length:42},(_,i)=>{
 const d=new Date(y,m,start+i),date=day(d)
 return `<div class="${d.getMonth()!==m?'muted':''} ${day(new Date())===date?'now':''}">${btn('date',d.getDate(),date)}${events.filter(x=>x.due===date).map(x=>btn(x.kind==='orders'?'doc':'edit',esc((x.time||'')+' '+x.name),x.id,'event')).join('')}</div>`}).join('')}</div>`
}
function home(orders){
 const active=orders.filter(o=>!['Выполнен','Закрыт','Отменён'].includes(o.stage))
 const stock=list('stock').map(s=>[s.name,orders.filter(o=>+o.stock===s.id&&used(o.stage)).reduce((a,o)=>a+(o.total.volume??o.grams*o.count),0),s.tech]).sort((a,b)=>b[1]-a[1])
 return `<div class="bar"><small>${new Date().toLocaleDateString('ru-RU',{dateStyle:'full'})}</small>${btn('nav','Документы','docs')}</div>${summary(orders)}
 <div class="split"><section><div class="card"><h3>Воронка заказов</h3>${stages.slice(0,-3).map(s=>{const n=active.filter(x=>x.stage===s).length;return `<div class="funnel"><span>${s}</span><progress max="${active.length||1}" value="${n}"></progress><b>${n}</b></div>`}).join('')}</div><h2>Последние заказы</h2>${orders.slice(0,5).map(order).join('')||empty}</section>
 <section><div class="card"><h3>Принтеры в работе</h3>${list('printers').map(p=>line(p.name,orders.some(x=>+x.printer===p.id&&x.stage==='Печать')?'Печатает':p.status)).join('')||btn('nav','Добавить принтер →','printers')}</div>
 <div class="card"><h3>Топ материалов по расходу</h3>${stock.slice(0,5).map(([name,n,t])=>line(name,n.toFixed(1)+(t==='SLA'?' мл':' г'))).join('')||'Нет расхода'}</div>
 <div class="card"><h3>События и сроки</h3>${[...active,...list('calendar')].filter(x=>x.due).sort((a,b)=>a.due.localeCompare(b.due)).slice(0,6).map(x=>line(x.name,x.due)).join('')||'Нет событий'}<hr>${btn('nav','К календарю','calendar')}</div></section></div>`
}

function inputs(schema){
 return '<div class="grid">'+Object.entries(schema).map(([k,v])=>{
  const rel={stock:'stock',client:'clients',printer:'printers',model:'models',market:'markets',aux:'aux'}[k]
  const [label,...options]=Array.isArray(v)?v:[v],num=typeof options[0]==='number'
  const value=draft[k]??(num?options[0]:'')
  const choices=rel?[['','Не выбрано'],... (rel==='aux'?state.items.filter(x=>['dryers','baths','stations','lamps'].includes(x.kind)):list(rel)).map(r=>[r.id,r.name])]:options.map(o=>[o,o])
  const control=choices.length&&!num?`<select name="${k}">${choices.map(([id,name])=>`<option value="${esc(id)}" ${id==value?'selected':''}>${esc(name)}</option>`).join('')}</select>`:
  `<input name="${k}" type="${num?'number':['date','due'].includes(k)?'date':k==='time'?'time':'text'}" value="${esc(value)}" ${num?'required min="0" step="any"':k==='name'||(page==='calendar'&&k==='due')?'required':''} maxlength="500">`
  return `<label>${label}${control}</label>`
 }).join('')+'</div>'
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
function go(p,d={},id=0){page=p;board=p==='kanban';filter='';techFilter='';draft=p==='calc'?{...defaults(),source:d.stock?'Со склада':'Вручную',date:day(new Date()),...d}:p==='settings'?list('settings')[0]||{}:d;editing=p==='settings'?draft.id||0:id;render();window.scrollTo(0,0)}
function order(o){
 return `<article draggable="true" data-order="${o.id}"><div class="bar"><strong>#${o.id} · ${esc(o.name)}</strong><span class="pill">${rub(o.total.sale)}</span></div>
 ${o.photo?`<img alt="Фото модели" class="thumb" src="${esc(o.photo)}">`:''}<p>${esc(find(o.client)?.name||'Без клиента')} · ${esc(o.count)} шт. · ${esc(o.due||'Без срока')}</p>
 <p>${esc(find(o.printer)?.name)} ${esc(o.note)}</p>
 <div class="row"><select data-stage="${o.id}">${stages.map(x=>`<option ${o.stage===x?'selected':''}>${x}</option>`).join('')}</select>
 ${btn('repeat','Повторить',o.id)}${btn('doc','Документы',o.id)}${state.users&&o.stage==='Отменён'?btn('delete','Удалить',o.id):''}</div></article>`
}
function summary(orders){
 const closed=orders.filter(o=>['Выполнен','Закрыт'].includes(o.stage)),sum=k=>rub(closed.reduce((s,o)=>s+o.total[k],0))
 return '<div class="grid">'+[['В работе',orders.filter(o=>!stages.slice(-3).includes(o.stage)).length],['Выручка',sum('sale')],['Себестоимость',sum('cost')],['Прибыль',sum('profit')]].map(([t,x])=>`<div class="card"><small>${t}</small><div class="num">${x}</div></div>`).join('')+'</div>'
}
const empty='<div class="card">Заказов пока нет. Начните с расчёта стоимости печати.</div>'
function content(){
 const orders=list('orders')
 if(page==='home')return home(orders)
 if(page==='docs')return '<div class="card"><h2>Документы клиенту</h2>'+orders.map(o=>`<div class="bar">#${o.id} ${esc(o.name)} · ${rub(o.total.sale)} ${btn('doc','Подготовить документ',o.id)}</div>`).join('')+(orders.length?'':empty)+'</div>'
 if(page==='settings')return `<form id="entry" class="card"><input type="hidden" name="name" value="Настройки"><h2>Параметры расчёта</h2>${inputs(settings)}<hr><h2>База наценки</h2>${inputs(bases)}<hr><button class="primary">Сохранить</button> ${btn('export','Выгрузить данные JSON')}</form>`
 if(page==='finance')return `<p>По дате создания заказа. Денежные показатели учитывают выполненные и закрытые заказы.</p><div class="row card"><label>С<input type="date" id="from"></label><label>По<input type="date" id="to"></label>${btn('report','Показать')}</div><section id="report"></section>`
 if(page==='calc')return calculator()
 if(page==='orders'||board)return `<div class="bar"><input id="search" placeholder="Номер, название, тег или клиент"><select id="sortOrders"><option>Сначала новые</option><option>Сначала старые</option><option>По сроку сдачи</option><option>Сначала дорогие</option></select><select id="filter"><option value="">Все статусы</option>${stages.map(x=>'<option>'+x+'</option>').join('')}</select>${btn('board',board?'Список':'Канбан')}</div><section id="orders"></section>`
 if(page==='admin'&&state.users)return `<section class="card"><h2>Доступ к мастерской</h2><p>${state.login==='admin'?'При отключении владельца доступ блокируется для всей его команды.':'Сотрудники видят общие записи вашей мастерской.'}</p>${state.users.map(u=>`<div class="bar">${esc(u.login)} · ${u.shop===u.login?"Владелец мастерской":"Сотрудник / "+esc(u.shop)} · ${u.active?'Активен':'Отключён'} ${u.login===state.login?'Владелец':btn('toggle',u.active?'Отключить':'Включить',esc(u.login))}</div>`).join('')}<form id="invite"><div class="grid"><label>Логин<input required name="name" pattern="[A-Za-z0-9_.\\-]{3,32}"></label><label>Пароль от 12 символов<input required type="password" autocomplete="new-password" minlength="12" name="password"></label></div>${state.login==='admin'?'<label>Тип доступа<select name="role"><option value="staff">Сотрудник моей мастерской</option><option value="shop">Владелец отдельной мастерской</option></select></label>':''}<button>Создать учётную запись</button></form></section><section class="card"><h2>Журнал действий</h2>${state.audit.map(a=>line(new Date(a.at).toLocaleString('ru-RU')+' · '+a.actor,a.action)).join('')}</section>`
 return (page==='models'?`<div class="bar"><div class="row">${btn('modelFilter','Все')}${btn('modelFilter','FDM','FDM')}${btn('modelFilter','SLA','SLA')}</div>${state.system?'<a class="adminLink" href="/admin">＋ Создать 3D-модель</a>':''}</div>`:page==='calendar'?calendarView():page==='stock'?'<div class="bar">'+btn('tech','Все')+btn('tech','Филаменты','FDM')+btn('tech','Смолы','SLA')+'</div>':page==='markets'?'<p>Комиссии площадок для калькулятора</p>':'')+(fields[page]?`<form id="entry" class="card">${inputs(fields[page])}<div class="row"><button class="primary">${editing?'Сохранить':'Добавить'}</button>${editing?btn('cancel','Отмена'):''}</div></form>`:'')+
 '<div class="grid">'+list(page).filter(x=>!techFilter||x.tech===techFilter).map(x=>`<article><h2>${esc(x.name)}</h2>${page==='templates'?line('Цена',rub(x.total.sale)):Object.entries(fields[page]).slice(1).map(([k,v])=>line(Array.isArray(v)?v[0]:v,x[k])).join('')}<hr><div class="row">${page==='stock'?btn('receive','Приход',x.id)+btn('issue','Списание',x.id):''}${page==='models'?btn('useModel','Рассчитать',x.id):''}${page==='templates'?btn('repeat','Использовать',x.id):x.shape?(state.system?`<a href="/admin#model-${x.id}">Конструктор</a>`:''):btn('edit','Изменить',x.id)}${state.users?btn('delete','Удалить',x.id):''}</div></article>`).join('')+'</div>'
}

function render(){
 if(!state){root.innerHTML=`<form id="login" class="card login">${brand}<h2>Вход в мастерскую</h2><label>Логин<input required name="name" autocomplete="username"></label><label>Пароль<input type="password" required name="password" autocomplete="current-password"></label><button class="primary">Войти</button></form>`;return}
 root.innerHTML=`<aside class="${state.system?'owner':''}">${brand.replace("Printdesk",()=>esc(state.site.title))}${state.system?'<a class="adminLink" href="/admin">⬡　Админ-панель</a>':''}${Object.entries(nav).filter(([k])=>!['admin','settings'].includes(k)||state.users).map(([k,v],i)=>(['orders','printers','models','admin'].includes(k)?'<hr>':'')+`<button title="${v}" data-a="nav" data-id="${k}" class="${page===k?'active':''}"><i>${Array.from('⌂▦▤▣▧▥◫♧▱◴▨≋≈☼◉◇▩◍⚙♙⚒')[i]}</i><span>${v}</span></button>`).join('')}</aside><header>${btn('menu','☰')}${state.system?'<a class="adminShort" href="/admin">Админ-панель</a>':''}<b>${nav[page]}</b><input id="global" placeholder="Поиск…" autocomplete="off"><div id="found"></div><small>₽ RUB　 RU</small>${btn('logout',esc(state.login)+' · Выйти')}</header><main>${state.site.paused||state.site.message?`<div class="news">${state.site.paused?'Включён режим просмотра. ':''}${esc(state.site.message)}</div>`:''}<div class="bar"><h1>${nav[page]}</h1>${page!=='calc'?btn('nav','＋ Новый расчёт','calc','primary'):''}</div>${content()}</main><footer>${['orders','clients','stock','calc'].map(k=>btn('nav',k==='stock'?'Склад':nav[k],k)).join('')}${btn('menu','Разделы')}</footer><dialog></dialog>`
 if(page==='calc'){calc();$('#calc').addEventListener('invalid',e=>{const group=e.target.closest('details');if(group){group.open=true;if(group.classList.contains('expert'))$('#advanced').checked=true}},true)}
 if(page==='orders'||board)showOrders()
 if(page==='finance')report()
}
function report(){
 const orders=list('orders').filter(o=>{const day=new Date(o.created).toLocaleDateString('sv-SE');return day>=$('#from').value&&day<=($('#to').value||'9999')})
 const paid=orders.filter(o=>['Выполнен','Закрыт'].includes(o.stage))
 const costs=k=>paid.reduce((s,o)=>s+(o.total[k]||0),0)
 const production=orders.filter(o=>used(o.stage))
 const usage=t=>production.filter(x=>x.tech===t).reduce((a,x)=>a+(x.total.volume??x.count*x.grams),0)
 const time=production.reduce((a,x)=>a+(x.total.hours??x.count*x.hours),0)
 $('#report').innerHTML=summary(orders)+`<div class="grid"><div class="card"><h3>Финансы</h3>${line('Налоги и комиссии',rub(costs('fees')))}${line('Материал',rub(costs('material')))}${line('Работа',rub(costs('work')))}${line('Средний чек',rub(costs('sale')/(paid.length||1)))}</div><div class="card"><h3>Производство</h3>${line('Расчётные часы',time.toFixed(2))}${line('Филамент, г',usage('FDM').toFixed(1))}${line('Смола, мл',usage('SLA').toFixed(1))}</div><div class="card"><h3>Клиенты</h3>${list('clients').map(c=>line(c.name,rub(paid.filter(o=>+o.client===c.id).reduce((a,o)=>a+o.total.sale,0)))).join('')||'Нет клиентов'}</div></div>`+'<div class="card"><h2>Прибыль по завершённым заказам</h2>'+orders.filter(o=>['Выполнен','Закрыт'].includes(o.stage)).map(o=>line('#'+o.id+' '+o.name,rub(o.total.profit))).join('')+'</div>'
}
function showOrders(){
 const q=$('#search').value.toLowerCase()
 const orders=list('orders').filter(o=>!filter||o.stage===filter).filter(o=>('#'+o.id+' '+o.name+' '+(o.tags||'')+' '+(find(o.client)?.name||'')).toLowerCase().includes(q))
 const sort=$('#sortOrders').selectedIndex
 if(sort===1)orders.reverse()
 if(sort===2)orders.sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'))
 if(sort===3)orders.sort((a,b)=>b.total.sale-a.total.sale)
 $('#orders').innerHTML=board?'<div class="board">'+stages.map(s=>`<div class="lane" data-lane="${s}"><h3>${s}</h3>${orders.filter(o=>o.stage===s).map(order).join('')}</div>`).join('')+'</div>':orders.map(order).join('')||(q?'Ничего не найдено':empty)
}
function calc(){
 const f=$('#calc'),e=f.elements
 const fromStock=e.source.value==='Со склада',byType=e.source.value==='По типу (прикидка)'
 e.stock.closest('label').hidden=!fromStock
 e.stock.required=fromStock
 if(!fromStock)e.stock.value=''
 e.materialType.closest('label').hidden=!byType
 const stock=find(e.stock.value)
 const sla=e.tech.value==='SLA'
 e.grams.closest('label').firstChild.textContent=sla?'Расход смолы, мл':'Расход филамента, г'
 e.rate.closest('label').firstChild.textContent=sla?'Стоимость смолы, ₽/л':'Стоимость филамента, ₽/кг'
 for(const opt of e.stock.options)opt.hidden=!!opt.value&&find(opt.value)?.tech!==e.tech.value
 const types=[...e.materialType.options]
 types.forEach((o,i)=>o.hidden=sla?i<5:i>=5)
 if(e.materialType.selectedOptions[0]?.hidden)e.materialType.selectedIndex=sla?5:0
 if(byType)e.rate.value=[1500,1600,1400,2400,2100,2300,2900][e.materialType.selectedIndex]
 e.rate.readOnly=!!stock||byType
 if(stock)e.rate.value=stock.rate
 try{
 const p=price(Object.fromEntries(new FormData(f)))
 $('#sum').innerHTML=`<h3>Разбивка стоимости</h3><small>Цена за весь заказ</small><div class="num">${rub(p.sale)}</div>${[['Материал',p.material],['Электроэнергия',p.energy],['Износ',p.wear],['Работа',p.work],['Расходники',p.supplies],['Упаковка и доставка',p.pack],['Скидка',p.discount],['Себестоимость',p.cost],['Налог и комиссия',p.fees],['Прибыль',p.profit],['Цена за штуку',p.sale/e.count.value]].map(([k,v])=>line(k,rub(v))).join('')}`
 }catch(err){$('#sum').textContent=err.message}
}
root.oninput=e=>{if(page==='calc')calc();if(e.target.id==='search')showOrders()
 if(e.target.id==='global'){
 const q=e.target.value.toLowerCase().trim()
 $('#found').innerHTML=q?state.items.filter(x=>x.kind!=='settings'&&(x.name+' '+x.id).toLowerCase().includes(q)).slice(0,10).map(x=>btn('result',esc(nav[x.kind]+' · '+x.name),x.id)).join('')||'Нет результатов':''
 }}
root.onchange=async({target:t})=>{
 if(t.id==='sortOrders')showOrders()
 if(t.id==='filter'){filter=t.value;showOrders()}
 if(page==='calc'){
 const f=$('#calc').elements,x=find(t.value)
 if(t.name==='source'||t.name==='materialType')calc()
 if(t.name==='market'){f.commission.value=x?.commission||0;f.fixed.value=x?.fixed||0}
 if(t.name==='client'){f.discount.value=x?.discount||0;f.discountType.value='%'}
 if(t.name==='aux'){f.auxW.value=x?.watts||0;f.auxCost.value=x?.hourly||0}
 if(t.name==='model'&&x){f.mins.value=0;for(const k of ['name','tech','grams','hours'])f[k].value=x[k]}
 if(t.name==='stock'&&x)f.tech.value=x.tech
 if(t.name==='tech'||t.name==='model')f.stock.value=''
 if(t.name==='tech')f.model.value=''
 if(t.name==='stock'&&x&&find(f.model.value)?.tech!==x.tech)f.model.value=''
 calc()
 }
 if(t.dataset.stage){if(await api('stage',{id:t.dataset.stage,stage:t.value}))render();else t.value=find(t.dataset.stage).stage}
 if(t.name==='printer'&&t.value){for(const k of ['machine','life','watts'])$('#calc').elements[k].value=find(t.value)[k];calc()}
 if(t.id==='picture'&&t.files.length){
  try{
   const file=t.files[0]
   if(file.size>12e6||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error()
   const pic=await createImageBitmap(file)
   const canvas=document.createElement('canvas'),scale=Math.min(1,400/Math.max(pic.width,pic.height))
   canvas.width=Math.max(1,Math.round(pic.width*scale));canvas.height=Math.max(1,Math.round(pic.height*scale))
   canvas.getContext('2d').drawImage(pic,0,0,canvas.width,canvas.height);pic.close()
   const url=canvas.toDataURL('image/jpeg',0.7)
   if(url.length>180000)throw Error()
   if(t.isConnected)$('#preview').src=$('#calc').elements.photo.value=url
  }catch{alert('Выберите JPEG, PNG или WebP до 12 МБ')}
 }
 if(t.id==='gcode'&&t.files.length){
  try{
   const {grams,hours}=await sliced(t.files[0])
   if(!t.isConnected)return
   const f=$('#calc').elements
   if(grams)f.grams.value=grams
   if(hours){f.hours.value=hours.toFixed(5);f.mins.value=0}
   if(grams||hours)f.scope.value='На весь стол'
   if(!grams||!hours)alert('Часть параметров не найдена. Проверьте вес и время вручную.')
   calc()
  }catch(e){alert(e.message)}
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
 const {a,id}=e.target.closest('button')?.dataset||{}
 if(!a)return
 if(a==='nav')go(id)
 if(a==='logout'){sessionStorage.removeItem('draft-'+state.login);await api('logout')}
 if(a==='board')go(board?'orders':'kanban')
 if(a==='menu')document.body.classList.toggle('expanded')
 if(a==='nav')document.body.classList.remove('expanded')
 if(a==='modelFilter'){techFilter=id;draft={tech:id||'FDM'};editing=0;render()}
 if(a==='tech'){techFilter=id;draft={tech:id||'FDM'};editing=0;render()}
 if(a==='useModel'){const x=find(id);go('calc',{name:x.name,model:id,tech:x.tech,hours:x.hours,grams:x.grams})}
 if(a==='clearPhoto'){$('#preview').removeAttribute('src');$('#picture').value='';$('#calc').elements.photo.value=''}
 if(a==='focusDue'){$('#calc').elements.due.focus()}
 if(a==='draft'||a==='delDraft'){
  const rows=drafts()
  if(a==='draft'){
   if(rows.length>=12){alert('Освободите место в черновиках');return}
   rows.unshift(Object.fromEntries(new FormData($('#calc'))))
  }else rows.splice(+id,1)
  try{sessionStorage.setItem('draft-'+state.login,JSON.stringify(rows))}catch{alert('Недостаточно места для черновика');return}
  root.querySelector('[data-a=restore]').textContent='Черновики ('+rows.length+')'
  draftList()
 }
 if(a==='restore')draftList()
 if(a==='loadDraft')go('calc',drafts()[+id])
 if(a==='result'){const x=find(id);if(x.shape){if(state.system)location.href='/admin#model-'+x.id;else go('models');return}if(x.kind==='orders'){go('orders');$('#search').value='#'+id;showOrders()}else if(x.kind==='templates')go('calc',x);else go(x.kind,x,+id)}
 if(a==='prev'||a==='next'||a==='today'){month=a==='today'?new Date():new Date(month.getFullYear(),month.getMonth()+(a==='prev'?-1:1),1);go('calendar')}
 if(a==='date'){go('calendar',{due:id});$('#entry').elements.name.focus()}
 if(a==='receive'||a==='issue'){const n=Number(prompt('Количество, г / мл'));if(n>0&&await api('move',{id,delta:a==='issue'?-n:n}))go('stock')}
 if(a==='export'&&state.users){const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(state.items,null,2)],{type:'application/json'}));link.download='printdesk-'+day(new Date())+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000)}
 if(a==='repeat')go('calc',find(id))
 if(a==='edit')go(page,find(id),+id)
 if(a==='cancel')go(page)
 if(a==='report')report()
 if(a==='delete'&&confirm('Удалить запись?')&&await api('delete',{id}))go(page)
 if(a==='toggle'&&confirm('Изменить доступ для '+id+'?')&&await api('toggle',{name:id}))render()
 if(a==='doc'||a==='paper')doc(find(id),a==='paper'?e.target.textContent:undefined)
 if(a==='close')$('dialog').close()
 if(a==='print')window.print()
}
root.ondragstart=e=>{const x=e.target.closest('[data-order]');if(x)e.dataTransfer.setData('text/plain',x.dataset.order)}
root.ondragover=e=>{if(e.target.closest('[data-lane]'))e.preventDefault()}
root.ondrop=async e=>{
 const lane=e.target.closest('[data-lane]')
 if(!lane)return
 e.preventDefault()
 const id=e.dataTransfer.getData('text/plain')
 if(find(id)?.kind==='orders'&&await api('stage',{id,stage:lane.dataset.lane}))render()
}
if(await api('read')){
 const x=list('models').find(o=>'#price-'+o.id===location.hash)
 if(x)go('calc',{name:x.name,model:x.id,tech:x.tech,hours:x.hours,grams:x.grams})
 else if(location.hash==='#models')go('models')
 else render()
 if(location.hash)history.replaceState(null,'','/')
}
