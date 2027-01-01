import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  DoubleSide,
  Fog,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  LineSegments,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { audio } from './audio.js';
import { clear, patina } from './surface.js';

const { lerp, clamp, smoothstep } = MathUtils;
const v = (x, y, z) => new Vector3(x, y, z);

/*
 * The fall. "Fallback" taken literally: three readers hang one under the other in a dark shaft, and when one goes
 * quiet the camera (and the log) drops to the next.
 *   Bedrock Nova  a star: far away, enormous, and it can go out
 *   Ollama        a llama built from blocks, because it is assembled on your own machine
 *   Local rules   five engraved plates checked in order; no network, so nothing to lose
 * Everything is driven by p, the progress through the section, so it plays backwards too.
 */
const COLORS = [0xff9a2e, 0x35d0ff, 0x9cf25a];
const NAMES = ['Bedrock Nova', 'Ollama', 'Local rules'];
const DEEP = [v(0, 0, 0), v(3, -17, -2), v(-2, -34, 1)]; // while falling
const TOGETHER = [v(0, 4.15, 0), v(0, 0, 0), v(0, -4.15, 0)]; // the line-up at the end
const TOGETHER_PHONE = [v(-3.3, 0, 0), v(0, 0, 0), v(3.3, 0, 0)]; // side by side above the controls
const RULE_KEYS = ['build', 'test', 'config', 'dependency', 'infrastructure'];
const RULE_WORDS = [
  'compile   syntax   module not found',
  'assertion   test failed   coverage',
  'invalid yaml   manifest   env var',
  'version conflict   peer dep   lockfile',
  'oomkilled   cpu throttling   quota',
];
// Timeline
const FALL = [
  [0.31, 0.41],
  [0.53, 0.63],
];
const LINEUP = [0.75, 0.83];
export const MINDS = { enter: 0.12, leave: 0.96 };

