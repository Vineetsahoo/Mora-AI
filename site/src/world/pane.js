import { DataTexture, LinearFilter, MathUtils, Mesh, PlaneGeometry, RedFormat, ShaderMaterial } from 'three';
import { wind } from './wind.js';

/*
 * The window. A city out of focus behind it (three rows of blocks that slide past each other as you move), and on the
 * glass itself: breath, beads, and drops that stick, slip and leave a clear trail. Each drop bends the city behind it.
 * The breath can be wiped with the pointer, and comes back.
 */
const W = 96;
export const PANE = { x: 2.55, y: 1.5, z: -3.665, size: 1.2 };

export function createPane(uDawn, uFlash) {
  const wipe = new Uint8Array(W * W);
  const wipeMap = new DataTexture(wipe, W, W, RedFormat);
  wipeMap.magFilter = wipeMap.minFilter = LinearFilter;
  wipeMap.unpackAlignment = 1;
  wipeMap.needsUpdate = true;
  const uniforms = { t: { value: 0 }, d: uDawn, flash: uFlash, wind: wind.u, wipeMap: { value: wipeMap } };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader:
      'varying vec2 v; varying vec3 ray; void main(){ v=uv; vec4 w=modelMatrix*vec4(position,1.); ray=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec2 v; varying vec3 ray; uniform float t,d,flash; uniform vec2 wind; uniform sampler2D wipeMap;
    float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
    vec3 sky(vec2 p){
      vec3 night=mix(vec3(.40,.155,.15),vec3(.052,.040,.115),smoothstep(.12,.95,p.y)), early=mix(vec3(1.15,.62,.30),vec3(.30,.47,.80),smoothstep(.12,.95,p.y));
      float cloud=n(p*vec2(2.6,6.)+vec2(wind.y*.05,0.))*.6+n(p*vec2(6.,13.)+vec2(wind.y*.09,3.))*.4;
      night*=.62+.75*cloud; night+=vec3(.55,.55,.95)*flash*(.25+.9*cloud)*smoothstep(.1,.7,p.y);
      early=mix(early,vec3(1.15,.86,.70),smoothstep(.48,.8,cloud)*.5)+vec3(1.3,.85,.45)*smoothstep(.42,0.,length(p-vec2(.62,.44)))*.9;
      return mix(night,early,d); }
    // lights too far away to focus on are discs, not points
    vec3 bokeh(vec2 p, float size, float seed){ vec3 c=vec3(0.); vec2 g=p*vec2(8.,9.); vec2 b=floor(g);
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 i=b+vec2(x,y); float a=h(i+seed), e=h(i*1.7+seed+4.); if(a<.52||i.y<0.||i.y>3.) continue;
        vec2 o=(g-i-.2-.6*vec2(e,h(i+9.+seed)))/vec2(8.,9.); float r=size*(.55+.75*e), l=length(o); float disc=smoothstep(r,r*.82,l)*(.62+.5*smoothstep(r*.55,r*.95,l));
        vec3 hue=e<.55?vec3(1.,.60,.24):e<.72?vec3(1.,.22,.13):e<.86?vec3(.45,.78,1.):vec3(.55,1.,.62); c+=hue*disc*(.35+.65*a)*(.85+.15*sin(t*(.6+a)+e*40.)); }
      return c; }
    vec3 outside(vec2 p, vec2 slant){
      vec3 c=sky(p);
      for(int i=0;i<3;i++){ float k=float(i); vec2 q=p+slant*(.26-.085*k); float many=mix(13.,5.5,k*.5), id=floor(q.x*many+k*3.7), tall=.40-.10*k+(.20-.02*k)*h(vec2(id,k+2.));
        float step2=h(vec2(id,k+8.)); vec2 f=vec2(fract(q.x*many+k*3.7),q.y); tall-=.045*step(.62,f.x)*step(.5,step2);
        float soft=.010-.0028*k, solid=smoothstep(tall+soft,tall-soft,q.y);
        vec3 wall=mix(mix(vec3(.17,.075,.105),vec3(.030,.018,.040),k*.5),mix(vec3(.72,.50,.42),vec3(.34,.25,.27),k*.5),d);
        wall+=vec3(.30,.30,.5)*flash*(.18+.10*k)*(1.-d);
        vec2 g=vec2(f.x*(6.+2.*h(vec2(id,k))),q.y*(46.-9.*k)), cell=floor(g); vec2 e=abs(fract(g)-.5); float lit=step(.70,h(cell+id*7.3+k*31.));
        float pane1=smoothstep(.40,.20,e.x)*smoothstep(.42,.22,e.y)*lit*smoothstep(tall-.01,tall-.03,q.y);
        wall+=pane1*mix(vec3(1.,.60,.27),vec3(.62,.80,1.),step(.86,h(cell*1.3+id)))*(1.15-.18*k)*(1.-.88*d);
        c=mix(c,wall,solid); }
      c+=bokeh(p+slant*.05,.030,1.)*(1.-.92*d)*smoothstep(.40,.10,p.y)*1.5;
      return c; }
    /** One sheet of running drops. x: height of water, y: glass wiped clean behind them. */
    vec2 running(vec2 p, float s){
      vec2 many=vec2(10.,1.6)*s, q=p*many; float col=floor(q.x); q.y+=h(vec2(col,s))*9.; vec2 id=vec2(col,floor(q.y)), f=fract(q);
      float a=h(id+s*3.), beat=t*(.05+.09*a)+a*17., life=floor(beat), k=beat-life, m=h(id+life*1.7+s); if(m<.42) return vec2(0.);
      float fall=k+.030*sin(k*37.+m*9.)+.012*sin(k*91.); // it sticks, then it slips
      float y=1.02-fall*1.1, x=.5+(m-.71)*1.1+.05*sin(q.y*8.+m*20.)+.10*wind.x*(f.y-y)*.6;
      vec2 e=(f-vec2(x,y))/many; float r=(.0085+.0075*m)/sqrt(s), up=smoothstep(-.002,.006,e.y);
      float drop=smoothstep(r,r*.15,length(e*vec2(1.,e.y>0.?.62:.95))), trail=smoothstep(r*.95,r*.35,abs(e.x))*up*smoothstep(1.,.15,f.y-y);
      vec2 b=vec2(e.x+(h(vec2(floor(p.y*62.),col))-.5)*r*.8,(fract(p.y*62.)-.5)/62.); float left=smoothstep(.0042,.0008,length(b))*step(.35,h(vec2(floor(p.y*62.),col+life)))*trail;
      return vec2(max(drop,left*.65),max(trail,drop)); }
    float beads(vec2 p){ vec2 q=p*44., i=floor(q); float a=h(i), k=fract(t*.035*(.4+a)+a*7.); vec2 e=(fract(q)-.25-.5*vec2(h(i+3.),h(i+7.)))/44.; float r=.0015+.0050*a*a*a;
      return smoothstep(r,r*.2,length(e))*smoothstep(0.,.15,k)*smoothstep(1.,.85,k)*step(.25,a); }
    vec2 water(vec2 p){ vec2 a=running(p,1.), b=running(p+vec2(.37,.11),1.75); return vec2(max(max(a.x,b.x*.8),beads(p)*.6*(1.-a.y)),max(a.y,b.y*.8)); }
    void main(){
      vec2 slant=clamp(ray.xy/max(-ray.z,.05),-1.3,1.3); float wet=1.-smoothstep(0.,.5,d);
      vec2 w=vec2(0.), bend=vec2(0.);
      if(wet>.01){ w=water(v)*wet; const float e=.0016; bend=vec2(water(v+vec2(e,0.)).x*wet-w.x,water(v+vec2(0.,e)).x*wet-w.x)/e; }
      vec3 c=outside(clamp(v-bend*.0021,0.,1.),slant);
      float rub=texture2D(wipeMap,v).r, breath=wet*(.10+.34*n(v*4.+2.)+.42*smoothstep(.42,.0,v.y)+.25*smoothstep(.16,.0,min(v.x,1.-v.x)))*(1.-max(smoothstep(.02,.5,rub),w.y));
      vec3 fog=mix(sky(v)*.95,vec3(.36,.17,.15),.4)+bokeh(v+slant*.05,.046,1.)*smoothstep(.50,.08,v.y)*.30+vec3(.10,.10,.17)*flash;
      c=mix(c,fog,clamp(breath,0.,.88));
      vec3 N=normalize(vec3(-bend*.010,1.)); c*=1.-.42*smoothstep(.35,.95,length(bend)*.0085)*wet;
      c+=wet*(vec3(1.,.86,.72)*pow(max(0.,dot(N,normalize(vec3(-.45,.62,.64)))),48.)*step(.05,w.x)*.95+vec3(.42,.16,.12)*pow(max(0.,dot(N,normalize(vec3(.3,-.8,.5)))),9.)*step(.05,w.x)*.5);
      c+=rub*(1.-smoothstep(.0,.5,rub))*.10*wet; // the ridge of water a finger pushes aside
      gl_FragColor=vec4(c*mix(.50,1.,d),1.); }`,
  });
  const mesh = new Mesh(new PlaneGeometry(PANE.size, PANE.size), material);
  mesh.position.set(PANE.x, PANE.y, PANE.z);

  let last = null;
  let fade = 0;
  let dirty = false;
  function dab(u, v2) {
    const [cx, cy, r] = [u * W, v2 * W, 4.2];
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(W, cy + r); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(W, cx + r); x++) {
        const k = MathUtils.clamp(1.35 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r, 0, 1);
        wipe[y * W + x] = Math.max(wipe[y * W + x], k * 255);
      }
    dirty = true;
  }
  return {
    mesh,
    uniforms,
    /** Drag a finger across the glass, in 0..1 pane coordinates. null lifts it. */
    rub(point) {
      if (point) {
        const from = last ?? point;
        const steps = Math.ceil(Math.hypot(point.x - from.x, point.y - from.y) * 40) + 1;
        for (let i = 1; i <= steps; i++) dab(MathUtils.lerp(from.x, point.x, i / steps), MathUtils.lerp(from.y, point.y, i / steps));
      }
      last = point ? { ...point } : null;
    },
    /** The breath comes back over about half a minute. */
    frame(time, dt) {
      uniforms.t.value = time;
      fade += dt * 9;
      if (fade >= 1) {
        const by = Math.floor(fade);
        fade -= by;
        for (let i = 0; i < wipe.length; i++) if (wipe[i]) ((wipe[i] = Math.max(0, wipe[i] - by)), (dirty = true));
      }
      if (dirty) wipeMap.needsUpdate = true;
      dirty = false;
    },
  };
}
