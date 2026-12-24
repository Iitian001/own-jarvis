import sys,struct,re
for f in sys.argv[1:]:
    b=open(f,'rb').read(); pe=struct.unpack_from('<I',b,0x3c)[0]
    if b[pe:pe+4]!=b'PE\0\0': continue
    opt=pe+24; plus=struct.unpack_from('<H',b,opt)[0]==0x20b; dd=opt+(112 if plus else 96)
    sec=struct.unpack_from('<II',b,dd+4*8)
    dl=sorted(set(x.decode() for x in re.findall(rb'(?:VCRUNTIME140(?:_1)?|MSVCP140(?:_1)?|VCOMP140|onnxruntime|libgomp\S*|api-ms-win-crt-runtime\S*)\.dll',b,re.I)))
    print(f.split('/')[-1], len(b)//1024,'KB','SIGNED' if sec[1] else 'unsigned', dl)
