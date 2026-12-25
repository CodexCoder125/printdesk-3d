import {bounds} from './mesh.mjs'
import {viewer} from './viewer.mjs'
export function display(canvas){
 const gl=canvas.getContext('webgl2',{antialias:true,alpha:true})
 if(!gl){
  const fallback=viewer(canvas)
  let shift
  return {...fallback,project(pt){const v=fallback.project(pt.map((x,i)=>x-shift[i]));return v&&[v[0],v[1],-v[2]]},set(p){
   const {center,size}=bounds(p),triangles=[]
   shift=[center[0],center[1],center[2]-size[2]/2]
   let radius=0
   for(let i=0;i<p.length;i+=9){
    const face=[]
    for(let j=i;j<i+9;j+=3){
     const x=p[j]-center[0],y=p[j+1]-center[1]
     radius=Math.max(radius,Math.hypot(x,y))
     face.push([x,y,p[j+2]-center[2]+size[2]/2])
    }
    triangles.push(face)
   }
   fallback.set({radius,height:size[2],triangles})
  }}
 }
 const program=gl.createProgram()
 function shader(type,text){
  const sh=gl.createShader(type);gl.shaderSource(sh,text);gl.compileShader(sh)
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error('Ошибка 3D-предпросмотра')
  gl.attachShader(program,sh);gl.deleteShader(sh)
 }
 shader(gl.VERTEX_SHADER,`#version 300 es
 in vec3 position;
 uniform vec3 middle;
 uniform vec4 axes;
 uniform vec3 scale;
 out vec3 pos;
 in float marked; flat out float face;
 void main(){
  face=marked;
  vec3 p=position-middle;
  float x=p.x*axes.x-p.y*axes.y,y=p.x*axes.y+p.y*axes.x;
  pos=vec3(x,y*axes.w+p.z*axes.z,y*axes.z-p.z*axes.w);
  gl_Position=vec4(pos*scale,1.);
 }`)
 shader(gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float;
 in vec3 pos;
 flat in float face;
 out vec4 color;
 void main(){
  vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
  float diffuse=max(0.,dot(n,normalize(vec3(-.5,.75,.65))));
  float rim=pow(1.-abs(n.z),3.);
  if(face>.5){color=vec4(.03,.72,.69,1.);return;}
  color=vec4(vec3(.63,.22,.055)+diffuse*vec3(.42,.36,.16)+rim*.10,1.);
 }`)
 gl.linkProgram(program);gl.useProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Ошибка инициализации 3D')
 const buffer=gl.createBuffer(),loc=k=>gl.getUniformLocation(program,k),a=gl.getAttribLocation(program,'position')
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,3,gl.FLOAT,false,0,0)
 gl.enable(gl.DEPTH_TEST);gl.clearColor(0,0,0,0)
 const marks=gl.createBuffer(),attr=gl.getAttribLocation(program,'marked')
 let selected,mid
 function select(mask){
  if(selected===mask)return
  selected=mask
  if(mask){
   const flags=new Uint8Array(count)
   for(let i=0;i<mask.length;i++)if(mask[i])flags.fill(1,i*3,i*3+3)
   gl.bindBuffer(gl.ARRAY_BUFFER,marks);gl.bufferData(gl.ARRAY_BUFFER,flags,gl.DYNAMIC_DRAW)
   gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,1,gl.UNSIGNED_BYTE,false,0,0)
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  }else gl.disableVertexAttribArray(attr)
  request()
 }
 let yaw=.6,pitch=.45,zoom=1,r=1,count=0,frame,previous
 const pointers=new Map()
 function draw(){
  const pixel=Math.min(devicePixelRatio,2),w=Math.round(canvas.clientWidth*pixel),h=Math.round(canvas.clientHeight*pixel)
  if(!w||!h)return
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  const k=.85*zoom*Math.min(w,h)/r
  gl.uniform3f(loc('scale'),k/w,k/h,.9/r)
  gl.uniform4f(loc('axes'),Math.cos(yaw),Math.sin(yaw),Math.cos(pitch),Math.sin(pitch))

  gl.drawArrays(gl.TRIANGLES,0,count)
 }
 function request(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
 const observer=new ResizeObserver(request);observer.observe(canvas)
 function magnify(factor){zoom=Math.max(.12,Math.min(25,zoom*factor));request()}
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);previous=null}
 canvas.onlostpointercapture=e=>{pointers.delete(e.pointerId);previous=null}
 canvas.onpointermove=e=>{
  const old=pointers.get(e.pointerId)
  if(!old)return
  pointers.set(e.pointerId,[e.clientX,e.clientY])
  if(pointers.size===2){
   const [a,b]=pointers.values(),distance=Math.hypot(a[0]-b[0],a[1]-b[1])
   if(previous&&distance)magnify(distance/previous)
   previous=distance
  }else{
   yaw+=(e.clientX-old[0])*.012;pitch+=(e.clientY-old[1])*.012;request()
  }
 }
 canvas.onwheel=e=>{e.preventDefault();magnify(e.deltaY<0?1.15:1/1.15)}
 return {magnify,select,project(pt){
  const [x,y,z]=pt.map((a,i)=>a-mid[i]),u=x*Math.cos(yaw)-y*Math.sin(yaw),v=x*Math.sin(yaw)+y*Math.cos(yaw)
  const w=canvas.width,h=canvas.height,k=.425*zoom*Math.min(w,h)/r
  return [w/2+k*u,h/2-k*(v*Math.sin(pitch)+z*Math.cos(pitch)),v*Math.cos(pitch)-z*Math.sin(pitch)]
 },reset(){zoom=1;yaw=.6;pitch=.45;request()},set(p){
  const {center}=bounds(p)
  mid=center
  let radius=0
  for(let i=0;i<p.length;i+=3)radius=Math.max(radius,(p[i]-center[0])**2+(p[i+1]-center[1])**2+(p[i+2]-center[2])**2)
  r=Math.sqrt(radius);count=p.length/3
  gl.uniform3fv(loc('middle'),center);gl.bufferData(gl.ARRAY_BUFFER,p,gl.STATIC_DRAW);request()
 },close(){observer.disconnect();cancelAnimationFrame(frame);gl.deleteBuffer(marks);gl.deleteBuffer(buffer);gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext()}}
}
