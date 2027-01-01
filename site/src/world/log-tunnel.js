import {
  CanvasTexture,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { audio } from './audio.js';

// The inside of the failed deploy's log: a square corridor whose walls are log lines.
const ROWS = 64; // distinct lines in the atlas
const LINE_H = 0.2;
const LINE_W = LINE_H * 32;
const HALF_W = 3.1;
const HALF_H = 2.05;
const SEGMENTS = 20;
export const DEPTH = SEGMENTS * LINE_W;

const hash = (n) => (Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) >>> 0).toString(16).padStart(8, '0');
const SOURCES = [
  (i) => `[build]  compiled src/checkout/step-${i}.ts in ${12 + ((i * 37) % 90)}ms`,
  (i) => `[cache]  restored layer sha256:${hash(i)}${hash(i + 9)}`,
  (i) => `[test]   suite payments/${['refund', 'cart', 'tax', 'webhook'][i % 4]} passed (${8 + (i % 30)} assertions)`,
  (i) => `[push]   uploading blob ${hash(i * 7)} ${(i * 13) % 97}%`,
  (i) => `[k8s]    waiting for rollout: ${i % 3} of 3 replicas available`,
  (i) =>
    `[deps]   resolved package ${['express', 'react', 'zod', 'undici', 'pino'][i % 5]}@${(i % 6) + 1}.${i % 11}.${i % 4}`,
  (i) => `[warn]   readiness probe slow on api-${hash(i).slice(0, 4)}, retrying`,
  (i) => `[docker] step ${(i % 14) + 1}/14 : COPY --from=build /app/dist ./dist`,
];

function drawAtlas() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = ROWS * 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.font = '400 40px "JetBrains Mono"';
  g.textBaseline = 'middle';
  for (let i = 0; i < ROWS; i++) {
    const n = i * 5 + 3;
    const second = String((i * 7) % 60).padStart(2, '0');
    // Pad with trace ids so every line reaches the end of its strip and the walls have no holes.
    const line = `03:11:${second} ${SOURCES[i % SOURCES.length](n)}  trace=${hash(n * 3)}${hash(n * 11)}${hash(n * 17)}`;
    g.fillText(line.slice(0, 84), 8, i * 64 + 34);
  }
  return new CanvasTexture(c);
}

