import {escape as esc} from './fit.mjs'
export async function entry(root,brand){
 root.innerHTML='<section class="login card">'+brand+'<div id="entryBox">Загрузка…</div></section>'
 const box=root.querySelector('#entryBox')
 let info
 try{info=await (await fetch('/access')).json()}catch{box.textContent='Перезапустите локальный сервер и обновите страницу.';return}
 const doc=(title,text)=>'<details><summary>'+title+'</summary><p>'+esc(text)+'</p></details>'
 function show(mode){
  const reg=mode==='register',ext=mode==='external',login=mode==='login'
  box.innerHTML=`<h2>${login?'Вход в мастерскую':reg?'Новая мастерская':'Вход и регистрация'}</h2>
   <form id="${login?'login':'newAccount'}">
   ${ext?'':`<label>Логин<input required name="name" autocomplete="username" pattern="[a-zA-Z0-9_.\\-]{3,32}" title="3–32 символа, латиница, цифры, точка, дефис или подчёркивание"></label>
   <label>Пароль<input required type="password" maxlength="256" name="password" autocomplete="${reg?'new':'current'}-password"></label>`}
   ${reg?'<label>Повторите пароль<input required type="password" name="repeat" autocomplete="new-password"></label><small>От 12 символов. В новой мастерской будет пустой каталог.</small>':''}
   ${login?'<button class="primary">Войти</button>':`
   <p>${esc(info.mode)}<br>${esc(info.name)} ${esc(info.contact)}</p>
   ${doc('Пользовательское соглашение',info.terms)}
   <label class="agree"><input type="checkbox" name="terms" required>Принимаю пользовательское соглашение</label>
   ${doc('Политика обработки данных',info.policy)}
   ${doc('Согласие на обработку данных',info.consent)}
   <label class="agree"><input type="checkbox" name="privacy" required>Даю отдельное согласие на обработку персональных данных</label>
   ${reg?'<button class="primary">Создать мастерскую</button>':info.providers.map(([key,label])=>'<button name="provider" value="'+key+'">'+esc(label)+'</button>').join('')+
   (info.sms?'<hr><label>Телефон<input name="phone" type="tel" placeholder="+7 9…" autocomplete="tel"></label><button name="send">Получить SMS</button><div hidden id="otp"><label>Код из SMS<input name="code" inputmode="numeric" autocomplete="one-time-code"></label><button name="verify">Подтвердить код</button></div>':'')}`}</form>
   <p role="alert"></p>
   <div class="row"><button type="button" id="switch">${login?'Создать мастерскую':'Вернуться ко входу'}</button>
   ${!ext&&(info.sms||info.providers.length)?'<button type="button" id="more">Другие способы входа</button>':''}</div>`
  const form=box.querySelector('form'),msg=box.querySelector('[role=alert]')
  box.querySelector('#switch').onclick=()=>show(login?'register':'login')
  if(box.querySelector('#more'))box.querySelector('#more').onclick=()=>show('external')
  if(info.remote){box.querySelector('#switch').remove();msg.textContent='Войдите под логином клиента, выданным мастерской.'}
  if(login){
   if(location.hash==='#auth-error')msg.textContent='Вход не подтверждён. Повторите попытку.'
   return
  }
  form.onsubmit=async e=>{
   e.preventDefault();e.stopPropagation()
   const f=form.elements,button=e.submitter
   if(!button)return
   const body={terms:f.terms.checked,privacy:f.privacy.checked,version:info.version}
   if(reg)Object.assign(body,{action:'register',name:f.name.value,password:f.password.value,repeat:f.repeat.value})
   else if(button.name==='provider')Object.assign(body,{action:'oauth',provider:button.value})
   else Object.assign(body,{action:'sms',phone:f.phone.value,...(button.name==='verify'?{code:f.code.value}:{})})
   button.disabled=true;msg.textContent='Подождите…'
   try{
    const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    const data=await r.json()
    if(!r.ok)throw Error(data.error)
    if(data.sent){box.querySelector('#otp').hidden=false;msg.textContent='Код действует 5 минут.'}
    else location.assign(data.redirect||'/')
   }catch(err){msg.textContent=err.message}
   finally{button.disabled=false}
  }
 }
 show('login')
}
