import { Vector3 } from 'three';

/*
 * The map. One unit is one storey, about 3.4 metres. The avenue runs along z; the plane flies down the middle.
 * Everything here is a box in one instanced draw: [x, y, z, w, h, l, id, kind, floor-of-this-part].
 */
export const STAGES = ['CODE INTEGRATION', 'BUILD', 'TEST', 'CONTAINERIZE', 'DEPLOY'];
export const TOWERS = STAGES.map((_, i) =>
  i === 4 ? new Vector3(0, 31, -112) : new Vector3(i % 2 ? 13 : -13, 24 + i, -14 - i * 22),
);
// What a box is made of. Zero and up have windows.
export const KIND = {
  STONE: 0,
  GLASS: 1,
  RIBBON: 2,
  BRICK: 3,
  TRIM: -1,
  METAL: -2,
  LAMP: -3,
  TANK: -4,
  AWNING: -5,
  RED: -6,
  GREEN: -7,
};
export const CROSSINGS = [19, -25, -69];
const AVENUE_END = -104;

export function planCity() {
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const between = (a, b) => a + random() * (b - a);
  const boxes = [];
  const tanks = [];
  let id = 0;
  const box = (x, y, z, w, h, l, kind) => boxes.push([x, y + h / 2, z, w, h, l, id, kind]);

  /** Edge of a roof: a low wall all the way round, so roofs are not lids. */
  function parapet(x, y, z, w, l, h = 0.34, t = 0.14) {
    box(x, y, z + l / 2 - t / 2, w + 0.12, h, t, KIND.TRIM);
    box(x, y, z - l / 2 + t / 2, w + 0.12, h, t, KIND.TRIM);
    box(x + w / 2 - t / 2, y, z, t, h, l, KIND.TRIM);
    box(x - w / 2 + t / 2, y, z, t, h, l, KIND.TRIM);
  }
  function roofGear(x, y, z, w, l) {
    // stair head, then machines, then sometimes a water tank on legs
    const sx = x + between(-0.25, 0.25) * w;
    const sz = z + between(-0.25, 0.25) * l;
    box(sx, y, sz, 1.5, 1.1, 1.2, KIND.TRIM);
    const units = 2 + Math.floor(random() * 5);
    const row = between(-0.32, 0.32) * l;
    for (let i = 0; i < units; i++) {
      const ux = x - w * 0.36 + i * 0.85;
      if (ux > x + w * 0.38) break;
      box(ux, y, z + row, 0.6, between(0.3, 0.55), 0.6, KIND.METAL);
    }
    if (random() > 0.5) box(x, y, z - l * 0.22, w * 0.62, 0.16, 0.18, KIND.METAL);
    if (random() > 0.62 && w > 5) {
      const tx = x + w * 0.27;
      const tz = z + l * 0.24;
      for (const [ax, az] of [
        [-0.4, -0.4],
        [0.4, -0.4],
        [-0.4, 0.4],
        [0.4, 0.4],
      ])
        box(tx + ax, y, tz + az, 0.07, 0.9, 0.07, KIND.METAL);
      tanks.push([tx, y + 0.9, tz, 0.72, 1.35, id]);
    }
    if (random() > 0.7) box(x - w * 0.3, y, z + l * 0.3, 0.05, between(1.5, 4), 0.05, KIND.METAL);
  }

  /** What people have bolted on to the side that faces the avenue. */
  function avenueSide(x, z, w, l, h, kind) {
    const s = x > 0 ? -1 : 1; // which way the avenue is
    const face = x + (s * w) / 2;
    if (Math.abs(face) > 8.4) return;
    if (kind === KIND.STONE || kind === KIND.BRICK) {
      // the shader puts a window in every cell of this grid; hang the air conditioners in some of them
      const count = Math.max(1, Math.floor((l - 0.64) / (kind === KIND.STONE ? 0.78 : 0.86)));
      const cell = (l - 0.64) / count;
      const low = Math.min(h, 8);
      for (let f = 2; f < low; f++)
        for (let c = 0; c < count; c++)
          if (random() > 0.9)
            box(face + s * 0.06, f + 0.23, z - l / 2 + 0.32 + (c + 0.5) * cell, 0.24, 0.17, 0.3, KIND.METAL);
    }
    if (kind === KIND.BRICK && l > 4) {
      const at = z + between(-0.2, 0.2) * l;
      const out = face + s * 0.26;
      for (let f = 2; f < h - 0.5; f++) {
        box(out, f + 0.06, at, 0.46, 0.03, 2.1, KIND.METAL);
        for (const y of [0.22, 0.38]) box(face + s * 0.48, f + y, at, 0.02, 0.02, 2.1, KIND.METAL);
        for (let b = -5; b <= 5; b++) box(face + s * 0.48, f + 0.08, at + b * 0.21, 0.014, 0.3, 0.014, KIND.METAL);
        const side = f % 2 ? 0.7 : -0.7;
        for (const e of [-0.09, 0.09]) box(face + s * 0.3, f - 0.94, at + side + e, 0.02, 1, 0.02, KIND.METAL);
        for (let r = 0; r < 5; r++) box(face + s * 0.3, f - 0.86 + r * 0.19, at + side, 0.015, 0.015, 0.18, KIND.METAL);
      }
    }
    for (let a = z - l / 2 + 1; a < z + l / 2 - 0.9; a += 1.9)
      if (random() > 0.45) {
        box(face + s * 0.3, 0.74, a, 0.6, 0.035, 1.5, KIND.AWNING);
        box(face + s * 0.6, 0.63, a, 0.02, 0.13, 1.5, KIND.AWNING);
      }
  }

  function building(x, z, w, l, h, near) {
    id++;
    const kind = [KIND.STONE, KIND.STONE, KIND.BRICK, KIND.BRICK, KIND.RIBBON, KIND.GLASS][Math.floor(random() * 6)];
    const old = kind === KIND.STONE || kind === KIND.BRICK;
    h = Math.round(h);
    // Older blocks step back near the top, the way zoning made them.
    const steps = old && h > 11 && Math.min(w, l) > 6 ? (random() > 0.5 ? 2 : 1) : 0;
    let y = 0;
    let [cw, cl] = [w, l];
    for (let s = 0; s <= steps; s++) {
      const part = s < steps ? Math.round((h - y) * between(0.55, 0.7)) : h - y;
      if (part < 1) break;
      box(x, y, z, cw, part, cl, kind);
      y += part;
      if (near) {
        if (old) box(x, y - 0.12, z, cw + 0.34, 0.2, cl + 0.34, KIND.TRIM);
        parapet(x, y, z, cw, cl);
      }
      if (s < steps) [cw, cl] = [cw - between(1.2, 2), cl - between(1.2, 2)];
    }
    if (near) {
      if (old && h > 5) box(x, 1.62, z, w + 0.2, 0.14, l + 0.2, KIND.TRIM);
      roofGear(x, y, z, cw, cl);
      avenueSide(x, z, w, l, h, kind);
    } else if (random() > 0.4) box(x, y, z, cw * 0.4, 0.9, cl * 0.35, KIND.TRIM);
  }

  /** Split a block into lots until they are the size of a building. Neighbours share walls. */
  function lots(x0, z0, x1, z1, near) {
    const w = x1 - x0;
    const l = z1 - z0;
    if (w < 2.5 || l < 2.5) return;
    const most = near ? 11 : 14;
    if (w > most || l > most) {
      const cut = between(0.4, 0.6);
      if (w > l) return (lots(x0, z0, x0 + w * cut, z1, near), lots(x0 + w * cut, z0, x1, z1, near));
      return (lots(x0, z0, x1, z0 + l * cut, near), lots(x0, z0 + l * cut, x1, z1, near));
    }
    if (random() > 0.95 && !near) return; // a yard
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const roll = random();
    let h = 5 + roll * 8 + (roll > 0.78 ? 5 : 0);
    if (Math.abs(cx) > 45 && random() > 0.8) h += between(6, 15);
    if (cz < -150 && Math.abs(cx - 18) > 26 && random() > 0.6) h += between(8, 20);
    building(cx, cz, w - 0.06, l - 0.06, h, near);
  }

  const bands = [];
  for (const side of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const a = 8 + i * 29;
      bands.push(side < 0 ? [-(a + 22), -a] : [a, a + 22]);
    }
  for (let zTop = 63 - 4; zTop > -270; zTop -= 44) {
    const z0 = zTop - 36;
    for (const [x0, x1] of bands) {
      const inner = x0 === 8 || x1 === -8;
      const near = Math.abs(x0 + x1) / 2 < 50 && zTop > -120;
      const tower = inner && TOWERS.slice(0, 4).find((t) => t.x > x0 && t.x < x1 && t.z > z0 && t.z < zTop);
      if (!tower) {
        lots(x0, z0, x1, zTop, near);
        continue;
      }
      // the tower owns the corner of the block that faces the avenue
      const front = x0 > 0 ? [x0, 19] : [-19, x1];
      const back = x0 > 0 ? [19, x1] : [x0, -19];
      lots(back[0], z0, back[1], zTop, near);
      lots(front[0], z0, front[1], tower.z - 5.6, near);
      lots(front[0], tower.z + 5.6, front[1], zTop, near);
    }
    if (zTop < -110) lots(-8, z0, 8, zTop, false);
  }

  // ---- the five towers ----
  TOWERS.forEach((s, i) => {
    id++;
    const kind = [KIND.STONE, KIND.RIBBON, KIND.GLASS, KIND.STONE, KIND.GLASS][i];
    box(s.x, 0, s.z, 11, 6, 11, kind === KIND.GLASS ? KIND.STONE : kind);
    parapet(s.x, 6, s.z, 11, 11, 0.4);
    box(s.x, 6, s.z, 9, s.y - 6, 9, kind);
    // fins and belts, real geometry so that they catch light and throw shadow
    for (const a of [-4.5, 4.5])
      for (const b of [-4.5, 4.5]) box(s.x + a, 6, s.z + b, 0.62, s.y - 5.6, 0.62, KIND.TRIM);
    if (kind === KIND.STONE)
      for (const a of [-2.7, -0.9, 0.9, 2.7])
        for (const f of [-1, 1]) {
          box(s.x + a, 6, s.z + f * 4.56, 0.26, s.y - 6, 0.24, KIND.TRIM);
          box(s.x + f * 4.56, 6, s.z + a, 0.24, s.y - 6, 0.26, KIND.TRIM);
        }
    for (const y of [6, Math.round(s.y * 0.62), s.y - 1]) box(s.x, y - 0.1, s.z, 9.5, 0.26, 9.5, KIND.TRIM);
    parapet(s.x, s.y, s.z, 9.3, 9.3, 0.42, 0.2);
    box(s.x, s.y, s.z - 1.2, 5.4, 2.3, 4.2, KIND.TRIM);
    box(s.x, s.y + 2.3, s.z - 1.2, 5.7, 0.14, 4.5, KIND.METAL);
    for (const a of [-1.6, 0, 1.6]) box(s.x + a, s.y + 2.44, s.z - 1.2, 1, 0.5, 1, KIND.METAL);
    box(s.x + 2, s.y + 2.4, s.z - 2, 0.14, 6, 0.14, KIND.METAL);
    box(s.x + 2, s.y + 8.4, s.z - 2, 0.06, 2.6, 0.06, KIND.METAL);
    // the sign's scaffold
    for (const a of [-4.6, -2.3, 0, 2.3, 4.6]) {
      box(s.x + a, s.y, s.z + 4, 0.1, 4.1, 0.1, KIND.METAL);
      box(s.x + a, s.y + 0.2, s.z + 3.3, 0.07, 0.07, 1.4, KIND.METAL);
    }
    for (const y of [1.75, 4.1]) box(s.x, s.y + y, s.z + 4, 9.8, 0.09, 0.09, KIND.METAL);
  });

  // ---- lamps along the avenue ----
  const lamps = [];
  id = 0;
  for (let z = 56; z > AVENUE_END; z -= 8)
    for (const side of [-1, 1]) {
      box(side * 4.7, 0, z, 0.07, 2.6, 0.07, KIND.METAL);
      box(side * 4.35, 2.56, z, 0.75, 0.05, 0.05, KIND.METAL);
      box(side * 4.05, 2.5, z, 0.34, 0.06, 0.14, KIND.LAMP);
      lamps.push([side * 4.05, 2.48, z]);
    }
  // traffic lights at the crossings
  for (const z of CROSSINGS)
    for (const side of [-1, 1]) {
      box(side * 4.6, 0, z + side * 4.6, 0.06, 2.1, 0.06, KIND.METAL);
      box(side * 3.9, 2.05, z + side * 4.6, 1.4, 0.05, 0.05, KIND.METAL);
      box(side * 3.3, 1.68, z + side * 4.6, 0.15, 0.44, 0.13, KIND.METAL);
      box(side * 3.3, 1.97, z + side * 4.6, 0.09, 0.09, 0.16, KIND.RED);
      box(side * 3.3, 1.72, z + side * 4.6, 0.09, 0.09, 0.16, KIND.GREEN);
    }

  // ---- how high the city is at any point, for ambient occlusion ----
  const N = 256;
  const heights = new Uint8Array(N * N);
  for (const [x, y, z, w, h, l, , kind] of boxes) {
    if (kind < 0) continue;
    const top = Math.min(255, (y + h / 2) * 5);
    for (let j = Math.max(0, Math.ceil(z - l / 2 + 192)); j < Math.min(N, z + l / 2 + 192); j++)
      for (let i = Math.max(0, Math.ceil(x - w / 2 + 128)); i < Math.min(N, x + w / 2 + 128); i++)
        heights[j * N + i] = Math.max(heights[j * N + i], top);
  }

  const trees = [];
  for (let z = 52; z > AVENUE_END; z -= 4)
    for (const side of [-1, 1]) {
      if (Math.round(z / 4) % 2 === 0 || CROSSINGS.some((c) => Math.abs(c - z) < 6)) continue;
      trees.push([side * (5.9 + random() * 0.3), z + random() - 0.5, 0.75 + random() * 0.4, random()]);
    }
  return { boxes, tanks, lamps, trees, heights, N };
}
