import {parseMesh,transform,bounds} from './mesh.mjs'
import {build,stl} from './geometry.mjs'
export function job(data){
 const worker=new Worker('/solid.mjs',{type:'module'})
 let cancel
 const result=new Promise((resolve,reject)=>{
  const finish=(error,out)=>{clearTimeout(timer);worker.terminate();if(error)reject(Error(error));else resolve(out)}
  const timer=setTimeout(()=>finish('Время обработки превысило 45 секунд. Попробуйте упростить модель.'),45000)
  cancel=()=>finish('Операция остановлена')
  worker.onerror=()=>finish('Не удалось запустить обработку. Проверьте подключение к локальному серверу.')
  worker.onmessage=({data})=>finish(data.error,data.out)
  worker.postMessage(data)
 })
 return {result,cancel}
}
const axes=['X','Y','Z']
const number=(id,label,value,min=-10000,max=10000)=>`<label>${label}<input type="number" step="any" min="${min}" max="${max}" value="${value}" id="${id}"></label>`
const run=(id,title)=>`<button type="button" data-run="${id}">${title}</button>`
export const controls=`<div class="modelTools">
 <div class="row">${run('hole','Отверстие')}${run('join','Объединить')}${run('face','Грань')}${run('round','Скругление')}${run('bevel','Фаска')}${run('simplify','Упростить')}</div>
 <div id="advancedTools" hidden>
 <div id="pickInfo"></div>
 <div data-mode="hole"><div class="meshAxes">${number('diameter','Ø, мм',6,.01)}${number('depth','Глубина',0,0)}<label>Ось<select id="axis"><option value="2">Z</option><option value="0">X</option><option value="1">Y</option><option value="3">Грань</option></select></label></div>
 <small>Глубина 0 — сквозное отверстие. Нажми на поверхность или укажи смещение от центра. Ось «Грань» направлена внутрь по нормали.</small></div>
 <div data-mode="face">${number('distance','Смещение грани, мм',2)}<small>Потяни плоскую грань мышью и отпусти или задай смещение вручную. Минус — внутрь.</small></div>
 <div data-mode="edges">
 <label>Обработать<select id="edgeKind"><option value="corners">Углы по всей толщине</option><option value="rim">Кромку выбранной грани</option></select></label>
 <label>Область<select id="edgeScope"><option value="all">Весь внешний контур</option><option value="one">Ближайший угол или ребро</option></select></label>
 ${number('edgeSize','Размер, мм',1,.001)}
 <small>Нажми на плоскую грань рядом с нужным углом или ребром. Внешний контур должен быть выпуклым. Для прямых стенок.</small></div>
 <div data-mode="join">
 <label>Добавить к модели<select id="part"><option value="block">Брусок</option><option value="cylinder">Цилиндр</option><option value="ball">Шар</option><option value="cone">Конус</option><option value="hex">Шестигранник</option><option value="file">Файл STL / 3MF</option></select></label>
 <input id="partFile" type="file" accept=".stl,.3mf" hidden>
 <div class="meshAxes" id="partDims">${number('partX','X, мм',20,.01)}${number('partY','Y, мм',15,.01)}${number('partZ','Z, мм',12,.01)}</div>
 <small id="partGuide"></small>
 <label>Действие<select id="joinMode"><option value="join">Объединить</option><option value="cut">Вычесть из основной модели</option></select></label></div>
 <div data-mode="simplify">${number('tolerance','Допуск упрощения, мм',.1,.001,10)}<small>Чем больше допуск, тем меньше мелких деталей. Число граней может остаться прежним.</small></div>
 <div id="offsetBlock"><small>Смещение центра, мм</small><div class="meshAxes">${axes.map(a=>number('shift'+a,a,0)).join('')}</div></div>
 <div class="row">${run('apply','Применить')}${run('clear','Снять выбор')}${run('back','Свернуть')}</div>
 </div>
 <div id="solidStatus" role="status"></div><button hidden type="button" data-run="stop">Прервать</button>
 </div>`
