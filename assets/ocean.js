// A closer, more physical ocean and sky, for views near the water. Only used on beaches that list "views" in shots.json.
// Wind waves: a sum of waves whose steepness follows the measured wind (Cox and Munk). Swell: travel times solved over
// the depth, so crests bend round the point and break where the water gets too shallow. Sky: scattered sunlight plus cloud volume.
import * as T from './three.js?v=0dad5972';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),TAU=Math.PI*2;
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};

export function makeOcean({gl,scene,cam,U,sea,UP,small}){
const HF=T.HalfFloatType,cam2=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2)),qs=new T.Scene();quad.frustumCulled=false;qs.add(quad);
const VS=`varying vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}`;
function pass(mat,rt,sc){const a=gl.getRenderTarget(),t=gl.toneMapping,ac=gl.autoClear;gl.toneMapping=T.NoToneMapping;gl.autoClear=false;quad.material=mat;rt.scissorTest=!!sc;if(sc)rt.scissor.set(...sc);gl.setRenderTarget(rt);gl.render(qs,cam2);gl.setRenderTarget(a);gl.toneMapping=t;gl.autoClear=ac}
const NOISE=`float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`;

/* ---------- wind waves: three tiles, from long chop down to ripples ---------- */
const NW=small?28:44,RES=small?128:256,CAS=[[221,.07,.75],[31.7,.75,6],[4.3,6,46]].map(([L,a,b])=>({L,a,b,w:Array.from({length:NW},()=>new T.Vector4),
 rt:new T.WebGLRenderTarget(RES,RES,{count:2,type:HF,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,generateMipmaps:true,depthBuffer:false,anisotropy:8})}));
const waveMat=new T.ShaderMaterial({glslVersion:T.GLSL3,depthTest:false,depthWrite:false,uniforms:{w:{value:CAS[0].w},L:{value:1},t:{value:0}},vertexShader:`out vec2 q;void main(){q=uv;gl_Position=vec4(position.xy,0.,1.);}`,
 fragmentShader:`in vec2 q;layout(location=0) out vec4 A;layout(location=1) out vec4 B;uniform vec4 w[${NW}];uniform float L,t;
 void main(){vec3 d=vec3(0.);vec2 s=vec2(0.);float J=0.;vec2 p=q*L;for(int i=0;i<${NW};i++){vec4 v=w[i];float k=length(v.xy),a=dot(v.xy,p)-sqrt(9.81*k)*t+v.w,c=cos(a),n=sin(a);
  d.y+=v.z*c;d.xz-=v.xy/k*v.z*n;s-=v.xy*v.z*n;J+=v.z*k*c;}A=vec4(d,J);B=vec4(s,dot(s,s),J);}`});
let wkey='';
function setWind(ws,wd){const key=ws.toFixed(0)+'|'+(wd/10|0);if(key===wkey)return;wkey=key;seed=11;const u=Math.max(1.2,ws*.447),mss=.003+.00512*u,kp=9.81/(u*u)*.75,total=Math.log(370/.25),to=(wd+180)*Math.PI/180;
 for(const c of CAS){const l=Math.log(c.b/c.a)/NW;c.w.forEach((v,i)=>{const k=c.a*Math.exp(l*(i+rnd())),sp=(rnd()+rnd()+rnd()-1.5)*(1.1+.35*Math.log(1+k)),a=to+sp,g=TAU/c.L;let m=Math.round(Math.sin(a)*k/g),n=Math.round(-Math.cos(a)*k/g);if(!m&&!n)m=1;
  const kk=Math.hypot(m,n)*g,cut=Math.exp(-1.25*Math.pow(kp/kk,2));v.set(m*g,n*g,Math.sqrt(2*mss*l/total*cut)/kk,rnd()*TAU)})}}

/* ---------- foam: a tile of lacy strands, made once ---------- */
const foam=new T.WebGLRenderTarget(1024,1024,{type:T.UnsignedByteType,wrapS:T.RepeatWrapping,wrapT:T.RepeatWrapping,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,depthBuffer:false,anisotropy:8});
pass(new T.ShaderMaterial({depthTest:false,vertexShader:VS,fragmentShader:`varying vec2 q;vec2 h2(vec2 p,float n){p=mod(p,n);p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
 float pn(vec2 p,float n){p*=n;vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i,n).x,h2(i+vec2(1,0),n).x,f.x),mix(h2(i+vec2(0,1),n).x,h2(i+vec2(1,1),n).x,f.x),f.y);}
 vec2 wo(vec2 p,float n){p*=n;vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);float d=length(g+h2(i+g,n)-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return vec2(a,b);}
 void main(){vec2 p=q+(vec2(pn(q,6.),pn(q+.37,6.))-.5)*.09+(vec2(pn(q,19.),pn(q+.71,19.))-.5)*.03;vec2 a=wo(p,9.),b=wo(p+.13,23.),c=wo(p+.41,57.);
 float l=(1.-smoothstep(0.,.34,a.y-a.x))*.5+(1.-smoothstep(0.,.42,b.y-b.x))*.34+(1.-smoothstep(0.,.5,c.y-c.x))*.2;float f=pn(q,5.)*.45+pn(q,11.)*.3+pn(q,37.)*.15+pn(q,90.)*.1;
 gl_FragColor=vec4(clamp(l*.62+f*.55,0.,1.),f,1.-c.x,1.);}`}),foam);

