import {
  AdditiveBlending,
  CanvasTexture,
  CatmullRomCurve3,
  CurvePath,
  Color,
  DoubleSide,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  QuadraticBezierCurve3,
  RepeatWrapping,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { audio } from './audio.js';
import { wind } from './wind.js';

const { lerp, clamp, smoothstep } = MathUtils;
const v = (x, y, z) => new Vector3(x, y, z);

/*
 * The clue wall. Everything here is a function of scroll, so it runs backwards as well as forwards:
 *   flight 0..1  the alert tears off the stopped machine and crosses the room (starts while 'read' is still ending)
 *   p      0..1  progress through the board section: sheets land, the thread is ridden, the cause is circled
 * Sheets hang from their pin (the mesh origin) and face +x, into the room.
 */
const SHEETS = [
  { w: 0.25, h: 0.3 },
  { w: 0.3, h: 0.22, from: v(1.9, 0.5, -1.1), lands: [0.17, 0.25], falls: [0.42, 0.56], floor: v(0.42, 0.016, -2.06) },
  { w: 0.21, h: 0.24, from: v(1.7, 2.7, -1.9), lands: [0.2, 0.28] },
  { w: 0.24, h: 0.3, from: v(1.9, 2.3, -3.5), lands: [0.23, 0.31], falls: [0.5, 0.63], floor: v(0.5, 0.02, -2.62) },
  { w: 0.22, h: 0.18, from: v(1.8, 0.4, -3.2), lands: [0.26, 0.34] },
];
const CLUES = [0, 2, 4]; // the thread skips the noise
const RIDE = [0.36, 0.62];
const CIRCLE = [0.63, 0.7];

function paperRelief() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 512, 512);
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // two fold lines, then soft crumples, then fibre
  for (const [x, y, w, h] of [
    [0, 252, 512, 5],
    [254, 0, 5, 512],
  ]) {
    g.fillStyle = '#4a4a4a';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#b0b0b0';
    g.fillRect(x + (w < h ? w : 0), y + (w < h ? 0 : h), w, h);
  }
  for (let i = 0; i < 46; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const a = rnd() * 6.3;
    const r = 40 + rnd() * 90;
    const f = g.createLinearGradient(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r);
    const light = rnd() < 0.5;
    f.addColorStop(0, light ? 'rgba(255,255,255,.2)' : 'rgba(0,0,0,.2)');
    f.addColorStop(1, 'rgba(128,128,128,0)');
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a - 0.7) * r, y + Math.sin(a - 0.7) * r);
    g.lineTo(x + Math.cos(a + 0.7) * r, y + Math.sin(a + 0.7) * r);
    g.fill();
  }
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.09)' : 'rgba(0,0,0,.09)';
    g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 5, 1);
  }
  return new CanvasTexture(c);
}

function twist() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 32, 32);
  g.strokeStyle = '#555';
  g.lineWidth = 7;
  for (const x of [-32, 0, 32]) {
    g.beginPath();
    g.moveTo(x, 32);
    g.lineTo(x + 32, 0);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(110, 1);
  return t;
}

function glow() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, 'rgba(255,230,200,1)');
  f.addColorStop(0.18, 'rgba(255,110,60,.75)');
  f.addColorStop(1, 'rgba(255,60,20,0)');
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

