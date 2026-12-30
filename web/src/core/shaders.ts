// The mind: points of light and threads. Everything that moves is worked out here, in the graphics chip.
// What Jarvis does shows in shapes too, never only in colours: a wave while somebody talks, small minds for several jobs, a question mark or a letter when he needs a yes.

const COMMON = /* glsl */ `
precision highp float;
uniform mat3 uRot, uTurn; uniform float uSwim; uniform vec2 uCenter, uR; uniform float uDist, uClock, uTime, uInk; uniform vec4 uFire[14]; uniform vec3 uCool, uW1, uW2, uW3;
/* The figure turns around its own axis and leans; some swim: a slow wave runs down through them. */
vec3 pose(vec3 p){ if(uSwim>0.){ float s=sin(uTime*1.7+p.y*2.4); p.xz*=1.+uSwim*.1*s; p.y+=uSwim*.03*cos(uTime*1.7); } return uTurn*p; }
vec3 place(vec3 p, vec2 off){ vec3 q=uRot*p; float d=uDist-q.z; return vec3(uCenter+(q.xy*uDist/max(d,.15)+off)*uR, d); }
/* A thought lights its place up, and a ring runs from there over the surface. */
float heat(vec3 p, float who, float many){ float h=0.; for(int i=0;i<14;i++){ vec4 f=uFire[i]; if(f.w<0.) continue; if(many>.5 && mod(float(i),many)!=who) continue; float d=distance(p,f.xyz), r=(d-f.w*.95)/.055;
  h+=exp(-d*d*19.)*exp(-f.w*1.15)*min(1.,f.w*9.)+.75*exp(-r*r)*exp(-f.w*2.3)*smoothstep(0.,.12,d); } return h; }
vec3 warm(float h){ return h*(h<.5?mix(uW1,uW2,h*2.):mix(uW2,uW3,min(1.,h-.5))); }`;

