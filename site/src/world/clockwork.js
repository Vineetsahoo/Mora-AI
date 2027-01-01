import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Fog,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  SpotLight,
  TorusGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import gsap from 'gsap';
import { audio } from './audio.js';
import { patina, turned } from './surface.js';

const { lerp, clamp, smoothstep } = MathUtils;
const v = (x, y, z) => new Vector3(x, y, z);
const TAU = Math.PI * 2;

/*
 * Inside the wall clock, seen from behind its dial. Nothing turns: a lever jams the train at 03:12.
 * Holding the button on the page lifts the lever; approving lets the whole train run and the dial fill with morning.
 */
export const CLOCKWORK = { enter: 0.135, leave: 0.9 };

const M = 0.17; // tooth size; every gear shares it, so they really mesh
const DIAL = -10;

function gearGeometry(teeth, thick, spokes) {
  const r = (teeth * M) / 2;
  const outer = r + M * 0.92;
  const root = r - M * 1.1;
  const step = TAU / teeth;
  const shape = new Shape();
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    for (const [da, rad] of [
      [-0.29, root],
      [-0.15, outer],
      [0.15, outer],
      [0.29, root],
    ]) {
      const x = Math.cos(a + da * step) * rad;
      const y = Math.sin(a + da * step) * rad;
      i === 0 && da === -0.29 ? shape.moveTo(x, y) : shape.lineTo(x, y);
    }
  }
  shape.closePath();
  const rim = root - Math.max(0.16, r * 0.13);
  const hub = Math.max(0.2, r * 0.2);
  if (spokes && rim - hub > 0.3) {
    const bar = Math.max(0.07, r * 0.055);
    for (let s = 0; s < spokes; s++) {
      const from = (s / spokes) * TAU;
      const to = ((s + 1) / spokes) * TAU;
      const hole = new Path();
      hole.absarc(0, 0, rim, from + bar / rim, to - bar / rim, false);
      hole.absarc(0, 0, hub, to - Math.min(1, bar / hub), from + Math.min(1, bar / hub), true);
      hole.closePath();
      shape.holes.push(hole);
    }
  } else {
    const hole = new Path();
    hole.absarc(0, 0, hub * 0.4, 0, TAU, true);
    shape.holes.push(hole);
  }
  const g = new ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: true,
    bevelSize: 0.022,
    bevelThickness: 0.022,
    bevelSegments: 3,
    curveSegments: 24,
  });
  g.translate(0, 0, -thick / 2);
  g.setAttribute('span', new BufferAttribute(new Float32Array(g.attributes.position.count).fill(1 / root), 1));
  return g;
}

function dialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 1024, 1024);
  g.translate(512, 512);
  g.fillStyle = '#000';
  for (let i = 0; i < 60; i++) {
    g.save();
    g.rotate((i / 60) * TAU);
    const five = i % 5 === 0;
    g.fillRect(five ? -7 : -2.5, -486, five ? 14 : 5, five ? 54 : 26);
    g.restore();
  }
  g.lineWidth = 6;
  g.beginPath();
  g.arc(0, 0, 496, 0, TAU);
  g.stroke();
  g.font = '800 104px "Archivo Variable"';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * TAU;
    g.fillText(String(i), Math.sin(a) * 366, -Math.cos(a) * 366 + 6);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createClockwork(state) {
  const { still } = state;
  const scene = new Scene();
  const night = new Color(0x070a12);
  const morning = new Color(0x3a2410);
  scene.background = night.clone();
  scene.fog = new Fog(night.clone(), 9, 30);
  const camera = new PerspectiveCamera(42, 1, 0.1, 60);

  const brass = new MeshPhysicalMaterial({ color: 0xd9a650, metalness: 1, roughness: 0.4, envMapIntensity: 0.62 });
  const bronze = new MeshPhysicalMaterial({ color: 0x9c5a30, metalness: 1, roughness: 0.42, envMapIntensity: 0.5 });
  const steel = new MeshStandardMaterial({ color: 0xaeb6c4, metalness: 1, roughness: 0.28, envMapIntensity: 0.6 });
  const dark = new MeshStandardMaterial({ color: 0x15131a, metalness: 0.8, roughness: 0.45, envMapIntensity: 0.4 });
  // The wheels get their own finish; plain brass still serves the balance and the lever.
  const wheel = turned(brass.clone());
  const wheelBronze = turned(bronze.clone());
  const wheelSteel = turned(steel.clone());
  const finish = new Map([
    [brass, wheel],
    [bronze, wheelBronze],
    [steel, wheelSteel],
  ]);
  patina(brass, { scale: 1.2, wear: 0.6 });
  patina(steel, { scale: 1.4, wear: 0.6 });
  patina(dark, { scale: 1.1, wear: 0.7 });
  const ruby = new MeshPhysicalMaterial({ color: 0xc02338, roughness: 0.12, clearcoat: 1, emissive: 0x3a0208 });

  const back = new DirectionalLight(0x8fb4ff, 5);
  back.position.set(-1.5, 3, DIAL);
  const lamp = new SpotLight(0xffb066, 60, 0, 1.15, 0.7, 2);
  lamp.position.set(5.5, 3.5, 6.5);
  lamp.target.position.set(0.6, -0.4, -1.5);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.camera.near = 1;
  lamp.shadow.camera.far = 24;
  lamp.shadow.bias = -4e-4;
  lamp.shadow.normalBias = 0.02;
  lamp.shadow.radius = 3;
  // the dial's own light, coming back off the plates towards you
  const bounce = new DirectionalLight(0x6f8fd8, 0.5);
  bounce.position.set(-5, -3, 6);
  scene.add(back, lamp, lamp.target, bounce);

  // ---- the train ----
  const gears = [];
  const cache = new Map();
  const shaft = (x, y, z0, z1) => {
    const rod = new Mesh(new CylinderGeometry(0.085, 0.085, z1 - z0, 16), steel);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(x, y, (z0 + z1) / 2);
    scene.add(rod);
    for (const z of [z0, z1]) {
      const jewel = new Mesh(new SphereGeometry(0.13, 20, 12), ruby);
      jewel.position.set(x, y, z);
      jewel.scale.z = 0.5;
      scene.add(jewel);
    }
  };
  /** Add a gear. `on`: the gear it meshes with and the direction to it, or `axle`: the gear whose shaft it shares. */
  function gear(teeth, { on, angle = 0, axle, x = 0, y = 0, z = 0, material = brass, spokes = 5, thick = 0.24 }) {
    const id = `${teeth}/${spokes}/${thick}`;
    if (!cache.has(id)) cache.set(id, gearGeometry(teeth, thick, spokes));
    const mesh = new Mesh(cache.get(id), finish.get(material) ?? material);
    if (on) {
      const reach = ((on.teeth + teeth) * M) / 2 + 0.012;
      x = on.x + Math.cos(angle) * reach;
      y = on.y + Math.sin(angle) * reach;
      z = on.z;
    } else if (axle) ({ x, y } = axle);
    mesh.position.set(x, y, z);
    const hub = new Mesh(new CylinderGeometry(teeth * M * 0.1, teeth * M * 0.1, thick * 1.9, 24), steel);
    hub.rotation.x = Math.PI / 2;
    mesh.add(hub);
    scene.add(mesh);
    const g = { mesh, teeth, x, y, z, on, angle, axle, turn: 0 };
    gears.push(g);
    return g;
  }
  const drive = gear(44, { x: 1.55, y: 0.35, z: 0, spokes: 6, thick: 0.3 });
  const second = gear(20, { on: drive, angle: 2.62, material: bronze, spokes: 4 });
  const third = gear(32, { on: second, angle: 3.7, spokes: 5 });
  gear(14, { on: third, angle: 4.9, material: steel, spokes: 0 });
  const upper = gear(26, { on: drive, angle: 1.15, material: bronze, spokes: 5 });
  gear(16, { on: upper, angle: 0.15, material: steel, spokes: 0 });
  gear(18, { on: drive, angle: -1.9, material: bronze, spokes: 4 });
  // further back, big and slow, on the same shafts
  const slow = gear(56, { axle: second, z: -2.4, spokes: 7, thick: 0.3 });
  gear(24, { on: slow, angle: 1.9, material: bronze, spokes: 4 });
  const far = gear(48, { on: slow, angle: -0.35, material: bronze, spokes: 6 });
  gear(30, { axle: far, z: -4.6 });
  const deep = gear(64, { x: 3.6, y: 4.2, z: -5.4, spokes: 8, thick: 0.35 });
  gear(36, { on: deep, angle: 3.5, material: bronze, spokes: 5 });
  gear(52, { x: -5.4, y: -3.6, z: -4.4, spokes: 7, material: brass });
  // close to the lens, out of focus
  gear(30, { x: -4.9, y: 3.9, z: 3.6, material: bronze, spokes: 5, thick: 0.3 });
  gear(40, { x: 9.3, y: -5, z: 3.2, spokes: 6, thick: 0.3 });
  for (const g of [drive, second, third, upper]) shaft(g.x, g.y, -2.9, 0.75);
  shaft(deep.x, deep.y, -7, -4.4);
  shaft(far.x, far.y, -5.2, -1.8);

  // ---- hairspring and balance wheel, the clock's own heartbeat ----
  const balance = new Group();
  balance.position.set(third.x, third.y, 0.95);
  balance.add(new Mesh(new TorusGeometry(1.16, 0.075, 12, 72), brass));
  for (const a of [0, Math.PI / 2]) {
    const arm = new Mesh(new RoundedBoxGeometry(2.3, 0.09, 0.09, 1, 0.02), brass);
    arm.rotation.z = a;
    balance.add(arm);
  }
  for (let i = 0; i < 12; i++) {
    const screw = new Mesh(new CylinderGeometry(0.06, 0.06, 0.14, 10), steel);
    const a = (i / 12) * TAU;
    screw.position.set(Math.cos(a) * 1.27, Math.sin(a) * 1.27, 0);
    screw.rotation.z = a - Math.PI / 2;
    balance.add(screw);
  }
  scene.add(balance);
  const COIL = 420;
  const coilAt = new Float32Array((COIL + 1) * 6);
  const coilIndex = [];
  for (let i = 0; i < COIL; i++) coilIndex.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  const coilGeometry = new BufferGeometry();
  coilGeometry.setAttribute('position', new BufferAttribute(coilAt, 3));
  coilGeometry.setIndex(coilIndex);
  const coil = new Mesh(coilGeometry, new MeshBasicMaterial({ color: 0x7fa8d8, side: DoubleSide }));
  coil.position.copy(balance.position).add(v(0, 0, 0.16));
  coil.frustumCulled = false;
  scene.add(coil);
  function wind(twist) {
    for (let i = 0; i <= COIL; i++) {
      const s = i / COIL;
      const a = s * TAU * 7 + twist * (1 - s);
      const r = 0.12 + s * 0.8 + Math.sin(twist * 0.5) * 0.05 * s * (1 - s) * 4;
      const c = Math.cos(a);
      const q = Math.sin(a);
      coilAt.set([c * r, q * r, 0, c * (r + 0.02), q * (r + 0.02), 0.05], i * 6);
    }
    coilGeometry.attributes.position.needsUpdate = true;
  }

  // ---- the lever that holds the night ----
  const PIVOT = v(drive.x + 3.05, -2.55, 0.42);
  const lever = new Group();
  lever.position.copy(PIVOT);
  const put = (geometry, material, x, y, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    lever.add(mesh);
    return mesh;
  };
  put(new CylinderGeometry(0.1, 0.12, 3.5, 24), steel, 0, 1.75);
  const ball = put(
    new SphereGeometry(0.46, 64, 48),
    new MeshPhysicalMaterial({ color: 0xd2281c, roughness: 0.14, clearcoat: 1, emissive: 0x4a0500 }),
    0,
    3.65,
  );
  put(new CylinderGeometry(0.2, 0.2, 0.12, 24), brass, 0, 3.2);
  put(new CylinderGeometry(0.36, 0.36, 0.5, 32), brass, 0, 0).rotation.x = Math.PI / 2;
  // the pawl: a hooked arm that bites the drive wheel
  const arm = put(new RoundedBoxGeometry(1.15, 0.24, 0.24, 2, 0.05), dark, -0.55, 0.52, -0.1);
  arm.rotation.z = -0.5;
  const tooth = put(new CylinderGeometry(0.02, 0.19, 0.5, 4), steel, -1.1, 0.98, -0.32);
  tooth.rotation.z = 0.72;
  scene.add(lever);
  const base = new Mesh(new RoundedBoxGeometry(1.7, 0.5, 1.1, 2, 0.08), dark);
  base.position.copy(PIVOT).add(v(0, -0.42, 0));
  scene.add(base);
  const plate = new Mesh(
    new PlaneGeometry(1.4, 0.32),
    new MeshStandardMaterial({
      metalness: 0.6,
      roughness: 0.4,
      map: (() => {
        const c = document.createElement('canvas');
        c.width = 512;
        c.height = 117;
        const g = c.getContext('2d');
        g.fillStyle = '#d9ab54';
        g.fillRect(0, 0, 512, 117);
        g.fillStyle = '#2b1c05';
        g.font = '800 66px "Archivo Variable"';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('APPROVE', 256, 62);
        const t = new CanvasTexture(c);
        t.colorSpace = SRGBColorSpace;
        return t;
      })(),
    }),
  );
  plate.position.copy(PIVOT).add(v(0, -0.42, 0.57));
  scene.add(plate);

  // ---- the dial, lit from outside, read from behind ----
  const sky = { value: 0 };
  const uTime = { value: 0 };
  const dial = new Mesh(
    new CircleGeometry(8.6, 96),
    new ShaderMaterial({
      uniforms: { map: { value: dialTexture() }, d: sky },
      vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D map; uniform float d; varying vec2 u;
        void main(){ float ink=1.-texture2D(map,vec2(1.-u.x,u.y)).r; vec2 q=u-.5; float r=length(q)*2.;
        vec3 n=mix(vec3(.13,.24,.52),vec3(.035,.06,.17),r), m=mix(vec3(1.1,.62,.26),vec3(.8,.3,.09),r);
        float sun=smoothstep(.34,0.,length(q-vec2(-.1,-.14+.2*d))); vec3 c=mix(n,m,d)+vec3(.9,.55,.22)*sun*d+vec3(.3,.42,.7)*smoothstep(.3,0.,length(q-vec2(-.12,.2)))*(1.-d);
        gl_FragColor=vec4(c*(1.-ink*.93),1.); }`,
    }),
  );
  dial.position.z = DIAL;
  scene.add(dial);
  const ring = new Mesh(new TorusGeometry(8.8, 0.4, 16, 128), dark);
  ring.position.z = DIAL + 0.1;
  scene.add(ring);
  const black = new MeshBasicMaterial({ color: 0x020204, fog: false });
  const hand = (length, width) => {
    const g = new Group();
    const bar = new Mesh(new PlaneGeometry(width, length), black);
    bar.position.y = length * 0.4;
    g.add(bar);
    g.position.z = DIAL + 0.25;
    scene.add(g);
    return g;
  };
  const hour = hand(5.2, 0.46);
  const minute = hand(7.7, 0.28);
  const cap = new Mesh(new CircleGeometry(0.5, 32), black);
  cap.position.z = DIAL + 0.3;
  scene.add(cap);

  // light leaking in between the numerals
  const shafts = new Mesh(
    new CylinderGeometry(8.2, 5.2, 13, 96, 1, true),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { d: sky, t: uTime },
      vertexShader:
        'varying vec2 u; varying float f; void main(){ u=uv; vec4 w=modelViewMatrix*vec4(position,1.); f=smoothstep(1.,6.,-w.z); gl_Position=projectionMatrix*w; }',
      fragmentShader: `uniform float d,t; varying vec2 u; varying float f; void main(){ float a=u.x*6.2832; float s=.5+.5*sin(a*12.); s*=.6+.4*sin(a*5.+t*.05)+.3*sin(a*23.);
        gl_FragColor=vec4(mix(vec3(.14,.24,.55),vec3(1.1,.58,.2),d)*max(0.,s)*pow(u.y,2.)*f*mix(.16,.34,d),1.); }`,
    }),
  );
  shafts.rotation.x = -Math.PI / 2;
  shafts.position.z = DIAL + 6.5;
  scene.add(shafts);

  // ---- sparks where the pawl bites, and dust: both hang still until time moves ----
  const flow = { value: 0 };
  const px = { value: 1 };
  const speck = (count, place, color, size) => {
    const at = new Float32Array(count * 3);
    const way = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) place(at, way, i * 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(at, 3));
    g.setAttribute('way', new BufferAttribute(way, 3));
    const points = new Points(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { flow, px, c: { value: new Color(color) }, size: { value: size }, hot: { value: 1 } },
        vertexShader: `attribute vec3 way; uniform float flow,px,size; varying float a; void main(){ float t=flow; vec3 q=position+way*t; q.y-=dot(way,way)*.02*t*t; a=.4+.6*fract(way.x*91.+way.y*37.);
          vec4 w=modelViewMatrix*vec4(q,1.); a*=smoothstep(.4,2.,-w.z); gl_PointSize=min(px*size*(.4+a)/-w.z,26.*px); gl_Position=projectionMatrix*w; }`,
        fragmentShader:
          'uniform vec3 c; uniform float hot; varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(c*smoothstep(.5,.05,d)*a*hot,1.); }',
      }),
    );
    points.frustumCulled = false;
    scene.add(points);
    return points;
  };
  const BITE = v(drive.x + 1.92, -1.62, 0.12);
  const sparks = speck(
    260,
    (at, way, i) => {
      const a = -0.35 + (Math.random() - 0.5) * 1.5;
      const r = Math.pow(Math.random(), 1.7) * 2.9;
      const z = (Math.random() - 0.3) * 1.6;
      at.set([BITE.x + Math.cos(a) * r, BITE.y + Math.sin(a) * r - r * r * 0.07, BITE.z + z * r * 0.5], i);
      way.set([Math.cos(a) * 3, Math.sin(a) * 3, z], i);
    },
    0xff9a48,
    42,
  );
  speck(
    420,
    (at, way, i) => {
      at.set([(Math.random() - 0.5) * 17, (Math.random() - 0.5) * 11, -9 + Math.random() * 17], i);
      way.set([(Math.random() - 0.5) * 0.4, Math.random() * 0.25, (Math.random() - 0.5) * 0.4], i);
    },
    0x9fb6e6,
    17,
  );

  // ---- state ----
  scene.traverse((o) => {
    if (o.isMesh && o.material.isMeshStandardMaterial) o.castShadow = o.receiveShadow = true;
  });
  const run = { speed: 0, lift: 0, free: 0 };
  // What a hand adds: against the pawl it springs back, once the train is free it keeps going.
  const shove = { x: 0, v: 0 };
  let near = 0; // the pointer is over the red ball
  let over = null;
  let strain = 0;
  let wound = 0;
  let kick = 0;
  let heard = 0;
  const eye = v(0, 0, 0);
  const look = v(0, 0, 0);
  const step = v(0, 0, 0);
  // the way out from the dial: between the back wheels, through the spokes, to the lever
  const WAY = [
    { p: 0.12, e: v(0.2, 0.15, -7.2), l: v(0.1, 0, DIAL), roll: 0.5 },
    { p: 0.22, e: v(-0.9, -2.7, -3.2), l: v(0.2, 0.4, DIAL), roll: 0.25 },
    { p: 0.32, e: v(-0.4, -3.1, 2.6), l: v(0.9, -0.3, -3), roll: -0.12 },
    { p: 0.44, e: v(3.1, -0.3, 10.6), l: v(3.05, -0.55, 0), roll: 0 },
    { p: 0.74, e: v(4.2, 0.1, 10), l: v(3.15, -0.5, 0), roll: 0 },
    // and back the way it came, under the drive wheel and out through the face
    { p: 0.83, e: v(-0.4, -3.1, 2.6), l: v(0.2, -0.6, -6), roll: -0.15 },
    { p: 0.87, e: v(-0.7, -2.3, -3.2), l: v(0, 0, DIAL), roll: 0.2 },
    { p: 0.9, e: v(0, 0, -8.8), l: v(0, 0, DIAL - 4), roll: 0 },
  ];
  const REST = WAY.findIndex((k) => k.p === 0.44); // this leg is the pause at the lever, so it stays a straight drift
  const eyes = new CatmullRomCurve3(WAY.map((k) => k.e), false, 'centripetal');
  const looks = new CatmullRomCurve3(WAY.map((k) => k.l), false, 'centripetal');

  function frame(time, dt, w, h, p, pointer, dawn) {
    const aspect = w / h;
    const phone = w < 760;
    if (still) p = 0.6;
    uTime.value = time % 1000;
    px.value = h / 700;
    sky.value = dawn;
    // straining against the pawl, then running
    strain += (run.lift - strain) * (1 - Math.exp(-14 * dt));
    const moving = state.paused ? 0 : run.speed;
    wound += moving * dt;
    if (!still) {
      if (run.free < 0.5) shove.v += (-shove.x * 260 - shove.v * 9) * dt;
      else shove.v *= Math.exp(-0.8 * dt);
      shove.v = clamp(shove.v, -7, 7);
      shove.x += shove.v * dt;
      if (run.free < 0.5) shove.x = clamp(shove.x, -0.05, 0.05);
    }
    near += ((over === 'ball' ? 1 : 0) - near) * (1 - Math.exp(-10 * dt));
    ball.material.emissiveIntensity = 1 + near * 3 + strain * 2;
    flow.value += moving * dt * 0.8;
    const shiver = still || run.free ? 0 : strain * strain * Math.sin(time * 61) * 0.007;
    gears.forEach((g) => {
      if (g.on) {
        const { on, angle, teeth } = g;
        g.turn = angle + Math.PI - Math.PI / teeth + ((angle - on.turn) * on.teeth) / teeth;
      } else if (g.axle) g.turn = g.axle.turn;
      else g.turn = (wound + shove.x + strain * 0.045 + shiver) * (g === drive ? 1 : 0.6 * (g.x > 0 ? 1 : -1));
      g.mesh.rotation.z = g.turn;
    });
    const beat = run.free * Math.sin(time * 7) * 1.5 + strain * 0.25 * (1 - run.free) + shove.x * 6 * (1 - run.free);
    balance.rotation.z = 0.3 + beat;
    wind(beat);
    lever.rotation.z = lerp(0.1, -0.62, Math.max(strain * 0.55, run.free)) + shiver * 2 - near * 0.03 * (1 - run.free) + shove.x * 0.5 * (1 - run.free);
    sparks.material.uniforms.hot.value = (1 + strain * 1.6 + kick * 2 + Math.min(2, Math.abs(shove.x) * 40) * (1 - run.free)) * Math.exp(-flow.value * 1.5);
    if (kick > 0.01) kick *= Math.exp(-4 * dt);
    if (run.speed > 0.4 && p > 0.1 && p < 0.92 && time - heard > 0.28) ((heard = time), audio.play('tap'));

    const minutes = 192 + dawn * 173;
    hour.rotation.z = (minutes / 720) * TAU; // seen from behind, so it runs the other way
    minute.rotation.z = (minutes / 60) * TAU;

    back.color.set(0x8fb4ff).lerp(step2(0xffc27a), dawn);
    back.intensity = lerp(1.7, 3.4, dawn);
    lamp.color.set(0xff9a52).lerp(step2(0xffd9a0), dawn);
    lamp.intensity = lerp(118, 150, dawn) + kick * 160;
    scene.background.copy(night).lerp(morning, dawn);
    scene.fog.color.copy(scene.background);

    let i = 0;
    while (i < WAY.length - 2 && p > WAY[i + 1].p) i++;
    const a = WAY[i];
    const b = WAY[i + 1];
    let m = clamp((p - a.p) / (b.p - a.p), 0, 1);
    if (i === REST - 1) m = 1 - (1 - m) * (1 - m);
    else if (i === REST + 1) m *= m;
    if (i === REST) {
      m = smoothstep(m, 0, 1);
      eye.lerpVectors(a.e, b.e, m);
      look.lerpVectors(a.l, b.l, m);
    } else {
      eyes.getPoint((i + m) / (WAY.length - 1), eye);
      looks.getPoint((i + m) / (WAY.length - 1), look);
    }
    const settled = smoothstep(p, 0.3, 0.44) * (1 - smoothstep(p, 0.74, 0.83));
    if (phone) {
      eye.z += 3.2 * settled;
      look.lerp(step.set(3.4, 0.2, 0), settled);
      eye.x += 0.6 * settled;
    }
    // leaning in with the reader's effort
    eye.lerp(step.copy(PIVOT).add(v(-0.6, 2.4, 6)), strain * 0.22 * settled * (1 - run.free));
    if (!still && state.hasPointer) {
      eye.x += pointer.x * 0.35 * settled;
      eye.y -= pointer.y * 0.25 * settled;
    }
    if (kick > 0.01) {
      eye.x += Math.sin(time * 57) * 0.06 * kick;
      eye.y += Math.sin(time * 71) * 0.06 * kick;
    }
    camera.position.copy(eye);
    const roll = lerp(a.roll, b.roll, m);
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(look);
    camera.fov = lerp(62, 40, settled);
    camera.aspect = aspect;
    camera.setViewOffset(w, h, phone ? 0 : -0.15 * w * settled, phone ? 0.2 * h * settled : 0, w, h);
    camera.updateProjectionMatrix();
    return {
      scene,
      camera,
      bloom: 0.42,
      focus: 0.62 * settled + 0.3 * (1 - settled),
      focusAt: lerp(eye.distanceTo(look), eye.distanceTo(PIVOT), settled),
      look: ['clock', 'dawnClock', dawn],
    };
  }
  const shade = new Color();
  const step2 = (hex) => shade.set(hex);

  const spot = v(0, 0, 0);
  return {
    scene,
    camera,
    frame,
    /** The red ball first, then whichever wheel is nearest along the ray. */
    pick(ray) {
      ball.getWorldPosition(spot);
      if (ray.distanceSqToPoint(spot) < 0.42) return { id: 'ball', label: run.free ? 'Approved' : 'Hold to approve', hold: true };
      let best = null;
      for (const g of gears) {
        const k = (g.z + 0.15 - ray.origin.z) / ray.direction.z;
        if (k < 1.2 || (best && k > best.k)) continue;
        const r = Math.hypot(ray.origin.x + ray.direction.x * k - g.x, ray.origin.y + ray.direction.y * k - g.y);
        const size = (g.teeth * M) / 2;
        if (r < size * 1.04 && (r > size * 0.72 || r < size * 0.24)) best = { g, k };
      }
      return best && { id: 'wheel', label: run.free ? 'Push the wheel' : 'It is jammed. Try it.', drag: true };
    },
    hover(id) {
      over = id;
    },
    act(id) {
      if (id !== 'wheel') return;
      shove.v += run.free > 0.5 ? 2.4 : 2.2;
      audio.play(run.free > 0.5 ? 'tap' : 'clunk');
    },
    drag(id, dx, dy) {
      if (id === 'wheel') shove.v += (dx - dy) * (run.free > 0.5 ? 9 : 14);
    },
    hint: () => (still ? null : run.free ? 'The wheels turn now. Push one.' : 'Everything is jammed. Try a wheel, then the red lever.'),
    pull(f) {
      run.lift = f;
    },
    release() {
      if (!run.free) run.lift = 0;
    },
    start() {
      gsap.killTweensOf(run);
      run.lift = 1;
      kick = still ? 0 : 1;
      gsap.to(run, { free: 1, duration: still ? 0 : 0.22, ease: 'power4.in' });
      gsap.to(run, { speed: 1.5, duration: still ? 0 : 1.8, ease: 'power2.in' });
    },
    reset() {
      gsap.killTweensOf(run);
      Object.assign(run, { speed: 0, lift: 0, free: 0 });
      Object.assign(shove, { x: 0, v: 0 });
      flow.value = 0;
    },
    light(envMap) {
      scene.environment = envMap;
    },
  };
}