export function createBoard({ nodes, scene, state, maxAniso, tipLight }) {
  const { still } = state;
  const relief = paperRelief();
  const pinRest = [0, 1, 2, 3, 4].map((i) => nodes[`pin${i}`].position.clone());

  const sheets = SHEETS.map((spec, i) => {
    const mesh = nodes[`card${i}`];
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = Math.round((900 * spec.h) / spec.w);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = maxAniso;
    // A plane facing +x, hung from its pin, with enough rows to curl.
    const geometry = new PlaneGeometry(spec.w, spec.h, 8, 14);
    geometry.rotateY(Math.PI / 2);
    geometry.translate(0, 0.02 - spec.h / 2, 0);
    mesh.geometry = geometry;
    mesh.material = new MeshStandardMaterial({
      map: texture,
      bumpMap: relief,
      bumpScale: 1.1,
      roughness: 0.86,
      side: DoubleSide,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.05,
    });
    mesh.castShadow = mesh.receiveShadow = true;
    nodes[`pin${i}`].castShadow = true;
    return {
      ...spec,
      i,
      mesh,
      canvas,
      texture,
      pin: nodes[`pin${i}`],
      rest: mesh.position.clone(),
      flat: geometry.attributes.position.array.slice(),
      bend: '',
      hit: 99, // seconds since it slapped onto the cork
      landed: true,
      poke: 0,
      near: 0, // 0..1, a pointer is over it
    };
  });

  // ---- what is written on them ----
  let words = [
    ['ALERT', 'deploy failed', '03:12'],
    ['noise', 'cache miss', 'warnings x212'],
    ['clue', 'memory limit', 'reached'],
    ['noise', 'retrying', '2 of 3'],
    ['CAUSE', 'OOMKilled', 'matched'],
  ];
  function draw(i, ink = 1) {
    const { canvas, texture } = sheets[i];
    const g = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const cause = i === 4;
    const paper = g.createLinearGradient(0, 0, W * 0.4, H);
    paper.addColorStop(0, cause ? '#fbe0d6' : '#f7f1e2');
    paper.addColorStop(1, cause ? '#efc5b8' : '#e2d8c0');
    g.fillStyle = paper;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(60,110,130,.16)';
    for (let y = 120; y < H; y += 62) g.fillRect(0, y, W, 3);
    g.fillStyle = 'rgba(190,60,50,.25)';
    g.fillRect(84, 0, 3, H);
    if (i === 0) {
      g.strokeStyle = 'rgba(120,72,28,.17)';
      g.lineWidth = 13;
      g.beginPath();
      g.arc(W * 0.78, H * 0.8, 128, 0.5, 6.1);
      g.stroke();
    }
    const [title, a, b] = words[i];
    const fit = (text, size, y) => {
      do g.font = `400 ${size}px "Permanent Marker"`;
      while (g.measureText(text).width > W * 0.8 && (size -= 6) > 30);
      g.fillText(text, W / 2 + 14, y);
    };
    g.textAlign = 'center';
    g.fillStyle = cause ? '#b3261a' : i % 2 ? '#6d7472' : '#1d3a44';
    const tight = Math.min(1, H / 1000); // short sheets: keep the title clear of the pin
    fit(title, 190 * tight, H * (0.44 - 0.12 * tight));
    fit(a, 122 * tight, H * 0.66);
    fit(b, 108 * tight, H * 0.86);
    if (cause && ink > 0) {
      // drawn like a hand would: starts top left, overshoots where it began
      g.lineWidth = 22;
      g.lineCap = 'round';
      g.strokeStyle = '#c32416';
      g.beginPath();
      const end = -2.4 + ink * 6.9;
      for (let t = -2.4; t <= end + 0.001; t += 0.06) {
        const drift = 1 + (t + 2.4) * 0.012;
        g.lineTo(W / 2 + 10 + Math.cos(t) * W * 0.43 * drift, H * 0.7 + Math.sin(t) * H * 0.235 * drift);
      }
      g.stroke();
    }
    texture.needsUpdate = true;
  }
  let inked = 1;
  sheets.forEach((s) => draw(s.i));

  // ---- the thread ----
  const at = (i) => pinRest[i].clone().add(v(0.024, 0, 0));
  const sag = (a, b, out) =>
    a
      .clone()
      .lerp(b, 0.5)
      .add(v(out, -0.07, 0));
  const [A, B, C] = CLUES.map(at);
  const thread = new CurvePath();
  thread.add(new QuadraticBezierCurve3(A, sag(A, B, 0.012), B));
  thread.add(new QuadraticBezierCurve3(B, sag(B, C, 0.016), C));
  const lengths = thread.getCurveLengths();
  const reached = [0, lengths[0] / lengths[1], 1]; // how far along the thread each pin is
  const TUBE = [160, 8];
  const wool = twist();
  const yarn = new MeshStandardMaterial({
    color: 0xd42a18,
    map: wool,
    bumpMap: wool,
    bumpScale: 1.5,
    roughness: 0.82,
    emissive: 0x4a0a04,
  });
  const line = new Mesh(new TubeGeometry(thread, TUBE[0], 0.0034, TUBE[1]), yarn);
  line.castShadow = true;
  line.frustumCulled = false;
  scene.add(line);
  const knots = [A, B, C].map((p) => {
    const knot = new Mesh(new TorusGeometry(0.0075, 0.0034, 8, 20), yarn);
    knot.position.copy(p).add(v(-0.004, 0, 0));
    knot.rotation.y = Math.PI / 2;
    knot.castShadow = true;
    scene.add(knot);
    return knot;
  });
  const ember = new Sprite(
    new SpriteMaterial({ map: glow(), transparent: true, depthWrite: false, blending: AdditiveBlending }),
  );
  ember.scale.setScalar(0.07);
  ember.visible = false;
  scene.add(ember);
  const emberColor = new Color(0xff5a2c);

  // ---- motion ----
  const gate = v(3.4, 1.1, -3.1); // where the alert tears off; set per failure
  const path = new CatmullRomCurve3([gate, v(2.9, 1.52, -2.62), v(1.75, 1.5, -2.02), v(0.7, 1.68, -1.98), sheets[0].rest]);
  const story = { flight: 1, p: 0.35, blank: false, idle: true }; // idle: before the log, last night's sheets just hang there
  let over = -1;
  let kick = 0; // the wall takes the hit
  let lit = false;
  const tmp = v(0, 0, 0);

  /** Curl a sheet. lift = lower edge off the wall, wave/phase = rippling in the air, roll = side edges. */
  function curl(s, lift, wave, phase, roll) {
    const key = `${lift.toFixed(4)}${wave.toFixed(4)}${wave ? phase.toFixed(2) : ''}${roll.toFixed(4)}`;
    if (key === s.bend) return;
    s.bend = key;
    const position = s.mesh.geometry.attributes.position;
    for (let k = 0; k < position.count; k++) {
      const y = s.flat[k * 3 + 1];
      const side = s.flat[k * 3 + 2] / (s.w / 2);
      const d = (0.02 - y) / s.h;
      position.setX(k, lift * d * d + roll * side * side * (0.3 + d) + wave * d * Math.sin(d * 5 - phase + side * 0.9));
    }
    position.needsUpdate = true;
    s.mesh.geometry.computeVertexNormals();
  }

  function place(s, a, time, dt) {
    const { mesh, pin, i } = s;
    const landed = a >= 1;
    if (landed && !s.landed) {
      s.hit = 0;
      kick = i === 0 ? 1 : 0.35;
      audio.play(i === 0 ? 'clunk' : 'tap');
    }
    s.landed = landed;
    s.hit += dt;
    s.poke = Math.max(0, s.poke - dt * 4);
    s.near += ((over === i ? 1 : 0) - s.near) * (1 - Math.exp(-11 * dt));
    const f = s.falls && !story.blank ? clamp((story.p - s.falls[0]) / (s.falls[1] - s.falls[0]), 0, 1) : 0;
    mesh.visible = a > 0.002;
    pin.visible = mesh.visible && a > 0.86 && f < 0.3;
    if (!mesh.visible) return;

    if (!landed) {
      const away = 1 - a;
      const loose = Math.sin(Math.min(1, away * 1.15) * Math.PI * 0.5);
      if (i === 0) path.getPointAt(a, mesh.position);
      else {
        // a swoop from beside the camera, flattening out over the cork
        tmp.copy(s.from).lerp(s.rest, 0.55);
        tmp.y += 0.32;
        const m = 1 - a;
        mesh.position
          .copy(s.from)
          .multiplyScalar(m * m)
          .addScaledVector(tmp, 2 * m * a)
          .addScaledVector(s.rest, a * a);
      }
      const t = a * 7 + i * 1.7;
      mesh.rotation.set(
        Math.sin(t * 1.3) * 0.5 * loose,
        (Math.sin(t) * 0.55 + (i === 0 ? 0.35 : 0)) * loose,
        -0.35 * loose + Math.sin(t * 1.7) * 0.4 * loose,
      );
      curl(s, 0.05 * loose, 0.032 * loose, t * 2.4 + time * 5, 0.03 * loose);
    } else if (f > 0) {
      // noise: the pin lets go and the sheet seesaws down to the floor
      const drop = f * f;
      const swing = Math.sin(f * 10) * (1 - f);
      mesh.position.lerpVectors(s.rest, s.floor, drop);
      mesh.position.x += 0.3 * Math.sin(f * Math.PI) * (1 - f * 0.6);
      mesh.position.z += swing * 0.13;
      mesh.rotation.set(swing * 0.5, swing * 0.4, smoothstep(f, 0.12, 0.95) * Math.PI * 0.5);
      curl(s, 0.018 + 0.03 * (1 - f), 0.022 * Math.sin(f * Math.PI), f * 16, 0.012);
    } else {
      const age = s.hit;
      const swing = still || age > 5 ? 0 : Math.exp(-1.5 * age) * Math.sin(age * 7.5) * (i % 2 ? -0.09 : 0.09);
      const air = wind.u.value;
      const breath = still ? 0 : (0.0008 + 0.0042 * air.x * air.x) * (0.6 + Math.sin(air.y * 2.4 + i * 2)) + s.near * (0.034 + 0.004 * Math.sin(time * 5));
      mesh.position.copy(s.rest);
      mesh.rotation.set(swing + s.poke * 0.07 + s.near * 0.035, 0, 0);
      const slap = still || age > 1.4 ? 0 : Math.exp(-5 * age) * Math.cos(age * 24) * 0.02;
      curl(s, 0.016 + breath + Math.max(-0.012, slap), 0, 0, 0.0035);
    }
    const press = landed ? 1 : 0;
    pin.position.copy(pinRest[i]);
    pin.position.x += (1 - press) * 0.12 * (1 - smoothstep(a, 0.86, 1)) - 0.006 * s.poke;
    if (f > 0) {
      pin.position.x += f * 0.8;
      pin.position.y -= f * f * 3;
    }
  }

  function frame(time, dt) {
    const { p, flight, blank } = story;
    for (const s of sheets) {
      const a = blank ? 0 : still ? 1 : s.i === 0 ? flight : clamp((p - s.lands[0]) / (s.lands[1] - s.lands[0]), 0, 1);
      // leave slowly, arrive fast: paper pulled toward the wall
      place(s, a < 1 ? a * (0.72 + 0.28 * a) : 1, time, dt);
    }
    const r = blank ? 0 : clamp((p - RIDE[0]) / (RIDE[1] - RIDE[0]), 0, 1);
    line.visible = r > 0;
    line.geometry.setDrawRange(0, Math.floor(r * TUBE[0]) * TUBE[1] * 6);
    knots.forEach((k, i) => (k.visible = r > 0 && r >= reached[i] - 0.01));

    const riding = !still && r > 0 && r < 1 && !state.healed;
    ember.visible = riding;
    if (riding) {
      thread.getPoint(Math.floor(r * TUBE[0]) / TUBE[0], ember.position);
      ember.position.x += 0.004;
      tipLight.position.copy(ember.position).add(v(0.05, 0.01, 0));
      tipLight.color.copy(emberColor);
      tipLight.intensity = 0.07 + 0.012 * Math.sin(time * 21);
    } else if (lit) tipLight.intensity = 0;
    lit = riding;

    const ink = blank ? 0 : Math.round(clamp((p - CIRCLE[0]) / (CIRCLE[1] - CIRCLE[0]), 0, 1) * 30) / 30;
    if (ink !== inked) draw(4, (inked = ink));
    kick *= Math.exp(-7 * dt);
  }

  // ---- camera ----
  const eyeAt = v(0, 0, 0);
  const lookAt = v(0, 0, 0);
  const cause = sheets[4].rest.clone().add(v(0, 0.02 - sheets[4].h / 2, 0));
  /** Writes the shot into p and t. Returns how much of the picture it wants, and the lens. */
  function camera(p, t, time) {
    const { flight, p: at } = story;
    const weight = still || story.blank || story.idle ? 0 : smoothstep(flight, 0, 0.16) * (1 - smoothstep(at, 0.71, 0.8));
    if (!weight) return { weight: 0 };
    // 1. chase the sheet, a little behind it
    path.getPointAt(clamp(flight * (0.72 + 0.28 * flight), 0, 1), t);
    path.getPointAt(clamp(flight * (0.72 + 0.28 * flight) - 0.17, 0, 1), p);
    p.add(v(0.36, 0.07, 0.16));
    t.y -= 0.1;
    let fov = 41;
    let h = 42;
    let focus = 0.35 * smoothstep(flight, 0, 0.3);
    // 2. step back while the others come in
    const back = smoothstep(at, 0.13, 0.22);
    p.lerp(eyeAt.set(lerp(1.75, 1.5, at * 3), 1.62, -2.1 - at * 0.9), back);
    t.lerp(lookAt.set(0, 1.52, -2.42), back);
    focus *= 1 - back;
    // 3. down to the cork and along the thread
    const low = smoothstep(at, 0.32, 0.4);
    if (low) {
      const r = clamp((at - RIDE[0]) / (RIDE[1] - RIDE[0]), 0, 1);
      thread.getPoint(Math.max(0, r - 0.09), eyeAt).add(v(0.23, 0.035, 0.1));
      thread.getPoint(Math.min(1, r + 0.05), lookAt).add(v(0, -0.055, -0.03));
      p.lerp(eyeAt, low);
      t.lerp(lookAt, low);
      fov = lerp(fov, 50, low);
      h = lerp(h, 44, low);
      focus = Math.max(focus, low);
    }
    // 4. square up to the cause
    const face = smoothstep(at, 0.59, 0.645);
    p.lerp(eyeAt.copy(cause).add(v(0.56, -0.05, 0.05)), face);
    t.lerp(lookAt.copy(cause).add(v(0, -0.062, 0)), face);
    fov = lerp(fov, 38, face);
    h = lerp(h, 40, face);
    focus = lerp(focus, 0.55, face) * weight;
    if (kick > 0.01) {
      p.y += Math.sin(time * 70) * 0.012 * kick;
      p.x += Math.sin(time * 53) * 0.01 * kick;
    }
    return { weight, fov, h, focus };
  }

  return {
    story,
    frame,
    camera,
    /** Where the machine stopped, in room units. */
    tearFrom(x, y, z) {
      gate.set(x, y, z);
      path.updateArcLengths();
    },
    write(incident) {
      const short = (text) => (text.length > 16 ? `${text.slice(0, 15)}…` : text);
      words[0] = ['ALERT', `${incident.stage.toLowerCase()} failed`, '03:12'];
      words[2] = ['clue', incident.key, incident.severity ?? incident.sev ?? ''];
      words[4] = ['CAUSE', short(incident.hit), 'matched'];
      [0, 2, 4].forEach((i) => draw(i, i === 4 ? inked : 1));
    },
    hover(i) {
      over = i;
    },
    poke(i) {
      sheets[i].hit = 0;
      sheets[i].poke = 1;
      audio.play('tap');
    },
  };
}
