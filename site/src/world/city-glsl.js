/*
 * One air, one set of lights and one shadow map for everything in the city.
 *   d     0 the stopped night, 1 approved       sun     how far up the sun has come
 *   ct    the city's own clock: it only runs once time does     signal  1 where the avenue has green, per crossing
 *   key   the one light that casts shadows: the moon at night, the sun after
 */
export const COMMON = `
precision highp float;
uniform float d, sun, t, ct, mirror, fine; uniform vec2 wind; uniform vec3 signal; uniform vec3 sunDir, beacon, boltAt, keyDir, keyColor;
uniform sampler2D noiseMap, heightMap, shadowMap2; uniform mat4 shadowMatrix2;

// No sine: the usual one-liner gives different answers on different graphics cards.
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n1(vec2 p){ return texture2D(noiseMap,p/256.).r; }

vec3 haze(vec3 dir){
  float up=max(dir.y,0.), toSun=max(0.,dot(normalize(vec3(dir.x,max(dir.y,-.02),dir.z)),sunDir));
  vec3 night=mix(vec3(.082,.050,.052),vec3(.016,.020,.046),smoothstep(-.02,.42,dir.y));
  vec3 early=mix(vec3(.165,.098,.125),vec3(.022,.045,.125),smoothstep(-.03,.42,dir.y));
  vec3 morning=mix(vec3(.62,.33,.21),vec3(.12,.225,.42),smoothstep(-.02,.45,dir.y))+vec3(.95,.42,.12)*pow(toSun,8.)*.75;
  return mix(night,mix(early,morning,sun),d);
}

float unpackDepth(vec4 c){ return dot(c,vec4(1.,1./255.,1./65025.,1./16581375.)); }
float lit1(vec3 s){ return step(s.z,unpackDepth(textureLod(shadowMap2,s.xy,0.))); }
/** 1 in the light, 0 in shadow, soft at the edge. */
float shadowAt(vec3 w, vec3 n){
  vec3 s=(shadowMatrix2*vec4(w+n*.16,1.)).xyz; if(s.x<.01||s.y<.01||s.x>.99||s.y>.99||s.z>1.) return 1.;
  s.z-=.0011;
  if(mirror>.5) return lit1(s);
  if(fine<.5){ vec2 o=vec2(.55/2048.); return .25*(lit1(s+vec3(o,0.))+lit1(s-vec3(o,0.))+lit1(s+vec3(o.x,-o.y,0.))+lit1(s+vec3(-o.x,o.y,0.))); }
  float a=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))), px=1.5/2048.; float sum=0.;
  for(int i=0;i<6;i++){ float r=sqrt((float(i)+.5)/6.)*px, b=a+float(i)*2.4; sum+=lit1(vec3(s.xy+r*vec2(cos(b),sin(b)),s.z)); }
  return sum/6.;
}
float cityHeight(vec2 xz){ return textureLod(heightMap,(xz+vec2(128.,192.))/256.,0.).r*51.; }
/** How much sky this point can see, from the height of the city around it. */
float openSky(vec3 w, vec3 n){
  if(mirror>.5) return mix(.35,1.,smoothstep(0.,16.,w.y));
  float shut=0.; int step1=fine>.5?1:2;
  for(int i=0;i<6;i+=step1){ float a=float(i)*1.0472+.4, r=i%2==0?2.4:6.5; vec2 e=vec2(cos(a),sin(a));
    float rise=max(0.,cityHeight(w.xz+n.xz*.8+e*r)-w.y)/r; shut+=(rise/sqrt(1.+rise*rise))*(.6+.4*max(0.,dot(e,n.xz)+(1.-length(n.xz)))); }
  return clamp(1.-shut*float(step1)/5.2,.06,1.);
}

const vec3 SODIUM=vec3(1.,.56,.24);
/** Street lamps: the two nearest along the kerb, plus the glow that fills every street. */
vec3 street(vec3 w, vec3 n){
  float on=1.-d*sun; vec3 c=vec3(0.);
  float side=w.x<0.?-1.:1.;
  if(w.z>-108.&&abs(w.x)<20.&&w.y<14.) for(int i=0;i<2;i++){
    float z=(floor(w.z/8.)+float(i))*8.; vec3 to=vec3(side*4.05,2.45,z)-w; float q=dot(to,to);
    c+=max(0.,dot(n,to)/sqrt(q)*.85+.15)/(1.+q*.42); }
  c*=3.1; c+=.16*exp(-w.y*.34)*(.55+.9*n1(w.xz*.9+31.));
  return c*SODIUM*on;
}
/** Everything that falls on a surface. */
vec3 lightOn(vec3 w, vec3 n){
  float sky=openSky(w,n);
  vec3 up=mix(vec3(.050,.058,.105),mix(vec3(.17,.20,.33),vec3(.36,.38,.52),sun),d);
  vec3 c=up*(.55+.45*n.y)*sky + haze(vec3(n.x,.06,n.z))*.38*sky*(1.-abs(n.y));
  float facing=max(0.,dot(n,keyDir));
  if(facing>0.) c+=keyColor*facing*shadowAt(w,n);
  c+=street(w,n);
  if(d<1.){
    vec3 b=boltAt-w; float far=length(b); c+=(1.-d)*vec3(.95,.92,1.7)*max(0.,dot(n,b/far))*exp(-far*.034)*1.15;
    vec3 r=beacon+vec3(0.,1.,2.)-w; far=length(r); c+=(1.-d)*vec3(2.5,.16,.08)*(.12+.88*max(0.,dot(n,r/far)))*exp(-far*.17);
  }
  return c;
}
/** What shiny things see: sky above, a rough skyline with lights in it below. */
/** The same, as bodywork shows it: no single window, just where the light is. */
vec3 sheen(vec3 r){ vec3 low=mix(vec3(.055,.034,.022),vec3(.16,.11,.10)*(.4+sun),d); return mix(low,haze(r)*1.5,smoothstep(.02,.42,r.y)); }
vec3 around(vec3 r){
  vec3 sky=haze(r); float az=atan(r.x,r.z)*9.; float line=.10+.34*h1(vec2(floor(az),3.))*(.6+.4*h1(vec2(floor(az*2.7),8.)));
  float wall=smoothstep(line+.02,line-.02,r.y);
  vec3 c=mix(vec3(.020,.017,.022),vec3(.20,.14,.13)*(.4+sun),d);
  vec2 g=vec2(az*7.,r.y*46.); vec2 e=fwidth(g); float clear=smoothstep(1.2,.4,max(e.x,e.y));
  float dot1=step(.80,h1(floor(g)))*step(.25,fract(g.x))*step(.3,fract(g.y));
  c+=mix(.1,dot1,clear)*vec3(.95,.62,.32)*(1.-.75*d*sun);
  return mix(sky,c,wall);
}
/** Distance, ground mist lit by the lamps, and shafts of light where the shadow map lets them through. */
/** The two nearest street lamps, as anything glossy shows them. */
vec3 glints(vec3 w, vec3 r, float tight){
  float side=w.x<0.?-1.:1.; vec3 c=vec3(0.);
  for(int i=0;i<2;i++) for(int j=0;j<2;j++){ vec3 to=vec3((j==0?side:-side)*4.05,2.45,(floor(w.z/8.)+float(i))*8.)-w; float q=dot(to,to); c+=pow(max(0.,dot(r,to/sqrt(q))),tight)/(1.+q*.10); }
  return c*SODIUM*(1.-d*sun);
}
vec3 inAir(vec3 c, vec3 w){
  vec3 to=w-cameraPosition; float far=length(to); vec3 dir=to/far;
  float thick=1.-exp(-far*mix(.0060,mix(.0046,.0034,sun),d));
  float low=(1.-exp(-far*.020))*exp(-max(w.y,0.)*.20);
  vec3 air=haze(dir);
  c=mix(c,air,thick);
  c=mix(c,mix(air+vec3(.070,.032,.011)*(1.-d*sun),air*1.05,d*sun),low*mix(.44,mix(.40,.20,sun),d));
  if(fine>.5&&mirror<.5){
    float reach=min(far,70.), jitter=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))), sum=0.;
    for(int i=0;i<8;i++){ vec3 q=cameraPosition+dir*reach*(float(i)+jitter)/8.; vec3 s=(shadowMatrix2*vec4(q,1.)).xyz;
      float open=s.x<0.||s.y<0.||s.x>1.||s.y>1.?1.:lit1(s-vec3(0.,0.,.001)); sum+=open*exp(-max(q.y-6.,0.)*.035); }
    float ahead=max(0.,dot(dir,keyDir)); c+=keyColor*(sum/8.)*(1.-exp(-reach*.012))*mix(.035,.055+.34*pow(ahead,6.),d);
  }
  return c;
}
`;

