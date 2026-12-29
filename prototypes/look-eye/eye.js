/* The eye of Jarvis: one picture drawn by one program on the graphics chip. Every number below is a pure function of the time, so a film of it can be made picture by picture. */
const EYE_FRAG = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 uRes,uC,uGaze; uniform float uR,uT,uPupil,uOpen,uLevel,uSwirl,uTight,uGlow,uSee,uAsk; uniform vec3 uDeep,uMid,uHot,uBg; uniform vec4 uJob[4]; uniform float uJobs; uniform sampler2D uCam;
const float PI=3.14159265,TAU=6.2831853;
float h1(float n){return fract(sin(n*127.1)*43758.5453);} float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float pn(vec2 p,float per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=mod(i.x,per),b=mod(i.x+1.,per);return mix(mix(h2(vec2(a,i.y)),h2(vec2(b,i.y)),f.x),mix(h2(vec2(a,i.y+1.)),h2(vec2(b,i.y+1.)),f.x),f.y);}
float ridge(vec2 p,float per,float k){return pow(1.-abs(2.*pn(p,per)-1.),k);}
float ring(float r,float at,float w){return exp(-pow((r-at)/w,2.));}
vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){
  vec2 q=(gl_FragCoord.xy-uC)/uR; float px=1./uR, r=length(q), a=atan(q.y,q.x); vec3 c=vec3(0.);
  // the room: a slow haze that takes its light from the eye
  vec2 s=gl_FragCoord.xy/uRes.y; float haze=pn(s*2.2+vec2(uT*.018,0.),64.)*.6+pn(s*5.1-vec2(0.,uT*.03),64.)*.4;
  c=uBg*(.55+.45*haze)+mix(uDeep,uMid,.25)*(.3*exp(-r*1.5)+.035*exp(-r*.45))*(.55+.9*haze)*uGlow;
  for(int l=0;l<2;l++){float k=l==0?26.:44.;vec2 g=s*k+vec2(uT*(.05+.05*float(l)),uT*.09);vec2 id=floor(g);float n=h2(id+float(l)*9.);if(n>.984){vec2 d=fract(g)-.5-.3*vec2(h1(n*91.)-.5,h1(n*47.)-.5);float tw=.5+.5*sin(uT*(.6+n*2.)+n*400.);c+=uHot*exp(-dot(d,d)*(l==0?420.:260.))*.5*tw*smoothstep(.9,1.6,r);}}
  // rings of glass around it
  float tk=a/TAU*180.+uSwirl*3.;float tick=smoothstep(.18,.1,abs(fract(tk)-.5))*step(abs(r-1.085),mod(floor(tk),15.)<1.?.022:.009);
  float quiet=1.-uAsk*.6; c+=uMid*tick*.42*quiet; c+=uMid*ring(r,1.045,px*1.1)*.5; c+=mix(uMid,uHot,.4)*ring(r,1.25,px*1.)*.1;
  float seg=smoothstep(.0,.02,sin(a*3.+uSwirl*1.7)-.35); c+=uHot*ring(r,1.14,px*1.6)*seg*.55*quiet;
  // sound: a crown of rays that grow with the voice
  float bk=a/TAU*128.,bi=floor(bk),amp=uLevel*(.25+.75*pn(vec2(bi*.21,uT*5.),1000.))*(.6+.4*sin(bi*.6+uT*7.)); c+=mix(uMid,uHot,.6)*smoothstep(.36,.22,abs(fract(bk)-.5))*smoothstep(px*1.5,0.,abs(r-1.13-amp*.14)-amp*.14)*smoothstep(0.,.05,uLevel)*1.15;
  // work: every job is a part of one ring and fills with light
  for(int i=0;i<4;i++){if(float(i)>=uJobs)break;vec4 j=uJob[i];float at=mod(a-j.x+TAU*2.,TAU);if(at<j.y){float f=at/j.y;float body=smoothstep(px*1.5,0.,abs(r-1.2)-.02);float full=step(f,j.z);c+=body*mix(uDeep*.42,mix(uMid,uHot,.35)*1.5,full)*j.w;c+=uHot*full*exp(-abs(f-j.z)*j.y*26.)*body*3.*j.w;c+=uMid*exp(-abs(r-1.2)*24.)*full*.3*j.w*smoothstep(0.,.09,f)*smoothstep(0.,.09,j.z-f);}}
  // the iris: three layers of fibres at different depths; looking to the side moves them against each other
  float P=uPupil*(1.+.012*sin(uT*1.3)+.03*uLevel); if(r<1.03){ vec3 ir=vec3(0.);
    for(int l=0;l<3;l++){float d=float(l);vec2 w=q-uGaze*(.05+.05*d)*(1.-r*r);float R=length(w),t=clamp((R-P)/(.985-P),0.,1.);float A=atan(w.y,w.x)/TAU+uSwirl*(.012+.02*d)*(1.-t*.7)+uTight*.05*sin(t*7.+uT*.4+d);
      float wave=.5+.5*sin(t*16.-uT*(3.+3.*uLevel)+d*2.);float per=d<.5?56.:d<1.5?120.:230.;float bend=(pn(vec2(A*8.,t*1.5+uT*.04),8.)-.5)*(.034+.008*d)*(.25+t); /* 8 waves of this height never turn a fibre back on itself: that made a white smudge */
      float f=ridge(vec2((A+bend)*per,t*(.55+.45*d)+d*7.+uT*(.03+.1*uTight)),per,d<.5?2.6:d<1.5?5.:9.);float open=smoothstep(.15,.75,pn(vec2(A*22.+d*5.,t*2.2+d*3.),22.));
      vec3 k=mix(uHot*vec3(1.,.82,.6),uMid,smoothstep(.04,.42,t));k=mix(k,uDeep*1.5,smoothstep(.42,1.,t));float lit=mix(.22,1.15,open)*mix(1.15,.5,smoothstep(0.,.9,t));
      ir+=k*f*lit*(d<.5?.5:d<1.5?.85:1.5)*(1.+wave*uLevel*1.5);float run=smoothstep(.72,.95,pn(vec2((A+bend)*per*.5,t*2.2+uT*(.5+1.6*uTight)+d*11.),per*.5));ir+=uHot*run*f*(d>1.5?1.7:0.)*(.35+uTight+uLevel);}
    float t=clamp((r-P)/(.985-P),0.,1.),zig=pn(vec2(a/TAU*42.+uSwirl*.5,1.),42.)*.6+pn(vec2(a/TAU*96.,4.),96.)*.4;
    ir+=uHot*ring(t,.1+.17*zig,.03)*.5*(.4+zig); ir*=smoothstep(0.,.05,t)*(1.-.82*smoothstep(.8,1.,t)); ir+=uDeep*.16; ir*=.72+.5*dot(normalize(vec3(q,.75)),normalize(vec3(-.5,.75,.6)));
    c=mix(c,ir*(.8+.55*uGlow),smoothstep(1.,.985,r)); c+=mix(uMid,uHot,.25)*ring(r,.997,.008)*.75;
    // the pupil: seven blades. Shut, the camera is off. Open, one sees what Jarvis sees
    if(r<P*1.02){vec2 p=q/P;float pr=length(p),pa=atan(p.y,p.x);float b=TAU/7.,turn=uOpen*1.15+uT*.03;float bid=floor((pa+turn+b*.5)/b),da=mod(pa+turn+b*.5,b)-b*.5;float hole=uOpen*1.08,edge=pr*cos(da);
      float sk=mod(pa+turn-asin(clamp(hole/max(pr,.001)*.93+.02,-1.,1.))*.0+pr*.85*(1.-uOpen),b)/b;vec3 bl=mix(uBg*1.6,uDeep*.5,.2+.55*sk)*(.5+.7*(1.-pr))+uMid*.11*smoothstep(.03,.0,abs(sk-.02))+uHot*.05*pow(sk,6.);
      vec2 v=p*(.86+.14*pr*pr)*.5+.5;vec3 cam=texture(uCam,vec2(v.x,v.y)).rgb;cam=pow(cam,vec3(1.9))*1.35*(1.-.55*smoothstep(.55,1.02,pr));cam+=uHot*.07*smoothstep(.9,1.,pr);vec3 deepb=uBg*.5+uMid*.06*exp(-pr*3.);
      vec3 inn=mix(deepb,cam,uSee);float isin=smoothstep(hole+px*2./P,hole,edge);vec3 k=mix(bl,inn,uOpen<.01?0.:isin);k+=uHot*.5*smoothstep(.018,.0,abs(edge-hole))*step(.02,uOpen)*step(uOpen,.97);
      k+=uHot*uLevel*.5*exp(-pr*3.2)*(1.-uSee);c=mix(c,k,smoothstep(P*1.005,P*.985,r));}
    c+=uHot*ring(r,P,.012)*.85*(1.+uLevel);
    // glass over all of it: one window of light, up left
    vec2 g=q-vec2(-.36,.47)-uGaze*.03;g=mat2(.86,.5,-.5,.86)*g;c+=vec3(.9,.97,1.)*smoothstep(1.,.2,length(g*vec2(4.1,8.6)))*.1*(1.-uSee*.6);c+=uMid*.12*pow(clamp(1.-abs(r-.93)*9.,0.,1.),2.)*smoothstep(.2,.9,-q.y+q.x*.3);
  }
  c+=mix(uMid,uHot,.3)*exp(-abs(r-1.)*9.)*.11*uGlow; float v=length((gl_FragCoord.xy/uRes-.5)*vec2(1.05,1.)); c*=1.-.5*smoothstep(.35,.95,v);
  c=pow(aces(c*1.12),vec3(1./2.2)); c+=(h2(gl_FragCoord.xy+fract(uT))-.5)/180.; o=vec4(c,1.);
}`;
function makeEye(cv, cam) {
  const g = cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); if (!g) return null;
  const sh = (k, t) => { const s = g.createShader(k); g.shaderSource(s, t); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); return s; };
  const p = g.createProgram(); g.attachShader(p, sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}')); g.attachShader(p, sh(g.FRAGMENT_SHADER, EYE_FRAG)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p)); g.useProgram(p); g.bindVertexArray(g.createVertexArray());
  const U = {}, u = (n) => (U[n] ??= g.getUniformLocation(p, n)); g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v);
  let had = false;
  return (s, k) => { const W = cv.width, H = cv.height; g.viewport(0, 0, W, H); if (s.see > .001 || !had) { g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, cam); had = true; }
    g.uniform2f(u('uRes'), W, H); g.uniform2f(u('uC'), s.x * k, H - s.y * k); g.uniform1f(u('uR'), s.r * k); g.uniform2f(u('uGaze'), s.gx, s.gy); for (const [n, v] of Object.entries({ uT: s.t, uPupil: s.pupil, uOpen: s.open, uLevel: s.level, uSwirl: s.swirl, uTight: s.tight, uGlow: s.glow, uSee: s.see, uAsk: s.ask, uJobs: s.jobs.length })) g.uniform1f(u(n), v);
    for (const n of ['deep', 'mid', 'hot', 'bg']) g.uniform3fv(u('u' + n[0].toUpperCase() + n.slice(1)), s[n]); s.jobs.forEach((j, i) => g.uniform4fv(u(`uJob[${i}]`), j)); g.drawArrays(g.TRIANGLES, 0, 3); };
}