const NOISE = `
float h3(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;

// Side view, tail to nose. Depth is added per part below.
const LLAMA = [
  '.........#.#..',
  '.........###..',
  '.........####.',
  '.........#####',
  '.........####.',
  '.........###..',
  '.........###..',
  '.##......###..',
  '.###########..',
  '.###########..',
  '.###########..',
  '.###########..',
  '..#########...',
  '..##....##....',
  '..##....##....',
  '..##....##....',
];

function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const engraved = (text, w, h, size) =>
  paint(w, h, (g) => {
    const sheen = g.createLinearGradient(0, 0, w, h);
    sheen.addColorStop(0, '#f0cd82');
    sheen.addColorStop(0.5, '#c9973f');
    sheen.addColorStop(1, '#e8bd68');
    g.fillStyle = sheen;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#5d3f10';
    g.lineWidth = 5;
    g.strokeRect(13, 13, w - 26, h - 26);
    g.fillStyle = '#2b1c05';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    do g.font = `800 ${size}px "Archivo Variable"`;
    while (g.measureText(text).width > w - 90 && (size -= 2) > 12);
    g.fillText(text, w / 2, h / 2 + 3);
  });

export function createMinds(state) {
  const { still } = state;
  const scene = new Scene();
  scene.background = new Color(0x060407);
  scene.fog = new Fog(0x060407, 16, 40);
  const camera = new PerspectiveCamera(42, 1, 0.1, 80);
  const uTime = { value: 0 };
  const key = new PointLight(0xffe2bd, 90, 0, 2);
  scene.add(key);

  const brass = new MeshPhysicalMaterial({ color: 0xe3b25c, metalness: 1, roughness: 0.34, envMapIntensity: 0.8 });
  const glass = new MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.05,
    transparent: true,
    opacity: 0.07,
    side: DoubleSide,
    depthWrite: false,
    iridescence: 1,
    iridescenceIOR: 1.35,
    envMapIntensity: 1.6,
  });

  patina(brass, { scale: 0.55, wear: 0.55 });
  clear(glass, 0.0, 0.5);

  // ---- the three lens frames ----
  const minds = NAMES.map((name, i) => {
    const group = new Group();
    const frame = new Group();
    group.add(frame);
    const color = new Color(COLORS[i]);
    frame.add(new Mesh(new TorusGeometry(2.75, 0.17, 18, 96), brass));
    const rim = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, roughness: 0.3 });
    frame.add(new Mesh(new TorusGeometry(2.53, 0.05, 10, 96), rim));
    const pane = new Mesh(new CircleGeometry(2.5, 64), glass);
    pane.position.z = -1.9;
    frame.add(pane);
    // knurled edge, like the focusing ring of a real lens
    const ridge = new InstancedMesh(new RoundedBoxGeometry(0.16, 0.1, 0.34, 1, 0.02), brass, 60);
    const m = new Matrix4();
    for (let k = 0; k < 60; k++) {
      const a = (k / 60) * Math.PI * 2;
      ridge.setMatrixAt(k, m.makeRotationZ(a).setPosition(Math.cos(a) * 2.94, Math.sin(a) * 2.94, 0));
    }
    frame.add(ridge);
    const tag = new Mesh(new RoundedBoxGeometry(2.3, 0.46, 0.08, 2, 0.03), [
      brass,
      brass,
      brass,
      brass,
      new MeshStandardMaterial({ map: engraved(name, 768, 154, 84), metalness: 0.6, roughness: 0.4 }),
      brass,
    ]);
    tag.position.set(0, -2.78, 0.3);
    group.add(tag);
    const heart = new Group();
    group.add(heart);
    scene.add(group);
    return { group, frame, ridge, heart, tag, rim, color, life: 1, power: 1, active: 0, wasLife: 1 };
  });

  // ---- 1. Nova: a star ----
  const nova = { life: { value: 1 }, heat: { value: 1 }, lean: { value: v(0, 0, 0) } };
  const star = new Mesh(
    new IcosahedronGeometry(1.15, 24),
    new ShaderMaterial({
      uniforms: { t: uTime, ...nova },
      vertexShader: `${NOISE} uniform float t,life; uniform vec3 lean; varying vec3 p,n,e; varying float d;
        void main(){ p=position; d=n3(normal*2.6+t*.32)*.6+n3(normal*7.-t*.5)*.3; vec3 q=position*(1.+(d-.42)*.34*life);
        // the surface is drawn towards the pointer, in loops, the way a field line lifts plasma off the sun
        n=normalMatrix*normal; vec4 w=modelViewMatrix*vec4(q,1.); float pull=length(lean); if(pull>.001){ float to=max(0.,dot(normalize(n),lean/pull)); w.xyz+=lean*(pow(to,7.)*.55+pow(to,2.)*.10)*(.6+.8*d); } e=-w.xyz; gl_Position=projectionMatrix*w; }`,
      fragmentShader: `${NOISE} uniform float t,life,heat; varying vec3 p,n,e; varying float d;
        void main(){ float a=n3(p*3.4+vec3(0.,t*.4,0.)), b=n3(p*8.5-vec3(t*.7,0.,t*.3)); float cell=smoothstep(.25,.8,a*.62+b*.42);
        float rim=pow(1.-abs(dot(normalize(n),normalize(e))),2.2);
        vec3 c=mix(vec3(.42,.03,.0),vec3(1.7,.42,.05),cell); c=mix(c,vec3(2.6,1.7,.75),smoothstep(.62,.95,cell)*.9); c*=mix(.62,1.,pow(abs(dot(normalize(n),normalize(e))),.6)); c*=1.-.72*smoothstep(.60,.74,n3(p*2.1+vec3(t*.05,3.,0.))); c+=vec3(2.0,.62,.12)*rim; c*=.82;
        vec3 ash=vec3(.05,.035,.03)+vec3(.5,.09,.02)*smoothstep(.66,.8,b);
        gl_FragColor=vec4(mix(ash,c*heat,smoothstep(0.,.5,life)),1.); }`,
    }),
  );
  const corona = new Mesh(
    new PlaneGeometry(9, 9),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { t: uTime, ...nova },
      vertexShader:
        'varying vec2 u; void main(){ u=uv*2.-1.; vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.); float s=length(modelMatrix[0].xyz); c.xy+=position.xy*s; gl_Position=projectionMatrix*c; }',
      fragmentShader: `${NOISE} uniform float t,life,heat; varying vec2 u;
        void main(){ float r=length(u), a=atan(u.y,u.x); float ray=n3(vec3(cos(a)*3.,sin(a)*3.,t*.3))*.6+n3(vec3(cos(a)*9.,sin(a)*9.,t*.5))*.4;
        float g=pow(max(0.,1.-r),3.)*(.35+1.1*ray); float front=(1.-life)*1.05; float shock=smoothstep(.05,0.,abs(r-front))*sin(life*3.1416)*1.6;
        gl_FragColor=vec4(vec3(1.,.42,.1)*(g*life*heat*1.25)+vec3(1.,.62,.3)*shock*(1.-smoothstep(.7,1.,r)),1.); }`,
    }),
  );
  const DISK = 1400;
  const seeds = new Float32Array(DISK * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  const diskGeometry = new BufferGeometry();
  diskGeometry.setAttribute('position', new BufferAttribute(seeds, 3));
  const px = { value: 1 };
  const disk = new Points(
    diskGeometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { t: uTime, px, ...nova },
      vertexShader: `uniform float t,life,px; varying float a; void main(){ float r=1.55+pow(position.x,1.6)*1.5; r=mix(r*.15+(1.-life)*3.,r,life); float g=position.y*6.2832+t*1.1/pow(max(r,.4),1.4);
        vec3 q=vec3(cos(g)*r,(position.z-.5)*.13*r,sin(g)*r); vec4 w=modelViewMatrix*vec4(q,1.); a=(.25+.75*position.z)*smoothstep(0.,.25,life+.1*sin(life*3.14)); gl_PointSize=px*(8.+18.*position.x*position.z)/-w.z; gl_Position=projectionMatrix*w; }`,
      fragmentShader:
        'varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.,.55,.2)*smoothstep(.5,0.,d)*a*1.5,1.); }',
    }),
  );
  disk.frustumCulled = false;
  disk.rotation.set(0.42, 0, 0.3);
  minds[0].heart.add(star, corona, disk);

  // ---- 2. Ollama: a llama made of blocks ----
  const cells = [];
  LLAMA.forEach((row, r) =>
    [...row].forEach((c, x) => {
      if (c === '.') return;
      const head = x >= 9 && r < 8;
      const leg = r > 12;
      const tail = r === 7 && x < 3;
      for (let z = -2; z <= 2; z++) {
        if (head && Math.abs(z) > 1) continue;
        if (r === 0 && z === 0) continue;
        if (leg && z === 0) continue;
        if (tail && z) continue;
        const inside = r > 8 && r < 12 && x > 1 && x < 11 && Math.abs(z) < 2;
        if (inside) continue;
        const eye = r === 2 && x === 11 && Math.abs(z) === 1;
        cells.push([x - 6.6, 7.6 - r, z, eye ? 1 : 0]);
      }
    }),
  );
  const cell = new Float32Array(cells.flat());
  const blockGeometry = new RoundedBoxGeometry(0.222, 0.222, 0.222, 1, 0.03);
  blockGeometry.setAttribute('cell', new InstancedBufferAttribute(cell, 4));
  const llama = { life: { value: 1 }, heat: { value: 1 } };
  const blockMaterial = new MeshStandardMaterial({ color: 0x1b3340, metalness: 0.55, roughness: 0.3 });
  blockMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { t: uTime, life: llama.life, heat: llama.heat });
    shader.vertexShader = `attribute vec4 cell; uniform float t,life; varying vec4 vCell; varying vec3 vLocal;
      float hh(vec3 p){ return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5); }
      ${shader.vertexShader.replace(
        '#include <begin_vertex>',
        `vCell=cell; vLocal=position/.111; float r1=hh(cell.xyz), r2=hh(cell.zxy+3.), r3=hh(cell.yzx+7.);
         float home=smoothstep(r1*.45,.55+r1*.45,life); float away=1.-home; float spin=away*(4.+r2*6.)+t*.3*away;
         float c=cos(spin), s=sin(spin); vec3 q=position; q.xz=mat2(c,-s,s,c)*q.xz; q.xy=mat2(c,-s,s,c)*q.xy;
         vec3 drift=(vec3(r1,r2,r3)-.5)*vec3(9.,5.,9.)+vec3(0.,-3.2*r2,0.);
         vec3 transformed=q*(1.-away*.35)+cell.xyz*.238+drift*away*away; transformed.y+=sin(t*1.6+cell.x*.25)*.025*home;`,
      )}`;
    shader.fragmentShader =
      `uniform float t,life,heat; varying vec4 vCell; varying vec3 vLocal;\n${shader.fragmentShader}`.replace(
        '#include <emissivemap_fragment>',
        `float wave=fract(t*.32)*24.-5.; float d=vCell.x+vCell.y*.6-wave+8.; float pulse=exp(-d*d*.22);
         float twinkle=step(.86,fract(sin(dot(vCell.xyz+floor(t*2.5),vec3(12.9,78.2,37.7)))*43758.5));
         vec3 al=abs(vLocal); float edge=smoothstep(.78,.98,max(min(al.x,al.y),max(min(al.y,al.z),min(al.x,al.z))));
         totalEmissiveRadiance+=vec3(.05,.55,.95)*heat*(.1+edge*.75+pulse*1.5+twinkle*.55)*(.25+.75*life)+vec3(2.4)*vCell.w*heat*step(.06,fract(t*.23));`,
      );
  };
  const blocks = new InstancedMesh(blockGeometry, blockMaterial, cells.length);
  for (let i = 0; i < cells.length; i++) blocks.setMatrixAt(i, new Matrix4());
  blocks.frustumCulled = false;
  minds[1].heart.add(blocks);

  // ---- 3. Local rules: five plates, tried in order ----
  const plates = RULE_WORDS.map((words, i) => {
    const hinge = new Group();
    hinge.position.y = 1.52 - i * 0.76;
    const face = new MeshStandardMaterial({
      map: engraved(words, 1024, 172, 58),
      metalness: 0.62,
      roughness: 0.36,
      emissive: 0x9cf25a,
      emissiveIntensity: 0,
    });
    face.emissiveMap = face.map;
    hinge.add(new Mesh(new RoundedBoxGeometry(3.75, 0.63, 0.09, 2, 0.03), [brass, brass, brass, brass, face, brass]));
    minds[2].heart.add(hinge);
    return { hinge, face, turn: 0, out: 0 };
  });
  const scanner = new Mesh(
    new PlaneGeometry(4.6, 0.5),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { o: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader:
        'uniform float o; varying vec2 u; void main(){ float l=exp(-u.y*u.y*260.)*2.+exp(-u.y*u.y*9.)*.35; gl_FragColor=vec4(vec3(.5,1.,.3)*l*o*(1.-pow(abs(u.x),6.)),1.); }',
    }),
  );
  scanner.position.z = 0.75;
  minds[2].heart.add(scanner);
  let match = 4;

  // ---- the log: a ribbon of its own words, falling from reader to reader ----
  const RUN = 260;
  const ribbonCanvas = document.createElement('canvas');
  ribbonCanvas.width = 2048;
  ribbonCanvas.height = 64;
  const ribbonTexture = new CanvasTexture(ribbonCanvas);
  ribbonTexture.wrapS = RepeatWrapping;
  ribbonTexture.anisotropy = 8;
  const ribbonGeometry = new BufferGeometry();
  const spots = new Float32Array((RUN + 1) * 6);
  const along = new Float32Array((RUN + 1) * 4);
  const index = [];
  for (let i = 0; i <= RUN; i++) {
    along.set([i / RUN, 0, i / RUN, 1], i * 4);
    if (i < RUN) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  ribbonGeometry.setAttribute('position', new BufferAttribute(spots, 3));
  ribbonGeometry.setAttribute('uv', new BufferAttribute(along, 2));
  ribbonGeometry.setIndex(index);
  const ribbonUniforms = {
    map: { value: ribbonTexture },
    t: uTime,
    reach: { value: 0 },
    count: { value: 6 },
    tint: { value: new Color(COLORS[0]) },
  };
  const ribbon = new Mesh(
    ribbonGeometry,
    new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: ribbonUniforms,
      vertexShader:
        'varying vec2 u; varying float z; void main(){ u=uv; vec4 w=modelViewMatrix*vec4(position,1.); z=-w.z; gl_Position=projectionMatrix*w; }',
      fragmentShader: `uniform sampler2D map; uniform float t,reach,count; uniform vec3 tint; varying vec2 u; varying float z;
        void main(){ float ink=texture2D(map,vec2(u.x*count-t*.07,u.y)).r; float head=smoothstep(reach,reach-.004,u.x), near=exp(-pow((reach-u.x)*26.,2.));
        float rail=smoothstep(.05,.0,min(u.y,1.-u.y)); vec3 c=mix(vec3(1.,.27,.14),tint,smoothstep(.09,0.,reach-u.x));
        gl_FragColor=vec4(c*(ink*1.25+rail*.55+.05+near*.8)*head*smoothstep(1.5,5.,z)*(1.-smoothstep(28.,46.,z)),1.); }`,
    }),
  );
  ribbon.frustumCulled = false;
  scene.add(ribbon);
  const knots = [0, 1, 2, 3, 4, 5, 6].map(() => v(0, 0, 0));
  const path = new CatmullRomCurve3(knots, false, 'catmullrom', 0.6);
  const here = v(0, 0, 0);
  const next = v(0, 0, 0);
  function layRibbon() {
    const [a, b, c] = minds.map((m) => m.group.position);
    const s = minds[0].group.scale.x;
    knots[0].set(-7, 9, -5).multiplyScalar(s).add(a);
    knots[1].set(-4.4, 3.4, 2.2).multiplyScalar(s).add(a);
    knots[2].copy(a);
    knots[3].lerpVectors(a, b, 0.5).add(here.set(3.1 * s, 0, 1.6 * s));
    knots[4].copy(b);
    knots[5].lerpVectors(b, c, 0.5).add(here.set(-3.1 * s, 0, 1.6 * s));
    knots[6].copy(c);
    for (let i = 0; i <= RUN; i++) {
      path.getPoint(i / RUN, here);
      path.getPoint(Math.min(1, i / RUN + 0.002), next).sub(here);
      if (i === RUN) next.set(0.2, -1, 0);
      const l = Math.hypot(next.x, next.y) || 1;
      const w = 0.24 * lerp(1, 0.8, 1 - s);
      const nx = (-next.y / l) * w;
      const ny = (next.x / l) * w;
      spots.set([here.x - nx, here.y - ny, here.z, here.x + nx, here.y + ny, here.z], i * 6);
    }
    ribbonGeometry.attributes.position.needsUpdate = true;
  }

  // ---- dust, streaking as you fall ----
  const DUST = 700;
  const dustAt = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++)
    dustAt.set([(Math.random() - 0.5) * 34, 12 - Math.random() * 60, (Math.random() - 0.7) * 26], i * 3);
  const dustGeometry = new BufferGeometry();
  // two vertices per speck, the second one is pulled along by the speed of the fall
  const pairs = new Float32Array(DUST * 6);
  const ends = new Float32Array(DUST * 2);
  for (let i = 0; i < DUST; i++) {
    pairs.set(dustAt.subarray(i * 3, i * 3 + 3), i * 6);
    pairs.set(dustAt.subarray(i * 3, i * 3 + 3), i * 6 + 3);
    ends[i * 2 + 1] = 1;
  }
  dustGeometry.setAttribute('position', new BufferAttribute(pairs, 3));
  dustGeometry.setAttribute('end', new BufferAttribute(ends, 1));
  const streak = { value: 0 };
  const dust = new LineSegments(
    dustGeometry,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { streak },
      vertexShader:
        'attribute float end; uniform float streak; varying float a; void main(){ vec3 q=position; q.y+=end*(.05+streak); a=1.-end; vec4 w=modelViewMatrix*vec4(q,1.); a*=smoothstep(34.,6.,-w.z); gl_Position=projectionMatrix*w; }',
      fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(vec3(1.,.72,.5)*a*.6,1.); }',
    }),
  );
  dust.frustumCulled = false;
  scene.add(dust);

  // ---- the shaft itself: hoops you drop through ----
  const hoopMaterial = new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: AdditiveBlending });
  const HOOPS = 17;
  const hoops = new InstancedMesh(new TorusGeometry(12.5, 0.045, 6, 120).rotateX(Math.PI / 2), hoopMaterial, HOOPS);
  for (let i = 0; i < HOOPS; i++) {
    const y = 8 - i * 3.2;
    const [a, b, f] = y > DEEP[1].y ? [0, 1, clamp(y / DEEP[1].y, 0, 1)] : [1, 2, clamp((y - DEEP[1].y) / 17 / -1, 0, 1)];
    hoops.setMatrixAt(i, new Matrix4().makeTranslation(lerp(DEEP[a].x, DEEP[b].x, f), y, lerp(DEEP[a].z, DEEP[b].z, f)));
  }
  hoops.frustumCulled = false;
  scene.add(hoops);

  // ---- per frame ----
  const jolt = [0, 0, 0]; // a reader somebody touched
  let rescan = 0;
  let over = -1;
  let reach3 = 0;
  let lined = 0;
  const eye = v(0, 0, 0);
  const look = v(0, 0, 0);
  const tmp = v(0, 0, 0);
  let lastY = 0;

  function frame(time, dt, w, h, p, pointer) {
    const aspect = w / h;
    const phone = w < 760;
    uTime.value = still ? 4 : time % 2000;
    scene.fog.near = phone ? 32 : 16;
    scene.fog.far = phone ? 60 : 40;
    px.value = h / 500;
    if (still) p = 0.88;
    const together = smoothstep(p, ...LINEUP);
    const fallA = smoothstep(p, ...FALL[0]);
    const fallB = smoothstep(p, ...FALL[1]);
    const online = state.off.indexOf(false);
    const asked = together > 0.5 ? online : fallB > 0.5 ? 2 : fallA > 0.5 ? 1 : 0;

    minds.forEach((m, i) => {
      // on the way down each one goes quiet as you leave it; in the line-up the buttons decide
      const wakes = i ? smoothstep(p, FALL[i - 1][0] + 0.03, FALL[i - 1][1] + 0.03) : 1;
      const dies = i < 2 ? smoothstep(p, FALL[i][0] - 0.03, FALL[i][0] + 0.045) : 0;
      const plugged = state.off[i] ? 0 : 1;
      m.power += (plugged - m.power) * (still ? 1 : 1 - Math.exp(-3.4 * dt));
      m.life = lerp(wakes * (1 - dies), m.power, together);
      const awake = i === asked ? 1 : 0;
      m.active += (awake - m.active) * (still ? 1 : 1 - Math.exp(-5 * dt));
      if (m.wasLife > 0.6 && m.life <= 0.6) audio.play('clunk');
      if (m.wasLife < 0.4 && m.life >= 0.4) audio.play('ping');
      m.wasLife = m.life;

      jolt[i] *= Math.exp(-(i === 1 ? 1.1 : 2.4) * dt);
      const pointed = state.pointed === i || (over === i && together > 0.5) ? 1 : 0;
      m.lift = (m.lift ?? 0) + (pointed - (m.lift ?? 0)) * (still ? 1 : 1 - Math.exp(-9 * dt));
      m.group.position.lerpVectors(DEEP[i], (phone ? TOGETHER_PHONE : TOGETHER)[i], together);
      m.group.scale.setScalar(lerp(1, phone ? 0.52 : 0.62, together) * (1 + m.lift * 0.07));
      m.frame.rotation.y = still ? 0 : Math.sin(time * 0.4 + i * 2) * 0.13 + (state.hasPointer ? pointer.x * 0.16 : 0);
      m.frame.rotation.x = still || !state.hasPointer ? 0 : pointer.y * 0.12;
      m.ridge.rotation.z = still ? 0 : time * 0.05 * (i % 2 ? -1 : 1) + m.active * 0.4 + jolt[i] * 0.9;
      m.rim.emissiveIntensity = (0.1 + 1.5 * m.active + 0.5 * m.lift) * (0.12 + 0.88 * m.life);
      m.tag.visible = together > 0.02;
      m.tag.scale.setScalar(Math.max(0.001, together));
    });

    // the star swells before it goes
    const n = minds[0].life;
    nova.life.value = n;
    nova.heat.value = lerp(0.42, 1, minds[0].active) * (1 + 1.4 * Math.sin(n * Math.PI) * (1 - n));
    star.scale.setScalar(0.24 + 0.76 * n + 0.55 * Math.sin(n * Math.PI) * n * (1 - minds[0].power * together));
    star.rotation.y = uTime.value * 0.12;

    reach3 += ((over === 0 ? 1 : 0) - reach3) * (1 - Math.exp(-5 * dt));
    nova.lean.value.set(pointer.x, -pointer.y, 0.35).multiplyScalar(still ? 0 : (0.45 * reach3 + 1.1 * jolt[0]) * n);
    nova.heat.value *= 1 + 0.8 * jolt[0];
    lined = together;

    // knocked apart, it puts itself back together
    llama.life.value = minds[1].life * (1 - 0.8 * smoothstep(jolt[1], 0, 1));
    llama.heat.value = lerp(0.4, 1, minds[1].active);
    blocks.rotation.y = -0.62 + (still ? 0 : Math.sin(time * 0.35) * 0.22 + (state.hasPointer ? pointer.x * 0.5 : 0));

    // the rules: a light runs down the plates, misses fold away, the match steps out
    const tour = smoothstep(p, FALL[1][1] - 0.02, FALL[1][1] + 0.075);
    minds[2].scan = lerp(tour, (minds[2].scan ?? 0) + (minds[2].active - (minds[2].scan ?? 0)) * (still ? 1 : 1 - Math.exp(-2.6 * dt)), together > 0.99 ? 1 : 0);
    rescan = Math.max(0, rescan - dt / 1.5);
    const scan = minds[2].scan * (1 - rescan);
    const line = scan * (match + 0.7);
    plates.forEach((plate, i) => {
      const seen = smoothstep(line, i + 0.1, i + 0.7);
      const hit = i === match ? seen : 0;
      plate.hinge.rotation.x = -(seen - hit) * 1.18;
      plate.hinge.position.z = hit * 0.95;
      plate.hinge.scale.setScalar(1 + hit * 0.16);
      plate.face.emissiveIntensity = hit * 0.5 + (minds[2].active * 0.05);
    });
    scanner.position.y = 1.9 - Math.min(line, match + 0.35) * 0.76;
    scanner.material.uniforms.o.value = Math.sin(clamp(scan, 0, 1) * Math.PI) * 1.2;

    layRibbon();
    const reach = [2 / 6, 4 / 6, 1];
    const falling = p < LINEUP[0] ? lerp(lerp(lerp(0.12, reach[0], smoothstep(p, 0.12, 0.2)), reach[1], fallA), reach[2], fallB) : null;
    const goal = falling ?? reach[online];
    ribbonUniforms.reach.value += (goal - ribbonUniforms.reach.value) * (still || falling !== null ? 1 : 1 - Math.exp(-4 * dt));
    ribbonUniforms.tint.value.set(COLORS[asked]);

    // ---- camera: circle each one, then drop ----
    const at = tmp.copy(DEEP[0]).lerp(DEEP[1], fallA);
    if (fallB) at.lerp(DEEP[2], fallB);
    const turn = lerp(lerp(lerp(-0.62, 0.42, smoothstep(p, 0.1, 0.33)), -0.5, fallA) + 0.75 * smoothstep(p, 0.4, 0.55) * fallA, 0.5, fallB) - 0.85 * smoothstep(p, 0.62, 0.76);
    const air = Math.max(Math.sin(fallA * Math.PI), Math.sin(fallB * Math.PI));
    const wide = Math.max(1, 1.12 / aspect);
    const radius = (lerp(4.2, 9.2, smoothstep(p, 0.12, 0.21)) + air * 2.2) * lerp(1, wide, 0.72);
    eye.set(Math.sin(turn) * radius, 1.1 - 1.6 * smoothstep(p, 0.12, 0.3) + air * 3.4, Math.cos(turn) * radius).add(at);
    look.copy(at);
    look.y -= air * 1.2;
    if (together) {
      eye.lerp(here.set(phone ? 0 : 1.2, 0.35, phone ? clamp(12.6 / aspect, 18, 34) : 18), together);
      look.lerp(here.set(0, 0, 0), together);
    }
    // out through whichever one is answering
    const out = still ? 0 : Math.pow(smoothstep(p, 0.9, MINDS.leave), 1.6);
    if (out) {
      look.lerp(minds[online].group.position, Math.min(1, out * 2));
      eye.lerp(here.copy(minds[online].group.position).add(v(0, 0, 0.7)), out);
    }
    if (!still && state.hasPointer) {
      eye.x += pointer.x * 0.5;
      eye.y -= pointer.y * 0.35;
    }
    camera.position.copy(eye);
    camera.up.set(Math.sin(air * 0.5) * (fallB > 0 && fallB < 1 ? -0.55 : 0.55), 1, 0).normalize();
    camera.lookAt(look);
    camera.fov = 42 + air * 30;
    camera.aspect = aspect;
    // captions sit bottom left while falling, the controls sit left in the line-up
    const sideways = phone ? 0 : lerp(-0.19, -0.2, together) * (1 - out);
    const upwards = phone ? lerp(0.1, 0.27, together) * (1 - out) : 0.03 * (1 - together);
    camera.setViewOffset(w, h, sideways * w, upwards * h, w, h);
    camera.updateProjectionMatrix();
    streak.value = still ? 0 : air * 0.9 + Math.min(2, (Math.abs(eye.y - lastY) / Math.max(dt, 0.008)) * 0.05);
    hoops.visible = together < 0.99;
    hoopMaterial.opacity = (0.1 + 0.75 * air) * (1 - together);
    hoopMaterial.color.set(COLORS[asked]);
    lastY = eye.y;
    key.position.copy(at).lerp(here.set(0, 2, 2), together).add(v(3.5, 5, 7));
    key.intensity = lerp(90, 150, together);
    return { scene, camera, bloom: 0.46, look: ['minds', 'minds', 0], focus: still ? 0 : 0.3 * (1 - together) * (1 - out), focusAt: eye.distanceTo(look) };
  }

  return {
    scene,
    camera,
    frame,
    /** Whichever reader is under the pointer. On the way down they answer; in the line-up they are switches. */
    pick(ray) {
      for (let i = 0; i < 3; i++) {
        const { group } = minds[i];
        if (ray.distanceSqToPoint(group.position) > (2.9 * group.scale.x) ** 2) continue;
        if (lined > 0.5) return i === 2 ? { id: 'mind2', label: 'Always there' } : { id: `mind${i}`, label: state.off[i] ? `Plug ${NAMES[i]} back in` : `Unplug ${NAMES[i]}` };
        return { id: `mind${i}`, label: ['Stir it up', 'Knock it apart', 'Check the rules again'][i] };
      }
      return null;
    },
    hover(id) {
      over = id ? +id[4] : -1;
    },
    act(id) {
      const i = +id[4];
      if (lined > 0.5 && i < 2) return state.onCore?.(i);
      if (still) return;
      jolt[i] = 1;
      if (i === 2) rescan = 1;
      audio.play(['whoosh', 'clunk', 'tap'][i]);
    },
    color: () => COLORS[Math.max(0, state.off.indexOf(false))],
    write(incident) {
      match = Math.max(0, RULE_KEYS.indexOf(incident.key));
      const g = ribbonCanvas.getContext('2d');
      g.fillStyle = '#000';
      g.fillRect(0, 0, 2048, 64);
      g.fillStyle = '#fff';
      g.textBaseline = 'middle';
      const text = `${incident.log.slice(0, 110)}    `;
      let size = 40;
      do g.font = `400 ${size}px "JetBrains Mono"`;
      while (g.measureText(text).width > 2048 && --size > 20);
      const wide = g.measureText(text).width;
      const times = Math.max(1, Math.floor(2048 / wide));
      for (let i = 0; i < times; i++) g.fillText(text, (i * 2048) / times, 34);
      ribbonTexture.needsUpdate = true;
    },
    light(envMap) {
      scene.environment = envMap;
    },
  };
}