export const BUILDING_VERTEX = `
invariant gl_Position;
attribute vec2 who; varying vec3 w,n,l; flat varying vec3 size; flat varying vec2 own;
void main(){
  mat3 m=mat3(instanceMatrix); size=vec3(length(m[0]),length(m[1]),length(m[2])); own=who;
  vec4 q=instanceMatrix*vec4(position,1.); w=q.xyz; l=position*size; n=normalize(normal/size);
  if(size.y>0.&&abs(normal.y)>.99||abs(normal.x)>.99||abs(normal.z)>.99) n=normal;
  gl_Position=projectionMatrix*viewMatrix*q; }`;

export const BUILDING_FRAGMENT = `${COMMON}
uniform float front; varying vec3 w,n,l; flat varying vec3 size; flat varying vec2 own;

float boxIn(vec2 p, vec4 r, vec2 e){ vec2 a=smoothstep(r.xz-e,r.xz+e,p)*smoothstep(r.yw+e,r.yw-e,p); return a.x*a.y; }

/** A room, found by following the eye ray through the window: walls, ceiling light, furniture, blinds. */
vec3 room(vec2 g, vec2 run, vec2 cell, float id, float shop){
  float a=h1(cell+id*3.1), b=h1(cell*1.7+id+5.), c=h1(cell+id*7.7+11.);
  vec3 tint=a<.62?mix(vec3(1.,.60,.29),vec3(1.,.76,.48),b):a<.9?vec3(1.,.90,.74):vec3(.62,.80,1.);
  float power=mix(.35,1.35,c*c)*mix(1.,1.45,shop);
  vec2 go=vec2(abs(run.x)<1e-4?1e-4:run.x,abs(run.y)<1e-4?1e-4:run.y);
  float deep=mix(1.1,1.8,b);
  vec2 edge=(step(0.,go)-g)/go; float s=min(min(edge.x,edge.y),deep); vec2 hit=g+go*s;
  float shade; vec3 wall=mix(vec3(.80,.74,.66),mix(vec3(.55,.62,.60),vec3(.78,.55,.42),b),step(.5,c));
  if(s>=deep-1e-3){ shade=.62; float door=boxIn(hit,vec4(.12+.5*a,.30+.5*a,0.,.68),vec2(.01)); wall*=1.-.55*door; wall*=1.-.35*boxIn(hit,vec4(.55-.3*b,.80-.3*b,.45,.72),vec2(.01)); }
  else if(edge.y<edge.x){ if(go.y>0.){ shade=.95; float lamp=boxIn(vec2(fract(hit.x*2.),s/deep),vec4(.3,.7,.25,.6),vec2(.02)); wall=mix(wall,vec3(4.2),lamp); } else { shade=.34; wall=vec3(.45,.34,.26); } }
  else shade=.5;
  vec3 col=wall*shade*mix(1.,.62,s/deep);
  float mid=.55*deep; if(s>mid){ vec2 q=g+go*mid; float top=.22+.26*h1(vec2(floor(q.x*4.),id+cell.x*3.+cell.y)); if(q.y<top) col*=.22; }
  float fold=h1(cell+id*5.3+2.);
  if(shop<.5){
    if(fold>.66){ float drop=mix(.25,.95,h1(cell+id+21.)); if(g.y>1.-drop){ float slat=.72+.28*step(.35,fract(g.y*22.)); col=vec3(.62,.55,.46)*slat*.62; } }
    else if(fold>.40){ float open=.16+.16*b; if(g.x<open||g.x>1.-open) col=mix(vec3(.60,.47,.36),vec3(.42,.36,.40),a)*(.55+.25*sin(g.x*70.)); }
  }
  return col*tint*power;
}

void main(){
  vec3 V=normalize(w-cameraPosition), N=normalize(n); float kind=own.y, id=own.x;
  float a1=h1(vec2(id,1.)), a2=h1(vec2(id,2.)), a3=h1(vec2(id,3.));
  bool wallFace=abs(N.y)<.5, onX=abs(N.x)>.5;
  float grime=n1(vec2(onX?w.z:w.x,w.y)*vec2(9.,.7)+id*7.)*.5+n1(w.xz*5.+w.y*3.)*.5;
  vec3 alb; float gloss=.0;
  if(kind<-5.5){ float go=w.z>-3.?signal.x:w.z>-47.?signal.y:signal.z; bool red=kind>-6.5; vec3 lamp=red?vec3(7.,.35,.12)*(1.-go):vec3(.15,5.5,1.7)*go; gl_FragColor=vec4(inAir(lamp+(red?vec3(.05,.01,.01):vec3(.01,.04,.02)),w),1.); return; }
  if(kind<-4.5){ vec3 dye=a1<.3?vec3(.20,.035,.03):a1<.55?vec3(.03,.075,.06):a1<.8?vec3(.035,.045,.085):vec3(.24,.21,.16); alb=dye*(a2>.5?.7+.6*step(.5,fract(w.z*3.2)):1.); }
  else if(kind<-3.5) alb=vec3(.20,.13,.09)*(.7+.5*n1(vec2(atan(l.x,l.z)*30.,1.)));
  else if(kind<-2.5){ gl_FragColor=vec4(inAir(mix(vec3(6.,3.6,1.7),vec3(.35),d*sun),w),1.); return; }
  else if(kind<-1.5){ alb=vec3(.115,.118,.125); gloss=.25; }
  else if(kind<-.5) alb=mix(vec3(.33,.30,.27),vec3(.21,.20,.21),a1);
  else if(kind<.5) alb=mix(vec3(.40,.35,.29),vec3(.27,.25,.25),a1);
  else if(kind<1.5) alb=mix(vec3(.075,.08,.095),vec3(.15,.14,.14),a1);
  else if(kind<2.5) alb=mix(vec3(.33,.32,.31),vec3(.22,.22,.24),a1);
  else alb=mix(vec3(.25,.105,.075),vec3(.29,.19,.13),a1);
  alb*=.62+.62*grime;

  if(kind<-.5||!wallFace){
    if(!wallFace&&kind>-.5) alb=mix(vec3(.10,.095,.095),vec3(.16,.15,.145),a2)*(.6+.8*n1(w.xz*3.+id)); // tar and gravel
    vec3 c=alb*lightOn(w,N);
    // wet: roofs hold water, metal shines
    float puddle=wallFace?0.:smoothstep(.50,.62,n1(w.xz*1.7+id*3.)); float f=.03+.97*pow(1.-max(0.,dot(-V,N)),5.);
    c+=around(reflect(V,N))*f*max(gloss,mix(.25,.9,puddle)*step(.5,N.y))*mix(1.,.5,d);
    gl_FragColor=vec4(inAir(c,w),1.); return;
  }

  // ---- a wall with windows: work in windows, not in metres, so none is ever cut by a corner ----
  vec3 T=onX?vec3(0.,0.,-N.x):vec3(N.z,0.,0.);
  float width=onX?size.z:size.x, along=dot(l,T)+width*.5, high=l.y+size.y*.5;
  float want=kind<.5?.78:kind<1.5?.56:kind<2.5?1.05:.86, pier=kind<.5||kind>2.5?.32:.12;
  float count=max(1.,floor((width-2.*pier)/want)), cw=(width-2.*pier)/count, floors=max(1.,floor(size.y+.5)), fh=size.y/floors;
  vec2 p=vec2((along-pier)/cw,high/fh), cell=floor(p), f=p-cell; vec2 wide=vec2(fwidth(along)/cw,fwidth(high)/fh);
  bool ground=w.y-high<.05&&cell.y<.5;
  vec4 open=kind<.5?vec4(.25,.75,.20,.80):kind<1.5?vec4(.035,.965,.05,.965):kind<2.5?vec4(.01,.99,.34,.86):vec4(.24,.76,.22,.74);
  // no two owners fitted the same windows
  if(!ground&&(kind<.5||kind>2.5)){ float slim=(a2-.5)*.09, tall=(a3-.5)*.10; open+=vec4(slim,-slim,-tall*.6,tall); }
  if(ground) open=vec4(.05,.95,.10,.70);
  float inset=ground?.16:kind<.5?.11:kind<1.5?.025:kind<2.5?.07:.09;
  float inRow=step(0.,cell.x)*step(cell.x,count-1.);
  float cut=boxIn(f,open,wide*.6)*inRow;
  vec2 run=vec2(dot(V,T)/cw,V.y/fh)/max(-dot(V,N),.10);

  // brickwork and stone courses, only as close as they can be drawn
  if(kind>2.5){ vec2 b=vec2(along*4.6+.5*mod(floor(high*13.),2.),high*13.); float clear=smoothstep(.55,.12,max(fwidth(b.x),fwidth(b.y))); vec2 e=abs(fract(b)-.5);
    alb*=mix(1.,(1.-.42*max(smoothstep(.40,.47,e.y),smoothstep(.45,.485,e.x)))*(.78+.44*h1(floor(b))),clear); }
  else if(kind<.5){ float course=abs(fract(high*3.)-.5); alb*=1.-.22*smoothstep(.45,.49,course)*smoothstep(.4,.1,fwidth(high)*3.); }
  // rain streaks under every sill, dirt under every ledge
  float streak=n1(vec2(along*17.,high*.9+id))*smoothstep(open.z,0.,f.y); alb*=1.-.40*streak*step(kind,2.5);

  vec3 lightHere=lightOn(w,N);
  vec3 c=alb*lightHere;
  // the shop sign: a painted board, some of them lit from behind
  if(ground){ float shop=floor(along/1.9), lit=h1(vec2(shop,id+3.)), board=boxIn(vec2(fract(along/1.9),f.y),vec4(.03,.97,.77,.95),vec2(fwidth(along)/1.9,wide.y)*.6);
    float letters=step(.32,h1(floor(vec2(along*13.,f.y*32.))+id))*boxIn(vec2(fract(along/1.9),f.y),vec4(.16,.70+.14*lit,.82,.90),vec2(.01));
    vec3 neon=lit<.4?vec3(1.,.62,.28):lit<.62?vec3(.9,.95,1.):lit<.8?vec3(1.,.22,.14):vec3(.35,.8,1.);
    c=mix(c,vec3(.03)*lightHere+letters*neon*mix(.25,1.7,step(.35,a3))*(1.-.7*d*sun)*smoothstep(.5,.15,fwidth(along)*6.)+neon*.05,board); }
  // sills and lintels stand out from the wall
  float sill=boxIn(f,vec4(open.x-.05,open.y+.05,open.z-.07,open.z),wide*.6)*inRow; if(kind<.5||kind>2.5) c=mix(c,vec3(.34,.31,.28)*lightHere*1.3,sill);
  float shadeTop=smoothstep(open.w-.16,open.w,f.y);

  float awake=d*smoothstep(front-9.,front+5.,w.z+(a3-.5)*7.);
  float floorOn=h1(vec2(cell.y,id*1.3)), density=.05+.30*a2*a2+(kind>.5&&kind<2.5?.45*step(.80,floorOn):0.)+.34*awake;
  if(ground) density=.80;
  float on=step(h1(cell+vec2(id*13.,id*5.)+(onX?N.x*40.:N.z*80.)),density);
  float near=mirror>.5?0.:smoothstep(.34,.10,max(wide.x,wide.y));
  float dim=mix(1.,.42,d*sun);

  // the glass sits back in the wall, so the wall hides part of it when seen from the side
  vec2 g=f+run*inset; float inside=boxIn(g,open,wide*.6+.004);
  vec2 pane=(g-open.xz)/(open.yw-open.xz);
  float bars=max(smoothstep(.045,.03,min(min(pane.x,1.-pane.x),min(pane.y,1.-pane.y))),kind<1.5&&kind>.5?0.:smoothstep(.02,.012,abs(pane.x-.5)));
  if(kind<.5||kind>2.5) bars=max(bars,smoothstep(.022,.012,abs(pane.y-.52)));
  // no two panes hang quite true, which is what breaks a reflection up
  vec3 M=normalize(N+T*(h1(cell+id)-.5)*.055+vec3(0.,(h1(cell+id+4.)-.5)*.05,0.));
  vec3 R=reflect(V,M); float fres=clamp(mix(.05,.16,step(.5,kind)*step(kind,1.5))+.95*pow(1.-max(0.,dot(-V,M)),5.),0.,1.);
  vec3 mirrorOf=around(R)*mix(.9,1.25,d)+d*sun*vec3(5.,2.5,.9)*pow(max(0.,dot(R,sunDir)),90.);
  vec3 typical=vec3(1.,.70,.42)*.40;
  vec3 within=on>.5?(near>.01?mix(typical,room(clamp(pane,0.,1.),run/(open.yw-open.xz),cell,id,ground?1.:0.)*.78,near):typical*mix(.5,1.5,h1(cell+id*2.)))*dim:vec3(.006,.007,.010)+.05*lightHere*d;
  vec3 glass=mix(within,mirrorOf,fres);
  glass=mix(glass,vec3(.10,.095,.09)*lightHere+.10*within,bars*near);
  vec3 reveal=alb*lightHere*.45+within*.16*on;
  vec3 window=mix(glass,mix(reveal,glass,inside),near); window*=1.-.25*shadeTop*near*(1.-on);
  float sharp=smoothstep(1.1,.38,max(wide.x,wide.y)), area=(open.y-open.x)*(open.w-open.z);
  vec3 average=mix(vec3(.01),typical*dim,density)+mirrorOf*fres*.5;
  c=mix(mix(c,average,area),mix(c,window,cut),sharp);
  gl_FragColor=vec4(inAir(c,w),1.);
}`;

