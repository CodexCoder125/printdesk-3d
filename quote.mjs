import {fit} from './fit.mjs'
export const steps=['В очереди','Печать','Готов','Выдан']
export const money=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽'
export const duration=n=>(n>=60?Math.floor(n/60)+' ч ':'')+(n%60||!n?' '+n%60+' мин':'')
export const units=t=>t==='SLA'?'мл':'г'
export const dimensions=m=>m.size||[m.mx,m.my,m.mz].map(Number)
export function amount(m){
 return Number(m.grams)||Math.ceil((Number(m.cc)||0)*(m.tech==='SLA'?1:1.24))
}
export function choices(card,items){
 const rows=[]
 for(const s of items){
  if(s.kind!=='stock'||!s.material||s.tech!==card.tech||!(s.left>0))continue
  const max=Math.floor(Number(s.left)/card.grams)
  if(!max)continue
  const candidates=items.filter(p=>p.kind==='printers'&&p.status!=='Обслуживание'&&(!+card.printer||+card.printer===p.id))
   .map(p=>({p,...fit(p,{...card,material:s.material})})).filter(x=>x.rank<2)
   .sort((a,b)=>Number(a.p.status==='Печатает')-Number(b.p.status==='Печатает')||a.rank-b.rank||a.p.id-b.p.id)
  const best=candidates[0]
  if(!best)continue
  const p=best.p,minutes=Math.ceil(+card.minutes||60*card.grams/(+p.speed||15))
  const rate=+s.saleRate||+card.rate
  const unitPrice=+card.fixed||Math.ceil(card.grams*rate+minutes*card.hourly/60)
  rows.push({stock:s.id,material:s.material,color:s.color||'Без цвета',printer:p.id,printerName:p.name,reason:best.reason,minutes,unitPrice,max:Math.min(999,max)})
 }
 return rows
}
export function quote(card,variant,count){
 return {price:Math.round(((+card.fixed?0:+card.setup)+variant.unitPrice*count)*100)/100,minutes:variant.minutes*count,quantity:+(card.grams*count).toFixed(4)}
}
