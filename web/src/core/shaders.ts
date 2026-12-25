// All geometry is procedural: a filament is an instanced ribbon, evaluated in the vertex shader.
// Every state is a different SHAPE (never just a different colour), so state is readable without colour.
export const SHAPES = { halo: 0, iris: 1, knot: 2, voice: 3, swarm: 4, bipyramid: 5 } as const;

// A root or a power of a number below zero is no number. Some drawing programs turn that into 0, others keep it, and then it stays as a black spot. The middle, where threads are seen from their end, is the place for it. So every such place is kept at 0 or above.
export const strandVert = /* glsl */ `
precision highp float;
#define PI 3.14159265
#define TAU 6.2831853
in float aT; in float aSide;           // per-vertex of the ribbon
in vec4 iSeed; in float iPhi;          // per-filament
uniform float uTime, uClock, uSpin, uFlow, uTwist, uBreath, uLevel, uBass, uTreble, uFracture, uWidth, uPx, uGather;
uniform int uA, uB; uniform float uMix;
uniform float uSpec[32];
uniform vec4 uAgents[8]; uniform int uAgentCount;
uniform vec2 uRes;
uniform mat4 uVP; uniform vec3 uCam;
out float vT, vSide, vDepth, vSpec, vRim, vAAw, vEdge; flat out float vSeed, vAgent; out vec3 vPos;

float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
mat3 rx(float a){float c=cos(a),s=sin(a);return mat3(1,0,0,0,c,s,0,-s,c);}
mat3 rz(float a){float c=cos(a),s=sin(a);return mat3(c,s,0,-s,c,0,0,0,1);}
float spec(float x){ x=clamp(x,0.,1.)*30.999; int i=int(x); return mix(uSpec[i],uSpec[i+1],smoothstep(0.,1.,fract(x))); }
vec3 warp(vec3 p,float k){ return vec3(
  sin(p.y*2.1+uTime*.31+k)+.5*sin(p.z*4.3-uTime*.23),
  sin(p.z*2.3-uTime*.27+k*1.3)+.5*sin(p.x*3.9+uTime*.19),
  sin(p.x*1.9+uTime*.22-k)+.5*sin(p.y*4.7-uTime*.29)); }

vec3 halo(float t){                    // idle: a calm magnetosphere
  float th=PI*(.025+.95*t), sh=pow(iSeed.x,.65);
  float L=mix(.42,1.36,sh)*(1.+uBreath*.045*sin(uTime*.7-sh*2.4));
  float r=L*pow(sin(th),1.28);
  float ph=iPhi+uSpin*(1.35-sh*.5)+(t-.5)*(uTwist+sh*1.1);
  vec3 p=r*vec3(sin(th)*cos(ph),cos(th)*1.02,sin(th)*sin(ph));
  return rz(-.24)*(rx(.52)*p);
}
vec3 iris(float t){                    // listening: opens toward you; sound falls in from the rim
  float u=t, sh=iSeed.x;
  float rho=mix(.1+.16*sh,.86+.5*sh*sh,pow(u,.9));
  float ph=iPhi+uSpin*.35+(1.-u)*(2.1+.5*uTwist)+sh*.12;
  float wave=sin(u*9.+uTime*3.6)*exp(-1.6*abs(u-.62));
  float z=-1.05*pow(max(0.,1.-u),1.7)+.28*sh + wave*uLevel*.2;
  rho*=1.+uLevel*.1*(1.-u)+wave*uLevel*.04;
  // rim petals carry the mic spectrum
  rho+=u*u*spec(abs(fract(iPhi/TAU*2.)*2.-1.))*.36;
  return rz(.1)*(rx(.2)*vec3(rho*cos(ph),rho*sin(ph),z));
}
vec3 knotC(float u){ float q=3.*u,p=2.*u; float R=.8+.31*cos(q); return vec3(R*cos(p),R*sin(p),.42*sin(q)); }
vec3 knot(float t){                    // thinking: the field folds into a knot that never repeats its light
  float u=iPhi+uTime*.1+uSpin*.2+t*(1.1+1.5*iSeed.y);
  vec3 c=knotC(u), T=normalize(knotC(u+.02)-c);
  vec3 n=normalize(vec3(cos(3.*u)*cos(2.*u),cos(3.*u)*sin(2.*u),sin(3.*u))); vec3 b=cross(T,n);
  float a=iSeed.z*TAU+u*3.*(1.+uTwist*.2)+uTime*.4;
  float w=mix(.03,.235,pow(iSeed.x,.7))*(1.+.35*sin(u*4.-uTime*1.3))*sin(PI*clamp(t,.0,1.)*.94+.09);
  return rz(uTime*.05)*(rx(-.38)*(c+w*(cos(a)*n+sin(a)*b)));
}
vec3 voice(float t){                   // speaking: a corolla facing you; petal length around the clock IS the live spectrum, mirrored left/right
  float th=PI*(.05+.88*t), sh=pow(iSeed.x,.42);
  float a=abs(mod(iPhi-PI*.5,TAU)-PI)/PI;                       // 0 bottom (low notes) .. 1 top (high notes), mirrored
  float sg=mod(iPhi-PI*.5,TAU)>PI?1.:-1.;
  float ph=iPhi+sg*(t-.5)*(.35+.2*uTwist);                       // petals lean symmetrically
  float e=spec(.04+a*.84);
  float L=mix(.3,.84,sh)+e*mix(.05,.95,sh*sh*sh);
  float out_=sin(t*7.-uTime*5.-sh*2.)*uLevel;                 // sound leaving
  float r=L*pow(sin(th),1.12)*(1.+.045*out_);
  vec3 p=vec3(r*sin(th)*cos(ph),r*sin(th)*sin(ph),r*cos(th)*.75+.08*out_*sin(th)+.3*r*r*sin(th));
  return rx(-.16)*p*1.02;
}
vec3 mini(float t,float L,float sq){ float th=PI*(.03+.94*t); float r=L*pow(sin(th),1.25); float ph=iPhi*1.+uTime*.35+(t-.5)*1.7; return r*vec3(sin(th)*cos(ph),cos(th)*sq,sin(th)*sin(ph)); }
vec3 swarm(float t){                   // working: exactly one body per real running agent, tethered to the parent
  int n=max(uAgentCount,1); float share=float(n)*mix(.17,.1,clamp(float(n)/8.,0.,1.)); 
  float pick=iSeed.w; if(uAgentCount==0||pick>=share){ return rz(-.2)*(rx(.55)*mini(t,mix(.16,.5,pow(iSeed.x,.7)),1.)); }
  int k=int(floor(pick/share*float(n))); vec4 A=uAgents[k]; float act=A.w;
  if(iSeed.y>.16){ float s=(.1+.235*pow(iSeed.x,.8))*(.72+.5*act); return A.xyz+rz(-.2+.35*sin(float(k)*2.1))*(rx(.55+.25*sin(float(k)*3.7+uTime*.2))*mini(t,s,1.15)); }
  // tether: a loose rope of a few strands with sag, carries the packets between parent and agent
  vec3 d=A.xyz; vec3 side=normalize(cross(d,vec3(.2,.3,1.))); float o=(iSeed.x-.5); float bow=sin(PI*t);
  vec3 q=d*mix(.2,.93,t)+side*bow*(.12*sin(float(k)*1.7+uTime*.5)+o*.13)+vec3(0,0,1)*bow*(iSeed.z-.5)*.2;
  return q+side*o*.06*cos(t*9.+uTime*1.5+iPhi);
}
vec3 bipyramid(float t){               // needs you: motion stops, edges harden
  float ph=iPhi, lay=floor(iSeed.x*3.)/3.; float sc=mix(.46,1.16,lay*1.5);
  float seg=TAU/4.; float f=mod(ph,seg)-seg*.5; float poly=cos(seg*.5)/cos(f);
  float y=1.-2.*t; float r=(1.-abs(y))*.78*poly*sc;
  ph+=uSpin*.22*(lay>.5?1.:-1.)+.785;
  return rx(.2)*vec3(r*cos(ph),y*1.24*sc,r*sin(ph));
}
vec3 shapeAt(int s,float t){
  if(s==0) return halo(t); if(s==1) return iris(t); if(s==2) return knot(t);
  if(s==3) return voice(t); if(s==4) return swarm(t); return bipyramid(t); }

vec3 P(float t){
  float m=smoothstep(0.,1.,clamp(uMix*1.6-iSeed.y*.6,0.,1.));   // filaments leave one by one
  vec3 p = m<=0.?shapeAt(uA,t): m>=1.?shapeAt(uB,t): mix(shapeAt(uA,t),shapeAt(uB,t),m);
  p*=1.+.35*sin(PI*m)*(iSeed.z-.35);
  p*=mix(1.,.72,uGather);
  p+=warp(p*(1.+iSeed.z*.15),iSeed.z*2.)*uFlow*.055*(.35+length(p));
  if(uFracture>0.){                                              // autonomy: organic -> assembled
    float g=mix(9.,17.,step(.5,hash(floor(p*2.2)+7.)));
    vec3 q=(floor(p*g)+.5)/g;
    vec3 c=floor(p*2.6); float bt=uTime*.55+hash(c)*7., b0=floor(bt), k=smoothstep(0.,.22,fract(bt));   // blocks slide, never pop
    float h0=hash(c+(b0-1.)*1.7), h1=hash(c+b0*1.7); vec3 dir3=vec3(hash(c+1.1),hash(c+2.3),hash(c+3.7))-.5;
    vec3 off=dir3*mix(step(.76,h0),step(.76,h1),k)*.42;
    p=mix(p,q+off,uFracture*step(iSeed.y,.35+.65*uFracture));
  }
  return p;
}
void main(){
  float e=.0045; vec3 p=P(aT), p2=P(aT+e);
  vec4 c=uVP*vec4(p,1.), c2=uVP*vec4(p2,1.);
  vec2 s=c.xy/c.w*uRes, s2=c2.xy/c2.w*uRes; vec2 dir=s2-s; float dl=length(dir); dir=dl>1e-4?dir/dl:vec2(1,0);
  float z=distance(uCam,p); float near=smoothstep(7.4,4.9,z);
  float taper=pow(max(0.,sin(PI*clamp(aT,0.,1.))),.35);
  float w=uWidth*mix(.55,1.85,near)*mix(.7,1.35,iSeed.z*iSeed.z)*uPx*taper;
  float draw=max(w,1.15);                                         // never thinner than ~1px: fade instead
  vAAw=draw;
  c.xy+=vec2(-dir.y,dir.x)*aSide*(draw+1.)/uRes*c.w;
  vec3 dp=p2-p; float dn=length(dp); vec3 T=dn>1e-6?dp/dn:vec3(0,1,0), V=normalize(uCam-p), Lg=normalize(vec3(-.5,.85,.55));
  float tl=dot(T,Lg), tv=dot(T,V);                                // Kajiya-Kay: silk, not neon tube
  vSpec=pow(clamp(sqrt(max(0.,1.-tl*tl))*sqrt(max(0.,1.-tv*tv))-tl*tv,0.,1.),14.);
  vRim=pow(max(0.,1.-abs(dot(normalize(p+1e-4),V))),2.);
  vEdge=0.; vT=aT; vSide=aSide*(draw+1.); vDepth=near*(w/draw); vSeed=iSeed.w; vPos=p;
  int n=max(uAgentCount,1); float share=float(n)*mix(.17,.1,clamp(float(n)/8.,0.,1.));
  vAgent=(uAgentCount>0&&iSeed.w<share)?uAgents[int(floor(iSeed.w/share*float(n)))].w:.55;
  gl_Position=c;
}`;

