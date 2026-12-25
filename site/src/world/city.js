import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { audio } from './audio.js';

const { lerp, clamp, smoothstep } = MathUtils;
const v = (x, y, z) => new Vector3(x, y, z);

/*
 * Outside the window. The five tallest towers are the five pipeline stages, and the fix is a paper plane.
 *   Not approved: it is still 03:12, so everything hangs. Rain in the air, lightning on the tower that failed,
 *                 the plane stopped just short of it, and a camera that can walk around all of it.
 *   Approved:     the plane flies the avenue, every tower it passes turns green, the city wakes, the sun comes up.
 * Both are driven by p, the progress through the section, so they also play backwards.
 */
export const CITY = { enter: 0.1, leave: 0.93 };

const STAGES = ['CODE INTEGRATION', 'BUILD', 'TEST', 'CONTAINERIZE', 'DEPLOY'];
const TOWERS = STAGES.map((_, i) => (i === 4 ? v(0, 31, -112) : v(i % 2 ? 13 : -13, 24 + i, -14 - i * 22)));
const HALF_AVENUE = 8;

// Shared by everything solid: one air for the whole city.
const AIR = `
uniform float d, sun, t; uniform vec3 sunDir, beacon, boltAt;
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
vec3 haze(vec3 dir){
  float toSun=max(0.,dot(normalize(vec3(dir.x,max(dir.y,-.02),dir.z)),sunDir));
  vec3 night=mix(vec3(.105,.035,.06),vec3(.05,.022,.075),smoothstep(-.05,.35,dir.y));
  vec3 early=mix(vec3(.27,.115,.16),vec3(.045,.075,.19),smoothstep(-.05,.4,dir.y));
  vec3 morning=mix(vec3(.60,.25,.15),vec3(.13,.235,.43),smoothstep(-.02,.42,dir.y))+vec3(.85,.36,.09)*pow(toSun,9.)*.6;
  return mix(night,mix(early,morning,sun),d);
}
vec3 inAir(vec3 c, vec3 w){
  vec3 to=w-cameraPosition; float far=length(to); vec3 dir=to/far;
  float thick=1.-exp(-far*mix(.0085,.0062,d));
  thick=max(thick,(1.-exp(-far*.022))*exp(-max(w.y,0.)*.17)*mix(.85,.7,d));
  return mix(c,haze(dir),clamp(thick,0.,1.));
}
`;

