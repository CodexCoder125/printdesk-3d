import {escape as E,colors} from './fit.mjs'
import {choices,quote,steps,amount,dimensions,money,duration,units} from './quote.mjs'
import {sliced} from './slicer.mjs'
import {build} from './geometry.mjs'
const $=s=>document.querySelector(s)
const btn=(action,text,id='',cls='')=>`<button type="button" class="${cls}" data-do="${action}" data-key="${id}">${text}</button>`
const field=(name,label,val,extra='')=>`<label>${label}<input name="${name}" value="${E(val)}" ${extra}></label>`
const numeric=(name,label,value,min=0)=>field(name,label,value,`type="number" step="any" required min="${min}" max="1000000"`)
const chip=c=>`<svg height="15" width="15" aria-hidden="true"><circle r="6.5" cx="7.5" cy="7.5" stroke="#9ba8b9" fill="${Object.hasOwn(colors,c)?colors[c]:'#cdd3dc'}"/></svg>`
const option=(id,label,selected)=>`<option value="${E(id)}" ${String(selected)===String(id)?'selected':''}>${E(label)}</option>`
const date=x=>new Date(x).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})
const thumb=c=>c.photo?`<img src="${E(c.photo)}" alt="">`:'<div class="sampleBox"><svg viewBox="0 0 180 130" width="172"><path d="M30 35 92 6 151 35 90 65Z" fill="#ffb05e"/><path d="M30 39 88 69 88 124 30 94Z" fill="#e16b22"/><path d="M92 69 151 39 151 94 92 124Z" fill="#b74d21"/></svg></div>'
function tile(c,staff){
 const start=Math.min(...c.options.map(v=>quote(c,v,1).price))
 const kinds=[...new Set(c.options.map(x=>x.material))]
 const palette=[...new Set(c.options.map(x=>x.color))]
 return `<article class="product"><div class="cover">${thumb(c)}<span>${c.visible===false?'Черновик':E(c.tech)}</span></div>
 <section><h2>${E(c.name)}</h2><small>${c.size.join(' × ')} мм · ${c.grams} ${units(c.tech)}</small>
 <p>${E(c.description)}</p>
 <div class="stockBand">${palette.map(chip).join('')} ${kinds.map(E).join(' · ')||'Нет доступных материалов или принтеров'}</div>
 <div class="bar"><strong>${Number.isFinite(start)?(c.options.some(v=>quote(c,v,1).price!==start)?'от ':'')+money(start):'Недоступно'}</strong>
 <div class="row">${staff?btn('offer','Изменить',c.id):''}${c.visible!==false&&c.options.length?btn('order','Заказать',c.id,'primary'):''}</div></div></section></article>`
}
function job(o,staff){
 const stage=steps.indexOf(o.stage)
 const eta=o.started+o.minutes*60000
 return `<article class="job">
 <div class="bar"><div><small>№ ${o.id} · ${date(o.created)} ${staff?' · '+E(o.buyer):''}</small><h2>${E(o.name)}</h2></div><b class="jobState">${o.stage}</b></div>
 ${stage>=0?'<div class="track">'+steps.map((s,i)=>'<span class="'+(i<=stage?'passed':'')+'">'+s+'</span>').join('')+'</div>':''}
 <div class="facts"><div>Материал<b>${chip(o.color)} ${E(o.material)} · ${E(o.color)}</b></div><div>Количество<b>${o.count} шт. · ${o.quantity} ${units(o.tech)}</b></div><div>Печать<b>${duration(o.minutes)}</b></div><div>Сумма<b>${money(o.price)}</b></div></div>
 <p>${E(o.printerName)}${staff&&o.reason?' · '+E(o.reason):''}${stage===1?' · '+(eta>Date.now()?'Ориентир готовности '+date(eta):'Расчётное время вышло, ждём подтверждения'):''}</p>
 <div class="row">${staff&&stage>=0&&stage<3?btn('next',['Начать печать','Отметить готовым','Выдать заказ'][stage],o.id,'primary'):''}
 ${stage===1?(o.camera?btn('watch','● Смотреть печать',o.id,'streamButton'):'<small>Трансляция выключена</small>')+(staff?btn('stream',o.camera?'Отключить камеру':'Подключить камеру',o.id):''):''}
 ${stage===0||staff&&stage===1?btn('cancel','Отменить заказ',o.id):''}</div>
 </article>`
}
export function salesPage({store:{orders,offers,staff}},page){
 const visible=offers.filter(c=>c.visible!==false)
 const pending=orders.filter(o=>o.stage===steps[0]).length,printing=orders.filter(o=>o.stage===steps[1]).length
 return `<div id="sales"><div class="salesHead"><div><small>${staff?'ПАНЕЛЬ МЕНЕДЖЕРА':'МОИ ПОКУПКИ'}</small>
 <h2>${page==='store'?'Изделия на заказ':'Ход производства'}</h2>
 <p>${page==='store'?'Карточек на витрине · '+visible.length+'  /  Цвета и наличие со склада':pending+' в очереди · '+printing+' в печати'}</p></div>
 <div class="row">${btn('store','Витрина')}${btn('jobs','Заказы · '+orders.length)}${staff?btn('offer','＋ Новая карточка','','primary'):''}</div></div>
 ${staff?'<div class="orderLinks">'+btn('printers','Принтеры и камеры')+btn('stock','Материалы и тарифы')+btn('models','Модели')+'</div>':''}
 <div class="salesList ${page}">${(page==='store'?offers.map(c=>tile(c,staff)):orders.map(o=>job(o,staff))).join('')||'<section class="card">'+(page==='jobs'?'Заказы появятся здесь после оформления.':staff?'Добавьте принтер и материал, затем создайте первую карточку.':'Мастерская ещё не опубликовала изделия.')+'</section>'}</div></div>`
}
let cleanup=()=>{},publisher
export function closeSales(){cleanup();cleanup=()=>{}}
function dialog(title,body){
 const d=document.createElement('dialog')
 d.className='saleDialog'
 d.innerHTML='<div class="bar"><h2>'+E(title)+'</h2><button type="button" aria-label="Закрыть">×</button></div>'+body+'<p role="alert"></p>'
 d.querySelector('button').onclick=()=>d.close()
 d.addEventListener('close',()=>d.remove())
 document.body.append(d);d.showModal()
 return d
}
async function picture(file){
 if(!file||file.size>12000000)throw Error('Нужно изображение до 12 МБ')
 const img=await createImageBitmap(file)
 const c=document.createElement('canvas'),k=Math.min(1,640/img.width,480/img.height)
 c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close()
 const data=c.toDataURL('image/jpeg',.75)
 if(data.length>180000)throw Error('Выберите изображение меньшего размера')
 return data
}
function offerForm(items,card,save){
 const c=card||{},models=items.filter(x=>x.kind==='models'),printers=items.filter(x=>x.kind==='printers')
 const d=dialog(card?'Редактировать карточку':'Новая карточка',`<form>
 <div class="salesForm"><section>
 <label>Заполнить из каталога<select name="model">${option(0,'Ввести вручную')}${models.map(m=>option(m.id,m.name,c.model)).join('')}</select></label>
 ${field('name','Название изделия',c.name||'','required maxlength="150"')}
 <label>Описание<textarea name="description" rows="3" maxlength="800">${E(c.description)}</textarea></label>
 <label>Фото изделия<input type="file" accept="image/*" id="coverFile"></label><div id="coverMini"></div>
 <div class="row">${btn('erase','Убрать фото')}</div>
 <label>Технология<select name="tech">${['FDM','SLA'].map(x=>option(x,x,c.tech)).join('')}</select></label>
 <div class="triple">${['X','Y','Z'].map((x,i)=>numeric(x,x+', мм',c.size?.[i]||'',.001)).join('')}</div>
 <label>Принтер<select name="printer">${option(0,'Автоподбор')}${printers.map(p=>option(p.id,p.name,c.printer)).join('')}</select></label>
 </section><section>
 <label>Расход и время из G-code или 3MF<input id="sliceFile" type="file" accept=".3mf,.gcode"></label>
 <div class="duo">${numeric('grams','г / мл на штуку',c.grams||'',.001)}${numeric('minutes','Минут на штуку',c.minutes||0)}</div>
 <small>0 минут — оценка по скорости принтера. Расход по объёму STL приблизительный, уточните в слайсере.</small>
 <label>Цена менеджера<select name="mode">${option('fixed','Фиксированная за штуку',c.fixed?'fixed':card?'rates':'fixed')}${option('rates','Материал + печать + подготовка',card&&!c.fixed?'rates':'fixed')}</select></label>
 <div id="fixed">${numeric('fixed','Цена за штуку, ₽',c.fixed||'',.01)}</div>
 <div id="rates">${numeric('rate','₽ за г / мл',c.rate??3)}${numeric('hourly','₽ за час печати',c.hourly??120)}${numeric('setup','Подготовка за заказ, ₽',c.setup??0)}<small>Тариф катушки имеет приоритет над ставкой карточки.</small></div>
 <div id="calcPreview"></div>
 <label class="showOffer"><input type="checkbox" name="visible" ${c.visible?'checked':''}>Показывать клиентам</label>
 <button class="primary wide">Сохранить карточку</button></section></div></form>`)
 const form=d.querySelector('form'),f=form.elements,msg=d.querySelector('[role=alert]')
 let photo=c.photo||''
 const showPhoto=()=>d.querySelector('#coverMini').innerHTML=photo?'<img height="72" src="'+E(photo)+'" alt="">':''
 showPhoto()
 d.querySelector('[data-do=erase]').onclick=()=>{photo='';showPhoto()}
 d.querySelector('#coverFile').onchange=async e=>{
  try{photo=await picture(e.target.files[0]);showPhoto();msg.textContent=''}catch(e){msg.textContent=e.message}
 }
 function data(){
  const val=Object.fromEntries(new FormData(form))
  return {name:val.name,description:val.description,photo,model:+val.model,tech:val.tech,size:[+val.X,+val.Y,+val.Z],printer:+val.printer,grams:+val.grams,minutes:+val.minutes,rate:+val.rate,hourly:+val.hourly,setup:+val.setup,fixed:val.mode==='fixed'?+val.fixed:0,visible:f.visible.checked}
 }
 function refresh(){
  const fixed=f.mode.value==='fixed'
  d.querySelector('#rates').hidden=fixed
  d.querySelector('#fixed').hidden=!fixed;f.fixed.disabled=!fixed
  const x=data(),vs=x.grams>0?choices(x,items):[]
  d.querySelector('#calcPreview').innerHTML='<b>В наличии для этой модели</b>'+(vs.map(v=>'<p>'+chip(v.color)+' '+E(v.material)+' · '+E(v.color)+' · до '+v.max+' шт.<br>'+E(v.printerName)+' · '+duration(v.minutes)+' · '+money(quote(x,v,1).price)+(v.reason?'<br>'+E(v.reason):'')+'</p>').join('')||'<p>Укажите габариты и расход. Проверьте остатки и совместимость принтеров.</p>')
 }
 form.oninput=refresh
 f.model.onchange=()=>{
  const m=models.find(x=>x.id===+f.model.value)
  if(!m)return
  f.name.value=m.name;f.tech.value=m.tech;f.grams.value=amount(m)||'';f.minutes.value=Math.ceil(60*(+m.hours||0))
  let size=dimensions(m)
  if(m.shape){
   const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
   for(const tri of build(m).triangles)for(const pt of tri)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],pt[i]);hi[i]=Math.max(hi[i],pt[i])}
   size=hi.map((x,i)=>+(x-lo[i]).toFixed(4))
  }
  ;['X','Y','Z'].forEach((k,i)=>f[k].value=size[i]||'')
  refresh()
 }
 d.querySelector('#sliceFile').onchange=async e=>{
  try{
   const file=e.target.files[0],s=await sliced(file)
   if(!f.name.value)f.name.value=file.name.replace(/\.[^.]+$/,'')
   if(s.grams)f.grams.value=s.grams
   if(s.hours)f.minutes.value=Math.ceil(s.hours*60)
   if(s.size)['X','Y','Z'].forEach((k,i)=>f[k].value=s.size[i])
   const printer=printers.find(x=>x.name===s.machine)
   if(printer)f.printer.value=printer.id
   msg.textContent='Проверьте, что файл рассчитан на одну штуку. Уточните недостающие значения.'
   refresh()
  }catch(err){msg.textContent=err.message}
 }
 form.onsubmit=async e=>{e.preventDefault();await save(d,'offer',c.id,data(),'store')}
 refresh()
}