/* ---------- swell: how long each crest takes to arrive ---------- */
const N=small?256:384,tau=new T.DataTexture(new Float32Array(N*N*4),N,N,T.RGBAFormat,T.FloatType);tau.minFilter=tau.magFilter=gl.extensions.get('OES_texture_float_linear')?T.LinearFilter:T.NearestFilter;
const X=Object.assign(sea,{uTau:{value:tau},uC0:{value:18},uDir:{value:new T.Vector2(0,-1)},uTp:{value:12},uHs:{value:1},uSet:{value:Array(32).fill(1)},uFoam:{value:foam.texture},uMss:{value:.03},uSky:{value:null},uSE:{value:new T.Color},uAE:{value:new T.Color},uWs:{value:5},uDisc:{value:1},uEye:{value:new T.Vector3},
 a0:{value:CAS[0].rt.textures[0]},a1:{value:CAS[1].rt.textures[0]},b0:{value:CAS[0].rt.textures[1]},b1:{value:CAS[1].rt.textures[1]},b2:{value:CAS[2].rt.textures[1]}});
{let a=.5;for(let i=0;i<32;i++){a=.62+.38*Math.pow(.5+.5*Math.cos(TAU*i/8+(i>15?1.1:0)),1.6)+(rnd()-.5)*.22;X.uSet.value[i]=a}}
const speed=(h,Tp)=>{const c0=1.56*Tp,w=TAU/Tp;return c0*Math.pow(Math.tanh(Math.pow(w*w*h/9.81,.75)),2/3)};
let P=null,Dm=null,tkey='';
function setBeach(p,S,q){P=p;Dm=new Float32Array(N*N);let s2=3;const lump=(x,y)=>Math.sin(x*.021+1.3*Math.sin(y*.013))*Math.sin(y*.024+Math.sin(x*.017)*1.7);
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){const d=S[Math.min(q-1,j*q/N|0)*q+Math.min(q-1,i*q/N|0)]/UP,x=(i/N-.5)*p.half*2/UP,y=(j/N-.5)*p.half*2/UP;Dm[j*N+i]=d<0?.35:(.5+.0175*d+Math.max(0,d-400)*.008)*(1+.13*lump(x*.7,y*.7))}tkey=''}
function setSwell(sd,sp,H,tide){const key=[Math.round(sd/4),Math.round(sp),tide.toFixed(1)].join();X.uHs.value=clamp(H,.15,5);if(!P||key===tkey)return;tkey=key;const Tp=clamp(sp,6,20),a=(sd+180)*Math.PI/180,dx=Math.sin(a),dy=-Math.cos(a),cell=P.half*2/UP/N,c0=1.56*Tp,F=new Float32Array(N*N).fill(1e9),W=new Float32Array(N*N);X.uTp.value=Tp;X.uC0.value=c0;X.uDir.value.set(dx,dy);
 for(let i=0;i<N*N;i++)W[i]=cell/speed(Math.max(.35,Dm[i]+tide),Tp);const pl=(i,j)=>((i+.5-N/2)*dx+(j+.5-N/2)*dy)*cell/c0;
 for(let i=0;i<N;i++){if(dy>.02)F[i]=pl(i,0);if(dy<-.02)F[(N-1)*N+i]=pl(i,N-1);if(dx>.02)F[i*N]=Math.min(F[i*N],pl(0,i));if(dx<-.02)F[i*N+N-1]=Math.min(F[i*N+N-1],pl(N-1,i))}
 for(let k=0;k<8;k++){const ri=k&1,rj=k&2;for(let jj=0;jj<N;jj++){const j=rj?N-1-jj:jj;for(let ii=0;ii<N;ii++){const i=ri?N-1-ii:ii,o=j*N+i,x=Math.min(i?F[o-1]:1e9,i<N-1?F[o+1]:1e9),y=Math.min(j?F[o-N]:1e9,j<N-1?F[o+N]:1e9),w=W[o],m=Math.abs(x-y),t=m>=w?Math.min(x,y)+w:(x+y+Math.sqrt(2*w*w-m*m))/2;if(t<F[o])F[o]=t}}}
 const d=tau.image.data,g=(i,j)=>F[clamp(j,0,N-1)*N+clamp(i,0,N-1)];for(let j=0;j<N;j++)for(let i=0;i<N;i++){const k=((N-1-j)*N+i)*4;let gx=g(i+3,j)-g(i-3,j),gy=g(i,j+3)-g(i,j-3);const l=Math.hypot(gx,gy)||1;d[k]=(g(i,j)*4+(g(i-1,j)+g(i+1,j)+g(i,j-1)+g(i,j+1))*2+g(i-1,j-1)+g(i+1,j-1)+g(i-1,j+1)+g(i+1,j+1))/16;d[k+1]=Math.max(.35,Dm[j*N+i]+tide);d[k+2]=gx/l;d[k+3]=gy/l}tau.needsUpdate=true}
