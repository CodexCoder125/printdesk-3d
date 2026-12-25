import init from './manifold.mjs'
import {bounds} from './mesh.mjs'
import {normal,cross,dot} from './geometry.mjs'
function check(ok,msg){if(!ok)throw Error(msg)}
const unit=v=>{const r=Math.hypot(...v);check(r>1e-9,'Вырожденная грань. Выберите другую.');return v.map(n=>n/r)}
function basis(n){
 const x=unit(cross(Math.abs(n[2])<.95?[0,0,1]:[0,1,0],n))
 return [x,cross(n,x),n]
}
function frame(n,point){return [...basis(n).flatMap(v=>[...v,0]),...point,1]}
// Find the connected patch, keeping separate parts in the same plane independent.
export function patch(p,index){
 const tri=i=>[0,3,6].map(j=>Array.from(p.subarray(i*9+j,i*9+j+3)))
 const seed=tri(index),origin=seed[0],n=unit(normal(seed))
 const eps=Math.max(1e-6,...bounds(p).size.map(x=>x*2e-7))
 const edges=new Map(),ids=new Map(),vertices=[],refs=new Uint32Array(p.length/3)
 const step=j=>j%3===2?j-2:j+1
 const key=j=>refs[j]*(refs.length+1)+refs[step(j)]
 const reverse=j=>refs[step(j)]*(refs.length+1)+refs[j]
 for(let i=0;i<p.length;i+=9){
  let ok=true
  for(let j=i;j<i+9;j+=3){
   if(Math.abs((p[j]-origin[0])*n[0]+(p[j+1]-origin[1])*n[1]+(p[j+2]-origin[2])*n[2])>eps){ok=false;break}
  }
  if(!ok||dot(normal(tri(i/9)),n)<.999999)continue
  for(let j=i;j<i+9;j+=3){
   const name=p[j]+','+p[j+1]+','+p[j+2]
   if(!ids.has(name)){ids.set(name,vertices.length);vertices.push([p[j],p[j+1],p[j+2]])}
   refs[j/3]=ids.get(name)
  }
  for(let j=i/3;j<i/3+3;j++)edges.set(key(j),i/9)
 }
 const mask=new Uint8Array(p.length/9),queue=[index],rim=new Map()
 mask[index]=1
 for(const i of queue)for(let j=i*3;j<i*3+3;j++){
  const other=edges.get(reverse(j))
  if(other===undefined)rim.set(refs[j],refs[step(j)])
  else if(!mask[other]){mask[other]=1;queue.push(other)}
 }
 const loops=[]
 for(const first of rim.keys()){
  const loop=[]
  let v=first
  do{
   check(rim.has(v),'Контур грани разорван. Проверьте сетку.')
   loop.push(vertices[v])
   const next=rim.get(v);rim.delete(v);v=next
  }while(v!==first)
  loops.push(loop)
 }
 check(loops.length,'Не удалось найти контур грани.')
 return {mask,loops,n,origin}
}