function orderForm(c,save){
 const d=dialog(c.name,`<form class="checkout"><div class="cover">${thumb(c)}</div>
 <p>${E(c.description)}</p>
 <label>Доступные материалы и цвета<select name="stock">${c.options.map(v=>option(v.stock,v.material+' · '+v.color+' · до '+v.max+' шт.')).join('')}</select></label>
 <label>Количество<input name="count" type="number" value="1" min="1" step="1" required></label>
 <div class="totals"></div><small>Время ориентировочное, без ожидания в очереди. Оплата на сайте не взимается.</small>
 <button class="primary wide">Оформить заказ</button></form>`)
 const form=d.querySelector('form'),f=form.elements
 function refresh(){
  const v=c.options.find(x=>x.stock===+f.stock.value)
  f.count.max=v.max
  const n=+f.count.value,t=quote(c,v,n)
  form.querySelector('.totals').innerHTML=form.checkValidity()?`<div>${chip(v.color)} ${E(v.color)} · ${t.quantity} ${units(c.tech)}</div><div>Время печати · ${duration(t.minutes)}</div><div>За штуку · ${money(v.unitPrice)}</div>${!c.fixed&&c.setup?'<div>Подготовка · '+money(c.setup)+'</div>':''}<strong>Итого ${money(t.price)}</strong>`:'Доступно от 1 до '+v.max+' шт.'
  return {stock:v.stock,count:n,price:t.price,minutes:t.minutes}
 }
 form.oninput=refresh;refresh()
 form.onsubmit=async e=>{e.preventDefault();await save(d,'buy',c.id,refresh(),'jobs')}
}
function watch(o){
 const d=dialog('Печать · заказ № '+o.id,'<div class="live"><img alt="Кадр с камеры" hidden><p>Подключение…</p></div><small>Обновление каждые 2 секунды. Видео не записывается.</small>')
 const img=d.querySelector('img'),status=d.querySelector('.live p')
 let url,timer
 const stop=()=>{clearTimeout(timer);if(url)URL.revokeObjectURL(url);img.hidden=true}
 d.onclose=stop
 async function tick(){
  if(!d.open)return
  try{
   const response=await fetch('/camera/'+o.id,{cache:'no-store'})
   if([401,403].includes(response.status)){stop();status.textContent='Трансляция завершена';return}
   if(!response.ok)throw Error()
   const frame=await response.blob()
   if(!d.open)return
   if(url)URL.revokeObjectURL(url)
   img.src=url=URL.createObjectURL(frame);img.hidden=false
   status.textContent='● В эфире · '+new Date().toLocaleTimeString('ru-RU')
  }catch{img.hidden=true;status.textContent='Ждём свежий кадр с камеры…'}
  if(d.open)timer=setTimeout(tick,2000)
 }
 tick()
}
async function startUSB(device){
 const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:800},height:{ideal:450},...(device?{deviceId:{exact:device}}:{})},audio:false})
 const video=document.createElement('video')
 video.muted=true;video.playsInline=true;video.srcObject=stream
 const canvas=document.createElement('canvas')
 let timer,closed=false
 const stop=()=>{closed=true;clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());video.srcObject=null;if(publisher?.stop===stop)publisher=null}
 try{await video.play()}catch(e){stop();throw e}
 return {video,stop,run(o){
  publisher={id:o.id,stop}
  async function push(){
   if(closed)return
   try{
    const k=Math.min(1,960/video.videoWidth)
    canvas.width=video.videoWidth*k;canvas.height=video.videoHeight*k
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height)
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.74))
    if(closed)return
    const r=await fetch('/camera/'+o.id,{method:'POST',headers:{'Content-Type':'image/jpeg','X-Stream':o.stream},body:blob})
    if(!r.ok){stop();return}
   }catch{stop();return}
   if(!closed)timer=setTimeout(push,1800)
  }
  push()
 }}
}
function cameraForm(o,printer,send){
 const usb=!printer?.camera||printer.camera==='usb'
 const d=dialog('Камера · заказ № '+o.id,`<p>${E(o.printerName)} · ${E(o.name)}</p><p>Убедитесь, что в кадре только печатный стол этого заказа. Изображение увидят менеджеры и заказчик ${E(o.buyer)}.</p>${usb?'<label>Устройство<select><option value="">Камера по умолчанию</option></select></label><div class="live"></div><small>Оставьте вкладку открытой до конца печати. Звук отключён.</small>':'<p>Источник JPEG · '+E(printer.camera)+'</p>'}
 <div class="row">${usb?btn('preview','Проверить камеру'):''}${btn('send','Включить для заказчика','','primary')}</div>`)
 const start=d.querySelector('[data-do=send]'),msg=d.querySelector('[role=alert]'),select=d.querySelector('select')
 let capture
 d.onclose=()=>capture?.stop()
 if(usb){
  start.disabled=true
  const list=async()=>{
   const devices=await navigator.mediaDevices.enumerateDevices()
   select.innerHTML=devices.filter(x=>x.kind==='videoinput').map((x,i)=>option(x.deviceId,x.label||'Камера '+(i+1),capture?.video.srcObject?.getVideoTracks()[0].getSettings().deviceId)).join('')
  }
  list().catch(()=>{})
  select.onchange=()=>{capture?.stop();start.disabled=true}
  const preview=d.querySelector('[data-do=preview]')
  preview.onclick=async()=>{
   preview.disabled=true;start.disabled=true;capture?.stop()
   try{
    if(publisher)throw Error('Остановите предыдущую трансляцию.')
    capture=await startUSB(select.value)
    if(!d.open){capture.stop();return}
    d.querySelector('.live').replaceChildren(capture.video);await list();start.disabled=false;msg.textContent=''
   }catch(e){msg.textContent='Камера недоступна. Проверьте подключение и разрешение браузера. '+e.message}
   finally{preview.disabled=false}
  }
 }
 start.onclick=async()=>{
  start.disabled=true
  const updated=await send(true)
  if(updated&&d.open){
   capture?.run(updated);capture=null;d.close()
  }else start.disabled=false
 }
}
window.addEventListener('pagehide',()=>publisher?.stop())
export function bindSales({state,page,go,api}){
 const {offers,orders}=state.store
 const root=$('#sales')
 let busy=false
 const invoke=async(action,id,data,target=page)=>{
  if(busy)return
  busy=true
  try{
   if(await api(action,{id,data})){
    const result=$('#sales')===root
    if(result)go(target)
    return true
   }
  }finally{busy=false}
 }
 async function save(d,action,id,data,target){
  if(await invoke(action,id,data,target))d.close()
 }
 root.onclick=async e=>{
  const {do:a,key}=e.target.closest('button')?.dataset||{}
  if(!a)return
  const id=+key,c=offers.find(x=>x.id===id),o=orders.find(x=>x.id===id)
  if(['store','jobs','stock','printers','models'].includes(a))go(a)
  if(a==='offer')offerForm(state.items,c,save)
  if(a==='order')orderForm(c,save)
  if(a==='next')await invoke('advance',id,{stage:steps[steps.indexOf(o.stage)+1]})
  if(a==='cancel'&&confirm(o.stage==='Печать'?'Отменить начатую печать? Материал останется списанным.':'Отменить заказ и вернуть резерв на склад?'))await invoke('advance',id,{stage:'Отменён'})
  if(a==='watch')watch(o)
  if(a==='stream'){
   if(o.camera){
    if(await invoke('broadcast',id,{on:false})&&publisher?.id===id)publisher.stop()
   }else cameraForm(o,state.items.find(p=>p.id===o.printer),async on=>{
    if(await invoke('broadcast',id,{on})){
     const updated=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'read'})}).then(r=>r.json())
     return updated.store?.orders.find(x=>x.id===id&&x.camera)
    }
   })
  }
 }
 if(publisher&&!orders.some(o=>o.id===publisher.id&&o.camera))publisher.stop()
 const timer=setInterval(async()=>{
  if(document.hidden||busy||document.querySelector('.saleDialog[open]'))return
  try{
   const pulse=await (await fetch('/pulse')).json()
   if(pulse.rev!==state.rev&&root.isConnected&&!busy&&!document.querySelector('.saleDialog[open]'))await invoke('read')
  }catch{}
 },5000)
 cleanup=()=>clearInterval(timer)
}
