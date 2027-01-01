import { Box3, Group, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { audio } from '../audio.js';
import { spring } from './cut.js';

const { clamp, lerp, damp } = MathUtils;
/*
 * Mora, in person. It balances on a ball, looks at whatever you are doing, drives to wherever the floor is clicked,
 * can be picked up and put down (the desk will do), and its face says how the deploy is going.
 */
const DESK = { x: [1.32, 2.68], z: [-3.5, -2.84], y: 0.75 };
const ROOM = { x: [0.35, 4.05], z: [-3.3, -0.14] };
const ROUND = [
  [1.86, -2.38, 0.42], // chair
  [0.46, -3.12, 0.36], // plant
  [3.92, -2.72, 0.27], // bin
  [3.05, -3.1, 0.26], // the bench's legs and the desk's
  [3.9, -3.1, 0.3],
  [2.65, -2.9, 0.2],
  [1.35, -2.9, 0.2],
];
//            open  smile  sad  size  heart
const FACES = {
  calm: [1, 0, 0, 1, 0],
  happy: [1, 1, 0, 1.08, 0],
  sad: [0.8, 0, 1, 0.95, 0],
  wow: [1.05, 0, 0, 1.35, 0],
  cross: [0.5, 0, -1, 1, 0],
  love: [1, 0, 0, 1.25, 1],
  sleepy: [0.22, 0, 0.3, 1, 0],
};

export function createRobot({ nodes, scene, state, blob, say, still }) {
  const body = nodes.robot_body;
  const head = nodes.robot_head;
  const root = new Group(); // where it stands
  const tilt = new Group(); // how it leans
  scene.add(root);
  root.add(tilt);
  tilt.add(body);
  body.position.set(0, 0.066, 0);
  body.rotation.set(0, 0, 0);
  root.userData.prop = 'robot';
  const wheel = new Group();
  wheel.add(new Mesh(new SphereGeometry(0.05, 28, 20), new MeshStandardMaterial({ color: 0x1a171d, roughness: 0.55 })));
  for (const turn of [0, Math.PI / 2]) {
    const band = new Mesh(new TorusGeometry(0.0495, 0.0042, 8, 40), new MeshStandardMaterial({ color: 0xd9622a, roughness: 0.4 }));
    band.rotation.y = turn;
    wheel.add(band);
  }
  wheel.position.y = 0.05;
  tilt.add(wheel);

  // The face: two eyes drawn by distance fields, so one expression can melt into the next.
  nodes.robot_eyes.visible = false;
  head.updateWorldMatrix(true, true);
  const size = new Vector3();
  const middle = new Vector3();
  const box = new Box3().setFromObject(nodes.robot_eyes);
  box.getSize(size);
  head.worldToLocal(box.getCenter(middle));
  const face = { shape: { value: [1, 0, 0, 1, 0] }, look: { value: new Vector3() }, blink: { value: 1 }, glow: { value: 1 }, tint: { value: new Vector3(0.45, 0.95, 0.88) } };
  const wide = size.x * 1.7;
  const eyes = new Mesh(
    new PlaneGeometry(wide, wide * 0.62),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: face,
      vertexShader: 'varying vec2 u; void main(){ u=(uv-.5)*vec2(1.,.62); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform float shape[5]; uniform vec3 look,tint; uniform float blink,glow; varying vec2 u;
        float heart(vec2 p){ p.x=abs(p.x); p.y+=.55; p*=.82; return p.y+p.x>1.?length(p-vec2(.25,.75))-.3536:sqrt(min(dot(p-vec2(0.,1.),p-vec2(0.,1.)),dot(p-.5*max(p.x+p.y,0.),p-.5*max(p.x+p.y,0.))))*sign(p.x-p.y); }
        void main(){ float d=9.; for(int i=0;i<2;i++){ float s=i==0?-1.:1.; vec2 q=(u-vec2(s*.185,0.)-look.xy*.055)/(.098*shape[3]);
            float open=max(.07,shape[0]*blink); float e=(length(q*vec2(1.,1./open))-1.)*open;
            e=max(e,-(length(q+vec2(0.,.62))-1.02)*shape[1]-(1.-shape[1])*4.);                       // a smile pushes the eye up from below
            e=max(e,dot(q,normalize(vec2(s*shape[2]*.55,1.)))-mix(2.,.32,min(1.,abs(shape[2]))));    // a lid, slanting in or out
            e=mix(e,heart(q)*1.1,shape[4]); d=min(d,e); }
          float w=fwidth(d); float a=smoothstep(w,-w,d); gl_FragColor=vec4(tint*glow*(.80+.42*smoothstep(0.,-.8,d)),max(a,.16*exp(-max(d,0.)*3.4))); }`,
    }),
  );
  eyes.position.copy(middle);
  eyes.position.z += size.z / 2 + 0.0015;
  head.add(eyes);

  const at = new Vector3(3.62, 0, -1.3);
  const speed = new Vector3();
  let heading = 0.55;
  let turnRate = 0;
  let goal = null;
  let arrive = null;
  let vy = 0;
  let held = null;
  let mood = 'calm';
  let moodUntil = 0;
  let clock = 0;
  let nextBlink = 2;
  let spins = 0;
  const squash = spring(260, 13, 1);
  const leanX = spring(120, 10);
  const leanZ = spring(120, 10);
  const yaw = spring(90, 13);
  const nod = spring(90, 13);
  const roll = spring(70, 9);
  const v = new Vector3();
  const eyeline = new Vector3(4, 2, 1);
  let gaze = null; // a point something interesting is happening at
  let gazeUntil = 0;
  let dance = 0;

  const floorAt = (x, z) => (x > DESK.x[0] && x < DESK.x[1] && z > DESK.z[0] && z < DESK.z[1] ? DESK.y : 0);
  const feel = (name, seconds = 2) => ((mood = name), (moodUntil = clock + seconds));
  const usual = () => ({ stopped: 'sad', approved: 'happy' })[state.phase] ?? 'calm';
  function hop(power = 1.25) {
    if (at.y > floorAt(at.x, at.z) + 0.01 || held) return;
    vy = power;
    squash.v = 5;
  }
  /** Drive to a point on the floor. */
  function go(x, z, then) {
    goal = { x: clamp(x, ...ROOM.x), z: clamp(z, ...ROOM.z), since: clock };
    arrive = then ?? null;
    if (still) (at.set(goal.x, 0, goal.z), (goal = null), arrive?.());
  }
  const LINES = {
    green: ['Every stage is green. Suspicious.', 'I read logs so you can sleep.', 'Break something. I’m bored.'],
    running: ['Watch the marble.'],
    stopped: [
      () => `${state.incident?.stage} stopped. I matched “${state.incident?.hit}”.`,
      'The fix is written. I can’t run it without you.',
      'It’s 03:12. It has been 03:12 for a while.',
    ],
    approved: ['You said yes. Go to bed.', 'One lever. That’s all it took.'],
  };
  let line = 0;
  function talk() {
    const list = LINES[state.phase] ?? LINES.green;
    const next = list[line++ % list.length];
    say('robot', typeof next === 'function' ? next() : next);
  }

  return {
    root,
    at,
    feel,
    hop,
    go,
    talk,
    get held() {
      return !!held;
    },
    /** Clicked. */
    act() {
      hop();
      feel(state.phase === 'stopped' ? 'wow' : 'happy', 1.8);
      audio.play('chirp');
      if (state.phase === 'approved') spins = 1;
      talk();
    },
    pickUp() {
      held = at.clone();
      goal = null;
      feel('wow', 99);
      audio.play('chirp');
    },
    carry(point) {
      held?.copy(point);
    },
    drop() {
      if (!held) return;
      held = null;
      vy = 0;
      at.x = clamp(at.x, ...ROOM.x);
      at.z = clamp(at.z, -3.42, ROOM.z[1]);
      feel('wow', 0.5);
    },
    /** Something happened over there. */
    notice(point, seconds = 2) {
      gaze = (gaze ?? new Vector3()).copy(point);
      gazeUntil = clock + seconds;
    },
    cheer() {
      feel('love', 2.4);
      hop(1.5);
      spins = 1;
    },
    frame(time, dt, camera, beat) {
      clock += dt; // its own time, so a hidden tab cannot make it give up on where it was going
      if (clock > moodUntil) mood = usual();
      const lively = !still && !state.paused;
      const base = floorAt(at.x, at.z);
      if (held) {
        v.copy(held).sub(at);
        speed.copy(v).multiplyScalar(9);
        at.addScaledVector(v, 1 - Math.exp(-14 * dt));
        leanX.to = clamp(speed.z * 0.13, -0.7, 0.7);
        leanZ.to = clamp(-speed.x * 0.13, -0.7, 0.7);
      } else {
        // fall, bounce once, settle
        if (at.y > base || vy !== 0) {
          vy -= 7.5 * dt;
          at.y += vy * dt;
          if (at.y <= base) {
            at.y = base;
            const hard = -vy;
            vy = hard > 1.1 ? hard * 0.28 : 0;
            squash.v -= Math.min(9, hard * 4.5);
            if (hard > 0.7) audio.play('tap');
          }
        }
        const want = { x: 0, z: 0 };
        if (goal) {
          const [dx, dz] = [goal.x - at.x, goal.z - at.z];
          const far = Math.hypot(dx, dz);
          if (far < 0.05 || clock - goal.since > 9) {
            const done = arrive;
            goal = arrive = null;
            done?.();
          } else {
            const pace = Math.min(0.95, far * 2.4 + 0.08);
            want.x = (dx / far) * pace;
            want.z = (dz / far) * pace;
          }
        }
        if (base === 0 && at.y < 0.3)
          for (const [x, z, r] of ROUND) {
            const [dx, dz] = [at.x - x, at.z - z];
            const d = Math.hypot(dx, dz) || 0.01;
            if (d > r + 0.12) continue;
            const push = (r + 0.12 - d) * 9;
            // round it, on whichever side is already closer to where it is going
            const side = goal && dx * (goal.z - z) - dz * (goal.x - x) > 0 ? 1 : -1;
            want.x += (dx / d) * push + (goal ? (-dz / d) * side * push * 0.9 : 0);
            want.z += (dz / d) * push + (goal ? (dx / d) * side * push * 0.9 : 0);
          }
        const [px, pz] = [speed.x, speed.z];
        speed.x = damp(speed.x, want.x, 5, dt);
        speed.z = damp(speed.z, want.z, 5, dt);
        at.x = clamp(at.x + speed.x * dt, 0.2, 4.1);
        at.z = clamp(at.z + speed.z * dt, -3.5, -0.08);
        const moving = Math.hypot(speed.x, speed.z);
        if (moving > 0.06 && goal) {
          let d = Math.atan2(speed.x, speed.z) - heading;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          turnRate = damp(turnRate, d * 7, 9, dt);
        } else turnRate = damp(turnRate, 0, 9, dt);
        // on a ball you lean into it, and lean back to stop
        const [ax, az] = [(speed.x - px) / Math.max(dt, 0.008), (speed.z - pz) / Math.max(dt, 0.008)];
        leanX.to = clamp(speed.z * 0.2 + az * 0.09, -0.4, 0.4);
        leanZ.to = clamp(-speed.x * 0.2 - ax * 0.09, -0.4, 0.4);
        wheel.rotation.x += (speed.z * dt) / 0.05;
        wheel.rotation.z -= (speed.x * dt) / 0.05;
      }
      if (spins > 0) {
        const step = Math.min(spins, dt * 1.7);
        spins -= step;
        heading += step * Math.PI * 2;
      }
      heading += turnRate * dt;
      dance = damp(dance, beat.on ? 1 : 0, 4, dt);
      const nodding = dance * beat.hit;

      root.position.copy(at);
      const sway = lively ? Math.sin(time * 1.9) * 0.012 : 0;
      tilt.rotation.set(leanX.step(dt) + nodding * 0.05, 0, leanZ.step(dt) + sway + dance * Math.sin(beat.phase * Math.PI) * 0.07);
      const s = clamp(squash.step(dt), 0.6, 1.4);
      tilt.scale.set(1 / Math.sqrt(s), s - nodding * 0.05, 1 / Math.sqrt(s));
      body.rotation.y = heading;

      // what it looks at: news first, then whoever is moving the pointer
      if (gaze && clock < gazeUntil) v.copy(gaze);
      else if (state.hasPointer && lively) {
        v.set(state.px, -state.py, 0.5).unproject(camera).sub(camera.position).normalize();
        const reach = Math.max(0.6, camera.position.distanceTo(root.position) * 0.82);
        v.multiplyScalar(reach).add(camera.position);
      } else v.copy(camera.position.distanceTo(root.position) < 3 ? camera.position : eyeline); // close up, it looks back at you
      v.sub(root.position);
      v.y -= 0.24;
      let to = Math.atan2(v.x, v.z) - heading;
      to = Math.atan2(Math.sin(to), Math.cos(to));
      if (!goal && !held && Math.abs(to) > 1.15) turnRate = damp(turnRate, to * 1.6, 3, dt);
      yaw.to = clamp(to, -1.15, 1.15);
      nod.to = clamp(-Math.atan2(v.y, Math.hypot(v.x, v.z)), -0.5, 0.4) * 0.75 + nodding * 0.2 + (mood === 'sad' ? 0.16 : 0);
      roll.to = mood === 'happy' || mood === 'love' ? Math.sin(time * 6) * 0.09 : mood === 'sad' ? 0.1 : 0;
      head.rotation.set(nod.step(dt), yaw.step(dt), roll.step(dt));

      nextBlink -= dt;
      if (nextBlink < 0) nextBlink = 1.6 + Math.random() * 3.6;
      face.blink.value = still ? 1 : nextBlink < 0.13 ? Math.abs(nextBlink / 0.065 - 1) : 1;
      const want = FACES[mood];
      const k = 1 - Math.exp(-15 * dt);
      face.shape.value = face.shape.value.map((n, i) => lerp(n, want[i], still ? 1 : k));
      face.look.value.set(clamp(yaw.to, -1, 1) * 0.6, clamp(-nod.to, -0.6, 0.6), 0);
      const hot = state.phase === 'stopped' && mood !== 'love' ? 1 : 0;
      face.tint.value.lerp(middle.set(lerp(0.42, 1.0, hot), lerp(0.98, 0.46, hot), lerp(0.88, 0.3, hot)), k * 0.4);

      blob.position.set(at.x, base + 0.004, at.z);
      const high = clamp((at.y - base) * 3, 0, 1);
      blob.scale.setScalar(1 + high * 0.9);
      blob.material.opacity = 0.75 * (1 - high * 0.75);
    },
  };
}
