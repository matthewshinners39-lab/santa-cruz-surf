// The realistic view: USGS aerial photos draped over laser-surveyed heights, with moving water and a sky set by the real sun.
// World units are Web Mercator metres from ORIGIN: x east, y up, z south. UP turns true metres of height into the same units.
import * as T from './three.js?v=0dad5972';
import {makeOcean} from './ocean.js?v=0dad5972';
import {plant,ledges,houses,lighthouse} from './trees.js?v=0dad5972';
const $=id=>document.getElementById(id),TOWN=window.TOWN,ID=window.PAGE.beach,DATA=window.REAL.data;
const ORIGIN=[-13582000,4435500],COAST=[80000,45000],UP=1/Math.cos(TOWN.lat*Math.PI/180),R2=Math.PI/180;
const merc=(lon,lat)=>[lon*20037508.342789244/180-ORIGIN[0],-(Math.log(Math.tan(Math.PI/4+lat*R2/2))*6378137-ORIGIN[1])];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),lerp=(a,b,f)=>a+(b-a)*f,smooth=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
const calm=matchMedia('(prefers-reduced-motion: reduce)'),small=Math.min(innerWidth,innerHeight)<600;
// Camera for each beach: how far out, how high the look-down angle is, and nudges in metres (right, inland) and degrees
const SHOT=window.REAL.shots;

const cv=$('gl'),hero=cv.parentElement;
let gl;try{gl=new T.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'high-performance'})}catch(e){document.body.classList.add('no3d');throw e}
const RATIO=Math.min(devicePixelRatio||1,small?1.5:1.75);gl.setPixelRatio(RATIO);gl.toneMapping=T.ACESFilmicToneMapping;
gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFSoftShadowMap;gl.shadowMap.autoUpdate=false;
const scene=new T.Scene(),cam=new T.PerspectiveCamera(36,1,5,2e5),ANI=gl.capabilities.getMaxAnisotropy();

/* ---------- light and sky ---------- */
const C=h=>new T.Color(h);
// sun height in degrees, then: top of sky, horizon, glow near the sun, sunlight and its strength, sky light and its strength
const KEYS=[[-14,'#070d1e','#1b2a47','#1b2a47','#a9c0ee',1.25,'#5672a8',1.7],[-7,'#122650','#5a6a90','#a8736a','#a9c0ee',.8,'#6480b4',1.6],[-1.5,'#25477e','#c3a49a','#f39a62','#ffa069',.9,'#8299c4',1.4],
 [4,'#2f62a0','#dcc3aa','#ffbd7c','#ffb679',2.9,'#93aad0',1.2],[14,'#2f74bd','#c3d6e4','#fff0d2','#ffe2bd',3.5,'#a9c0dc',1.35],[35,'#2a70bf','#bcd6e8','#ffffff','#fff3e2',3.9,'#b3cbe4',1.45]].map(k=>k.map((v,i)=>typeof v==='string'?C(v):v));
const U={uSun:{value:new T.Vector3(0,1,0)},uTop:{value:C('#2a70bf')},uHor:{value:C('#bcd6e8')},uGlow:{value:C('#fff')},uCloud:{value:.2},uNight:{value:0},uTime:{value:0},uHaze:{value:1},uMap:{value:ID?0:1},uDisc:{value:1},uFade:{value:ID?1:0}};
const SKY=`uniform vec3 uSun,uTop,uHor,uGlow;uniform float uCloud,uNight,uHaze,uMap,uTime,uDisc,uFade;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.;a*=.5;}return s;}
vec3 skyCol(vec3 d){float y=max(d.y,0.);vec3 c=mix(uHor,uTop,pow(smoothstep(0.,.62,y),.62));vec2 a=normalize(d.xz+1e-5),b=normalize(uSun.xz+1e-5);float az=pow(max(dot(a,b)*.5+.5,0.),5.);
 c=mix(c,uGlow,az*exp(-y*6.)*.75);c+=uGlow*pow(max(dot(d,uSun),0.),90.)*.35*(1.-uNight);float g=dot(c,vec3(.3,.6,.1));return mix(c,vec3(g)*vec3(.93,.97,1.02),smoothstep(.45,1.,uCloud)*.6);}
vec3 haze(vec3 c,vec3 to,float far){float f=1.-exp(-to_len(to)/far*uHaze);vec3 d=normalize(to);d.y=.015;return mix(c,skyCol(normalize(d)),f*(1.-uMap));}`.replace('vec3 haze','float to_len(vec3 v){return length(v);}\nvec3 haze');
const NEARSKY=SKY.replace(/vec3 haze\([\s\S]*$/,'uniform sampler2D uSky;vec3 haze(vec3 c,vec3 to,float far){float f=1.-exp(-length(to)/far*uHaze);vec3 d=normalize(vec3(to.x,.012*length(to),to.z));return mix(c,textureLod(uSky,vec2(atan(d.x,-d.z)/6.2831853+.5,sqrt(max(d.y,0.))*.985+.006),4.).rgb,f);}');
// pale mudstone in beds, cracked and stained, dark and weedy at the foot. rgb, and height for the light to catch
const ROCK=`uniform sampler2D uFoam;uniform float uTp;vec4 rockCol(vec3 w,vec3 N,float ysea){float ym=w.y/${UP.toFixed(3)},wx=smoothstep(.35,.65,abs(N.x)/(abs(N.x)+abs(N.z)+1e-4)),bed=ym+vn(w.xz*.03)*2.6+vn(w.xz*.16)*.5;
 #define RK(f,y) mix(vn(vec2(w.x*(f)+7.,y)),vn(vec2(w.z*(f)+3.,y)),wx)
 float b1=RK(.02,bed*.95),b2=RK(.06,bed*3.1+4.),b3=RK(.1,bed*8.),cr=RK(.17,ym*.05),cr2=RK(.8,ym*.6),g1=RK(2.3,ym*2.6),g2=RK(6.1,ym*7.),lump=RK(.075,ym*.13);
 float h=b1*.45+b2*.4+b3*.16+smoothstep(.15,.5,cr)*.8+cr2*.3+g1*.15+g2*.06+lump*.7;vec3 k=mix(vec3(.2,.17,.13),vec3(.47,.4,.3),b1*.5+b2*.28+lump*.28);k=mix(k,vec3(.37,.265,.155),smoothstep(.5,.85,RK(.04,bed*.4+9.))*.5);
 k*=mix(.42,1.,smoothstep(.12,.4,cr))*mix(.72,1.12,cr2)*mix(.74,1.2,g1*.6+g2*.4)*mix(1.,.62,smoothstep(.68,.8,b3)*.7);k=mix(k,k*1.18+.03,smoothstep(.7,.95,N.y));
 float wet=smoothstep(2.3+lump*2.4,.5,ysea);k=mix(k,mix(vec3(.05,.048,.038),vec3(.055,.062,.03),g1)*(.6+.9*cr2),wet*.92);return vec4(k,h);}`;
const sky=new T.Mesh(new T.SphereGeometry(1,48,24),new T.ShaderMaterial({uniforms:U,side:T.BackSide,depthWrite:false,depthTest:false,vertexShader:`varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`,
 fragmentShader:`varying vec3 d;${SKY}void main(){vec3 v=normalize(d);vec3 c=skyCol(v);
 if(v.y>0.){vec2 q=v.xz/(v.y+.16)*1.15+uTime*.0012;float n=fbm(q*1.3+fbm(q*.8)*.9);float k=smoothstep(.78-uCloud*.52,1.02-uCloud*.42,n)*smoothstep(.0,.13,v.y);
  vec3 lit=mix(uHor*1.06+uGlow*.1,uTop*.9+uHor*.18,smoothstep(.5,1.,n)*(.35+uCloud*.5));c=mix(c,lit,k*.82);
  vec2 s=vec2(atan(v.x,v.z)*160.,asin(v.y)*200.);vec2 id=floor(s);float st=step(.988,h21(id))*smoothstep(.32,.0,length(fract(s)-.5));c+=st*uNight*(1.-k)*smoothstep(.02,.3,v.y)*.9;
  c+=uGlow*smoothstep(.99990,.99996,dot(v,uSun))*8.*(1.-k)*uDisc;}
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`}));sky.renderOrder=-9;sky.frustumCulled=false;scene.add(sky);
const sun=new T.DirectionalLight('#fff',3),amb=new T.HemisphereLight('#fff','#6b6257',1);scene.add(sun,sun.target,amb);
sun.castShadow=true;sun.shadow.mapSize.set(small?2048:4096,small?2048:4096);sun.shadow.bias=-.0006;sun.shadow.normalBias=1.5;

/* ---------- loading ---------- */
const tl=new T.TextureLoader();
// one dropped connection should not cost the whole view
async function again(f){for(let i=1;;i++)try{return await f()}catch(e){if(i>3)throw e;await new Promise(d=>setTimeout(d,500*i))}}
// photos: AVIF, or JPEG where the browser cannot read AVIF
const V='?v='+(window.REAL.v||'');
const photo=n=>{const go=x=>tl.loadAsync(DATA+n+x+V);return go('.avif').catch(()=>again(()=>go('.jpg'))).then(t=>{t.colorSpace=T.SRGBColorSpace;t.anisotropy=ANI;t.wrapS=t.wrapT=T.ClampToEdgeWrapping;return t})};
// heights: packed by tools/pack.py, which explains the layout
async function packed(n){const b=await again(async()=>{const r=await fetch(DATA+n+'.bin'+V);if(!r.ok)throw new Error(n+' '+r.status);return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()});
 const L=new DataView(b).getUint32(0,true),m=JSON.parse(new TextDecoder().decode(new Uint8Array(b,4,L)));let o=4+L;m.parts=m.parts.map(z=>{const u=new Uint8Array(b,o,z);o+=z;return u});return m}
// each number is the miss from a guess made with the left, upper and upper-left cells
function unpack(w,h,streams,pick,step){const H=new Int32Array(w*h),P=streams.map(([a,b])=>({a,b:new Uint16Array(b.buffer,b.byteOffset,b.length>>1),i:0,j:0}));
 for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k++){const a=x?H[k-1]:0,b=y?H[k-w]:0,c=x&&y?H[k-w-1]:0,lo=a<b?a:b,hi=a<b?b:a,p=c>=hi?lo:c<=lo?hi:a+b-c,g=pick(k);if(g===3){H[k]=p;continue}const s=P[g];let z=s.a[s.i++];if(z===255)z=s.b[s.j++];H[k]=p+(z&1?-(z+1)/2:z/2)*step(k,g,p)}return H}
