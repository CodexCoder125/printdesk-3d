export const kinds={FDM:['PLA','PLA+','PLA Silk','PLA Matte','PETG','ABS','ASA','TPU','TPE','PA','PC','PVA','HIPS','PETG-CF','PA-CF','PLA Wood'],SLA:['Стандартная','ABS-like','Гибкая','Водосмываемая','Прочная','Литьевая']}
export const colors={'Белый':'#ffffff','Чёрный':'#181818','Серый':'#868b94','Серебро':'#c5c9cf','Красный':'#d92c33','Оранжевый':'#ff8021','Жёлтый':'#ffdc28','Зелёный':'#209358','Бирюзовый':'#22c7bc','Голубой':'#6ebdfa','Синий':'#244aba','Фиолетовый':'#8641be','Розовый':'#fb8ca9','Бежевый':'#e4c49f','Коричневый':'#81432a','Золото':'#d9aa37','Прозрачный':'#edf5ff'}
export const presets=[
 ['Bambu Lab A1 mini',180,180,180],['Bambu Lab A1',256,256,256],['Creality Ender-3 V3 SE',220,220,250],['Original Prusa MK4S',250,210,220]
]
export const escape=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function materialOptions(tech,value='',extra=[]){
 return '<option value="">Не выбран</option>'+[...new Set([...(kinds[tech]||[]),...extra,value].filter(Boolean))].map(k=>'<option '+(value===k?'selected':'')+'>'+escape(k)+'</option>').join('')
}
export function fit(p,m){
 const limits=[p.bedX,p.bedY,p.bedZ].map(Number),dims=(m.size||[m.mx,m.my,m.mz]).map(Number)
 const notes=[],missing=[],bad=[]
 if(p.tech!==m.tech)bad.push('нужен '+m.tech)
 if(!limits.every(x=>x>0)||dims.length!==3||!dims.every(x=>x>0))missing.push('укажите размеры модели и принтера')
 else{
  const fits=arr=>arr.every((v,i)=>v<=limits[i]+1e-5)
  const [x,y,z]=dims
  if(!fits(dims)){
   if(!m.sliced&&fits([y,x,z]))notes.push('повернуть на столе на 90°')
   else if(!m.sliced&&[[z,y,x],[y,z,x],[x,z,y],[z,x,y]].some(fits))notes.push('переориентировать на другую грань')
   else bad.push('не помещается по осям · область '+limits.join(' × ')+' мм')
  }
 }
 const supported=String(p.supports||'').toUpperCase().split(/[,;]/).map(s=>s.trim()).filter(Boolean)
 if(!m.material)missing.push('выберите материал')
 else if(!supported.length)missing.push('заполните материалы принтера')
 else if(!supported.includes(m.material.toUpperCase()))bad.push('нет '+m.material+' в профиле')
 if(m.sliced){
  if(!m.machine)missing.push('не найден профиль принтера в G-code')
  else if(p.name.toLowerCase()!==m.machine.toLowerCase())missing.push('перенарезать под этот принтер')
 }
 if(p.status&&p.status!=='Свободен')notes.push(p.status)
 return {rank:bad.length?3:missing.length?2:notes.length?1:0,reason:[...bad,...missing,...notes].join(' · ')}
}
export function matchHTML(items,m){
 const printers=items.filter(x=>x.kind==='printers').map(p=>({...fit(p,m),name:p.name})).sort((a,b)=>a.rank-b.rank)
 const stock=items.filter(x=>x.kind==='stock'&&x.tech===m.tech&&x.material===m.material&&+x.left>0)
 const unit=m.tech==='SLA'?' мл':' г'
 return '<div class="match"><b>Подбор принтера</b>'+(printers.map(x=>'<p><strong>'+escape(x.name)+'</strong> · '+['Подходит по профилю','С условием','Нужно проверить','Не подходит'][x.rank]+'<br><small>'+escape(x.reason)+'</small></p>').join('')||'<p>Добавьте оборудование в разделе «Принтеры».</p>')+
 (m.material?'<b>'+escape(m.material)+' на складе</b><p>'+(stock.map(x=>escape(x.color||x.name)+' · '+escape(x.left)+unit+(+m.grams>+x.left?' (мало)':'')).join('<br>')||'Нет остатка')+'</p>':'')+
 '<small>Предварительно по габаритам и материалу. Проверьте поддержки, поля, температуры и профиль в слайсере перед печатью.</small></div>'
}
export function materials(items,tech,selected){
 return materialOptions(tech,selected,items.filter(x=>x.kind==='stock'&&x.tech===tech).map(x=>x.material))
}
export function modelCheck(items,m){
 const d=document.createElement('dialog')
 d.innerHTML='<div class="bar"><h2>'+escape(m.name)+'</h2><button>Закрыть</button></div><label>Материал<select>'+materials(items,m.tech,m.material)+'</select></label><section></section>'
 document.body.append(d)
 const pick=d.querySelector('select')
 pick.onchange=()=>d.querySelector('section').innerHTML=matchHTML(items,{...m,material:pick.value})
 pick.onchange();d.querySelector('button').onclick=()=>d.close();d.onclose=()=>d.remove();d.showModal()
}
