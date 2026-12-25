export const stages=['Согласование','Подтверждён','Моделирование','Печать','Сборка заказа','Готов','В доставке','Доставлено, ожидает оплаты','Выполнен','Закрыт','Отменён']
export const used=s=>stages.indexOf(s)>=3&&s!=='Отменён'
export function price(d){
 const n=(k,max=1e7)=>{
  const x=Number(d[k]??0)
  if(!Number.isFinite(x)||x<0||x>max)throw Error('Проверьте поле '+k)
  return x
 }
 const count=n('count',100000), factor=d.scope==='На весь стол'?1:count
 if(!Number.isInteger(count)||!count||!n('life'))throw Error('Укажите количество и ресурс принтера')
 const hours=(n('hours')+n('mins',59)/60)*factor
 const volume=n('grams')*factor*(1+n('waste',100)/100)
 const material=volume*n('rate')/1000+n('extra')*n('extraRate')*factor/1000
 const energy=(hours*n('watts')+n('auxHours')*n('auxW'))*n('power')/1000
 const wear=hours*n('machine')/n('life')+n('auxHours')*n('auxCost')
 const work=(n('minutes')*n('wage')+n('modelTime')*n('modelRate')+n('paintTime')*n('paintRate'))/60
 const pack=n('pack')+n('shipping'), supplies=n('supplies')
 const parts={material,energy,wear,work,pack,supplies}
 const base=Object.entries(parts).reduce((a,[k,v])=>a+(d['base_'+k]==='Нет'?0:v),0)
 const cost=material+energy+wear+work+pack+supplies
 const fee=(n('tax',100)+n('commission',100)+n('acquiring',100))/100
 if(fee>=1)throw Error('Сумма ставок должна быть меньше 100%')
 const target=n('target'),fixed=n('fixed')
 const gross=d.mode==='Цена'?target:d.mode==='Прибыль'?(cost+fixed+target)/(1-fee):(cost+base*target/100)*(1+n('complexity')/100)
 const discount=d.discountType==='₽'?n('discount'):gross*n('discount',100)/100
 const step=n('round')
 const sale=step?Math.ceil((gross-discount)/step)*step:gross-discount
 if(sale<0||sale>1e12||cost>1e12)throw Error('Проверьте сумму и скидку')
 const fees=fixed+sale*fee
 return {...parts,volume,hours,cost,sale,fees,discount,profit:sale-fees-cost}
}
