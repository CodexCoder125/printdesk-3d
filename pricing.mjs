export const stages=['Согласование','Оценка','Ожидает оплаты','В очереди','Печать','Постобработка','Контроль','Готов','Передан','Закрыт','Отменён']
export function price(d){
 const n=(k,max=1e7)=>{
  const x=Number(d[k])
  if(!Number.isFinite(x)||x<0||x>max)throw Error('Проверьте поле '+k)
  return x
 }
 const count=n('count',100000), hours=n('hours',100000),life=n('life')
 if(!Number.isInteger(count)||!count||!life)throw Error('Укажите количество и ресурс принтера')
 const material=n('grams')*n('rate')/1000*count
 const energy=hours*n('watts')/1000*n('power')*count
 const wear=hours*n('machine')/life*count
 const work=n('minutes')/60*n('wage')
 const cost=material+energy+wear+work+n('pack')+n('shipping')
 const fee=(n('tax',100)+n('commission',100))/100
 if(fee>=1)throw Error('Сумма ставок должна быть меньше 100%')
 const target=n('target')
 const sale=d.mode==='Цена'?target:d.mode==='Прибыль'?(cost+target)/(1-fee):cost*(1+target/100)
 if(sale>1e12||cost>1e12)throw Error('Слишком большой заказ')
 return {material,energy,wear,work,cost,sale,fees:sale*fee,profit:sale*(1-fee)-cost}
}