export function createLogTunnel(maxAniso = 8) {
  const scene = new Scene();
  const base = new Color('#071418');
  scene.background = base;
  const camera = new PerspectiveCamera(62, 1, 0.05, 140);
  const root = new Group();
  scene.add(root);

  const atlas = drawAtlas();
  atlas.anisotropy = maxAniso;

  const walls = [];
  const wall = (count, place) => {
    for (let r = 0; r < count; r++) for (let s = 0; s < SEGMENTS; s++) walls.push(place(r, -(s + 0.5) * LINE_W));
  };
  const V = (x, y, z) => new Vector3(x, y, z);
  const rowsY = Math.floor((HALF_H * 2) / LINE_H) - 1;
  const rowsX = Math.floor((HALF_W * 2) / LINE_H) - 1;
  const at = (n, r) => (r - (n - 1) / 2) * LINE_H;
  wall(rowsY, (r, z) => [V(0, 0, -1), V(0, 1, 0), V(-HALF_W, at(rowsY, r), z)]);
  wall(rowsY, (r, z) => [V(0, 0, 1), V(0, 1, 0), V(HALF_W, at(rowsY, r), z)]);
  wall(rowsX, (r, z) => [V(0, 0, -1), V(-1, 0, 0), V(at(rowsX, r), -HALF_H, z)]);
  wall(rowsX, (r, z) => [V(0, 0, -1), V(1, 0, 0), V(at(rowsX, r), HALF_H, z)]);

  const lineCount = walls.length;
  const seeds = new Float32Array(lineCount * 2);
  const uniforms = {
    map: { value: atlas },
    scan: { value: 0 },
    dim: { value: 1 },
    twist: { value: 0 },
    alarm: { value: 0 },
    torch: { value: new Vector3(0, 0, 0) }, // where the pointer is on screen, and how bright
    aspect: { value: 1 },
    pulse: { value: -99 },
  };
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec2 seed;
      uniform float twist;
      varying vec2 vUv; varying vec2 vSeed; varying float vZ; varying float vDist; varying vec3 vClip;
      void main(){
        vUv = vec2(uv.x, (uv.y + ${ROWS - 1}. - seed.x) / ${ROWS}.);
        vSeed = seed;
        vec4 w = instanceMatrix * vec4(position, 1.);
        vec4 mv = modelViewMatrix * w;
        vZ = -w.z; vDist = -mv.z;
        float a = vDist * vDist * .0009 * twist;              // the corridor winds up ahead of you
        mv.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * mv.xy;
        mv.x += sin(vDist * .06) * vDist * .035 * twist;
        gl_Position = projectionMatrix * mv; vClip = gl_Position.xyw;
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform float scan, dim, alarm, pulse, aspect; uniform vec3 torch;
      varying vec2 vUv; varying vec2 vSeed; varying float vZ; varying float vDist; varying vec3 vClip;
      void main(){
        float ink = texture2D(map, vUv).a;
        bool warn = mod(vSeed.x, 8.) == 6.;
        vec3 c = mix(vec3(.13,.30,.30), vec3(.34,.62,.58), vSeed.y);
        if (warn) c = vec3(.85,.55,.18);
        float ring = exp(-pow((vZ - scan) * .55, 2.));        // the reader's lamp sweeping the lines
        c += vec3(1.5,1.05,.5) * ring;
        vec2 off = (vClip.xy / vClip.z - torch.xy) * vec2(aspect, 1.);
        float lamp = exp(-dot(off, off) * 9.) * torch.z;      // yours, wherever you point it
        c += c * lamp * 2.6 + vec3(.30,.36,.30) * lamp;
        float shot = (vDist - pulse) * .32; c += vec3(.35,1.5,1.25) * exp(-shot * shot);
        c = mix(c, vec3(.9,.16,.08), alarm * (.35 + .4 * vSeed.y));
        float fog = exp(-vDist * .034) * smoothstep(.1, 1.6, vDist);
        gl_FragColor = vec4(c * dim, ink * fog);
      }`,
  });
  const mesh = new InstancedMesh(new PlaneGeometry(LINE_W * 0.985, LINE_H, 24, 1), material, lineCount);
  mesh.frustumCulled = false;
  const m = new Matrix4();
  walls.forEach(([x, y, p], i) => {
    m.makeBasis(x, y, x.clone().cross(y)).setPosition(p);
    mesh.setMatrixAt(i, m);
    seeds[i * 2] = (i * 29 + ((i / SEGMENTS) | 0) * 7) % ROWS;
    seeds[i * 2 + 1] = MathUtils.seededRandom(i + 1);
  });
  mesh.geometry.setAttribute('seed', new InstancedBufferAttribute(seeds, 2));
  root.add(mesh);

  // The one line that matters, standing across the end of the corridor.
  const card = document.createElement('canvas');
  card.width = 2048;
  card.height = 1024;
  const cardTexture = new CanvasTexture(card);
  cardTexture.colorSpace = SRGBColorSpace;
  cardTexture.anisotropy = maxAniso;
  const cardMaterial = new MeshBasicMaterial({ map: cardTexture, transparent: true, opacity: 0, depthWrite: false });
  const line = new Mesh(new PlaneGeometry(5.6, 2.8), cardMaterial);
  line.position.set(0, 0, -DEPTH);
  root.add(line);

  function setLine(text, hit) {
    const g = card.getContext('2d');
    g.clearRect(0, 0, 2048, 1024);
    const size = text.length > 150 ? 82 : 124;
    const lead = size * 1.34;
    g.font = `400 ${size}px "JetBrains Mono"`;
    g.textBaseline = 'middle';
    const from = hit ? text.indexOf(hit) : -1;
    // Word wrap, remembering which characters belong to the matched phrase.
    const rows = [[]];
    let used = 0;
    let index = 0;
    for (const word of text.split(/(\s+)/)) {
      const w = g.measureText(word).width;
      if (used + w > 1960 && word.trim()) {
        rows.push([]);
        used = 0;
      }
      rows
        .at(-1)
        .push({ word, x: used + 40, w, hot: from >= 0 && index < from + hit.length && index + word.length > from });
      used += w;
      index += word.length;
    }
    const shown = rows.slice(0, 7);
    const top = 512 - ((shown.length - 1) * lead) / 2;
    shown.forEach((row, i) => {
      for (const { word, x, w, hot } of row) {
        const y = top + i * lead;
        if (hot) {
          g.fillStyle = '#ff5a3c';
          g.fillRect(x - 10, y - lead * 0.44, w + 20, lead * 0.86);
        }
        g.fillStyle = hot ? '#1b0300' : '#ffb9ab';
        g.fillText(word, x, y + 4);
      }
    });
    cardTexture.needsUpdate = true;
  }

  const { smoothstep, lerp, clamp } = MathUtils;
  const START = -1;
  const READ = -DEPTH + 5.2;
  let sweep = 0;

  /** p: 0..1 through the section. Returns the scene and camera to draw. */
  function frame(time, dt, aspect, p, pointer, still, pointing) {
    const fly = clamp(p / 0.66, 0, 1);
    const eased = fly * fly * (3 - 2 * fly);
    const settle = smoothstep(p, 0.6, 0.88);
    const through = Math.pow(clamp((p - 0.88) / 0.12, 0, 1), 2.4);
    const z = lerp(START, READ + 1.6, eased) - settle * 1.6 - through * 7;
    const narrow = Math.max(1, 1.45 / aspect); // phones: keep the red line inside the frame
    camera.position.set(
      pointer.x * 0.35 * (1 - settle),
      -pointer.y * 0.22 * (1 - settle),
      z + (narrow - 1) * 4.6 * settle * (1 - through),
    );
    camera.rotation.set(0, 0, still ? 0 : Math.sin(eased * Math.PI) * 0.7);
    camera.fov = 62 + Math.sin(fly * Math.PI) * 26;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    if (!still) sweep = (sweep + dt * 26) % (DEPTH + 30);
    uniforms.scan.value = still ? -99 : -z + ((sweep * 1.0) % 46);
    const { torch, pulse } = uniforms;
    torch.value.set(pointer.x, -pointer.y, torch.value.z + ((pointing && !still ? 1 : 0) - torch.value.z) * (1 - Math.exp(-4 * dt)));
    uniforms.aspect.value = aspect;
    if (pulse.value > -50) pulse.value = pulse.value > 90 ? -99 : pulse.value + dt * 46;
    uniforms.twist.value = still ? 0 : Math.sin(fly * Math.PI);
    uniforms.dim.value = lerp(1, 0.38, settle);
    uniforms.alarm.value = smoothstep(p, 0.5, 0.8) * 0.8;
    cardMaterial.opacity = smoothstep(p, 0.46, 0.64);
    return { scene, camera, look: ['log', 'log', 0] };
  }

  const linesPassed = (p) => {
    const fly = clamp(p / 0.66, 0, 1);
    return Math.round(lineCount * fly * fly * (3 - 2 * fly));
  };

  return {
    scene,
    camera,
    frame,
    setLine,
    linesPassed,
    lineCount,
    pick: () => ({ id: 'tunnel' }),
    act() {
      uniforms.pulse.value = 0;
      audio.play('ping');
    },
    hint: () => 'The pointer is your torch. Click to send a pulse.',
  };
}
