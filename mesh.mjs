const maxFaces=1500000
const fail=msg=>{throw Error(msg)}
const decode=bytes=>new TextDecoder().decode(bytes)
export function bounds(p){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
 if(!p.length||p.length%9||p.length>maxFaces*9)fail('Нужна сетка от 1 до 1 500 000 треугольников')
 for(let i=0;i<p.length;i++){
  const k=i%3,x=p[i]
  if(!Number.isFinite(x)||Math.abs(x)>1e8)fail('Некорректные координаты')
  if(x<lo[k])lo[k]=x
  if(x>hi[k])hi[k]=x
 }
 const size=hi.map((x,k)=>x-lo[k])
 if(size.filter(x=>x>1e-7).length<2)fail('Нет объёмной или плоской поверхности')
 return {lo,hi,size,center:lo.map((x,k)=>(hi[k]+x)/2)}
}
export function readSTL(buffer){
 const v=new DataView(buffer),n=v.byteLength>=84?v.getUint32(80,true):0
 if(n&&84+50*n<=buffer.byteLength&&(84+50*n===buffer.byteLength||!/^solid\s/i.test(decode(buffer.slice(0,8))))){
  if(n>maxFaces)fail('Слишком много треугольников')
  const out=new Float32Array(n*9)
  for(let i=0;i<n;i++)for(let j=0;j<9;j++)out[i*9+j]=v.getFloat32(96+i*50+j*4,true)
  bounds(out);return out
 }
 const text=decode(buffer)
 if(!/^\s*solid\b/i.test(text)||!/\bendsolid\b/i.test(text))fail('Файл не похож на STL')
 const count=text.match(/\bendfacet\b/gi)?.length||0
 if(!count||count>maxFaces)fail('Проверьте количество граней STL')
 const out=new Float32Array(count*9)
 let i=0
 for(const m of text.matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi)){
  out[i++]=Number(m[1]);out[i++]=Number(m[2]);out[i++]=Number(m[3])
 }
 if(i!==out.length)fail('Неполная сетка STL')
 bounds(out);return out
}
function norm(s,base=''){
 const path=s.startsWith('/')?s:base.slice(0,base.lastIndexOf('/')+1)+s
 const parts=[]
 for(const p of decodeURIComponent(path).replaceAll('\\','/').split('/')){
  if(!p||p==='.')continue
  if(p==='..')parts.pop()
  else parts.push(p.toLowerCase())
 }
 return parts.join('/')
}
function archive(buffer){
 const v=new DataView(buffer),files=new Map()
 let end=buffer.byteLength-22
 while(end>=Math.max(0,buffer.byteLength-65557)&&v.getUint32(end,true)!==0x06054b50)end--
 if(end<Math.max(0,buffer.byteLength-65557))fail('Повреждён архив 3MF')
 let i=v.getUint32(end+16,true),total=0
 for(let j=0;j<v.getUint16(end+10,true);j++){
  if(v.getUint32(i,true)!==0x02014b50)fail('Некорректный каталог 3MF')
  const len=v.getUint16(i+28,true),name=norm(decode(buffer.slice(i+46,i+46+len)))
  const at=v.getUint32(i+42,true),method=v.getUint16(i+10,true),size=v.getUint32(i+20,true),full=v.getUint32(i+24,true)
  if(name.endsWith('.model')||name==='_rels/.rels')files.set(name,async()=>{
   if(![0,8].includes(method)||v.getUint32(at,true)!==0x04034b50)fail('Неподдерживаемое сжатие 3MF')
   if((total+=full)>120*1024*1024)fail('Распакованные данные 3MF превышают 120 МБ')
   const start=at+30+v.getUint16(at+26,true)+v.getUint16(at+28,true)
   if(start+size>buffer.byteLength)fail('Неполный архив 3MF')
   const raw=buffer.slice(start,start+size)
   if(method===0){if(size!==full)fail('Неверный размер записи');return decode(raw)}
   const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
   const out=new Uint8Array(full)
   let offset=0
   try{
    for(;;){
     const {done,value}=await reader.read()
     if(done)break
     if(offset+value.length>full)fail('Превышен размер записи 3MF')
     out.set(value,offset);offset+=value.length
    }
   }finally{await reader.cancel()}
   if(offset!==full)fail('Неполная запись 3MF')
   return decode(out)
  })
  i+=46+len+v.getUint16(i+30,true)+v.getUint16(i+32,true)
 }
 return files
}
function xml(text){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))fail('Внешние описания XML не поддерживаются')
 const doc=new DOMParser().parseFromString(text,'application/xml')
 if(doc.getElementsByTagName('parsererror').length)fail('Ошибка XML в 3MF')
 return doc.documentElement
}
const children=(node,name)=>Array.from(node?.children||[]).filter(c=>c.localName===name)
const attr=(n,key)=>n.getAttribute(key)
const number=(n,key)=>{
 const x=attr(n,key)
 if(!x?.trim()||!Number.isFinite(+x))fail('Ошибка координат 3MF')
 return +x
}
export async function read3MF(buffer){
 const files=archive(buffer),docs=new Map()
 let main='3d/3dmodel.model'
 if(files.has('_rels/.rels')){
  const rel=children(xml(await files.get('_rels/.rels')()),'Relationship').find(r=>attr(r,'Type')?.endsWith('/3dmodel'))
  if(rel)main=norm(attr(rel,'Target'))
 }
 if(!files.has(main))main=[...files.keys()].find(k=>k.endsWith('.model'))
 async function load(path){
  if(docs.has(path))return docs.get(path)
  if(!files.has(path))fail('В 3MF нет геометрии. Нужен проект с 3D-моделью, а не только G-code.')
  const root=xml(await files.get(path)())
  const unit=({micron:.001,millimeter:1,centimeter:10,meter:1000,inch:25.4,foot:304.8})[attr(root,'unit')||'millimeter']
  if(!Number.isFinite(unit))fail('Неизвестная единица измерения')
  const objects=new Map(children(children(root,'resources')[0],'object').map(o=>[attr(o,'id'),o]))
  const doc={unit,objects,items:children(children(root,'build')[0],'item')}
  docs.set(path,doc);return doc
 }
 const parts=[]
 let count=0,visits=0
 async function visit(path,item,chain){
  if(chain.length>32||++visits>10000)fail('Слишком сложная сборка 3MF')
  const parent=await load(path)
  const target=Array.from(item.attributes).find(a=>a.localName==='path')?.value
  if(target)path=norm(target,path)
  const doc=await load(path),obj=doc.objects.get(attr(item,'objectid'))
  if(!obj)fail('Не найден компонент 3MF')
  const tr=attr(item,'transform')?.trim().split(/\s+/).map(Number)||[1,0,0,0,1,0,0,0,1,0,0,0]
  if(tr.length!==12||!tr.every(Number.isFinite))fail('Неверное преобразование 3MF')
  for(let k=9;k<12;k++)tr[k]*=parent.unit
  const transforms=[tr,...chain]
  const mesh=children(obj,'mesh')[0]
  if(mesh){
   const verts=children(children(mesh,'vertices')[0],'vertex'),faces=children(children(mesh,'triangles')[0],'triangle')
   if((count+=faces.length)>maxFaces)fail('Больше 1 500 000 граней')
   const coords=verts.map(v=>{
    let [x,y,z]=['x','y','z'].map(k=>number(v,k)*doc.unit)
    for(const m of transforms)[x,y,z]=[0,1,2].map(k=>m[k]*x+m[3+k]*y+m[6+k]*z+m[9+k])
    return [x,y,z]
   })
   const part=new Float32Array(9*faces.length)
   let i=0
   for(const f of faces)for(const key of ['v1','v2','v3']){
    const vertex=coords[number(f,key)]
    if(!vertex)fail('Повреждена грань 3MF')
    part.set(vertex,i);i+=3
   }
   parts.push(part)
  }
  for(const sub of children(children(obj,'components')[0],'component'))await visit(path,sub,transforms)
 }
 const doc=await load(main)
 for(const item of doc.items)await visit(main,item,[])
 if(!count)fail('В 3MF нет треугольников для печати')
 const out=new Float32Array(count*9)
 let pos=0
 for(const part of parts){out.set(part,pos);pos+=part.length}
 bounds(out);return out
}
export async function parseMesh(file){
 if(file.size>80*1024*1024)fail('Максимальный размер файла — 80 МБ')
 const data=await file.arrayBuffer()
 if(/\.stl$/i.test(file.name))return readSTL(data)
 if(/\.3mf$/i.test(file.name))return read3MF(data)
 fail('Выберите STL или 3MF')
}
export function transform(p,center,values){
 const [sx,sy,sz,rx,ry,rz]=values
 const [a,b,c]=[rx,ry,rz].map(v=>v*Math.PI/180)
 const A=Math.sin(a),B=Math.sin(b),C=Math.sin(c),u=Math.cos(a),v=Math.cos(b),w=Math.cos(c)
 const out=new Float32Array(p.length)
 for(let i=0;i<p.length;i+=3){
  const x=(p[i]-center[0])*sx,y=(p[i+1]-center[1])*sy,z=(p[i+2]-center[2])*sz
  const y1=y*u-z*A,z1=y*A+z*u,x2=x*v+z1*B
  const j=sx*sy*sz<0?(i%9===3?i+3:i%9===6?i-3:i):i
  out[j]=x2*w-y1*C;out[j+1]=x2*C+y1*w;out[j+2]=z1*v-x*B
 }
 const box=bounds(out)
 for(let i=2;i<out.length;i+=3)out[i]-=box.lo[2]
 return out
}
export function binarySTL(p){
 const data=new ArrayBuffer(84+50*p.length/9),v=new DataView(data)
 v.setUint32(80,p.length/9,true)
 for(let i=0,t=84;i<p.length;i+=9,t+=50){
  const a=p[i+3]-p[i],b=p[i+4]-p[i+1],c=p[i+5]-p[i+2],d=p[i+6]-p[i],e=p[i+7]-p[i+1],f=p[i+8]-p[i+2]
  const x=b*f-c*e,y=c*d-a*f,z=a*e-b*d,len=Math.hypot(x,y,z)||1
  v.setFloat32(t,x/len,true);v.setFloat32(t+4,y/len,true);v.setFloat32(t+8,z/len,true)
  for(let j=0;j<9;j++)v.setFloat32(t+12+4*j,p[i+j],true)
 }
 return data
}
