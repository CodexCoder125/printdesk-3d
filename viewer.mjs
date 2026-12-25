import {normal} from './geometry.mjs'
export function viewer(canvas){
 let projectPoint,selected=-1
 let yaw=.45,pitch=.4,zoom=1,mesh,drag,frame
 const ctx=canvas.getContext('2d')
 const request=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
 function draw(){
  const scale=Math.min(2,window.devicePixelRatio||1)
  const w=canvas.width=canvas.clientWidth*scale,h=canvas.height=canvas.clientHeight*scale
  if(!mesh||!w||!h)return
  const sn=Math.sin(yaw),cs=Math.cos(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch)
  const unit=.77*zoom*Math.min(w/(mesh.radius*2),h/(mesh.height*cp+2*mesh.radius*Math.abs(sp)))
  const point=([x,y,z])=>{
   const u=x*cs-y*sn,v=y*cs+x*sn,k=z-mesh.height/2
   return [w/2+unit*u,h/2-unit*(v*sp+k*cp),k*sp-v*cp]
  }
  projectPoint=point
  const vertices=new Map(),faces=[]
  function project(p){if(!vertices.has(p))vertices.set(p,point(p));return vertices.get(p)}
  let idx=-1
  for(const tri of mesh.triangles){
   idx++
   const a=project(tri[0]),b=project(tri[1]),c=project(tri[2])
   if((b[0]-a[0])*(c[1]-a[1])>=(b[1]-a[1])*(c[0]-a[0]))continue
   const [x,y,z]=normal(tri)
   const light=Math.max(0,-.46*(x*cs-y*sn)-.58*(y*cs+x*sn)+.68*z)
   const tone=Math.round(31+light*34+Math.max(0,y*cs+x*sn)*12)
   faces.push([a,b,c,a[2]+b[2]+c[2],selected?.[idx]?-1:tone])
  }
  faces.sort((a,b)=>a[3]-b[3])
  ctx.lineWidth=.65;ctx.lineJoin='round'
  for(const [a,b,c,,tone] of faces){
   ctx.fillStyle=ctx.strokeStyle=tone<0?'#16b8b1':'hsl(22 91% '+tone+'%)'
   ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(c[0],c[1]);ctx.closePath();ctx.fill();ctx.stroke()
  }
 }
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]}
 canvas.onpointermove=e=>{
  if(!drag)return
  yaw+=(e.clientX-drag[0])*.012
  pitch=Math.max(-1.55,Math.min(1.55,pitch+(e.clientY-drag[1])*.01))
  drag=[e.clientX,e.clientY];request()
 }
 canvas.onlostpointercapture=()=>drag=null
 const magnify=k=>{zoom=Math.min(4,Math.max(.4,zoom*k));request()}
 canvas.onwheel=e=>{e.preventDefault();magnify(e.deltaY<0?1.12:1/1.12)}
 const observer=new ResizeObserver(request)
 observer.observe(canvas)
 return {project(p){return projectPoint?.(p)},select(i){selected=i;request()},set(m){mesh=m;request()},magnify,reset(){yaw=.45;pitch=.4;zoom=1;request()},close(){observer.disconnect();cancelAnimationFrame(frame)}}
}
