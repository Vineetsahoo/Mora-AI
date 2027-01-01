import { Vector2, Vector3 } from 'three';

/*
 * The colour suite. Each scene has a look, written the way a colourist would (ASC CDL: slope, offset, power), plus
 * saturation, contrast and a split tone: one colour for the shadows, another for the highlights.
 * Looks cross-fade, so the grade never cuts even when the scene does.
 */
const look = (slope, offset, power, sat, contrast, low, high, vignette, halo) => ({ slope, offset, power, sat, contrast, low, high, vignette, halo });
export const LOOKS = {
  //          slope               offset              power              sat   con   shadows              highlights          vig  halation
  room: look([1.07, 0.99, 0.92], [0, 0.002, 0.007], [1.02, 1.0, 0.97], 1.05, 0.2, [-0.012, 0.0, 0.03], [0.03, 0.01, -0.02], 0.55, 0.3),
  dawnRoom: look([1.05, 1.0, 0.94], [0, 0, 0.004], [1.0, 1.0, 1.0], 1.08, 0.24, [-0.012, 0.002, 0.026], [0.02, 0.008, -0.01], 0.45, 0.15),
  log: look([0.96, 1.03, 1.03], [0, 0.004, 0.008], [1.03, 1.0, 0.98], 1.08, 0.24, [-0.01, 0.008, 0.018], [0.02, 0.01, -0.01], 0.7, 0.2),
  minds: look([1.04, 1.0, 0.98], [0, 0, 0.004], [1.04, 1.03, 1.0], 1.1, 0.26, [0.0, -0.002, 0.018], [0.01, 0.0, 0], 0.6, 0.35),
  clock: look([1.05, 0.99, 0.95], [-0.004, 0, 0.012], [1.05, 1.02, 0.97], 1.06, 0.34, [-0.022, 0.0, 0.05], [0.035, 0.012, -0.03], 0.6, 0.45),
  dawnClock: look([1.05, 1.0, 0.94], [0, 0, 0.004], [1.02, 1.01, 1.0], 1.05, 0.3, [-0.01, -0.002, 0.03], [0.02, 0.01, -0.01], 0.5, 0.3),
  city: look([1.03, 1.0, 1.0], [-0.012, -0.006, 0.004], [1.06, 1.02, 0.94], 1.12, 0.32, [-0.03, -0.004, 0.05], [0.045, 0.014, -0.035], 0.6, 0.6),
  dawnCity: look([1.04, 0.99, 0.95], [-0.045, -0.04, -0.018], [1.12, 1.1, 1.02], 1.16, 0.42, [-0.035, 0.0, 0.055], [0.03, 0.006, -0.03], 0.42, 0.35),
};
const VECTORS = ['slope', 'offset', 'power', 'low', 'high'];
const NUMBERS = ['sat', 'contrast', 'vignette'];

