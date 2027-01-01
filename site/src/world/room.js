import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ClampToEdgeWrapping,
  Color,
  DepthTexture,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import gsap from 'gsap';
import { audio } from './audio.js';
import { createBoard } from './board.js';
import { createGrade } from './grade.js';
import { PANE, createPane } from './pane.js';
import { cutOut } from './props/cut.js';
import { CUTS, createProps } from './props/index.js';
import { wind } from './wind.js';

var vec = (r = 0, e = 0, t = 0) => new Vector3(r, e, t),
  rad = MathUtils.degToRad,
  { lerp: lerp, clamp: clamp, smoothstep: smoothstep, damp: AA } = MathUtils,
  mp = [
    {
      p: vec(8.3, 5, 3.9),
      t: vec(1.75, 0.8, -2.3),
      fov: 27,
      h: 38,
      tilt: 0.45,
    },
    {
      p: vec(2.1, 1.45, -1.45),
      t: vec(1.92, 1.05, -3.35),
      fov: 30,
      h: 30,
      tilt: 0,
    },
    {
      p: vec(2.35, 1.55, -2.35),
      t: vec(0, 1.5, -2.45),
      fov: 31,
      h: 36,
      tilt: 0,
    },
    {
      p: vec(2.75, 1.55, -0.9),
      t: vec(3.5, 0.75, -3.2),
      fov: 33,
      h: 26,
      tilt: 0,
    },
    {
      p: vec(1.55, 1.5, -0.95),
      t: vec(0.06, 1.36, -1.46),
      fov: 30,
      h: 28,
      tilt: 0,
    },
    {
      p: vec(7.6, 4.3, 3.2),
      t: vec(1.8, 0.8, -2.3),
      fov: 29,
      h: 43,
      tilt: 0.35,
    },
  ],
  LOG_LINES = [
    '$ deploy --env staging',
    '[cache] restoring layers ...',
    '[warn] peer dependency notice',
    '[build] 214 modules transformed',
    '[test] suite checkout passed',
    '[push] image uploaded',
    '[k8s] applying manifest',
    '[warn] readiness probe slow',
    '[k8s] waiting for rollout (1/3)',
    '[warn] retrying pull (2/3)',
    '[k8s] pod api-7f9 restarting',
  ],
  DEFAULT_LOG = 'Deployment failed: Pod terminated with OOMKilled due to memory limits.';
/*
 * Parallax occlusion mapping for the clue wall: march the view ray into the cork's own height field so crumbs hide
 * what is behind them when the camera skims past. The wall faces +x and its texture runs 1.25 repeats per metre.
 */
const CORK_DEPTH = '.011';
const reliefCork = (shader) =>
  `#define CORK\nfloat corkHeight=1.;\n${shader}`
    .replace(
      '#include <map_fragment>',
      `vec2 corkUv=vMapUv; {
  vec3 ray=cameraPosition-vW; float near=1.-smoothstep(.5,2.2,length(ray));
  if(near>0.&&vNormalMapUv.x==vNormalMapUv.x&&ray.x>.001){
    vec2 dx=dFdx(vMapUv), dy=dFdy(vMapUv);
    vec2 travel=vec2(ray.z,ray.y)/max(ray.x,length(ray)*.22)*${CORK_DEPTH}*1.25*near;
    float depth=0., was=0., h=1., before=1.;
    for(int i=0;i<14;i++){ before=h; was=depth; h=dot(textureGrad(map,vMapUv+travel*depth,dx,dy).rgb,vec3(.5,.9,.2)); if(1.-h<=depth) break; depth+=1./14.; }
    float over=depth-(1.-h), under=(1.-before)-was; depth=mix(was,depth,clamp(under/max(under+over,1e-4),0.,1.));
    corkUv+=travel*depth; } }
  corkHeight=dot(texture2D(map,corkUv).rgb,vec3(.5,.9,.2));
${ShaderChunk.map_fragment.replace('vMapUv', 'corkUv')}`,
    )
    .replace('#include <roughnessmap_fragment>', ShaderChunk.roughnessmap_fragment.replace('vRoughnessMapUv', 'corkUv'))
    .replace('#include <normal_fragment_maps>', ShaderChunk.normal_fragment_maps.replaceAll('vNormalMapUv', 'corkUv'));

