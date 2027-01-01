import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NormalBlending,
  PMREMGenerator,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import gsap from 'gsap';
import { audio } from './audio.js';
import { clear, patina } from './surface.js';

var v3 = (r = 0, e = 0, t = 0) => new Vector3(r, e, t),
  { lerp: mix, clamp: clampM, damp: dampM } = MathUtils,
  PI = Math.PI,
  STATIONS = [
    [-5.2, 3.6],
    [-2.6, 2.95],
    [0, 2.3],
    [2.6, 1.65],
    [5.2, 1],
  ],
  STAGE_NAMES = ['Code Integration', 'Build', 'Test', 'Containerize', 'Deploy'],
  READERS = [
    ['Bedrock Nova', 16751150],
    ['Ollama', 3526911],
    ['Local rules', 10285658],
  ],
  RED = 16730668,
  GREEN = 4841596,
  SCALE = 0.088,
  MACHINE_POS = new Vector3(3.47, 0.79, -3.2),
  MACHINE_ROT = 0,
  UP = new Vector3(0, 1, 0);
export function createMachine({ scene: r, renderer: e }, state) {
  let still = state.still,
    root = new Group();
  (root.scale.setScalar(SCALE), root.position.copy(MACHINE_POS), (root.rotation.y = MACHINE_ROT), r.add(root));
  let aniso = Math.min(8, e.capabilities.getMaxAnisotropy()),
    envMap;
  {
    let B = new Scene();
    B.add(
      new Mesh(
        new BoxGeometry(20, 14, 20),
        new MeshBasicMaterial({
          color: 2759700,
          side: BackSide,
        }),
      ),
    );
    let z = (re, x, C, F, V, U, oe = 16777215) => {
      let ce = new Mesh(
        new PlaneGeometry(re, x),
        new MeshBasicMaterial({
          color: new Color(oe).multiplyScalar(U),
          side: DoubleSide,
        }),
      );
      (ce.position.set(C, F, V), ce.lookAt(0, 0, 0), B.add(ce));
    };
    (z(9, 4, -1, 6.6, 2, 4, 16770756),
      z(2, 9, -8, 1, 3, 2, 16767400),
      z(1.2, 9, 8, 1, -1, 2.5, 16756848),
      z(7, 2.5, 3, 2, 9, 1.2, 16773340),
      z(12, 1.5, 0, -4, 8, 0.8, 16751189));
    let j = new PMREMGenerator(e);
    ((envMap = j.fromScene(B, 0.03).texture), j.dispose());
  }
  let seed = 7,
    random = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    canvasTexture = (B, z, j, re = !0) => {
      let x = document.createElement('canvas');
      ((x.width = B), (x.height = z), j(x.getContext('2d'), B, z));
      let C = new CanvasTexture(x);
      return (re && (C.colorSpace = SRGBColorSpace), (C.wrapS = C.wrapT = RepeatWrapping), (C.anisotropy = aniso), C);
    },
    woodTexture = (B, z, j) =>
      canvasTexture(1024, 512, (re, x, C) => {
        ((re.fillStyle = B), re.fillRect(0, 0, x, C));
        for (let F = 0; F < j; F++) {
          let V = random() * C,
            U = 4 + random() * 14,
            oe = 1 + random() * 2,
            ce = random() * 7;
          ((re.strokeStyle = z),
            (re.globalAlpha = 0.08 + random() * 0.34),
            (re.lineWidth = 0.6 + random() * (random() < 0.1 ? 7 : 2.2)),
            re.beginPath());
          for (let de = 0; de <= x; de += 16) {
            let _e = V + Math.sin((de / x) * PI * oe + ce) * U + Math.sin((de / x) * PI * 9 + ce) * 1.5;
            de ? re.lineTo(de, _e) : re.moveTo(de, _e);
          }
          re.stroke();
        }
        re.globalAlpha = 0.12;
        for (let F = 0; F < 5e3; F++)
          ((re.fillStyle = random() < 0.5 ? z : '#fff'), re.fillRect(random() * x, random() * C, 2 + random() * 7, 1));
      }),
    walnutTex = woodTexture('#6b4024', '#2a1408', 260),
    oakTex = woodTexture('#d9b27c', '#8d6236', 120),
    brushedTex = canvasTexture(
      512,
      512,
      (B, z, j) => {
        ((B.fillStyle = '#777'), B.fillRect(0, 0, z, j));
        for (let re = 0; re < 2600; re++) {
          let x = (70 + random() * 110) | 0;
          ((B.fillStyle = `rgb(${x},${x},${x})`), B.fillRect(random() * z, random() * j, 40 + random() * 200, 1));
        }
      },
      !1,
    ),
    marbleTex = canvasTexture(512, 256, (B, z, j) => {
      ((B.fillStyle = '#f4f6fb'), B.fillRect(0, 0, z, j));
      for (let [re, x, C] of [
        ['#2b57e8', 70, 30],
        ['#2b57e8', 180, 22],
        ['#e9a93c', 125, 44],
      ]) {
        ((B.strokeStyle = re), (B.lineWidth = re === '#e9a93c' ? 12 : 26), B.beginPath());
        for (let F = 0; F <= z; F += 8) {
          let V = x + Math.sin((F / z) * PI * 4) * C;
          F ? B.lineTo(F, V) : B.moveTo(F, V);
        }
        B.stroke();
      }
    }),
    walnut = new MeshPhysicalMaterial({
      map: walnutTex,
      roughness: 0.42,
      clearcoat: 0.5,
      clearcoatRoughness: 0.25,
      bumpMap: walnutTex,
      bumpScale: 0.6,
    }),
    oak = new MeshPhysicalMaterial({
      map: oakTex,
      roughness: 0.55,
      clearcoat: 0.25,
      clearcoatRoughness: 0.4,
      bumpMap: oakTex,
      bumpScale: 0.5,
    }),
    brass = new MeshPhysicalMaterial({
      color: 14922588,
      metalness: 1,
      roughness: 0.55,
      roughnessMap: brushedTex,
      envMapIntensity: 0.9,
    }),
    steel = new MeshStandardMaterial({
      color: 14673134,
      metalness: 1,
      roughness: 0.2,
    }),
    dark = new MeshStandardMaterial({
      color: 1843248,
      metalness: 0.7,
      roughness: 0.45,
    }),
    glass = new MeshPhysicalMaterial({
      color: 16777215,
      metalness: 0,
      roughness: 0.04,
      transparent: !0,
      opacity: 0.2,
      clearcoat: 1,
      envMapIntensity: 2.2,
      side: DoubleSide,
      depthWrite: !1,
    }),
    lensGlass = glass.clone();
  Object.assign(lensGlass, {
    iridescence: 1,
    iridescenceIOR: 1.35,
    iridescenceThicknessRange: [180, 420],
    opacity: 0.3,
  });
  patina(brass, { scale: 1.6, wear: 0.62 });
  patina(steel, { scale: 1.9, wear: 0.5 });
  patina(dark, { scale: 1.4, wear: 0.7 });
  clear(glass, 0.02, 0.62);
  clear(lensGlass, 0.05, 0.75);
  let add = (B, z, j = 0, re = 0, x = 0, C = root, F = !0) => {
      let V = new Mesh(B, z);
      return (
        V.position.set(j, re, x),
        (V.castShadow = F && !z.transparent),
        (V.receiveShadow = !z.transparent),
        C.add(V),
        V
      );
    },
    box = (B, z, j, re = 0.04) => new RoundedBoxGeometry(B, z, j, 3, Math.min(re, B / 2.1, z / 2.1, j / 2.1)),
    cyl = (B, z, j = 32, re = B) => new CylinderGeometry(re, B, z, j),
    group = (B = 0, z = 0, j = 0, re = root) => {
      let x = new Group();
      return (x.position.set(B, z, j), re.add(x), x);
    },
    plate = (B, z, j, re, x, C, F, V = 58) => {
      let U = canvasTexture(640, Math.round((640 * j) / z), (ce, de, _e) => {
          let ze = ce.createLinearGradient(0, 0, de, _e);
          (ze.addColorStop(0, '#f0cd82'),
            ze.addColorStop(0.5, '#c9973f'),
            ze.addColorStop(1, '#e8bd68'),
            (ce.fillStyle = ze),
            ce.fillRect(0, 0, de, _e),
            (ce.strokeStyle = '#5d3f10'),
            (ce.lineWidth = 5),
            ce.strokeRect(14, 14, de - 28, _e - 28),
            (ce.fillStyle = '#2b1c05'),
            (ce.textAlign = 'center'),
            (ce.textBaseline = 'middle'));
          let Ge = V * 1.5;
          do ((ce.font = `800 ${Ge}px "Archivo Variable"`), (Ge -= 2));
          while (ce.measureText(B).width > de - 70);
          ce.fillText(B, de / 2, _e / 2 + 4);
        }),
        oe = new MeshStandardMaterial({
          map: U,
          metalness: 0.65,
          roughness: 0.38,
        });
      return add(box(z, j, 0.05, 0.02), [brass, brass, brass, brass, oe, brass], x, C, F, re);
    },
    hotspot = add(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({
        transparent: !0,
        opacity: 0,
        depthWrite: !1,
      }),
      0,
      -0.46,
      0,
      root,
      !1,
    );
  ((hotspot.visible = !1), add(box(14.6, 0.34, 3.5, 0.09), walnut, 0, -0.27, 0.1));
  for (let B of [-6.9, 6.9]) for (let z of [-1.3, 1.5]) add(cyl(0.11, 0.05), brass, B, -0.085, z);
  let trackPoints = [v3(-6.35, 4.12, 0)];
  (STATIONS.forEach(([B, z], j) => {
    if ((trackPoints.push(v3(B - 0.55, z, 0), v3(B, z, 0), v3(B + 0.55, z, 0)), j < 4)) {
      let [re, x] = STATIONS[j + 1];
      trackPoints.push(v3((B + re) / 2, (z + x) / 2 - 0.04, j % 2 ? -0.42 : 0.42));
    }
  }),
    trackPoints.push(
      v3(6.2, 0.74, 0),
      v3(6.75, 0.66, -0.6),
      v3(6.3, 0.78, -1.2),
      v3(3, 1.82, -1.25),
      v3(-3, 3.6, -1.25),
      v3(-6.3, 4.58, -1.2),
      v3(-6.85, 4.45, -0.55),
    ));
  let track = new CatmullRomCurve3(trackPoints, !0, 'centripetal'),
    trackLength = track.getLength(),
    SAMPLES = 1200,
    trackSamples = track.getSpacedPoints(SAMPLES),
    nearestS = (B, z, j = 0) => {
      let re = 0,
        x = 1e9,
        C = v3(B, z, j);
      return (
        trackSamples.forEach((F, V) => {
          let U = F.distanceToSquared(C);
          U < x && ((x = U), (re = V));
        }),
        (re / SAMPLES) * trackLength
      );
    },
    stationS = STATIONS.map(([B, z]) => nearestS(B, z)),
    liftS = nearestS(6.75, 0.66, -0.6);
  {
    let B = v3(0, 1, 0),
      z = v3(),
      j = [[], []];
    for (let U = 0; U < 360; U++) {
      let oe = U / 360,
        ce = track.getPointAt(oe),
        de = track.getTangentAt(oe);
      (z.crossVectors(de, B).normalize(),
        j[0].push(
          ce
            .clone()
            .addScaledVector(z, 0.115)
            .add(v3(0, -0.11, 0)),
        ),
        j[1].push(
          ce
            .clone()
            .addScaledVector(z, -0.115)
            .add(v3(0, -0.11, 0)),
        ));
    }
    for (let U of j) add(new TubeGeometry(new CatmullRomCurve3(U, !0), 520, 0.026, 8, !0), brass);
    let re = 150,
      x = new InstancedMesh(new RoundedBoxGeometry(0.07, 0.035, 0.32, 1, 0.012), walnut, re),
      C = new Matrix4(),
      F = new Quaternion(),
      V = v3(1, 1, 1);
    for (let U = 0; U < re; U++) {
      let oe = U / re,
        ce = track.getPointAt(oe),
        de = track.getTangentAt(oe);
      (F.setFromUnitVectors(v3(1, 0, 0), de), x.setMatrixAt(U, C.compose(ce.clone().add(v3(0, -0.155, 0)), F, V)));
    }
    ((x.castShadow = !0), root.add(x));
  }
  let post = (B, z, j) => {
    let re = z + 0.1;
    (add(box(0.13, re, 0.13, 0.02), oak, B, re / 2 - 0.1, j),
      add(cyl(0.11, 0.04), brass, B, -0.08, j),
      (add(cyl(0.028, 0.02), brass, B, z - 0.28, j + 0.075).rotation.x = PI / 2));
  };
  STATIONS.forEach(([B, z]) => {
    for (let j of [-0.5, 0.5])
      (post(B + j, z - 0.2, -0.3), add(box(0.09, 0.07, 0.4, 0.02), brass, B + j, z - 0.2, -0.12));
  });
  for (let B of [-4.4, -1.6, 1.4, 4.2]) {
    let z = trackSamples.reduce(
      (j, re) => (re.z < -1 && Math.abs(re.x - B) < Math.abs(j.x - B) ? re : j),
      v3(99, 0, 0),
    ).y;
    post(B, z - 0.18, -1.42);
  }
  let gears = [
      [6.55, 0.95, -1.45, 0.42],
      [-6.55, 4.5, -1.45, 0.42],
    ].map(([B, z, j, re]) => {
      let x = group(B, z, j);
      add(new TorusGeometry(re, 0.07, 12, 48), brass, 0, 0, 0, x);
      for (let C = 0; C < 6; C++) add(box(re * 2, 0.07, 0.07, 0.02), brass, 0, 0, 0, x).rotation.z = (C * PI) / 6;
      for (let C = 0; C < 18; C++) {
        let F = (C / 18) * PI * 2;
        add(box(0.09, 0.12, 0.1, 0.015), brass, Math.cos(F) * (re + 0.09), Math.sin(F) * (re + 0.09), 0, x).rotation.z =
          F - PI / 2;
      }
      return ((add(cyl(0.09, 0.2), steel, 0, 0, 0, x).rotation.x = PI / 2), post(B, z - 0.3, j - 0.18), x);
    }),
    beads = new InstancedMesh(new SphereGeometry(0.05, 10, 8), dark, 46);
  root.add(beads);
  let lamps = [],
    gates = [],
    stations = [];
  STATIONS.forEach(([B, z], j) => {
    plate(STAGE_NAMES[j], 1.55, 0.34, root, B, 0.09, 1.3).rotation.x = -0.5;
    let re = new MeshStandardMaterial({
      color: 2238520,
      emissive: 0,
      roughness: 0.15,
      metalness: 0.1,
    });
    (add(cyl(0.12, 0.07), brass, B + 0.5, z + 0.02, -0.3),
      add(new SphereGeometry(0.095, 24, 16, 0, PI * 2, 0, PI / 2), re, B + 0.5, z + 0.05, -0.3),
      lamps.push(re));
    let x = group(B + 0.27, z - 0.13, 0);
    (add(box(0.05, 0.36, 0.42, 0.02), brass, 0, 0.18, 0, x),
      (add(cyl(0.035, 0.5), steel, 0, 0, 0, x).rotation.x = PI / 2),
      (x.rotation.z = -PI / 2),
      gates.push(x),
      stations.push(group(B, z, 0)));
  });
  {
    let B = stations[0],
      z = [v3(-1.15, 0.75, -0.75), v3(-0.75, 0.3, -0.45), v3(-0.35, 0.02, -0.04), v3(0, -0.01, 0)];
    for (let j of [-0.1, 0.1])
      add(
        new TubeGeometry(new CatmullRomCurve3(z.map((re) => re.clone().add(v3(j * 0.6, -0.11, j)))), 40, 0.024, 8),
        brass,
        0,
        0,
        0,
        B,
      );
    (add(new SphereGeometry(0.13, 24, 16), steel, -1.02, 0.63, -0.68, B),
      (B.userData.blade = add(box(0.42, 0.04, 0.05, 0.015), steel, -0.3, 0.14, -0.1, B)));
  }
  let legs = (B, z, j = dark) => {
    for (let re of [-0.34, 0.34]) add(cyl(0.035, z), j, 0, z / 2 - 0.18, re, B);
    add(box(0.3, 0.1, 0.82, 0.03), walnut, 0, z - 0.16, 0, B);
  };
  {
    let B = stations[1];
    legs(B, 1.25, steel);
    let z = group(0, 0.62, 0, B);
    (add(cyl(0.17, 0.2), brass, 0, 0, 0, z),
      add(cyl(0.19, 0.05), steel, 0, -0.12, 0, z),
      add(cyl(0.05, 0.5), steel, 0, 0.3, 0, z));
    let j = [];
    for (let x = 0; x <= 120; x++) {
      let C = (x / 120) * PI * 2 * 6;
      j.push(v3(Math.cos(C) * 0.085, (x / 120) * 0.32, Math.sin(C) * 0.085));
    }
    let re = add(new TubeGeometry(new CatmullRomCurve3(j), 240, 0.014, 6), steel, 0, 0.72, 0, B);
    B.userData = {
      head: z,
      spring: re,
    };
  }
  {
    let B = stations[2],
      z = canvasTexture(256, 256, (C) => {
        ((C.fillStyle = '#f5f1e6'), C.fillRect(0, 0, 256, 256), C.translate(128, 128));
        for (let F = -6; F <= 6; F++)
          (C.save(),
            C.rotate(F * 0.34),
            (C.fillStyle = F > 2 ? '#d8331c' : F < -2 ? '#1f8a48' : '#222'),
            C.fillRect(-3, -112, 6, F % 3 ? 14 : 26),
            C.restore());
        ((C.fillStyle = '#222'),
          (C.font = '800 30px "Archivo Variable"'),
          (C.textAlign = 'center'),
          C.fillText('TEST', 0, 62));
      }),
      j = group(0, 0.95, -0.3, B);
    ((add(cyl(0.36, 0.1, 48), brass, 0, 0, 0, j).rotation.x = PI / 2),
      add(
        new CircleGeometry(0.31, 48),
        new MeshStandardMaterial({
          map: z,
          roughness: 0.5,
        }),
        0,
        0,
        0.052,
        j,
        !1,
      ));
    let re = group(0, 0, 0.075, j);
    (add(
      box(0.022, 0.27, 0.012, 0.004),
      new MeshStandardMaterial({
        color: 12858399,
      }),
      0,
      0.11,
      0,
      re,
    ),
      (add(cyl(0.04, 0.04), brass, 0, 0, 0, re).rotation.x = PI / 2),
      add(new CircleGeometry(0.32, 48), glass, 0, 0, 0.105, j, !1),
      add(cyl(0.035, 0.9), steel, 0, -0.6, -0.02, j));
    let x = [-1, 1].map((C) => {
      let F = group(0, 0.22, C * 0.36, B);
      return (
        add(box(0.07, 0.36, 0.05, 0.02), brass, 0, -0.1, 0, F),
        add(new SphereGeometry(0.055, 16, 12), steel, 0, -0.26, -C * 0.02, F),
        F
      );
    });
    B.userData = {
      needle: re,
      jaws: x,
    };
  }
  {
    let B = stations[3],
      z = group(0, 0.06, 0, B);
    add(box(0.62, 0.52, 0.56, 0.05), glass, 0, 0, 0, z, !1);
    for (let re of [-0.31, 0.31]) for (let x of [-0.28, 0.28]) add(cyl(0.022, 0.54), brass, re, 0, x, z);
    for (let re of [-0.27, 0.27]) for (let x of [-0.28, 0.28]) add(box(0.66, 0.035, 0.035, 0.01), brass, 0, re, x, z);
    let j = group(0, 0.62, -0.28, B);
    (add(box(0.7, 0.06, 0.6, 0.02), walnut, 0, 0, 0.28, j),
      (add(cyl(0.03, 0.72), brass, 0, 0, 0, j).rotation.z = PI / 2),
      post(2.6, 1.65 + 0.5, -0.62),
      (B.userData = {
        cage: z,
        lid: j,
      }));
  }
  {
    let B = stations[4];
    legs(B, 1.45, steel);
    let z = group(0, 1.18, 0, B),
      j = [
        [0, 0],
        [0.08, -0.01],
        [0.16, -0.07],
        [0.19, -0.2],
        [0.21, -0.32],
        [0.29, -0.42],
        [0.31, -0.45],
        [0.27, -0.45],
        [0.2, -0.36],
        [0.15, -0.2],
        [0.09, -0.09],
        [0, -0.07],
      ].map((re) => new Vector2(...re));
    (add(new LatheGeometry(j, 48), brass, 0, 0, 0, z),
      add(new SphereGeometry(0.055, 16, 12), steel, 0, -0.4, 0, z),
      (B.userData = {
        bell: z,
      }));
  }
  add(cyl(0.045, 11.4), steel, 0, 5.3, -0.1).rotation.z = PI / 2;
  for (let B of [-5.8, 5.8]) (post(B, 5.3, -0.75), add(box(0.1, 0.1, 0.7, 0.03), brass, B, 5.3, -0.42));
  let readerRest = [-1.9, 0, 1.9],
    readers = READERS.map(([B, z], j) => {
      let re = group(readerRest[j], 5.3, -0.1);
      add(box(0.34, 0.2, 0.22, 0.05), brass, 0, 0, 0, re);
      for (let U of [-0.1, 0.1]) add(cyl(0.07, 0.05), dark, U, 0.12, 0, re).rotation.x = PI / 2;
      let x = add(cyl(0.022, 1), steel, 0, -0.5, 0, re),
        C = group(0, -0.62, 0, re),
        F = new MeshStandardMaterial({
          color: z,
          metalness: 0.55,
          roughness: 0.25,
          emissive: z,
          emissiveIntensity: 0.12,
        });
      return (
        add(new TorusGeometry(0.33, 0.05, 16, 56), F, 0, 0, 0, C),
        add(new CircleGeometry(0.31, 48), lensGlass, 0, 0, 0, C, !1),
        add(cyl(0.028, 0.16), brass, 0, 0.4, 0, C),
        plate(B, 0.95, 0.22, re, 0, -0.19, 0.17, 44),
        {
          car: re,
          rod: x,
          head: C,
          light: {
            intensity: 0,
          },
          rimM: F,
          x: readerRest[j],
          drop: 0,
        }
      );
    }),
    leverBase = group(6.45, -0.02, 1.05);
  add(box(0.55, 0.16, 0.5, 0.05), dark, 0, 0, 0, leverBase);
  for (let B of [-0.13, 0.13]) add(box(0.44, 0.22, 0.04, 0.015), brass, 0, 0.14, B, leverBase);
  let lever = group(0, 0.18, 0, leverBase);
  (add(cyl(0.045, 0.95), steel, 0, 0.47, 0, lever),
    add(
      new SphereGeometry(0.16, 32, 24),
      new MeshPhysicalMaterial({
        color: 13644060,
        roughness: 0.18,
        clearcoat: 1,
      }),
      0,
      1,
      0,
      lever,
    ),
    (add(cyl(0.08, 0.34), steel, 0, 0, 0, lever).rotation.x = PI / 2),
    (lever.rotation.z = 0.62),
    (plate('APPROVE', 0.8, 0.2, root, 6.45, 0.02, 1.72, 44).rotation.x = -0.9));
  let marbleMat = new MeshPhysicalMaterial({
      map: marbleTex,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.3,
      emissive: 0,
    }),
    marble = add(new SphereGeometry(0.16, 48, 32), marbleMat),
    extras = [0, 1, 2].map((B) => {
      let z = add(new SphereGeometry(0.16, 32, 20), marbleMat);
      return ((z.userData.off = ((B + 1) * trackLength) / 4), z);
    }),
    radialTexture = (B) =>
      canvasTexture(128, 128, (z) => {
        let j = z.createRadialGradient(64, 64, 0, 64, 64, 64);
        (B.forEach(([re, x]) => j.addColorStop(re, x)), (z.fillStyle = j), z.fillRect(0, 0, 128, 128));
      });
  {
    let B = radialTexture([
        [0, 'rgba(0,0,0,.75)'],
        [0.45, 'rgba(0,0,0,.35)'],
        [1, 'rgba(0,0,0,0)'],
      ]),
      z = new MeshBasicMaterial({
        map: B,
        transparent: !0,
        depthWrite: !1,
      }),
      j = root.children
        .filter((C) => C.isMesh && C.geometry.type === 'CylinderGeometry' && Math.abs(C.position.y + 0.08) < 0.02)
        .map((C) => [C.position.x, C.position.z, 0.55]);
    j.push([6.45, 1.05, 1.1]);
    let re = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-PI / 2), z, j.length),
      x = new Matrix4();
    (j.forEach(([C, F, V], U) => re.setMatrixAt(U, x.makeScale(V, 1, V).setPosition(C, -0.097, F))), root.add(re));
  }
  let glowTex = radialTexture([
      [0, 'rgba(255,255,255,.9)'],
      // falls off the way light does, so no glow ever shows the edge of its card
      [0.06, 'rgba(255,255,255,.62)'],
      [0.14, 'rgba(255,255,255,.30)'],
      [0.26, 'rgba(255,255,255,.12)'],
      [0.42, 'rgba(255,255,255,.045)'],
      [0.66, 'rgba(255,255,255,.012)'],
      [1, 'rgba(255,255,255,0)'],
    ]),
    glow = (B, z, j = 0, re = 0, x = 0) => {
      let C = new Sprite(
        new SpriteMaterial({
          map: glowTex,
          transparent: !0,
          opacity: 0,
          depthWrite: !1,
          blending: AdditiveBlending,
        }),
      );
      return (C.scale.setScalar(B), C.position.set(j, re, x), z.add(C), C);
    },
    lampGlows = STATIONS.map(([B, z]) => glow(0.85, root, B + 0.5, z + 0.08, -0.28)),
    failGlow = glow(1.3, root),
    readerGlows = readers.map((B) => {
      let z = glow(1.25, B.head, 0, 0, -0.05);
      return (z.material.color.copy(B.rimM.color), z);
    }),
    failLight = new PointLight(RED, 0, 3.6 * SCALE, 2);
  root.add(failLight);
  let particles = (B, z, j, re = 1) => {
      let x = new BufferGeometry(),
        C = new Float32Array(B * 3).fill(-99),
        F = new Float32Array(B * 3);
      (x.setAttribute('position', new BufferAttribute(C, 3)), x.setAttribute('color', new BufferAttribute(F, 3)));
      let V = new Points(
        x,
        new PointsMaterial({
          size: z * SCALE,
          map: glowTex,
          vertexColors: !0,
          transparent: !0,
          depthWrite: !1,
          blending: j,
          opacity: re,
        }),
      );
      return (
        (V.frustumCulled = !1),
        root.add(V),
        {
          p: V,
          pos: C,
          col: F,
          n: B,
          vel: new Float32Array(B * 3),
          life: new Float32Array(B),
          next: 0,
        }
      );
    },
    sparks = particles(220, 0.13, AdditiveBlending),
    confetti = particles(260, 0.11, NormalBlending),
    motes = particles(140, 0.045, AdditiveBlending, 0.4);
  for (let B = 0; B < motes.n; B++)
    (motes.pos.set([(random() - 0.5) * 15, random() * 6, (random() - 0.5) * 4], B * 3),
      motes.col.set([1, 0.93, 0.8], B * 3));
  let tmpColor = new Color();
  function burst(B, z, j, re, x, C) {
    if (!still) {
      for (let F = 0; F < j; F++) {
        let V = (B.next = (B.next + 1) % B.n),
          U = random() * PI * 2,
          oe = (0.25 + random() * 0.75) * x;
        (B.pos.set([z.x, z.y, z.z], V * 3),
          B.vel.set([Math.cos(U) * oe, C * (0.4 + random()), Math.sin(U) * oe * 0.7], V * 3),
          (B.life[V] = 0.7 + random() * 1.1),
          tmpColor.set(re[F % re.length]),
          B.col.set([tmpColor.r, tmpColor.g, tmpColor.b], V * 3));
      }
      B.p.geometry.attributes.color.needsUpdate = !0;
    }
  }
  function stepParticles(B, z, j, re) {
    for (let x = 0; x < B.n; x++) {
      if (B.life[x] <= 0) continue;
      B.life[x] -= z;
      let C = x * 3;
      if (B.life[x] <= 0) {
        B.pos[C + 1] = -99;
        continue;
      }
      B.vel[C + 1] -= j * z;
      for (let F = 0; F < 3; F++) ((B.vel[C + F] *= 1 - re * z), (B.pos[C + F] += B.vel[C + F] * z));
      B.pos[C + 1] < -0.06 && Math.abs(B.pos[C]) < 7.3 && ((B.pos[C + 1] = -0.06), (B.vel[C + 1] *= -0.35));
    }
    B.p.geometry.attributes.position.needsUpdate = !0;
  }
  {
    let B = new Map();
    for (let z of [...root.children]) {
      if (
        !z.isMesh ||
        z.isInstancedMesh ||
        z === hotspot ||
        Array.isArray(z.material) ||
        z.material.transparent ||
        z === marble ||
        extras.includes(z)
      )
        continue;
      z.userData.part = partOf(z);
      let j = z.material.uuid + z.castShadow + z.userData.part;
      (B.get(j) || B.set(j, []).get(j)).push(z);
    }
    for (let z of B.values()) {
      if (z.length < 2) continue;
      let j = z.map(
          (x) => (
            x.updateMatrix(),
            (x.geometry.index ? x.geometry.toNonIndexed() : x.geometry.clone()).applyMatrix4(x.matrix)
          ),
        ),
        re = new Mesh(mergeGeometries(j), z[0].material);
      ((re.castShadow = z[0].castShadow),
        (re.receiveShadow = !0),
        (re.userData.part = z[0].userData.part),
        root.add(re),
        z.forEach((x) => root.remove(x)));
    }
  }
  // --- exploded view: every direct child of the machine gets a place to fly to
  function partOf(m) {
    const type = m.geometry.type;
    if (type === 'TubeGeometry') return 'rails';
    if (m.position.y > 5) return 'gantry';
    if (m.position.y <= 0) return 'base';
    if (type === 'SphereGeometry') return 'lamp';
    return 'posts';
  }
  const railLift = new Vector3();
  const pieces = [];
  let explode = 0;
  const flights = {
    base: () => [0, 0, 0, 0],
    posts: () => [0, 1.1, -0.2, 0.05],
    plate: (p) => [p.x * 0.06, 0.9, 1.7, 0.1],
    lever: () => [1.1, 1, 0.8, 0.12],
    rails: () => [0, 2.3, 0, 0.12],
    gear: (p) => [Math.sign(p.x) * 1.25, 2.5, 0.3, 0.2],
    lamp: (p) => [p.x * 0.1, 2.9, -0.7, 0.24],
    station: (p) => [p.x * 0.1, 3.5, 1, 0.26],
    gantry: () => [0, 4.3, 0, 0.34],
    reader: (p) => [p.x * 0.45, 4.7, 0.9, 0.38],
  };
  function collectPieces() {
    const tag = (list, part) => list.forEach((o) => (o.userData.part = part));
    tag(stations, 'station');
    tag(gates, 'station');
    tag(gears, 'gear');
    tag(lampGlows, 'lamp');
    tag(
      readers.map((x) => x.car),
      'reader',
    );
    tag([leverBase], 'lever');
    for (const o of root.children) {
      if (o.isInstancedMesh && o !== beads && o !== contactShadows) o.userData.part = 'rails';
      if (Array.isArray(o.material)) o.userData.part = 'plate';
      const part = o.userData.part;
      if (!part || !flights[part]) continue;
      const [x, y, z, delay] = flights[part](o.position);
      pieces.push({ o, rest: o.position.clone(), to: new Vector3(x, y, z), delay });
    }
  }
  const eased = (delay) => {
    const t = clampM((explode - delay) / 0.6, 0, 1);
    return t * t * (3 - 2 * t);
  };
  function layoutPieces() {
    railLift.set(0, 2.3 * eased(0.12), 0);
    beads.position.copy(railLift);
    for (const { o, rest, to, delay } of pieces) o.position.copy(rest).addScaledVector(to, eased(delay));
  }
  let contactShadows = root.children.find(
      (B) => B.isInstancedMesh && B.material.map && B.material.type === 'MeshBasicMaterial',
    ),
    Fe = new MeshStandardMaterial({
      color: 13488860,
      roughness: 0.85,
    }),
    ve = new MeshBasicMaterial({
      color: 12570879,
      wireframe: !0,
    }),
    show = {
      wire: !1,
      clay: !1,
      shadows: !0,
      glow: !0,
    };
  function setLayer(B, z) {
    show[B] = z;
  }
  let run = {
      s: stationS[0] - 0.9,
      mode: 'run',
      k: -1,
      v: 1,
      bounce: 0,
      red: 0,
      passed: new Set(),
    },
    tween = (B, z) =>
      gsap.to(B, {
        ...z,
        overwrite: 'auto',
        duration: still ? 0 : z.duration,
      }),
    ahead = (B, z) => (((z - B) % trackLength) + trackLength) % trackLength;
  function setLamp(B, z) {
    let j = lamps[B];
    (j.emissive.set(z || 0), (j.emissiveIntensity = z ? 1.6 : 0), j.color.set(z ? 1118481 : 2238520));
  }
  function breakAt(B) {
    (gates.forEach((z, j) =>
      tween(z.rotation, {
        z: j === B ? 0 : -PI / 2,
        duration: 0.35,
        ease: 'back.out(2)',
      }),
    ),
      (run.k = B),
      (run.s = stationS[0] - 0.9),
      (run.mode = 'rush'),
      run.passed.clear(),
      lamps.forEach((z, j) => setLamp(j)),
      restReaders(),
      tween(lever.rotation, {
        z: 0.62,
        duration: 0.4,
      }),
      audio.play('tap'),
      still && ((run.s = stationS[B]), stop()));
  }
  function stop() {
    ((run.mode = 'stopped'),
      (run.bounce = still ? 0 : 1),
      audio.play('clunk'),
      burst(sparks, marble.position, 110, [16765562, 16738858, 16726814], 2.4, 2.2),
      STATIONS.forEach((B, z) => setLamp(z, z < run.k ? GREEN : z === run.k ? RED : 0)),
      tween(run, {
        red: 1,
        duration: 0.25,
      }),
      dropReader(),
      state.onStopped?.(run.k));
  }
  function restReaders() {
    readers.forEach((B, z) => {
      (tween(B, {
        x: readerRest[z],
        drop: 0,
        duration: 0.6,
        ease: 'power2.inOut',
      }),
        tween(B.light, {
          intensity: 0,
          duration: 0.2,
        }),
        (B.rimM.emissiveIntensity = state.off[z] ? 0 : 0.12));
    });
  }
  function dropReader() {
    if (run.mode !== 'stopped') return restReaders();
    let B = state.off.indexOf(!1);
    (readers.forEach((z, j) => {
      let re = j === B;
      (tween(z, {
        x: re
          ? STATIONS[run.k][0]
          : readerRest[j] === void 0
            ? 0
            : readerRest[j] +
              (Math.abs(readerRest[j] - STATIONS[run.k][0]) < 0.9 ? (readerRest[j] > 0 ? -1 : 1) * 0.95 : 0),
        drop: re ? 1 : 0,
        duration: re ? 1.1 : 0.6,
        ease: 'power3.inOut',
      }),
        tween(z.light, {
          intensity: re ? 3 : 0,
          duration: 0.5,
          delay: re ? 0.8 : 0,
        }),
        (z.rimM.emissiveIntensity = re ? 0.9 : state.off[j] ? 0 : 0.12));
    }),
      audio.play('whirr'));
  }
  function approve() {
    return run.mode !== 'stopped'
      ? !1
      : ((run.mode = 'release'),
        tween(lever.rotation, {
          z: -0.62,
          duration: 0.22,
          ease: 'power4.in',
        }),
        gsap.delayedCall(still ? 0 : 0.24, () => {
          (audio.play('clunk'),
            tween(gates[run.k].rotation, {
              z: -PI / 2,
              duration: 0.3,
              ease: 'power3.in',
            }),
            tween(run, {
              red: 0,
              duration: 0.5,
            }),
            setLamp(run.k, GREEN),
            restReaders(),
            burst(confetti, marble.position, 150, [15910506, 16777215, 7333536, 8368895], 2.2, 3.6),
            gsap.delayedCall(still ? 0 : 0.3, () => {
              ((run.mode = 'run'),
                (run.v = 0.3),
                audio.play('cheer'),
                still && STATIONS.forEach((B, z) => setLamp(z, GREEN)));
            }));
        }),
        !0);
  }
  function pull(B) {
    run.mode === 'stopped' && (lever.rotation.z = 0.62 - B * 0.55);
  }
  function release() {
    run.mode === 'stopped' &&
      tween(lever.rotation, {
        z: 0.62,
        duration: 0.5,
        ease: 'back.out(2)',
      });
  }
  function reread() {
    dropReader();
  }
  let tmpQuat = new Quaternion(),
    worldUp = v3(0, 1, 0),
    tmpMatrix = new Matrix4(),
    lastTime = 0,
    clock = 0,
    Wi = 0;
  function placeOnTrack(B, z) {
    let j = (((z % trackLength) + trackLength) % trackLength) / trackLength;
    return (B.position.copy(track.getPointAt(j)).add(railLift), j);
  }
  const pokes = [0, 0, 0, 0, 0]; // a station somebody touched goes through its motion once
  const leans = [0, 0, 0, 0, 0]; // and one somebody points at gets ready to
  let pointed = -1;
  function update(B) {
    let z = clampM(B - lastTime, 0, 0.05) || 0.016;
    lastTime = B;
    for (let i = 0; i < 5; i++) {
      pokes[i] *= Math.exp(-3.2 * z);
      leans[i] += ((pointed === i ? 0.3 : 0) - leans[i]) * (1 - Math.exp(-10 * z));
    }
    layoutPieces();
    let j = !still && !state.paused;
    j && (clock += z);
    let re = run.s,
      x = ((run.s % trackLength) + trackLength) % trackLength;
    if ((run.mode === 'run' && j) || run.mode === 'rush') {
      let pe;
      if (x > liftS) pe = 2.6;
      else {
        let ge = track.getPointAt(x / trackLength).y,
          et = STATIONS.reduce((nt, [, Jt]) => (Jt >= ge - 0.05 ? Math.min(nt, Jt) : nt), 4.3);
        pe = Math.sqrt(1.1 + 3.2 * Math.max(0, et - ge));
      }
      for (let ge of stationS) Math.abs(x - ge) < 0.5 && (pe *= 0.6);
      if (run.mode === 'rush') {
        pe *= 2.6;
        let ge = ahead(x, stationS[run.k]);
        ((pe = Math.min(pe, Math.sqrt(9 * ge) + 0.12)),
          (ge < 0.04 || ge > trackLength - 0.2) && ((run.s += ge < 0.04 ? ge : 0), stop()));
      }
      ((run.v = dampM(run.v, pe, 8, z)),
        run.mode !== 'stopped' && (run.s += run.v * z),
        stationS.forEach((ge, et) => {
          ahead(re, ge) <= run.s - re + 1e-4 &&
            run.s > re &&
            (run.mode === 'run'
              ? (setLamp(et, GREEN), et === 4 && audio.play('ping'))
              : et < run.k && setLamp(et, GREEN));
        }),
        run.mode === 'run' && x > liftS && lamps[0].emissiveIntensity && lamps.forEach((ge, et) => setLamp(et)));
    }
    let C = run.s;
    run.bounce > 0.002 && ((run.bounce *= Math.exp(-z * 5)), (C -= Math.abs(Math.sin(B * 16)) * 0.09 * run.bounce));
    let F = placeOnTrack(marble, C),
      V = worldUp.clone().cross(track.getTangentAt(F)).normalize();
    (marble.quaternion.premultiply(tmpQuat.setFromAxisAngle(V, (run.s - re) / 0.16)),
      extras.forEach((pe, ge) => {
        ((pe.visible = run.mode === 'run' && !still),
          pe.visible && (placeOnTrack(pe, run.s + pe.userData.off), (pe.rotation.x = clock * 3 + ge)));
      }),
      marbleMat.color.set(16777215).lerp(new Color(RED), run.red),
      marbleMat.emissive.set(8000004).multiplyScalar(run.red * (still ? 0.8 : 0.65 + 0.35 * Math.sin(B * 4))));
    let U = (pe) => {
      let ge = 0;
      for (let et of [marble, ...extras])
        et.visible &&
          (ge = Math.max(
            ge,
            clampM(1 - Math.abs(et.position.x - STATIONS[pe][0]) / 0.55, 0, 1) *
              (Math.abs(et.position.y - railLift.y - STATIONS[pe][1]) < 0.3 && Math.abs(et.position.z) < 0.3 ? 1 : 0),
          ));
      return Math.max(ge, leans[pe], pokes[pe]);
    };
    stations[0].userData.blade.rotation.y = 0.5 - U(0) * 0.9;
    let oe = U(1),
      de = run.mode === 'stopped' && run.k === 1 ? 0.34 + 0.12 * Math.max(pokes[1], leans[1]) : 0.62 - Math.pow(oe, 3) * 0.36;
    ((stations[1].userData.head.position.y = dampM(stations[1].userData.head.position.y, de, 22, z)),
      (stations[1].userData.spring.scale.y = clampM(
        (1.12 - stations[1].userData.head.position.y - 0.28) / 0.22,
        0.55,
        1.9,
      )),
      (stations[1].userData.spring.position.y = 1.06 - 0.32 * stations[1].userData.spring.scale.y));
    let _e = U(2),
      ze = run.mode === 'stopped' && run.k === 2;
    ((stations[2].userData.needle.rotation.z = dampM(
      stations[2].userData.needle.rotation.z,
      ze ? -1.75 + Math.sin(B * 23) * 0.5 * pokes[2] : mix(1.3, 0.15, _e) + Math.sin(clock * 2) * 0.04,
      10,
      z,
    )),
      stations[2].userData.jaws.forEach((pe, ge) => (pe.rotation.x = (ge ? -1 : 1) * (0.5 - _e * 0.42))));
    let Ge = U(3),
      Ue = run.mode === 'stopped' && run.k === 3;
    ((stations[3].userData.lid.rotation.x = dampM(
      stations[3].userData.lid.rotation.x,
      Ue ? -1.1 + 0.8 * pokes[3] * Math.abs(Math.sin(B * 9)) : -1 * (1 - Math.min(1, Ge * 1.6)),
      12,
      z,
    )),
      (stations[3].userData.cage.rotation.y = Ge * 0));
    let Qe = U(4);
    ((stations[4].userData.bell.rotation.z = dampM(
      stations[4].userData.bell.rotation.z,
      Math.sin(B * 17) * (run.mode === 'run' ? Qe : Math.max(pokes[4], leans[4] * 0.3)) * 0.45,
      14,
      z,
    )),
      gears.forEach((pe, ge) => (pe.rotation.z = 1 * -clock * 1.3)));
    for (let pe = 0; pe < 46; pe++) {
      let ge = track.getPointAt(
        (liftS + (ahead(0, (pe / 46) * (trackLength - liftS) + clock * (j ? 0.9 : 0)) % (trackLength - liftS))) /
          trackLength,
      );
      beads.setMatrixAt(pe, tmpMatrix.makeTranslation(ge.x, ge.y - 0.2, ge.z - 0.1));
    }
    ((beads.instanceMatrix.needsUpdate = !0),
      readers.forEach((pe, ge) => {
        let et = run.k < 0 ? 0 : 5.3 - STATIONS[run.k][1] - 0.02,
          nt = mix(0.62, Math.max(0.62, et - 0.52), pe.drop);
        ((pe.car.position.x = pe.x + clampM(pe.x, -1, 1) * 0.9 * eased(0.38)),
          pe.head.position.set(0, -nt - mix(0, 0.52, pe.drop) * pe.drop, pe.drop * 0.42),
          (pe.rod.scale.y = nt),
          pe.rod.position.set(0, -nt / 2, pe.drop * 0.2),
          (pe.rod.rotation.x = -Math.atan2(pe.drop * 0.42, nt)),
          (pe.head.rotation.y = Math.sin(clock * 1.3 + ge) * 0.12),
          pe.car.children.forEach((Jt) => {
            Array.isArray(Jt.material) && (Jt.visible = pe.drop < 0.3);
          }));
      }));
    let ft = show.wire || show.clay,
      xt = show.glow && !ft,
      bt = run.red;
    if (
      ((contactShadows.visible = !ft && show.shadows && explode < 0.05),
      lampGlows.forEach((pe) => (pe.visible = xt)),
      readerGlows.forEach((pe) => (pe.visible = xt)),
      (failGlow.visible = xt),
      lamps.forEach((pe, ge) => {
        let et = lampGlows[ge].material;
        (et.color.copy(pe.emissive), (et.opacity = xt && pe.emissiveIntensity ? 0.75 : 0));
      }),
      failGlow.position.copy(marble.position),
      failGlow.material.color.set(RED),
      (failGlow.material.opacity = xt ? bt * (still ? 0.6 : 0.5 + 0.25 * Math.sin(B * 4)) : 0),
      (failLight.position.copy(marble.position).z += 0.35),
      (failLight.intensity = bt * 0.14),
      readers.forEach((pe, ge) => (readerGlows[ge].material.opacity = xt ? (pe.light.intensity / 3) * 0.3 : 0)),
      j)
    ) {
      (stepParticles(sparks, z, 7, 1.2), stepParticles(confetti, z, 4.5, 1.6));
      for (let pe = 0; pe < motes.n; pe++)
        ((motes.pos[pe * 3 + 1] += z * 0.06),
          (motes.pos[pe * 3] += Math.sin(clock * 0.4 + pe) * z * 0.04),
          motes.pos[pe * 3 + 1] > 6 && (motes.pos[pe * 3 + 1] = 0));
      motes.p.geometry.attributes.position.needsUpdate = !0;
    }
    motes.p.visible = sparks.p.visible = confetti.p.visible = xt;
  }
  // --- scroll-driven ride: the page, not physics, decides where the marble is
  const START = stationS[0] - 0.9;
  function ride(p) {
    if (run.k < 0 || run.mode === 'run' || run.mode === 'release') return;
    if (p >= 1) {
      if (run.mode === 'ride') {
        run.s = stationS[run.k];
        stop();
      }
      return;
    }
    if (run.mode !== 'ride') {
      gsap.killTweensOf(run);
      run.red = run.bounce = 0;
      run.mode = 'ride';
      restReaders();
    }
    run.s = START + (stationS[run.k] - START) * p;
    lamps.forEach((_, i) => setLamp(i, i < run.k && run.s >= stationS[i] ? GREEN : 0));
  }
  const tan = new Vector3();
  function chase(pos, look) {
    const u = (((run.s % trackLength) + trackLength) % trackLength) / trackLength;
    track.getTangentAt(u, tan);
    const m = track.getPointAt(u);
    pos.copy(m).addScaledVector(tan, -1.75);
    pos.y += 0.62;
    pos.z += 0.85;
    look.copy(m).addScaledVector(tan, 1.5);
    look.y += 0.12;
    root.localToWorld(pos);
    root.localToWorld(look);
  }
  collectPieces();
  return (
    STATIONS.forEach((B, z) => setLamp(z)),
    root.traverse((B) => {
      for (let z of [].concat(B.material || [])) z.isMeshStandardMaterial && (z.envMap = envMap);
    }),
    {
      root: root,
      envMap,
      update: update,
      ride,
      chase,
      setExplode(v) {
        explode = v;
      },
      // 0..4 position of the marble along the five stations, for the page's type
      stageAt() {
        const s = ((run.s % trackLength) + trackLength) % trackLength;
        let i = 0;
        while (i < 4 && s > stationS[i + 1]) i++;
        const next = stationS[Math.min(4, i + 1)];
        return i + (i < 4 ? clampM((s - stationS[i]) / (next - stationS[i]), 0, 1) : 0);
      },
      breakAt: breakAt,
      approve: approve,
      pull: pull,
      release: release,
      reread: reread,
      /** Touch a station: 0 switch, 1 press, 2 gauge, 3 crate, 4 bell. */
      poke(i) {
        pokes[i] = 1;
        const [x, y] = STATIONS[i];
        burst(sparks, v3(x, y + 0.5, 0.2).add(railLift), 14, [16765562, 16773320], 1, 1.6);
        audio.play(['tap', 'clunk', 'spring', 'squeak', 'ping'][i]);
      },
      point(i) {
        pointed = i;
      },
      /** Flick the marble. If the gate has it, it can only knock against the gate. */
      flick() {
        if (run.mode === 'run') run.v = Math.min(7, run.v + 4);
        else if (run.mode === 'stopped') {
          run.bounce = 1;
          burst(sparks, marble.position, 26, [16765562, 16738858], 1.4, 1.6);
        }
        audio.play(run.mode === 'stopped' ? 'clunk' : 'tap');
      },
      /** Where something is, in room units. */
      marbleAt: (out) => root.localToWorld(out.copy(marble.position)),
      layer: setLayer,
      show: show,
      info: () => ({
        mode: run.mode,
        k: run.k,
      }),
    }
  );
}
export { SCALE, MACHINE_POS, STATIONS, STAGE_NAMES };
