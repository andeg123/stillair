// The wind tunnel: a ray-marched time trial rider, a laser sheet and smoke lines. WebGL2, no library.
const CAM = `uniform vec2 R;uniform vec4 V;uniform float T,S,Z,FL;
vec3 ta(){return vec3(-.03,.74,0.);}
void cam(out vec3 ro,out vec3 u,out vec3 v,out vec3 w){float y=V.x,p=V.y;w=-vec3(sin(y)*cos(p),sin(p),cos(y)*cos(p));ro=ta()-w*3.5;u=normalize(cross(w,vec3(0,1,0)));v=cross(u,w);}
float sc(){return min(R.y,R.x*1.08)*Z;}
const float F=1.72;`;

const FS = `#version 300 es
precision highp float;out vec4 o;${CAM}
uniform vec4 L1,L2;uniform float C,W;
float cap(vec3 p,vec3 a,vec3 b,float r,float q){vec3 e=p-a,d=b-a;float h=clamp(dot(e,d)/dot(d,d),0.,1.);return length(e-d*h)-mix(r,q,h);}
float c2(vec2 p,vec2 a,vec2 b,float r,float q){vec2 e=p-a,d=b-a;float h=clamp(dot(e,d)/dot(d,d),0.,1.);return length(e-d*h)-mix(r,q,h);}
float ex(float d,float z,float h){vec2 w=vec2(d,abs(z)-h);return min(max(w.x,w.y),0.)+length(max(w,0.))-.004;}
float sm(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fb(vec2 p){return ns(p)*.55+ns(p*2.1+3.)*.28+ns(p*4.3+7.)*.17;}
vec2 rot(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x+s*p.y,c*p.y-s*p.x);}
// one leg: hip, quad, knee, calf, ankle. L.xy knee, L.zw ankle
float leg(vec3 p,vec4 L,float s){vec2 hp=vec2(.165,.99),k=L.xy,a=L.zw;vec2 td=normalize(k-hp),sd=normalize(a-k);
vec2 q=mix(hp,k,.42)+vec2(td.y,-td.x)*.016,c=mix(k,a,.3)+vec2(-sd.y,sd.x)*.02;
float d=cap(p,vec3(hp,.078*s),vec3(q,.098*s),.108,.083);
d=sm(d,cap(p,vec3(q,.098*s),vec3(k,.1*s),.081,.053),.05);
d=sm(d,cap(p,vec3(k,.1*s),vec3(c,.102*s),.05,.054),.035);
return sm(d,cap(p,vec3(c,.102*s),vec3(a,.104*s),.052,.029),.045);}
float shoe(vec3 p,vec2 a,float s){vec3 q=vec3(p.xy,(p.z-.105*s)*1.12+.105*s);
float d=cap(q,vec3(a+vec2(.035,-.05),.105*s),vec3(a+vec2(-.09,-.078),.105*s),.031,.034);
return sm(d,cap(q,vec3(a+vec2(-.09,-.078),.105*s),vec3(a+vec2(-.165,-.09),.1*s),.034,.019),.03);}
vec2 body(vec3 p){vec3 q=vec3(p.xy,abs(p.z)),t=vec3(p.xy,p.z*.8);
// rounded back: hips, waist, high ribcage, then shoulders rolled forward
float d=cap(t,vec3(.165,1.0,0),vec3(.08,1.085,0),.118,.126);
d=sm(d,cap(t,vec3(.08,1.085,0),vec3(-.07,1.118,0),.126,.137),.06);
d=sm(d,cap(t,vec3(-.07,1.118,0),vec3(-.22,1.1,0),.137,.126),.06);
d=sm(d,cap(q,vec3(-.2,1.11,.06),vec3(-.312,1.075,.15),.1,.07),.07);
d=sm(d,cap(q,vec3(-.315,1.07,.155),vec3(-.35,.88,.112),.062,.042),.045);
d=sm(d,cap(q,vec3(-.352,.87,.11),vec3(-.445,.897,.078),.04,.044),.025);
d=sm(d,cap(q,vec3(-.445,.897,.078),vec3(-.585,.94,.038),.043,.025),.03);
d=sm(d,min(leg(p,L1,1.),leg(p,L2,-1.)),.055);
vec2 r=vec2(d,1.);
float h=cap(q,vec3(-.592,.945,.034),vec3(-.65,.966,.026),.031,.027);h=sm(h,cap(q,vec3(-.62,.985,.022),vec3(-.665,.985,.018),.018,.014),.02);
h=min(h,sm(cap(p,vec3(-.38,1.05,0),vec3(-.45,1.01,0),.07,.066),cap(p,vec3(-.45,1.,0),vec3(-.475,.965,0),.05,.034),.04));if(h<r.x)r=vec2(h,6.);
h=min(shoe(p,L1.zw,1.),shoe(p,L2.zw,-1.));if(h<r.x)r=vec2(h,5.);
return r;}
float helmet(vec3 p){vec3 q=vec3(p.xy,p.z*1.06);
float h=cap(q,vec3(-.462,1.118,0),vec3(-.345,1.128,0),.118,.112);
h=sm(h,cap(q,vec3(-.35,1.135,0),vec3(-.2,1.17,0),.104,.05),.06);
h=sm(h,cap(q,vec3(-.5,1.05,0),vec3(-.545,1.035,0),.07,.04),.05);
return max(h,-(p.y-1.0-.42*max(p.x+.46,0.)));}
vec2 map(vec3 p){vec2 r=body(p);vec3 q=vec3(p.xy,abs(p.z));
float h=helmet(p);if(h<r.x)r=vec2(h,2.);
vec2 b=vec2(.09,.25);
// frame: low top tube, deep down tube, slim seat mast, dropped stays
float f=c2(p.xy,vec2(-.32,.68),b,.052,.046);
f=sm(f,c2(p.xy,vec2(-.3,.745),vec2(.2,.688),.024,.017),.06);
f=sm(f,c2(p.xy,b,vec2(.19,.66),.03,.026),.07);f=sm(f,c2(p.xy,vec2(.19,.66),vec2(.245,.88),.025,.021),.03);
f=sm(f,c2(p.xy,vec2(-.31,.745),vec2(-.345,.64),.04,.036),.04);
f=ex(f,p.z,.013);
f=min(f,ex(c2(p.xy,vec2(-.35,.68),vec2(-.495,.335),.038,.021),q.z-.048+.03*smoothstep(.5,.68,p.y),.006));
f=min(f,ex(c2(p.xy,b,vec2(.5,.34),.024,.014),q.z-.042,.006));f=min(f,ex(c2(p.xy,vec2(.15,.535),vec2(.5,.34),.017,.012),q.z-.036,.005));
// storage bottle in the frame
f=min(f,ex(c2(p.xy,vec2(.045,.4),vec2(-.045,.505),.038,.036),p.z,.02));
// base bar with dropped grips, moulded riser and arm cups
float k=length(vec2((p.x+.385+.35*q.z)*.42,p.y-.765))-.0095;f=min(f,max(k,q.z-.19)*.85);
f=min(f,cap(q,vec3(-.45,.765,.185),vec3(-.575,.755,.185),.015,.013));f=min(f,cap(q,vec3(-.575,.755,.185),vec3(-.6,.705,.185),.011,.009));
f=min(f,cap(q,vec3(-.35,.77,.02),vec3(-.375,.835,.05),.024,.026));
vec3 a3=vec3(p.x,p.y*1.45,q.z);
f=min(f,sm(cap(a3,vec3(-.345,.828*1.45,.105),vec3(-.47,.858*1.45,.07),.036,.03),cap(a3,vec3(-.47,.858*1.45,.07),vec3(-.625,.913*1.45,.032),.03,.015),.03)*.72);
// saddle
f=min(f,sm(cap(vec3(p.x,p.y*1.5,p.z),vec3(.12,.888*1.5,0),vec3(.24,.892*1.5,0),.018,.03),cap(vec3(p.x,p.y*1.5,q.z),vec3(.24,.892*1.5,.02),vec3(.33,.903*1.5,.045),.03,.03),.04)*.75);
// cranks and chainring
vec2 c=vec2(cos(C),sin(C))*.17;f=min(f,cap(p,vec3(b,.066),vec3(b+c,.076),.017,.012));f=min(f,cap(p,vec3(b,-.066),vec3(b-c,-.076),.017,.012));
f=min(f,cap(p,vec3(b+c,.076),vec3(b+c,.13),.012,.012));f=min(f,cap(p,vec3(b-c,-.076),vec3(b-c,-.13),.012,.012));
f=min(f,ex(length(p.xy-b)-.118,p.z-.052,.0015));
if(f<r.x)r=vec2(f,3.);
// deep front rim on thin blades, disc rotor, solid rear disc
vec2 a=p.xy-vec2(-.5,.34);float l=length(a);float w=ex(abs(l-.279)-.056,p.z,.006+.007*smoothstep(.335,.27,l));
vec2 e=rot(a,W);float g=atan(e.y,e.x);g=mod(g+.19635,.3927)-.19635;vec2 m=l*vec2(cos(g),sin(g));
w=min(w,cap(vec3(m,p.z),vec3(.02,0,0),vec3(.23,0,0),.0034,.0034)*.9);w=min(w,ex(l-.024,p.z,.034));w=min(w,ex(abs(l-.056)-.014,p.z-.028,.001));
w=min(w,ex(length(p.xy-vec2(.5,.34))-.335,p.z,.009+.012*smoothstep(.3,.0,length(p.xy-vec2(.5,.34)))));if(w<r.x)r=vec2(w,4.);
return r;}
float twill(vec2 p){vec2 q=p*150.;vec2 i=floor(q);return mod(i.x+i.y,4.)<2.?.5+.5*fract(q.x):.5*fract(q.y);}
void main(){vec2 uv=(gl_FragCoord.xy-.5*R)/sc();uv-=V.zw;vec3 ro,u,v,w;cam(ro,u,v,w);vec3 rd=normalize(u*uv.x+v*uv.y+w*F);
vec3 K=vec3(.03,.86,.78);
vec3 c0=ta()+vec3(S*.25,.12,-1.2);vec3 g0=c0-ro;vec2 gp=vec2(dot(g0,u),dot(g0,v))/dot(g0,w)*F;
float gr=length((uv-gp)*vec2(.8,1.));float sk=fb(uv*2.2+vec2(-T*.05*FL,T*.01));
vec3 col=K*(.30*exp(-gr*gr*15.)+.035*exp(-gr*3.2))*(.25+1.3*sk*sk)+vec3(.001,.003,.004);
// back wall of the tunnel: tall panels with thin joints
if(rd.z<-.02){float tw=(-3.2-ro.z)/rd.z;vec3 p=ro+rd*tw;if(p.y>0.){float j=abs(fract(p.x*.55)-.5),y=abs(fract(p.y*.5+.1)-.5);float jl=smoothstep(.012,.0,.5-j)+.5*smoothstep(.01,.0,.5-y);float lit=exp(-dot(p.xy-vec2(0,1.),p.xy-vec2(0,1.))*.13);
col+=K*lit*(.022*jl+.014*fb(p.xy*vec2(1.,9.)))+K*.02*lit*pow(j*2.,6.);}}
float tf=1e5;if(rd.y<-.001){tf=-ro.y/rd.y;vec3 p=ro+rd*tf;float r=length(p.xz*vec2(.75,1.));
float sh=smoothstep(.02,.34,abs(p.z)+.25*smoothstep(.5,.95,abs(p.x)));
float gx=.5-abs(fract(p.x*1.25)-.5),gz=.5-abs(fract(p.z*1.25+.5)-.5),gl=max(smoothstep(.016,.004,gx),smoothstep(.016,.004,gz)*smoothstep(7.,2.,tf));
float br=.7+.6*ns(vec2(p.x*3.,p.z*160.));
vec3 fl=K*(.05*exp(-r*r*1.1)*mix(.05,1.,sh)*br+.035*gl*exp(-r*r*.35)*sh+.8*exp(-abs(p.x-S)*60.)*exp(-p.z*p.z*2.2)*(.6+.6*br*.6)+.10*exp(-abs(p.x-S)*5.)*exp(-p.z*p.z*1.5));
float hz=smoothstep(9.,1.5,tf);col=mix(col,fl+col*.25,hz*.92);}
vec3 iv=1./rd,b0=(vec3(-.9,-.0,-.3)-ro)*iv,b1=(vec3(.86,1.4,.3)-ro)*iv,mn=min(b0,b1),mx=max(b0,b1);float t=max(max(mn.x,mn.y),mn.z),te=min(min(mx.x,mx.y),mx.z);
float hit=1e5;vec2 h=vec2(1.);if(t<te){for(int i=0;i<90;i++){h=map(ro+rd*t);if(h.x<.0008*t){hit=t;break;}t+=h.x*.84;if(t>te)break;}}
if(hit<1e4){vec3 p=ro+rd*hit;vec2 e=vec2(1,-1)*.0011;vec3 n=normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);
float id=h.y;vec3 al=vec3(.055,.062,.066);float gl=18.,spec=.07,em=0.;float side=p.z>0.?1.:-1.;vec4 L=side>0.?L1:L2;
if(id<1.5){ // two-tone suit: pale jersey with a chest band, black bib shorts, bare knees, tall socks
 gl=12.;float weave=.82+.18*sin((p.x+p.y*.6)*620.)*sin((p.y-p.z)*620.);
 bool legg=p.y<.95&&p.x>-.27,fore=p.x<-.3&&p.y<.955;float cutl=(p.y-.967)-.71*(p.x+.03);
 al=vec3(.085,.17,.168)*weave;
 if(cutl<0.||legg)al=vec3(.022,.026,.028)*weave;else if(cutl<.006)em=.3;
 else{float bx=p.x+.09-.22*(p.y-1.1);
  if(p.x>-.27&&bx>-.045&&bx<.045)al=bx>.015?vec3(.012):bx>-.015?vec3(.03,.42,.38):vec3(.4,.45,.45);
  al*=.9+.16*sin((p.x+p.y)*90.)*step(p.x,-.2);
  if(p.x<-.24&&p.y<.965)al=vec3(.015);}
 if(fore){al=vec3(.14,.145,.143);gl=22.;spec=.1;}
 if(legg){vec2 hp=vec2(.165,.99),th=normalize(L.xy-hp);float al1=dot(p.xy-hp,th);vec2 s=L.zw-L.xy;float k=dot(p.xy-L.xy,s)/dot(s,s);float ls=length(s);
  bool shin=k>.0&&length(p.xy-L.xy-s*k)<.1;
  if(!shin&&al1>.318&&al1<.328)em=.3;
  if(al1>.328||shin){al=vec3(.14,.145,.143)*(.9+.2*ns(p.xy*60.));gl=22.;spec=.1;}
  if(shin&&k>.5){al=vec3(.02,.023,.025)*(.75+.35*sin(k*260.));gl=8.;if(k<.522)em=.3;}}
}else if(id<2.5){ // helmet level with the back, dark nose panel, visor low at the front
 al=vec3(.36,.4,.405);gl=70.;spec=.45;vec2 f=rot(p.xy-vec2(-.505,1.045),.22);
 vec2 vq=max(abs(f)-vec2(.085,.013),0.);float vz=length(vq)-.026;
 if(vz<0.){al=vec3(.006,.014,.015);gl=190.;spec=1.4;}else if(vz<.004)al=vec3(.02);
 else if(p.x<-.53+.25*(p.y-1.1))al=vec3(.02,.024,.026);else if(p.x<-.522+.25*(p.y-1.1))em=.4;
 else{if(abs(abs(p.z)-.06-.16*(p.x+.45))<.0016&&p.y>1.15)em=.35;al*=mix(.45,1.,smoothstep(-.2,-.4,p.x));}
}else if(id<3.5){al=vec3(.026,.03,.032)*(.65+.8*twill(p.xy));gl=46.;spec=.5;
 vec2 bb=p.xy-vec2(.09,.25);float lb=length(bb);if(p.z>.048&&p.z<.058&&lb<.121){float a=atan(bb.y,bb.x)-C;al=lb>.108?vec3(.2)*(.6+.4*sign(sin(a*56.))):vec3(.03);if(abs(lb-.1)<.0016)em=.2;}
 vec2 dd=normalize(vec2(.41,-.43)),dq=p.xy-vec2(-.32,.68);float dt=dot(dq,dd),dn=abs(dot(dq,vec2(-dd.y,dd.x)));if(dt>.1&&dt<.42&&dn<.03&&abs(p.z)>.01&&fract(dt*15.+dn*6.)<.42)al+=vec3(.2,.27,.265);
 vec2 fd=normalize(vec2(-.145,-.345));float ft=dot(p.xy-vec2(-.35,.68),fd);if(abs(p.z)>.03&&p.x<-.4&&ft>.25&&ft<.31&&p.y<.5)al=K*.4;
 vec2 bd=rot(p.xy-vec2(0.,.452),2.28);if(length(max(abs(bd)-vec2(.07,.034),0.))<.004&&abs(p.z)<.03&&abs(p.z)>.012)al=vec3(.05)*(.4+.9*step(.4,abs(sin(bd.x*190.)*sin(bd.y*190.))));
}else if(id<4.5){vec2 a=p.xy-vec2(p.x<0.?-.5:.5,.34);float l=length(a),an=atan(a.y,a.x);al=vec3(.028,.032,.034)*(.75+.5*twill(rot(a,p.x>0.?W:0.)));gl=40.;spec=.4;
 if(l>.322){al=vec3(.016)*(.8+.4*sin(an*220.));spec=.05;}else if(l>.314)em=.42;
 if(p.x<0.&&l<.075){al=vec3(.22)*(.5+.5*step(.25,abs(sin(an*9.+l*160.))));spec=.8;}else if(p.x<0.&&l<.22){al=vec3(.1);spec=.6;}
 if(p.x>.15&&l<.314){al*=.7+2.*pow(abs(cos(an-.9)),14.)+1.1*pow(abs(cos(an+.35)),30.);
  // sweeping concentric arcs, turning with the wheel
  float wa=mod(an-W+1.2,6.28318);for(int i=0;i<6;i++){float fi=float(i),r0=.105+.033*fi,s0=.25*sin(fi*2.3)+.35,ln=1.05+.55*sin(fi*1.7+1.);float on=smoothstep(.0085,.0068,abs(l-r0));float w1=mod(wa-s0,6.28318),w2=mod(wa-s0-3.3,6.28318);
   vec3 cc=i<2?vec3(.5,.56,.55):i<4?K*.55:vec3(.02,.3,.32);if(w1<ln)al=mix(al,cc,on);if(i>2&&w2<ln*.6)al=mix(al,cc,on);}}
}else if(id<5.5){al=vec3(.03,.034,.036);gl=50.;spec=.3;if(p.y<L.w-.1)al=vec3(.01);if(abs(p.y-L.w+.045-.25*(p.x-L.z))<.0022)em=.25;}
else{al=vec3(.14,.145,.143);gl=22.;}
vec3 ky=normalize(vec3(-.45,.95,.55));float df=max(dot(n,ky),0.);float ao=clamp(map(p+n*.05).x/.05,.15,1.)*.6+.4*clamp(map(p+n*.13).x/.13,.0,1.);
vec3 Lb=normalize(vec3(-.1,1.1,-1.3)-p);float bk=max(dot(n,Lb),0.);float fre=pow(1.-max(dot(n,-rd),0.),3.4);
vec3 q=al*(vec3(.95,1.05,1.08)*df*df*2.1+vec3(.08,.105,.11))*ao+K*al*bk*4.*ao+K*fre*(.5+.6*bk)*(.3+.7*smoothstep(.1,.9,p.y))*(.35+.65*ao);
vec3 rf=reflect(rd,n);q+=vec3(.75,.95,.95)*pow(max(dot(rf,ky),0.),gl)*spec*ao;
q+=K*spec*.35*smoothstep(.2,.95,rf.y)*exp(-abs(rf.x-S*.6)*2.2)*ao; // soft light bar reflected in glossy parts
q+=K*em;
float dx=S-p.x,fc=max(n.x*sign(dx),0.);q+=K*(fc*.75+.06)*exp(-abs(dx)*5.)*(al*6.+.09)*ao;
q+=mix(K,vec3(.8,1.,.97),.55)*(1.7*exp(-abs(dx)*330.)+.32*exp(-abs(dx)*60.));col=q;}
float tp=(S-ro.x)/rd.x;if(tp>0.&&tp<min(hit,tf)){vec3 p=ro+rd*tp;float k=smoothstep(.72,.1,abs(p.z))*smoothstep(0.,.03,p.y)*smoothstep(2.1,1.,p.y);
float s=fb(vec2(p.z*4.+T*.16,p.y*4.-T*.1));col+=K*k*(.02+.42*s*s*s);}
vec3 a0=vec3(S,0.,0.)-ro,a1=vec3(S,1.6,0.)-ro;vec2 s0=vec2(dot(a0,u),dot(a0,v))/dot(a0,w)*F,s1=vec2(dot(a1,u),dot(a1,v))/dot(a1,w)*F,sd=normalize(s1-s0),e=uv-s0;
float ds=abs(e.x*sd.y-e.y*sd.x),al2=dot(e,sd);float zb=dot(a0,w);float oc=(hit<zb/dot(rd,w))?.0:1.;float up=smoothstep(-.012,.0,al2);
col+=oc*up*(K*(.0042/(ds+.0026)*.62+.05*exp(-ds*13.))+vec3(.7,1.,.96)*exp(-ds*ds*350000.));
col*=1.-.55*smoothstep(.35,1.15,length((gl_FragCoord.xy/R-.5)*vec2(1.5,1.25)));
col=1.-exp(-col*1.45);col=pow(col,vec3(.62));col+=(hash(gl_FragCoord.xy+fract(T)*61.)-.5)*.028;
gl_FragDepth=hit<1e4?clamp(hit*dot(rd,w)/12.,0.,1.):.9999;o=vec4(col,1.);}`;

