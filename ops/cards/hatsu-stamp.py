# 「初開拓」のはんこ cards/hatsu.webp を作る。使い方: python3 ops/cards/hatsu-stamp.py <Yuji Boku の ttf> <出力.webp>
import sys
from PIL import Image,ImageDraw,ImageFont,ImageFilter
import random
random.seed(7)
F=sys.argv[1]
S=3; W,H=150*S,372*S; P=14*S
m=Image.new('L',(W+2*P,H+2*P),0); d=ImageDraw.Draw(m)
d.rounded_rectangle([P,P,P+W,P+H],16*S,fill=255)
d.rounded_rectangle([P+9*S,P+9*S,P+W-9*S,P+H-9*S],10*S,outline=0,width=4*S)
f=ImageFont.truetype(F,112*S)
for i,c in enumerate('初開拓'):
    b=d.textbbox((0,0),c,font=f); cx=P+W/2; cy=P+H*(i+.5)/3+(1-i)*7*S
    d.text((cx-(b[0]+b[2])/2,cy-(b[1]+b[3])/2),c,font=f,fill=0,stroke_width=2*S,stroke_fill=0)
# かすれ
for _ in range(900):
    x,y=random.randint(P,P+W),random.randint(P,P+H); r=random.choice([1,1,2,2,3,4])*S*.42
    d.ellipse([x-r,y-r,x+r,y+r],fill=0)
n=Image.effect_noise(m.size,60).filter(ImageFilter.GaussianBlur(2*S))
m=Image.composite(m,Image.new('L',m.size,0),n.point(lambda v:0 if v<106 else 255))
m=m.filter(ImageFilter.GaussianBlur(.6*S)).point(lambda v:0 if v<110 else 255 if v>150 else int((v-110)*6.4))
ink=Image.new('RGBA',m.size,(214,44,28,255)); pap=Image.new('RGBA',m.size,(255,253,247,0))
bg=Image.new('L',m.size,0); ImageDraw.Draw(bg).rounded_rectangle([P+2*S,P+2*S,P+W-2*S,P+H-2*S],15*S,fill=255)
pap.putalpha(bg); pap.paste(ink,(0,0),m)
o=pap.rotate(7,expand=True,resample=Image.BICUBIC); o=o.crop(o.getbbox()); o=o.resize((o.width//S,o.height//S),Image.LANCZOS)
o.save(sys.argv[2],quality=88)
