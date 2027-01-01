import { CylinderGeometry, DoubleSide, Group, LatheGeometry, MathUtils, Mesh, MeshStandardMaterial, TorusGeometry, Vector2, Vector3 } from 'three';
import { audio } from '../audio.js';

const { clamp } = MathUtils;
/*
 * Paper and a bin. Pick a ball up, flick it, let go. Real gravity, real bounces, a rim that can spit it out, and a
 * little help with the aim, because the point is to enjoy throwing it.
 */
const G = 5.2;
const BIN = { x: 3.92, z: -2.72, r: 0.138, y: 0.31 };
const DESK = { x: [1.3, 2.7], z: [-3.52, -2.82], y: 0.75 };

export function createToss({ scene, sources, onScore, onMiss }) {
  // ---- the bin: a wire basket ----
  const bin = new Group();
  bin.userData.prop = 'bin';
  const metal = new MeshStandardMaterial({ color: 0x4a4654, metalness: 0.85, roughness: 0.4, side: DoubleSide });
  const [low, high] = [0.104, BIN.r];
  const wires = 26;
  for (let i = 0; i < wires; i++)
    for (const way of [-1, 1]) {
      // two families of leaning wires cross into a mesh
      const a = (i / wires) * Math.PI * 2;
      const b = a + way * 0.42;
      const from = new Vector3(Math.cos(a) * low, 0.012, Math.sin(a) * low);
      const to = new Vector3(Math.cos(b) * high, BIN.y, Math.sin(b) * high);
      const wire = new Mesh(new CylinderGeometry(0.0013, 0.0013, from.distanceTo(to), 5), metal);
      wire.position.lerpVectors(from, to, 0.5);
      wire.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
      bin.add(wire);
    }
  for (const [r, y, t] of [[high, BIN.y, 0.0052], [(low + high) / 2, BIN.y / 2, 0.0024], [low, 0.012, 0.005]]) {
    const ring = new Mesh(new TorusGeometry(r, t, 10, 56).rotateX(Math.PI / 2), metal);
    ring.position.y = y;
    bin.add(ring);
  }
  bin.add(new Mesh(new LatheGeometry([new Vector2(0, 0.008), new Vector2(low, 0.008)], 40), metal));
  bin.position.set(BIN.x, 0, BIN.z);
  scene.add(bin);

  const balls = sources.map((root, i) => {
    root.userData.prop = `ball${i}`;
    return { i, root, r: 0.04, at: root.position, home: root.position.clone(), v: new Vector3(), spin: new Vector3(), awake: false, inside: false, thrown: 0, scored: false };
  });
  let held = null;
  let distance = 1;
  const target = new Vector3();
  const flick = new Vector3();
  const aim = new Vector3();
  let wobble = 0;

  /** The throw that lands at (x, y, z), `up` metres per second upwards. */
  function solve(from, x, y, z, up) {
    const t = (up + Math.sqrt(Math.max(0, up * up + 2 * G * (from.y - y)))) / G;
    return aim.set((x - from.x) / t, up, (z - from.z) / t);
  }
  function launch(b) {
    b.awake = true;
    b.inside = b.scored = false;
    b.thrown = 1;
    b.spin.set(Math.random() * 14 - 7, Math.random() * 8, Math.random() * 14 - 7);
    audio.play('whip');
  }
  function step(b, dt) {
    b.v.y -= G * dt;
    b.at.addScaledVector(b.v, dt);
    const { at, v, r } = b;
    let hit = 0;
    const bounce = (axis, limit, sign, keep) => {
      at[axis] = limit;
      if (v[axis] * sign < 0) {
        hit = Math.abs(v[axis]);
        v[axis] *= -keep;
        for (const o of ['x', 'y', 'z']) if (o !== axis) v[o] *= 0.72;
      }
    };
    const [dx, dz] = [at.x - BIN.x, at.z - BIN.z];
    const d = Math.hypot(dx, dz) || 1e-4;
    if (b.inside) {
      const room = 0.06 + 0.03 * (at.y / BIN.y);
      if (d > room) {
        at.x = BIN.x + (dx / d) * room;
        at.z = BIN.z + (dz / d) * room;
        v.x *= -0.3;
        v.z *= -0.3;
      }
      if (at.y < r + 0.012) bounce('y', r + 0.012, 1, 0.25);
      if (at.y > BIN.y + r) b.inside = false;
    } else if (Math.abs(at.y - BIN.y) < r + 0.01 && d < BIN.r + r) {
      if (d < BIN.r - r * 0.35 && v.y < 0) {
        b.inside = true;
        if (!b.scored) ((b.scored = true), onScore(b.thrown > 0));
      } else {
        // the rim: push away from the nearest point of the ring
        const [nx, nz] = [BIN.x + (dx / d) * BIN.r, BIN.z + (dz / d) * BIN.r];
        const n = aim.set(at.x - nx, at.y - BIN.y, at.z - nz);
        const l = n.length() || 1e-4;
        if (l < r) {
          n.divideScalar(l);
          at.addScaledVector(n, r - l);
          const into = v.dot(n);
          if (into < 0) ((hit = -into), v.addScaledVector(n, -1.45 * into));
        }
      }
    } else if (at.y < BIN.y && d < BIN.r + r * 0.6) {
      const k = (BIN.r + r * 0.6) / d;
      at.x = BIN.x + dx * k;
      at.z = BIN.z + dz * k;
      v.x *= -0.35;
      v.z *= -0.35;
    }
    const onFloor = at.x > 0 && at.x < 4.2 && at.z > -3.6 && at.z < 0;
    const overDesk = at.x > DESK.x[0] && at.x < DESK.x[1] && at.z > DESK.z[0] && at.z < DESK.z[1];
    if (overDesk && at.y < DESK.y + r && at.y > DESK.y - 0.12) bounce('y', DESK.y + r, 1, 0.34);
    if (onFloor && at.y < r && at.y > -0.12) {
      bounce('y', r, 1, 0.36);
      if (b.thrown && !b.scored && hit > 0.25) ((b.thrown = 0), onMiss(at));
    }
    if (at.x < r && at.y < 2.8) bounce('x', r, 1, 0.4);
    if (at.z < -3.6 + r && at.y < 2.8 && at.y > -0.12) bounce('z', -3.6 + r, 1, 0.4);
    if (hit > 0.5) audio.play('paper');
    if (at.y < -4) {
      // over the edge of the room, into the dark
      at.copy(b.home);
      at.y += 0.4;
      v.set(0, 0, 0);
      b.thrown = 0;
      onMiss(null);
    }
    const slow = v.lengthSq() < 0.012;
    if (slow && (onFloor || overDesk || b.inside) && Math.abs(v.y) < 0.12) ((b.awake = false), v.set(0, 0, 0));
    b.root.rotation.x += b.spin.x * dt;
    b.root.rotation.z += b.spin.z * dt;
    if (hit) b.spin.multiplyScalar(0.55);
  }
  return {
    bin,
    roots: [...balls.map((b) => b.root), bin],
    label: (id) => (id === 'bin' ? (balls.some((b) => b.inside) ? 'Empty the bin' : 'The bin') : 'Throw it'),
    grab(i, far) {
      held = balls[i];
      held.awake = false;
      held.inside = false;
      distance = Math.max(0.5, far * 0.92);
      flick.set(0, 0, 0);
      target.copy(held.at);
      audio.play('paper');
    },
    carry(ray, dt) {
      if (!held) return;
      aim.copy(ray.origin).addScaledVector(ray.direction, distance);
      const v = aim.clone().sub(target).divideScalar(Math.max(dt, 0.012));
      flick.lerp(v, 0.45);
      target.copy(aim);
      target.y = Math.max(0.06, target.y);
    },
    release(camera) {
      const b = held;
      held = null;
      if (!b) return;
      camera.getWorldDirection(aim).setY(0).normalize();
      b.v.copy(flick).multiplyScalar(0.8).addScaledVector(aim, clamp(flick.y, 0, 3) * 0.75);
      b.v.clampLength(0, 4.6);
      if (b.v.length() > 0.8) {
        const { v, at } = b;
        const t = (v.y + Math.sqrt(Math.max(0, v.y * v.y + 2 * G * (at.y - BIN.y)))) / G;
        const off = Math.hypot(at.x + v.x * t - BIN.x, at.z + v.z * t - BIN.z);
        if (off < 0.75) v.lerp(solve(at, BIN.x, BIN.y, BIN.z, Math.max(1.4, v.y)), 0.86);
        launch(b);
      } else ((b.awake = true), (b.thrown = 0));
    },
    /** A click, a tap or the keyboard: a good throw that is not always perfect. */
    lob(i) {
      const b = balls[i ?? balls.findIndex((q) => !q.inside && !q.awake)];
      if (!b || b.awake) return;
      if (b.at.y < 0.1 && !b.inside) b.at.y = 0.12;
      wobble++;
      const miss = wobble % 4 === 3 ? 0.17 : 0.02;
      const a = Math.random() * 7;
      b.v.copy(solve(b.at, BIN.x + Math.cos(a) * miss, BIN.y, BIN.z + Math.sin(a) * miss, b.at.y > 0.5 ? 1.75 : 2.5));
      launch(b);
    },
    empty() {
      let some = false;
      for (const b of balls)
        if (b.inside) {
          some = true;
          b.inside = b.scored = false;
          b.at.y = BIN.y + 0.06;
          b.v.copy(solve(b.at, b.home.x, b.home.y, b.home.z, 2.7));
          b.awake = true;
          b.thrown = 0;
        }
      if (some) audio.play('whip');
      return some;
    },
    /** Morning: the ball on the desk goes in by itself. */
    morning() {
      if (!balls[0].inside && !balls[0].awake) this.lob(0);
    },
    frame(dt) {
      if (held) {
        held.at.lerp(target, 1 - Math.exp(-24 * dt));
        held.root.rotation.x += flick.y * dt * 2;
        held.root.rotation.z -= flick.x * dt * 2;
      }
      for (const b of balls) if (b.awake) for (let i = 0; i < 4; i++) b.awake && step(b, dt / 4);
    },
  };
}