const warp=x=>x+.2*Math.sin(x*1.7)+.28*Math.sin(x*.61);
// the same crest height worked out here, so a floating camera can ride it
function lift(x,z,t){if(!P)return 0;const u=clamp((x-P.x0)/P.half*.5+.5,0,.999),v=clamp(.5-(z-P.z0)/P.half*.5,0,.999),k=((v*N|0)*N+(u*N|0))*4,d=tau.image.data,h=d[k+1],Tp=X.uTp.value,ph=warp((t-d[k])/Tp),n=Math.floor(ph+.5),xb=(ph-n)*speed(h,Tp)*Tp,H=X.uHs.value*X.uSet.value[((n%32)+32)%32]*1.3*clamp(Math.pow(12/h,.25),.8,1.5),w=clamp(Math.sqrt(1.33*h*h*h/Math.max(H,.2)),3,.16*speed(h,Tp)*Tp),c=1/Math.cosh(xb/w);return(H*c*c-.22*H)*UP}
const SURF=`uniform sampler2D uShore,uTau,a0,a1,b0,b1,b2,uFoam,uSky,uPhoto;uniform vec4 uBox;uniform vec2 uDir;uniform float uDisc,uC0,uTp,uHs,uMss,uWs,uTime,uCloud,uNight;uniform float uSet[32];uniform vec3 uSun,uSE,uAE;
vec2 puv(vec2 p){return vec2((p.x-uBox.x)/uBox.z*.5+.5,.5-(p.y-uBox.y)/uBox.z*.5);}
float edge(vec2 p){vec2 e=abs(p-uBox.xy)/uBox.z;return smoothstep(.99,.8,max(e.x,e.y));}
vec4 cubic(vec2 u){const float n=${N}.;vec2 x=u*n-.5,f=fract(x);x-=f;vec2 f2=f*f,f3=f2*f,w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3,h0=(x-.5+w1/g0)/n,h1=(x+1.5+w3/g1)/n;
 return g0.y*(g0.x*textureLod(uTau,h0,0.)+g1.x*textureLod(uTau,vec2(h1.x,h0.y),0.))+g1.y*(g0.x*textureLod(uTau,vec2(h0.x,h1.y),0.)+g1.x*textureLod(uTau,h1,0.));}
struct Wv{float y,foam,depth,lip,roll;vec2 dir;};
Wv surf(vec2 p){Wv o;vec2 m=(p-uBox.xy)/${UP.toFixed(4)};float e=edge(p),tc=dot(m,uDir)/uC0,h=45.;vec2 dir=uDir;if(e>0.){vec4 g=cubic(clamp(puv(p),.002,.998));tc=mix(tc,g.x,e);h=mix(45.,g.y,e);dir=normalize(mix(uDir,g.zw,e)+1e-5);}
 float ph=(uTime-tc)/uTp;ph=ph+.2*sin(ph*1.7)+.28*sin(ph*.61)+(vn(m/130.)-.5)*.1;float n=floor(ph+.5),s=ph-n;float om=6.28318/uTp,c=uC0*pow(tanh(pow(om*om*h/9.81,.75)),.6667),xb=s*c*uTp;
 float al=dot(m,vec2(-dir.y,dir.x));int si=int(mod(n,32.));float H=uHs*uSet[si]*(.66+.68*vn(vec2(al/85.,n*3.7)))*clamp(pow(12./h,.25),.8,1.5);
 float ratio=H/(.78*h),b=smoothstep(.92,1.12,ratio);H=mix(H,min(H,.62*h+.1),smoothstep(1.,1.7,ratio));float w=clamp(sqrt(1.33*h*h*h/max(H,.2)),3.,.16*c*uTp),wf=w*mix(1.,.5,smoothstep(.55,1.,ratio)),q=xb/(xb<0.?wf:w),ch=1./cosh(clamp(q,-9.,9.));
 o.y=H*ch*ch-.22*H*smoothstep(4.,14.,h);o.depth=h;o.dir=dir;float front=smoothstep(-wf*1.7,-wf*.75,xb);
 o.roll=b*front*exp(-max(xb,0.)/(w*1.1+3.));o.foam=clamp(b*front*(.6*exp(-max(xb,0.)/(c*uTp*.1))+.42*exp(-max(xb,0.)/(c*uTp*.6)))+o.roll,0.,1.);
 o.foam*=smoothstep(.5,.3,s);o.foam=max(o.foam,smoothstep(1.3,.5,h)*.5);o.lip=smoothstep(.78,.98,ratio)*(1.-b)*exp(-pow((xb+wf*.25)/(wf*.3+.4),2.));return o;}`;