export const strandFrag = /* glsl */ `
precision highp float;
#define PI 3.14159265
in float vT, vSide, vDepth, vSpec, vRim, vAAw, vEdge; flat in float vSeed, vAgent; in vec3 vPos;
uniform float uTime, uClock, uGain, uPacket, uPacketSpeed, uDir, uLevel, uHot, uInk, uAttn;
uniform vec3 uDeep, uMid, uHotC, uAlt, uAttnC;
uniform vec4 uPulse[8];                 // x=start (clock s) y=strength z=direction w=kind(0 accent,1 alt,2 attn)
out vec4 o;
float hash1(float n){return fract(sin(n*91.7)*43758.5453);}
void main(){
  float aa=1.-smoothstep(vAAw-1.,vAAw+1.,abs(vSide));
  float ends=smoothstep(0.,.05,vT)*smoothstep(1.,.95,vT);
  // travelling light: one packet per filament, only as many lit as uPacket asks for
  float on=step(hash1(vSeed*13.1),uPacket);
  float ph=fract(vT*uDir-uTime*uPacketSpeed*(.55+.9*hash1(vSeed*3.7))+hash1(vSeed));
  float pk=on*(exp(-pow((ph-.9)*34.,2.))+.4*smoothstep(.35,.9,ph)*step(ph,.9)*.6);
  // real events: a shell of light crosses the whole body once
  vec3 ev=vec3(0.); float rad=length(vPos);
  for(int i=0;i<8;i++){ float dt=uClock-uPulse[i].x; if(dt<0.||dt>2.2||uPulse[i].y<=0.) continue;
    float front=uPulse[i].z>0.?dt*1.15:1.7-dt*1.15;
    float g=exp(-pow((rad-front)*7.,2.))*uPulse[i].y*smoothstep(2.2,1.2,dt);
    vec3 pc=uPulse[i].w<.5?uHotC:uPulse[i].w<1.5?uAlt:uAttnC; ev+=pc*g; }
  float seedB=hash1(vSeed*7.7);
  float body=mix(.05,.5,vDepth*vDepth)*(.25+.75*seedB*seedB);
  vec3 col=mix(uDeep,uMid,smoothstep(.12,.85,vDepth*.75+vSpec*.45+uLevel*.12+(seedB-.5)*.3));
  col=mix(col,uAlt,.8*step(.66,hash1(vSeed*5.1))*(1.-vSpec*.5));     // a minority of strands carry the second colour
  float heat=clamp(pow(vSpec,2.4)*.85*vDepth+uHot*.75*exp(-rad*4.2),0.,1.);
  col=mix(col,uHotC,heat);
  col=mix(col,uAttnC*(.45+.75*seedB),uAttn);
  vec3 lit=col*(body+vSpec*.95*(.2+1.1*vDepth))+mix(uMid,uHotC,.75)*pk*1.9*(.25+vDepth)+ev*.7;
  lit*=mix(1.,.45+vAgent,.6);
  float a=clamp((body*1.1+vSpec*.6*vDepth+pk*.6+dot(ev,vec3(.25)))*aa*ends,0.,1.);
  if(uInk>.5){ // daylight theme: ink on paper, not light on black
    vec3 ink=mix(uMid,uDeep,clamp(vSpec+vDepth*.6,0.,1.)); ink=mix(ink,uAttnC,uAttn*.8); ink=mix(ink,uAlt,clamp(pk+dot(ev,vec3(.4)),0.,1.));
    float ia=clamp(aa*ends*(.1+.55*vDepth*body*1.6+.5*vSpec+pk),0.,.92); o=vec4(ink*ia,ia); return; }
  if(any(isnan(lit))||any(isinf(lit))||isnan(a)) discard;             // better one bit of a thread less than a black hole in the light
  o=vec4(lit*uGain*aa*ends,a*.8);      // premultiplied; alpha <1 keeps it luminous but gives real occlusion
}`;

