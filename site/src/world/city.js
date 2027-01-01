import {
  BackSide,
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { audio } from './audio.js';
import { BUILDING_FRAGMENT, BUILDING_VERTEX, COMMON, DEPTH_ONLY_VERTEX, GROUND_FRAGMENT } from './city-glsl.js';
import { CROSSINGS, KIND, STAGES, TOWERS, planCity } from './city-plan.js';
import { createTraffic } from './traffic.js';
import { wind } from './wind.js';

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

// Real paper planes are small. Next to a true-size city this one is, too: the camera just gets very close.
const PAPER = 0.3;
const SHADOWS = 1; // camera layer: casts a shadow
const MIRRORED = 2; // camera layer: shows up in the wet street
const WORLD =
  'varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }';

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
  const camera = new PerspectiveCamera(52, 1, 0.04, 700);
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  const plan = planCity();
  const grain = new Uint8Array(256 * 256);
  for (let i = 0; i < grain.length; i++) grain[i] = random() * 256;
  const noiseMap = new DataTexture(grain, 256, 256, RedFormat);
  noiseMap.wrapS = noiseMap.wrapT = RepeatWrapping;
  noiseMap.magFilter = LinearFilter;
  noiseMap.minFilter = LinearMipmapLinearFilter;
  noiseMap.generateMipmaps = true;
  noiseMap.needsUpdate = true;
  const heightMap = new DataTexture(plan.heights, plan.N, plan.N, RedFormat);
  heightMap.magFilter = heightMap.minFilter = LinearFilter;
  heightMap.needsUpdate = true;
  const shadowTarget = new WebGLRenderTarget(2048, 2048, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  });
  const mirrorTarget = new WebGLRenderTarget(512, 320, { type: HalfFloatType });

  const shared = {
    mirror: { value: 0 }, // 1 while drawing the reflection: skip what nobody can make out there
    fine: { value: 1 }, // shafts of light; off when the graphics card is struggling
    noiseMap: { value: noiseMap },
    heightMap: { value: heightMap },
    shadowMap2: { value: shadowTarget.texture },
    shadowMatrix2: { value: new Matrix4() },
    keyDir: { value: v(0, 1, 0) },
    keyColor: { value: v(0, 0, 0) },
    d: { value: 0 }, // 0 the stopped night, 1 approved
    sun: { value: 0 }, // how far up the sun has come, driven by the scroll
    t: { value: 0 },
    ct: { value: 0 }, // the city's own clock: stands still until somebody approves
    wind: wind.u,
    signal: { value: v(0, 0, 0) },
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
      vertexShader: WORLD,
      fragmentShader: `${COMMON} varying vec3 w;
        float cloud(vec2 q){ return n1(q)*.5+n1(q*2.03+7.)*.26+n1(q*4.1+3.)*.14+n1(q*8.3+5.)*.07+n1(q*17.+1.)*.03; }
        void main(){ vec3 dir=normalize(w-cameraPosition); vec3 c=haze(dir); float up=max(dir.y,0.);
          vec2 q=dir.xz/(up+.13)*2.3+vec2(t*.012*d,40.); q+=(vec2(n1(q*.7),n1(q.yx*.7+9.))-.5)*1.3; float n=cloud(q), thick=cloud(q+sunDir.xz*.22+.05);
          float cover=smoothstep(.36,.66,n)*smoothstep(.0,.13,up); float edge=clamp((n-thick)*5.+.45,0.,1.);
          float s=max(0.,dot(dir,sunDir));
          // night: a low storm ceiling, lit from below by the city and from inside by the bolt
          vec3 storm=mix(vec3(.022,.022,.036),vec3(.085,.058,.055),exp(-up*3.2))*(.55+.9*edge);
          vec3 b=normalize(boltAt+vec3(0.,14.,0.)-cameraPosition); float near=max(0.,dot(dir,b));
          storm+=vec3(.50,.46,.86)*(pow(near,26.)*.62+pow(near,5.)*.10)*(.25+1.1*edge)*smoothstep(.2,.7,n);
          c=mix(c,storm,(1.-d)*mix(.55,1.,cover)*smoothstep(-.02,.1,dir.y));
          // morning: the same cloud, its edges on fire
          vec3 lit=mix(vec3(.46,.34,.40),vec3(1.7,.72,.30),pow(s,2.5)); vec3 body=mix(vec3(.24,.20,.31),vec3(.62,.32,.27),pow(s,3.));
          c=mix(c,mix(vec3(.13,.12,.21),mix(body,lit,edge),sun),cover*.74*d);
          float disc=smoothstep(.99962,.99985,s), above=smoothstep(-.012,.004,dir.y);
          c+=d*above*(vec3(9.,5.2,2.2)*disc+vec3(1.1,.52,.18)*pow(s,700.)+vec3(.42,.17,.05)*pow(s,34.)*sun);
          gl_FragColor=vec4(c,1.); }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = 1; // after the buildings: most of it is hidden
  sky.layers.enable(MIRRORED);
  scene.add(sky);

  // ---- buildings: every wall, ledge, lamp post and roof machine in a single draw call ----
  const block = new BoxGeometry(1, 1, 1);
  const { boxes, tanks } = plan;
  block.setAttribute('who', new InstancedBufferAttribute(new Float32Array(boxes.flatMap((b) => [b[6], b[7]])), 2));
  const surface = new ShaderMaterial({
    uniforms: shared,
    vertexShader: BUILDING_VERTEX,
    fragmentShader: BUILDING_FRAGMENT,
  });
  const m = new Matrix4();
  const buildings = new InstancedMesh(block, surface, boxes.length);
  boxes.forEach(([x, y, z, w, h, l], i) => buildings.setMatrixAt(i, m.makeScale(w, h, l).setPosition(x, y, z)));
  const drum = mergeGeometries([
    new CylinderGeometry(1, 1, 1, 18).toNonIndexed().translate(0, 0.5, 0),
    new CylinderGeometry(0.04, 1.08, 0.32, 18).toNonIndexed().translate(0, 1.16, 0),
  ]);
  drum.setAttribute('who', new InstancedBufferAttribute(new Float32Array(tanks.flatMap((k) => [k[5], KIND.TANK])), 2));
  const drums = new InstancedMesh(drum, surface, tanks.length);
  tanks.forEach(([x, y, z, r, h], i) => drums.setMatrixAt(i, m.makeScale(r, h, r).setPosition(x, y, z)));
  const silhouette = new InstancedMesh(
    block,
    new ShaderMaterial({
      colorWrite: false,
      vertexShader: DEPTH_ONLY_VERTEX,
      fragmentShader: 'void main(){ gl_FragColor=vec4(0.); }',
    }),
    boxes.length,
  );
  silhouette.instanceMatrix = buildings.instanceMatrix;
  silhouette.renderOrder = -1;
  silhouette.frustumCulled = false;
  silhouette.layers.enable(MIRRORED);
  scene.add(silhouette);
  for (const solid of [buildings, drums]) {
    solid.frustumCulled = false;
    solid.layers.enable(SHADOWS);
    solid.layers.enable(MIRRORED);
    scene.add(solid);
  }

  // ---- the street, wet ----
  const mirrorMatrix = { value: new Matrix4() };
  const ground = new Mesh(
    new PlaneGeometry(700, 700).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms: {
        ...shared,
        mirrorMap: { value: mirrorTarget.texture },
        mirrorMatrix,
      },
      vertexShader: WORLD,
      fragmentShader: GROUND_FRAGMENT,
    }),
  );
  scene.add(ground);

  // ---- traffic: caught mid-journey at night, moving once time does ----
  /** part: 0 paint, 1 glass, 2 headlight, 3 tail light, 4 tyre */
  const partOf = (geometry, part) => {
    const g = geometry;
    g.deleteAttribute('uv');
    g.setAttribute('part', new BufferAttribute(new Float32Array(g.attributes.position.count).fill(part), 1));
    return g;
  };
  /** A skin pulled over ribs: [z, half width, bottom, top, squareness]. */
  const loft = (ribs, part, around = 24) => {
    const points = [];
    const faces = [];
    for (const [z, half, low, high, square] of ribs)
      for (let i = 0; i < around; i++) {
        const a = (i / around) * Math.PI * 2;
        const round = (value) => Math.sign(value) * Math.abs(value) ** (2 / square);
        points.push(half * round(Math.cos(a)), (low + high) / 2 + ((high - low) / 2) * round(Math.sin(a)), z);
      }
    for (let r = 0; r < ribs.length - 1; r++)
      for (let i = 0; i < around; i++) {
        const a = r * around + i;
        const b = r * around + ((i + 1) % around);
        faces.push(a, b, a + around, b, b + around, a + around);
      }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    return partOf(g, part);
  };
  const lampBox = (x, z, part) => partOf(new BoxGeometry(0.11, 0.04, 0.02).translate(x, 0.222, z), part);
  const tyre = (x, z) =>
    partOf(new CylinderGeometry(0.095, 0.095, 0.066, 22).rotateZ(Math.PI / 2).translate(x, 0.095, z), 4);
  // nose towards -z
  const carShape = mergeGeometries([
    loft(
      [
        [-0.68, 0, 0.17, 0.18, 4],
        [-0.675, 0.2, 0.11, 0.225, 4],
        [-0.63, 0.255, 0.085, 0.262, 5],
        [-0.45, 0.272, 0.08, 0.292, 5],
        [-0.2, 0.278, 0.08, 0.31, 5],
        [0.2, 0.28, 0.08, 0.315, 5],
        [0.48, 0.272, 0.085, 0.312, 5],
        [0.63, 0.255, 0.1, 0.292, 5],
        [0.675, 0.21, 0.13, 0.25, 4],
        [0.68, 0, 0.18, 0.19, 4],
      ],
      0,
    ),
    loft(
      [
        [-0.3, 0.235, 0.27, 0.3, 4],
        [-0.22, 0.232, 0.27, 0.355, 4],
        [-0.08, 0.215, 0.27, 0.428, 3.4],
        [0.1, 0.21, 0.27, 0.444, 3.2],
        [0.28, 0.212, 0.27, 0.42, 3.4],
        [0.42, 0.22, 0.27, 0.35, 4],
        [0.5, 0.225, 0.27, 0.305, 4],
      ],
      1,
    ),
    loft(
      [
        [-0.09, 0.1, 0.424, 0.43, 3],
        [-0.06, 0.185, 0.418, 0.44, 3],
        [0.1, 0.19, 0.42, 0.457, 3],
        [0.25, 0.185, 0.408, 0.436, 3],
        [0.29, 0.1, 0.41, 0.42, 3],
      ],
      0,
    ),
    lampBox(-0.175, -0.663, 2),
    lampBox(0.175, -0.663, 2),
    lampBox(-0.175, 0.663, 3),
    lampBox(0.175, 0.663, 3),
    tyre(-0.25, -0.38),
    tyre(0.25, -0.38),
    tyre(-0.25, 0.38),
    tyre(0.25, 0.38),
    // mirrors, and a roof sign that only the taxis put up
    ...[-1, 1].map((s) => partOf(new BoxGeometry(0.05, 0.035, 0.03).translate(s * 0.292, 0.325, -0.2), 5)),
    partOf(new BoxGeometry(0.13, 0.05, 0.05).translate(0, 0.478, 0.1), 6),
  ]);
  const parked = [];
  for (const side of [-1, 1])
    for (let z = 58; z > -100; z -= 1.75)
      if (random() < 0.72 && !CROSSINGS.some((c) => Math.abs(c - z) < 5.4)) parked.push([side * 3.4 + (random() - 0.5) * 0.12, z, random()]);
  const traffic = createTraffic({ random, crossings: CROSSINGS, parked });
  const cars = new InstancedBufferGeometry();
  for (const name of ['position', 'normal', 'part']) cars.setAttribute(name, carShape.attributes[name]);
  const ride = new InstancedBufferAttribute(traffic.ride, 4).setUsage(DynamicDrawUsage);
  const move = new InstancedBufferAttribute(traffic.move, 4).setUsage(DynamicDrawUsage);
  cars.setIndex(carShape.index);
  cars.setAttribute('ride', ride);
  cars.setAttribute('move', move);
  cars.instanceCount = traffic.total;
  // ride: x, z, heading, who is driving. move: distance rolled, brake light, nose dive, engine on.
  const DRIVE = `attribute vec4 ride, move;
    vec3 face(vec3 p){ float c=cos(ride.z), s=sin(ride.z); return vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x); }
    vec3 drive(vec3 p){ return face(p)+vec3(ride.x,0.,ride.y); }`;
  const carMesh = new Mesh(
    cars,
    new ShaderMaterial({
      uniforms: shared,
      vertexShader: `${DRIVE} attribute float part; varying vec3 w,n,l; flat varying vec4 own; void main(){
        vec3 p=position; float who=ride.w; bool van=who>.90; l=p;
        if(part>3.5&&part<4.5){ // the wheels really turn
          float axle=p.z<0.?-.38:.38, a=move.x/.095, c=cos(a), s=sin(a); vec2 q=vec2(p.y-.095,p.z-axle); p.y=.095+c*q.x+s*q.y; p.z=axle+c*q.y-s*q.x; l=vec3(p.x,q); }
        else { if(van&&p.y>.27){ p.y=.27+(p.y-.27)*1.75; p.z=p.z>.1?mix(p.z,.63,.75):p.z*1.15; p.x*=1.08; }
          if(part>5.5&&!(who>.52&&who<.66)) p*=0.;
          p.y+=p.z*move.z; }
        w=drive(p); n=face(part>3.5&&part<4.5?vec3(sign(normal.x)*step(.5,abs(normal.x)),p.y-.095,p.z-(position.z<0.?-.38:.38))*vec3(1.,1.-step(.5,abs(normal.x)),1.-step(.5,abs(normal.x))):normal);
        own=vec4(part,who,move.y,move.w); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `${COMMON} varying vec3 w,n,l; flat varying vec4 own;
        float seam(float x, float wide){ float e=fwidth(x); return smoothstep(wide+e,wide-e,abs(x))*smoothstep(.030,.008,e); }
        void main(){ vec3 N=normalize(n), V=normalize(w-cameraPosition); float part=own.x, who=own.y, brake=own.z, on=own.w; if(dot(N,V)>0.&&part>3.5) N=N;
          float day=d*sun; bool taxi=who>.52&&who<.66;
          vec3 paint=who<.20?vec3(.018,.018,.022):who<.34?vec3(.16,.165,.17):who<.44?vec3(.045,.05,.062):who<.52?vec3(.34,.33,.31):taxi?vec3(.60,.33,.025):who<.74?vec3(.24,.020,.018):who<.84?vec3(.02,.05,.13):who<.90?vec3(.05,.10,.08):vec3(.36,.36,.35);
          vec3 c, R=reflect(V,N); float f=.05+.95*pow(1.-max(0.,dot(-V,N)),5.); vec3 here=lightOn(w,N);
          if(part>5.5) c=mix(vec3(.30,.25,.12)*here,vec3(3.4,2.2,.8),on*(1.-.8*day)*.7);
          else if(part>4.5) c=paint*.7*here+sheen(R)*f;
          else if(part>3.5){ // tyre, rim, five spokes, a bolt in the middle
            float r=length(l.yz), a=atan(l.y,l.z); float hub=smoothstep(.066,.062,r)*step(.5,abs(N.x)); float gap=smoothstep(.45,.62,abs(fract(a/6.2832*5.)-.5)*2.)*smoothstep(.058,.054,r)*smoothstep(.018,.024,r);
            vec3 alloy=vec3(.30,.31,.33)*here*1.2+sheen(R)*.35+glints(w,R,30.)*.5; c=mix(vec3(.013)*here*(1.+.6*step(.5,fract(a*9.))*step(abs(N.x),.5)),mix(alloy,vec3(.008),gap),hub); }
          else if(part>2.5) c=mix(vec3(.10,.01,.01)*(.3+here),vec3(.95,.045,.02)+vec3(5.4,.30,.12)*brake,on*(1.-.6*day)*max(.35,brake)+brake*day*.4);
          else if(part>1.5) c=mix(vec3(.30)*(.2+here)+sheen(R)*.3,vec3(5.2,4.6,3.6),on*(1.-.9*day));
          else {
            bool glass=part>.5; vec3 alb=glass?vec3(.010):paint; float dark=0.;
            if(glass) dark=max(seam(l.z-.10,.012),max(seam(l.z+.235-(l.y-.27)*.62,.012),seam(l.z-.44+(l.y-.27)*.55,.012)));
            else { float body=step(l.y,.300);
              dark=max(seam(l.z+.17,.0022),max(seam(l.z-.14,.0022),seam(l.z-.42,.0022)))*step(.12,l.y)*body*step(.5,abs(N.x));       // doors
              dark=max(dark,seam(l.y-.118,.005)*step(.5,abs(N.x))*.6);                                                                   // sill
              float arch=min(length(vec2(l.z-.38,l.y-.095)),length(vec2(l.z+.38,l.y-.095))); dark=max(dark,smoothstep(.121,.114,arch)*step(.35,abs(N.x)));
              float nose=smoothstep(-.640,-.655,l.z), tail=smoothstep(.640,.655,l.z);
              float grille=nose*smoothstep(.115,.108,abs(l.x))*smoothstep(.030,.026,abs(l.y-.172)); dark=max(dark,grille*(.55+.45*step(.5,fract(l.y*90.))));
              float plate=(nose+tail)*smoothstep(.062,.058,abs(l.x))*smoothstep(.016,.013,abs(l.y-.130)); alb=mix(alb,vec3(.55,.53,.46),plate);
              float handle=(smoothstep(.022,.018,abs(l.z-.085))+smoothstep(.022,.018,abs(l.z-.365)))*smoothstep(.006,.004,abs(l.y-.262))*step(.5,abs(N.x)); alb=mix(alb,vec3(.5),handle*.6); }
            // rain stands in beads on the wax until the sun has dried it
            float near=smoothstep(7.,1.5,length(w-cameraPosition))*(1.-day); vec2 q=l.xz*70.+l.y*40.; float bead=near>.01?step(.55,h1(floor(q)))*smoothstep(.42,.12,length(fract(q)-.5))*near:0.;
            c=alb*here*(1.-.88*dark)+sheen(R)*clamp(f*1.6+(glass?.12:.075),0.,1.)*(1.-.8*dark)+glints(w,normalize(R+vec3(bead*.3,0.,bead*.2)),glass?180.:70.)*(glass?1.1:.75)*(1.-dark)+bead*here*.05;
            c+=day*vec3(3.4,1.9,.85)*pow(max(0.,dot(R,sunDir)),180.)*(1.-dark);
            if(glass) c+=vec3(.05,.032,.018)*on*(1.-day)*smoothstep(.44,.27,l.y); }
          gl_FragColor=vec4(inAir(c,w),1.); }`,
    }),
  );
  // what the headlights throw on the road, and the glow around every lamp
  const quad = (extra, count) => {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [name, attribute] of Object.entries(extra)) g.setAttribute(name, attribute);
    g.instanceCount = count;
    return g;
  };
  const glowing = {
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  };
  const beams = new Mesh(
    quad({ ride, move }, traffic.total),
    new ShaderMaterial({
      ...glowing,
      side: DoubleSide,
      vertexShader: `${DRIVE} varying vec2 u; varying float a; varying vec3 w; void main(){ u=position.xy; a=move.w; w=drive(vec3(position.x*.62,.025,-.62-(position.y*.5+.5)*3.1)); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      fragmentShader: `uniform float d,sun; varying vec2 u; varying float a; varying vec3 w; void main(){ float y=u.y*.5+.5; float wide=mix(.35,1.,y);
        float c=smoothstep(1.,.1,abs(u.x)/wide)*smoothstep(0.,.12,y)*pow(max(0.,1.-y),1.6); gl_FragColor=vec4(vec3(.62,.54,.42)*c*a*(1.-d*sun)*exp(-length(w-cameraPosition)*.012),1.); }`,
    }),
  );
  const glows = new Mesh(
    quad(
      {
        where: new InstancedBufferAttribute(new Float32Array(plan.lamps.flat()), 3),
      },
      plan.lamps.length,
    ),
    new ShaderMaterial({
      ...glowing,
      vertexShader: `attribute vec3 where; varying vec2 u; varying float a; void main(){ u=position.xy; vec4 e=viewMatrix*vec4(where,1.); a=exp(e.z*.012); e.xy+=u*1.5; e.z+=.25; gl_Position=projectionMatrix*e; }`,
      fragmentShader: `uniform float d,sun; varying vec2 u; varying float a; void main(){ float r=length(u); if(r>1.) discard; float g=pow(1.-r,3.)*.34+exp(-r*r*90.)*.9; gl_FragColor=vec4(vec3(1.,.55,.22)*g*a*(1.-d*sun),1.); }`,
    }),
  );
  beams.renderOrder = glows.renderOrder = 2;

  // ---- street trees ----
  const tmpScale = v(1, 1, 1);
  // A trunk, a few boughs, and leaves in clumps; each card holds a spray of them.
  const leafy = [];
  const bark = (from, to, r0, r1) => {
    const dir = to.clone().sub(from);
    const g = new CylinderGeometry(r1, r0, dir.length(), 6, 1, true);
    g.translate(0, dir.length() / 2, 0)
      .applyQuaternion(new Quaternion().setFromUnitVectors(v(0, 1, 0), dir.normalize()))
      .translate(from.x, from.y, from.z);
    leafy.push(partOf(g, 1));
  };
  bark(v(0, 0, 0), v(0.03, 1.25, 0), 0.055, 0.04);
  const clumps = Array.from({ length: 11 }, (_, i) => {
    const a = i * 2.4;
    const up = i / 10;
    const reach = (0.25 + 0.35 * Math.sin(up * Math.PI)) * (0.8 + random() * 0.45);
    const c = v(Math.cos(a) * reach, 1.3 + up * 1.15, Math.sin(a) * reach);
    if (i < 9) bark(v(0.03, 0.95 + up * 0.5, 0), c, 0.026, 0.008);
    return c;
  });
  const middle = v(0, 1.75, 0);
  const spin = new Quaternion();
  for (const c of clumps)
    for (let i = 0; i < 26; i++) {
      const out = v(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      const p = out
        .clone()
        .multiplyScalar(0.34 * Math.cbrt(random()))
        .add(c);
      const g = new PlaneGeometry(0.24, 0.24);
      spin.setFromUnitVectors(v(0, 0, 1), v(random() - 0.5, random() - 0.3, random() - 0.5).normalize());
      g.applyQuaternion(spin).translate(p.x, p.y, p.z);
      // lit as part of the whole crown, not as a flat card
      const lean = p.clone().sub(c).multiplyScalar(1.6).add(p.clone().sub(middle)).normalize();
      for (let k = 0; k < 4; k++) g.attributes.normal.setXYZ(k, lean.x, lean.y, lean.z);
      const corner = Array.from(g.attributes.uv.array);
      const card = partOf(g, 0);
      card.userData.corner = corner;
      leafy.push(card);
    }
  const treeShape = mergeGeometries(leafy);
  treeShape.setAttribute(
    'corner',
    new BufferAttribute(
      new Float32Array(leafy.flatMap((g) => g.userData.corner ?? new Array(g.attributes.position.count * 2).fill(0.5))),
      2,
    ),
  );
  treeShape.setAttribute('who', new InstancedBufferAttribute(new Float32Array(plan.trees.map((k) => k[3])), 1));
  const trees = new InstancedMesh(
    treeShape,
    new ShaderMaterial({
      uniforms: shared,
      side: DoubleSide,
      vertexShader: `attribute float who, part; attribute vec2 corner; uniform float d, ct; uniform vec2 wind; varying vec3 w,n; varying vec2 u; flat varying float wood; void main(){
        vec4 q=instanceMatrix*vec4(position,1.); float sway=position.y*position.y*.010; q.xz+=vec2(.5,1.)*sway*(.6+wind.x)*sin(ct*1.3+who*6.)+(1.-part)*(.010+.020*wind.x)*sin(ct*vec2(3.7,4.9)+q.z*2.+who*9.+position.y*5.); w=q.xyz; n=mat3(instanceMatrix)*normal; u=corner; wood=part; gl_Position=projectionMatrix*viewMatrix*q; }`,
      fragmentShader: `${COMMON} varying vec3 w,n; varying vec2 u; flat varying float wood; void main(){
        vec3 N=normalize(n), alb=vec3(.055,.043,.034); float shade=1.;
        if(wood<.5){ vec2 q=u*3.+floor(w.xz*9.)*.37; vec2 f=fract(q)-.5; float a=h1(floor(q))*6.28; f=mat2(cos(a),sin(a),-sin(a),cos(a))*f; if(length(f*vec2(1.,2.1))>.46||length(u-.5)>.52) discard;
          alb=mix(vec3(.030,.044,.014),vec3(.115,.085,.022),h1(floor(q)+3.)*.7); shade=mix(.35,1.,smoothstep(1.1,2.5,w.y)); }
        vec3 back=wood<.5?.45*lightOn(w,-N):vec3(0.);
        gl_FragColor=vec4(inAir(alb*shade*(lightOn(w,N)+back)*1.35,w),1.); }`,
    }),
    plan.trees.length,
  );
  plan.trees.forEach(([x, z, r, turn], i) =>
    trees.setMatrixAt(
      i,
      m
        .makeRotationY(turn * 6.28)
        .scale(tmpScale.setScalar(r * 1.05))
        .setPosition(x, 0, z),
    ),
  );
  trees.layers.enable(MIRRORED);
  carMesh.layers.enable(MIRRORED);
  glows.layers.enable(MIRRORED);
  for (const mesh of [carMesh, beams, glows, trees]) {
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // ---- the five signs ----
  const RED = new Color(2.5, 0.05, 0.02);
  const GREEN = new Color(0.03, 1.15, 0.27);
  const GREEN_DAY = new Color(0.005, 0.36, 0.11);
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
    mesh.layers.enable(MIRRORED);
    scene.add(mesh);
    return { mesh, material, on: 0 };
  });

  // ---- lightning that never finished ----
  const strokes = [];
  function fork(from, to, width, depth) {
    const steps = 7 + depth * 8;
    let a = from.clone();
    for (let i = 1; i <= steps; i++) {
      const b = from.clone().lerp(to, i / steps);
      const loose = i < steps ? from.distanceTo(to) * 0.036 : 0;
      b.x += (random() - 0.5) * 2 * loose;
      b.y += (random() - 0.5) * loose;
      b.z += (random() - 0.5) * 2 * loose;
      strokes.push([a, b, width * (1 - 0.45 * (i / steps))]);
      if (depth > 0 && i > 2 && i < steps * 0.62 && random() > 0.66)
        fork(
          b,
          b.clone().add(v((random() - 0.5) * 26, -3 - random() * 6, (random() - 0.5) * 14)),
          width * 0.42,
          depth - 1,
        );
      a = b;
    }
  }
  fork(v(30, 52, -30), v(2, 11, -2), 0.17, 2);
  const bolt = new InstancedMesh(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: new Color(7, 6.8, 10) }),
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
  bolt.layers.enable(MIRRORED);
  scene.add(bolt);

  const touch = { aim: { value: v(0, 0, -1) }, brush: { value: 0 }, burst: { value: new Vector4(0, 0, 0, 9) } };
  // ---- rain, hanging: each drop is a lens, and holds the whole street upside down ----
  const DROPS = 3200;
  const where = new Float32Array(DROPS * 4);
  for (let i = 0; i < where.length; i++) where[i] = random();
  const rain = new Mesh(
    quad({ where: new InstancedBufferAttribute(where, 4) }, DROPS),
    new ShaderMaterial({
      uniforms: { ...shared, mirrorMap: { value: mirrorTarget.texture }, ...touch },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 where; uniform float d, brush; uniform vec3 aim; uniform vec4 burst; varying vec2 u; varying float a, soft; varying vec3 w;
        void main(){ vec3 size=vec3(9.,6.5,9.); vec3 p=where.xyz*size; p.y-=d*24.; vec3 q=cameraPosition+mod(p-cameraPosition,size)-size*.5;
          // a hand moves through it: the drops part around the line of sight, and a click sends a ring out
          vec3 to=q-cameraPosition; float deep=dot(to,aim); vec3 off=to-aim*deep; float l=max(length(off),.02), hole=.13+.12*deep; q+=off/l*hole*exp(-l*l/(hole*hole))*brush*step(0.,deep)*1.5;
          vec3 from=q-burst.xyz; float s=length(from), wave=exp(-pow((s-burst.w*7.)*1.7,2.))*exp(-burst.w*1.5); q+=from/max(s,.05)*wave*.42;
          vec4 e=viewMatrix*vec4(q,1.); float r=mix(.0055,.021,where.w*where.w*where.w); u=position.xy; w=q;
          // too close to focus on: wide, thin and faint
          soft=smoothstep(.75,.2,-e.z); r*=1.+soft*1.6;
          a=(1.-d)*smoothstep(.10,.3,-e.z)*smoothstep(4.5,2.6,length(q-cameraPosition))*mix(1.,.4,soft); e.xy+=position.xy*vec2(1.,1.12+5.*d)*r; gl_Position=projectionMatrix*e; }`,
      fragmentShader: `${COMMON} uniform sampler2D mirrorMap; varying vec2 u; varying float a, soft; varying vec3 w;
        void main(){ float r=length(u); if(r>1.) discard; vec3 dir=normalize(w-cameraPosition); float z=sqrt(1.-r*r);
          vec2 bend=u*(.18+.30*r*r); vec3 c=texture2D(mirrorMap,clamp(vec2(.5-bend.x,.52+bend.y),.02,.98)).rgb*1.15;
          vec3 N=vec3(u,z); float rim=pow(1.-z,2.2);
          c*=mix(1.,.35,smoothstep(.55,.92,r)); c+=haze(normalize(dir+vec3(0.,u.y*1.4,0.)))*(.25+1.3*rim);
          vec3 b=normalize((viewMatrix*vec4(boltAt+vec3(0.,18.,0.)-w,0.)).xyz); c+=vec3(1.5,1.45,2.2)*pow(max(0.,dot(N,normalize(b+vec3(0.,0.,1.)))),70.)*1.4;
          vec3 k=normalize((viewMatrix*vec4(beacon-w,0.)).xyz); c+=vec3(1.5,.12,.06)*rim*max(0.,dot(N,k))*exp(-distance(beacon,w)*.02);
          c+=SODIUM*.35*rim*max(0.,-u.y);
          gl_FragColor=vec4(c,a*smoothstep(1.,mix(.84,.2,soft),r)*mix(.45,.95,smoothstep(.2,.9,r)+.3)); }`,
    }),
  );
  rain.frustumCulled = false;
  rain.renderOrder = 3;
  scene.add(rain);

  // ---- leaves the wind has taken off the trees: held in mid-air at night, away down the avenue in the morning ----
  const LEAVES = 260;
  const loose = new Float32Array(LEAVES * 4);
  for (let i = 0; i < loose.length; i++) loose[i] = random();
  const leaves = new Mesh(
    quad({ where: new InstancedBufferAttribute(loose, 4) }, LEAVES),
    new ShaderMaterial({
      uniforms: { ...shared, drift: { value: 0 } },
      side: DoubleSide,
      vertexShader: `attribute vec4 where; uniform float ct, drift; varying vec2 u; varying vec3 w,n; flat varying float who; void main(){ u=position.xy; who=where.w;
        vec3 size=vec3(15.,11.,24.); vec3 p=where.xyz*size; float own=.7+.6*where.w; p+=vec3(sin(ct*.7+where.x*40.)*.8+drift*.35*own,-ct*.42*own+sin(ct*1.1+where.z*30.)*.35,-drift*1.5*own);
        vec3 c=vec3(cameraPosition.x,0.,cameraPosition.z)+mod(p-vec3(cameraPosition.x,cameraPosition.y,cameraPosition.z),size)-size*.5; c.y=cameraPosition.y+mod(p.y-cameraPosition.y,size.y)-size.y*.5;
        float a=where.x*30.+ct*(1.6+where.y*2.4), b=where.z*30.+ct*(1.1+where.x*2.); mat3 A=mat3(cos(a),0.,-sin(a),0.,1.,0.,sin(a),0.,cos(a)), B=mat3(1.,0.,0.,0.,cos(b),sin(b),0.,-sin(b),cos(b)); mat3 M=A*B;
        vec3 q=vec3(position.xy*vec2(.021,.032),position.x*position.x*.012)*(.7+.7*where.w); n=M*vec3(0.,0.,1.); w=c+M*q; float gone=step(.02,w.y)*smoothstep(.3,.7,length(c-cameraPosition)); gl_Position=projectionMatrix*viewMatrix*vec4(mix(c,w,gone),1.); }`,
      fragmentShader: `${COMMON} varying vec2 u; varying vec3 w,n; flat varying float who; void main(){ float e=abs(u.x)-(1.-u.y*u.y)*(.62+.2*u.y); if(e>0.) discard;
        vec3 N=normalize(n); if(dot(N,cameraPosition-w)<0.) N=-N; vec3 alb=mix(vec3(.16,.085,.018),vec3(.20,.035,.012),smoothstep(.3,.8,who)); alb*=1.-.4*smoothstep(.07,.0,abs(u.x));
        vec3 back=lightOn(w,-N); gl_FragColor=vec4(inAir(alb*(lightOn(w,N)+.7*back)*1.7,w),1.); }`,
    }),
  );
  leaves.frustumCulled = false;
  scene.add(leaves);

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
      fragmentShader: `${COMMON} uniform sampler2D map; varying vec2 u; varying vec3 n,w;
        void main(){ vec3 e=normalize(cameraPosition-w); vec3 q=normalize(n); if(dot(q,e)<0.) q=-q; vec3 tex=texture2D(map,u).rgb; tex*=.93+.12*n1(u*190.); tex*=1.-.22*smoothstep(.035,.0,abs(u.x-.5)-.03);
          vec3 light=mix(vec3(.30,.30,.42),mix(vec3(.50,.47,.60),vec3(.62,.56,.60),sun),d)*(.72+.28*q.y)+SODIUM*.30*max(0.,-q.y)*(1.-d*sun);
          light+=d*vec3(1.7,.95,.5)*sun*(max(0.,dot(q,sunDir))+.55*max(0.,-dot(q,sunDir)));
          light+=(1.-d)*(vec3(.95,.85,1.5)*max(0.,dot(q,normalize(boltAt-w)))+vec3(.9,.13,.08)*max(0.,dot(q,normalize(beacon-w)))+vec3(.35,.12,.10)*max(0.,-dot(q,normalize(beacon-w))));
          gl_FragColor=vec4(tex*light,1.); }`,
    }),
  );
  plane.scale.setScalar(PAPER);
  plane.layers.enable(MIRRORED);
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
      fragmentShader: `${COMMON} varying vec3 w; void main(){ gl_FragColor=vec4(inAir(vec3(.05,.035,.05),w),1.); }`,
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
      v(-3, 13.5, -44),
      v(0.6, 19, -51),
      v(0.2, 25, -54.2),
      v(-0.35, 28.3, -55.4),
    ],
    false,
    'centripetal',
  );
  route.arcLengthDivisions = 400;
  const LENGTH = route.getLength();
  const day = new Color();
  const at = v(0, 0, 0);
  const ahead = v(0, 0, 0);
  const eye = v(0, 0, 0);
  const look = v(0, 0, 0);
  const tmp = v(0, 0, 0);
  const night = { e: v(0, 0, 0), l: v(0, 0, 0) };
  const upright = v(0, 1, 0);
  // The way in, measured from where the plane hangs: along the wet street between the stopped cars, then up.
  const crane = new CatmullRomCurve3([
    v(-1.3, -14.1, 21),
    v(-1.3, -13.9, 11.5),
    v(-1.1, -10, 5.6),
    v(-0.35, -2.4, 2.6),
    v(0, 0.2, 1.45),
  ]);
  let passed = 0;

  // ---- before each picture: the shadow map, and the street's mirror image ----
  const MOON = v(-0.55, 0.66, 0.44).normalize();
  const shadowEye = new OrthographicCamera(-64, 64, 64, -64, 1, 330);
  shadowEye.layers.set(SHADOWS);
  const depth = new ShaderMaterial({
    side: DoubleSide,
    vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader:
      'void main(){ vec4 e=fract(gl_FragCoord.z*vec4(1.,255.,65025.,16581375.)); gl_FragColor=e-e.yzww*vec4(1./255.,1./255.,1./255.,0.); }',
  });
  const mirrorEye = new PerspectiveCamera();
  mirrorEye.layers.set(MIRRORED);
  const HALF = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const lastKey = v(0, 0, 0);
  let lastCentre = null;
  let coarse = false; // a graphics card that is struggling gets a smaller mirror and no shafts of light
  let busy = false;
  const white = new Color(1, 1, 1);
  const oldClear = new Color();
  scene.onBeforeRender = (renderer, _, camera2) => {
    if (busy || camera2 !== camera) return;
    busy = true;
    const target = renderer.getRenderTarget();
    const centre = Math.round((camera.position.z - 42) / 12) * 12;
    if (lastCentre !== centre || lastKey.dot(shared.keyDir.value) < 0.999999) {
      lastCentre = centre;
      lastKey.copy(shared.keyDir.value);
      tmp.set(0, 8, centre);
      shadowEye.position.copy(lastKey).multiplyScalar(165).add(tmp);
      shadowEye.lookAt(tmp);
      renderer.getClearColor(oldClear);
      const alpha = renderer.getClearAlpha();
      renderer.setClearColor(white, 1);
      renderer.setRenderTarget(shadowTarget);
      scene.overrideMaterial = depth;
      renderer.render(scene, shadowEye);
      scene.overrideMaterial = null;
      renderer.setClearColor(oldClear, alpha);
      shared.shadowMatrix2.value.copy(HALF).multiply(shadowEye.projectionMatrix).multiply(shadowEye.matrixWorldInverse);
    }
    if (target) {
      const scale = coarse ? 0.3 : 0.5;
      const mw = Math.max(64, Math.round(target.width * scale));
      const mh = Math.max(64, Math.round(target.height * scale));
      if (mirrorTarget.width !== mw || mirrorTarget.height !== mh) mirrorTarget.setSize(mw, mh);
    }
    mirrorEye.position.copy(camera.position);
    mirrorEye.position.y *= -1;
    mirrorEye.up.copy(camera.up);
    mirrorEye.up.y *= -1;
    mirrorEye.lookAt(tmp.set(look.x, -look.y, look.z));
    mirrorEye.projectionMatrix.copy(camera.projectionMatrix);
    mirrorEye.projectionMatrix.elements[8] *= -1; // seen in a mirror, left is right
    mirrorEye.projectionMatrixInverse.copy(mirrorEye.projectionMatrix).invert();
    shared.mirror.value = 1;
    trees.visible = carMesh.visible = drums.visible = !coarse;
    renderer.setRenderTarget(mirrorTarget);
    renderer.render(scene, mirrorEye);
    shared.mirror.value = 0;
    trees.visible = carMesh.visible = drums.visible = true;
    mirrorMatrix.value.copy(HALF).multiply(mirrorEye.projectionMatrix).multiply(mirrorEye.matrixWorldInverse);
    renderer.setRenderTarget(target);
    busy = false;
  };

  const aimed = v(0, 0, -1);
  const steer = { x: 0, y: 0, roll: 0 };
  let lastPointer = null;
  let flare = 0;
  function frame(time, dt, w, h, p, pointer, dawn, level = 0) {
    const aspect = w / h;
    const phone = w < 760;
    if (still) p = 0.82;
    coarse = level > 2;
    shared.fine.value = coarse ? 0 : 1;
    const k = state.k < 0 ? 4 : state.k;
    const tower = TOWERS[k];
    const clock = still ? 3 : time % 1000;
    const d = smoothstep(dawn, 0, 1);
    shared.d.value = d;
    shared.t.value = clock;
    const runs = still || state.paused ? 0 : dt * smoothstep(d, 0.1, 0.9);
    if (runs > 0) {
      shared.ct.value = (shared.ct.value + runs) % 4000;
      leaves.material.uniforms.drift.value = (leaves.material.uniforms.drift.value + runs * (0.4 + 2.2 * wind.u.value.x)) % 4000;
      traffic.advance(runs);
      ride.needsUpdate = move.needsUpdate = true;
    }
    shared.signal.value.fromArray(traffic.signal);
    // the hand in the rain: as strong as the pointer is quick
    const speed = lastPointer ? Math.hypot(pointer.x - lastPointer.x, pointer.y - lastPointer.y) / Math.max(dt, 0.008) : 0;
    lastPointer = { x: pointer.x, y: pointer.y };
    touch.brush.value += (Math.min(1, 0.35 + speed * 0.9) * (state.hasPointer && !still ? 1 : 0) - touch.brush.value) * (1 - Math.exp(-(speed > 0.3 ? 9 : 1.2) * dt));
    touch.aim.value.lerp(aimed.set(state.tx ?? 0, -(state.ty ?? 0), 0.5).unproject(camera).sub(camera.position).normalize(), 1 - Math.exp(-10 * dt)).normalize();
    touch.burst.value.w = Math.min(9, touch.burst.value.w + dt);
    flare *= Math.exp(-3.2 * dt);
    const sun = (shared.sun.value = smoothstep(p, 0.22, 0.72));
    shared.sunDir.value.set(0.17, lerp(-0.07, 0.105, smoothstep(p, 0.36, 0.86)), -1).normalize();
    shared.beacon.value.copy(tower).add(tmp.set(0, 3, 4));
    shared.boltAt.value.copy(tower).add(tmp.set(3, 15, -6));
    if (d < 0.5) {
      shared.keyDir.value.copy(MOON);
      shared.keyColor.value.set(0.2, 0.235, 0.4).multiplyScalar(1 - d * 2);
    } else {
      const { x, y, z } = shared.sunDir.value;
      shared.keyDir.value.set(x, Math.max(y, 0.035), z).normalize();
      shared.keyColor.value.set(3.3, 1.55, 0.66).multiplyScalar((d * 2 - 1) * sun * smoothstep(y, 0.005, 0.06));
    }
    bolt.position.copy(tower);
    bolt.visible = rain.visible = d < 0.98;
    bolt.scale.setScalar(Math.max(0.001, 1 - d));
    bolt.material.color.setRGB(7, 6.8, 10).multiplyScalar(1 + 1.6 * flare);
    shared.keyColor.value.addScalar(0.55 * flare * (1 - d));
    birds.visible = d > 0.6;

    // --- not approved: the plane has stopped just short of the tower that failed
    const stop = tmp.set(tower.x * 0.16, 15, tower.z + 31);
    const arrive = smoothstep(p, 0.1, 0.4);
    const walk = smoothstep(p, 0.36, 0.72);
    const angle = walk * Math.PI * 2 - 0.12 * walk;
    const settle = smoothstep(p, 0.62, 0.8);
    const radius = lerp(lerp(1.45, phone ? 1.4 : 0.95, Math.sin(walk * Math.PI)), phone ? 2.1 : 1.5, settle);
    night.e
      .set(
        Math.sin(angle) * radius,
        lerp(0.2 + Math.sin(walk * Math.PI) * 0.22, -0.42, settle),
        Math.cos(angle) * radius,
      )
      .add(stop);
    night.l.copy(stop);
    if (arrive < 1) {
      crane.getPoint(arrive, night.e).add(stop);
      const lift = smoothstep(arrive, 0.35, 1);
      night.l.lerp(look.set(tower.x * 0.25, stop.y - 8.5, stop.z - 26), 1 - lift);
    }
    night.l.y += 0.62 * settle;
    night.l.x = lerp(night.l.x, tower.x * 0.5, settle * 0.16);
    night.l.z -= 1.3 * settle;

    // --- approved: it flies, and we fly with it
    const u = clamp(
      p < 0.66 ? lerp(0.1, 0.94, (p - CITY.enter) / (0.66 - CITY.enter)) : lerp(0.94, 1, (p - 0.66) / 0.18),
      0,
      1,
    );
    route.getPointAt(u, at);
    route.getPointAt(Math.min(1, u + 0.02), ahead);
    if (u > 0.98) ahead.copy(at).add(route.getTangentAt(1, look));
    const lateral = clamp((ahead.x - at.x) * 0.55, -0.9, 0.9);
    const bob = still ? 0 : Math.sin(clock * 1.7) * 0.035;
    const woken = at.z - 70 * smoothstep(p, 0.5, 0.75);
    shared.front.value = lerp(60, woken, d);

    plane.position.copy(stop).lerp(at, d);
    plane.position.y += bob * d;
    // comes in over your shoulder
    const join = (1 - smoothstep(p, 0.1, 0.2)) * d;
    // once it flies, you fly it
    const sx = state.hasPointer && !still ? pointer.x * 0.62 : 0;
    const sy = state.hasPointer && !still ? -pointer.y * 0.3 : 0;
    const ease = 1 - Math.exp(-3.4 * dt);
    steer.roll += ((sx - steer.x) * 1.5 - steer.roll) * (1 - Math.exp(-6 * dt));
    steer.x += (sx - steer.x) * ease;
    steer.y += (sy - steer.y) * ease;
    plane.position.x += steer.x * d;
    plane.position.y += (steer.y + 0.05 * wind.u.value.x * Math.sin(wind.u.value.y * 3)) * d;
    plane.position.x += 0.75 * join;
    plane.position.z += 1.5 * join;
    look.copy(ahead).sub(at).normalize();
    plane.up.copy(upright);
    // a Mesh looks down +z, the paper's nose is at -z
    plane.lookAt(ahead.copy(plane.position).sub(look.lerp(tmp.set(0.12 - 1.1 * settle, 0.16 + 0.42 * settle, -1).normalize(), 1 - d)));
    plane.rotateZ(lerp(-0.42 - 0.5 * settle, -lateral * 1.1 - steer.roll + (still ? 0 : Math.sin(clock * 1.1) * (0.04 + 0.07 * wind.u.value.x)), d));

    if (d > 0) {
      const high = smoothstep(p, 0.56, 0.76);
      route.getPointAt(Math.max(0, u - 1.75 / LENGTH), eye);
      eye.y += 0.42;
      route.getPointAt(Math.min(1, u + 1.3 / LENGTH), look);
      eye.lerp(tmp.set(-1, 27, phone ? -50.2 : -51), high);
      look.lerp(tmp.set(phone ? 5 : 10, 31, -112), high);
    }
    eye.lerpVectors(night.e, eye, d);
    look.lerpVectors(night.l, look, d);
    if (!still && state.hasPointer) {
      eye.x += pointer.x * 0.1;
      eye.y -= pointer.y * 0.06;
    }

    // --- the signs tell the state of the pipeline
    let green = 0;
    signs.forEach((sign, i) => {
      const flown = smoothstep(woken, TOWERS[i].z + 46, TOWERS[i].z + 60);
      const reached = lerp(i < k ? 1 : 0, 1 - flown, d);
      if (reached > 0.5) green++;
      sign.material.color.copy(DARK).lerp(day.copy(GREEN).lerp(GREEN_DAY, sun * d), reached);
      if (i === k) sign.material.color.lerp(RED, (1 - d) * 1);
    });
    if (d > 0.9 && green > passed && !still) audio.play(green === 5 ? 'cheer' : 'ping');
    passed = green;

    camera.position.copy(eye);
    const roll = lateral * 0.2 * d * (1 - smoothstep(p, 0.56, 0.7)) + (1 - d) * Math.sin(walk * Math.PI) * 0.16;
    camera.up.set(roll, 1, 0).normalize();
    camera.lookAt(look);
    camera.fov =
      lerp(phone ? 66 : 54, phone ? 62 : 48, smoothstep(p, 0.6, 0.8)) + 8 * Math.sin(arrive * Math.PI) * (1 - d);
    camera.aspect = aspect;
    const titled = smoothstep(p, 0.6, 0.76);
    camera.setViewOffset(w, h, phone ? 0 : -0.13 * w * titled, (phone ? 0.12 : 0.05) * h * titled, w, h);
    camera.updateProjectionMatrix();
    const close = Math.sin(walk * Math.PI) * (1 - settle) * (1 - d);
    return {
      scene,
      camera,
      bloom: lerp(0.5, 0.42, d),
      focus: still ? 0 : 0.2 * close,
      focusAt: camera.position.distanceTo(plane.position),
      look: ['city', 'dawnCity', d * sun],
    };
  }

  return {
    scene,
    camera,
    frame,
    write,
    pick: () => ({ id: 'air' }),
    /** Night: a ring through the hanging rain, and the frozen bolt flares. Morning: a gust. */
    act() {
      if (still) return;
      touch.burst.value.set(0, 0, 0, 0.02);
      const at = eye.copy(camera.position).addScaledVector(touch.aim.value, 1.6);
      Object.assign(touch.burst.value, { x: at.x, y: at.y, z: at.z });
      if (state.dawn < 0.5) {
        flare = 1;
        audio.play('thunder');
      } else {
        wind.blow(1.3);
        steer.roll += 0.5;
        audio.play('whoosh');
      }
    },
    hint: () => (still ? null : state.dawn < 0.5 ? 'Brush the rain aside. Click to send a ring through it.' : 'Steer the plane. Click for a gust of wind.'),
  };
}
