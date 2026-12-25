export async function persist(state,data,file,id,copy){
 let response
 if(file){
  const meta=new TextEncoder().encode(JSON.stringify({rev:state.rev,data}))
  const prefix=new Uint8Array(4)
  new DataView(prefix.buffer).setUint32(0,meta.length,true)
  response=await fetch('/mesh/upload',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:new Blob([prefix,meta,file])})
 }else response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'mesh',data,source:id,id:copy?0:id,rev:state.rev})})
 const result=await response.json()
 if(!response.ok)throw Error(result.error||'Не удалось сохранить модель. Проверьте вход в мастерскую.')
 return result
}
import {tools,controls,job} from './tools.mjs'
export function starter(open){
 const d=document.createElement('dialog')
 d.className='startShape'
 d.innerHTML=`<div class="bar"><h2>Новая заготовка</h2><button type="button">Закрыть</button></div>
 <form><label>Форма<select name="shape"><option value="block">Брусок</option><option value="plate">Монтажная пластина · 4 отверстия</option><option value="washer">Шайба</option><option value="cylinder">Цилиндр</option><option value="ball">Шар</option><option value="cone">Конус</option><option value="hex">Шестигранник</option></select></label>
 <div class="meshAxes"><label><span>Ширина, мм</span><input name="x" type="number" value="60" min=".1" max="10000" step="any" required></label><label>Глубина, мм<input name="y" type="number" value="40" min=".1" max="10000" step="any" required></label><label>Высота, мм<input name="z" type="number" value="12" min=".1" max="10000" step="any" required></label></div>
 <label hidden>Диаметр отверстия, мм<input name="bore" type="number" min=".1" max="9999" step="any" value="6"></label><label hidden>Отступ центра отверстия от края, мм<input name="inset" type="number" min=".1" max="9999" step="any" value="8"></label><p></p><button class="primary">Открыть в редакторе</button></form>`
 document.body.append(d)
 const f=d.querySelector('form'),v=f.elements
 let pending
 d.onclose=()=>{pending?.cancel();d.remove()}
 d.querySelector('button').onclick=()=>d.close()
 v.shape.onchange=()=>{
  const flat=['block','plate'].includes(v.shape.value)
  v.bore.parentElement.hidden=!['plate','washer'].includes(v.shape.value)
  v.inset.parentElement.hidden=v.shape.value!=='plate'
  d.querySelector('span').textContent=flat?'Ширина, мм':'Диаметр, мм'
  v.y.parentElement.hidden=!flat
  v.z.parentElement.hidden=v.shape.value==='ball'
 }
 f.onsubmit=async e=>{
  e.preventDefault()
  if(pending)return
  d.querySelector('p').textContent='Создаю модель…'
  try{
   const name=v.shape.selectedOptions[0].text
   pending=job({op:'new',shape:v.shape.value,diameter:+v.bore.value,inset:+v.inset.value,size:[+v.x.value,+v.y.value,+v.z.value]})
   const p=await pending.result
   d.close();open(new File([binarySTL(p)],name+'.stl'))
  }catch(e){d.querySelector('p').textContent=e.message}finally{pending=null}
 }
 d.showModal()
}
import {parseMesh,bounds,transform,binarySTL} from './mesh.mjs'
import {display} from './render3d.mjs'
const text=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const identity=[1,1,1,0,0,0],axes=['X','Y','Z']
const fmt=v=>Number(v.toFixed(4))
export async function original(item){
 const res=await fetch('/mesh/'+item.id)
 if(!res.ok)throw Error('Не удалось прочитать исходник. Обновите страницу и войдите заново.')
 return new File([await res.blob()],item.filename)
}
import {matchHTML,materials} from './fit.mjs'
export async function openEditor({items=[],file,item={},save,download,catalog=[]}){
 const dialog=document.createElement('dialog')
 dialog.className='meshDialog'
 dialog.innerHTML='<p role="status">Открываю геометрию…</p>'
 document.body.append(dialog);dialog.showModal()
 let scene,ops,dirty=false,saving=false
 const protect=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
 window.addEventListener('beforeunload',protect)
 dialog.onclose=()=>{ops?.close();scene?.close();dialog.remove();window.removeEventListener('beforeunload',protect)}
 dialog.oncancel=e=>{if(saving||dirty&&!confirm('Закрыть без сохранения изменений?'))e.preventDefault()}
 try{
  file=file||await original(item)
  const initial=await parseMesh(file)
  let source=initial
  if(!dialog.open)return
  let box=bounds(source)
  const isNew=!item.id,filename=file.name,format=filename.split('.').pop().toUpperCase()
  let edit=[...(item.edit||identity)],output,undo=[]
  const tool=(id,label,cl='')=>`<button type="button" data-tool="${id}" class="${cl}">${label}</button>`
  dialog.innerHTML=`<div class="bar"><div><small>КАТАЛОГ　/　${text(format)}</small><h2>Редактор 3D-модели</h2></div>${tool('exit','Закрыть ×')}</div>
  <form class="meshLayout"><div class="meshLeft"><div class="meshStage"><canvas aria-label="Просмотр модели"></canvas><div class="meshControls">${tool('plus','＋')}${tool('minus','−')}${tool('view','Сбросить вид')}</div>
  <small>Перетащи для вращения · Колесо или два пальца для масштаба</small></div>
  <div class="line"><span>Габариты после поворота</span><strong id="dimensions"></strong></div>
  <div class="line"><span>Треугольники</span><strong id="faceCount">${(source.length/9).toLocaleString('ru-RU')}</strong></div>
  <div class="row">${tool('export','↓ Скачать изменённый STL')}${tool('original','↓ Исходный '+text(format))}</div>
  <p><small>Исходная геометрия сохраняется отдельно. При экспорте в STL все части объединяются в один файл без цвета и настроек слайсера.</small></p></div>
  <section><label>Название модели<input name="title" required maxlength="160" value="${text(item.name??filename.replace(/\.[^.]+$/,''))}"></label>
  <div class="row">${tool('undo','↶ Отменить')}${tool('reset','Вернуть исходную форму')}</div>
  ${controls}
  <h3>Размеры до поворота, мм</h3>
  <div class="meshAxes">${axes.map((a,i)=>`<label>${a}<input data-dim="${i}" type="number" step="any" min="0.00001" ${box.size[i]?'required':'disabled'}></label>`).join('')}</div>
  <label class="meshCheck"><input type="checkbox" name="linked" checked> Сохранять пропорции</label>
  <h3>Поворот модели, °</h3>
  <div class="meshAxes">${axes.map((a,i)=>`<label>${a}<input data-rot="${i}" type="number" step="any" required min="-3600" max="3600"></label>`).join('')}</div>
  <h3>Отражение</h3><div class="meshAxes">${axes.map(a=>tool(a,'↔ '+a)).join('')}</div>
  <hr><div class="meshAxes"><label>Тип<select name="tech"><option>FDM</option><option ${item.tech==='SLA'?'selected':''}>SLA</option></select></label><label>Часы<input name="hours" type="number" step="any" min="0" value="${text(item.hours||0)}"></label><label>Г / мл<input name="grams" type="number" step="any" min="0" value="${text(item.grams||0)}"></label></div>
  <label>Материал<select name="material"></select></label><div id="match"></div>
  <label>Группа<input name="group" maxlength="120" value="${text(item.group)}"></label>
  <label>Примечания<input name="note" maxlength="500" value="${text(item.note)}"></label>
  <div role="alert" id="meshError"></div>
  <div class="row meshSave"><button class="primary" type="submit">${isNew?'Добавить в каталог':'Сохранить изменения'}</button>${isNew?'':'<button type="submit" value="copy">Сохранить копию</button>'}</div>
  </section></form>`
  const q=k=>dialog.querySelector(k),form=q('form'),f=form.elements
  scene=display(q('canvas'))
  let dims
  const checkFit=()=>q('#match').innerHTML=matchHTML(items,{size:dims,tech:f.tech.value,material:f.material.value,grams:f.grams.value})
  f.material.innerHTML=materials(items,f.tech.value,item.material)
  f.tech.onchange=()=>{f.material.innerHTML=materials(items,f.tech.value,'');checkFit()}
  f.material.onchange=f.grams.oninput=checkFit
  function snapshot(){return {source,edit}}
  function remember(){
   undo.push(snapshot())
   while(undo.length>16||undo.length>1&&[...new Set(undo.map(x=>x.source))].reduce((n,p)=>n+p.byteLength,0)>48000000)undo.shift()
  }
  function replace(p,values=identity.slice()){
   source=p;box=bounds(p);edit=values;dirty=true
   draw()
  }
  ops=tools({q,scene,get:()=>output,catalog,original,commit:p=>{remember();replace(p)}})
  function draw(){
   output=transform(source,box.center,edit)
   scene.set(output)
   ops.clear()
   q('#faceCount').textContent=(output.length/9).toLocaleString('ru-RU')
   q('button[type=submit]').textContent=source!==initial&&!isNew?'Сохранить как новую модель':isNew?'Добавить в каталог':'Сохранить изменения'
   if(q('button[value=copy]'))q('button[value=copy]').hidden=source!==initial
   q('[data-tool=undo]').dataset.ready=undo.length?'yes':''
   dims=bounds(output).size;checkFit()
   q('#dimensions').textContent=dims.map(fmt).join(' × ')+' мм'
   for(let i=0;i<3;i++){
    q('[data-dim="'+i+'"]').value=Number((Math.abs(edit[i])*box.size[i]).toPrecision(8))
    q('[data-rot="'+i+'"]').value=edit[i+3]
    q('[data-tool="'+axes[i]+'"]').classList.toggle('active',edit[i]<0)
   }
   q('[data-tool=undo]').disabled=!undo.length
   q('#meshError').textContent=''
  }
  function apply(next){
   const old=edit
   try{
    if(!next.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=10000&&(i>=3||Math.abs(v)>=.00001)))throw Error('Недопустимый масштаб')
    remember();edit=next;draw();dirty=true
   }catch(e){if(edit!==old)undo.pop();edit=old;draw();q('#meshError').textContent=e.message}
  }
  draw()
  form.oninput=e=>{if(e.target.name!=='linked')dirty=true}
  form.onchange=({target:t})=>{
   if(!t.validity.valid)return
   const next=edit.slice()
   if(t.hasAttribute('data-dim')){
    const i=Number(t.dataset.dim),ratio=Number(t.value)/(box.size[i]*Math.abs(edit[i]))
    for(let k=0;k<3;k++)if(f.linked.checked||k===i)next[k]*=ratio
   }else if(t.hasAttribute('data-rot'))next[Number(t.dataset.rot)+3]=Number(t.value)
   else return
   apply(next)
  }
  dialog.onclick=e=>{
   const a=e.target.closest('button')?.dataset.tool
   if(!a||saving)return
   if(a==='exit'&&(!dirty||confirm('Закрыть без сохранения изменений?')))dialog.close()
   if(a==='view')scene.reset()
   if(a==='plus'||a==='minus')scene.magnify(a==='plus'?1.2:1/1.2)
   if(a==='reset'){remember();replace(initial)}
   if(a==='undo'&&undo.length){const last=undo.pop();replace(last.source,last.edit)}
   if(axes.includes(a)){const next=edit.slice();next[axes.indexOf(a)]*=-1;apply(next)}
   if(a==='original')download(file,filename)
   if(a==='export'&&form.reportValidity())download(binarySTL(output),(f.title.value.trim()||'model')+'-edited.stl')
  }
  form.onsubmit=async e=>{
   e.preventDefault()
   if(saving)return
   const copy=e.submitter?.value==='copy'
   let volume=0
   for(let i=0;i<output.length;i+=9){
    const a=output[i],b=output[i+1],c=output[i+2],x=output[i+3],y=output[i+4],z=output[i+5],u=output[i+6],v=output[i+7],w=output[i+8]
    volume+=a*(y*w-z*v)+b*(z*u-x*w)+c*(x*v-y*u)
   }
   const data={cc:Math.abs(volume)/6000,name:f.title.value.trim()+(copy?' — копия':''),group:f.group.value,material:f.material.value,tech:f.tech.value,filename,edit,faces:source.length/9,size:bounds(output).size.map(fmt),note:f.note.value,grams:f.grams.value,hours:f.hours.value}
   saving=true
   q('#meshError').textContent='Сохранение…'
   try{
    if(source!==initial){
     const filename=data.name.slice(0,140)+'-edited.stl'
     const changed=new File([binarySTL(output)],filename)
     await save({...data,name:data.name.slice(0,140)+(isNew?'':' — правка'),edit:identity,filename},changed,null,false)
    }else await save(data,isNew?file:null,item.id,copy)
    dirty=false;dialog.close()
   }catch(e){q('#meshError').textContent=e.message}finally{saving=false}
  }
 }catch(e){
  if(!dialog.open)return
  dialog.innerHTML='<h2>Не удалось открыть модель</h2><p></p><button type="button">Закрыть</button>'
  dialog.querySelector('p').textContent=e.message
  dialog.querySelector('button').onclick=()=>dialog.close()
 }
}
