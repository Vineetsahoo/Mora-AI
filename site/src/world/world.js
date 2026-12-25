import {
  AdditiveBlending,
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
  ShaderMaterial,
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
  { at: ['top', 0], p: v(7.7, 4.5, 3.3), t: v(2.05, 0.95, -2.45), fov: 27, h: 37, side: 1 },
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
  },
  { at: ['read', 0.62], same: true },
  { at: ['board', 0.72], p: v(2.5, 1.55, -2.35), t: v(0, 1.5, -2.45), fov: 31, h: 45, side: 1.35, beat: 2 },
  { at: ['board', 0.94], same: true, beat: 2 },
  // up to the glass that is reading the failure, and through it; 'minds' has its own scene
  { at: ['analyzers', 0.055], p: (s) => lens(s).add(v(0.05, 0.05, 0.36)), t: lens, fov: 30, h: 34, side: 0, beat: 3 },
  { at: ['analyzers', MINDS.enter], p: (s) => lens(s).add(v(0, 0, 0.03)), t: lens, fov: 30, h: 34, side: 0, beat: 3 },
  // back in the room, up to the wall clock, and through its face; 'clockwork' has its own scene
  { at: ['analyzers', MINDS.leave], p: v(2.35, 1.75, -1.35), t: CLOCK, fov: 34, h: 36, side: 0 },
  { at: ['approve', CLOCKWORK.enter], p: CLOCK.clone().add(v(0, 0, 0.1)), t: CLOCK, fov: 30, h: 34, side: 0 },
  { at: ['approve', CLOCKWORK.leave], p: CLOCK.clone().add(v(0.1, -0.02, 0.42)), t: CLOCK, fov: 34, h: 38, side: 0 },
  // across to the window and out through the right-hand pane; 'city' has its own scene
  { at: ['dawn', 0.035], p: v(2.05, 1.62, -1.5), t: v(2.6, 1.55, -3.6), fov: 38, h: 44, side: 0 },
  { at: ['dawn', CITY.enter], p: v(2.84, 1.68, -3.56), t: v(2.86, 1.68, -3.9), fov: 38, h: 44, side: 0 },
  { at: ['dawn', CITY.leave], p: onMachine(1.2, 4.4, 15), t: onMachine(0, 3, 0), fov: 32, h: 48, side: 0 },
  { at: ['parts', 0.16], p: onMachine(2.5, 5.2, 25), t: onMachine(0, 3.2, 0), fov: 30, h: 50, side: -0.5 },
  { at: ['parts', 0.84], p: onMachine(-4, 7.4, 29), t: onMachine(0, 5.3, 0), fov: 33, h: 54, side: -0.7 },
  { at: ['yours', 0.4], p: v(1.35, 1.95, -0.55), t: v(2.9, 1.05, -3.2), fov: 30, h: 58, side: 1 },
  { at: ['yours', 0.7], same: true },
  { at: ['end', 0.5], p: v(7.9, 4.7, 3.6), t: v(1.9, 0.5, -2.3), fov: 29, h: 46, side: 0 },
];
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
  });

  const log = createLogTunnel();
  const minds = createMinds(state);
  const clockwork = createClockwork(state);
  const city = createCity(state);
  let inside = null; // 'log', 'minds', 'clockwork', 'city' or null for the room
  const alarm = { a: 0 };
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

    // Riding: hand the camera to the marble, then give it back as the read shot takes over.
    const riding = still ? 0 : smoothstep(progress.ride ?? 0, 0, 0.01) * (1 - smoothstep(progress.ride ?? 0, 0.86, 1));
    if (riding > 0) {
      machine.chase(chaseP, chaseT);
      goal.p.lerp(chaseP, riding);
      goal.t.lerp(chaseT, riding);
      fovGoal = lerp(fovGoal, 58, riding);
      hGoal = lerp(hGoal, 50, riding);
      side = lerp(side, 0, riding);
    }

    // The clue wall: chase the paper, then skim along the thread.
    const wall = board.camera(wallP, wallT, clock);
    state.focus = 0;
    if (wall.weight > 0) {
      goal.p.lerp(wallP, wall.weight);
      goal.t.lerp(wallT, wall.weight);
      fovGoal = lerp(fovGoal, wall.fov, wall.weight);
      hGoal = lerp(hGoal, wall.h, wall.weight);
      side = lerp(side, 0, wall.weight);
      state.focus = wall.focus;
    }

    const k = still || snap ? 1 : 1 - Math.exp(-(riding > 0.5 || wall.weight > 0.5 ? 14 : 7) * dt);
    snap = false;
    cam.p.lerp(goal.p, k);
    cam.t.lerp(goal.t, k);
    const phone = w < 760;
    const needed = 2 * radToDeg(Math.atan(Math.tan(degToRad(hGoal / 2)) / camera.aspect));
    cam.fov += (Math.max(fovGoal, Math.min(needed, 78)) - cam.fov) * k;
    const hero = scroll < marks[1];
    cam.x += ((phone ? 0 : -side * 0.155 * w) - cam.x) * k;
    cam.y += ((phone && !riding && side ? (hero ? -0.02 : 0.17) * h : 0) - cam.y) * k;

    camera.position.copy(cam.p);
    if (!still && !state.paused && state.hasPointer) {
      const reach = riding > 0.5 ? 0.012 : clamp(cam.p.distanceTo(cam.t) * 0.03, 0.004, 0.09);
      camera.position.x += state.px * reach;
      camera.position.y -= state.py * reach * 0.7;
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

  const hooks = {
    build,
    inside(time, dt, w, h) {
      const pointer = state.hasPointer && !state.paused ? { x: state.px, y: state.py } : { x: 0, y: 0 };
      // The machine carries on behind the scenes: the failure and the approval happen on it.
      if (inside !== 'log') machine.update(time);
      if (inside === 'minds') return minds.frame(time, dt, w, h, progress.analyzers, pointer);
      if (inside === 'clockwork') return clockwork.frame(time, dt, w, h, progress.approve, pointer, state.dawn);
      if (inside === 'city') return city.frame(time, dt, w, h, progress.dawn, pointer, state.dawn, room.quality().level);
      return log.frame(time, dt, w / h, progress.log ?? 0, pointer, still);
    },
    frame(time, dt, camera, w, h, dawn, uAlarm, uPool) {
      clock = time;
      machine.update(time);
      shoot(camera, dt, w, h);
      uAlarm.value = alarm.a * (1 - dawn) * (still ? 1 : 0.88 + 0.12 * Math.sin(time * 3.2));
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

  const room = await createRoom(canvas, state, data, hooks);
  const setAlarm = (on) => gsap.to(alarm, { a: on, duration: still ? 0 : on ? 0.5 : 1.2, overwrite: 'auto' });
  const passOn = state.onStopped;
  state.onStopped = (k) => {
    setAlarm(1);
    passOn?.(k);
  };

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
    debug: { ...room.debug, spot, machine, cam },
    calibrate: room.calibrate,
    /** The scenes behind the doorways, in the order you meet them, so that walking in never stalls. */
    async warm() {
      for (const view of [log, minds, clockwork, city]) await room.warm(view);
    },
    quality: room.quality,
    resize: room.resize,
    pick: room.pick,
    act: room.act,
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
      state.dip = still ? 0 : Math.max(enter, leave, lensIn, lensOut, clockIn, clockOut, cityIn, cityOut);
      if (lensIn || lensOut) flash.set(minds.color()).multiplyScalar(0.85).toArray(tint);
      else if (clockOut) flash.setRGB(...MOON).lerp(day, state.dawn).toArray(tint);
      else if (cityIn || cityOut) flash.setRGB(...DUSK).lerp(sunny, state.dawn).toArray(tint);
      state.dipColor.set(...(lensIn || lensOut || clockOut || cityIn || cityOut ? tint : clockIn ? MOON : leave > enter ? EMBER : GLASS));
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