export const heartVert = /* glsl */ `in vec2 aPos; out vec2 vUv; void main(){ vUv=aPos; gl_Position=vec4(aPos,0.,1.);} `;
export const bgFrag = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o;
uniform vec2 uRes, uCenter; uniform float uClock,uHeart,uLevel,uScale,uInk,uAttn; uniform vec3 uBg,uBg2,uHotC,uMid,uAttnC,uDeep;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec2 p=(vUv-uCenter)*vec2(uRes.x/uRes.y,1.)/uScale; float r=length(p);
  float haze=n(p*1.6+uClock*.02)*.6+n(p*3.4-uClock*.03)*.4;
  vec3 c=mix(uBg2,uBg,smoothstep(.0,1.9,r+haze*.35));
  if(uInk<.5){
    vec3 hc=mix(uMid,uAttnC,uAttn);
    c+=mix(uDeep*.8,hc,.03+.5*uAttn)*.2*exp(-r*r*1.7)*(.4+haze)*(uHeart*.6+.35);
    c+=mix(uHotC,hc,.35)*uHeart*(.0085/(r*r*11.+.010));
  } else { c-=vec3(.05,.055,.05)*exp(-r*r*1.8)*haze; }
  o=vec4(c,1.);
}`;

export const dustVert = /* glsl */ `
precision highp float; in vec4 iSeed; uniform mat4 uVP; uniform float uTime,uPx,uLevel,uGather,uDir; uniform vec3 uCam; out float vA;
void main(){ float th=acos(1.-2.*iSeed.x), ph=iSeed.y*6.2831+uTime*.03*(1.+iSeed.z);
  float life=fract(iSeed.z-uDir*uTime*.03*(.4+iSeed.w)); float r=mix(1.0,2.9,life);
  vec3 p=r*vec3(sin(th)*cos(ph),cos(th)*.8,sin(th)*sin(ph));
  gl_Position=uVP*vec4(p,1.); float d=distance(uCam,p); vA=(.12+.5*iSeed.w*iSeed.w)*sin(3.1416*life);
  gl_PointSize=uPx*mix(1.,3.2,iSeed.w*iSeed.w)*5.5/d; }`;
export const dustFrag = /* glsl */ `precision highp float; in float vA; out vec4 o; uniform vec3 uMid; uniform float uInk;
void main(){ float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.1,d)*vA; o=uInk>.5?vec4(uMid*a*.5,a*.5):vec4(uMid*a*.55,0.); }`;

export const finalFrag = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tScene,tBloom; uniform float uBloom,uClock,uInk; uniform vec2 uRes;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){ vec2 uv=vUv*.5+.5; vec3 c=texture(tScene,uv).rgb; c=vec3(c.r>=0.?c.r:0.,c.g>=0.?c.g:0.,c.b>=0.?c.b:0.);
  if(uInk<.5){ c+=texture(tBloom,uv).rgb*uBloom; float pl=max(c.r,max(c.g,c.b)); vec3 hue=c/max(pl,1e-4); float tl=aces(vec3(pl)).r; c=mix(aces(c),hue*tl,.56); c=pow(c,vec3(1./2.2)); }
  c+=(h(gl_FragCoord.xy+fract(uClock)*61.)-.5)/255.*2.2; o=vec4(c,1.); }`;
