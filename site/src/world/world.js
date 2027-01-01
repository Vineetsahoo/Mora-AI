import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Raycaster,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import gsap from 'gsap';
import { audio } from './audio.js';
import { CITY, createCity } from './city.js';
import { CLOCKWORK, createClockwork } from './clockwork.js';
import { createLogTunnel } from './log-tunnel.js';
import { createMachine, MACHINE_POS, SCALE, STATIONS } from './machine.js';
import { MINDS, createMinds } from './minds.js';
import { MENU } from './props/index.js';
import { createRoom } from './room.js';

const { lerp, clamp, smoothstep, degToRad, radToDeg } = MathUtils;
const v = (x, y, z) => new Vector3(x, y, z);
const onMachine = (x, y, z) => v(x, y, z).multiplyScalar(SCALE).add(MACHINE_POS);

/*
 * The storyboard. Every shot is a camera pose pinned to a point in the page:
 *   at    [section id, 0..1 through that section]
 *   p, t  camera position and target (room units, metres)
 *   fov   vertical field of view; h = horizontal field the shot must never lose
 *   side  how far the picture shifts right to leave the text column clear
 *   open  how wide the lens is open: 0 everything sharp, 1 only the subject
 *   beat  what the room itself is doing (1 screen, 2 clue wall, 3 readers, 4 lever)
 * p and t may be functions when the shot depends on which stage failed.
 */
// Where each exploded part's page label points, in machine units, after it has flown out.
const LABELS = {
  readers: onMachine(3.3, 9.3, 1),
  stations: onMachine(8.3, 5.9, 1),
  rails: onMachine(8.3, 3, 0),
  base: onMachine(8.3, -0.27, 1.2),
};
// One real lamp, two places. It dims, moves and comes back up while the camera is between them.
const LAMP = {
  machine: {
    p: v(MACHINE_POS.x - 0.35, 2.15, MACHINE_POS.z + 1.05),
    t: v(MACHINE_POS.x, MACHINE_POS.y + 0.1, MACHINE_POS.z),
    angle: 0.62,
  },
  board: { p: v(0.95, 2.62, -1.78), t: v(0, 1.5, -2.44), angle: 0.5 },
};
const CLOCK = v(1.35, 2.18, -3.55);
const failed = (state) => STATIONS[state.k < 0 ? 4 : state.k];
// where the active reader's glass hangs once it has dropped to the failure
const lens = (state) => onMachine(failed(state)[0], failed(state)[1] + 0.02, 0.32);
const beside = (state) => (state.k > 2 || state.k < 0 ? -1 : 1);