function signTexture(text) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 1024, 200);
  g.fillStyle = g.strokeStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = 150;
  do g.font = `800 ${size}px "Archivo Variable"`;
  while (g.measureText(text).width > 960 && (size -= 4) > 30);
  g.fillText(text, 512, 108);
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function createCity(state) {
  const { still } = state;
  const scene = new Scene();
  const camera = new PerspectiveCamera(52, 1, 0.1, 700);
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  const shared = {
    d: { value: 0 }, // 0 the stopped night, 1 approved
    sun: { value: 0 }, // how far up the sun has come, driven by the scroll
    t: { value: 0 },
    sunDir: { value: v(0.17, 0, -1) },
    beacon: { value: v(0, 0, 0) },
    boltAt: { value: v(0, 0, 0) },
    front: { value: 40 }, // the plane's z: everything behind it has woken up
  };

  // ---- sky ----
  const sky = new Mesh(
    new SphereGeometry(500, 32, 24),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: shared,
      vertexShader:
        'varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      fragmentShader: `${AIR} varying vec3 w;
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec3 dir=normalize(w-cameraPosition); vec3 c=haze(dir); float up=max(dir.y,0.);
          vec2 q=dir.xz/(up+.16)*1.25+vec2(t*.006*d,0.); float n=n2(q)*.52+n2(q*2.1+7.)*.3+n2(q*4.3+3.)*.18;
          float cover=smoothstep(.42,.78,n)*smoothstep(.015,.16,up);
          float s=max(0.,dot(dir,sunDir));
          vec3 lit=mix(vec3(.50,.27,.33),vec3(1.25,.50,.22),pow(s,3.)); c=mix(c,mix(vec3(.24,.18,.30),lit,sun),cover*.62*d);
          vec3 b=normalize(boltAt-cameraPosition); float near=max(0.,dot(dir,b));
          c+=(1.-d)*(cover*vec3(.075,.05,.12)+vec3(.55,.45,.95)*(pow(near,38.)*.55+pow(near,7.)*.16*(.35+cover)));
          float disc=smoothstep(.99955,.9998,s), above=smoothstep(-.012,.004,dir.y);
          c+=d*above*(vec3(7.,3.9,1.5)*disc+vec3(.8,.36,.12)*pow(s,520.)+vec3(.32,.12,.03)*pow(s,40.)*sun);
          gl_FragColor=vec4(c,1.); }`,
    }),
  );
  sky.frustumCulled = false;
  scene.add(sky);

  // ---- buildings: every one of them in a single draw call ----
  const boxes = [];
  const box = (x, y, z, w, h, l, id) => boxes.push([x, y, z, w, h, l, id]);
  for (let x = -153; x <= 153; x += 9)
    for (let z = 44; z >= -262; z -= 9) {
      const cx = x + (random() - 0.5) * 1.6;
      const cz = z + (random() - 0.5) * 1.6;
      const w = 5.6 + random() * 1.8;
      const l = 5.6 + random() * 1.8;
      const tall = random();
      const beyond = z < -120;
      const h = 4 + tall * 8 + (tall > 0.86 ? 7 : 0) + (beyond ? random() * 6 : 0);
      if (Math.abs(cx) - w / 2 < HALF_AVENUE && z > -128) continue;
      if (TOWERS.some((s) => Math.hypot(s.x - cx, s.z - cz) < 8)) continue;
      box(cx, h / 2, cz, w, h, l, random());
      if (random() > 0.45) box(cx + (random() - 0.5) * 2, h + 0.5, cz + (random() - 0.5) * 2, 1.6, 1, 1.6, -1);
      if (tall > 0.86) box(cx, h + 2, cz, 0.12, 4, 0.12, -1);
    }
  TOWERS.forEach((s, i) => {
    box(s.x, s.y / 2, s.z, 9, s.y, 9, 0.2 + i * 0.13);
    box(s.x, 3, s.z, 11, 6, 11, 0.7 - i * 0.1);
    for (const x of [-4, -1.4, 1.4, 4]) box(s.x + x, s.y + 0.9, s.z + 4, 0.16, 1.8, 0.16, -1);
    box(s.x, s.y + 1.7, s.z + 4, 9.6, 0.12, 0.2, -1);
    box(s.x + 2, s.y + 4, s.z - 2, 0.2, 9, 0.2, -1);
  });
  const block = new BoxGeometry(1, 1, 1);
  const ids = new Float32Array(boxes.map((b) => b[6]));
  block.setAttribute('id', new InstancedBufferAttribute(ids, 1));
  const buildings = new InstancedMesh(
    block,
    new ShaderMaterial({
      uniforms: shared,
      vertexShader: `attribute float id; varying vec3 w,n; varying float k; void main(){ vec4 q=instanceMatrix*vec4(position,1.); w=q.xyz; n=normal; k=id; gl_Position=projectionMatrix*viewMatrix*q; }`,
      fragmentShader: `${AIR} uniform float front; varying vec3 w,n; varying float k;
        void main(){
          float side=1.-abs(n.y); vec3 body=mix(vec3(.17,.15,.18),vec3(.30,.23,.21),fract(k*7.3));
          vec3 light=mix(vec3(.075,.045,.10),mix(vec3(.20,.21,.36),vec3(.30,.29,.42),sun),d);
          light+=d*sun*vec3(2.6,1.35,.6)*max(0.,dot(n,normalize(sunDir+vec3(0.,.12,0.))));
          light*=mix(.55,1.,smoothstep(0.,9.,w.y));
          vec3 toBolt=boltAt-w; light+=(1.-d)*vec3(1.3,1.1,2.1)*max(0.,dot(n,normalize(toBolt)))*exp(-length(toBolt)*.021);
          vec3 toRed=beacon+vec3(0.,1.,3.)-w; float r=length(toRed);
          light+=(1.-d)*vec3(3.4,.22,.1)*(.25+.75*max(0.,dot(n,toRed/r)))*exp(-r*.085);
          vec3 c=body*light;
          if(k>=0. && side>.5){
            vec2 g=vec2(abs(n.x)>.5?w.z:w.x,w.y)/vec2(.75,1.); vec2 cell=floor(g), f=fract(g);
            vec2 wide=fwidth(g); float sharp=smoothstep(.75,.2,max(wide.x,wide.y));
            float pane=smoothstep(.16,.16+wide.x+.02,f.x)*smoothstep(.84,.84-wide.x-.02,f.x)*smoothstep(.2,.2+wide.y+.02,f.y)*smoothstep(.8,.8-wide.y-.02,f.y);
            float roll=h1(cell+k*91.+n.xz*17.);
            float awake=d*smoothstep(front-9.,front+5.,w.z+(roll-.5)*7.);
            float on=step(1.-(.13+.42*awake),roll);
            vec3 lamp=mix(vec3(1.,.55,.2),vec3(1.,.8,.52),h1(cell+3.)); lamp=mix(lamp,vec3(.45,.68,1.),step(.86,h1(cell+9.)));
            float glow=mix(1.15,.8,d*sun);
            vec3 glass=haze(reflect(normalize(w-cameraPosition),n))*mix(.35,.75,d);
            c=mix(c,mix(glass,lamp*glow,on),mix(.42*.55,pane,sharp)*mix(.75,1.,on*sharp));
          }
          gl_FragColor=vec4(inAir(c,w),1.); }`,
    }),
    boxes.length,
  );
  const m = new Matrix4();
  boxes.forEach(([x, y, z, w, h, l], i) => buildings.setMatrixAt(i, m.makeScale(w, h, l).setPosition(x, y, z)));
  buildings.frustumCulled = false;
  scene.add(buildings);

  // ---- streets, with traffic that only flows when time does ----
  const ground = new Mesh(
    new PlaneGeometry(700, 700).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms: shared,
      vertexShader:
        'varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      fragmentShader: `${AIR} varying vec3 w;
        void main(){ vec3 c=mix(vec3(.018,.014,.024),vec3(.12,.11,.13),d*(.4+.6*sun));
          float road=step(abs(w.x),6.5)*step(-104.,w.z);
          float lane=floor(w.x/1.6), dirn=sign(w.x), z=w.z*.11*dirn+t*.55*d*(.8+.5*h1(vec2(lane,4.))); float slot=floor(z);
          float car=step(.52,h1(vec2(slot,lane)))*smoothstep(.0,.05,fract(z)-.2)*smoothstep(.36,.3,fract(z));
          float beam=smoothstep(.5,.1,abs(fract(w.x/1.6)-.5)*1.4);
          c+=road*car*beam*mix(vec3(1.5,.12,.06),vec3(1.5,1.25,.85),step(0.,-dirn))*mix(1.,.55,sun*d);
          c+=road*vec3(.5,.42,.35)*smoothstep(.09,.04,abs(w.x))*step(.5,fract(w.z*.16))*.35;
          vec3 toRed=beacon-w; c+=(1.-d)*vec3(1.4,.08,.04)*exp(-length(toRed)*.06)*(.4+.6*h1(floor(w.xz*3.)));
          gl_FragColor=vec4(inAir(c,w),1.); }`,
    }),
  );
  scene.add(ground);

  // ---- the five signs ----
  const RED = new Color(2.5, 0.05, 0.02);
  const GREEN = new Color(0.03, 1.15, 0.27);
  const DARK = new Color(0.1, 0.08, 0.11);
  const signs = STAGES.map((name, i) => {
    const material = new MeshBasicMaterial({
      alphaMap: signTexture(name),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    const mesh = new Mesh(new PlaneGeometry(i === 4 ? 13 : 11.5, i === 4 ? 2.55 : 2.25), material);
    mesh.position.copy(TOWERS[i]).add(v(0, 3.1, 4.2));
    scene.add(mesh);
    return { mesh, material, on: 0 };
  });

  // ---- lightning that never finished ----
  const strokes = [];
  function fork(from, to, width, depth) {
    const steps = 6 + depth * 5;
    let a = from.clone();
    for (let i = 1; i <= steps; i++) {
      const b = from.clone().lerp(to, i / steps);
      const loose = i < steps ? from.distanceTo(to) * 0.055 : 0;
      b.x += (random() - 0.5) * 2 * loose;
      b.y += (random() - 0.5) * loose;
      b.z += (random() - 0.5) * 2 * loose;
      strokes.push([a, b, width * (1 - 0.45 * (i / steps))]);
      if (depth > 0 && i > 1 && i < steps - 1 && random() > 0.45)
        fork(b, b.clone().add(v((random() - 0.5) * 26, -7 - random() * 13, (random() - 0.5) * 14)), width * 0.42, depth - 1);
      a = b;
    }
  }
  fork(v(9, 62, -16), v(2, 8.6, -2), 0.34, 2);
  const bolt = new InstancedMesh(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: new Color(3.6, 3.3, 6) }),
    strokes.length,
  );
  const turn = new Quaternion();
  strokes.forEach(([a, b, w], i) => {
    const along = b.clone().sub(a);
    const length = along.length();
    turn.setFromUnitVectors(v(0, 1, 0), along.divideScalar(length));
    m.compose(a.clone().add(b).multiplyScalar(0.5), turn, v(w, length * 1.04, w));
    bolt.setMatrixAt(i, m);
  });
  bolt.frustumCulled = false;
  scene.add(bolt);

  // ---- rain, hanging: each drop is a tiny lens that shows the city upside down ----
  const DROPS = 2600;
  const drop = new InstancedBufferGeometry();
  drop.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  drop.setIndex([0, 1, 2, 0, 2, 3]);
  drop.instanceCount = DROPS;
  const where = new Float32Array(DROPS * 4);
  for (let i = 0; i < where.length; i++) where[i] = random();
  drop.setAttribute('where', new InstancedBufferAttribute(where, 4));
  const rain = new Mesh(
    drop,
    new ShaderMaterial({
      uniforms: shared,
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 where; uniform float d; varying vec2 u; varying float a; varying vec3 w;
        void main(){ vec3 size=vec3(19.,13.,19.); vec3 p=where.xyz*size; p.y-=d*30.; vec3 q=cameraPosition+mod(p-cameraPosition,size)-size*.5;
          vec4 e=viewMatrix*vec4(q,1.); float r=mix(.026,.105,where.w*where.w*where.w); u=position.xy; w=q;
          a=(1.-d)*smoothstep(.5,1.3,-e.z)*smoothstep(9.4,6.,length(q-cameraPosition)); e.xy+=position.xy*vec2(1.,1.+3.*d)*r; gl_Position=projectionMatrix*e; }`,
      fragmentShader: `${AIR} varying vec2 u; varying float a; varying vec3 w;
        void main(){ float r=length(u); if(r>1.) discard; vec3 dir=normalize(w-cameraPosition); float bulge=r*r;
          vec3 c=haze(normalize(dir+vec3(-u.x,-u.y,0.)*.9))*2.1;
          vec2 g=u*(1.+bulge)*3.4; float lights=step(.72,h1(floor(g)+floor(w.xz)))*smoothstep(-.1,.4,u.y)*smoothstep(.5,.2,length(fract(g)-.5));
          c+=lights*vec3(1.1,.6,.25);
          c*=mix(1.,.3,smoothstep(.6,.95,r)); c+=vec3(.75,.7,1.)*smoothstep(.72,.98,r)*smoothstep(.1,.9,u.y)*.8;
          c+=vec3(1.6,1.5,2.2)*smoothstep(.2,.04,length(u-vec2(-.36,.42)));
          vec3 b=normalize(beacon-w); c+=vec3(1.7,.12,.06)*smoothstep(.55,1.,r)*max(0.,dot(normalize(vec3(u,.4)),b))*exp(-distance(beacon,w)*.02);
          gl_FragColor=vec4(c,a*smoothstep(1.,.86,r)*.92); }`,
    }),
  );
  rain.frustumCulled = false;
  rain.renderOrder = 3;
  scene.add(rain);

  // ---- the fix, folded ----
  const sheet = document.createElement('canvas');
  sheet.width = 512;
  sheet.height = 512;
  const sheetTexture = new CanvasTexture(sheet);
  sheetTexture.colorSpace = SRGBColorSpace;
  sheetTexture.anisotropy = 8;
  function write(steps) {
    const g = sheet.getContext('2d');
    g.fillStyle = '#f4ead2';
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = '#8fb0cf';
    for (let y = 40; y < 512; y += 30) g.fillRect(0, y, 512, 2);
    for (const side of [0, 1]) {
      g.save();
      g.translate(side ? 284 : 24, 0);
      g.fillStyle = '#b3261a';
      g.font = '400 58px "Permanent Marker"';
      g.fillText('FIX', 0, 230);
      g.fillStyle = '#1d1a22';
      g.font = '400 25px "Permanent Marker"';
      let y = 280;
      for (const step of steps) {
        let line = '';
        for (const word of step.split(' ')) {
          if (g.measureText(`${line} ${word}`).width > 200) {
            g.fillText(line, 0, y);
            y += 30;
            line = '';
          }
          line = line ? `${line} ${word}` : word;
        }
        g.fillText(line, 0, y);
        y += 42;
      }
      g.restore();
    }
    sheetTexture.needsUpdate = true;
  }
  const NOSE = [0, 0, -1.25];
  const faces = [
    // each wing, then each side of the keel: position, then where it sits on the sheet
    [NOSE, [-0.08, 0.05, 0.95], [-0.92, 0.17, 0.95], [0.5, 1], [0.46, 0], [0, 0]],
    [NOSE, [0.92, 0.17, 0.95], [0.08, 0.05, 0.95], [0.5, 1], [1, 0], [0.54, 0]],
    [NOSE, [0, -0.36, 0.85], [-0.08, 0.05, 0.95], [0.5, 1], [0.3, 0.05], [0.46, 0]],
    [NOSE, [0.08, 0.05, 0.95], [0, -0.36, 0.85], [0.5, 1], [0.54, 0], [0.7, 0.05]],
  ];
  const paper = new BufferGeometry();
  paper.setAttribute('position', new BufferAttribute(new Float32Array(faces.flatMap((f) => f.slice(0, 3).flat())), 3));
  paper.setAttribute('uv', new BufferAttribute(new Float32Array(faces.flatMap((f) => f.slice(3).flat())), 2));
  paper.computeVertexNormals();
  const plane = new Mesh(
    paper,
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { ...shared, map: { value: sheetTexture } },
      vertexShader:
        'varying vec2 u; varying vec3 n,w; void main(){ u=uv; n=normalize(mat3(modelMatrix)*normal); w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      fragmentShader: `${AIR} uniform sampler2D map; varying vec2 u; varying vec3 n,w;
        void main(){ vec3 e=normalize(cameraPosition-w); vec3 q=normalize(n); if(dot(q,e)<0.) q=-q; vec3 tex=texture2D(map,u).rgb;
          vec3 light=mix(vec3(.46,.38,.55),mix(vec3(.62,.56,.66),vec3(.74,.62,.62),sun),d);
          light+=d*vec3(1.7,.95,.5)*sun*(max(0.,dot(q,sunDir))+.55*max(0.,-dot(q,sunDir)));
          light+=(1.-d)*(vec3(.95,.85,1.5)*max(0.,dot(q,normalize(boltAt-w)))+vec3(1.1,.16,.1)*max(0.,dot(q,normalize(beacon-w))));
          gl_FragColor=vec4(tex*light,1.); }`,
    }),
  );
  plane.scale.setScalar(1.15);
  scene.add(plane);

  // ---- birds, only for people who approved ----
  const BIRDS = 26;
  const bird = new InstancedBufferGeometry();
  bird.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([0, 0, -0.35, -1, 0, 0.1, 0, 0, 0.2, 0, 0, -0.35, 0, 0, 0.2, 1, 0, 0.1]), 3),
  );
  const flock = new Float32Array(BIRDS * 4);
  for (let i = 0; i < flock.length; i++) flock[i] = random();
  bird.setAttribute('who', new InstancedBufferAttribute(flock, 4));
  bird.instanceCount = BIRDS;
  const birds = new Mesh(
    bird,
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: shared,
      vertexShader: `attribute vec4 who; uniform float t; varying vec3 w; void main(){ vec3 q=position*(.55+.3*who.w); q.y+=abs(position.x)*sin(t*(7.+3.*who.x)+who.y*6.3)*.5;
        w=q+vec3(-34.+mod(t*2.2+who.x*22.,86.),30.+who.y*9.+sin(t*.5+who.z*6.)*1.2,-118.-who.z*26.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `${AIR} varying vec3 w; void main(){ gl_FragColor=vec4(inAir(vec3(.05,.035,.05),w),1.); }`,
    }),
  );
  birds.frustumCulled = false;
  scene.add(birds);

  // ---- the two flights ----
  const route = new CatmullRomCurve3(
    [
      v(0.5, 10.5, 36),
      v(0, 10, 18),
      v(-3.4, 10.5, -6),
      v(3.4, 11.5, -28),
      v(-3.4, 12.5, -50),
      v(1.8, 17, -60),
      v(2.6, 25, -66),
      v(3.6, 32.3, -69),
    ],
    false,
    'centripetal',
  );
  route.arcLengthDivisions = 400;
  const at = v(0, 0, 0);
  const ahead = v(0, 0, 0);
  const eye = v(0, 0, 0);
  const look = v(0, 0, 0);
  const tmp = v(0, 0, 0);
  const night = { e: v(0, 0, 0), l: v(0, 0, 0) };
  const upright = v(0, 1, 0);
  let passed = 0;

  function frame(time, dt, w, h, p, pointer, dawn) {
    const aspect = w / h;
    const phone = w < 760;
    if (still) p = 0.82;
    const k = state.k < 0 ? 4 : state.k;
    const tower = TOWERS[k];
    const clock = still ? 3 : time % 1000;
    const d = smoothstep(dawn, 0, 1);
    shared.d.value = d;
    shared.t.value = clock;
    shared.sun.value = smoothstep(p, 0.3, 0.8);
    shared.sunDir.value.set(0.17, lerp(-0.07, 0.105, smoothstep(p, 0.36, 0.86)), -1).normalize();
    shared.beacon.value.copy(tower).add(tmp.set(0, 3, 4));
    shared.boltAt.value.copy(tower).add(tmp.set(3, 15, -6));
    bolt.position.copy(tower);
    bolt.visible = rain.visible = d < 0.98;
    bolt.scale.setScalar(Math.max(0.001, 1 - d));
    birds.visible = d > 0.6;

    // --- not approved: the plane has stopped just short of the tower that failed
    const stop = tmp.set(tower.x * 0.16, 15, tower.z + 31);
    const arrive = smoothstep(p, 0.1, 0.33);
    const walk = smoothstep(p, 0.29, 0.7);
    const angle = walk * Math.PI * 2 - 0.12 * walk;
    const settle = smoothstep(p, 0.6, 0.78);
    const radius = lerp(lerp(5.6, 3.5, Math.sin(walk * Math.PI)), phone ? 7.5 : 5.4, settle);
    night.e
      .set(Math.sin(angle) * radius, lerp(0.7 + Math.sin(walk * Math.PI) * 0.9, -1.55, settle), Math.cos(angle) * radius)
      .add(stop);
    night.l.copy(stop);
    if (arrive < 1) {
      // glide down the avenue towards it, between the hanging drops
      night.e.lerp(eye.set(0.4, 11, 38), 1 - arrive);
      night.l.lerp(look.set(0, 13.5, 4), 1 - arrive);
    }
    night.l.y += 2.3 * settle;
    night.l.x = lerp(night.l.x, tower.x * 0.5, settle * 0.6);
    night.l.z -= 5 * settle;

    // --- approved: it flies, and we fly with it
    const u = clamp(p < 0.66 ? lerp(0.1, 0.94, (p - CITY.enter) / (0.66 - CITY.enter)) : lerp(0.94, 1, (p - 0.66) / 0.18), 0, 1);
    route.getPointAt(u, at);
    route.getPointAt(Math.min(1, u + 0.02), ahead);
    if (u > 0.98) ahead.copy(at).add(route.getTangentAt(1, look));
    const lateral = clamp((ahead.x - at.x) * 0.55, -0.9, 0.9);
    const bob = still ? 0 : Math.sin(clock * 1.7) * 0.12;
    shared.front.value = lerp(60, at.z - 70 * smoothstep(p, 0.5, 0.75), d);

    plane.position.copy(stop).lerp(at, d);
    plane.position.y += bob * d;
    // comes in over your shoulder
    const join = (1 - smoothstep(p, 0.1, 0.2)) * d;
    plane.position.x += 2.6 * join;
    plane.position.z += 4.5 * join;
    look.copy(ahead).sub(at).normalize();
    plane.up.copy(upright);
    // a Mesh looks down +z, the paper's nose is at -z
    plane.lookAt(ahead.copy(plane.position).sub(look.lerp(tmp.set(0.12, 0.16, -1).normalize(), 1 - d)));
    plane.rotateZ(lerp(-0.42 - 0.35 * settle, -lateral * 1.1 + (still ? 0 : Math.sin(clock * 1.1) * 0.06), d));

    if (d > 0) {
      const high = smoothstep(p, 0.56, 0.76);
      route.getPointAt(Math.max(0, u - 0.052), eye);
      eye.y += 1.25;
      route.getPointAt(Math.min(1, u + 0.03), look);
      eye.lerp(tmp.set(-1, 27, phone ? -48 : -51), high);
      look.lerp(tmp.set(phone ? 5 : 6, 31.5, -112), high);
    }
    eye.lerpVectors(night.e, eye, d);
    look.lerpVectors(night.l, look, d);
    if (!still && state.hasPointer) {
      eye.x += pointer.x * 0.4;
      eye.y -= pointer.y * 0.25;
    }

    // --- the signs tell the state of the pipeline
    let green = 0;
    signs.forEach((sign, i) => {
      const flown = smoothstep(at.z, TOWERS[i].z + 46, TOWERS[i].z + 60);
      const reached = lerp(i < k ? 1 : 0, 1 - flown, d);
      if (reached > 0.5) green++;
      sign.material.color.copy(DARK).lerp(GREEN, reached);
      if (i === k) sign.material.color.lerp(RED, (1 - d) * 1);
    });
    if (d > 0.9 && green > passed && !still) audio.play(green === 5 ? 'cheer' : 'ping');
    passed = green;

    camera.position.copy(eye);
    const roll = lateral * 0.2 * d * (1 - smoothstep(p, 0.56, 0.7)) + (1 - d) * Math.sin(walk * Math.PI) * 0.16;
    camera.up.set(roll, 1, 0).normalize();
    camera.lookAt(look);
    camera.fov = lerp(phone ? 66 : 54, phone ? 62 : 48, smoothstep(p, 0.6, 0.8)) + 8 * Math.sin(arrive * Math.PI) * (1 - d);
    camera.aspect = aspect;
    const titled = smoothstep(p, 0.6, 0.76);
    camera.setViewOffset(w, h, phone ? 0 : -0.13 * w * titled, (phone ? 0.12 : 0.05) * h * titled, w, h);
    camera.updateProjectionMatrix();
    return { scene, camera, bloom: lerp(0.55, 0.4, d), focus: 0 };
  }

  return { scene, camera, frame, write };
}