export const downFrag = /* glsl */ `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tIn; uniform vec2 uTexel; uniform float uThresh;
void main(){ vec2 uv=vUv*.5+.5; vec2 d=uTexel*.5; vec3 c=texture(tIn,uv).rgb*4.; c+=texture(tIn,uv+d*vec2(1,1)).rgb+texture(tIn,uv+d*vec2(-1,1)).rgb+texture(tIn,uv+d*vec2(1,-1)).rgb+texture(tIn,uv-d).rgb; c/=8.;
  float l=max(c.r,max(c.g,c.b)); c*=uThresh>0.?smoothstep(uThresh,uThresh+.9,l):1.; o=vec4(min(c,vec3(12.)),1.);} `;
export const upFrag = /* glsl */ `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tIn; uniform vec2 uTexel; uniform float uK;
void main(){ vec2 uv=vUv*.5+.5; vec2 d=uTexel*.5; vec3 c=texture(tIn,uv+vec2(-d.x*2.,0)).rgb+texture(tIn,uv+vec2(d.x*2.,0)).rgb+texture(tIn,uv+vec2(0,d.y*2.)).rgb+texture(tIn,uv-vec2(0,d.y*2.)).rgb;
  c+=2.*(texture(tIn,uv+vec2(-d.x,d.y)).rgb+texture(tIn,uv+d).rgb+texture(tIn,uv+vec2(d.x,-d.y)).rgb+texture(tIn,uv-d).rgb); o=vec4(c/12.*uK,1.);} `;
