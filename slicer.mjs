const decoder=new TextDecoder()
export function parseGcode(text){
 const weight=text.match(/(?:total\s+)?filament used \[g\]\s*[:=]\s*([\d., ]+)/i)?.[1]
 const duration=text.match(/(?:estimated printing time|model printing time)[^=\r\n:]*[=:]([^\r\n;]+)/i)?.[1]||''
 const seconds=Number(text.match(/;\s*TIME:(\d+)/i)?.[1])||[...duration.matchAll(/(\d+)\s*([dhms])/gi)].reduce((a,m)=>a+Number(m[1])*({d:86400,h:3600,m:60,s:1}[m[2].toLowerCase()]),0)
 const extra={}
 const value=k=>text.match(new RegExp('^;\\s*'+k+'\\s*[:=]\\s*([^;\\r\\n]+)','mi'))?.[1].trim()
 const dims=['X','Y','Z'].map(a=>Number(value('MAX'+a))-Number(value('MIN'+a)))
 if(dims.every(x=>x>0))extra.size=dims.map(x=>+x.toFixed(4))
 const material=value('filament_type'),machine=value('printer_model')
 if(material)extra.material=material
 if(machine)extra.machine=machine
 return {...extra,grams:weight?.split(',').reduce((a,x)=>a+Number(x),0),hours:seconds/3600}
}
export async function sliced(file){
 if(!file.name.toLowerCase().endsWith('.3mf'))return parseGcode(await file.slice(0,150000).text()+'\n'+await file.slice(-150000).text())
 const start=Math.max(0,file.size-65557)
 const tail=new DataView(await file.slice(start).arrayBuffer())
 let end=tail.byteLength-22
 while(end>=0&&tail.getUint32(end,true)!==0x06054b50)end--
 if(end<0)throw Error('Повреждённый архив')
 const offset=tail.getUint32(end+16,true),size=tail.getUint32(end+12,true)
 if(size>8e6||offset+size>file.size)throw Error('Архив слишком большой')
 const dir=new DataView(await file.slice(offset,offset+size).arrayBuffer())
 const plates=[]
 for(let i=0;i+46<=size&&dir.getUint32(i,true)===0x02014b50;){
  const len=dir.getUint16(i+28,true)
  const name=decoder.decode(new Uint8Array(dir.buffer,i+46,len))
  if(/\.gcode$/i.test(name))plates.push({p:dir.getUint32(i+42,true),length:dir.getUint32(i+20,true),method:dir.getUint16(i+10,true)})
  i+=46+len+dir.getUint16(i+30,true)+dir.getUint16(i+32,true)
 }
 if(plates.length!==1)throw Error('Нужен нарезанный 3MF с одним столом и встроенным G-code')
 const {p,length,method}=plates[0]
 const header=new DataView(await file.slice(p,p+30).arrayBuffer())
 if(header.getUint32(0,true)!==0x04034b50||![0,8].includes(method))throw Error('Формат сжатия не поддерживается')
 const pos=p+30+header.getUint16(26,true)+header.getUint16(28,true)
 const stream=file.slice(pos,pos+length).stream()
 const reader=(method===8?stream.pipeThrough(new DecompressionStream('deflate-raw')):stream).getReader()
 let first='',last='',bytes=0
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   bytes+=value.length
   if(bytes>256e6)throw Error('G-code превышает 256 МБ')
   const text=decoder.decode(value)
   if(first.length<150000)first+=text
   last=(last+text).slice(-150000)
  }
 }finally{await reader.cancel()}
 return parseGcode(first+'\n'+last)
}
