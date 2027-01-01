/*
 * What makes a surface look handled: added to three's own materials, so lighting, shadows and reflections stay theirs.
 *   patina  brass and steel with fingerprints, tarnish and hairline scratches
 *   turned  a watch wheel: circular graining, Geneva stripes, engraved rings, polished chamfers
 *   clear   glass that is invisible face-on and bright at the edge (Fresnel), instead of an even grey film
 * three caches programs by the source of onBeforeCompile, so every variant needs its own cache key.
 */
const NOISE = `
float sH(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float sN(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(sH(i),sH(i+vec3(1,0,0)),f.x),mix(sH(i+vec3(0,1,0)),sH(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(sH(i+vec3(0,0,1)),sH(i+vec3(1,0,1)),f.x),mix(sH(i+vec3(0,1,1)),sH(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;

/** scale: how many blotches per unit of the model. wear: 0 showroom, 1 workshop. */
export function patina(material, { scale = 1, wear = 0.6 } = {}) {
  const S = scale.toFixed(3);
  const W = wear.toFixed(3);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vLp;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLp=position;')}`;
    shader.fragmentShader = `varying vec3 vLp;\n${NOISE}${shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
  { vec3 q=vLp*${S}; float seen=1.-smoothstep(.15,.9,max(fwidth(q.x)+fwidth(q.y)+fwidth(q.z),0.)*4.);
    float smear=sN(q*2.3)*.55+sN(q*6.1+4.)*.45, fine=mix(.5,sN(q*31.),seen);
    float hair=mix(0.,smoothstep(.74,.92,sN(vec3(q.x*7.,q.y*90.,q.z*7.)))+smoothstep(.78,.94,sN(vec3(q.x*80.,q.y*9.,q.z*11.)+7.)),seen);
    roughnessFactor=clamp(roughnessFactor*mix(1.,.62+.75*smear,${W})+${W}*(.10*(fine-.5)+.14*hair),.04,1.);
    diffuseColor.rgb*=mix(vec3(1.),mix(vec3(1.06,1.03,.98),vec3(.66,.56,.47),smoothstep(.46,.78,smear)),${W}*.75); }`,
    )}`;
  };
  material.customProgramCacheKey = () => `patina${S}/${W}`;
  return material;
}

/** For the clock's wheels. The geometry carries `span`: one over the wheel's root radius. */
export function turned(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float span; varying vec3 vLp,vLn,vAx,vAy; varying float vSpan;\n${shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLp=position; vLn=normal; vSpan=span;')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n vAx=normalMatrix*vec3(1.,0.,0.); vAy=normalMatrix*vec3(0.,1.,0.);')}`;
    shader.fragmentShader = `varying vec3 vLp,vLn,vAx,vAy; varying float vSpan;\n${NOISE}${shader.fragmentShader
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
  float gR=length(vLp.xy), gQ=gR*vSpan, gFace=smoothstep(.93,.99,abs(vLn.z)), gEdge=smoothstep(.12,.35,abs(vLn.z))*(1.-gFace);
  float gSeen=1.-smoothstep(.25,1.2,fwidth(gR)*46.);
  float gGrain=(sN(vec3(gR*46.,atan(vLp.y,vLp.x)*1.5,2.))-.5)*gSeen;
  float gLine=smoothstep(.011,.004,abs(gQ-.955))+smoothstep(.008,.003,abs(gQ-.905));
  float gOld=sN(vLp*1.7+3.)*.6+sN(vLp*5.3)*.4;
  roughnessFactor=clamp(roughnessFactor*(.72+.6*gOld)+gGrain*.22*gFace-gEdge*.16,.07,1.);
  diffuseColor.rgb*=mix(vec3(1.),mix(vec3(1.08,1.05,1.),vec3(.58,.47,.40),smoothstep(.42,.80,gOld)),.8);
  diffuseColor.rgb*=1.-.62*gLine*gFace; diffuseColor.rgb*=1.+.5*gEdge;
  diffuseColor.rgb*=mix(.55,1.,smoothstep(1.,1.10,gQ)*gFace+step(gQ,1.)+gEdge); // oil gathers between the teeth`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
  { vec2 out2=vLp.xy/max(gR,1e-3); float wave=sin(vLp.x*9.+vLp.y*5.2);
    vec2 tilt=out2*gGrain*.34+normalize(vec2(9.,5.2))*wave*.085; tilt+=out2*(smoothstep(.02,0.,abs(gQ-.965))-smoothstep(.02,0.,abs(gQ-.945)))*.35;
    normal=normalize(normal+(vAx*tilt.x+vAy*tilt.y)*gFace); }`,
      )}`;
  };
  material.customProgramCacheKey = () => 'turned';
  return material;
}

/** Glass: `face` is the opacity looking straight through it, `edge` at a grazing angle. Highlights stay solid. */
export function clear(material, face = 0.03, edge = 0.6) {
  const [F, E] = [face.toFixed(3), edge.toFixed(3)];
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rim=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),3.);
  float glint=smoothstep(.9,3.,max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b)));
  diffuseColor.a=clamp(mix(${F},${E},rim)+glint*.55,0.,1.);
  #include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => `clear${F}/${E}`;
  return material;
}
