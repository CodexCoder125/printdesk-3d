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
export async function operate({op,p,other,offset=[0,0,0],size=[40,30,10],shape,inset,axis=2,point,index,diameter,depth,distance,tolerance}){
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
  }else if(op==='face'){
   check(face&&Number.isFinite(distance)&&distance!==0,'Выберите треугольник и задайте ненулевое смещение.')
   const n=unit(normal(face)),[u,v]=basis(n)
   const xy=face.map(pt=>{const rel=pt.map((x,i)=>x-face[0][i]);return [dot(rel,u),dot(rel,v)]})
   const base=face[0].map((x,i)=>x+n[i]*Math.min(0,distance))
   const prism=M.extrude([xy],Math.abs(distance)).transform(frame(n,base))
   result=distance>0?M.union(a,prism):a.subtract(prism)
   check(Math.abs(result.volume()-a.volume())>1e-9,'Не удалось изменить грань. Попробуйте другое смещение.')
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
 try{const out=await operate(data);postMessage({out},[out.buffer])}
 catch(e){postMessage({error:e.code?'Нужна замкнутая сетка без разрывов и пересекающихся рёбер.':e.message})}
}
