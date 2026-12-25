export const shapes={vase:'Ваза',pot:'Кашпо',tube:'Втулка',tray:'Коробка',block:'Брусок',solid:'Цилиндр',polygon:'Многогранник',custom:'Свой профиль'}
export const initial={shape:'vase',width:86,depth:86,height:128,wall:2,base:3,twist:42,ribs:16,relief:3,sides:6,density:1.24,profile:'32, 40, 43, 38, 27, 21, 24'}
export function build(data){
 const d={...initial,...data},kind=d.shape
 if(!Object.hasOwn(shapes,kind))throw Error('Неизвестная форма')
 function num(k,min,max,integer=false){
  const v=Number(d[k])
  if(!Number.isFinite(v)||v<min||v>max||integer&&!Number.isInteger(v))throw Error('Проверьте параметры модели')
  return v
 }
 const W=num('width',1,1000),H=num('height',1,1000),D=num('depth',1,1000)
 const box=['tray','block'].includes(kind),cup=['tray','pot','vase','custom'].includes(kind)
 const hole=cup||kind==='tube',t=hole?num('wall',0.1,500):0,b=cup?num('base',0.1,500):0
 const fluted=['vase','pot','custom'].includes(kind)
 const ribs=fluted?num('ribs',0,48,true):0,relief=ribs?num('relief',0,50):0
 const twist=ribs?num('twist',-180,180)*Math.PI/180:0
 const N=box?4:kind==='polygon'?num('sides',3,64,true):Math.max(96,ribs*8)
 let profile=kind==='vase'?[.73,.84,.96,1,.96,.84,.68,.54,.47,.48,.56].map(r=>r*W/2):kind==='pot'?[.74*W/2,W/2]:[W/2,W/2]
 if(kind==='custom'){
  profile=String(d.profile).split(',').map(Number)
  if(profile.length<2||profile.length>24||profile.some(v=>!Number.isFinite(v)||v<1||v>500))throw Error('Введите от 2 до 24 радиусов от 1 до 500 мм через запятую')
 }
 if(b>=H||Math.min(...profile,box?D/2:Infinity)<=t+relief)throw Error('Уменьшите стенку, рельеф или толщину дна')
 const triangles=[]
 function ring(z,inset){
  const h=z/H,p=h*(profile.length-1),j=Math.min(profile.length-2,Math.floor(p))
  const r=profile[j]+(profile[j+1]-profile[j])*(p-j)-inset
  if(box)return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>[x*r,y*(D/2-inset),z])
  return Array.from({length:N},(_,i)=>{
   const a=Math.PI*2*i/N,rad=r+relief*Math.cos(ribs*(a-twist*h))
   return [rad*Math.cos(a),rad*Math.sin(a),z]
  })
 }
 function join(a,c){
  for(let i=0;i<N;i++){
   const j=(i+1)%N
   triangles.push([a[i],a[j],c[j]],[a[i],c[j],c[i]])
  }
 }
 function cap(r,up){
  const center=[0,0,r[0][2]]
  for(let i=0;i<N;i++){
   const a=r[i],c=r[(i+1)%N]
   triangles.push(up?[center,a,c]:[center,c,a])
  }
 }
 const steps=Math.max(1,Math.ceil(Math.abs(twist)*ribs*1.4)),levels=new Set([0,H,b])
 for(let i=1;i<steps;i++)levels.add(H*i/steps)
 for(let i=1;i<profile.length-1;i++)levels.add(H*i/(profile.length-1))
 const z=[...levels].sort((a,c)=>a-c).filter((v,i,a)=>!i||v-a[i-1]>1e-8)
 const outer=z.map(v=>ring(v,0))
 for(let i=1;i<outer.length;i++)join(outer[i-1],outer[i])
 if(kind!=='tube')cap(outer[0],false)
 if(hole){
  const inner=z.filter(v=>v>=b-1e-8).map(v=>ring(v,t))
  join(outer.at(-1),inner.at(-1))
  for(let i=1;i<inner.length;i++)join(inner[i],inner[i-1])
  if(cup)cap(inner[0],true)
  else join(inner[0],outer[0])
 }else cap(outer.at(-1),true)
 let volume=0,radius=0
 for(const [a,c,e] of triangles){
  volume+=dot(a,cross(c,e))/6
  radius=Math.max(radius,Math.hypot(a[0],a[1]))
 }
 return {triangles,volume:volume/1000,grams:volume*num('density',0.01,25)/1000,height:H,radius}
}
export function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}
export function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
export function normal([a,b,c]){
 const v=cross(b.map((x,i)=>x-a[i]),c.map((x,i)=>x-a[i])),len=Math.hypot(...v)
 return v.map(x=>x/(len||1))
}
export function stl(model){
 const out=new ArrayBuffer(84+50*model.triangles.length),view=new DataView(out)
 view.setUint32(80,model.triangles.length,true)
 let pos=84
 for(const face of model.triangles){
  for(const point of [normal(face),...face])for(const x of point){view.setFloat32(pos,x,true);pos+=4}
  pos+=2
 }
 return out
}