// A height grid as a mesh; at(i,j) gives metres. Normals come straight from the grid.
function relief(w,d,nx,ny,at){const n=nx*ny,p=new Float32Array(n*3),q=new Float32Array(n*3),uv=new Float32Array(n*2),H=new Float32Array(n);
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)H[j*nx+i]=at(i,j)*UP;const sx=w/(nx-1),sz=d/(ny-1);
 for(let j=0,k=0;j<ny;j++)for(let i=0;i<nx;i++,k++){p[k*3]=i*sx-w/2;p[k*3+1]=H[k];p[k*3+2]=j*sz-d/2;uv[k*2]=i/(nx-1);uv[k*2+1]=1-j/(ny-1);
  const a=(H[k-(i>0?1:0)]-H[k+(i<nx-1?1:0)])/(2*sx),b=(H[k-(j>0?nx:0)]-H[k+(j<ny-1?nx:0)])/(2*sz),l=1/Math.hypot(a,1,b);q[k*3]=a*l;q[k*3+1]=l;q[k*3+2]=b*l}
 const ix=new Uint32Array((nx-1)*(ny-1)*6);for(let j=0,k=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const a=j*nx+i,b=a+nx;ix[k++]=a;ix[k++]=b;ix[k++]=a+1;ix[k++]=b;ix[k++]=b+1;ix[k++]=a+1}
 const g=new T.BufferGeometry;g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('normal',new T.BufferAttribute(q,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(new T.BufferAttribute(ix,1));return g}
const LEVEL={value:0},BOX={value:new T.Vector4(0,0,0,0)}; // centre x,z and half width of the detailed patch
function ground(map,patch){const m=new T.MeshStandardMaterial({map,roughness:1,metalness:0});m.onBeforeCompile=s=>{Object.assign(s.uniforms,U,{uBox:BOX,uLevel:LEVEL},ocean?{uSky:sea.uSky,uFoam:sea.uFoam,uTp:sea.uTp,uShore:sea.uShore}:{uCoast:sea.uCoast});
 s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>\nvarying vec3 vW;${patch?'attribute vec3 kind;varying vec3 vK;':''}`).replace('#include <project_vertex>',`#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;${patch?'vK=kind;':''}`);
 s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec3 vW;${patch?'varying vec3 vK;float lamp=0.,rock=0.,rockH=0.,rock2=0.,film=0.,gloss=0.;uniform float uLevel;uniform sampler2D uShore;':''}${ocean?'':'uniform sampler2D uCoast;'}uniform vec4 uBox;${ocean?NEARSKY+ROCK:SKY}`)
 .replace('#include <map_fragment>',patch?`#include <map_fragment>
 vec3 fN=normalize(cross(dFdx(vW),dFdy(vW)));if(fN.y<0.)fN=-fN;float bldg=smoothstep(.1,.5,vK.y)*step(vK.y,1.25),pierK=smoothstep(2.3,2.8,vK.y),tree=smoothstep(1.25,1.7,vK.y)*(1.-pierK),steep=smoothstep(.72,.42,fN.y);float far=length(vW-cameraPosition);
 {vec3 c=diffuseColor.rgb;float g=dot(c,vec3(.3,.6,.1));c=mix(vec3(g),c,1.38);c=pow(max(c,0.),vec3(1.22))*1.16;
  // walls: a paint colour per house and rows of windows
  float id=h21(floor(vW.xz/17.));vec3 paint=mix(vec3(.62,.58,.51),vec3(.44,.46,.47),step(.45,id));paint=mix(paint,vec3(.72,.7,.66),step(.75,id));paint=mix(paint,vec3(.5,.33,.24),step(.93,id));
  vec2 t=normalize(vec2(-fN.z,fN.x)+1e-4);float along=dot(vW.xz,t),up=vK.x*${UP.toFixed(2)};float col=abs(fract(along/4.3)-.5),row=abs(fract(up/3.6)-.5);
  float win=smoothstep(.27,.24,col)*smoothstep(.24,.21,row)*step(.8,up)*step(.35,h21(vec2(floor(along/4.3),floor(up/3.6)+id*9.)));win*=smoothstep(2600.,1300.,far);
  float wl=bldg*steep${ocean?`*step(7.,vW.y/${UP.toFixed(2)}-vK.x)`:''};c=mix(c,mix(paint*.85,vec3(.05,.06,.07),win*.8),wl);lamp=wl*win*step(.45,h21(vec2(floor(along/4.3)+3.,floor(up/3.6)+id*31.)));
  // leaves: break the photo up in three dimensions, darker low in the crown
  float lf=vn(vW.xz*.55+vW.y*.9)*.6+vn(vW.zy*1.1+vW.x*.8)*.4;vec3 leaf=mix(c,vec3(.07,.105,.045),.3+.4*steep)*(.45+.95*lf)*mix(.6,1.12,smoothstep(0.,9.,vK.x));c=mix(c,leaf,tree*(.35+.65*steep));
  ${ocean?`
  float ym=vW.y/${UP.toFixed(3)},ysea=ym-uLevel/${UP.toFixed(3)};vec3 gN=normalize((vec4(vNormal,0.)*viewMatrix).xyz);float open=(1.-bldg)*(1.-pierK),nearby=smoothstep(1500.,350.,far);
  // break up the soft photo with fine ground texture
  c=mix(c,vec3(dot(c,vec3(.35,.55,.1)))*vec3(1.04,1.,.72),smoothstep(.0,.05,c.g-max(c.r,c.b))*.42);float d1=vn(vW.xz*.45),d2=vn(vW.xz*1.7+9.),d3=vn(vW.xz*5.3),fine=d1*.45+d2*.35+d3*.2;float gl2=dot(c,vec3(.3,.6,.1));float grn=smoothstep(.0,.06,c.g-max(c.r*.97,c.b*1.05));
  c*=mix(1.,mix(.86,.62,grn)+mix(.28,.76,grn)*fine,nearby*open);
  // sand: dry above, dark and smooth where the last wave reached
  float sandy=open*smoothstep(9.5,6.,ym)*smoothstep(.12,.24,gl2)*smoothstep(.03,-.03,c.g-c.r*1.02)*smoothstep(.66,.86,gN.y);float dune=vn(vW.xz*.12)*.5+vn(vW.xz*.6)*.3+d3*.2;
  vec3 sand=mix(vec3(.43,.355,.255),vec3(.54,.46,.345),dune);float wet=smoothstep(2.3+dune*.9,.9,ysea);sand=mix(sand,vec3(.17,.14,.105),wet*.85);c=mix(c,sand,sandy*.88);
  // sea cliffs: beds of pale mudstone, cracked and stained, dark at the foot
  float reef=smoothstep(-.35,-.75,vK.y)*smoothstep(2.2,1.2,ym);rock=max(open*smoothstep(.86,.62,gN.y)*smoothstep(34.,24.,ym),reef);
  // earth bluffs, too soft to be cliffs: rain-cut gullies
  float bluff=open*smoothstep(.95,.8,gN.y)*(1.-rock)*smoothstep(2.,5.,ym)*nearby;if(bluff>.01){float gw=smoothstep(.35,.65,abs(gN.x)/(abs(gN.x)+abs(gN.z)+1e-4)),gy=mix(vn(vec2(vW.x*.55,ym*.12)),vn(vec2(vW.z*.55,ym*.12)),gw)*.6+mix(vn(vec2(vW.x*1.7,ym*.4)),vn(vec2(vW.z*1.7,ym*.4)),gw)*.4;c*=mix(1.,.5+.95*gy,bluff);rockH=gy*.8;rock2=bluff*.7;}
  if(pierK>.01){float pa=dot(vW.xz,normalize(vec2(-gN.z,gN.x)+1e-4));pa=mix(vW.x,vW.z,step(abs(gN.z),abs(gN.x)));float pile=smoothstep(.36,.3,abs(fract(pa/5.)-.5)*2.)+smoothstep(4.5,4.7,ym);vec3 wood=vec3(.2,.155,.11)*(.6+.7*vn(vec2(pa*1.3,ym*.5)));c=mix(c,mix(vec3(.02,.028,.028),wood,clamp(pile,0.,1.)),pierK*smoothstep(.8,.5,gN.y));}
  if(rock>.01){vec4 rk=rockCol(vW,gN,ysea);rockH=rk.a;float veg=(1.-reef)*smoothstep(.5,.7,vn(vW.xz*.09+3.)*.6+d1*.4)*smoothstep(5.,9.,ym)*smoothstep(.55,.8,gN.y);c=mix(c,mix(rk.rgb,vec3(.12,.13,.065)*(.5+.9*d2),veg),rock);}
  // wash: each wave runs up the sand, leaves a line of foam and drains back
  float low=(1.-rock)*smoothstep(-75.,-45.,texture2D(uShore,vec2((vW.x-uBox.x)/uBox.z*.5+.5,.5-(vW.z-uBox.y)/uBox.z*.5)).x)*smoothstep(3.6,2.6,ysea)*smoothstep(3.4,2.4,ym)*open;if(low>.01){c=mix(c,vec3(.19,.158,.118)*(.85+.3*dune),(1.-sandy)*smoothstep(1.6,.8,ym));
   float al=vn(vW.xz*.021+2.)*.6+vn(vW.xz*.075)*.4,ph=uTime/uTp-al*1.6,cy=fract(ph),run=(cy<.35?smoothstep(0.,.35,cy):1.-smoothstep(.35,1.,cy)),top=.06+(.3+.95*al)*run+.05*(vn(vW.xz*.35)-.5),hi2=.12+(.3+.95*al);
   float damp=smoothstep(hi2+.5,hi2-.05,ysea);c=mix(c,c*vec3(.5,.49,.5),damp*.8);film=low*smoothstep(top+.012,top-.02,ysea);gloss=low*damp;
   float lc=texture2D(uFoam,vW.xz/17.).r*.6+texture2D(uFoam,vW.xz/5.3+.4).r*.45,ed=smoothstep(top-.17,top-.01,ysea)*step(ysea,top);float fo=film*smoothstep(1.-ed*.85-.12*(1.-cy),1.2-ed*.85,lc+.12);c=mix(c,vec3(.1,.13,.12),film*.45);c=mix(c,vec3(.74,.77,.78),fo*.92);film*=1.-fo;}
  c=mix(c,mix(vec3(.105,.115,.09),vec3(.05,.065,.055),rock),smoothstep(.2,-.5,ysea));`:''}
  c*=1.-vK.z*.6;${ocean?'':`{vec3 w=texture2D(uCoast,vec2(vW.x/80000.+.5,.5-vW.z/45000.)).rgb;w=mix(vec3(dot(w,vec3(.3,.6,.1))),w,1.15);w=pow(max(w,0.),vec3(1.12))*1.08;vec2 q=abs(vW.xz-uBox.xy)/uBox.z;float e=length(max(q-.45,0.))/.5;c=mix(c,w,smoothstep(.15,.95,e));}`}diffuseColor.rgb=c;}`:`if(max(abs(vW.x-uBox.x),abs(vW.z-uBox.y))<uBox.z*.975&&(vW.y>-3.||uFade>.99))discard;
 #include <map_fragment>
 {float g=dot(diffuseColor.rgb,vec3(.3,.6,.1));diffuseColor.rgb=mix(vec3(g),diffuseColor.rgb,1.15);diffuseColor.rgb=pow(max(diffuseColor.rgb,0.),vec3(1.12))*1.08;${ocean?'float fr=length(vW-cameraPosition);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.125,.135,.08)*(.75+.5*vn(vW.xz/340.)),smoothstep(1500.,5000.,fr)*.72);':''}}`)
 .replace('#include <normal_fragment_maps>',patch?`#include <normal_fragment_maps>
 {vec3 n=normalize((vec4(normal,0.)*viewMatrix).xyz);n=mix(n,fN,max(bldg,.35)*(1.-tree)*.85);float e=.8;vec3 q=vW*.8;n+=tree*(vec3(vn(q.xz+q.y),vn(q.zy),vn(q.yx))-.5)*1.1;normal=normalize((viewMatrix*vec4(normalize(n),0.)).xyz);
  if(max(rock,rock2)>.01){vec3 vp=-vViewPosition,sx=dFdx(vp),sy=dFdy(vp);float hx=dFdx(rockH),hy=dFdy(rockH);vec3 r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);vec3 gr=sign(dt)*(hx*r1+hy*r2);normal=normalize(mix(normal,normalize(abs(dt)*normal-gr*1.5),max(rock,rock2)));}}`:'#include <normal_fragment_maps>')
 .replace('#include <tonemapping_fragment>',`${patch?'gl_FragColor.rgb+=vec3(1.,.5,.17)*lamp*uNight*3.6*(1.-uMap);':''}${patch&&ocean?'if(gloss>.01){vec3 v=normalize(vW-cameraPosition),r=reflect(v,normalize(vec3(vn(vW.xz*.7)-.5,18.,vn(vW.zx*.7)-.5)));float F=.03+.97*pow(1.-max(-v.y,0.),5.);gl_FragColor.rgb+=textureLod(uSky,vec2(atan(r.x,-r.z)/6.2831853+.5,sqrt(max(r.y,.01))*.985+.006),3.).rgb*F*mix(.4,1.,film)*gloss*.8;}':''}
 gl_FragColor.rgb=haze(gl_FragColor.rgb,vW-cameraPosition,${ocean?17000:42000}.);
 #include <tonemapping_fragment>`)};m.customProgramCacheKey=()=>patch?'patch':'coast';return m}

// leaves: light passes through them a little, and they share the haze of everything else
function leaves(m){m.onBeforeCompile=s=>{Object.assign(s.uniforms,U,{uSky:sea.uSky});s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute float ao;varying float vA;varying vec3 vW;').replace('#include <project_vertex>','#include <project_vertex>\nvA=ao;vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;');
 s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nvarying float vA;varying vec3 vW;${NEARSKY}`).replace('#include <map_fragment>','vec4 lf=texture2D(map,vMapUv);diffuseColor.a*=lf.a;diffuseColor.rgb*=(.45+.75*lf.r)*vA;')
  .replace('#include <normal_fragment_begin>','float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
  .replace('#include <tonemapping_fragment>',`{vec3 v=normalize(vW-cameraPosition);gl_FragColor.rgb*=1.+.7*pow(max(dot(v,uSun),0.),3.)*(1.-uNight);}gl_FragColor.rgb=haze(gl_FragColor.rgb,vW-cameraPosition,17000.);\n#include <tonemapping_fragment>`)}}

function walls(m){m.onBeforeCompile=s=>{Object.assign(s.uniforms,U,{uSky:sea.uSky,uPhoto:sea.uPhoto,uBox:BOX});s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 size;varying vec3 vW,vL,vF;varying vec4 vS;varying float vI;').replace('#include <begin_vertex>','#include <begin_vertex>\nif(transformed.y>1.5)transformed.y=1.+size.w;')
  .replace('#include <project_vertex>','#include <project_vertex>\nvW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vL=transformed*size.xyz;vF=normal;vS=size;vI=fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.071);');
 s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec3 vW,vL,vF;varying vec4 vS;varying float vI;uniform vec4 uBox;uniform sampler2D uPhoto;float lamp=0.;${NEARSKY}`).replace('#include <map_fragment>',`
  vec3 c;if(vF.y>.25){c=texture2D(uPhoto,vec2((vW.x-uBox.x)/uBox.z*.5+.5,.5-(vW.z-uBox.y)/uBox.z*.5)).rgb;float g=dot(c,vec3(.3,.6,.1));c=mix(vec3(g),c,1.1);c=mix(c,vec3(.2,.17,.145),.3);c*=.82+.3*vn(vL.xz*2.2);}
  else{vec3 p=mix(vec3(.60,.53,.42),vec3(.42,.42,.40),step(.35,vI));p=mix(p,vec3(.70,.68,.63),step(.6,vI));p=mix(p,vec3(.46,.36,.27),step(.86,vI));p=mix(p,vec3(.36,.42,.40),step(.94,vI));
   float al=abs(vF.x)>.5?vL.z:vL.x,len=abs(vF.x)>.5?vS.z:vS.x,up=vL.y-.8,ce=max(1.,floor(len/3.4)),q=(al/len+.5)*ce,fl=floor(up/2.9),r=h21(vec2(floor(q)+vI*97.,fl+(vF.x+2.*vF.z)*7.));vec2 w=abs(vec2(fract(q)-.5,fract(up/2.9)-.52));float win=step(w.x,.2+.12*step(.6,r))*step(w.y,.23)*step(.4,up)*step(.22,r)*step(fl*2.9+2.6,vS.y-.6),fr=step(w.x,.25+.12*step(.6,r))*step(w.y,.28)*step(.4,up)*step(.22,r)*step(fl*2.9+2.6,vS.y-.6);
   float far=length(vW-cameraPosition),k=smoothstep(2400.,1100.,far);c=p*(.9+.14*vn(vec2(al*.8,up*.5)))*mix(.72,1.,smoothstep(-.2,1.4,up))*(1.-.35*smoothstep(vS.y-1.3,vS.y-.8,up));c=mix(c,vec3(.72,.71,.68),fr*k*.8);c=mix(c,vec3(.045,.06,.07),win*k);lamp=win*step(.62,fract(r*17.3));}
  diffuseColor.rgb=c;`).replace('#include <tonemapping_fragment>','gl_FragColor.rgb+=vec3(1.,.55,.22)*lamp*uNight*2.2;gl_FragColor.rgb=haze(gl_FragColor.rgb,vW-cameraPosition,17000.);\n#include <tonemapping_fragment>')};m.customProgramCacheKey=()=>'walls'}
function stone(m){m.onBeforeCompile=s=>{Object.assign(s.uniforms,U,{uSky:sea.uSky,uFoam:sea.uFoam,uTp:sea.uTp,uLevel:LEVEL});s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vW,vG;').replace('#include <project_vertex>','#include <project_vertex>\nvW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vG=normalize(mat3(instanceMatrix)*objectNormal);');
 s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec3 vW,vG;uniform float uLevel;${NEARSKY+ROCK}`).replace('#include <map_fragment>',`float ysea=(vW.y-uLevel)/${UP.toFixed(3)};vec4 rk=rockCol(vW,normalize(vG),ysea);diffuseColor.rgb=rk.rgb;`)
  .replace('#include <normal_fragment_maps>','{vec3 vp=-vViewPosition,sx=dFdx(vp),sy=dFdy(vp);float hx=dFdx(rk.a),hy=dFdy(rk.a);vec3 r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);vec3 gr=sign(dt)*(hx*r1+hy*r2);normal=normalize(abs(dt)*normal-gr*1.1);}')
  .replace('#include <tonemapping_fragment>','gl_FragColor.rgb=haze(gl_FragColor.rgb,vW-cameraPosition,17000.);\n#include <tonemapping_fragment>')}}

/* ---------- water ---------- */
const sea=Object.assign({},U,{uBox:BOX,uPhoto:{value:null},uCoast:{value:null},uShore:{value:null},uH:{value:1},uT:{value:12},uFrom:{value:new T.Vector2(-1,0)},uWind:{value:5},uSunC:{value:C('#fff')},uAmb:{value:1},uIn:{value:1},uC:{value:0}});
const WAVE=`uniform sampler2D uShore,uPhoto,uCoast;uniform vec4 uBox;uniform float uH,uT,uWind,uAmb,uIn,uC;uniform vec2 uFrom;uniform vec3 uSunC;
const float TAU=6.2831853;
vec2 puv(vec2 p){return vec2((p.x-uBox.x)/uBox.z*.5+.5,.5-(p.y-uBox.y)/uBox.z*.5);}
float edge(vec2 p){vec2 e=abs(p-uBox.xy)/uBox.z;return smoothstep(1.,.82,max(e.x,e.y));}
// x height of the water, y white water, z how close to shore
vec3 wave(vec2 p){vec2 u=puv(p);float e=edge(p)*uIn;vec3 s=texture2D(uShore,u).xyz;float d=mix(900.,s.x,step(.001,e));vec2 out_=s.yz;
 float face=smoothstep(-.55,.45,dot(out_,uFrom)),H=uH*mix(.25,1.,face)*e;
 float n=vn(p/170.+3.)*.65+vn(p/61.)*.35;float dd=max(d,0.)+(n-.5)*34.;
 float ph=2.*sqrt(max(dd,0.)+4.)/(uT*.36)+uTime/uT;float f=fract(ph);                 // crest arrives at f=0, trail behind it grows with f
 float set=.55+.45*vn(vec2(floor(ph)*7.3,2.)+p/420.);
 float brk=(1.3*H/.0105)*(.35+1.3*n)*set,inn=smoothstep(brk*1.12,brk*.88,d);
 float near=smoothstep(520.,120.,d),c=min(f,1.-f),crest=exp(-c*c*mix(60.,190.,near));
 float y=crest*H*1.35*set*near*smoothstep(-2.,25.,d);
 float foam=inn*exp(-f*mix(4.2,1.9,smoothstep(brk,0.,d)))*smoothstep(-.02,.02,f);
 float wash=smoothstep(16.,-1.,d-6.*sin(TAU*(uTime/uT+n))*.8)*face;
 vec2 q=vec2(dot(p,uFrom),dot(p,vec2(-uFrom.y,uFrom.x)));float L=1.56*uT*uT*.55;
 float sw=sin(TAU*(q.x/L+uTime/uT)+vn(q/vec2(900.,500.))*3.);y+=(1.-near)*sw*uH*.32*(.6+.8*vn(q/vec2(260.,700.)));
 return vec3(y,clamp(max(foam,wash*.75)*e,0.,1.),d);}`;
const waterMat=new T.ShaderMaterial({uniforms:sea,transparent:true,vertexShader:`varying vec3 vW;${SKY}${WAVE}void main(){vec4 w=modelMatrix*vec4(position,1.);float r=length(w.xyz-cameraPosition);if(r<6000.&&uIn>.5)w.y+=wave(w.xz).x*${UP.toFixed(3)};vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
 fragmentShader:`varying vec3 vW;${SKY}${WAVE}
 void main(){vec2 p=vW.xz;vec2 u=puv(p);float inside=step(max(abs(p.x-uBox.x),abs(p.y-uBox.y)),uBox.z*.999);if(uIn<.5&&inside>.5&&uBox.z>1.)discard;
 vec3 to=vW-cameraPosition;float r=length(to);vec3 V=-to/r;vec3 w=wave(p);float ed=edge(p)*uIn;
 // colour from the photo close in, from the seafloor map further out. White water frozen in the photo is taken out
 vec3 deep=texture2D(uCoast,vec2(p.x/80000.+.5,.5-p.y/45000.)).rgb*vec3(.62,.86,.92);vec3 ph=texture2D(uPhoto,u).rgb;float lum=dot(ph,vec3(.3,.6,.1));
 vec3 teal=vec3(.035,.13,.14);ph=mix(ph*vec3(.55,.68,.68),teal,smoothstep(.16,.42,lum)*.85);vec3 base=mix(deep,ph,ed*smoothstep(620.,260.,w.z));
 // surface slope: swell plus wind ripples that fade with distance
 float s=1.6+r*.0016;vec3 a=wave(p+vec2(s,0.)),b=wave(p+vec2(0.,s));vec2 g=vec2(a.x-w.x,b.x-w.x)/s*1.25*step(.5,uIn);
 float k=.045+uWind*.0045;vec2 q=p*.09;float tt=uTime*.55;
 #define N(x) (vn((x)+vec2(tt,tt*.6))+vn((x)*2.3-vec2(tt*1.1,tt*.4))*.6+vn((x)*5.1+tt)*.35*smoothstep(1400.,200.,r)+vn((x)*.21+tt*.2)*1.3)
 float n0=N(q);vec2 rp=vec2(N(q+vec2(.06,0.))-n0,N(q+vec2(0.,.06))-n0)/.06;g+=rp*k*mix(.85,.3,smoothstep(300.,5000.,r));
 vec3 n=normalize(vec3(-g.x,1.,-g.y));float nv=max(dot(n,V),.0);float F=.02+.98*pow(1.-nv,5.);F=min(F,.72);
 vec3 R=reflect(-V,n);R.y=abs(R.y)+.02;vec3 c=base*(uAmb+uSunC*max(dot(n,uSun),0.)*.34);
 c+=vec3(.02,.12,.11)*uAmb*smoothstep(.2,1.6,w.x)*smoothstep(400.,100.,w.z);     // light through the wave face
 c=mix(c,skyCol(normalize(R)),F);
 vec3 h=normalize(V+uSun);float glint=pow(max(dot(n,h),0.),mix(420.,140.,smoothstep(200.,5000.,r)));c+=uSunC*glint*1.1*smoothstep(-.02,.06,uSun.y)*(1.-uCloud*.75);
 // white water broken into strands
 float t1=fbm(p*.16+vec2(0.,uTime*.05)),t2=fbm(p*.5-uTime*.07);float fo=smoothstep(.98-w.y*1.05,1.3-w.y*1.,t1*.75+t2*.62);fo=max(fo,smoothstep(.72,.95,w.y)*(.55+.45*t2));
 vec3 white=vec3(.86,.9,.92)*(uAmb*.62+uSunC*max(dot(n,uSun),.08)*.27);c=mix(c,white,fo*.93);
 c=haze(c,to,42000.);float al=mix(1.,smoothstep(-5.,7.,w.z),step(.5,uIn)*step(.02,ed));gl_FragColor=vec4(c,al*uFade);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
waterMat.onBeforeRender=()=>{};
const farMat=waterMat.clone();farMat.uniforms=Object.assign({},sea,{uIn:{value:0}});
const farSea=new T.Mesh(new T.PlaneGeometry(260000,260000,1,1).rotateX(-Math.PI/2),farMat);farSea.renderOrder=2;farSea.visible=false;scene.add(farSea);
let nearSea=null;
// beaches with a list of views get the closer ocean
const VIEWS=ID&&(SHOT[ID]||{}).views,ocean=VIEWS?makeOcean({gl,scene,cam,U,sea,UP,small}):null;let level=0;
if(ocean){sky.material=ocean.bg}

/* ---------- the coast and one detailed beach ---------- */
let coastH=null,coast=null;
// a beach page only shows the coast photo far away. Coming from the map, the big one is already here
const SMALLMAP=ID&&!(()=>{try{return sessionStorage.getItem('arrive')}catch(e){}})();
async function loadCoast(){const[t,p]=await Promise.all([photo(SMALLMAP?'coast-s':'coast'),packed('coast')]);const H=Float32Array.from(unpack(p.w,p.h,[p.parts],()=>0,(k,g,q)=>p.step[q<p.turn?0:1]),v=>v/50-10);
 coastH=(x,z)=>{const u=clamp((x/COAST[0]+.5)*p.w-.5,0,p.w-1.001),v=clamp((z/COAST[1]+.5)*p.h-.5,0,p.h-1.001),i=u|0,j=v|0,a=u-i,b=v-j,k=j*p.w+i;return(H[k]*(1-a)+H[k+1]*a)*(1-b)+(H[k+p.w]*(1-a)+H[k+p.w+1]*a)*b};
 const z=ocean?2:1;coast=new T.Mesh(relief(...COAST,p.w/z,p.h/z,(i,j)=>{const h=H[Math.min(p.h-1,j*z)*p.w+Math.min(p.w-1,i*z)];return h<.5?-14:h}),ground(t,false));coast.receiveShadow=false;sea.uCoast.value=t;scene.add(coast);dirty()}
function blur(a,w,h,r){const b=new Float32Array(a.length);for(let k=0;k<2;k++){for(let j=0;j<h;j++){let s=0;for(let i=-r;i<=r;i++)s+=a[j*w+clamp(i,0,w-1)];for(let i=0;i<w;i++){b[j*w+i]=s/(2*r+1);s+=a[j*w+Math.min(w-1,i+r+1)]-a[j*w+Math.max(0,i-r)]}}
  for(let i=0;i<w;i++){let s=0;for(let j=-r;j<=r;j++)s+=b[clamp(j,0,h-1)*w+i];for(let j=0;j<h;j++){a[j*w+i]=s/(2*r+1);s+=b[Math.min(h-1,j+r+1)*w+i]-b[Math.max(0,j-r)*w+i]}}}return a}
const patches={};
// Land in blocks: full detail near the beach, half or quarter further away. Each block hangs a short skirt so no gaps show.
function blocks(n,W,at,skip,step){const B=64,P=[],Q=[],V=[],K=[],I=[],s=W/(n-1),X=i=>i*s-W/2;let c=0;
 for(let bj=0;bj<n-1;bj+=B)for(let bi=0;bi<n-1;bi+=B){if(skip(bi,bj,B))continue;const st=step(X(bi+B/2),X(bj+B/2)),m=B/st,w=m+3;
  for(let j=-1;j<=m+1;j++)for(let i=-1;i<=m+1;i++){const a=clamp(bi+clamp(i,0,m)*st,0,n-1),b=clamp(bj+clamp(j,0,m)*st,0,n-1),e=i<0||j<0||i>m||j>m,g=at(a,b);
   const l=at(Math.max(a-st,0),b).h,r=at(Math.min(a+st,n-1),b).h,u=at(a,Math.max(b-st,0)).h,d=at(a,Math.min(b+st,n-1)).h,nx=(l-r)/(2*s*st),nz=(u-d)/(2*s*st),q=1/Math.hypot(nx,1,nz);
   P.push(X(a),g.h-(e?70:0),X(b));Q.push(nx*q,q,nz*q);V.push(a/(n-1),1-b/(n-1));K.push(g.up,g.kind,g.dark)}
  for(let j=0;j<w-1;j++)for(let i=0;i<w-1;i++){const a=c+j*w+i,b=a+w;I.push(a,b,a+1,b,b+1,a+1)}c+=w*w}
 const g=new T.BufferGeometry,f=(k,a,z)=>g.setAttribute(k,new T.BufferAttribute(new Float32Array(a),z));f('position',P,3);f('normal',Q,3);f('uv',V,2);f('kind',K,3);g.setIndex(new T.BufferAttribute(new Uint32Array(I),1));return g}
const loadBeach=id=>patches[id]||(patches[id]=(async()=>{const[t,m]=await Promise.all([photo(id),packed(id),coastReady]);
 const x0=m.x-ORIGIN[0],z0=-(m.y-ORIGIN[1]),n=m.n,W=m.half*2,q=m.low,dn=n/q,[K,D,...R]=m.parts,far=new Uint8Array(n*n),one=()=>1,zero=()=>0,Gi=unpack(q,q,[[R[6],R[7]]],zero,one),Si=unpack(q,q,[[R[8],R[9]]],zero,one),G=new Float32Array(q*q),S=new Float32Array(q*q),H=new Float32Array(n*n);
 for(let j=0,k=0;j<n;j++){const y=-((j+.5)/n*2-1)*m.half+m.y-m.py;for(let i=0;i<n;i++,k++)far[k]=Math.hypot(((i+.5)/n*2-1)*m.half+m.x-m.px,y)>m.far?1:0}
 const Hi=unpack(n,n,[[R[0],R[1]],[R[2],R[3]],[R[4],R[5]]],k=>K[k>>2]>>(k&3)*2&3,(k,g)=>m.step[g][far[k]]),B=new Uint8Array(n*n);for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){const g=K[k>>2]>>(k&3)*2&3,d=(j>>1)*(n>>1)+(i>>1);B[k]=(g===3?0:g<<4)|(D[d>>1]>>(d&1)*4&15)}
 for(let i=0;i<q*q;i++){G[i]=Gi[i]/20-10;S[i]=Si[i]*5-120}blur(S,q,q,3);for(let i=0;i<n*n;i++)H[i]=((K[i>>2]>>(i&3)*2&3)===3?-1:Hi[i]/20-10);
 const gAt=(i,j)=>{const u=clamp(i/dn,0,q-1.001),v=clamp(j/dn,0,q-1.001),a=u|0,b=v|0,f=u-a,g=v-b,k=b*q+a;return(G[k]*(1-f)+G[k+1]*f)*(1-g)+(G[k+q]*(1-f)+G[k+q+1]*f)*g};
 let trees=null,reefy=null;if(ocean){const sAt=(i,j)=>{const u=clamp(i/dn,0,q-1.001),v=clamp(j/dn,0,q-1.001),a=u|0,b=v|0,f=u-a,g=v-b,k=b*q+a;return(S[k]*(1-f)+S[k+1]*f)*(1-g)+(S[k+q]*(1-f)+S[k+q+1]*f)*g};const c=document.createElement('canvas');c.width=c.height=1024;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(t.image,0,0,1024,1024);const im=x.getImageData(0,0,1024,1024).data,lin=v=>Math.pow(v/255,2.2),hi=new Float32Array(n*n),edge=new Uint8Array(n*n);const pier=k=>B[k]>>4===3;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=j*n+i;if(H[k]>3&&B[k]>>4!==2&&sAt(i,j)>9&&gAt(i,j)<0)B[k]=48}
  const dry=k=>H[k]>=0&&!pier(k);for(let j=0;j<n;j++)for(let i=0;i<n;i++)if(H[j*n+i]<0&&(dry(j*n+Math.min(n-1,i+1))||dry(j*n+Math.max(0,i-1))||dry(Math.min(n-1,j+1)*n+i)||dry(Math.max(0,j-1)*n+i)))for(let y=-7;y<=7;y++)for(let x=-7;x<=7;x++)if(i+x>=0&&i+x<n&&j+y>=0&&j+y<n)edge[(j+y)*n+i+x]=1;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=j*n+i;if(B[k]>>4===2)hi[k]=H[k]-Math.max(.6,gAt(i,j))}
  trees=plant({n,cell:W/n/UP,kind:k=>edge[k]?0:B[k]>>4,high:k=>hi[k],ground:k=>Math.max(.6,gAt(k%n,k/n|0)),pix:(i,j)=>{const k=((j*1024/n|0)*1024+(i*1024/n|0))*4;return[lin(im[k]),lin(im[k+1]),lin(im[k+2])]},x0,z0,W,UP,near:{x:BI[id].q[0],z:BI[id].q[1]},small,patchShader:leaves});for(const m of (SHOT[id].landmarks||[]))if(m.type==='lighthouse'){const L=lighthouse(),X=BI[id].q[0]+m.east*UP-x0,Z=BI[id].q[1]-m.north*UP-z0,i=Math.round((X/W+.5)*(n-1)),j=Math.round((Z/W+.5)*(n-1));L.position.set(X,gAt(i,j)*UP,Z);L.rotation.y=-(m.turn||0)*R2;L.scale.setScalar(UP);trees.add(L)}
  
  // buildings, on land and on the wharf, then level the ground beneath them and beneath the trees
  const deck=5.8,g0=k=>gAt(k%n,k/n|0),roofs=new Uint8Array(n*n);for(let k=0;k<n*n;k++){const t=B[k]>>4;roofs[k]=t===1||t===3&&H[k]>deck+2.2?1:0}
  trees.add(houses({n,cell:W/n/UP,W,UP,isRoof:k=>roofs[k],skip:k=>!pier(k)&&(edge[k]||(SHOT[id]||{}).houses===false),high:k=>H[k]-(pier(k)?deck:g0(k)),base:k=>pier(k)?deck:g0(k),patchShader:walls}));
  for(let k=0;k<n*n;k++){const t=B[k]>>4;if(t===3){if(H[k]>0)H[k]=deck}else if(t===1||t===2){H[k]=Math.max(.6,g0(k));B[k]&=7}}
  reefy=new Uint8Array(n*n);const rocks=[],cellm=W/n/UP;for(let j=2;j<n-2;j++)for(let i=2;i<n-2;i++){const k=j*n+i;if(H[k]>=0||B[k]>>4===1)continue;for(const[x,y]of[[1,0],[-1,0],[0,1],[0,-1]]){const l=H[k+y*n+x],l3=H[k+(y*n+x)*2];if(pier(k+y*n+x)){B[k]=49;continue}if(l>=0&&Math.max(l,l3)>3.2&&B[k+y*n+x]>>4!==1||l>3.2&&B[k+y*n+x]>>4===1&&edge[k]){rocks.push([i,j,x,y,Math.max(l,l3)]);for(let b=-9;b<=9;b++)for(let a=-9;a<=9;a++)if(a*a+b*b<82&&i+a>=0&&i+a<n&&j+b>=0&&j+b<n)reefy[(j+b)*n+i+a]=1;break}}}
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const k=j*n+i;if(H[k]<0){const s=Math.max(0,sAt(i,j));H[k]=reefy[k]?.45-s*.09+(Math.sin(i*.9+Math.sin(j*.7)*2)*Math.sin(j*.8+i*.23))*.35:.74-s*.045;if(s>40)H[k]=Math.min(H[k],-1.3)}else if(edge[k]&&B[k]>>4===1)B[k]&=7}
  trees.add(ledges({rocks,n,cell:cellm,W,UP,H,near:{x:BI[id].q[0]-x0,z:BI[id].q[1]-z0},small,patchShader:stone}));
 }
 if(trees)trees.traverse(o=>{if(o.isMesh)o.renderOrder=-2});const o={h:0,up:0,kind:0,dark:0},at=(i,j)=>{const k=j*n+i,h=H[k],b=B[k];o.kind=reefy&&reefy[k]&&h<1.6&&b>>4!==3?-1:b>>4;o.dark=(b&7)/7;o.up=o.kind?Math.max(0,h-G[(j/dn|0)*q+(i/dn|0)]):0;const e=h<0?0:smooth(.8,.985,Math.max(Math.abs(i/(n-1)*2-1),Math.abs(j/(n-1)*2-1)));
  o.h=(e?lerp(h,Math.max(coastH(x0+(i/(n-1)-.5)*W,z0+(j/(n-1)-.5)*W),.5),e):h)*UP;return o},read=(i,j)=>({...at(i,j)});
 const P0=BI[id].q,near=ocean?(small?260:400):small?650:1050,geo=blocks(n,W,at2,(i,j,B)=>{for(let b=j;b<=j+B;b+=8)for(let a=i;a<=i+B;a+=8)if(H[Math.min(b,n-1)*n+Math.min(a,n-1)]>-1.2)return false;return true},(x,z)=>{const d=Math.hypot(x+x0-P0[0],z+z0-P0[1]);return(d<near?1:d<near*(ocean?1.6:1.9)?2:ocean&&d>near*2.6?8:4)*(small&&!ocean?2:1)});
 function at2(i,j){return read(i,j)}
 const land=new T.Mesh(geo,ground(t,true));land.position.set(x0,0,z0);land.castShadow=land.receiveShadow=true;if(ocean){const d=new T.Mesh(geo,new T.MeshBasicMaterial({colorWrite:false}));d.renderOrder=-3;land.add(d);land.renderOrder=-1}
 // shore map: distance from shore in metres, and which way is out to sea
 const f=new Uint16Array(q*q*4),g=(i,j)=>S[clamp(j,0,q-1)*q+clamp(i,0,q-1)],hf=T.DataUtils.toHalfFloat;for(let j=0;j<q;j++)for(let i=0;i<q;i++){const k=((q-1-j)*q+i)*4,gx=g(i+4,j)-g(i-4,j),gz=g(i,j+4)-g(i,j-4),l=Math.hypot(gx,gz)||1;f[k]=hf(g(i,j));f[k+1]=hf(gx/l);f[k+2]=hf(gz/l);f[k+3]=hf(1)}
 const shore=new T.DataTexture(f,q,q,T.RGBAFormat,T.HalfFloatType);shore.minFilter=shore.magFilter=T.LinearFilter;shore.needsUpdate=true;
 const wg=small?300:560,water=new T.Mesh(new T.PlaneGeometry(W,W,wg,wg).rotateX(-Math.PI/2),waterMat);water.position.set(x0,0,z0);water.renderOrder=3;water.frustumCulled=false;
 return{id,land,trees,water,photo:t,shore,x0,z0,half:m.half,S,q}})());
let on=null;
function show(P){if(on===P)return;if(on)scene.remove(on.land,on.water);on=P;if(ocean){scene.add(P.land,P.trees);ocean.setBeach(P,P.S,P.q)}else{scene.add(P.land,P.water);nearSea=P.water}sea.uPhoto.value=P.photo;sea.uShore.value=P.shore;BOX.value.set(P.x0,P.z0,P.half,0);farSea.visible=!ocean;
 gl.initTexture(P.photo);relight();dirty()}

/* ---------- time, sun and sea state from the live forecast ---------- */
const St={ms:Date.now(),cc:20,eff:3,sp:12,sd:250,ws:6,tv:2};
function solar(ms){const n=ms/864e5-10957.5,g=(357.529+.98560028*n)*R2,q=280.459+.98564736*n,L=(q+1.915*Math.sin(g)+.02*Math.sin(2*g))*R2,e=23.439*R2,ra=Math.atan2(Math.cos(e)*Math.sin(L),Math.cos(L)),de=Math.asin(Math.sin(e)*Math.sin(L)),ha=((280.46062+360.98564737*n+TOWN.lon)*R2)-ra,la=TOWN.lat*R2;
 const alt=Math.asin(Math.sin(la)*Math.sin(de)+Math.cos(la)*Math.cos(de)*Math.cos(ha)),az=Math.atan2(-Math.sin(ha)*Math.cos(de),Math.sin(de)*Math.cos(la)-Math.cos(de)*Math.cos(ha)*Math.sin(la));return{alt,az}}
let mapness=ID?0:1;
function relight(){const{alt,az}=solar(St.ms),deg=alt/R2,k=clamp(deg,-14,35);let i=0;while(i<KEYS.length-2&&k>KEYS[i+1][0])i++;const A=KEYS[i],B=KEYS[i+1],f=clamp((k-A[0])/(B[0]-A[0]),0,1),c=j=>A[j].clone().lerp(B[j],f),v=j=>lerp(A[j],B[j],f),cl=St.cc/100,m=mapness;
 U.uTop.value.copy(c(1));U.uHor.value.copy(c(2));U.uGlow.value.copy(c(3));U.uCloud.value=cl;U.uNight.value=smooth(1,-5,deg);U.uMap.value=m;U.uHaze.value=1+cl*.25;U.uDisc.value=deg>-1?1:0;
 // after sunset the light comes from high behind the camera, like a bright moon
 const night=smooth(-1,-4,deg),dir=new T.Vector3(Math.sin(az)*Math.cos(alt),Math.sin(Math.max(alt,.045)),-Math.cos(az)*Math.cos(alt)).normalize(),b=BI[aim]||null,ma=((b?b.off+205:200))*R2;
 if(night>0)dir.lerp(new T.Vector3(Math.sin(ma)*.75,.62,-Math.cos(ma)*.75).normalize(),night).normalize();
 if(m>0)dir.lerp(new T.Vector3(-.5,.8,-.35).normalize(),m).normalize();U.uSun.value.copy(dir);
 const sc=c(4),si=v(5)*(1-cl*.6)*(1-m)+3.1*m,ac=c(6),ai=v(7)*(1+cl*.25)*(1-m)+1.7*m;sc.lerp(C('#fff6ea'),m);ac.lerp(C('#ffffff'),m);sun.color.copy(sc);sun.intensity=si;amb.color.copy(ac);amb.intensity=ai;amb.groundColor.set('#6b6257').multiply(ac);
 sea.uSunC.value.copy(sc).multiplyScalar(si);sea.uAmb.value=ai*.62*Math.max(.35,ac.g);gl.toneMappingExposure=lerp(lerp(1.18,1.4,smooth(16,-6,deg)),1.0,m);
 const x=on?on.x0:0,z=on?on.z0:0,F=BI[aim];const c0=F?F.p:[x,z];sun.target.position.set(c0[0],0,c0[1]);sun.position.set(c0[0]+dir.x*4000,dir.y*4000,c0[1]+dir.z*4000);const s=sun.shadow.camera;s.left=s.bottom=-1300;s.right=s.top=1300;s.near=500;s.far=8000;s.updateProjectionMatrix();gl.shadowMap.needsUpdate=true;
 const fr=St.sd*R2;sea.uFrom.value.set(Math.sin(fr),-Math.cos(fr));sea.uH.value=clamp(St.eff*.3048,.15,4.5);sea.uT.value=clamp(St.sp,6,20);sea.uWind.value=St.ws;const lvl=clamp(St.tv*.3048,.15,2)*UP;if(nearSea)nearSea.position.y=lvl;farSea.position.y=lvl-.05;level=LEVEL.value=lvl;
 if(ocean)ocean.light({sun:new T.Vector3(Math.sin(az)*Math.cos(alt),Math.sin(alt),-Math.cos(az)*Math.cos(alt)),deg,cloud:cl,ws:St.ws,wd:St.wd??270,sd:St.sd,sp:St.sp,sh:St.eff*.83*.3048,tide:St.tv*.3048});dirty()}

/* ---------- camera: a focus point, distance, look-down angle and heading ---------- */
const BI={};TOWN.beaches.forEach(b=>{const s=Object.assign({},SHOT.all,SHOT[b.id]),p=merc(b.lon,b.lat),h=(b.off+(s.turn||0))*R2;p[0]+=Math.sin(h)*s.inland+Math.cos(h)*s.right;p[1]+=-Math.cos(h)*s.inland+Math.sin(h)*s.right;BI[b.id]={...b,p,q:merc(b.lon,b.lat),pose:{x:p[0],z:p[1],r:s.out*(small?1.12:1),pitch:s.down,head:b.off+(s.turn||0)}}});
// a view is where the eye is (metres east and north of the break, height above the sea) and where it looks
const eye=v=>({x:BI[ID].q[0]+v.east*UP,z:BI[ID].q[1]-v.north*UP});
function viewPose(v){const e=eye(v),r=v.r||300,h=v.head*R2,t=v.down*R2;return{x:e.x+Math.sin(h)*Math.cos(t)*r,z:e.z-Math.cos(h)*Math.cos(t)*r,r,y:v.up*UP-Math.sin(t)*r,pitch:v.down,head:v.head,fov:v.fov,ride:v.ride||0}}
let view=VIEWS?Math.max(0,VIEWS.findIndex(v=>'#'+v.id===location.hash)):0;
for(const b of TOWN.beaches){const v=(SHOT[b.id]||{}).views;if(v)BI[b.id].arrive={x:BI[b.id].q[0],z:BI[b.id].q[1],r:1500,pitch:62,head:v[0].head}}
let aim=ID||'',pose,sway=0,drag=[0,0];
function place(p){const h=p.head*R2+drag[0],t=clamp(p.pitch*R2+drag[1],p.fov?-.12:.06,Math.PI/2-.0005),c=Math.cos(t),y0=p.y??8;if(p.fov){cam.fov=p.fov*(cam.aspect<.8?1.35:1)}
 cam.position.set(p.x-Math.sin(h)*c*p.r,Math.sin(t)*p.r+y0+(p.ride?bob*p.ride:0),p.z+Math.cos(h)*c*p.r);cam.up.set(Math.sin(h)*Math.sin(t),c,-Math.cos(h)*Math.sin(t));cam.lookAt(p.x,y0+(p.ride?bob*p.ride:0),p.z);
 cam.near=p.fov?clamp((cam.position.y-level)*.12,.25,60):clamp(p.r*.02,3,900);cam.far=p.r+190000;
 // on a beach, slide the picture up so the shore clears the title
 const w=hero.clientWidth,H=hero.clientHeight,k=(1-smooth(20,70,p.pitch))*SHOT.all.lift;cam.setViewOffset(w,H,0,H*k,w,H);cam.updateProjectionMatrix();
 const m=smooth(2600,11000,p.r)*1;if(Math.abs(m-mapness)>.004||(m!==mapness&&(m===0||m===1))){mapness=m;relight()}
 const a=1-smooth(5000,14000,p.r);U.uFade.value=a;if(nearSea)nearSea.visible=a>0;farSea.visible=!ocean&&!!on&&a>0;if(ocean&&on)ocean.follow(level)}
const ease=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
function fly(to,ms,from=pose,hop=0){if(calm.matches||document.hidden){pose={...to};dirty();return Promise.resolve()}const a={...from},dh=((to.head-a.head+540)%360)-180;return new Promise(done=>{let t0=0;flight=now=>{t0=t0||now;const u=clamp((now-t0)/ms,0,1),k=ease(u),r=Math.exp(lerp(Math.log(a.r),Math.log(to.r),k)),g=Math.abs(a.r-to.r)<1?k:clamp((a.r-r)/(a.r-to.r),0,1),tl=smooth(.42,1,k);
  pose={y:lerp(a.y??8,to.y??8,g)+Math.sin(Math.PI*k)*hop,fov:to.fov?lerp(a.fov||36,to.fov,k):undefined,ride:lerp(a.ride||0,to.ride||0,smooth(.8,1,k)),x:lerp(a.x,to.x,g),z:lerp(a.z,to.z,g),r,pitch:lerp(a.pitch,to.pitch,tl),head:a.head+dh*tl};if(u>=1){pose={...to};flight=null;done()}}})}
let slow=0,count=0,bob=0,flight=null,need=2,seen=true;const dirty=()=>{need=2};
new IntersectionObserver(e=>{seen=e[0].isIntersecting;dirty()}).observe(hero);
function size(){const w=hero.clientWidth,h=hero.clientHeight;if(!w||!h)return;gl.setSize(w,h,false);cam.aspect=w/h;cam.fov=w/h<.8?52:36;if(!ID&&!flight&&pose)fit();dirty()}
new ResizeObserver(size).observe(hero);
let last=0;const frames=[];
function frame(now){requestAnimationFrame(frame);if(!seen||!pose)return;if(flight)flight(now);const moving=flight||(!calm.matches&&(on&&mapness<1));if(!moving&&need<=0)return;need--;
 const dt=Math.min(.1,(now-last)/1000);last=now;if(!calm.matches)U.uTime.value+=dt;
 if(ocean&&on){if(ocean.step(U.uTime.value))need=2;const v=VIEWS[view];if(v&&v.ride){const e=eye(v),l=ocean.lift(e.x,e.z,U.uTime.value+.25);bob=Math.max(bob+(l+level-bob)*Math.min(1,dt*3.5),l+level-.5)}}
 if(ocean&&on&&!flight&&dt<.09&&!ocean.busy){slow+=dt;if(++count>=45){const f=slow/count,r=gl.getPixelRatio();if(f>.0245&&r>.85){gl.setPixelRatio(Math.max(.85,r*(f>.03?.72:.85)));size()}slow=count=0}}
 place(ID&&!flight&&!calm.matches?{...pose,head:pose.head+Math.sin(now/19000)*(pose.fov?1.2:2.4)}:pose);gl.render(scene,cam);pins();window.REAL.frames=(window.REAL.frames||0)+1}

/* ---------- several views of one beach, to compare ---------- */
async function setupViews(){try{const r=await fetch(DATA+ID+'-ridge.json'+V).then(r=>r.json()),n=r.e.length,d=new Float32Array(n*4);for(let i=0;i<n;i++){d[i*4]=r.e[i];d[i*4+1]=r.far[i]}const t=new T.DataTexture(d,n,1,T.RGBAFormat,T.FloatType);t.minFilter=t.magFilter=gl.extensions.get('OES_texture_float_linear')?T.LinearFilter:T.NearestFilter;t.needsUpdate=true;ocean.bg.uniforms.uRidge.value=t;ocean.bg.uniforms.uRz.value.set(r.from,r.span)}catch(e){}
 const n=document.createElement('nav');n.id='views';n.setAttribute('aria-label','Compare views');n.innerHTML=VIEWS.map((v,i)=>`<button data-v="${i}" aria-pressed="${i===view}">${v.name}</button>`).join('');hero.append(n);
 n.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;view=+b.dataset.v;drag=[0,0];slow=count=0;gl.setPixelRatio(RATIO);size();for(const x of n.children)x.setAttribute('aria-pressed',x===b);history.replaceState(null,'','#'+VIEWS[view].id);fly(viewPose(VIEWS[view]),3200,pose,60*UP)})} // rise on the way, over any trees and buildings