/* ---------- sky: drawn once per change into a panorama, a slice per frame ---------- */
const PW=small?3072:6144,PH=small?384:768,mk=()=>new T.WebGLRenderTarget(PW,PH,{type:HF,wrapS:T.RepeatWrapping,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:false,depthBuffer:false});let pano=mk(),back=mk();
const D3=64,vol=(()=>{const d=new Uint8Array(D3**3*4),per=n=>{const a=new Float32Array(n**3);for(let i=0;i<a.length;i++)a[i]=rnd();return(x,y,z)=>{x*=n;y*=n;z*=n;const i=x|0,j=y|0,k=z|0,s=t=>t*t*(3-2*t),u=s(x-i),v=s(y-j),w=s(z-k),A=(p,q,r)=>a[((r%n)*n+(q%n))*n+p%n],l=(p,q,t)=>p+(q-p)*t;return l(l(l(A(i,j,k),A(i+1,j,k),u),l(A(i,j+1,k),A(i+1,j+1,k),u),v),l(l(A(i,j,k+1),A(i+1,j,k+1),u),l(A(i,j+1,k+1),A(i+1,j+1,k+1),u),v),w)}},
 cell=n=>{const a=new Float32Array(n**3*3);for(let i=0;i<a.length;i++)a[i]=rnd();return(x,y,z)=>{x*=n;y*=n;z*=n;const i=x|0,j=y|0,k=z|0;let m=9;for(let c=-1;c<2;c++)for(let b=-1;b<2;b++)for(let e=-1;e<2;e++){const o=((((k+c+n)%n)*n+(j+b+n)%n)*n+(i+e+n)%n)*3,dx=i+e+a[o]-x,dy=j+b+a[o+1]-y,dz=k+c+a[o+2]-z,q=dx*dx+dy*dy+dz*dz;if(q<m)m=q}return 1-Math.min(1,Math.sqrt(m))}},n4=per(4),n8=per(8),n16=per(16),c4=cell(4),c9=cell(9);
 for(let z=0,o=0;z<D3;z++)for(let y=0;y<D3;y++)for(let x=0;x<D3;x++,o+=4){const a=x/D3,b=y/D3,c=z/D3;d[o]=255*(n4(a,b,c)*.55+n8(a,b,c)*.3+n16(a,b,c)*.15);d[o+1]=255*c4(a,b,c);d[o+2]=255*c9(a,b,c);d[o+3]=255}
 const t=new T.Data3DTexture(d,D3,D3,D3);t.format=T.RGBAFormat;t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping;t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;return t})();