export async function createRoom(canvas, state, data, ext) {
  let still = state.still,
    small = Math.min(innerWidth, innerHeight) < 700,
    renderer = new WebGLRenderer({
      canvas: canvas,
      antialias: !1,
      powerPreference: 'high-performance',
    }),
    pixelRatio = Math.min(devicePixelRatio, small ? 1.5 : 1.75);
  // Reading shader logs forces the browser to finish each program on the spot; only worth it while developing.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  (renderer.setPixelRatio(pixelRatio), (renderer.toneMapping = ACESFilmicToneMapping));
  let scene = new Scene();
  ((scene.background = new Color(722693)),
    (renderer.shadowMap.enabled = !0),
    (renderer.shadowMap.type = PCFSoftShadowMap));
  let pmrem = new PMREMGenerator(renderer),
    camera = new PerspectiveCamera(27, 1, 0.05, 60),
    loader = new TextureLoader(),
    maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    loadTexture = async (N, Q = !0) => {
      let ee = await loader.loadAsync(N);
      return (
        (ee.flipY = !1),
        Q && (ee.colorSpace = SRGBColorSpace),
        (ee.wrapS = ee.wrapT = RepeatWrapping),
        (ee.anisotropy = maxAniso),
        ee
      );
    },
    textures = {};
  let [nightMap, dawnMap, gltf] = await Promise.all([
    loadTexture(data.night),
    loadTexture(data.dawn),
    new GLTFLoader().loadAsync(data.glb),
    ...Object.entries(data.tex).map(async ([N, Q]) => (textures[N] = await loadTexture(Q))),
  ]);
  for (let N of [nightMap, dawnMap]) ((N.channel = 1), (N.wrapS = N.wrapT = ClampToEdgeWrapping), (N.anisotropy = 1));
  let nodes = {};
  (gltf.scene.traverse((N) => {
    N.name && (nodes[N.name] = N);
  }),
    scene.add(gltf.scene),
    gltf.scene.updateMatrixWorld(!0));
  let uAlarm = {
      value: 0,
    },
    uDawn = {
      value: 0,
    },
    // How strongly the one moving, shadow-casting lamp lights the baked room.
    uPool = { value: 0 },
    uOff = { value: 0 }, // the desk lamp is out
    lampWanted = true,
    uTime = { value: 0 },
    uFlash = { value: 0 }, // lightning, 0..1
    uLampPos = {
      value: vec(),
    },
    bakedMats = [],
    dynMats = [],
    matProps = {
      floor: [0.36, 1.3],
      timber: [0.34, 0.6],
      plaster: [0.88, 0.9],
      fabric: [0.93, 1.1],
      cork: [0.95, 0.8],
      steel: [0.36, 0.35, 0.18],
      rug: [1, 1.3],
      leaf: [0.42, 0.8],
      black: [0.3],
      dark: [0.38, 0, 0.1],
      grey: [0.32, 0, 0.45],
      cream: [0.46],
      white: [0.22],
      paper: [0.84],
      red: [0.3],
      orange: [0.22],
      amber: [0.2],
      teal: [0.32],
      blue: [0.7],
      green: [0.55],
      brass: [0.27, 0, 0.7],
      terracotta: [0.8],
      soil: [1],
    },
    normalMaps = {},
    roughMaps = {};
  for (let [N, Q] of Object.entries(textures)) {
    let ee = Math.min(N === 'cork' ? 1024 : 512, Q.image.width), // the camera skims the cork, so it keeps every crumb
      Se = Math.round((ee * Q.image.height) / Q.image.width),
      Ke = document.createElement('canvas');
    ((Ke.width = ee), (Ke.height = Se));
    let yt = Ke.getContext('2d', {
      willReadFrequently: !0,
    });
    yt.drawImage(Q.image, 0, 0, ee, Se);
    let Pt = yt.getImageData(0, 0, ee, Se).data,
      on = new Float32Array(ee * Se),
      an = 0;
    for (let Ee = 0; Ee < on.length; Ee++)
      ((on[Ee] = (Pt[Ee * 4] * 0.3 + Pt[Ee * 4 + 1] * 0.6 + Pt[Ee * 4 + 2] * 0.1) / 255), (an += on[Ee]));
    an /= on.length;
    let ln = new ImageData(ee, Se),
      Nn = new ImageData(ee, Se),
      gi = (Ee, rt) => on[((rt + Se) % Se) * ee + ((Ee + ee) % ee)],
      Ri = (matProps[N][1] || 0) * 3.2;
    for (let Ee = 0; Ee < Se; Ee++)
      for (let rt = 0; rt < ee; rt++) {
        let dt = (Ee * ee + rt) * 4,
          Hs = (gi(rt - 1, Ee) - gi(rt + 1, Ee)) * Ri,
          Ll = (gi(rt, Ee - 1) - gi(rt, Ee + 1)) * Ri,
          _r = Math.hypot(Hs, Ll, 1);
        ((ln.data[dt] = ((Hs / _r) * 0.5 + 0.5) * 255),
          (ln.data[dt + 1] = ((Ll / _r) * 0.5 + 0.5) * 255),
          (ln.data[dt + 2] = ((1 / _r) * 0.5 + 0.5) * 255),
          (ln.data[dt + 3] = 255));
        let t0 = clamp(0.82 + (an - gi(rt, Ee)) * 1.6, 0.4, 1) * 255;
        ((Nn.data[dt] = Nn.data[dt + 1] = Nn.data[dt + 2] = t0), (Nn.data[dt + 3] = 255));
      }
    let zs = (Ee) => {
      let rt = document.createElement('canvas');
      ((rt.width = ee), (rt.height = Se), rt.getContext('2d').putImageData(Ee, 0, 0));
      let dt = new CanvasTexture(rt);
      return ((dt.flipY = !1), (dt.wrapS = dt.wrapT = RepeatWrapping), (dt.anisotropy = maxAniso), dt);
    };
    ((normalMaps[N] = zs(ln)), (roughMaps[N] = zs(Nn)));
  }
  let makeMaterial = (N) => {
      let [Q, ee, Se] = matProps[N.name] || [0.6],
        Ke = new MeshStandardMaterial({
          color: textures[N.name] ? 16777215 : N.color,
          map: textures[N.name] || null,
          roughness: textures[N.name] ? Math.min(1, Q * 1.2) : Q,
          metalness: Se || 0,
          normalMap: (ee && normalMaps[N.name]) || null,
          roughnessMap: roughMaps[N.name] || null,
          side: N.name === 'leaf' ? DoubleSide : FrontSide,
        });
      return ((Ke.name = N.name), Ke);
    },
    makeBaked = (N) => {
      let Q = makeMaterial(N);
      return (
        (Q.lightMap = nightMap),
        (Q.lightMapIntensity = Math.PI * 4),
        (Q.onBeforeCompile = (ee) => {
          (Object.assign(ee.uniforms, {
            lm2: {
              value: dawnMap,
            },
            uDawn: uDawn,
            uLamp: uLampPos,
            uAlarm: uAlarm,
            uPool: uPool,
            uTime: uTime,
            uFlash: uFlash,
            uOff: uOff,
          }),
            (ee.vertexShader =
              `varying vec3 vW;
` +
              ee.vertexShader.replace(
                '#include <project_vertex>',
                `#include <project_vertex>
 vW=(modelMatrix*vec4(transformed,1.)).xyz;`,
              )));
          let Se = ShaderChunk.lights_fragment_maps.replace(
            'lightMapTexel.rgb * lightMapIntensity',
            'mix( lightMapTexel.rgb, texture2D( lm2, vLightMapUv ).rgb, uDawn ) * lightMapIntensity',
          );
          ee.fragmentShader =
            `uniform sampler2D lm2; uniform float uDawn; uniform float uAlarm; uniform float uPool; uniform float uTime; uniform float uFlash; uniform float uOff; uniform vec3 uLamp; varying vec3 vW;
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float n=dot(i,vec3(1.,57.,113.));
  #define H(o) fract(sin(n+o)*43758.5453)
  return mix(mix(mix(H(0.),H(1.),f.x),mix(H(57.),H(58.),f.x),f.y),mix(mix(H(113.),H(114.),f.x),mix(H(170.),H(171.),f.x),f.y),f.z); }
` +
            ee.fragmentShader
              .replace(
                '#include <map_fragment>',
                `#include <map_fragment>
 float fine=vn(vW*9.); float wear=vn(vW*2.3)*.6+fine*.4; diffuseColor.rgb*=(.9+.2*wear)*(1.-.22*smoothstep(.32,0.,vW.y)*step(.02,vW.y)*fine);`,
              )
              .replace(
                '#include <roughnessmap_fragment>',
                `#include <roughnessmap_fragment>
 roughnessFactor=clamp(roughnessFactor+(fine-.5)*.3,.08,1.);`,
              )
              .replace(
                '#include <lights_fragment_begin>',
                // The light is already in the lightmap, so only the lamp and the sun need to add a highlight.
                ShaderChunk.lights_fragment_begin
                  .replace('i < NUM_POINT_LIGHTS', 'i < 1')
                  .replace('i < NUM_DIR_LIGHTS', 'i < 1')
                  .replace('#if ( NUM_SPOT_LIGHTS > 0 )', 'vec3 beforePool=reflectedLight.directDiffuse;\n#if ( NUM_SPOT_LIGHTS > 0 )')
                  .replace('#if ( NUM_DIR_LIGHTS > 0 )', 'vec3 pool=(reflectedLight.directDiffuse-beforePool)*uPool;\n#if ( NUM_DIR_LIGHTS > 0 )'),
              )
              .replace(
                '#include <lights_fragment_maps>',
                Se +
                  `
  vec3 lm=irradiance;
  #ifdef USE_LIGHTMAP
    lm=lightMapIrradiance;
    // Something used to stand behind the bench and baked a black hole into the wall and floor. Fill it with soft shade.
    vec3 hole=smoothstep(vec3(2.85,-.1,-3.8),vec3(3.2,.0,-3.7),vW)*(1.-smoothstep(vec3(3.85,.95,-2.85),vec3(4.3,1.35,-2.55),vW));
    lm=max(lm,mix(vec3(.10,.062,.05),vec3(.62,.54,.47),uDawn)*hole.x*hole.y*hole.z*(.45+.55*smoothstep(0.,1.1,vW.y)));
  #endif
  #ifdef CORK
    // The bake has the old sheets' shadows burnt in. The real ones are cast live now, so light the cork cleanly.
    float along=smoothstep(-3.05,-1.85,vW.z);
    lm=mix(mix(vec3(.175,.2,.35),vec3(.3,.335,.55),along),mix(vec3(.92,.75,.75),vec3(1.25,1.03,1.05),along),uDawn);
    float rim=min(min(vW.y-1.104,1.896-vW.y),min(vW.z+3.046,-1.854-vW.z));
    lm*=mix(.45,1.,smoothstep(0.,.07,rim))*(.62+.38*smoothstep(.0,.55,corkHeight));
  #endif
  // Lamp out: what is left is the street through the window, and a glow off the monitor.
  { float night=uOff*(1.-uDawn); float d=distance(vW,vec3(1.9,1.05,-3.0)); lm*=mix(vec3(1.),vec3(.13,.17,.34),night); lm+=night*vec3(.030,.085,.092)/(.25+d*d*1.6); }
  vec3 grade=mix(vec3(1.22,.94,.7),vec3(1.),uDawn)*mix(vec3(1.),vec3(1.1,.46,.38),uAlarm);
  reflectedLight.directDiffuse=pool;
  irradiance=lm*grade*clamp(1.+1.3*dot(normal-nonPerturbedNormal,normalize(uLamp+vViewPosition)),.55,1.5);
  // Moonlight through the wet window: follow the light back to the glass, keep what gets past the frame, desk and chair.
  if(uDawn<.99){ const vec3 L=vec3(.5514,.4511,-.7018); float reach=(-3.6-vW.z)/L.z; vec3 g=vW+L*reach; vec2 w=(g.xy-vec2(1.97,.92))/1.16;
    float e=.012+.022*reach; vec2 inside=smoothstep(vec2(-e),vec2(e),w)*smoothstep(vec2(-e),vec2(e),1.-w);
    float moon=inside.x*inside.y;
    if(moon>.001&&reach>.05){
      vec2 bar=smoothstep(vec2(.018),vec2(.018+e*1.4),abs(w-.5)); moon*=bar.x*bar.y;
      vec3 d=vW+L*((-2.86-vW.z)/L.z); if(vW.z>-2.86) moon*=smoothstep(.72,.8,d.y);
      vec3 c=vW+L*((-2.3-vW.z)/L.z); if(vW.z>-2.3) moon*=1.-(1.-smoothstep(.2,.27,abs(c.x-1.86)))*(1.-smoothstep(.93,1.03,c.y));
      float wet=vn(vec3(w.x*17.,w.y*4.+uTime*.55,2.))*.65+vn(vec3(w.x*34.,w.y*7.+uTime*1.1,9.))*.35;
      irradiance+=vec3(.42,.62,1.)*moon*(.35+1.1*smoothstep(.3,.75,wet))*max(0.,dot(normal,normalize((viewMatrix*vec4(L,0.)).xyz)))*2.1*(1.+5.*uFlash)*(1.-uDawn)*(1.-.4*uAlarm); } }
  iblIrradiance=vec3(0.);
  radiance*=clamp(dot(lm,vec3(.3,.6,.1))*.55,.06,1.);`,
              );
          if (Q.name === 'cork') ee.fragmentShader = reliefCork(ee.fragmentShader);
        }),
        (Q.customProgramCacheKey = () => (Q.name === 'cork' ? 'baked-cork' : 'baked')),
        bakedMats.push(Q),
        Q
      );
    },
    matCache = new Map(),
    dynMaterial = (N) => {
      if (matCache.has(N.name)) return matCache.get(N.name);
      let Q = makeMaterial(N);
      return (matCache.set(N.name, Q), dynMats.push(Q), Q);
    },
    staticRoot = nodes.static;
  // Everything that can be picked up comes out of the baked model here, before it gets its material.
  let pieceOf = null;
  for (let N of ['tray0', 'tray1', 'tray2', 'led0', 'led1', 'led2']) nodes[N] && (nodes[N].visible = !1);
  let isStatic = (N) => {
    for (let Q = N; Q; Q = Q.parent) if (Q === staticRoot) return !0;
    return !1;
  };
  gltf.scene.traverse((N) => {
    if (!N.isMesh) return;
    const baked = isStatic(N);
    N.material = baked ? makeBaked(N.material) : dynMaterial(N.material);
    N.receiveShadow = baked;
    N.userData.material = N.material;
  });
  pieceOf = cutOut(staticRoot, CUTS);
  let firstMesh = (N) => {
      let Q = null;
      return (
        nodes[N].traverse((ee) => {
          !Q && ee.isMesh && (Q = ee);
        }),
        Q
      );
    },
    tweakMaterial = (N, Q = {}) => {
      let ee = firstMesh(N);
      return ((ee.material = ee.material.clone()), Object.assign(ee.material, Q), ee.material);
    },
    glowMaterial = (N, Q) =>
      tweakMaterial(N, {
        emissive: new Color(Q),
        color: new Color(1118481),
        emissiveIntensity: 0,
      });
  nodes.mouse.traverse((N) => {
    N.isMesh && N.material.name === 'cream' && ((N.material = N.material.clone()), N.material.color.set(3816516));
  });
  let hemi = new HemisphereLight(11569784, 2760728, 0.9);
  scene.add(hemi);
  let lampLight = new PointLight(16752714, 1.6, 0, 2);
  (lampLight.position.set(1.66, 1, -3.17), scene.add(lampLight));
  let screenLight = new PointLight(14215360, 0.35, 3, 2);
  (screenLight.position.set(1.9, 1.05, -3), scene.add(screenLight));
  let sun = new DirectionalLight(16760970, 0);
  (sun.position.set(0.28, 0.5, -0.82).multiplyScalar(6), scene.add(sun));
  let fill = new DirectionalLight(16763296, 0.35);
  (fill.position.set(3, 3, 2), scene.add(fill));
  let leverLight = new PointLight(6160296, 0, 2.2, 2);
  (leverLight.position.set(0.22, 1.6, -1.46), scene.add(leverLight), matCache.get('steel')?.color.setScalar(1.8));
  let makeCanvas = (N, Q) => {
      let ee = document.createElement('canvas');
      ((ee.width = N), (ee.height = Q));
      let Se = new CanvasTexture(ee);
      return (
        (Se.flipY = !1),
        (Se.colorSpace = SRGBColorSpace),
        (Se.anisotropy = maxAniso),
        {
          c: ee,
          g: ee.getContext('2d'),
          t: Se,
        }
      );
    };
  const board = createBoard({ nodes, scene, state, maxAniso, tipLight: leverLight });
  let terminal = null;
  let screen = makeCanvas(1024, 578),
    typed = 0,
    underline = 0,
    shownLog = null,
    screenMaterial = new MeshBasicMaterial({
      map: screen.t,
      toneMapped: !1,
    });
  firstMesh('screen').material = screenMaterial;
  function drawScreen(time) {
    let N = screen.g;
    if (terminal?.active) {
      terminal.draw(N, typeof time === 'number' ? time : 0);
      screen.t.needsUpdate = true;
      return;
    }
    ((N.fillStyle = '#071418'),
      N.fillRect(0, 0, 1024, 578),
      (N.fillStyle = '#10272d'),
      N.fillRect(0, 0, 1024, 56),
      (N.font = '700 26px "JetBrains Mono"'),
      (N.fillStyle = state.healed ? '#6fffb0' : '#ff6a50'),
      N.fillText(state.healed ? '\u25CF deploy #482  green' : '\u25CF deploy #482  FAILED', 24, 37),
      (N.font = '400 23px "JetBrains Mono"'));
    let Q = Math.floor(typed);
    if (
      (LOG_LINES.slice(0, Q).forEach((ee, Se) => {
        ((N.fillStyle = ee.includes('warn') ? '#d9b25a' : '#8fb9b4'), N.fillText(ee, 24, 100 + Se * 34));
      }),
      Q >= LOG_LINES.length)
    ) {
      let ee = (shownLog || DEFAULT_LOG).replace(/\s+/g, ' ').slice(0, 190),
        Se = [],
        Ke = '';
      for (let yt of ee.split(' ')) ((Ke + yt).length > 66 && (Se.push(Ke), (Ke = '')), (Ke += yt + ' '));
      (Se.push(Ke),
        (N.fillStyle = 'rgba(255,90,60,.2)'),
        N.fillRect(12, 474, 1e3, 34 * Math.min(Se.length, 3) + 8),
        (N.fillStyle = '#ffb3a4'),
        (N.font = '700 23px "JetBrains Mono"'),
        Se.slice(0, 3).forEach((yt, Pt) => N.fillText(yt, 24, 500 + Pt * 34)),
        (N.fillStyle = '#ff5a3c'),
        N.fillRect(
          24,
          510 + 34 * (Math.min(Se.length, 3) - 1),
          Math.min(970, N.measureText(Se[0]).width) * underline,
          4,
        ));
    }
    screen.t.needsUpdate = !0;
  }
  drawScreen();
  let keys = new InstancedMesh(
      new RoundedBoxGeometry(0.027, 0.014, 0.025, 1, 0.005),
      new MeshStandardMaterial({
        color: 4539982,
        roughness: 0.34,
      }),
      70,
    ),
    keyDepth = new Float32Array(70),
    keyMatrix = new Matrix4(),
    placeKey = (N) => {
      let Q = Math.floor(N / 14),
        ee = N % 14,
        Se = Q === 4 && ee >= 4 && ee <= 9;
      (keyMatrix
        // The five keys under the space bar are parked below the floor. Scaling them to 0 divides by zero in the
        // instanced-normal shader: one NaN pixel, which bloom then smears over the whole frame as a black flash.
        .makeScale(Se && ee === 4 ? 6.6 : 1, 1, 1)
        .setPosition(
          1.9 - 0.205 + (Se ? 6.5 : ee) * 0.0315,
          Se && ee > 4 ? -9 : 0.776 - keyDepth[N],
          -3.05 - 0.058 + Q * 0.029,
        ),
        keys.setMatrixAt(N, keyMatrix));
    };
  for (let N = 0; N < 70; N++) placeKey(N);
  scene.add(keys);
  let puffTexture = (() => {
      let N = document.createElement('canvas');
      N.width = N.height = 64;
      let Q = N.getContext('2d'),
        ee = Q.createRadialGradient(32, 32, 0, 32, 32, 32);
      return (
        ee.addColorStop(0, 'rgba(255,255,255,.55)'),
        ee.addColorStop(1, 'rgba(255,255,255,0)'),
        (Q.fillStyle = ee),
        Q.fillRect(0, 0, 64, 64),
        new CanvasTexture(N)
      );
    })(),
    makePuff = (N) => {
      let Q = new Sprite(
        new SpriteMaterial({
          map: puffTexture,
          transparent: !0,
          depthWrite: !1,
          opacity: 0,
          ...N,
        }),
      );
      return (scene.add(Q), Q);
    },
    puffs = [0, 1, 2, 3, 4, 5].map(() =>
      makePuff({
        color: 14205856,
      }),
    ),
    pane = createPane(uDawn, uFlash);
  scene.add(pane.mesh);
  let rayDir = vec(-0.28, -0.5, 0.82).normalize(),
    rayMaterial = new ShaderMaterial({
      transparent: !0,
      depthWrite: !1,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: {
        o: {
          value: 0,
        },
      },
      vertexShader:
        'attribute float along; varying float a; varying float e; attribute float edge; void main(){a=along;e=edge; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'uniform float o; varying float a; varying float e; void main(){ float s=sin(e*3.14159); gl_FragColor=vec4(vec3(1.,.72,.42)*o*s*s*(1.-a)*.11,1.); }',
    }),
    rays = [];
  for (let N = 0; N < 5; N++) {
    let Q = 1.98 + N * 0.29,
      ee = [],
      Se = [],
      Ke = [],
      yt = vec(Q, 2.08, -3.62),
      Pt = vec(Q, 0.92, -3.62),
      on = 2.6,
      an = yt.clone().addScaledVector(rayDir, on),
      ln = Pt.clone().addScaledVector(rayDir, on * 0.62);
    for (let [Ri, zs, Ee] of [
      [yt, 0, 0],
      [Pt, 0, 1],
      [ln, 1, 1],
      [yt, 0, 0],
      [ln, 1, 1],
      [an, 1, 0],
    ])
      (ee.push(Ri.x, Ri.y, Ri.z), Se.push(zs), Ke.push(Ee));
    let Nn = new BufferGeometry();
    (Nn.setAttribute('position', new Float32BufferAttribute(ee, 3)),
      Nn.setAttribute('along', new Float32BufferAttribute(Se, 1)),
      Nn.setAttribute('edge', new Float32BufferAttribute(Ke, 1)));
    let gi = new Mesh(Nn, rayMaterial);
    (rays.push(gi), scene.add(gi));
  }
  let posterPrint = null;
  let dustCount = 90,
    dustPos = new Float32Array(dustCount * 3),
    dustSeed = Array.from(
      {
        length: dustCount,
      },
      () => [Math.random(), Math.random(), Math.random()],
    ),
    dustGeo = new BufferGeometry();
  dustGeo.setAttribute('position', new BufferAttribute(dustPos, 3));
  let dustMaterial = new PointsMaterial({
    map: puffTexture,
    size: 0.018,
    color: 16767400,
    transparent: !0,
    depthWrite: !1,
    blending: AdditiveBlending,
    opacity: 0.25,
  });
  scene.add(new Points(dustGeo, dustMaterial));
  {
    let { g: N, t: Q } = makeCanvas(512, 688);
    ((Q.flipY = !0),
      (N.fillStyle = '#ece5d3'),
      N.fillRect(0, 0, 512, 688),
      (N.fillStyle = '#16333a'),
      (N.font = '800 62px "Archivo Variable"'),
      N.fillText('SHIP IT', 40, 90),
      (N.font = '400 24px "JetBrains Mono"'),
      N.fillText('five stages, one at a time', 40, 132),
      ['code', 'build', 'test', 'containerize', 'deploy'].forEach((Ke, yt) => {
        let Pt = 190 + yt * 92;
        ((N.fillStyle = yt === 4 ? '#c4341f' : '#1d6a70'),
          N.beginPath(),
          N.arc(70, Pt + 24, 22, 0, 7),
          N.fill(),
          yt < 4 && N.fillRect(66, Pt + 46, 8, 48),
          (N.font = '700 34px "JetBrains Mono"'),
          (N.fillStyle = yt === 4 ? '#c4341f' : '#23282c'),
          N.fillText(Ke, 118, Pt + 36));
      }));
    let ee = new MeshStandardMaterial({
      map: Q,
      roughness: 0.8,
    });
    dynMats.push(ee);
    let Se = new Mesh(new PlaneGeometry(0.41, 0.55), ee);
    (Se.position.set(1.35, 1.52, -3.5605), scene.add(Se), (posterPrint = Se));
  }
  let glossMaterial = new MeshStandardMaterial({
    color: 0,
    roughness: 0.22,
    envMapIntensity: 0.16,
    transparent: !0,
    blending: AdditiveBlending,
    depthWrite: !1,
  });
  glossMaterial.onBeforeCompile = (N) => {
    N.fragmentShader = N.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
 reflectedLight.directSpecular=vec3(0.); reflectedLight.directDiffuse=vec3(0.);`,
    );
  };
  let addGloss = (N, Q, ee, Se) => {
      let Ke = new Mesh(N, glossMaterial);
      return (Ke.position.set(Q, ee, Se), scene.add(Ke), Ke);
    },
    glosses = [
      addGloss(new PlaneGeometry(1.18, 1.18), 2.55, 1.5, -3.605),
      addGloss(new PlaneGeometry(0.62, 0.35), 1.9, 1.04, -3.3262),
      addGloss(new PlaneGeometry(0.41, 0.55), 1.35, 1.52, -3.5595),
      addGloss(new CircleGeometry(0.153, 40), 1.35, 2.18, -3.534),
    ],
    blobTexture = (() => {
      let N = document.createElement('canvas');
      N.width = N.height = 64;
      let Q = N.getContext('2d'),
        ee = Q.createRadialGradient(32, 32, 4, 32, 32, 31);
      return (
        ee.addColorStop(0, 'rgba(0,0,0,.75)'),
        ee.addColorStop(1, 'rgba(0,0,0,0)'),
        (Q.fillStyle = ee),
        Q.fillRect(0, 0, 64, 64),
        new CanvasTexture(N)
      );
    })(),
    addBlob = (N, Q, ee, Se, Ke) => {
      let yt = new Mesh(
        new PlaneGeometry(Se, Ke),
        new MeshBasicMaterial({
          map: blobTexture,
          transparent: !0,
          depthWrite: !1,
          opacity: 0.75,
        }),
      );
      return ((yt.rotation.x = -Math.PI / 2), yt.position.set(N, Q, ee), scene.add(yt), yt);
    };
  (addBlob(1.86, 0.0135, -2.38, 0.8, 0.8), addBlob(3.92, 0.003, -2.72, 0.42, 0.42));
  const blobs = { robot: addBlob(3.95, 0.004, -1.45, 0.26, 0.24), mug: addBlob(2.47, 0.7535, -3.07, 0.17, 0.17) };
  let mouseShadow = addBlob(2.22, 0.758, -3.04, 0.11, 0.15),
    bakeEnvironment = (N) => {
      uDawn.value = N;
      let Q = [...glosses, keys];
      Q.forEach((Se) => (Se.visible = !1));
      let ee = pmrem.fromScene(scene, 0, 0.03, 20, {
        size: 128,
        position: vec(2.15, 1.35, -2.2),
      });
      return (Q.forEach((Se) => (Se.visible = !0)), ee.texture);
    },
    rest = {};
  for (let [N, Q] of Object.entries(nodes))
    rest[N] = {
      p: Q.position.clone(),
      q: Q.quaternion.clone(),
    };
  let pose = {
      chair: 16,
      cover: 0,
      lever: -170,
      head: 0,
      body: 0,
      lamp: 0,
      door: 0,
      tray: [0, 0, 0],
      shake: 0,
      mouse: 0,
    },
    spring = (N = 120, Q = 9, ee = 0) => ({
      x: ee,
      v: 0,
      to: ee,
      k: N,
      c: Q,
      step(Se) {
        return ((this.v += ((this.to - this.x) * this.k - this.v * this.c) * Se), (this.x += this.v * Se), this.x);
      },
    }),
    chairSpring = spring(120, 9),
    lampSpring = spring(90, 8),
    towerSpring = spring(160, 9),
    trayLeds = [0, 1, 2].map((N) => glowMaterial(`led${N}`, 7208858)),
    pagerLed = glowMaterial('pager_led', 16734762),
    robotEyes = glowMaterial('robot_eyes', 7334143),
    lampBulb = glowMaterial('lamp_bulb', 16756838),
    approveLamp = glowMaterial('approve_lamp', 6160296),
    tween = (N, Q) =>
      gsap.to(N, {
        ...Q,
        overwrite: 'auto',
        duration: still ? 0 : Q.duration,
      }),
    beat = 0,
    rustle = 0,
    mourned = false,
    lampAside = 0,
    pagerKick = 0,
    typing = 0,
    lampOn = 1,
    traysOpen = !1,
    coverOpen = !1,
    z = 0,
    puffAge = 9,
    re = 0;
  function setTrays(N) {
    ((traysOpen = N),
      [0, 1, 2].forEach((Q) => {
        let ee = N && !state.off[Q];
        tween(pose.tray, {
          [Q]: ee ? 0.18 : 0,
          duration: ee ? 0.45 : 0.32,
          delay: still ? 0 : [0, 0.14, 0.25][Q],
          ease: ee ? 'back.out(1.1)' : 'power2.in',
          onStart: () => {
            ee && audio.play('tap');
          },
          onComplete: () => {
            towerSpring.v += ee ? 0.05 : -0.03;
          },
        });
      }));
  }
  function setCover(N) {
    ((coverOpen = N),
      tween(pose, {
        cover: N ? 105 : 0,
        duration: 0.5,
        ease: 'back.out(1.4)',
      }),
      N && audio.play('squeak'));
  }
  function setBeat(N) {
    if (N === beat) return;
    let Q = beat;
    ((beat = N),
      N >= 1 &&
        typed < LOG_LINES.length &&
        tween(
          {
            v: typed,
          },
          {
            v: LOG_LINES.length,
            duration: 1.4,
            delay: 0.5,
            ease: 'none',
            onUpdate() {
              ((typed = this.targets()[0].v), (typing = 0.2), drawScreen());
            },
            onComplete() {
              tween(
                {
                  u: 0,
                },
                {
                  u: 1,
                  duration: 0.3,
                  delay: 0.2,
                  onUpdate() {
                    ((underline = this.targets()[0].u), drawScreen());
                  },
                },
              );
            },
          },
        ),
      N === 1 &&
        tween(pose, {
          mouse: 1,
          duration: 0.45,
          delay: 0.6,
          ease: 'power2.inOut',
        }),
      N === 3 ? setTrays(!0) : Q === 3 && setTrays(!1),
      N === 4 ? setCover(!0) : Q === 4 && !state.healed && setCover(!1));
  }
  function approveLever() {
    if ((setCover(!0), gsap.killTweensOf(pose, 'lever'), still)) {
      ((pose.lever = -10), onLeverDown());
      return;
    }
    gsap.to(pose, {
      lever: -10,
      duration: 0.16,
      ease: 'power4.in',
      onComplete: onLeverDown,
    });
  }
  function onLeverDown() {
    (audio.play('clunk'),
      (z = still ? 0 : 1),
      (puffAge = 0),
      (towerSpring.v += 0.04),
      (lampSpring.v += 1.5),
      gsap.to(approveLamp, {
        emissiveIntensity: 2.6,
        duration: 0.08,
        delay: 0.02,
      }),
      gsap.to(leverLight, {
        intensity: 1.1,
        duration: 0.08,
      }),
      gsap.to(state, {
        dawn: 1,
        duration: still ? 0.2 : 4,
        delay: still ? 0 : 0.6,
        ease: 'power1.inOut',
        onStart: () => {
          (audio.play('cheer'), drawScreen());
        },
        onComplete: drawScreen,
      }));
  }
  function holding(N) {
    state.healed ||
      (coverOpen || setCover(!0), (pose.lever = -170 + N * 26 - Math.sin(Math.min(N * 4, 1) * Math.PI) * 4));
  }
  function reset() {
    (gsap.killTweensOf(state),
      gsap.to(state, {
        dawn: 0,
        duration: still ? 0.2 : 1.2,
        onUpdate: drawScreen,
      }),
      tween(pose, {
        lever: -170,
        duration: 0.4,
      }),
      gsap.to(approveLamp, {
        emissiveIntensity: 0,
        duration: 0.2,
      }),
      gsap.to(leverLight, {
        intensity: 0,
        duration: 0.2,
      }),
      drawScreen());
  }
  const renderPass = new RenderPass(scene, camera);
  let target = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      samples: 4,
    }),
    composer = new EffectComposer(renderer, target);
  // The scene is always drawn into the second buffer; its depth is what the lens focuses with.
  composer.renderTarget2.depthTexture = new DepthTexture(1, 1);
  ((composer.renderTarget1.samples = 0), composer.addPass(renderPass));
  let bloom = new UnrealBloomPass(new Vector2(512, 512), 0.32, 0.45, 0.92);
  // Glow is blurry by nature: working at half size looks the same and costs a fraction.
  const sizeBloom = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => sizeBloom(w / 2, h / 2);
  bloom.radius = 0.3;
  // Bloom never sees a broken or absurdly hot pixel, so no single one can spread.
  const high = bloom.materialHighPassFilter;
  const sampleLine = 'vec4 texel = texture2D( tDiffuse, vUv );';
  if (!high.fragmentShader.includes(sampleLine)) console.warn('bloom guard: three changed its high-pass shader');
  high.fragmentShader = high.fragmentShader.replace(
    sampleLine,
    `${sampleLine} texel = min(max(texel, 0.), 24.);`,
  );
  (composer.addPass(bloom), composer.addPass(new OutputPass()));
  const colour = createGrade({ dawn: uDawn });
  // As a material, not a plain object: ShaderPass would copy the uniforms, and the grade keeps writing to its own.
  let grade = new ShaderPass(new ShaderMaterial(colour.shader));
  grade.uniforms.tDepth.value = composer.renderTarget2.depthTexture;
  composer.addPass(grade);
  let width = 1,
    height = 1;
  // Quality ladder. We time real frames at load and step down while playing if the GPU falls behind.
  const LADDER = [
    { ratio: 1.75, samples: 4 },
    { ratio: 1.25, samples: 4 },
    { ratio: 1, samples: 4 },
    { ratio: 1, samples: 2 },
    { ratio: 0.8, samples: 2 },
    { ratio: 0.7, samples: 2 },
  ];
  let level = 0;
  function resize() {
    const step = LADDER[level];
    width = innerWidth;
    height = canvas.clientHeight || innerHeight;
    pixelRatio = Math.min(devicePixelRatio, step.ratio, Math.max(0.7, Math.sqrt(32e5 / (width * height))));
    if (composer.renderTarget2.samples !== step.samples) {
      composer.renderTarget2.samples = step.samples;
      composer.renderTarget2.dispose();
    }
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    grade.uniforms.res.value.set(width * pixelRatio, height * pixelRatio);
    camera.aspect = width / height;
  }
  function stepDown() {
    if (level >= LADDER.length - 1) return false;
    level++;
    resize();
    return true;
  }
  /** Draw a few frames behind the loader and settle on a level this GPU can hold. Never below 1x here: an idle GPU times slow. */
  function calibrate(budget = 24) {
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const draw = (t) => {
      render(t);
      renderer.setRenderTarget(null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits for the GPU
    };
    let t = performance.now() / 1000;
    draw(t);
    let cost = 0;
    do {
      draw((t += 0.016));
      const start = performance.now();
      for (let i = 0; i < 3; i++) draw((t += 0.016));
      cost = (performance.now() - start) / 3;
      // Far off the pace: skip a level rather than spend the visitor's time measuring it.
      if (cost > budget * 1.7 && level < 2) level++;
    } while (cost > budget && level < 3 && stepDown());
    lastTime = 0;
    return { cost, level, pixelRatio };
  }
  resize();
  let clayColor = new Color(12170412);
  function viewMode(N) {
    for (let Q of [...bakedMats, ...dynMats])
      ((Q.userData.map ??= Q.map),
        (Q.userData.color ??= Q.color.clone()),
        (Q.wireframe = N === 'wire'),
        (Q.map = N === 'clay' ? null : Q.userData.map),
        Q.color.copy(N === 'clay' ? clayColor : Q.userData.color),
        (Q.needsUpdate = !0));
  }
  let raycaster = new Raycaster(),
    pointer = new Vector2(),
    pickable = [
      'door_handle',
      'lamp_arm',
      'card0',
      'card1',
      'card2',
      'card3',
      'card4',
      'pager',
      'mouse',
      'chair_top',
    ];
  const eyeTo = vec();
  /** What is under the pointer: { id, far, ray }. The ray is shared, so the caller can test its own things with it. */
  function pick(x, y) {
    pointer.set((x / width) * 2 - 1, -(y / height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    // the room itself is in the list so that nothing can be touched through a wall or a desk
    const hit = raycaster.intersectObjects([...pickable.map((name) => nodes[name]), ...props.roots, staticRoot], true)[0];
    const found = { id: null, far: Infinity, wall: hit?.distance ?? Infinity, ray: raycaster.ray, at: hit?.point };
    if (hit && !hit.object.userData.material?.lightMap) {
      for (let o = hit.object; o; o = o.parent) {
        const id = o.userData.prop ?? (pickable.includes(o.name) ? o.name : null);
        if (id) return Object.assign(found, { id, far: hit.distance });
      }
    } else if (hit) {
      // a piece that was cut out keeps the baked material, so ask its parents too
      for (let o = hit.object; o; o = o.parent) if (o.userData.prop) return Object.assign(found, { id: o.userData.prop, far: hit.distance });
      if (['floor', 'rug'].includes(hit.object.material.name) && hit.point.y < 0.03) return Object.assign(found, { id: 'floor', far: hit.distance });
    }
    return found;
  }
  /** Where a ray meets the window, in 0..1 across the glass, or null. */
  function onPane({ origin, direction }) {
    const k = (PANE.z - origin.z) / direction.z;
    if (!(k > 0)) return null;
    eyeTo.copy(origin).addScaledVector(direction, k);
    const at = { x: (eyeTo.x - PANE.x) / PANE.size + 0.5, y: (eyeTo.y - PANE.y) / PANE.size + 0.5, far: k };
    return at.x > 0.03 && at.x < 0.97 && at.y > 0.03 && at.y < 0.97 ? at : null;
  }
  function toggleLamp() {
    lampWanted = !lampWanted;
    lampSpring.v += 1.4;
    audio.play('tap');
    return lampWanted;
  }
  function act(N, spot, from) {
    if (N === 'lamp_arm') toggleLamp();
    else if (N === 'door_handle')
      (tween(pose, {
        door: 14,
        duration: 0.25,
        ease: 'power2.out',
      }),
        gsap.to(pose, {
          door: 0,
          duration: 0.4,
          delay: 0.3,
        }),
        audio.play('tap'));
    else if (N === 'chair_top') ((swivel.v += 7), (chairSpring.v += 1.2), audio.play('whirr'));
    else if (props.owns(N) || N === 'lamp' || N === 'shelf') props.act(N, spot, from);
    else if (N === 'plant') ((rustle = 1), wind.blow(0.5), audio.play('rustle'));
    else if (N === 'window') strike();
    else if (N === 'box') (setCover(!coverOpen), (towerSpring.v += 0.02));
    else if (N.startsWith('card')) {
      board.poke(+N[4]);
    } else
      N === 'pager'
          ? (pagerKick = 1)
          : tween(pose, {
              mouse: pose.mouse > 0.5 ? 0 : 1,
              duration: 0.45,
            });
  }
  let gr = mp[0].p.clone(),
    Gn = mp[0].t.clone(),
    oo = vec(),
    kt = vec(),
    quat = new Quaternion(),
    lampAxis = vec(0.12, 0, -0.2).normalize(),
    Tn = mp[0].fov,
    Ln = 1,
    Il = 0,
    ks = 0,
    lastTime = 0,
    XT = 0,
    qT = 0,
    frameAverage = 0.016,
    tooSlow = false,
    keyTimer = 0,
    YT = !0,
    turn = (N, Q, ee) => nodes[N].quaternion.copy(rest[N].q).premultiply(quat.setFromAxisAngle(Q, ee)),
    AXIS_X = vec(1, 0, 0),
    KT = vec(0, 1, 0),
    AXIS_Z = vec(0, 0, 1);
  // Halation: bright light scatters in the film base and comes back red. The wide rings of the bloom carry it.
  function halate() {
    const k = colour.state.halo;
    bloom.bloomTintColors.forEach((tint, i) => tint.set(1 + 0.25 * k * (i / 4), 1 - 0.34 * k * (i / 4), 1 - 0.62 * k * (i / 4)));
  }
  // Lightning: one soft swell at a time, never a strobe, and at least fourteen seconds apart on its own.
  let nextBolt = 0,
    boltAge = 9;
  function strike() {
    if (state.dawn > 0.3 || still || boltAge < 1.6) return;
    boltAge = 0;
    audio.play('thunder');
  }
  function weather(N, dt, live) {
    if (!nextBolt) nextBolt = N + 9;
    if (live && N > nextBolt) {
      nextBolt = N + 14 + Math.random() * 16;
      if (!state.inLog) strike();
    }
    boltAge += dt;
    uFlash.value = still ? 0 : 0.85 * smoothstep(boltAge, 0, 0.09) * Math.exp(-3.4 * boltAge) * (1 - state.dawn);
  }
  // The chair keeps turning for as long as its bearing lets it.
  const swivel = { a: 0, v: 0 };
  // Things that answer a pointer glow a little before they are touched.
  const warmth = new Map();
  let hovered = null;
  const WARM = new Color(0xffb070);
  for (const name of ['chair_top', 'lamp_arm', 'door_handle', 'pager', 'mouse']) {
    const list = [];
    nodes[name].traverse((o) => {
      if (!o.isMesh || /eyes|led|bulb/.test(o.name + (o.parent?.name ?? ''))) return;
      o.material = o.material.clone();
      list.push(o.material);
    });
    warmth.set(name, { list, k: 0 });
  }
  function hover(name) {
    hovered = name;
    board.hover(name?.startsWith('card') ? +name[4] : -1);
    props.hover(name);
  }
  function render(N) {
    const rawDt = N - lastTime;
    let Q = clamp(N - lastTime, 0, 0.05) || (still ? 0.05 : 0.016);
    lastTime = N;
    // Resizing wipes the canvas, so it has to happen before the frame is drawn, never after.
    if (tooSlow) {
      tooSlow = false;
      stepDown();
    }
    const g = grade.uniforms;
    const live = !still && !state.paused;
    wind.update(N, live ? Q : 0, still);
    weather(N, Q, live);
    g.t.value = still ? 0 : N;
    g.warp.value = state.warp;
    g.focus.value = state.inLog ? 0 : state.focus;
    g.dip.value = state.dip;
    g.dipColor.value.copy(state.dipColor);
    // Inside the log the room is not drawn at all: swap the scene and stop here.
    if (state.inLog) {
      const view = ext.inside(N, Q, width, height);
      renderPass.scene = view.scene;
      renderPass.camera = view.camera;
      renderer.toneMappingExposure = 1;
      bloom.strength = view.bloom ?? 0.42;
      g.focus.value = level > 3 ? 0 : (view.focus ?? 0); // a struggling graphics card gets everything sharp
      g.focusAt.value = view.focusAt ?? 1;
      g.lens.value.set(view.camera.near, view.camera.far);
      colour.toward(...(view.look ?? ['room', 'room', 0]), still ? 9 : Q);
      halate();
      composer.render();
      return;
    }
    renderPass.scene = scene;
    renderPass.camera = camera;
    let ee = state.dawn,
      Se = still ? 0 : 1;
    ((uDawn.value = ee),
      (uTime.value = Se ? N % 1000 : 3),
      ext.frame(N, Q, camera, width, height, ee, uAlarm, uPool),
      (g.focus.value = level > 3 ? 0 : state.focus),
      (g.focusAt.value = state.focusAt),
      g.lens.value.set(camera.near, camera.far),
      colour.toward('room', 'dawnRoom', ee, still ? 9 : Q),
      halate(),
      pane.frame(Se ? N % 1000 : 3, live ? Q : 0),
      (hemi.intensity = lerp(0.9, 1.5, ee) * (1 - 0.72 * uOff.value * (1 - ee))),
      hemi.color.set(11569784).lerp(new Color(16767424), ee),
      (lampLight.intensity = lerp(1.5, 0.25, ee) * lampOn * (1 - uOff.value)),
      (lampBulb.emissiveIntensity = lerp(5, 0.6, ee) * lampOn * (1 - uOff.value)),
      (sun.intensity = ee * 2.4),
      (screenLight.intensity = 0.35 + 0.9 * uOff.value),
      (fill.intensity = lerp(0.3, 0.5, ee)),
      (scene.environment = ee < 0.5 ? envNight : envDawn),
      (scene.environmentIntensity = (ee < 0.5 ? lerp(1.2, 0.5, ee * 2) : lerp(0.5, 0.9, ee * 2 - 1)) * (1 - 0.8 * uOff.value * (1 - ee))),
      (glossMaterial.envMap = scene.environment),
      uLampPos.value.copy(lampLight.position).applyMatrix4(camera.matrixWorldInverse),
      (bloom.strength = lerp(0.4, 0.22, ee)),
      (renderer.toneMappingExposure = lerp(1.78, 1.08, ee) * (1 + 0.22 * state.jolt)),
      screenMaterial.color.setScalar(lerp(1, 0.75, ee) * (Se ? 1 + (Math.random() - 0.5) * 0.05 : 1)),
      (rayMaterial.uniforms.o.value = smoothstep(ee, 0.35, 1)),
      rays.forEach((Ee) => (Ee.visible = ee > 0.35)),
      (dustMaterial.opacity = 0.12 + 0.5 * smoothstep(ee, 0.4, 1)),
      (mouseShadow.position.x = nodes.mouse.position.x),
      (mouseShadow.position.z = nodes.mouse.position.z));
    for (let Ee = 0; Ee < dustCount; Ee++) {
      let [rt, dt, Hs] = dustSeed[Ee],
        Ll = (Hs + N * 0.006 * Se) % 1,
        _r = vec(1.98 + rt * 1.16, 0.92 + dt * 1.16, -3.62).addScaledVector(rayDir, Ll * 1.9);
      ((dustPos[Ee * 3] = _r.x + Math.sin(N * 0.4 + Ee) * 0.02 * Se),
        (dustPos[Ee * 3 + 1] = _r.y),
        (dustPos[Ee * 3 + 2] = _r.z));
    }
    ((dustGeo.attributes.position.needsUpdate = !0),
      (nodes.chair_top.rotation.y = rad(pose.chair) + swivel.a),
      (nodes.chair_back.rotation.x = chairSpring.step(Q)),
      turn('cover', AXIS_Z, rad(pose.cover)),
      turn('lever', AXIS_Z, rad(pose.lever)),
      turn('lamp_arm', lampAxis, lampSpring.step(Q) * 0.35),
      // it turns its head away so that whoever sits down can read the screen
      (lampAside += ((terminal.active ? -1.55 : 0) - lampAside) * (still ? 1 : 1 - Math.exp(-4.5 * Q))),
      nodes.lamp_arm.quaternion.premultiply(quat.setFromAxisAngle(KT, lampAside)),
      turn('door_handle', AXIS_X, rad(pose.door)));
    swivel.a += swivel.v * Q;
    swivel.v *= Math.exp(-0.9 * Q);
    for (const [name, w] of warmth) {
      const to = name === hovered ? 0.2 : 0;
      if (w.k === to) continue;
      w.k = Math.abs(to - w.k) < 0.002 ? to : w.k + (to - w.k) * (1 - Math.exp(-14 * Q));
      for (const m of w.list) (m.emissive.copy(WARM), (m.emissiveIntensity = w.k));
    }
    const beat3 = props.frame(N, Q, camera, { x: state.px, y: state.py }, true);
    if (terminal.active) (terminal.frame(Q), drawScreen(N));
    uOff.value += ((lampWanted ? 0 : 1) - uOff.value) * (1 - Math.exp(-18 * Q));
    lampSpring.v += beat3.hit > 0.92 && beat3.on ? 0.05 : 0;
    let Pt = towerSpring.step(Q);
    [0, 1, 2].forEach((Ee) => {
      let rt = nodes[`tray${Ee}`];
      ((rt.position.z = rest[`tray${Ee}`].p.z + pose.tray[Ee]), (rt.position.x = rest[`tray${Ee}`].p.x + Pt * 0.03));
      let dt = pose.tray[Ee] > 0.1,
        Hs = Ee === state.active;
      (trayLeds[Ee].emissive.set(state.healed || Hs ? 6160296 : 16756794),
        (trayLeds[Ee].emissiveIntensity = state.off[Ee] ? 0 : dt ? 2.4 : 0.25));
    });
    board.frame(still ? 0 : N, Q);
    ((nodes.mouse.position.x = rest.mouse.p.x + pose.mouse * 0.04),
      (nodes.mouse.position.z = rest.mouse.p.z - pose.mouse * 0.015));
    let on = beat === 0 && !state.healed;
    pagerKick = Math.max(0, pagerKick - Q * 2.5);
    let an = (on && Se && N % 1.4 < 0.4) || pagerKick > 0 ? 1 : 0;
    ((nodes.pager.position.x = rest.pager.p.x + an * Math.sin(N * 120) * 0.002),
      (nodes.pager.rotation.y = an * Math.sin(N * 95) * rad(4)),
      (pagerLed.emissiveIntensity = on && (!Se || N % 1.4 < 0.12) ? 4 : 0),
      typing > 0 &&
        Se &&
        ((typing -= Q),
        (keyTimer -= Q),
        keyTimer < 0 && ((keyDepth[Math.floor(Math.random() * 70)] = 0.004), (keyTimer = 0.08))));
    let ln = !1;
    for (let Ee = 0; Ee < 70; Ee++)
      keyDepth[Ee] > 0 && ((keyDepth[Ee] = Math.max(0, keyDepth[Ee] - Q * 0.045)), placeKey(Ee), (ln = !0));
    (ln && (keys.instanceMatrix.needsUpdate = !0),
      (puffAge += Q),
      puffs.forEach((Ee, rt) => {
        let dt = puffAge / 0.9;
        (Ee.position.set(0.14 + dt * 0.12, 1.3 + (rt - 2.5) * 0.05 * (0.4 + dt), -1.46 + Math.sin(rt * 9) * 0.1 * dt),
          Ee.scale.setScalar(0.05 + dt * 0.14),
          (Ee.material.opacity = dt < 1 && Se ? (1 - dt) * 0.5 : 0),
          (Ee.visible = Ee.material.opacity > 0.005));
      }));
    let Nn = 192 + ee * 173 + props.minutes(Q),
      gi = Se ? Math.floor(N) + Math.min(1, (N % 1) / 0.08) * 1 : 0;
    ((nodes.hand_h.rotation.z = -rad(Nn * 0.5)),
      (nodes.hand_m.rotation.z = -rad(Nn * 6)),
      (nodes.hand_s.rotation.z = -rad(gi * 6)));
    rustle *= Math.exp(-2.6 * Q);
    for (let Ee = 0; Ee < 17; Ee++) {
      let rt = `leaf${Ee}`,
        air = wind.u.value,
        dt = Se * (rad(0.7 + 1.9 * air.x) * (Math.sin(air.y * 2.6 + Ee * 0.7) * 0.6 + Math.sin(air.y * 4.1 + Ee * 1.9) * 0.4) + rad(9) * rustle * Math.sin(N * 13 + Ee * 2.1));
      turn(rt, Ee % 2 ? AXIS_X : AXIS_Z, dt);
    }
    if (ee > 0.97 && !mourned) (mourned = true), props.morning();
    if (ee < 0.5) mourned = false;
    (audio.tick(ee),
      ext.before(scene),
      composer.render(),
      ext.after(scene));
    // Gaps over 250 ms are a throttled tab or a hiccup, not a slow GPU.
    // An average, because a GPU that misses vsync alternates between quick and slow frames.
    if (rawDt < 0.25) {
      frameAverage += (rawDt - frameAverage) * 0.03;
      if (frameAverage > 0.029) {
        frameAverage = 0.016;
        tooSlow = true;
      }
    }
  }
  /**
   * Compile everything a scene needs at once, off the main thread, instead of one stall per material at first draw.
   * The target matters: three builds a different program for the screen than for the composer's buffers.
   */
  async function compile(what, eye, target = composer.renderTarget1) {
    renderer.setRenderTarget(target);
    renderer.compile(what, eye);
    renderer.setRenderTarget(null);
    // Every program, not one per material: a material drawn both plain and instanced has two.
    const started = performance.now();
    while (!renderer.info.programs.every((p) => p.isReady()) && performance.now() - started < 15000)
      await new Promise((next) => setTimeout(next, 8));
  }
  /** Stand-ins that carry the full-screen passes' materials through the compiler. */
  function passes(...materials) {
    const stage = new Scene();
    const quad = new PlaneGeometry(2, 2);
    for (const material of materials) stage.add(new Mesh(quad, material));
    return stage;
  }
  /** Get another scene ready while the page is idle: its programs first, then its textures one at a time. */
  async function warm(view) {
    await compile(view.scene, view.camera);
    const maps = new Set();
    view.scene.traverse(({ material }) => {
      for (const m of [].concat(material ?? []))
        for (const value of [...Object.values(m), ...Object.values(m.uniforms ?? {}).map((u) => u.value)])
          if (value?.isTexture && !value.isRenderTargetTexture && value.image) maps.add(value);
    });
    for (const map of maps) {
      await new Promise(requestAnimationFrame);
      renderer.initTexture(map);
    }
  }

  const props = createProps({
    nodes,
    scene,
    state,
    still,
    piece: pieceOf,
    blobs,
    posterExtra: [posterPrint, glosses[2]],
    wood: { map: textures.timber, normal: normalMaps.timber },
    aniso: maxAniso,
    dusk: uDawn,
    lamp: toggleLamp,
    visit: ext.visit,
    say: (who, text, ms) => state.onSay?.(who, text, ms),
    press(i) {
      audio.play('key');
      if (i < 0) return;
      keyDepth[i] = 0.0045;
      placeKey(i);
      keys.instanceMatrix.needsUpdate = true;
    },
  });
  terminal = props.terminal;
  const before = new Set();
  scene.traverse((o) => before.add(o));
  ext.build({ scene, renderer, tex: textures, normal: normalMaps, rough: roughMaps, board });
  // The reflections are baked without the machine, but with its lamps present and dark and a black stand-in
  // environment: that way the bake and the real picture share one set of programs instead of compiling two.
  const added = [];
  const lamps = [];
  scene.traverse((o) => {
    if (before.has(o)) return;
    if (o.isLight) lamps.push([o, o.intensity]);
    else added.push(o);
  });
  const blank = pmrem.fromScene(new Scene(), 0, 0.03, 20, { size: 128 });
  scene.environment = glossMaterial.envMap = blank.texture;
  await Promise.all([
    compile(scene, camera),
    compile(
      passes(bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial),
      camera,
    ),
    compile(passes(grade.material), camera, null),
  ]);
  added.forEach((o) => o.layers.disable(0));
  lamps.forEach(([o]) => (o.intensity = 0));
  scene.environmentIntensity = 0;
  ((hemi.intensity = 0.9), (sun.intensity = 0));
  let envNight = bakeEnvironment(0);
  ((sun.intensity = 2.4), (hemi.intensity = 1.5));
  let envDawn = bakeEnvironment(1);
  added.forEach((o) => o.layers.enable(0));
  lamps.forEach(([o, intensity]) => (o.intensity = intensity));
  return (
    (uDawn.value = 0),
    (sun.intensity = 0),
    (scene.environment = glossMaterial.envMap = envNight),
    blank.dispose(),
    tween(pose, {
      chair: 0,
      duration: 2.4,
      delay: 1,
      ease: 'power3.out',
      onComplete: () => {
        chairSpring.v += 0.5;
      },
    }),
    {
      render: render,
      warm,
      debug: { scene, camera, renderer, composer, nodes, bakedMats, dynMats },
      calibrate,
      quality: () => ({ level, pixelRatio, ...LADDER[level] }),
      resize: resize,
      setBeat: setBeat,
      drawScreen: drawScreen,
      board,
      holding: holding,
      approve: approveLever,
      reset: reset,
      trays: () => setTrays(traysOpen),
      view: viewMode,
      lamp(on) {
        lampOn = on ? 1 : 0;
      },
      pick: pick,
      onPane,
      props,
      rub: pane.rub,
      hover,
      swivel(by) {
        swivel.v += by;
      },
      act: act,
      showLog(N) {
        ((shownLog = N), (typed = LOG_LINES.length), (underline = 1), drawScreen());
      },
      release() {
        state.healed ||
          tween(pose, {
            lever: -170,
            duration: 0.5,
            ease: 'back.out(2)',
          });
      },
      info: () => ({
        calls: renderer.info.render.calls,
        tris: renderer.info.render.triangles,
      }),
    }
  );
}