/* ---------- map page: pins, drag, zoom ---------- */
let zoomed='all',labels=[];const layer=$('pins');
function fit(){const a=cam.aspect,t=Math.tan(cam.fov*R2/2)*2,lim=Math.min(COAST[1]/t,COAST[0]/(t*a))*.985,want=zoomed==='town'?Math.min(lim,17500/(t*Math.min(a,1.3))):lim;const c=zoomed==='town'?merc(TOWN.zoom[0],TOWN.zoom[1]-.012):[a<1.2?-2500:0,0];pose=bound({x:c[0],z:c[1],r:want,pitch:90,head:0})}
function bound(p){const t=Math.tan(cam.fov*R2/2)*2,h=Math.min(COAST[1]/t,COAST[0]/(t*cam.aspect))*.985;p.r=clamp(p.r,5200,h);const H=p.r*t/2,W=H*cam.aspect;p.x=clamp(p.x,-COAST[0]/2+W,COAST[0]/2-W);p.z=clamp(p.z,-COAST[1]/2+H,COAST[1]/2-H);return p}
const V3=new T.Vector3();
function pins(){if(!layer||!window.SURF)return;layer.style.opacity=flight&&aim?0:1;const w=hero.clientWidth,h=hero.clientHeight;if(!labels.length)labels=TOWN.beaches.map(b=>{const a=document.createElement('a');a.href=`/${TOWN.id}/${b.id}/`;a.className='pin';a.dataset.id=b.id;a.innerHTML='<i></i><u></u><span><b></b><em></em></span>';layer.append(a);return a});
 const hd=document.querySelector('header .wrap').getBoundingClientRect(),top=hero.getBoundingClientRect().top;
 const L=TOWN.beaches.map((b,i)=>{V3.set(BI[b.id].q[0],0,BI[b.id].q[1]).project(cam);const p={i,b,x:(V3.x+1)/2*w,y:(1-V3.y)/2*h},a=labels[i],r=window.SURF.breaks[b.id];p.off=p.x<-10||p.x>w+10||p.y<0||p.y>h;a.style.display=p.off?'none':'';if(p.off)return p;
  const t=r.range+'|'+r.col;if(a.dataset.t!==t){a.dataset.t=t;a.style.setProperty('--c',r.col);a.querySelector('b').textContent=b.name;a.querySelector('em').textContent=r.range;a.setAttribute('aria-label',`${b.name}: ${r.range}, ${r.label}. Open the beach.`);a._w=0}
  if(!a._w){const s=a.querySelector('span');a._w=s.offsetWidth;a._h=s.offsetHeight}p.W=a._w;p.H=a._h;return p}).filter(p=>!p.off);
 const hit=(l,q)=>l[0]<q[2]&&l[2]>q[0]&&l[1]<q[3]&&l[3]>q[1],boxes=[[hd.left,hd.top-top,Math.min(hd.right,hd.left+w*.52),hd.bottom-top],...L.map(p=>[p.x-9,p.y-9,p.x+9,p.y+9])];
 const put=(p,x,y,k)=>{boxes.push([x,y,x+p.W,y+p.H]);if(k)boxes.push([p.x-2,p.y+10,p.x+2,y]);const a=labels[p.i],ln=a.querySelector('u');a.style.transform=`translate(${p.x}px,${p.y}px)`;a.querySelector('span').style.transform=`translate(${x-p.x}px,${y-p.y}px)`;ln.style.display=k?'':'none';ln.style.width=Math.max(0,y-p.y)+'px';ln.style.transform='rotate(90deg)'};
 // crowded breaks: labels hang below in a V, the middle ones deepest, so no line crosses another label
 const byX=[...L].sort((a,b)=>a.x-b.x),groups=[];for(const p of byX){const g=groups.at(-1),q=g&&g.at(-1);if(q&&p.x-q.x<150&&Math.abs(p.y-q.y)<70)g.push(p);else groups.push([p])}
 for(const g of groups.filter(g=>g.length>1)){const y0=Math.max(...g.map(p=>p.y))+15,m=Math.max(1,g.length-Math.round(g.length*(w<700?clamp((w-g[0].x)/w,.3,.8):.5)));
  g.forEach((p,n)=>{const d=n<m?n:g.length-1-n;put(p,n<m?Math.max(4,p.x-p.W+7):Math.min(w-p.W-4,p.x-7),y0+d*(p.H+(w<700?2:4)),true)})}
 for(const[p]of groups.filter(g=>g.length===1)){const{W,H}=p,o=[[p.x-W-16,p.y-H/2,0],[p.x+16,p.y-H/2,0],[p.x-W/2,p.y+18,1],[p.x-W+10,p.y+18,1],[p.x-10,p.y+18,1],[p.x-W/2,p.y-H-14,0]],c=o.find(([x,y])=>x>4&&x+W<w-4&&!boxes.some(q=>(q[0]!==p.x-9||q[1]!==p.y-9)&&hit([x-2,y-2,x+W+2,y+H+2],q)))||o[1];put(p,...c)}}