const SU={uSun:U.uSun,vol:{value:vol},cov:{value:.2},sunD:{value:new T.Vector3(0,1,0)},gain:{value:1},night:{value:0},nTop:{value:new T.Color('#070d1e')},nHor:{value:new T.Color('#1b2a47')}};
const skyMat=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:SU,vertexShader:VS,fragmentShader:`precision highp sampler3D;varying vec2 q;uniform sampler3D vol;uniform vec3 sunD,nTop,nHor;uniform float cov,gain,night;
 const float RE=6371e3,RA=6471e3,PI=3.14159265;const vec3 kR=vec3(5.5e-6,13.e-6,22.4e-6),kO=vec3(.65e-6,1.88e-6,.085e-6);const float kM=5.5e-6;
 vec2 rs(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c;return h<0.?vec2(1e9,-1e9):vec2(-b-sqrt(h),-b+sqrt(h));}
 vec3 dens(float h){return vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.));}
 vec3 trans(vec3 p,vec3 d){float t=rs(p,d,RA).y/10.;vec3 s=vec3(0.);for(int i=0;i<10;i++)s+=dens(max(0.,length(p+d*t*(float(i)+.5))-RE))*t;vec2 g=rs(p,d,RE-300.);float vis=g.y>0.&&g.x>0.?0.:1.;return exp(-(kR*s.x+kM*1.1*s.y+kO*s.z))*vis;}
 vec3 air(vec3 d,float tm){vec3 o=vec3(0.,RE+20.,0.);float t=min(rs(o,d,RA).y,tm),a=0.;vec3 R=vec3(0.),M=vec3(0.),acc=vec3(0.),ms=vec3(0.);float mu=dot(d,sunD),pr=3./(16.*PI)*(1.+mu*mu),g=.78,pm=3./(8.*PI)*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  for(int i=0;i<24;i++){float u=(float(i)+1.)/24.,b=t*u*u,dt=b-a;vec3 p=o+d*(a+b)*.5;a=b;vec3 k=dens(max(0.,length(p)-RE))*dt;acc+=k;vec3 T_=exp(-(kR*acc.x+kM*1.1*acc.y+kO*acc.z)),S=trans(p,sunD);R+=T_*S*k.x;M+=T_*S*k.y;ms+=T_*(kR*k.x+kM*k.y)*(S*.5+.5*smoothstep(-.12,.25,sunD.y));}
  return 20.*(R*kR*pr+M*kM*pm+ms*.034*vec3(.86,1.,1.22)*smoothstep(-.16,.12,sunD.y));}
 float cl(vec3 p,float f,bool fine){vec3 w=p/30000.;float big=texture(vol,vec3(w.x+w.z*.35,.31,w.z-w.x*.2)).r*.6+texture(vol,vec3(w.z*2.3+.3,.72,w.x*3.1)).r*.4;float c=smoothstep(.74-cov*.5,1.02-cov*.5,big+.03);if(c<=0.)return 0.;
  float top=.16+.84*pow(c,.8)*mix(1.,.55,cov),prof=smoothstep(0.,.07,f)*smoothstep(top,top*.45,f);if(prof<=0.)return 0.;
  vec3 k=p*vec3(1.,1.25,1.);float n=texture(vol,k/5200.).g*.5+texture(vol,k/2300.+.2).b*.34+texture(vol,k/1500.).r*.16;float d=prof*(.35+.65*c)-(1.-n)*mix(.78,.42,cov);
  if(fine&&d>0.)d-=((1.-texture(vol,k/690.).b)*.17+(1.-texture(vol,k/260.).b)*.1)*(1.-smoothstep(0.,.5,d));return clamp(d*3.4,0.,1.);}
 float hg(float m,float g){return(1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*m,1.5));}
 void main(){float az=(q.x-.5)*2.*PI,y=q.y*q.y,r=sqrt(1.-y*y);vec3 d=vec3(sin(az)*r,y,-cos(az)*r);vec3 c=air(d,1e9);
  // thin high cloud
  vec3 o=vec3(0.,RE+20.,0.);float t2=rs(o,d,RE+7500.).y;vec3 hp=o+d*t2;vec2 w=hp.xz/52000.;float ci=texture(vol,vec3(w.x*1.4,w.y*.35,.2)).r*.5+texture(vol,vec3(w.x*5.+w.y,w.y*1.2,.5)).r*.32+texture(vol,vec3(w.x*15.+w.y*4.,w.y*3.,.8)).r*.18;ci=smoothstep(.5,.78,ci+cov*.12)*(.22+.3*cov)*smoothstep(.0,.12,y);
  float mu=dot(d,sunD);vec3 sT=trans(vec3(0.,RE+7500.,0.),normalize(sunD+vec3(0.,.02,0.)));c=mix(c,sT*(1.1+2.*hg(mu,.7))*.62+c*.55,ci);
  // low cloud volume
  const float lo=1000.,hi=2100.;float a=rs(o,d,RE+lo).y,b=rs(o,d,RE+hi).y;b=min(b,a+16000.);vec3 S=vec3(0.),T0=trans(vec3(0.,RE+1500.,0.),sunD);float Tr=1.;vec3 up=air(vec3(0.,1.,0.),1e9)*1.1+air(normalize(vec3(-sunD.x,.25,-sunD.z)),1e9)*.55;float hz=exp(-a/42000.);
  if(a<150000.){const int ST=80;float dt=(b-a)/float(ST),j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);float ph=mix(hg(mu,.72),hg(mu,-.15),.45)*3.4+.12;
   for(int i=0;i<ST;i++){vec3 p=o+d*(a+(float(i)+.2+j*.6)*dt);float h=(length(p)-RE-lo)/(hi-lo);if(h<0.||h>1.)continue;vec3 k=vec3(p.x,p.y-RE,p.z);float n=cl(k,h,true);if(n>.01){float od=0.;for(int l=1;l<=5;l++){float s=float(l*l)*22.;vec3 g=k+sunD*s;od+=cl(g,(g.y-lo)/(hi-lo),false)*float(2*l-1)*22.;}
     float L=exp(-od*.022)+.32*exp(-od*.0045);vec3 e=T0*L*ph*5.2+mix(up,vec3(dot(up,vec3(.3,.5,.2))),cov*.75)*(.42+.58*h)*(.8+.9*cov*cov);float x=exp(-n*dt*.02);S+=Tr*(1.-x)*e;Tr*=x;if(Tr<.02)break;}}}
  c=mix(c,c*Tr+S,hz);
  c*=gain;vec3 nc=mix(nHor,nTop,pow(smoothstep(0.,.62,y),.55))*.9;vec3 cn=mix(nc,nc*.55+vec3(.010,.014,.024),(1.-Tr)*hz);
  vec2 s=vec2(az*560./PI*r,asin(y)*178.*PI),id=floor(s);uvec2 hq=uvec2(ivec2(id)+4096)*uvec2(1597334673u,3812015801u);uint hn=(hq.x^hq.y)*1597334673u;hn^=hn>>15;hn*=2246822519u;hn^=hn>>13;float hs=float(hn&0xffffffu)/16777215.;cn+=step(.9965,hs)*smoothstep(.42,.0,length(fract(s)-.5))*Tr*hz*(1.-ci*2.)*(.1+fract(hs*7919.)*.9)*.9;
  gl_FragColor=vec4(min(mix(c*mix(vec3(1.),vec3(.8,1.,1.35),smoothstep(.0,-.08,sunD.y)),cn*vec3(1.05,.95,.72)+c*.5,night),vec3(40.)),1.);}`});