const SHOTS = [
  { at: ['top', 0], p: v(7.7, 4.5, 3.3), t: v(2.05, 0.95, -2.45), fov: 27, h: 37, side: 1, open: 0.3 },
  { at: ['top', 0.34], p: v(4.9, 2.7, 0.9), t: v(2, 1, -3), fov: 28, h: 34, side: 0.5 },
  { at: ['top', 0.7], p: v(2.02, 1.42, -1.75), t: v(1.9, 1.05, -3.33), fov: 30, h: 34, side: 0, beat: 1 },
  { at: ['top', 1], p: v(1.9, 1.043, -3.09), t: v(1.9, 1.04, -3.4), fov: 30, h: 40, side: 0, beat: 1 },
  // 'log' has its own scene and 'ride' its own camera; both land here
  {
    at: ['read', 0.3],
    p: (s) => onMachine(failed(s)[0] + beside(s) * 1.7, failed(s)[1] + 1.35, 4.6),
    t: (s) => onMachine(failed(s)[0], failed(s)[1] + 0.35, 0),
    fov: 32,
    h: 44,
    side: 1.1,
    open: 0.55,
  },
  { at: ['read', 0.62], same: true },
  { at: ['board', 0.72], p: v(2.5, 1.55, -2.35), t: v(0, 1.5, -2.45), fov: 31, h: 45, side: 1.35, beat: 2 },
  { at: ['board', 0.94], same: true, beat: 2 },
  // up to the glass that is reading the failure, and through it; 'minds' has its own scene
  { at: ['analyzers', 0.055], p: (s) => lens(s).add(v(0.05, 0.05, 0.36)), t: lens, fov: 30, h: 34, side: 0, beat: 3, open: 0.5 },
  { at: ['analyzers', MINDS.enter], p: (s) => lens(s).add(v(0, 0, 0.03)), t: lens, fov: 30, h: 34, side: 0, beat: 3 },
  // back in the room, up to the wall clock, and through its face; 'clockwork' has its own scene
  { at: ['analyzers', MINDS.leave], p: v(2.35, 1.75, -1.35), t: CLOCK, fov: 34, h: 36, side: 0 },
  { at: ['approve', CLOCKWORK.enter], p: CLOCK.clone().add(v(0, 0, 0.1)), t: CLOCK, fov: 30, h: 34, side: 0 },
  { at: ['approve', CLOCKWORK.leave], p: CLOCK.clone().add(v(0.1, -0.02, 0.42)), t: CLOCK, fov: 34, h: 38, side: 0 },
  // across to the window and out through the right-hand pane; 'city' has its own scene
  { at: ['dawn', 0.035], p: v(2.05, 1.62, -1.5), t: v(2.6, 1.55, -3.6), fov: 38, h: 44, side: 0 },
  { at: ['dawn', CITY.enter], p: v(2.84, 1.68, -3.56), t: v(2.86, 1.68, -3.9), fov: 38, h: 44, side: 0 },
  { at: ['dawn', CITY.leave], p: onMachine(1.2, 4.4, 15), t: onMachine(0, 3, 0), fov: 32, h: 48, side: 0 },
  { at: ['parts', 0.16], p: onMachine(2.5, 5.2, 25), t: onMachine(0, 3.2, 0), fov: 30, h: 50, side: -0.5, open: 0.05 },
  { at: ['parts', 0.84], p: onMachine(-4, 7.4, 29), t: onMachine(0, 5.3, 0), fov: 33, h: 54, side: -0.7, open: 0.05 },
  { at: ['yours', 0.4], p: v(1.35, 1.95, -0.55), t: v(2.9, 1.05, -3.2), fov: 30, h: 58, side: 1 },
  { at: ['yours', 0.7], same: true },
  // the pullback: the room gets smaller until it is one lit window in the dark
  { at: ['end', 0.5], p: v(7.9, 4.7, 3.6), t: v(1.9, 0.5, -2.3), fov: 29, h: 46, side: 0, open: 0.3 },
  { at: ['end', 1], p: v(9.9, 6.0, 5.7), t: v(1.95, 0.55, -2.3), fov: 28, h: 46, side: 0, open: 0.4 },
];
// The film opens on the marble and pulls back to the whole room.
const OPENING = { p: onMachine(-2.2, 4.6, 6.4), t: onMachine(-0.2, 2.7, 0), fov: 26, h: 34 };
// What can be touched in the room besides the props themselves: [id, what it says, where, how big].
const ON_MACHINE = ['Throw the switch', 'Work the press', 'Tap the gauge', 'Lift the lid', 'Ring the bell'];
const SPOTS = [
  ...STATIONS.map(([x, y], i) => ({ id: `station${i}`, label: ON_MACHINE[i], at: onMachine(x, y + 0.55, 0), r: 0.056 })),
  { id: 'lever', label: 'Hold to approve', at: onMachine(6.2, 0.7, 1.05), r: 0.075 },
  { id: 'plant', label: 'Rustle the plant', at: v(0.47, 0.68, -3.11), r: 0.3 },
  { id: 'box', label: 'Open the approval box', at: v(0.12, 1.42, -1.46), r: 0.17 },
];
const LABEL = {
  chair_top: 'Spin the chair',
  lamp_arm: 'Switch the lamp',
  door_handle: 'Try the door',
  pager: 'Buzz the pager',
  mouse: 'Nudge the mouse',
  window: 'Wipe the glass, or click for lightning',
  marble: 'Flick the marble',
};
// Close-ups. Taking something makes the camera walk over to it; the lens does the rest.
const VISITS = {
  shelf: { p: v(3.3, 1.72, -2.5), t: v(3.575, 1.735, -3.45), fov: 30, h: 38, open: 0.7 },
  book: { p: v(2.9, 1.56, -1.8), t: v(2.9, 1.525, -2.62), fov: 27, h: 36, open: 0.8 },
  screen: { p: v(2.2, 1.13, -2.42), t: v(1.94, 1.005, -3.32), fov: 34, h: 43, open: 0.3 },
  mug: { p: v(2.78, 1.06, -2.5), t: v(2.46, 0.86, -3.08), fov: 30, h: 34, open: 0.75 },
  phones: { p: v(2.72, 1.12, -2.55), t: v(2.58, 0.83, -3.22), fov: 32, h: 36, open: 0.7 },
  pad: { p: v(2.47, 1.2, -2.83), t: v(2.44, 0.77, -3.27), fov: 36, h: 40, open: 0.4 },
  drawer: { p: v(2.92, 1.24, -2.02), t: v(2.4, 0.69, -2.86), fov: 30, h: 38, open: 0.6 },
  poster: { p: v(1.62, 1.5, -2.35), t: v(1.35, 1.5, -3.58), fov: 38, h: 44, open: 0.4 },
  ball0: { p: v(3.0, 1.75, -0.35), t: v(3.15, 0.55, -2.8), fov: 36, h: 54, open: 0.2 },
  lamp: { p: v(4.6, 2.3, 0.6), t: v(1.95, 0.95, -3.0), fov: 32, h: 46, open: 0.25 },
};
// Left alone, the site turns into a film of the room: slow moves, cut together through black.
const REEL = [
  { from: v(2.86, 0.98, -2.72), to: v(2.7, 0.93, -2.66), t: v(2.46, 0.85, -3.08), fov: 26, open: 0.95 },
  { from: v(3.0, 1.32, -1.9), to: v(3.75, 1.25, -1.85), t: v(3.45, 1.02, -3.2), fov: 27, open: 0.7 },
  { from: v(1.2, 0.5, -0.8), to: v(1.7, 0.42, -0.95), t: v(2.4, 0.75, -3.2), fov: 34, open: 0.55 },
  { from: v(3.5, 1.9, -2.4), to: v(3.2, 1.75, -2.45), t: v(3.58, 1.72, -3.45), fov: 26, open: 0.9 },
  { from: v(2.7, 2.7, -1.2), to: v(2.2, 2.5, -1.6), t: v(2.1, 0.7, -2.95), fov: 36, open: 0.4 },
];
const REEL_CUT = 7.5;
SHOTS.forEach((shot, i) => shot.same && Object.assign(shot, { ...SHOTS[i - 1], ...shot }));