export const GROUND_FRAGMENT = `${COMMON}
uniform sampler2D mirrorMap; uniform mat4 mirrorMatrix; varying vec3 w;
float band(float x, float a, float b){ float e=fwidth(x)+.004; return smoothstep(a-e,a+e,x)*smoothstep(b+e,b-e,x); }
void main(){
  vec3 V=normalize(w-cameraPosition); float ax=abs(w.x), far=length(w-cameraPosition);
  float cross1=abs(mod(w.z-19.+22.,44.)-22.), side=mod(ax-8.,29.);          // distance to a cross street; place within a block
  float inCross=band(cross1,-1.,2.9), inAvenue=band(ax,-1.,4.45)*step(-104.,w.z), inSide=step(8.,ax)*band(side,22.9,28.1);
  float road=max(max(inAvenue,inCross),inSide);
  float grain=n1(w.xz*38.)*.5+n1(w.xz*11.)*.5, patches=n1(w.xz*1.3);
  vec3 asphalt=vec3(.062,.060,.064)*(.65+.6*grain)*(.75+.5*patches);
  vec2 slab=w.xz*1.5; vec2 e=abs(fract(slab)-.5); float clear=smoothstep(.5,.1,max(fwidth(slab.x),fwidth(slab.y)));
  vec3 paving=vec3(.17,.16,.155)*(.7+.5*grain)*mix(1.,(.85+.3*h1(floor(slab)))*(1.-.5*smoothstep(.46,.485,max(e.x,e.y))),clear);
  float kerb=max(band(ax,4.42,4.58)*step(-104.,w.z)*(1.-inCross),band(cross1,2.86,3.02)*(1.-inAvenue));
  vec3 alb=mix(mix(paving,asphalt,road),vec3(.27,.26,.25),kerb*(1.-inSide));
  // paint, worn where the wheels go
  float worn=.45+.55*n1(w.xz*6.+9.), paint=0.;
  if(w.z>-104.){
    float clearOf=smoothstep(3.6,4.4,cross1);
    paint=max(paint,(band(ax,.05,.10))*clearOf);
    paint=max(paint,(band(ax,1.27,1.33)+band(ax,2.52,2.58))*step(.5,fract(w.z*.55))*clearOf);
    paint=max(paint,band(cross1,3.15,4.05)*step(ax,4.2)*step(.5,fract(w.x*1.7+.25)));          // zebra
    paint=max(paint,band(cross1,4.35,4.5)*step(ax,4.2));
  }
  alb=mix(alb,vec3(.55,.53,.49),paint*worn*.8);
  float hole=smoothstep(.27,.25,length(vec2(ax-1.9,mod(w.z,17.)-8.))); alb=mix(alb,vec3(.045)*(.6+.8*step(.5,fract(w.z*9.))),hole);
  vec3 N=vec3(0.,1.,0.);
  vec3 c=alb*.62*lightOn(w,N);
  // ---- wet: a mirror image, stretched towards you and broken by the grain; still water in the low places ----
  float puddle=smoothstep(.47,.60,patches*.7+n1(w.xz*4.)*.3)*mix(.7,1.,road), rough=mix(1.,.12,puddle);
  vec2 bump=(vec2(n1(w.xz*21.),n1(w.zx*21.+77.))-.5)*rough;
  // rings where the rain lands. At 03:12 they have stopped halfway out, like everything else.
  float raining=(1.-d*sun)*smoothstep(26.,7.,far)*fine*(1.-mirror); vec2 rings=vec2(0.);
  if(raining>.01) for(int k=0;k<3;k++){ float many=k==0?1.5:k==1?2.3:3.4; vec2 q=w.xz*many+float(k)*17.3, i=floor(q); float a=h1(i+float(k)*5.), beat=ct*(.7+.5*a)+a*9., age=fract(beat);
      vec2 o=fract(q)-.5-(vec2(h1(i+floor(beat)*3.1),h1(i.yx+floor(beat)*1.7+9.))-.5)*.36; float l=length(o), r=age*.34, off=(l-r)*46.;
      rings+=o/max(l,.02)*sin(off)*exp(-off*off*.06)*(1.-age)*smoothstep(.02,.10,r); }
  rings*=raining; bump+=rings*1.5*(.35+.65*puddle);
  vec4 m=mirrorMatrix*vec4(w,1.); vec2 uv=m.xy/m.w; vec3 seen=vec3(0.); float total=0.;
  for(int i=0;i<5;i++){ float k=(float(i)-2.)*.5; float g=exp(-k*k*1.4); seen+=g*texture2D(mirrorMap,clamp(uv+vec2(bump.x*.035,bump.y*.09+k*.055*rough)*mix(1.,.35,smoothstep(4.,60.,far)),.002,.998)).rgb; total+=g; }
  seen=min(seen/total,vec3(6.));
  float fres=.035+.965*pow(1.-max(0.,dot(-V,N)),5.);
  float wet=mix(.42,1.,puddle)*mix(1.,.45,d*sun);
  c=mix(c*mix(1.,.62,puddle*.6),seen,clamp(fres*1.25+.10*puddle+.045,0.,.92)*wet);
  c+=glints(w,reflect(V,normalize(vec3(bump.x*.5+rings.x*.6,1.,bump.y*.5+rings.y*.6))),mix(60.,420.,puddle))*mix(.5,3.2,puddle)*wet;
  gl_FragColor=vec4(inAir(c,w),1.);
}`;

/** Walls once with no light at all, so that the expensive pass only ever paints what can be seen. */
export const DEPTH_ONLY_VERTEX = `
invariant gl_Position;
void main(){ vec4 q=instanceMatrix*vec4(position,1.); gl_Position=projectionMatrix*viewMatrix*q; }`;