const SL=small?12:20;let slice=-1,first=true;
function skyDirty(){slice=0}
function skyStep(){if(slice<0)return false;const w=Math.ceil(PW/SL),n=first?SL:1;for(let i=0;i<n;i++,slice++)pass(skyMat,back,[slice*w,0,w,PH]);if(slice>=SL){slice=-1;first=false;gl.setRenderTarget(null);back.texture.generateMipmaps=true;pass(nil,back);back.texture.generateMipmaps=false;[pano,back]=[back,pano];X.uSky.value=pano.texture;bg.uniforms.uSky.value=pano.texture}return true}
const nil=new T.ShaderMaterial({depthTest:false,depthWrite:false,colorWrite:false,vertexShader:VS,fragmentShader:'void main(){gl_FragColor=vec4(0.);}'});
const SKY=`vec3 skyAt(vec3 d,float lod){float y=max(d.y,0.);return textureLod(uSky,vec2(atan(d.x,-d.z)/6.2831853+.5,sqrt(y)*.985+.006),lod).rgb;}`;
const bg=new T.ShaderMaterial({depthTest:false,depthWrite:false,side:T.BackSide,uniforms:{uSky:{value:null},uSun:U.uSun,uSE:X.uSE,uDisc:X.uDisc,uNight:U.uNight,uRidge:{value:null},uRz:{value:new T.Vector2(0,0)}},vertexShader:`varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`,
 fragmentShader:`varying vec3 d;uniform sampler2D uSky,uRidge;uniform vec3 uSun,uSE;uniform vec2 uRz;uniform float uNight,uDisc;${SKY}void main(){vec3 v=normalize(d);vec3 c=skyAt(v,0.);float m=dot(v,uSun);c+=uSE*(smoothstep(.999955,.99998,m)*9.+pow(max(m,0.),1800.)*.25)*(1.-uNight)*uDisc*smoothstep(3.5,.6,dot(c,vec3(.33)));
 // far shore of the bay, at its true height above the horizon
 if(uRz.y>0.){float u=(degrees(atan(v.x,-v.z))-uRz.x+360.);u=mod(u,360.)/uRz.y;if(u<1.){vec2 g=texture2D(uRidge,vec2(u,.5)).rg;float el=degrees(asin(v.y)),px=fwidth(el);float k=smoothstep(g.x+px*.7,g.x-px*.7,el)*step(.003,g.x);vec3 far=mix(skyAt(normalize(vec3(v.x,.012,v.z)),3.)*vec3(.4,.53,.7),skyAt(normalize(vec3(v.x,.012,v.z)),3.),clamp(g.y*.5,0.,.55));c=mix(c,far,k);}}
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});

/* ---------- the water surface ---------- */
const mat=new T.ShaderMaterial({uniforms:X,transparent:true,side:T.DoubleSide,vertexShader:`varying vec3 vW;varying vec2 vP;uniform vec3 uEye;${NOISE}${SURF}
 void main(){vec4 w=modelMatrix*vec4(position,1.);vec2 p=w.xz;vP=p;float r=length(p-uEye.xz);vec2 m=(p-uBox.xy)/${UP.toFixed(4)};if(r<9000.){Wv s=surf(p);float k=smoothstep(3400.,1300.,r);float g=.7+.6*vn(m/190.+uTime*.01);
  float l0=log2(max(r*.006/.86,1.)),l1=log2(max(r*.006/.124,1.));vec3 D=textureLod(a0,m/${CAS[0].L}.,l0).xyz*g+textureLod(a1,m/${CAS[1].L.toFixed(1)},l1).xyz*g*smoothstep(400.,150.,r);float sh=smoothstep(.4,3.,s.depth);
  float churn=(textureLod(uFoam,m/14.+uTime*.02,4.).g-.42)*1.7+(textureLod(uFoam,m/5.+uTime*.04,4.).b-.6)*.5;
  w.y+=(s.y+D.y*sh+s.roll*churn*(.35+s.y*.28))*k*${UP.toFixed(4)};w.xz+=(D.xz*.8*sh-s.dir*s.y*-.55*smoothstep(1.,.2,abs(s.lip-.6)+s.roll*.4))*k*${UP.toFixed(4)};}
  vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
 fragmentShader:`varying vec3 vW;varying vec2 vP;${NOISE}${SURF}${SKY}
 void main(){vec2 p=vP,m=(p-uBox.xy)/${UP.toFixed(4)};vec3 to=vW-cameraPosition;float r=length(to);vec3 V=-to/r;Wv w=surf(p);
 float s=.35+r*.0014;Wv wa=surf(p+vec2(s,0.)),wb=surf(p+vec2(0.,s));vec2 g=vec2(wa.y-w.y,wb.y-w.y)/s*${UP.toFixed(4)}*smoothstep(4200.,1300.,r);
 float gu=.7+.6*vn(m/190.+uTime*.01);gu*=mix(.75,1.15,vn(m/47.-uTime*.02));vec4 q0=texture2D(b0,m/${CAS[0].L}.),q1=texture2D(b1,m/${CAS[1].L.toFixed(1)}),q2=texture2D(b2,m/${CAS[2].L.toFixed(1)}+.31);
 vec2 rip=(q0.xy+q1.xy+q2.xy)*gu;float var=(max(q0.z-dot(q0.xy,q0.xy),0.)+max(q1.z-dot(q1.xy,q1.xy),0.)+max(q2.z-dot(q2.xy,q2.xy),0.))*gu*gu+.0016+uMss*.16;
 float clean=1.-.45*smoothstep(.4,2.,w.y)*smoothstep(12.,4.,w.depth);g+=rip*clean;
 // seen low across the water, only the sides of waves that face you are visible
 float gr=max(V.y,.0);vec2 vh=normalize(V.xz+1e-5);float sg=sqrt(var);g-=vh*sg*.95*exp(-gr/(sg*1.6));vec3 n=normalize(vec3(-g.x,1.,-g.y));float nv=max(dot(n,V),.0);if(nv<.02){n=normalize(n+V*(.02-nv));nv=.02;}
 float F=.02+.98*pow(1.-nv,5.*exp(-2.69*sg))/(1.+22.7*pow(sg,1.5));vec3 R=reflect(-V,n);float low=smoothstep(.0,-.25,R.y);R.y=abs(R.y)*.6+.012;R=normalize(R);vec3 refl=skyAt(R,clamp(2.2+log2(1.+sg*42.),0.,8.));
 // light coming back out of the water: green-blue here, brighter through thin crests with the sun behind them
 float sun=max(uSun.y,0.);vec3 deep=vec3(.0065,.034,.042),body=deep*(uAE*1.35+uSE*(.14+.5*sun));float shal=smoothstep(7.,.8,w.depth);body=mix(body,vec3(.05,.095,.082)*(uAE+uSE*(.1+.5*sun)),shal*.6);
 float hgt=clamp(w.y*.34+(q0.w+q1.w)*.35,0.,1.6),thr=pow(max(dot(normalize(vec3(-V.x,0.,-V.z)),normalize(vec3(uSun.x,0.,uSun.z)+1e-4)),0.),3.);body+=vec3(.017,.075,.056)*hgt*(.55+.6*vn(vec2(dot(m,vec2(-w.dir.y,w.dir.x))/1.7,w.y*.9+dot(m,w.dir)*.12)))*(uSE*(.08+.75*thr*(1.-sun*.6))+uAE*.45);
 if(V.y>.25){vec3 ph=textureLod(uPhoto,puv(p),2.6).rgb;float lum=dot(ph,vec3(.3,.6,.1));ph=mix(ph*vec3(.5,.72,.74),vec3(.03,.1,.108),smoothstep(.06,.36,lum)*.9);body=mix(body,ph*(uAE*.75+uSE*sun*.36),edge(p)*smoothstep(.25,.7,V.y)*.62);}
 vec3 c=mix(body,mix(refl,body*1.6+refl*.18,low*.75),F);
 vec3 h=normalize(V+uSun);vec2 z=-h.xz/max(h.y,.05)-g;float gv=var+.0009;float D=exp(-dot(z,z)/gv)/(3.14159*gv);float Fh=.02+.98*pow(1.-max(dot(h,V),0.),5.);c+=uSE*min(D*Fh/(4.*max(nv,.12)*pow(max(h.y,.3),4.)),26.)*smoothstep(-.03,.05,uSun.y)*(1.-uNight*.55)*.55*uDisc;
 // white water: a thick roller at the front, strands behind it, and a few whitecaps when it is windy
 float fr=smoothstep(900.,200.,r);vec2 fm=m+w.dir*w.y*2.1;float f1=texture2D(uFoam,fm/23.+rip*.05).r,f2=texture2D(uFoam,fm/6.1+.37).r,f3=texture2D(uFoam,fm/71.).g;float lace=mix(f1,f1*.55+f2*.5,fr);
 float sd1=texture2D(uShore,puv(p)).x,al1=vn(m*.021)*.6+vn(m*.075)*.4,pu=.5+.5*sin(6.28318*(uTime/uTp-al1*1.6)-1.2);float shore=edge(p)*smoothstep(3.+13.*al1+6.*pu,-2.,sd1)*(.3+.42*al1+.2*pu);
 float cap=smoothstep(.55,1.05,(q0.w+q1.w)*gu+(uWs-15.)*.03)*smoothstep(9.,20.,uWs)*.75;float cv=clamp(w.foam*(.72+.62*f3)+w.lip*.55,0.,1.);cv=max(max(cv,cap),shore);
 float a=smoothstep(1.02-cv,1.34-cv*1.05,lace+.16);a=mix(a,cv*(.45+.75*f3),smoothstep(450.,1500.,r)*.6);a=max(a,smoothstep(.5+.35*(1.-f2),.98,w.roll)*(.7+.3*f1));
 
 #define FB(x) (texture2D(uFoam,(x)/2.6).b*.45+texture2D(uFoam,(x)/9.+.2).b*.5+texture2D(uFoam,(x)/17.).g*.9)
 float bump=FB(fm)/1.2;vec2 sd=normalize(uSun.xz+1e-4);float rel=(FB(fm)-FB(fm+sd*.45))*mix(.35,1.,smoothstep(.2,.9,w.roll))*fr;vec3 fn=normalize(vec3(-g.x*1.1-dFdx(bump)*0.,1.,-g.y*1.1));float lit=clamp(dot(fn,uSun)*.62+.34+rel*.55,0.05,1.);vec3 white=vec3(.80,.84,.86)*(uAE*.72+uSE*lit*.27)*(.5+.62*bump+rel*.35);
 // water stays milky just under fresh foam
 c=mix(c,(vec3(.10,.2,.19)*(uAE*.8+uSE*.2*(.3+sun))),clamp(w.foam*.55,0.,.5)*(1.-F));c=mix(c,white,clamp(a,0.,1.)*.95);
 // air between here and there
 vec3 hd=normalize(vec3(to.x,.018*r,to.z));vec3 hc=skyAt(hd,4.);c=mix(c,hc,(1.-exp(-r/30000.)));
 float al=mix(1.,smoothstep(-9.,2.,sd1),edge(p));gl_FragColor=vec4(min(c,vec3(30.)),al);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
// rings of points round the camera, dense up close and stretching to the horizon
function rings(ang,na,nr,r0,r1){const far=36,p=new Float32Array((na+1)*(nr+far)*3),ix=new Uint32Array(na*(nr+far-1)*6);let k=0;for(let j=0;j<nr+far;j++){const r=j<nr?r0*Math.pow(r1/r0,j/(nr-1)):r1*Math.pow(150000/r1,(j-nr+1)/far);for(let i=0;i<=na;i++){const a=(i/na-.5)*ang;const q=j?r:0;p[k++]=Math.sin(a)*q;p[k++]=0;p[k++]=-Math.cos(a)*q}}k=0;
 for(let j=0;j<nr+far-1;j++)for(let i=0;i<na;i++){const a=j*(na+1)+i,b=a+na+1;ix[k++]=a;ix[k++]=a+1;ix[k++]=b;ix[k++]=b;ix[k++]=a+1;ix[k++]=b+1}const g=new T.BufferGeometry;g.setAttribute('position',new T.BufferAttribute(p,3));g.setIndex(new T.BufferAttribute(ix,1));return g}
const fan=new T.Mesh(rings(2.3,small?260:620,small?300:620,.8,3500),mat),disc=new T.Mesh(rings(TAU,small?360:760,small?260:460,8,4000),mat);for(const m of[fan,disc]){m.renderOrder=3;m.frustumCulled=false;m.visible=false;scene.add(m)}
const dv=new T.Vector3;
return{bg,X,setBeach,lift,rings:[fan,disc],mat,SU,
 light({sun,deg,cloud,ws,wd,sd,sp,sh,tide}){setWind(ws,wd);setSwell(sd,sp,sh,tide);X.uWs.value=ws;const u=ws*.447;X.uMss.value=.003+.00512*u;SU.sunD.value.copy(sun);SU.cov.value=cloud;{const x=clamp((cloud-.6)/.32,0,1);X.uDisc.value=1-x*x*(3-2*x)}const nt=clamp((-1-deg)/9,0,1);SU.night.value=nt*nt*(3-2*nt);SU.gain.value=.43*(1+5*Math.pow(clamp((9-deg)/16,0,1),2));
  // sunlight after its path through the air, and light from the whole sky
  const el=Math.max(deg,-1),am=1/(Math.sin(el*Math.PI/180)+.15*Math.pow(el+3.885,-1.253)),t=[.044,.104,.18].map((k,i)=>Math.exp(-(k+[.03,.034,.04][i])*am)),day=clamp((deg+1.2)/3.5,0,1),g=1+1.3*Math.pow(clamp((9-deg)/12,0,1),2),thick=1-.8*Math.pow(cloud,1.7);
  X.uSE.value.setRGB(...t.map((v,i)=>v*3.4*g*thick*day+[.16,.2,.3][i]*.9*SU.night.value));const am2=clamp((deg+7)/22,0,1),b=.10+.62*am2;X.uAE.value.setRGB(b*(.80+.25*cloud),b*(.95+.1*cloud),b*1.15);skyDirty()},
 step(t){for(const c of CAS){waveMat.uniforms.w.value=c.w;waveMat.uniforms.L.value=c.L;waveMat.uniforms.t.value=t;waveMat.uniformsNeedUpdate=true;pass(waveMat,c.rt)}return skyStep()},
 follow(level){cam.getWorldDirection(dv);const hi=cam.position.y-level>150||dv.y<-.75;fan.visible=!hi;disc.visible=hi;for(const m of[fan,disc]){m.position.set(cam.position.x,level,cam.position.z)}fan.rotation.y=Math.atan2(-dv.x,-dv.z);X.uEye.value.copy(cam.position)},
 get busy(){return slice>=0}}}