export async function createWorld(canvas, state, data) {
  const still = state.still;
  Object.assign(state, {
    dawn: 0,
    healed: false,
    active: 0,
    k: -1,
    warp: 0,
    focus: 0,
    dip: 0,
    dipColor: v(0.027, 0.078, 0.094),
    inLog: false, // inside any of the scenes that replace the room
    pointed: -1,
    intro: still ? 0 : 1,
    jolt: 0, // coffee
    focusAt: 5,
    tx: 0, // where the pointer is; px and py ease after it
    ty: 0,
  });

  const log = createLogTunnel();
  const minds = createMinds(state);
  const clockwork = createClockwork(state);
  const city = createCity(state);
  let inside = null; // 'log', 'minds', 'clockwork', 'city' or null for the room
  const alarm = { a: 0 };
  const dusk = { d: { value: 0 }, a: { value: 0 } };
  let machine, spot, board, beam;

  // ---- bench, lamp and contact shadow the machine stands on ----
  function build({ scene, renderer, tex, normal, rough, board: wall }) {
    board = wall;
    const bench = new Group();
    bench.position.set(MACHINE_POS.x, 0, MACHINE_POS.z);
    scene.add(bench);
    const put = (geometry, material, x, y, z) => {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      bench.add(mesh);
      return mesh;
    };
    const wood = new MeshStandardMaterial({
      map: tex.timber,
      normalMap: normal.timber,
      roughnessMap: rough.timber,
      color: 0x9a6a48,
      roughness: 0.5,
    });
    const iron = new MeshStandardMaterial({ color: 0x17111e, metalness: 0.6, roughness: 0.4 });
    const w = 15.4 * SCALE;
    const d = 4.1 * SCALE;
    const top = MACHINE_POS.y - 0.45 * SCALE;
    put(new RoundedBoxGeometry(w, 0.045, d, 3, 0.012), wood, 0, top - 0.0225, 0.1 * SCALE).receiveShadow = true;
    for (const x of [-w / 2 + 0.06, w / 2 - 0.06])
      for (const z of [-d / 2 + 0.05, d / 2 - 0.02])
        put(new CylinderGeometry(0.018, 0.018, top - 0.045, 12), iron, x, (top - 0.045) / 2, z);

    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const fade = g.createRadialGradient(64, 64, 6, 64, 64, 63);
    fade.addColorStop(0, 'rgba(0,0,0,.72)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 128, 128);
    const shade = new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false });
    put(new PlaneGeometry(w * 1.25, d * 2), shade, 0, 0.015, 0).rotation.x = -Math.PI / 2;

    spot = new SpotLight(0xffbe78, 6, 3.2, 0.62, 0.7, 2);
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.camera.near = 0.5;
    spot.shadow.camera.far = 3;
    spot.shadow.bias = -2e-4;
    spot.shadow.normalBias = 0.004;
    scene.add(spot, spot.target);

    // Dusty light under the lamp while it hangs over the clue wall.
    const length = LAMP.board.p.distanceTo(LAMP.board.t);
    const cone = new CylinderGeometry(0.03, Math.tan(LAMP.board.angle * 0.86) * length, length, 48, 1, true);
    cone.translate(0, -length / 2, 0);
    beam = new Mesh(
      cone,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { o: { value: 0 }, c: { value: new Color(0xffc487) } },
        vertexShader:
          'varying vec3 n,e; varying float a; void main(){ a=uv.y; n=normalMatrix*normal; vec4 q=modelViewMatrix*vec4(position,1.); e=-q.xyz; gl_Position=projectionMatrix*q; }',
        fragmentShader:
          'uniform float o; uniform vec3 c; varying vec3 n,e; varying float a; void main(){ float s=abs(dot(normalize(n),normalize(e))); gl_FragColor=vec4(c*o*s*s*s*a*a*.16*smoothstep(.1,.5,length(e)),1.); }',
      }),
    );
    beam.position.copy(LAMP.board.p);
    beam.quaternion.setFromUnitVectors(v(0, -1, 0), LAMP.board.t.clone().sub(LAMP.board.p).normalize());
    beam.visible = false;
    scene.add(beam);

    // The dark around the room is air, not a void: warm where the lamp reaches it, cold above, thick near the floor.
    const air = new Mesh(
      new SphereGeometry(30, 32, 20),
      new ShaderMaterial({
        side: BackSide,
        transparent: true,
        depthWrite: false,
        uniforms: { d: dusk.d, a: dusk.a },
        vertexShader: 'varying vec3 n; void main(){ n=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `uniform float d,a; varying vec3 n; void main(){ vec3 e=normalize(n); float up=e.y*.5+.5, glow=pow(max(0.,dot(e,normalize(vec3(.35,-.18,-.9)))),3.);
          vec3 night=mix(vec3(.0105,.0062,.0052),vec3(.0045,.0052,.0125),smoothstep(.3,.75,up))+vec3(.026,.0125,.0065)*glow; night=mix(night,night*vec3(1.1,.55,.5),a);
          vec3 day=mix(vec3(.040,.024,.017),vec3(.020,.022,.032),smoothstep(.3,.75,up))+vec3(.060,.034,.017)*glow; gl_FragColor=vec4(mix(night,day,d),1.); }`,
      }),
    );
    air.position.set(2, 0, -2);
    air.renderOrder = -5;
    air.frustumCulled = false;
    scene.add(air);
    machine = createMachine({ scene, renderer }, state);
    minds.light(machine.envMap);
    clockwork.light(machine.envMap);
  }

  // ---- camera ----
  const cam = { p: SHOTS[0].p.clone(), t: SHOTS[0].t.clone(), fov: 27, x: 0, y: 0, roll: 0 };
  const goal = { p: v(0, 0, 0), t: v(0, 0, 0) };
  const chaseP = v(0, 0, 0);
  const chaseT = v(0, 0, 0);
  const wallP = v(0, 0, 0);
  const wallT = v(0, 0, 0);
  let clock = 0;
  const pose = (value, out) => out.copy(typeof value === 'function' ? value(state) : value);
  const a = { p: v(0, 0, 0), t: v(0, 0, 0) };
  const b = { p: v(0, 0, 0), t: v(0, 0, 0) };
  let marks = SHOTS.map((_, i) => i);
  let scroll = 0;
  let snap = true;
  let eye = null; // the live camera, for pinning page labels to parts
  let progress = {};
  let seen = [1, 1];
  let visit = null; // what the camera has gone to look at
  let roam = false; // walking round the room by hand
  let walking = 0; // seconds left of the slower, on-foot camera
  let reel = -1; // seconds into the film that plays when nobody is there
  let reelShot = -1;
  let carrying = null; // the pointer, while it holds something
  const orbit = { yaw: 0.8, pitch: 0.44, far: 9.4, to: { yaw: 0.8, pitch: 0.44, far: 9.4 } };
  const point = v(0, 0, 0);
  const caster = new Raycaster();

  function shoot(camera, dt, w, h) {
    let i = 0;
    while (i < SHOTS.length - 2 && scroll > marks[i + 1]) i++;
    const from = SHOTS[i];
    const to = SHOTS[i + 1];
    const raw = clamp((scroll - marks[i]) / Math.max(1, marks[i + 1] - marks[i]), 0, 1);
    const m = still ? Math.round(raw) : smoothstep(raw, 0, 1);
    (pose(from.p, a.p), pose(from.t, a.t), pose(to.p, b.p), pose(to.t, b.t));
    goal.p.lerpVectors(a.p, b.p, m);
    goal.t.lerpVectors(a.t, b.t, m);
    let fovGoal = lerp(from.fov, to.fov, m);
    let hGoal = lerp(from.h, to.h, m);
    let side = lerp(from.side, to.side, m);
    let open = lerp(from.open ?? 0.18, to.open ?? 0.18, m);

    // Riding: hand the camera to the marble, then give it back as the read shot takes over.
    const riding = still ? 0 : smoothstep(progress.ride ?? 0, 0, 0.01) * (1 - smoothstep(progress.ride ?? 0, 0.86, 1));
    if (riding > 0) {
      machine.chase(chaseP, chaseT);
      goal.p.lerp(chaseP, riding);
      goal.t.lerp(chaseT, riding);
      fovGoal = lerp(fovGoal, 58, riding);
      hGoal = lerp(hGoal, 50, riding);
      side = lerp(side, 0, riding);
      open = lerp(open, 0.5, riding);
    }

    // The clue wall: chase the paper, then skim along the thread.
    const wall = board.camera(wallP, wallT, clock);
    let sharp = 1; // where along the line of sight the lens is focused
    if (riding > 0) sharp = lerp(1, 0.56, riding); // on the marble, not on what it is heading for
    state.focus = open;
    if (wall.weight > 0) {
      goal.p.lerp(wallP, wall.weight);
      goal.t.lerp(wallT, wall.weight);
      fovGoal = lerp(fovGoal, wall.fov, wall.weight);
      hGoal = lerp(hGoal, wall.h, wall.weight);
      side = lerp(side, 0, wall.weight);
      state.focus = lerp(open, wall.focus, wall.weight);
    }

    const opening = scroll < marks[1] ? state.intro : 0;
    if (opening > 0) {
      goal.p.lerp(OPENING.p, opening);
      goal.t.lerp(OPENING.t, opening);
      // rises over the desk on the way out instead of cutting through the chair
      goal.p.y += Math.sin(opening * Math.PI) * 0.35;
      fovGoal = lerp(fovGoal, OPENING.fov, opening);
      hGoal = lerp(hGoal, OPENING.h, opening);
      side *= 1 - opening;
      state.focus = lerp(state.focus, 0.6, opening);
    }
    // Somebody is looking at something, or walking round the room.
    let near = null;
    if (visit === 'robot') {
      const { at } = room.props.robot;
      near = { p: a.p.copy(at).add(point.set(0.42, 0.42, 1.15)), t: a.t.copy(at).add(point.set(0, 0.19, 0)), fov: 27, h: 34, open: 0.7 };
      a.p.z = Math.min(a.p.z, 1.6);
    } else if (visit) near = VISITS[visit];
    else if (roam) {
      for (const n of ['yaw', 'pitch', 'far']) orbit[n] += (orbit.to[n] - orbit[n]) * (still ? 1 : 1 - Math.exp(-9 * dt));
      const flat = Math.cos(orbit.pitch) * orbit.far;
      near = { p: a.p.set(2 + Math.sin(orbit.yaw) * flat, 0.95 + Math.sin(orbit.pitch) * orbit.far, -2.3 + Math.cos(orbit.yaw) * flat), t: a.t.set(2, 0.85, -2.2), fov: 30, h: 38, open: 0.22 };
    } else if (reel >= 0) {
      const n = Math.floor(reel / REEL_CUT);
      const shot = REEL[n % REEL.length];
      if (n !== reelShot) ((reelShot = n), (snap = true));
      near = { p: a.p.lerpVectors(shot.from, shot.to, (reel % REEL_CUT) / REEL_CUT), t: shot.t, fov: shot.fov, h: 30, open: shot.open };
      reel += dt;
    }
    if (near) {
      goal.p.copy(near.p);
      goal.t.copy(near.t);
      fovGoal = near.fov;
      hGoal = near.h;
      side = 0;
      state.focus = near.open;
      walking = 1.6;
    } else walking = Math.max(0, walking - dt);
    state.jolt *= Math.exp(-1.5 * dt);
    fovGoal *= 1 - 0.05 * state.jolt;
    const k = walking > 0 && !still && !snap ? 1 - Math.exp(-(near && roam && !visit ? 6 : 3.4) * dt) : still || snap || opening > 0 ? 1 : 1 - Math.exp(-(riding > 0.5 || wall.weight > 0.5 ? 14 : 7) * dt);
    snap = false;
    cam.p.lerp(goal.p, k);
    cam.t.lerp(goal.t, k);
    const phone = w < 760;
    const needed = 2 * radToDeg(Math.atan(Math.tan(degToRad(hGoal / 2)) / camera.aspect));
    cam.fov += (Math.max(fovGoal, Math.min(needed, 78)) - cam.fov) * k;
    const hero = scroll < marks[1];
    cam.x += ((phone ? 0 : -side * 0.155 * w) - cam.x) * k;
    cam.y += ((phone && !riding && side ? (hero ? -0.02 : 0.17) * h : near && reel < 0 ? (phone ? 0.07 : 0.055) * h : 0) - cam.y) * k;

    if (import.meta.env.DEV && state.shotAt) (cam.p.copy(state.shotAt.p), cam.t.copy(state.shotAt.t), (cam.fov = state.shotAt.fov), (cam.x = cam.y = 0)); // review helper
    camera.position.copy(cam.p);
    state.focusAt = Math.max(0.05, cam.p.distanceTo(cam.t) * sharp);
    if (!still && !state.paused && state.hasPointer) {
      const reach = riding > 0.5 ? 0.012 : clamp(cam.p.distanceTo(cam.t) * 0.03, 0.004, 0.09);
      camera.position.x += state.px * reach;
      camera.position.y -= state.py * reach * 0.7;
    }
    if (!still && !state.paused) {
      // somebody is holding this camera
      const hand = clamp(cam.p.distanceTo(cam.t) * 0.0016, 0, 0.009);
      camera.position.x += hand * (Math.sin(clock * 0.71) + 0.5 * Math.sin(clock * 1.63 + 1));
      camera.position.y += hand * (Math.sin(clock * 0.53 + 2) + 0.5 * Math.sin(clock * 1.37));
    }
    // As far out as the shot allows: depth precision is what keeps thin parts from flickering at a distance.
    camera.near = clamp(cam.p.distanceTo(cam.t) * 0.045, 0.012, 0.2);
    camera.fov = cam.fov;
    camera.setViewOffset(w, h, cam.x, cam.y, w, h);
    camera.lookAt(cam.t);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    eye = { camera, w, h };
  }

  // ---- lights that follow the story ----
  const warm = new Color(0xffbf78);
  const red = new Color(0xff2b12);
  const day = new Color(0xffe6c8);
  const mixed = new Color();
  const hidden = [];
  let lampAt = 0; // 0 over the machine, 1 over the clue wall
  const clay = new MeshStandardMaterial({ color: 0xd8cfc4, roughness: 0.85, side: DoubleSide });
  const wire = new MeshBasicMaterial({ color: 0xffc94a, wireframe: true });

  /** The picture leans after the pointer instead of being nailed to it. */
  function ease(dt) {
    const k = 1 - Math.exp(-7 * dt);
    state.px += (state.tx - state.px) * k;
    state.py += (state.ty - state.py) * k;
  }

  const hooks = {
    build,
    visit: (id) => goSee(id),
    inside(time, dt, w, h) {
      ease(dt);
      seen = [w, h];
      const pointer = state.hasPointer && !state.paused ? { x: state.px, y: state.py } : { x: 0, y: 0 };
      // The machine carries on behind the scenes: the failure and the approval happen on it.
      if (inside !== 'log') machine.update(time);
      if (inside === 'minds') return minds.frame(time, dt, w, h, progress.analyzers, pointer);
      if (inside === 'clockwork') return clockwork.frame(time, dt, w, h, progress.approve, pointer, state.dawn);
      if (inside === 'city') return city.frame(time, dt, w, h, progress.dawn, pointer, state.dawn, room.quality().level);
      return log.frame(time, dt, w / h, progress.log ?? 0, pointer, still, state.hasPointer);
    },
    frame(time, dt, camera, w, h, dawn, uAlarm, uPool) {
      clock = time;
      ease(dt);
      if (carrying) {
        caster.setFromCamera({ x: (carrying.x / w) * 2 - 1, y: 1 - (carrying.y / h) * 2 }, camera);
        room.props.carry(caster.ray, dt, camera);
      }
      machine.update(time);
      shoot(camera, dt, w, h);
      uAlarm.value = alarm.a * (1 - dawn) * (still ? 1 : 0.88 + 0.12 * Math.sin(time * 3.2));
      dusk.d.value = dawn;
      dusk.a.value = uAlarm.value;
      mixed
        .copy(warm)
        .lerp(day, dawn)
        .lerp(red, uAlarm.value * 0.75);
      const atWall = still ? ((progress.board ?? 0) > 0 && progress.board < 1 ? 1 : 0) : lampAt;
      const place = atWall > 0.5 ? LAMP.board : LAMP.machine;
      const up = Math.abs(atWall * 2 - 1);
      spot.position.copy(place.p);
      spot.target.position.copy(place.t);
      spot.angle = place.angle;
      if (atWall > 0.5) {
        mixed.copy(warm).lerp(day, dawn).lerp(red, uAlarm.value * 0.18);
        spot.intensity = 4.6 * up * (1 - dawn * 0.5);
        uPool.value = 1;
        uAlarm.value *= 1 - 0.75 * up;
      } else {
        spot.intensity = (lerp(4, 2, dawn) + uAlarm.value * 1.6) * up;
        uPool.value = 0.45 * (1 - dawn * 0.5);
      }
      beam.visible = atWall > 0.5 && dawn < 0.95;
      beam.material.uniforms.o.value = up * (1 - dawn);
      spot.color.copy(mixed);
      spot.castShadow = machine.show.shadows;
    },
    before(scene) {
      const { show } = machine;
      if (!show.wire && !show.clay) return;
      scene.overrideMaterial = show.wire ? wire : clay;
      scene.traverse((o) => {
        const flat = o.isSprite || o.isPoints || (o.material && !Array.isArray(o.material) && o.material.transparent);
        if (o.visible && flat) {
          o.visible = false;
          hidden.push(o);
        }
      });
    },
    after(scene) {
      scene.overrideMaterial = null;
      hidden.forEach((o) => (o.visible = true));
      hidden.length = 0;
    },
  };

  const goSee = (id) => {
    if (id === visit) return;
    visit = id;
    const { books, terminal, robot } = room.props;
    // sitting on the desk is fine until somebody needs the desk
    if (['screen', 'pad', 'mug', 'phones', 'drawer'].includes(id) && robot.at.y > 0.4) (robot.go(3.15, -2.1), state.onSay?.('robot', 'I’ll wait down there.', 2200));
    if (id !== 'book') books.put();
    if (id === 'screen') terminal.open();
    else if (terminal.active) (terminal.close(), room.drawScreen());
    state.onVisit?.(id, roam);
  };
  const room = await createRoom(canvas, state, data, hooks);
  const setAlarm = (on) => gsap.to(alarm, { a: on, duration: still ? 0 : on ? 0.5 : 1.2, overwrite: 'auto' });
  const passOn = state.onStopped;
  state.onStopped = (k) => {
    setAlarm(1);
    passOn?.(k);
  };

  // ---- touching things ----
  const views = { log, minds, clockwork, city };
  const marbleSpot = { id: 'marble', at: v(0, 0, 0), r: 0.03 };
  /** What is under the pointer, as { id, label, drag }, or null. Behind a doorway each scene answers for itself. */
  function pick(x, y) {
    if (inside) {
      const view = views[inside];
      if (!view.pick) return null;
      caster.setFromCamera({ x: (x / seen[0]) * 2 - 1, y: 1 - (y / seen[1]) * 2 }, view.camera);
      return view.pick(caster.ray, progress);
    }
    const hit = room.pick(x, y);
    let { id, far } = hit;
    machine.marbleAt(marbleSpot.at);
    for (const spot of [...SPOTS, marbleSpot]) {
      const along = point.copy(spot.at).sub(hit.ray.origin).dot(hit.ray.direction);
      if (along <= 0 || along > Math.min(far, hit.wall + 0.42) || (id && id !== 'floor' && along > far) || hit.ray.distanceSqToPoint(spot.at) > spot.r * spot.r) continue;
      [id, far] = [spot.id, along];
    }
    const pane = id ? null : room.onPane(hit.ray);
    const glass = pane && pane.far < hit.wall + 0.12 ? pane : null;
    if (glass) return { id: 'window', label: LABEL.window, glass };
    if (!id) return null;
    if (room.props.owns(id)) return { id, label: room.props.label(id), carry: room.props.drags(id), far, at: hit.at?.clone() };
    const label = id === 'lever' && machine.info().mode !== 'stopped' ? 'Nothing to approve yet' : (LABEL[id] ?? SPOTS.find((s) => s.id === id)?.label ?? 'Poke the note');
    return { id, label, drag: id === 'chair_top', hold: id === 'lever' };
  }
  let touched = null;
  /** The pointer moved on to something (or on to nothing). */
  function hover(thing) {
    room.rub(thing?.id === 'window' ? thing.glass : null);
    const id = thing?.id ?? null;
    if (id === touched) return;
    touched = id;
    room.hover(inside ? null : id);
    machine.point(!inside && id?.startsWith('station') ? +id[7] : -1);
    for (const name in views) views[name].hover?.(inside === name ? id : null);
  }
  function act(id, at, from) {
    if (inside) return views[inside].act?.(id);
    if (id.startsWith('station')) return machine.poke(+id[7]);
    if (id === 'marble') return machine.flick();
    room.act(id, at, from);
  }
  /** Dragged by this much of the screen's height. */
  function drag(id, dx, dy) {
    if (id === 'orbit') {
      orbit.to.yaw = clamp(orbit.to.yaw - dx * 2.4, 0.1, 1.46);
      orbit.to.pitch = clamp(orbit.to.pitch + dy * 1.8, 0.06, 1.15);
    } else if (inside) views[inside].drag?.(id, dx, dy);
    else if (id === 'chair_top') room.swivel(dx * 16);
  }

  const GLASS = [0.027, 0.078, 0.094];
  const EMBER = [1, 0.35, 0.235];
  const MOON = [0.16, 0.25, 0.46]; // the lit dial: never a dark flash
  const DUSK = [0.3, 0.12, 0.2];
  const sunny = new Color(0.95, 0.62, 0.42);
  const flash = new Color();
  // `after` must end before the section does: progress stops at 1, so a longer fade would never finish.
  /** 0..1..0 around a doorway at `x` in a section: the picture dips to a colour while the scene is swapped. */
  const doorway = (at, x, before, after) => smoothstep(at, x - before, x) * (1 - smoothstep(at, x, x + after));
  const tint = [0, 0, 0];
  let beat = 0;
  let wasIn = null;

  return {
    render: room.render,
    debug: { ...room.debug, spot, machine, cam, props: room.props },
    calibrate: room.calibrate,
    /** The scenes behind the doorways, in the order you meet them, so that walking in never stalls. */
    async warm() {
      for (const view of [log, minds, clockwork, city]) await room.warm(view);
    },
    quality: room.quality,
    resize: room.resize,
    pick,
    act,
    hover,
    drag,
    /** One line about what the pointer does in the scene on screen, for the first time somebody moves it there. */
    hint: () => (inside ? views[inside].hint?.(progress) : null),
    where: () => inside,
    /** Lift something, move it with the pointer, let it go. */
    grab(thing, x, y) {
      room.props.grab(thing.id, thing.far);
      carrying = { x, y };
    },
    carry(x, y) {
      if (carrying) carrying = { x, y };
    },
    letGo() {
      if (!carrying) return;
      carrying = null;
      room.props.release(eye.camera);
    },
    /** Walk round the room by hand, or stop. */
    roam(on) {
      roam = on;
      reel = -1;
      if (on) Object.assign(orbit.to, { yaw: 0.8, pitch: 0.44, far: 9.4 });
      if (on) Object.assign(orbit, { yaw: 0.8, pitch: 0.44, far: 9.4 });
    },
    zoom: (by) => (orbit.to.far = clamp(orbit.to.far * (1 + by), 3.4, 11)),
    see: goSee,
    seeing: () => visit,
    /** Nobody is there: run the film. */
    film(on) {
      if (on === reel >= 0) return;
      reel = on ? 0 : -1;
      reelShot = -1;
      if (!on) snap = false;
    },
    /** What can be done with what the camera is looking at: [[what it says, do it], ...] */
    menu() {
      const { props } = room;
      if (visit === 'shelf') return props.books.titles.map((t, i) => [t, () => props.act(`book${i}`)]);
      if (visit === 'book') {
        const { spread, last } = props.books.where();
        return [['Page back', spread > 0 && (() => props.books.flip(-1))], ['Page on', spread < last && (() => props.books.flip(1))], ['Another book', () => goSee('shelf')]];
      }
      if (visit === 'screen') return ['help', 'status', 'logs', 'break memory', 'approve', 'lights', 'music'].map((c) => [c, () => props.terminal.type(c)]);
      if (visit === 'ball0') return [['Throw paper', () => props.act('ball0')], ['Empty the bin', () => props.act('bin')]];
      if (visit === 'lamp') return [['Switch the lamp', () => props.act('lamp')]];
      if (visit === 'robot') return [['Say hello', () => props.act('robot')], ['Come here', () => props.act('floor', v(2.9, 0, -0.9))], ['Go to the door', () => props.act('floor', v(0.6, 0, -0.75))]];
      if (visit === 'drawer') return [['Open or close it', () => props.act('drawer')], ['Ask the duck', () => props.act('duck')]];
      if (visit) return [[props.label(visit), () => props.act(visit)]];
      return MENU.map(([id, name]) => [name, () => props.act(id, null, 'menu')]);
    },
    key: (e) => visit === 'screen' && room.props.terminal.key(e),
    /** Where on the page the bubble of whoever is talking belongs, or null if they are out of the picture. */
    mouth(who) {
      if (inside || !eye) return null;
      room.props.mouth(who, point).project(eye.camera);
      const at = { x: ((point.x + 1) / 2) * eye.w, y: ((1 - point.y) / 2) * eye.h };
      return point.z < 1 && at.x > 0 && at.x < eye.w && at.y > 0 && at.y < eye.h ? at : null;
    },
    /** Pull back from the marble to the room. */
    open() {
      gsap.to(state, { intro: 0, duration: still ? 0 : 3.6, ease: 'power2.inOut', overwrite: 'auto' });
    },
    lineCount: log.lineCount,
    linesPassed: log.linesPassed,
    stageAt: () => machine.stageAt(),
    breakAt(incident) {
      setAlarm(0);
      if (state.healed) {
        state.healed = false;
        room.reset();
      }
      state.k = incident.k;
      room.showLog(incident.log);
      log.setLine(incident.log, incident.hit);
      minds.write(incident);
      city.write(incident.fix);
      clockwork.reset();
      machine.breakAt(incident.k);
      const [sx, sy] = STATIONS[incident.k];
      const tear = onMachine(sx, sy + 0.7, 1.1);
      room.board.tearFrom(tear.x, tear.y, tear.z);
    },
    approve() {
      if (!machine.approve()) return false;
      state.healed = true;
      setAlarm(0);
      room.approve();
      clockwork.start();
      return true;
    },
    pull(f) {
      machine.pull(f);
      clockwork.pull(f);
      if (f > 0) room.holding(f);
    },
    release() {
      machine.release();
      clockwork.release();
      room.release();
    },
    reread() {
      state.active = Math.max(0, state.off.indexOf(false));
      machine.reread();
      room.trays();
    },
    /** Section boxes changed: work out the scroll position of every shot. */
    layout(boxes) {
      marks = SHOTS.map(({ at: [id, f] }) => boxes[id].start + boxes[id].size * f);
    },
    /** y: scroll position; p: 0..1 progress for each section. */
    setScroll(y, p) {
      scroll = y;
      progress = p;
      // with reduced motion there is no way in or out, only the scene
      const between = (at, { enter, leave }) => (still ? at > 0.02 && at < 0.98 : at > enter && at < leave);
      inside = !still && p.log > 0 && p.log < 1 ? 'log' : null;
      if (between(p.analyzers, MINDS)) inside = 'minds';
      if (between(p.approve, CLOCKWORK)) inside = 'clockwork';
      if (between(p.dawn, CITY)) inside = 'city';
      if (inside !== wasIn) {
        wasIn = inside;
        audio.play('whoosh');
        if (!inside) snap = true;
      }
      state.inLog = inside !== null;
      // Through the glass, and later out through the red line.
      const enter = smoothstep(p.top, 0.93, 1) * (1 - smoothstep(p.log, 0, 0.07));
      const leave = smoothstep(p.log, 0.965, 1) * (1 - smoothstep(p.ride, 0, 0.05));
      const lensIn = doorway(p.analyzers, MINDS.enter, 0.03, 0.05);
      const lensOut = doorway(p.analyzers, MINDS.leave, 0.03, 0.035);
      const clockIn = doorway(p.approve, CLOCKWORK.enter, 0.03, 0.05);
      const clockOut = doorway(p.approve, CLOCKWORK.leave, 0.035, 0.05);
      const cityIn = doorway(p.dawn, CITY.enter, 0.025, 0.05);
      const cityOut = doorway(p.dawn, CITY.leave, 0.035, 0.05);
      const cut = reel < 0 ? 0 : 1 - Math.min(1, (reel % REEL_CUT) / 0.7, (REEL_CUT - (reel % REEL_CUT)) / 0.7);
      state.dip = still ? 0 : Math.max(cut, enter, leave, lensIn, lensOut, clockIn, clockOut, cityIn, cityOut);
      if (lensIn || lensOut) flash.set(minds.color()).multiplyScalar(0.85).toArray(tint);
      else if (clockOut) flash.setRGB(...MOON).lerp(day, state.dawn).toArray(tint);
      else if (cityIn || cityOut) flash.setRGB(...DUSK).lerp(sunny, state.dawn).toArray(tint);
      if (cut) state.dipColor.set(0.02, 0.012, 0.009);
      else state.dipColor.set(...(lensIn || lensOut || clockOut || cityIn || cityOut ? tint : clockIn ? MOON : leave > enter ? EMBER : GLASS));
      state.warp = still
        ? 0
        : Math.max(
            smoothstep(p.top, 0.8, 1) * (1 - smoothstep(p.log, 0, 0.12)),
            smoothstep(p.log, 0.9, 1) * (1 - smoothstep(p.ride, 0, 0.1)),
            doorway(p.analyzers, MINDS.enter, 0.06, 0.07),
            doorway(p.analyzers, MINDS.leave, 0.05, 0.035),
            doorway(p.approve, CLOCKWORK.enter, 0.07, 0.07),
            doorway(p.approve, CLOCKWORK.leave, 0.06, 0.06),
            doorway(p.dawn, CITY.enter, 0.05, 0.06),
            doorway(p.dawn, CITY.leave, 0.05, 0.05),
          );
      machine.ride(p.ride <= 0 && p.log <= 0 ? 1 : clamp(p.ride / 0.74, 0, 1));
      // Arriving by link or reload, past the ride: the failure has already happened.
      if (inside && inside !== 'log' && machine.info().mode === 'rush') {
        machine.ride(0.99);
        machine.ride(1);
      }
      machine.setExplode(
        still
          ? p.parts > 0 && p.parts < 1
            ? 1
            : 0
          : smoothstep(p.parts, 0.2, 0.66) * (1 - smoothstep(p.parts, 0.86, 1)),
      );
      // The alert leaves the machine before the 'read' scene has quite ended.
      const tail = clamp((p.read - 0.72) / 0.28, 0, 1);
      const { story } = room.board;
      story.p = p.board;
      story.flight = clamp(tail * 0.36 + (p.board / 0.16) * 0.64, 0, 1);
      // The old night's sheets hang there until you go into the log. After that the wall is empty until this alert lands.
      story.blank = p.log > 0 && story.flight <= 0;
      story.idle = p.log <= 0;
      if (story.idle) [story.p, story.flight] = [0.35, 1];
      lampAt = p.log <= 0 ? 0 : smoothstep(story.flight, 0.2, 0.75) * (1 - smoothstep(p.analyzers, 0, 0.06));
      let i = 0;
      while (i < SHOTS.length - 1 && (marks[i] + marks[i + 1]) / 2 < y) i++;
      const next = SHOTS[i].beat ?? 0;
      if (next !== beat) room.setBeat((beat = next));
      room.lamp(!(p.end > 0.55 && state.healed));
    },
    /** Screen position of a part's label, or null before the first frame. */
    labelAt(part) {
      if (!eye) return null;
      const point = LABELS[part].clone().project(eye.camera);
      return { x: ((point.x + 1) / 2) * eye.w, y: ((1 - point.y) / 2) * eye.h };
    },
    pin: room.board.write,
    layer: (name, on) => machine.layer(name, on),
    info: () => ({ ...room.info(), ...machine.info(), scroll, beat }),
  };
}