function edgeTool(M,paths,span,r,round,perimeter,nearest,hit){
 const sub=(a,b)=>a.map((x,i)=>x-b[i])
 const add=(a,b,k)=>a.map((x,i)=>x+b[i]*k)
 const det=(a,b)=>a[0]*b[1]-a[1]*b[0]
 const area=l=>l.reduce((s,a,i)=>s+det(a,l[(i+1)%l.length]),0)
 const outer=paths.filter(l=>area(l)>0)
 check(outer.length===1,'Выберите грань с одним внешним контуром.')
 const ring=outer[0].filter((b,i,l)=>{
  const a=l[(i+l.length-1)%l.length],c=l[(i+1)%l.length]
  return Math.abs(det(unit(sub(b,a)),unit(sub(c,b))))>1e-5
 })
 check(ring.length>=3&&ring.length<=256,'Для обработки выберите простой контур до 256 углов.')
 const corners=ring.map((b,i)=>{
  const a=ring[(i+ring.length-1)%ring.length],c=ring[(i+1)%ring.length]
  const left=unit(sub(a,b)),right=unit(sub(c,b))
  check(det(right,left)>0,'Для скругления и фаски нужен выпуклый внешний контур.')
  const half=Math.acos(Math.min(1,Math.max(-1,left[0]*right[0]+left[1]*right[1])))/2
  const len=Math.hypot(...sub(c,b)),along=Math.max(0,Math.min(len,sub(hit,b).reduce((s,x,k)=>s+x*right[k],0)))
  return {b,left,right,len,half,d:Math.hypot(...sub(hit,perimeter?add(b,right,along):b))}
 })
 const best=corners.reduce((a,b)=>a.d<b.d?a:b)
 const active=c=>!nearest||c===best
 const inset=c=>active(c)?(round||perimeter?r/Math.tan(c.half):r):0
 const cutters=[]
 for(const [i,c] of corners.entries()){
  const {b,left,right,len,half}=c
  check(inset(c)+inset(corners[(i+1)%corners.length])<len-1e-6,'Слишком большой размер для этой грани. Уменьшите его.')
  if(!active(c))continue
  if(perimeter){
   // Local axes point inward, up and along the edge.
   const [x,y]=right
   const profile=[[-r,-r]]
   for(let k=0;k<=(round?12:1);k++){
    const t=round?k*Math.PI/24:k*Math.PI/2
    profile.push([r*(1-Math.cos(t)),r*(Math.sin(t)-1)])
   }
   profile.push([r,r],[-r,r])
   const tool=M.extrude([profile],span*2).transform([-y,x,0,0,0,0,1,0,x,y,0,0,b[0]-span*x,b[1]-span*y,0,1])
   cutters.push(tool)
  }else{
   const start=add(b,left,inset(c)),end=add(b,right,inset(c))
   const wedge=[b,end]
   if(round){
    const center=add(b,unit(add(left,right,1)),r/Math.sin(half))
    const angle=Math.atan2(end[1]-center[1],end[0]-center[0])
    for(let k=1;k<12;k++){
     const t=angle-(Math.PI-2*half)*k/12
     wedge.push(add(center,[Math.cos(t),Math.sin(t)],r))
    }
   }
   wedge.push(start)
   cutters.push(M.extrude([wedge],span).translate([0,0,-span]))
  }
 }
 const region=M.extrude(paths,span).translate([0,0,-span])
 return region.intersect(M.union(cutters))
}

