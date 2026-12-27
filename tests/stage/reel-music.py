# Own music and sounds, all calculated here. 120 beats a minute, so every cut (a multiple of half a second) is on the beat.
import numpy as np, wave
SR=48000; T=26.0; N=int(T*SR); rng=np.random.default_rng(7); hz=lambda m: 440*2**((m-69)/12)
def env(n,a,d): t=np.arange(n)/SR; return np.minimum(1,t/a)*np.exp(-t/d)
def lp(x,fc): # soft low pass in the frequency domain
  X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR); return np.fft.irfft(X/(1+(f/fc)**4),len(x))
def hp(x,fc): return x-lp(x,fc)
def put(b,x,t,g=1.0,pan=0.0):
  i=int(t*SR); x=x[:max(0,N-i)]; b[0,i:i+len(x)]+=x*g*(1-max(0,pan)); b[1,i:i+len(x)]+=x*g*(1+min(0,pan))
def kick(): n=int(.35*SR); t=np.arange(n)/SR; return np.sin(2*np.pi*(48*t+ (150-48)*.035*(1-np.exp(-t/.035))))*env(n,.002,.12)
def hat(d=.03): n=int(.12*SR); return hp(rng.standard_normal(n),7000)*env(n,.001,d)
def clap(): n=int(.25*SR); x=hp(lp(rng.standard_normal(n),6000),900); e=sum(np.where(np.arange(n)>=int(o*SR),np.exp(-(np.arange(n)/SR-o)/.012),0) for o in (0,.011,.022)); return x*(e*.5+.8*env(n,.02,.07))
def saw(m,n,det=.08): t=np.arange(n)/SR; o=0
def saw(m,n):
  t=np.arange(n)/SR; o=np.zeros(n)
  for c in (-.07,0,.07):
    f=hz(m+c); o+=sum(np.sin(2*np.pi*f*k*t+c*40)/k for k in range(1,12) if f*k<9000)
  return o/3
def bass(m): n=int(.24*SR); return lp(saw(m,n),420)*env(n,.004,.16)
def pluck(m): n=int(.5*SR); return lp(saw(m,n),2600)*env(n,.003,.11)
def pad(ms,d): n=int(d*SR); e=np.minimum(1,np.arange(n)/SR/.15)*np.minimum(1,(n-np.arange(n))/SR/.2); return lp(sum(saw(m,n) for m in ms),900)*e/len(ms)
def whoosh(d,up=True):
  n=int(d*SR); x=rng.standard_normal(n); k=6; out=np.zeros(n); u=np.linspace(0,1,n)
  for j in range(k): c=400*2**(j*.8); w=np.exp(-((u if up else 1-u)*k-j)**2/1.2); out+=(lp(x,c*1.5)-lp(x,c*.7))*w
  return out*(u**2 if up else (1-u)**1.5)/np.abs(out).max()
def boom(): n=int(1.6*SR); t=np.arange(n)/SR; return np.sin(2*np.pi*(36*t+60*.08*(1-np.exp(-t/.08))))*env(n,.002,.45)+.25*lp(rng.standard_normal(n),1800)*env(n,.001,.12)
def pop(m): n=int(.18*SR); t=np.arange(n)/SR; return np.sin(2*np.pi*(hz(m)*t+hz(m)*.5*.02*(1-np.exp(-t/.02))))*env(n,.001,.045)
def ding(m): n=int(.9*SR); t=np.arange(n)/SR; return (np.sin(2*np.pi*hz(m)*t)+.4*np.sin(2*np.pi*hz(m)*2.01*t)+.2*np.sin(2*np.pi*hz(m)*3.02*t))*env(n,.002,.25)
music=np.zeros((2,N)); fx=np.zeros((2,N)); drums=np.zeros((2,N))
CH=[(57,60,64),(53,57,60),(48,55,64),(55,59,62)]; ARP=[0,1,2,1,2,0,2,1]
end=25.0
for b in range(int(2/.5),int(23/.5)):
  t=b*.5; talk=4<=t<6; ch=CH[int((t-2)//2)%4]
  if not talk:
    put(drums,kick(),t,.95); put(drums,hat(.05),t+.25,.16,.2)
    if b%2: put(drums,clap(),t,.32)
    for q in (0,.125,.375): put(drums,hat(),t+q,.07,-.25)
    for q in (.125,.25,.375): put(music,bass(ch[0]-24+(12 if q==.25 and b%4==3 else 0)),t+q,.55)
    for q in (0,1): put(music,pluck(ch[ARP[(b*2+q)%8]]+12),t+q*.25,.24,.35 if q else -.35)
for k in range(11):
  t=2+2*k
  if t<23: put(music,pad(CH[k%4],2.05),t,.16 if t!=4 else .10)
put(music,pad((57,60,64,69),3),23,.22); put(music,pluck(69),23,.3); put(music,pluck(76),23.25,.22); put(music,pluck(81),23.5,.18)
# sounds: the intro, the first picture, a pop for each new part, a bright one when it has its colour
put(fx,whoosh(1.9),.05,1.3); [put(fx,pop(57+x),.25+i*.09,.4) for i,x in enumerate((0,3,7,12,15,19))]
for t,g in ((2.0,.9),(6.0,.55),(22.0,.6),(23.0,.8)): put(fx,boom(),t,g)
put(fx,whoosh(.45),5.55,.35); put(fx,whoosh(.5),21.5,.4)
for t,m in ((6,69),(9,72),(12,74),(15,76),(19.5,79)): put(fx,pop(m),t,.4)
for t,m in ((11,81),(14,84),(17,86),(18,88),(21,91)): put(fx,ding(m),t,.13,.15)
# the kick makes a little room for itself, the voice makes much
t=np.arange(N)/SR; g=np.ones(N)
for b in range(4,46):
  if not 4<=b*.5<6: i=int(b*.5*SR); n=int(.22*SR); g[i:i+n]*=.45+.55*np.linspace(0,1,n)[:len(g[i:i+n])]
mix=music*g+drums*.8+fx
fade=np.clip((T-t)/1.4,0,1)**1.3; mix=mix*fade
r=wave.open('voice.wav'); v=np.frombuffer(r.readframes(r.getnframes()),np.int16)/32768; i=int(4.15*SR)
duck=np.ones(N); a,b=int(3.95*SR),int(4.15*SR)+len(v); duck[a:b]=.38; k=int(.08*SR); duck=np.convolve(np.pad(duck,k,mode='edge'),np.ones(k)/k,'same')[k:-k]
mix=np.tanh(mix*.62)*.62*duck; mix[:,i:i+len(v)]+=v*.9; mix*=.89/np.abs(mix).max()
w=wave.open('mix.wav','wb'); w.setparams((2,2,SR,0,'NONE','')); w.writeframes((mix.T*32767).astype(np.int16).tobytes()); print('music ready',np.abs(mix).max().round(2))