function snapshot(){try{place(pose);gl.render(scene,cam);const c=document.createElement('canvas'),k=Math.min(1,1600/cv.width);c.width=cv.width*k;c.height=cv.height*k;c.getContext('2d').drawImage(cv,0,0,c.width,c.height);sessionStorage.setItem('arrive',JSON.stringify({id:aim,at:Date.now(),t:U.uTime.value,img:c.toDataURL('image/jpeg',.86)}))}catch(e){}}
async function open(id,href){if(aim)return;aim=id;hero.classList.add('going');const a=labels.find(x=>x.dataset.id===id);if(a)a.classList.add('picked');
 try{const P=await Promise.race([loadBeach(id),new Promise((_,x)=>setTimeout(()=>x(new Error('slow')),12000))]);show(P);await gl.compileAsync(scene,cam);await fly(BI[id].arrive||BI[id].pose,4600);snapshot()}catch(e){}location.href=href}

/* ---------- start ---------- */
const coastReady=loadCoast();
addEventListener('surf',()=>{const s=window.SURF;Object.assign(St,{ms:s.ms},ID?s.here:{});if(ID)relight();else{const b=aim&&s.breaks[aim];if(b)Object.assign(St,b)}dirty()});
if(window.SURF)dispatchEvent(new Event('surf'));
if(ID){const got=(()=>{try{const a=JSON.parse(sessionStorage.getItem('arrive'));sessionStorage.removeItem('arrive');return a&&a.id===ID&&Date.now()-a.at<15000?a:null}catch(e){return null}})();let end=BI[ID].pose;
 if(VIEWS)Object.assign(end={...end},viewPose(VIEWS[view]));pose={...end};size();loadBeach(ID).then(async P=>{show(P);relight();if(ocean){ocean.step(0);U.uTime.value=got?got.t:40;await setupViews()}place(pose);if(gl.compileAsync)await gl.compileAsync(scene,cam);if(got&&!VIEWS)U.uTime.value=got.t;else if(VIEWS&&got&&!calm.matches){pose={...BI[ID].arrive};fly(end,4200)}else if(!calm.matches&&!VIEWS){pose={...end,r:end.r*1.9,pitch:end.pitch+16};fly(end,3200)}requestAnimationFrame(()=>requestAnimationFrame(()=>hero.classList.add('ready')))}).catch(()=>document.body.classList.add('no3d'));
 // drag to look around; it stays within a believable drone path
 let s=null;hero.addEventListener('pointerdown',e=>{if(e.target.closest('a,button,input'))return;s=[e.clientX,e.clientY,...drag]});addEventListener('pointermove',e=>{if(!s||(e.pointerType==='touch'))return;drag=[clamp(s[2]+(e.clientX-s[0])*.0022,-.6,.6),clamp(s[3]+(e.clientY-s[1])*.0012,-.1,.4)];dirty()});addEventListener('pointerup',()=>{s=null});
 cv.addEventListener('webglcontextlost',()=>document.body.classList.add('no3d'))}
