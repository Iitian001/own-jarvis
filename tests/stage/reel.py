import subprocess, sys
from PIL import Image, ImageDraw, ImageFont
R=sys.argv[1]; out=sys.argv[2]; W,H,FPS=1080,1920,25; F='/usr/share/fonts/opentype/inter/'
fo=lambda n,s: ImageFont.truetype(F+n,s); big=fo('InterDisplay-Bold.otf',104); mid=fo('InterDisplay-Bold.otf',84); chip=fo('Inter-Bold.otf',40); small=fo('Inter-SemiBold.otf',32)
wide,close,hero=(425,95,605),(340,165,380),(225,95,600); P=['Body','Tip','Window','Fins','Flame']
# start, length, frame, text, part
SEG=[(61.4,2.0,hero,'hook',5),(16.65,2.0,wide,'order',-1),(20.8,3.0,wide,'order',0),(27.5,2.0,wide,'order',1),(31.7,1.0,close,'order',1),(33.4,2.0,wide,'order',2),(40.3,1.0,close,'order',2),(41.2,2.0,wide,'order',3),(45.9,1.0,close,'order',3),(50.1,1.5,close,'order',3),(52.8,1.5,wide,'order',4),(56.6,1.0,close,'order',4),(59.0,1.0,hero,'order',5),(61.1,3.0,hero,'end',5)]
WY=430; ease=lambda x: 1-(1-max(0,min(1,x)))**3
def line(d,t,y,f,c,a=1.0,dy=0): d.text((W/2,y+dy),t,font=f,fill=c+(int(255*a),),anchor='mm')
enc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-crf','16','-preset','fast','-pix_fmt','yuv420p','v.mp4'],stdin=subprocess.PIPE)
import math; from PIL import ImageFilter
logo=fo('InterDisplay-Bold.otf',112); red=(255,92,64)
def intro(t):
  # a ring of lines closes, the name comes letter by letter, then we fly through the ring into the rocket
  im=Image.new('RGB',(W,H),(10,12,17)); gl=Image.new('RGB',(W,H),(0,0,0)); g=ImageDraw.Draw(gl); cx,cy=W/2,WY+W/2; go=ease(t/.9); fly=max(0,(t-1.55)/.45); k=math.exp(3.2*fly**1.6) if fly else 1; dim=1-fly**2*.6
  for j in range(72):
    p=max(0,min(1,(go*1.35-j/72*.35))); an=math.radians(j*5-90+70*(1-go)+t*9); r0=(330+260*(1-p))*k; r1=r0+(46 if j%6==0 else 24)*k*p; c=tuple(int(v*p*dim) for v in (red if j%6==0 else (150,165,190)))
    if p>0: g.line((cx+r0*math.cos(an),cy+r0*math.sin(an),cx+r1*math.cos(an),cy+r1*math.sin(an)),fill=c,width=max(2,int(6*min(k,4))))
  g.arc((cx-290*k,cy-290*k,cx+290*k,cy+290*k),-90,-90+360*go,fill=tuple(int(v*dim) for v in red),width=max(3,int(5*min(k,4))))
  word='JARVIS'; w=[g.textlength(c,font=logo)+12 for c in word]; x=cx-sum(w)/2
  if fly<.55:
    for j,c in enumerate(word):
      p=ease((t-.25-j*.09)/.35); v=int(255*p*(1-fly/.55)); g.text((x+w[j]/2,cy+50*(1-p)),c,font=logo,fill=(v,v,v),anchor='mm'); x+=w[j]
  from PIL import ImageChops
  small=gl.resize((W//4,H//4)).filter(ImageFilter.GaussianBlur(7)).resize((W,H)); im=ImageChops.add(ImageChops.add(im,small),gl); return im
T=0
for k in range(50): enc.stdin.write(intro(k/FPS).tobytes())
T=2.0; done_f=50
for i,(st,ln,(cx,cy,cs),txt,part) in enumerate(SEG):
  n=round((T+ln)*FPS)-done_f; done_f+=n; raw=subprocess.run(['ffmpeg','-loglevel','error','-ss',str(st),'-i',R+'/raw.mkv','-frames:v',str(n),'-r',str(FPS),'-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout; sz=1280*960*3; assert len(raw)>=sz*(n-5),(i,len(raw)//sz,n); raw+=raw[-sz:]*max(0,n-len(raw)//sz)
  for k in range(n):
    im=Image.frombytes('RGB',(1280,960),raw[k*sz:(k+1)*sz]); t=k/FPS
    z=(1.35-.35*ease(t/.6)) if i==0 else 1+.03*t/ln; s=cs/z; x=cx+(cs-s)/2; y=cy+(cs-s)/2
    fr=Image.new('RGB',(W,H),(10,12,17)); fr.paste(im.resize((W,W),Image.LANCZOS,box=(x,y,x+s,y+s)),(0,WY))
    fr=Image.blend(fr,Image.new('RGB',(W,H),(255,235,228)),max(0,.75*(1-t/.24))) if i==0 and t<.24 else fr
    ov=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(ov); white=(255,255,255); red=(255,92,64)
    if txt=='hook':
      a=ease((t-.1)/.4); b=ease((t-.45)/.4); line(d,'I said 3 words.',235,big,white,a,40*(1-a)); line(d,'Jarvis built this.',350,mid,red,b,40*(1-b))
    elif txt=='order': 
      a=ease(t/.3) if i==1 else 1; line(d,'“Build a rocket.”',290,big,white,a,30*(1-a))
    else:
      a=ease(t/.3); line(d,'3 words. 43 seconds.',235,mid,white,a); line(d,'Every click by Jarvis.',345,fo('InterDisplay-Bold.otf',72),red,a)
    if part>=0 and i>1:
      ws=[d.textlength(p,font=chip)+44 for p in P]; X=(W-sum(ws)-14*4)/2
      for j,p in enumerate(P):
        on=j==part; done=j<part; d.rounded_rectangle((X,1545,X+ws[j],1615),35,fill=red+(255,) if on else (255,255,255,38 if done else 14)); d.text((X+ws[j]/2,1580),p,font=chip,fill=(255,255,255,255 if on or done else 90),anchor='mm'); X+=ws[j]+14
    if i>0: d.text((W/2,1668),'Real speed, shortened. Full build: 43 seconds.',font=small,fill=(255,255,255,150),anchor='mm')
    fr.paste(ov,(0,0),ov); enc.stdin.write(fr.tobytes())
  T+=ln
enc.stdin.close(); enc.wait()
subprocess.run(['ffmpeg','-loglevel','error','-y','-i','v.mp4','-i','mix.wav','-map','0:v','-map','1:a','-c:v','copy','-af','loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000','-c:a','aac','-b:a','192k','-t','26','-movflags','+faststart',out],check=True); print('length',T)