// smoke: a = (height, along, side, 0) for lines, (x, y, z, 1+random) for dust
const PV = `#version 300 es
precision highp float;in vec4 a;out vec2 q;out float soft;${CAM}
uniform float Q;
void main(){vec3 p;float br,sz;
if(a.w<.5){float x=-3.4+a.y*6.8,z0=a.z,y0=a.x,ph=y0*17.+z0*31.;
 float b=smoothstep(-1.35,-.52,x)*(1.-smoothstep(.15,1.9,x)),over=smoothstep(.8,1.06,y0),near=exp(-z0*z0*7.);
 float y=y0+b*over*near*.36*exp(-(y0-1.)*1.5);
 float z=z0+sign(z0)*b*(1.-over*.7)*.2*near;
 float wk=smoothstep(.3,2.2,x)*near*exp(-max(y0-1.05,0.)*2.4)*(.5+Q);
 y+=wk*.12*(sin(x*6.-T*2.6*FL+ph)+.6*sin(x*13.-T*4.1*FL+ph*2.3));z+=wk*.1*sin(x*8.-T*3.*FL+ph*1.7);
 p=vec3(x,max(y,.02),z);
 float pu=pow(.5+.5*sin(x*1.7-T*1.5*FL+ph),6.);br=(.09+.42*pu+1.*exp(-abs(x-S)*6.))*smoothstep(3.4,1.6,abs(x))*(.45+.55*near)*exp(-max(y0-1.3,0.)*1.2);sz=1.5;soft=0.;}
else{float x=mod(a.x*7.+T*FL*(.16+.2*fract(a.w*7.3)),7.)-3.5;p=vec3(x,a.y*2.6-.2+.05*sin(T*.5+a.x*40.),a.z*4.4-2.);br=.85+2.2*exp(-abs(x-S)*4.);sz=0.;soft=1.;}
vec3 ro,u,v,w;cam(ro,u,v,w);vec3 e=p-ro;float z=dot(e,w);vec2 s=(vec2(dot(e,u),dot(e,v))/z*F+V.zw)*sc()/R*2.;
float px=sc()/900.;if(a.w>=.5){float bl=abs(z-3.5);sz=(1.8+bl*bl*2.6)*(.6+.8*fract(a.w*3.7));br/=1.+bl*bl*2.2;}
gl_PointSize=max(sz*px,1.);gl_Position=z<.3?vec4(2,2,2,1):vec4(s,clamp(z/12.,0.,1.)*2.-1.,1.);q=vec2(br,0.);}`;
const PF = `#version 300 es
precision highp float;in vec2 q;in float soft;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;float m=soft>.5?smoothstep(1.,.55,r):1.;vec3 c=mix(vec3(.12,.88,.8),vec3(.85,1.,.98),clamp(q.x-.35,0.,1.));o=vec4(c*q.x*m*.62,1.);}`;