else{size();fit();coastReady.then(()=>{const id=sessionStorage.getItem('leave');sessionStorage.removeItem('leave');if(BI[id]){const end={...pose};pose=bound({x:BI[id].q[0],z:BI[id].q[1],r:6000,pitch:90,head:0});fly(end,2200)}dirty();setTimeout(()=>hero.classList.add('ready'),60)}).catch(()=>document.body.classList.add('no3d'));
 const set=z=>{zoomed=z;const from={...pose};fit();const to={...pose};pose=from;fly(to,1300);for(const b of document.querySelectorAll('[data-zoom]'))b.setAttribute('aria-pressed',b.dataset.zoom===z)};
 for(const b of document.querySelectorAll('[data-zoom]'))b.addEventListener('click',()=>set(b.dataset.zoom));
 layer.addEventListener('pointerover',e=>{const a=e.target.closest('.pin');if(a)loadBeach(a.dataset.id).catch(()=>{delete patches[a.dataset.id]})});
 layer.addEventListener('click',e=>{const a=e.target.closest('.pin');if(!a||e.metaKey||e.ctrlKey||e.shiftKey||e.button)return;e.preventDefault();const b=window.SURF.breaks[a.dataset.id];Object.assign(St,b);open(a.dataset.id,a.href)});
 let s=null;hero.addEventListener('pointerdown',e=>{if(e.target.closest('a,button')||aim)return;s=[e.clientX,e.clientY,pose.x,pose.z];if(e.pointerType!=='touch')hero.classList.add('grab')});
 addEventListener('pointermove',e=>{if(!s||flight||aim)return;const k=pose.r*Math.tan(cam.fov*R2/2)*2/hero.clientHeight;pose=bound({...pose,x:s[2]-(e.clientX-s[0])*k,z:e.pointerType==='touch'?s[3]:s[3]-(e.clientY-s[1])*k});dirty()});
 addEventListener('pointerup',()=>{s=null;hero.classList.remove('grab')});addEventListener('pointercancel',()=>{s=null})}
addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
document.addEventListener('click',e=>{if(e.target.closest('#back')&&ID)try{sessionStorage.setItem('leave',ID)}catch(x){}});
requestAnimationFrame(frame);
window.REAL.api={cam,St,relight,BI,get pose(){return pose},set pose(p){pose=p;dirty()},U,sea,gl,SHOT,ocean,on:()=>on,VIEWS,viewPose,get view(){return view}};