function pick(p,scene,canvas,e){
 const rect=canvas.getBoundingClientRect()
 const x=(e.clientX-rect.left)*canvas.width/rect.width,y=(e.clientY-rect.top)*canvas.height/rect.height
 const base=scene.project([0,0,0])
 if(!base)return
 const m=axes.map((_,i)=>scene.project(axes.map((_,j)=>+(i===j))).map((v,k)=>v-base[k]))
 const v=new Float64Array(9)
 let best=Infinity,hit=null
 for(let i=0;i<p.length;i+=9){
  for(let j=0;j<9;j+=3)for(let k=0;k<3;k++)v[j+k]=base[k]+p[i+j]*m[0][k]+p[i+j+1]*m[1][k]+p[i+j+2]*m[2][k]
  const ax=v[3]-v[0],ay=v[4]-v[1],bx=v[6]-v[0],by=v[7]-v[1],den=ax*by-ay*bx
  if(Math.abs(den)<1e-8)continue
  const u=((x-v[0])*by-(y-v[1])*bx)/den,w=((y-v[1])*ax-(x-v[0])*ay)/den
  if(u<0||w<0||u+w>1)continue
  const z=v[2]*(1-u-w)+u*v[5]+w*v[8]
  if(z<best){best=z;hit={index:i/9,point:[0,1,2].map(k=>p[i+k]*(1-u-w)+p[i+3+k]*u+p[i+6+k]*w)}}
 }
 return hit
}
export function tools({q,scene,get,commit,catalog,original}){
 const canvas=q('canvas'),panel=q('#advancedTools'),status=q('#solidStatus'),part=q('#part')
 let mode='',selection=null,start=null,work=null,closed=false
 for(const x of catalog.filter(x=>x.shape||x.imported))part.add(new Option('Каталог · '+x.name,'id'+x.id))
 function sync(){
  panel.hidden=!mode
  for(const el of panel.querySelectorAll('[data-mode]'))el.hidden=el.dataset.mode!==(['round','bevel'].includes(mode)?'edges':mode)
  for(const el of q('.modelTools').querySelectorAll('[data-run]'))el.classList.toggle('active',el.dataset.run===mode)
  q('#offsetBlock').hidden=mode!=='join'&&(mode!=='hole'||!!selection)
  q('[data-run=clear]').hidden=!selection
  q('#pickInfo').textContent=selection?(mode==='hole'?'Точка':'Грань целиком')+' · '+selection.point.map(x=>+x.toFixed(2)).join(', ')+' мм':mode==='hole'?'Точка по центру':['face','round','bevel'].includes(mode)?'Выбери грань на модели':''
  scene.select(selection?.mask)
  q('#edgeSize').parentElement.firstChild.nodeValue=mode==='round'?'Радиус, мм':'Ширина фаски, мм'
  for(let i=0;i<3;i++)q('#shift'+axes[i]).disabled=mode==='hole'&&Number(q('#axis').value)===i
  const key=part.value,external=key==='file'||key.startsWith('id')
  q('#partFile').hidden=key!=='file'
  q('#partDims').hidden=external
  q('#partY').parentElement.hidden=key!=='block'
  q('#partZ').parentElement.hidden=key==='ball'
  q('#partGuide').textContent=(!external&&key!=='block'?'X — диаметр, Z — высота. ':'')+'Положение относительно центра основной детали. Для цельного тела детали должны пересекаться.'
 }
 part.onchange=sync;q('#axis').onchange=sync
 let pending,drag
 const overlay=document.createElement('canvas')
 overlay.className='pullPreview';canvas.after(overlay)
 const hint=q('.meshStage small'),defaultHint=hint.textContent
 function resetDrag(){drag=null;overlay.hidden=true;canvas.classList.remove('pulling')}
 function clear(){
  pending?.cancel();pending=null;resetDrag();selection=null;status.textContent='';sync()
  hint.textContent=mode==='face'?'Потяни грань · Вращай за фон или правой кнопкой':defaultHint
 }
 function preview(){
  if(!drag||!selection?.loops||!drag.moved)return
  const {n,point,loops}=selection
  const a=scene.project(point),b=scene.project(point.map((x,k)=>x+n[k]))
  const ratio=canvas.width/canvas.getBoundingClientRect().width
  const x=(b[0]-a[0])/ratio,y=(b[1]-a[1])/ratio
  const scale=Math.hypot(x,y)
  const d=scale>.4?(drag.dx*x+drag.dy*y)/(scale*scale):-drag.dy/3
  const mm=Math.max(-10000,Math.min(10000,Math.round(d*10)/10))
  drag.mm=mm;q('#distance').value=mm
  overlay.hidden=false;overlay.width=canvas.width;overlay.height=canvas.height
  const ctx=overlay.getContext('2d')
  ctx.lineWidth=2*ratio;ctx.strokeStyle='#006d70';ctx.fillStyle='#0adbc848'
  ctx.beginPath()
  for(const loop of loops){
   for(const [i,pt] of loop.entries()){
    const [px,py]=scene.project(pt)
    ctx[i?'lineTo':'moveTo'](px+x*mm*ratio,py+y*mm*ratio)
   }
   ctx.closePath()
  }
  ctx.fill('evenodd');ctx.stroke()
  ctx.font='bold '+14*ratio+'px system-ui';ctx.textAlign='center'
  ctx.fillStyle='#064e50';ctx.fillRect(overlay.width/2-65*ratio,12*ratio,130*ratio,32*ratio)
  ctx.fillStyle='white';ctx.fillText((mm>0?'+':'')+mm+' мм',overlay.width/2,34*ratio)
 }
 async function choose(hit){
  pending?.cancel()
  const task=pending=job({op:'pick',p:get(),index:hit.index})
  selection=null;scene.select(null);status.textContent='Выбираю грань…'
  try{
   const patch=await task.result
   if(pending!==task)return
   selection={...hit,...patch};status.textContent='';sync();preview()
  }catch(err){if(pending===task){status.textContent=err.message;resetDrag();sync()}}
  finally{if(pending===task)pending=null}
 }
 canvas.oncontextmenu=e=>e.preventDefault()
 canvas.addEventListener('pointerdown',e=>{
  start=null
  if(work||!e.isPrimary||e.button!==0||!['face','hole','round','bevel'].includes(mode))return
  if(get().length>350000*9){status.textContent='Выбор грани доступен до 350 000 треугольников.';return}
  start=[e.clientX,e.clientY]
  if(mode!=='face')return
  const hit=pick(get(),scene,canvas,e)
  if(!hit)return
  e.stopImmediatePropagation();canvas.setPointerCapture(e.pointerId)
  drag={id:e.pointerId};canvas.classList.add('pulling')
  if(selection?.mask[hit.index])selection.point=hit.point
  else choose(hit)
 },true)
 canvas.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return
  drag.dx=e.clientX-start[0];drag.dy=e.clientY-start[1]
  if(Math.hypot(drag.dx,drag.dy)>4)drag.moved=true
  preview()
 })
 canvas.addEventListener('pointerup',async e=>{
  if(drag?.id===e.pointerId){
   const current=drag
   if(pending)await pending.result.catch(()=>{})
   if(current!==drag)return
   const mm=drag.mm
   resetDrag()
   if(mm&&selection&&!work)q('[data-run=apply]').click()
   return
  }
  if(!start||work||!e.isPrimary||Math.hypot(e.clientX-start[0],e.clientY-start[1])>5)return
  const hit=pick(get(),scene,canvas,e)
  if(!hit){clear();return}
  if(mode==='hole'){
   const mask=new Uint8Array(get().length/9);mask[hit.index]=1
   selection={...hit,mask};sync()
  }else if(mode==='round'||mode==='bevel')choose(hit)
 })
 canvas.addEventListener('pointercancel',resetDrag)
 const numberAt=id=>{
  const el=q('#'+id)
  if(el.value===''||!el.validity.valid)throw Error('Проверьте числовые параметры.')
  return Number(el.value)
 }
 async function apply(){
  const p=get()
  if(p.length>350000*9)throw Error('Для операций с телами нужно не более 350 000 треугольников. Просмотр и масштабирование доступны.')
  const opts={op:mode,p}
  if(mode==='round'||mode==='bevel'){
   if(!selection)throw Error('Сначала выберите грань.')
   Object.assign(opts,{index:selection.index,point:selection.point,radius:numberAt('edgeSize'),perimeter:q('#edgeKind').value==='rim',nearest:q('#edgeScope').value==='one'})
  }
  if(mode==='face'||mode==='hole'){
   const axis=Number(q('#axis').value)
   if(!selection&&(mode==='face'||axis===3))throw Error('Сначала нажмите на грань модели.')
   Object.assign(opts,{index:selection?.index,point:selection?.point,axis})
   if(mode==='face')opts.distance=numberAt('distance')
   else Object.assign(opts,{diameter:numberAt('diameter'),depth:numberAt('depth')})
  }
  if(mode==='simplify')opts.tolerance=numberAt('tolerance')
  if(mode==='join'||mode==='hole')opts.offset=axes.map(a=>numberAt('shift'+a))
  if(mode==='join'){
   const key=part.value
   opts.op=q('#joinMode').value
   if(key==='file'){
    const file=q('#partFile').files[0]
    if(!file)throw Error('Выберите вторую модель')
    opts.other=await parseMesh(file)
   }else if(key.startsWith('id')){
    const x=catalog.find(x=>x.id===Number(key.slice(2)))
    const raw=await parseMesh(x.imported?await original(x):new File([stl(build(x))],'model.stl'))
    opts.other=x.imported?transform(raw,bounds(raw).center,x.edit):raw
   }else{
    opts.shape=key
    opts.size=axes.map(a=>numberAt('part'+a))
   }
  }
  if(closed)return
  work=job(opts)
  q('[data-run=stop]').hidden=false
  const output=await work.result
  if(closed)return
  commit(output)
  status.textContent='Треугольников после обработки — '+(output.length/9).toLocaleString('ru-RU')
 }
 q('.modelTools').onclick=async e=>{
  const id=e.target.dataset.run
  if(!id)return
  if(id==='stop'){work?.cancel();return}
  if(id==='clear'){clear();return}
  if(id!=='apply'){mode=id==='back'?'':id;clear();return}
  if(pending||work)return
  const form=q('form')
  const disabled=[...form.querySelectorAll('button,input,select')].filter(el=>!el.disabled&&el.dataset.run!=='stop')
  disabled.forEach(el=>el.disabled=true)
  status.textContent='Обрабатываю геометрию…'
  try{await apply()}catch(err){status.textContent=err.message}
  finally{work=null;disabled.forEach(el=>el.disabled=false);q('[data-run=stop]').hidden=true;sync();q('[data-tool=undo]').disabled=!q('[data-tool=undo]').dataset.ready}
 }
 return {clear,close(){closed=true;pending?.cancel();work?.cancel()}}
}