const SEG = 400, SIDES = [-0.05, 0.05, -0.2, 0.2, -0.42, 0.42, -0.75], ROWS = 8, LINES = SIDES.length * ROWS;

/**
 * Start the tunnel on a canvas. opts: yaw, pitch, zoom, shift(w) -> [x, y], flow, rough, drag.
 * Returns { set(opts), draw(t), stop() } or null when WebGL2 is missing.
 */
export function startTunnel(el, opts = {}) {
  const gl = el.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const o = { yaw: -0.5, pitch: 0.07, zoom: 1, shift: () => [0, 0], flow: 1, rough: 0.5, drag: true, maxDpr: 1.5, ...opts };
  const mk = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); }
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); return p;
  };
  const A = mk('#version 300 es\nin vec4 a;void main(){gl_Position=vec4(a.xy,0.,1.);}', FS), B = mk(PV, PF);
  for (const p of [A, B]) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('Tunnel shader failed', gl.getProgramInfoLog(p), gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join()); return null; }
  const buf = (d) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); return b; };
  const pts = []; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  SIDES.forEach((z, s) => { for (let l = 0; l < ROWS; l++) for (let i = 0; i < SEG; i++) pts.push(0.14 + l * 0.235 + (s % 3) * 0.07, i / (SEG - 1), z, 0); });
  for (let i = 0; i < 1100; i++) pts.push(rnd(), rnd(), rnd(), 1 + rnd());
  const tri = buf([-1, -1, 0, 0, 3, -1, 0, 0, -1, 3, 0, 0]), smoke = buf(pts), n = pts.length / 4;
  const loc = (p) => { const m = {}; return new Proxy(m, { get: (_, k) => (k in m ? m[k] : (m[k] = gl.getUniformLocation(p, k))) }); }, ua = loc(A), ub = loc(B);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let q = 1, raf = 0, last = 0, slow = 0, seen = true, mx = 0, my = 0, cx = 0, cy = 0, drag = null, turn = 0, time = 3.1, dead = false, flow = o.flow, air = 0;
  // two-link leg: hip fixed, ankle follows the pedal
  const leg = (ax, ay) => { const hx = 0.165, hy = 0.99, dx = ax - hx, dy = ay - hy, U = 0.43, W = 0.425, D = Math.min(U + W - 0.004, Math.hypot(dx, dy)), a = (U * U - W * W + D * D) / (2 * D), h = Math.sqrt(Math.max(0, U * U - a * a)), ux = dx / D, uy = dy / D; return [hx + ux * a + uy * h, hy + uy * a - ux * h, hx + ux * D, hy + uy * D]; };
  const draw = () => {
    const cw = el.clientWidth, ch = el.clientHeight; if (!cw || !ch) return;
    const k = Math.min(devicePixelRatio || 1, o.maxDpr) * q, w = Math.max(2, Math.round(cw * k)), h = Math.max(2, Math.round(ch * k));
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    cx += (mx - cx) * 0.06; cy += (my - cy) * 0.06;
    const scan = o.laser ?? -1.0 + 2 * (0.5 - 0.5 * Math.cos(time * 0.42)), C = time * 2.2, cr = 0.17;
    const L1 = leg(0.09 + Math.cos(C) * cr + 0.105, 0.25 + Math.sin(C) * cr + 0.112), L2 = leg(0.09 - Math.cos(C) * cr + 0.105, 0.25 - Math.sin(C) * cr + 0.112), [sx, sy] = o.shift(cw);
    gl.viewport(0, 0, w, h); gl.enable(gl.DEPTH_TEST);
    for (const [p, u] of [[A, ua], [B, ub]]) {
      gl.useProgram(p); gl.uniform2f(u.R, w, h); gl.uniform1f(u.T, p === B ? air : time); gl.uniform1f(u.S, scan); gl.uniform1f(u.Z, o.zoom); gl.uniform1f(u.FL, 1); gl.uniform1f(u.Q, o.rough);
      gl.uniform4f(u.V, o.yaw + turn + cx * 0.16, o.pitch + cy * 0.05, sx, sy);
      if (p === A) { gl.uniform4f(u.L1, ...L1); gl.uniform4f(u.L2, ...L2); gl.uniform1f(u.C, C); gl.uniform1f(u.W, time * 5); gl.disable(gl.BLEND); gl.depthFunc(gl.ALWAYS); gl.depthMask(true); gl.bindBuffer(gl.ARRAY_BUFFER, tri); }
      else { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthFunc(gl.LESS); gl.depthMask(false); gl.bindBuffer(gl.ARRAY_BUFFER, smoke); }
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      if (p === A) gl.drawArrays(gl.TRIANGLES, 0, 3);
      else { for (let i = 0; i < LINES; i++) gl.drawArrays(gl.LINE_STRIP, i * SEG, SEG); gl.drawArrays(gl.POINTS, LINES * SEG, n - LINES * SEG); }
    }
  };
  const loop = (t) => {
    raf = 0; if (dead) return; const dt = last ? t - last : 16; last = t; const s = Math.min(dt, 50) / 1000; time += s; flow += (o.flow - flow) * 0.05; air += s * flow;
    if (dt > 30 && dt < 400) { if (++slow > 12 && q > 0.35) { q = Math.max(0.35, q * 0.8); slow = 0; } } else slow = Math.max(0, slow - 1);
    draw(); go();
  };
  const go = () => { if (!raf && seen && !dead && !still.matches) raf = requestAnimationFrame(loop); };
  const nudge = () => { if (still.matches && !dead) draw(); };
  const move = (e) => { mx = (e.clientX / innerWidth) * 2 - 1; my = 1 - (e.clientY / innerHeight) * 2; if (drag !== null) { turn = Math.max(-0.75, Math.min(1.0, turn - (e.clientX - drag) * 0.004)); drag = e.clientX; } nudge(); };
  const down = (e) => { if (o.drag) drag = e.clientX; }, up = () => { drag = null; }, chg = () => { last = 0; go(); }, lost = (e) => { e.preventDefault(); dead = true; el.style.visibility = 'hidden'; };
  const io = new IntersectionObserver((x) => { seen = x[0].isIntersecting; last = 0; go(); }); io.observe(el);
  const ro = new ResizeObserver(() => { if (!raf) draw(); }); ro.observe(el);
  addEventListener('pointermove', move, { passive: true }); el.addEventListener('pointerdown', down); addEventListener('pointerup', up); addEventListener('pointercancel', up); still.addEventListener('change', chg); el.addEventListener('webglcontextlost', lost);
  draw(); go();
  return {
    set(x) { Object.assign(o, x); nudge(); },
    draw(t) { time = air = t; draw(); },
    stop() { dead = true; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); still.removeEventListener('change', chg); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
