import subprocess, sys
from PIL import Image, ImageDraw, ImageFont
R=sys.argv[1]; out=sys.argv[2]; W,H,FPS=1080,1920,25; F='/usr/share/fonts/opentype/inter/'
fo=lambda n,s: ImageFont.truetype(F+n,s); big=fo('InterDisplay-Bold.otf',104); mid=fo('InterDisplay-Bold.otf',84); chip=fo('Inter-Bold.otf',40); small=fo('Inter-SemiBold.otf',32)
wide,close,hero=(425,95,605),(340,165,380),(225,95,600); P=['Body','Tip','Window','Fins','Flame']
# start, length, frame, text, part
SEG=[(61.4,2.2,hero,'hook',5),(16.7,1.7,wide,'order',-1),(20.6,3.2,wide,'order',0),(27.4,2.2,wide,'order',1),(31.6,1.2,close,'order',1),(33.5,1.9,wide,'order',2),(40.3,.9,close,'order',2),(41.2,2.2,wide,'order',3),(45.9,1.1,close,'order',3),(50.1,1.5,close,'order',3),(52.7,1.7,wide,'order',4),(56.6,1.0,close,'order',4),(59.0,1.1,hero,'order',5),(61.2,2.7,hero,'end',5)]
WY=430; ease=lambda x: 1-(1-max(0,min(1,x)))**3
def line(d,t,y,f,c,a=1.0,dy=0): d.text((W/2,y+dy),t,font=f,fill=c+(int(255*a),),anchor='mm')
enc=subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-c:v','libx264','-crf','16','-preset','fast','-pix_fmt','yuv420p','v.mp4'],stdin=subprocess.PIPE)
T=0
for i,(st,ln,(cx,cy,cs),txt,part) in enumerate(SEG):
  n=round(ln*FPS); raw=subprocess.run(['ffmpeg','-loglevel','error','-ss',str(st),'-i',R+'/raw.mkv','-frames:v',str(n),'-r',str(FPS),'-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout; sz=1280*960*3; assert len(raw)>=sz*n,(i,len(raw)//sz,n)
  for k in range(n):
    im=Image.frombytes('RGB',(1280,960),raw[k*sz:(k+1)*sz]); t=k/FPS
    z=(1.35-.35*ease(t/.6)) if i==0 else 1+.03*t/ln; s=cs/z; x=cx+(cs-s)/2; y=cy+(cs-s)/2
    fr=Image.new('RGB',(W,H),(10,12,17)); fr.paste(im.resize((W,W),Image.LANCZOS,box=(x,y,x+s,y+s)),(0,WY))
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
  T+=n/FPS
enc.stdin.close(); enc.wait()
subprocess.run(['ffmpeg','-loglevel','error','-y','-i','v.mp4','-ss','16.7','-t','1.6','-i',R+'/film.mp4','-filter_complex',f'[1:a]afade=t=out:st=1.45:d=0.15,adelay=2200:all=1,apad,atrim=0:{T:.2f},loudnorm=I=-16:TP=-1.5,aresample=48000[a]','-map','0:v','-map','[a]','-c:v','copy','-c:a','aac','-b:a','160k','-movflags','+faststart',out],check=True); print('length',round(T,1))