export const pointVert = /* glsl */ `${COMMON}
in vec3 aPos, aNor, bPos, bCol; in float aW, aGlow; in vec2 aSeed;
uniform float uPx, uM, uMany, uSize, uWave, uSpec[8], uLoose, uBlocks, uGo, uGain; uniform vec3 uFrom, uP, uQ, uAttnC; uniform vec4 uJobs[8]; uniform float uCount;
out vec4 vC;
vec3 swirl(vec3 p,float t){ return vec3(sin(p.y*2.7+t+aSeed.x*6.)+cos(p.z*3.1-t),sin(p.z*2.9+t*1.1)+cos(p.x*2.3+t+aSeed.y*6.),sin(p.x*3.3-t)+cos(p.y*2.1+t*.9)); }
void main(){
  float d=aSeed.x*.55, m=smoothstep(d,d+.45,uM), go=sin(3.14159*m), who=min(floor(aSeed.x*uCount),uCount-1.), many=uMany>.5?uCount:0.;
  float len=length(aNor); vec3 nor=uTurn*aNor, n=normalize(nor+1e-5)*len*(1.-m);
  vec3 p=pose(aPos); float h=heat(p,who,many)*(.35+aW)+max(aGlow,0.)*(.75+.25*sin(uTime*(.6+aSeed.x)+aSeed.y*40.));
  /* somebody talks: the voice runs over the folds from where it is heard or made */
  float away=length(p-uFrom); int band=int(clamp(away*4.,0.,7.)); p+=n*uWave*(.02+.06*uSpec[band])*sin(away*17.-uClock*9.);
  p=mix(p,floor(p*24.+.5)/24.,uBlocks*(1.-m));
  p+=swirl(p*.9,uTime*.6)*(go*.24+uLoose*(.1+.4*aSeed.y))+swirl(p*2.,uTime*.35)*.005;
  p=mix(p,bPos,m);
  vec2 off=vec2(0.); float job=1.; if(uMany>0.){ vec4 j=uJobs[int(who)]; p*=mix(1.,aGlow<0.?1.:uSize,uMany*(1.-m)); if(aGlow>=0.){ off=j.xy*uMany*(1.-m); job=mix(1.,.45+j.w,uMany); } }
  vec3 v=place(p,off), r=uRot*nor; float face=r.z, rim=len<.1?.5:pow(max(0.,1.-abs(face)),2.2), vis=len<.1?.7:mix(.012,1.,smoothstep(-.12,.3,face)), key=len<.1?0.:max(0.,dot(r,normalize(vec3(-.55,.65,.55))));
  float body=aW*aW*(.13+1.25*key*key+.55*rim)*vis*job, hot=h*job, own=1.-min(.85,hot);
  vec3 light=uCool*body*own+warm(hot)*1.25*mix(.12,1.,vis); vec3 ink=mix(uCool,uW1,min(1.,hot*1.4)); float a=clamp((body*2.2+hot*.8)*vis,0.,.9);
  /* the other shape: a picture in its own colours, or a sign in the warning colour */
  vec3 other=bCol.r<0.?uAttnC*bCol.g*1.6:bCol; light=mix(light,other,m); ink=mix(ink,bCol.r<0.?uAttnC:pow(min(bCol/1.9,1.),vec3(1./2.2)),m); a=mix(a,bCol.r<0.?bCol.g+.2:.85,m);
  /* one thought leads to the next: a train of light runs through the inside from place to place */
  if(uGo>0. && uGo<1. && aSeed.y<.05){ float k=fract(aSeed.y*977.), t=uGo*1.45-aSeed.x*.45, u=clamp(t,0.,1.); vec3 e=uP*.96, f=uQ*.96, c=(uP+uQ)*.16+vec3(0.,.12,.1), q=mix(mix(e,c,u),mix(c,f,u),u);
    q+=vec3(sin(k*40.+u*7.),cos(k*70.+u*6.),sin(k*90.))*.045*sin(u*3.14159)*(.12+aSeed.x); if(t>0. && t<1. && uMany<.5 && uM<.1){ v=place(q,vec2(0.)); float s=1.25*pow(1.-aSeed.x,1.7)+.07; light=warm(1.5-aSeed.x*.7)*s; ink=uW1; a=min(1.,s); hot=1.; } }
  float blur=abs(v.z-uDist+.34), s=(1.15+min(1.,hot)*1.6+go*.7)*(.65+.9*aSeed.y*aSeed.y)*3.2/v.z, c=s+blur*blur*3.4, px=c*uPx, one=min(1.,s*s/(c*c))*min(1.,px*px)*smoothstep(.15,.7,v.z)*(.9+.3*sin(uTime*(1.+aSeed.y*3.)+aSeed.x*60.));
  gl_Position=vec4(v.xy,0.,1.); gl_PointSize=clamp(px,1.,64.); vC=uInk>.5?vec4(ink,1.)*a*min(1.,one*uGain*2.):vec4(light*one*uGain,0.);
}`;
export const pointFrag = /* glsl */ `precision highp float; in vec4 vC; out vec4 o; void main(){ o=vC*smoothstep(.5,.12,length(gl_PointCoord-.5)); }`;

export const lineVert = /* glsl */ `${COMMON}
in vec3 aPos; in vec2 aRun; uniform float uShow, uThin, uAct; out vec4 vC;
void main(){ vec3 q=pose(aPos), v=place(q,vec2(0.)); gl_Position=vec4(v.xy,0.,1.); float h=min(1.4,heat(q,0.,0.)), sp=.16+.3*fract(aRun.y*37.), dir=aRun.y>.5?1.:-1., u=fract(aRun.x*dir-uTime*sp*(.6+uAct)+aRun.y*13.), run=pow(u,30.)*step(fract(aRun.y*91.),.03+.1*uAct), k=uShow*uThin*smoothstep(.3,1.1,v.z);
  vC=uInk>.5?vec4(mix(uCool,uW1,min(1.,h+run)),1.)*min(.8,.02+h*.09+run*.5)*k:vec4((uCool*.0035+warm(h)*.055+warm(.9)*run*.42)*k,0.); }`;
export const lineFrag = /* glsl */ `precision highp float; in vec4 vC; out vec4 o; void main(){ o=vC; }`;

export const flatVert = /* glsl */ `in vec2 aPos; out vec2 vUv; void main(){ vUv=aPos; gl_Position=vec4(aPos,0.,1.);} `;
export const bgFrag = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform vec2 uCenter,uR; uniform float uInk,uAttn; uniform vec3 uBg,uBg2,uAttnC;
void main(){ vec2 p=(vUv-uCenter)/uR; float r2=dot(p,p); vec3 c=mix(uBg,uBg2,exp(-r2*.42)); if(uInk<.5) c+=uAttnC*uAttn*(.0015+.012*exp(-r2*.4)); else c=mix(c,uAttnC,uAttn*.06*exp(-r2*.3)); o=vec4(c,1.); }`;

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