export async function operate({op,p,other,offset=[0,0,0],size=[40,30,10],shape,inset,axis=2,point,index,diameter,depth,distance,tolerance,radius,perimeter,nearest}){
 if(op==='pick')return patch(p,index)
 const lib=await init()
 lib.setup()
 const {Manifold:M,Mesh}=lib
 function solid(data){
  check(data?.length>0&&data.length<=9*350000,'Для этой операции допустимо до 350 000 граней на деталь.')
  const ids=new Uint32Array(data.length/3)
  for(let i=0;i<ids.length;i++)ids[i]=i
  const mesh=new Mesh({numProp:3,vertProperties:data,triVerts:ids})
  const obj=new M(mesh.merge())
  check(obj.volume()>1e-9,'Нужна замкнутая модель с нормалями наружу.')
  return obj
 }
 function primitive(){
  check(size.every(x=>Number.isFinite(x)&&x>0&&x<=10000),'Проверьте размеры заготовки.')
  if(shape==='washer'||shape==='plate'){
   const [x,y,h]=size
   check(diameter>0&&diameter<x,'Диаметр отверстия должен быть меньше ширины.')
   const tool=M.cylinder(h+2,diameter/2,diameter/2,48,true)
   if(shape==='washer')return M.cylinder(h,x/2,x/2,64,true).subtract(tool)
   check(inset>diameter/2&&2*inset+diameter<Math.min(x,y),'Измените отступ или уменьшите диаметр, чтобы отверстия не касались края и друг друга.')
   let plate=M.cube(size,true)
   for(const a of [-1,1])for(const b of [-1,1])plate=plate.subtract(tool.translate([a*(x/2-inset),b*(y/2-inset),0]))
   return plate
  }
  if(shape==='ball')return M.sphere(size[0]/2,40)
  if(shape==='cylinder')return M.cylinder(size[2],size[0]/2,size[0]/2,64,true)
  if(shape==='cone')return M.cylinder(size[2],size[0]/2,0,64,true)
  if(shape==='hex')return M.cylinder(size[2],size[0]/2,size[0]/2,6,true)
  return M.cube(size,true)
 }
 let result
 if(op==='new')result=primitive()
 else{
  const a=solid(p),box=bounds(p),span=Math.hypot(...box.size)*2+2
  const face=Number.isInteger(index)?[0,3,6].map(j=>Array.from(p.subarray(index*9+j,index*9+j+3))):null
  if(op==='hole'){
   check(diameter>0&&diameter<1e5&&depth>=0&&depth<1e5,'Проверьте диаметр и глубину.')
   const n=axis===3?unit(normal(face)):[0,1,2].map(i=>+(i===axis))
   const at=point?point.slice():box.center.map((v,k)=>v+offset[k])
   if(!point)at[axis]=box.hi[axis]
   const height=depth?depth+.01:span
   const origin=at.map((v,k)=>v-n[k]*(depth?depth-.005:0))
   const tool=M.cylinder(height,diameter/2,diameter/2,64,!depth).transform(frame(n,origin))
   result=a.subtract(tool)
   check(result.volume()<a.volume()-1e-8,'Отверстие вне модели. Выберите точку на поверхности.')
  }else if(['face','round','bevel'].includes(op)){
   check(face,'Выберите грань.')
   const {n,loops,origin}=patch(p,index),[u,v]=basis(n)
   const xy=pt=>{const rel=pt.map((x,i)=>x-origin[i]);return [dot(rel,u),dot(rel,v)]}
   const paths=loops.map(loop=>loop.map(xy))
   if(op==='face'){
    check(Number.isFinite(distance)&&distance!==0,'Задайте ненулевое смещение.')
    const base=origin.map((x,i)=>x+n[i]*Math.min(0,distance))
    const prism=M.extrude(paths,Math.abs(distance)).transform(frame(n,base))
    result=distance>0?M.union(a,prism):a.subtract(prism)
   }else{
    check(radius>0&&radius<span,'Проверьте размер обработки.')
    const cutter=edgeTool(M,paths,span,radius,op==='round',perimeter,nearest,xy(point||origin))
    result=a.subtract(cutter.transform(frame(n,origin)))
   }
   check(Math.abs(result.volume()-a.volume())>1e-9,'Не удалось изменить грань. Попробуйте другой размер.')
  }else if(op==='simplify'){
   check(tolerance>0&&tolerance<=10,'Допуск от 0,001 до 10 мм.')
   result=a.simplify(tolerance)
  }else{
   let b
   if(other){
    const center=bounds(other).center
    b=solid(other).translate(center.map(x=>-x))
   }else b=primitive()
   b=b.translate(box.center.map((x,i)=>x+offset[i]))
   result=op==='cut'?a.subtract(b):M.union(a,b)
   check(Math.abs(result.volume()-a.volume())>1e-8,op==='cut'?'Нет пересечения с моделью.':'Вторая деталь полностью внутри первой. Измените смещение.')
  }
 }
 check(!result.isEmpty()&&result.volume()>0,'Операция удалит всю модель. Уменьшите размер инструмента.')
 check(result.numTri()<=350000,'Слишком много треугольников в результате.')
 const mesh=result.getMesh(),out=new Float32Array(mesh.triVerts.length*3)
 for(let i=0;i<mesh.triVerts.length;i++){
  const j=mesh.triVerts[i]*mesh.numProp
  out[3*i]=mesh.vertProperties[j];out[3*i+1]=mesh.vertProperties[j+1];out[3*i+2]=mesh.vertProperties[j+2]
 }
 const {center,lo}=bounds(out)
 for(let i=0;i<out.length;i+=3){out[i]-=center[0];out[i+1]-=center[1];out[i+2]-=lo[2]}
 return out
}
if(typeof self!=='undefined'&&typeof document==='undefined')self.onmessage=async({data})=>{
 try{const out=await operate(data);postMessage({out},[out.mask?.buffer??out.buffer])}
 catch(e){postMessage({error:e.code?'Нужна замкнутая сетка без разрывов и пересекающихся рёбер.':e.message})}
}