export function createGrade({ dawn }) {
  const uniforms = {
    tDiffuse: { value: null },
    tDepth: { value: null },
    res: { value: new Vector2() },
    lens: { value: new Vector2(0.1, 60) }, // near and far plane of whichever camera took the picture
    t: { value: 0 },
    dawn,
    focus: { value: 0 }, // how wide the lens is open
    focusAt: { value: 1 }, // and how far away it is sharp
    warp: { value: 0 }, // radial smear while passing through the glass
    dip: { value: 0 }, // 0 = picture, 1 = solid dipColor
    dipColor: { value: new Vector3(0.027, 0.078, 0.094) },
  };
  for (const name of VECTORS) uniforms[name] = { value: new Vector3(...LOOKS.room[name]) };
  for (const name of NUMBERS) uniforms[name] = { value: LOOKS.room[name] };
  const want = new Vector3();
  const more = new Vector3();
  const state = { halo: LOOKS.room.halo };

  /** Ease towards a blend of two looks. */
  function toward(a, b, mix, dt) {
    const [from, to] = [LOOKS[a], LOOKS[b]];
    const k = 1 - Math.exp(-5 * dt);
    for (const name of VECTORS) uniforms[name].value.lerp(want.fromArray(from[name]).lerp(more.fromArray(to[name]), mix), k);
    for (const name of NUMBERS) uniforms[name].value += (from[name] + (to[name] - from[name]) * mix - uniforms[name].value) * k;
    state.halo += (from.halo + (to.halo - from.halo) * mix - state.halo) * k;
  }

  const shader = {
    uniforms,
    vertexShader: 'varying vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform vec2 res, lens; uniform float focus,focusAt,t,dawn,warp,dip,sat,contrast,vignette;
    uniform vec3 dipColor,slope,offset,power,low,high; varying vec2 v;
    // FXAA: MSAA resolves before tone mapping, so bright brass on black still crawls. This settles it.
    vec3 smoothEdge(vec2 p){ vec2 px=1./res; const vec3 L=vec3(.299,.587,.114); vec3 m=texture2D(tDiffuse,p).rgb;
      float nw=dot(texture2D(tDiffuse,p+vec2(-1.,-1.)*px).rgb,L), ne=dot(texture2D(tDiffuse,p+vec2(1.,-1.)*px).rgb,L), sw=dot(texture2D(tDiffuse,p+vec2(-1.,1.)*px).rgb,L), se=dot(texture2D(tDiffuse,p+px).rgb,L), ml=dot(m,L);
      float lo=min(ml,min(min(nw,ne),min(sw,se))), hi=max(ml,max(max(nw,ne),max(sw,se)));
      if(hi-lo<max(.04,hi*.12)) return m;
      vec2 d=vec2((sw+se)-(nw+ne),(nw+sw)-(ne+se)); d=clamp(d/(min(abs(d.x),abs(d.y))+max((nw+ne+sw+se)*.03125,.0078)),-6.,6.)*px;
      vec3 a=.5*(texture2D(tDiffuse,p-d/6.).rgb+texture2D(tDiffuse,p+d/6.).rgb);
      vec3 q=a*.5+.25*(texture2D(tDiffuse,p-d*.5).rgb+texture2D(tDiffuse,p+d*.5).rgb); float ql=dot(q,L);
      return ql<lo||ql>hi?a:q; }
    // A real lens: blur grows with distance from the plane of focus, not with distance from the middle of the page.
    float away(vec2 p){ float z=textureLod(tDepth,p,0.).x*2.-1.; z=2.*lens.x*lens.y/(lens.y+lens.x-z*(lens.y-lens.x)); return clamp((z-focusAt)/z,-1.,1.); }
    vec3 throughLens(vec2 p){
      float wide=focus*res.y*.022, side=away(p), mine=abs(side)*wide; vec2 px=1.2/res; vec3 crisp=smoothEdge(p), sum=crisp; float total=1.;
      // A pixel that touches something sharp and nearer belongs to that edge: leave its anti-aliasing alone.
      float edge=mine; for(int i=0;i<4;i++){ vec2 o=i<2?vec2(float(i)*2.-1.,0.):vec2(0.,float(i)*2.-5.); float s=away(p+o*px); if(s<side-.02) edge=min(edge,abs(s)*wide); }
      // How far to look: as far as this pixel is blurred, or as far as something nearer spills over it.
      // Spending every sample inside that circle is what keeps small blurs smooth without noise.
      float reachMax=mine; for(int i=0;i<8;i++){ float a=float(i)*.7854, r=wide*(i%2==0?.45:.95); float s=away(p+vec2(cos(a),sin(a))*r/res); if(s<side&&abs(s)*wide>r*.8) reachMax=max(reachMax,abs(s)*wide); }
      if(reachMax<.35) return crisp;
      for(int i=1;i<26;i++){ float r=sqrt(float(i)/25.)*reachMax, a=float(i)*2.39996; vec2 q=p+vec2(cos(a),sin(a))*r/res; float s=away(q), reach=abs(s)*wide;
        if(s>side) reach=min(reach,mine); // what lies behind may not smear over what is sharp in front
        float w=smoothstep(-1.,1.,reach-r); vec3 c=texture2D(tDiffuse,q).rgb; w*=1.+2.*smoothstep(.7,1.,max(c.r,c.g)); sum+=c*w; total+=w; }
      return mix(crisp,sum/total,smoothstep(.35,1.4,reachMax>mine+.5?reachMax:edge)); }
    void main(){ vec3 c=vec3(0.);
      if(warp>.004){ vec2 d=(v-.5)*warp*.34; for(int i=0;i<14;i++){ float k=float(i)/13.; vec2 p=v-d*k; float s=warp*.012;
        c+=vec3(texture2D(tDiffuse,p-(v-.5)*s).r,texture2D(tDiffuse,p).g,texture2D(tDiffuse,p+(v-.5)*s).b); } c/=14.; }
      else if(focus>.01) c=throughLens(v);
      else c=smoothEdge(v);
      vec2 q=v-.5; const vec3 L=vec3(.299,.587,.114);
      c=pow(max(c*slope+offset*(1.-c),0.),power);
      float l=dot(c,L); c=mix(vec3(l),c,sat);
      c+=low*(1.-l)*(1.-l)*smoothstep(0.,.12,l)+high*l*l;
      c=clamp(c,0.,1.); c=mix(c,c*c*(3.-2.*c),contrast);
      c*=1.-dot(q,q)*vignette;
      // grain sits in the mid-tones, like film; it also hides banding in the dark
      c+=(fract(sin(dot(v*res+fract(t)*91.,vec2(12.9898,78.233)))*43758.5453)-.5)*mix(.018,.034,4.*l*(1.-min(l,1.)));
      c=mix(c,dipColor,dip); gl_FragColor=vec4(c,1.); }`,
  };
  return { shader, toward, state };
}
