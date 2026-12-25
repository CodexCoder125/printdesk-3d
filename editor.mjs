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
export async function openEditor({file,item={},save,download}){
 const dialog=document.createElement('dialog')
 dialog.className='meshDialog'
 dialog.innerHTML='<p role="status">Открываю геометрию…</p>'
 document.body.append(dialog);dialog.showModal()
 let scene,dirty=false,saving=false
 const protect=e=>{if(dirty){e.preventDefault();e.returnValue=true}}
 window.addEventListener('beforeunload',protect)
 dialog.onclose=()=>{scene?.close();dialog.remove();window.removeEventListener('beforeunload',protect)}
 dialog.oncancel=e=>{if(saving||dirty&&!confirm('Закрыть без сохранения изменений?'))e.preventDefault()}
 try{
  file=file||await original(item)
  const source=await parseMesh(file)
  if(!dialog.open)return
  const box=bounds(source),isNew=!item.id,filename=file.name,format=filename.split('.').pop().toUpperCase()
  let edit=[...(item.edit||identity)],output,undo=[]
  const tool=(id,label,cl='')=>`<button type="button" data-tool="${id}" class="${cl}">${label}</button>`
  dialog.innerHTML=`<div class="bar"><div><small>КАТАЛОГ　/　${text(format)}</small><h2>Редактор 3D-модели</h2></div>${tool('exit','Закрыть ×')}</div>
  <form class="meshLayout"><div class="meshLeft"><div class="meshStage"><canvas aria-label="Просмотр модели"></canvas><div class="meshControls">${tool('plus','＋')}${tool('minus','−')}${tool('view','Сбросить вид')}</div>
  <small>Перетащи для вращения · Колесо или два пальца для масштаба</small></div>
  <div class="line"><span>Габариты после поворота</span><strong id="dimensions"></strong></div>
  <div class="line"><span>Треугольники</span><strong>${(source.length/9).toLocaleString('ru-RU')}</strong></div>
  <div class="row">${tool('export','↓ Скачать изменённый STL')}${tool('original','↓ Исходный '+text(format))}</div>
  <p><small>Исходная геометрия сохраняется отдельно. При экспорте в STL все части объединяются в один файл без цвета и настроек слайсера.</small></p></div>
  <section><label>Название модели<input name="title" required maxlength="160" value="${text(item.name??filename.replace(/\.[^.]+$/,''))}"></label>
  <div class="row">${tool('undo','↶ Отменить')}${tool('reset','Вернуть исходную форму')}</div>
  <h3>Размеры до поворота, мм</h3>
  <div class="meshAxes">${axes.map((a,i)=>`<label>${a}<input data-dim="${i}" type="number" step="any" min="0.00001" ${box.size[i]?'required':'disabled'}></label>`).join('')}</div>
  <label class="meshCheck"><input type="checkbox" name="linked" checked> Сохранять пропорции</label>
  <h3>Поворот модели, °</h3>
  <div class="meshAxes">${axes.map((a,i)=>`<label>${a}<input data-rot="${i}" type="number" step="any" required min="-3600" max="3600"></label>`).join('')}</div>
  <h3>Отражение</h3><div class="meshAxes">${axes.map(a=>tool(a,'↔ '+a)).join('')}</div>
  <hr><div class="meshAxes"><label>Тип<select name="tech"><option>FDM</option><option ${item.tech==='SLA'?'selected':''}>SLA</option></select></label><label>Часы<input name="hours" type="number" step="any" min="0" value="${text(item.hours||0)}"></label><label>Г / мл<input name="grams" type="number" step="any" min="0" value="${text(item.grams||0)}"></label></div>
  <label>Группа<input name="group" maxlength="120" value="${text(item.group)}"></label>
  <label>Примечания<input name="note" maxlength="500" value="${text(item.note)}"></label>
  <div role="alert" id="meshError"></div>
  <div class="row meshSave"><button class="primary" type="submit">${isNew?'Добавить в каталог':'Сохранить изменения'}</button>${isNew?'':'<button type="submit" value="copy">Сохранить копию</button>'}</div>
  </section></form>`
  const q=k=>dialog.querySelector(k),form=q('form'),f=form.elements
  scene=display(q('canvas'))
  function draw(){
   output=transform(source,box.center,edit)
   scene.set(output)
   q('#dimensions').textContent=bounds(output).size.map(fmt).join(' × ')+' мм'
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
    edit=next;undo.push(old);draw();dirty=true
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
   if(a==='reset')apply(identity.slice())
   if(a==='undo'&&undo.length){edit=undo.pop();draw()}
   if(axes.includes(a)){const next=edit.slice();next[axes.indexOf(a)]*=-1;apply(next)}
   if(a==='original')download(file,filename)
   if(a==='export'&&form.reportValidity())download(binarySTL(output),(f.title.value.trim()||'model')+'-edited.stl')
  }
  form.onsubmit=async e=>{
   e.preventDefault()
   if(saving)return
   const copy=e.submitter?.value==='copy'
   const data={name:f.title.value.trim()+(copy?' — копия':''),group:f.group.value,tech:f.tech.value,filename,edit,faces:source.length/9,size:bounds(output).size.map(fmt),note:f.note.value,grams:f.grams.value,hours:f.hours.value}
   saving=true
   q('#meshError').textContent='Сохранение…'
   try{
    await save(data,isNew?file:null,item.id,copy)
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
