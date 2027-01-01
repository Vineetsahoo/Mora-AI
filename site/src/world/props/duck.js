import { BufferAttribute, BufferGeometry, Group, Mesh, MeshPhysicalMaterial, SphereGeometry } from 'three';

/*
 * The rubber duck in the drawer. It is not modelled from boxes: it is a distance field (body, tail, breast, head, bill,
 * all melted into each other with a smooth union) turned into a mesh when the page opens, by surface nets.
 */
const ball = (x, y, z, cx, cy, cz, rx, ry, rz) => {
  const [a, b, c] = [(x - cx) / rx, (y - cy) / ry, (z - cz) / rz];
  const k = Math.hypot(a, b, c);
  const g = Math.hypot(a / rx, b / ry, c / rz);
  return g < 1e-6 ? -Math.min(rx, ry, rz) : (k * (k - 1)) / g;
};
const melt = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * h * k * (1 / 6);
};
// one unit is about the length of the duck; it looks along +z
const bill = (x, y, z) => melt(ball(x, y, z, 0, 0.735, 0.5, 0.135, 0.045, 0.16), ball(x, y, z, 0, 0.69, 0.47, 0.11, 0.035, 0.12), 0.05);
function field(x, y, z) {
  let d = ball(x, y, z, 0, 0.27, -0.02, 0.36, 0.28, 0.46);
  d = melt(d, ball(x, y, z, 0, 0.34, 0.2, 0.27, 0.25, 0.24), 0.18);
  d = melt(d, ball(x, y, z, 0, 0.5, -0.46, 0.13, 0.09, 0.17), 0.24); // tail
  for (const s of [-1, 1]) d = melt(d, ball(x, y, z, s * 0.31, 0.36, -0.08, 0.09, 0.15, 0.26), 0.07); // wings
  d = melt(d, ball(x, y, z, 0, 0.76, 0.2, 0.255, 0.25, 0.25), 0.13);
  d = melt(d, bill(x, y, z), 0.028);
  return Math.max(d, 0.03 - y); // sits flat
}

function net(f, lo, hi, n) {
  const step = lo.map((v, a) => (hi[a] - v) / n);
  const w = n + 1;
  const grid = new Float32Array(w * w * w);
  const id = (i, j, k) => i + w * (j + w * k);
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) grid[id(i, j, k)] = f(lo[0] + i * step[0], lo[1] + j * step[1], lo[2] + k * step[2]);
  const cell = new Int32Array(w * w * w).fill(-1);
  const at = [];
  const corner = Array.from({ length: 8 }, (_, c) => [c & 1, (c >> 1) & 1, c >> 2]);
  for (let k = 0; k < n; k++)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const v = corner.map(([a, b, c]) => grid[id(i + a, j + b, k + c)]);
        const inside = v.filter((q) => q < 0).length;
        if (!inside || inside === 8) continue;
        const sum = [0, 0, 0];
        let many = 0;
        for (let a = 0; a < 8; a++)
          for (const bit of [1, 2, 4]) {
            const b = a | bit;
            if (b === a || v[a] < 0 === v[b] < 0) continue;
            const t = v[a] / (v[a] - v[b]);
            for (let q = 0; q < 3; q++) sum[q] += corner[a][q] + (corner[b][q] - corner[a][q]) * t;
            many++;
          }
        cell[id(i, j, k)] = at.length / 3;
        [i, j, k].forEach((base, q) => at.push(lo[q] + (base + sum[q] / many) * step[q]));
      }
  const faces = [];
  for (let k = 1; k < n; k++)
    for (let j = 1; j < n; j++)
      for (let i = 1; i < n; i++) {
        const here = grid[id(i, j, k)] < 0;
        const quad = (a, b, c, d, flip) => (flip ? faces.push(a, c, b, b, c, d) : faces.push(a, b, c, b, d, c));
        if (here !== grid[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j - 1, k)], cell[id(i, j, k)], !here);
        if (here !== grid[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k - 1)], cell[id(i, j, k)], !here);
        if (here !== grid[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i - 1, j, k)], cell[id(i, j, k)], !here);
      }
  return { at, faces };
}

export function createDuck(size = 0.085) {
  const { at, faces } = net(field, [-0.5, -0.04, -0.72], [0.5, 1.1, 0.74], 46);
  const g = new BufferGeometry();
  const normal = new Float32Array(at.length);
  const color = new Float32Array(at.length);
  const e = 0.004;
  for (let i = 0; i < at.length; i += 3) {
    const [x, y, z] = [at[i], at[i + 1], at[i + 2]];
    const d = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)];
    const l = Math.hypot(...d) || 1;
    normal.set(d.map((q) => q / l), i);
    color.set(bill(x, y, z) < 0.012 ? [0.95, 0.2, 0.015] : [1, 0.62, 0.03], i);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('color', new BufferAttribute(color, 3));
  g.setIndex(faces);
  const duck = new Group();
  const body = new Mesh(g, new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.25, emissive: 0x5a2800, emissiveIntensity: 0.35 }));
  duck.add(body);
  const eye = new MeshPhysicalMaterial({ color: 0x0a0806, roughness: 0.08, clearcoat: 1 });
  for (const s of [-1, 1]) {
    const m = new Mesh(new SphereGeometry(0.036, 18, 14), eye);
    m.position.set(s * 0.125, 0.83, 0.405);
    duck.add(m);
  }
  duck.scale.setScalar(size);
  return duck;
}
