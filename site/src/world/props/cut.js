import { BufferAttribute, BufferGeometry, Group, Mesh, Vector3 } from 'three';

/*
 * The room is one baked model. To make a mug something you can pick up, its triangles are taken out of the room and
 * given a mesh of their own. The piece keeps the room's material, so the light baked into it comes along.
 *   want: { id: { from: [x,y,z], to: [x,y,z], only?: [materials], not?: [materials], drop?: true } }
 * A triangle belongs to the first box its middle is in. `drop` throws the piece away: something better takes its place.
 */
export function cutOut(root, want) {
  const boxes = Object.entries(want);
  const found = {};
  const p = [new Vector3(), new Vector3(), new Vector3()];
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { geometry, material, matrixWorld } = mesh;
    const { position } = geometry.attributes;
    const index = geometry.index ? geometry.index.array : Uint32Array.from({ length: position.count }, (_, i) => i);
    const stay = [];
    const taken = {};
    for (let i = 0; i < index.length; i += 3) {
      for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(position, index[i + k]).applyMatrix4(matrixWorld);
      const [x, y, z] = ['x', 'y', 'z'].map((a) => (p[0][a] + p[1][a] + p[2][a]) / 3);
      const hit = boxes.find(
        ([, { from, to, only, not }]) =>
          x > from[0] && x < to[0] && y > from[1] && y < to[1] && z > from[2] && z < to[2] &&
          !(only && !only.includes(material.name)) && !not?.includes(material.name),
      );
      if (hit) (taken[hit[0]] ??= []).push(index[i], index[i + 1], index[i + 2]);
      else stay.push(index[i], index[i + 1], index[i + 2]);
    }
    if (stay.length < index.length) geometry.setIndex(stay);
    for (const [id, list] of Object.entries(taken)) {
      if (want[id].drop) continue;
      const seen = new Map();
      const piece = new BufferGeometry();
      piece.setIndex(list.map((v) => seen.get(v) ?? (seen.set(v, seen.size), seen.size - 1)));
      for (const [name, from] of Object.entries(geometry.attributes)) {
        const to = new Float32Array(seen.size * from.itemSize);
        for (const [old, now] of seen) for (let c = 0; c < from.itemSize; c++) to[now * from.itemSize + c] = from.getComponent(old, c);
        piece.setAttribute(name, new BufferAttribute(to, from.itemSize));
      }
      piece.applyMatrix4(matrixWorld);
      (found[id] ??= []).push(new Mesh(piece, material));
    }
  });
  /** The piece as a group that turns and moves about `pivot`. */
  return (id, x, y, z) => {
    const group = new Group();
    group.position.set(x, y, z);
    for (const mesh of found[id] ?? []) {
      mesh.geometry.translate(-x, -y, -z);
      group.add(mesh);
    }
    return group;
  };
}

/** A spring: set `to`, call step(dt), read x. Keeps its speed when `to` changes, so it can be interrupted. */
export const spring = (k = 160, c = 14, x = 0) => ({
  x,
  v: 0,
  to: x,
  step(dt) {
    // two half steps: stays stable on slow frames
    for (let i = 0; i < 2; i++) {
      this.v += ((this.to - this.x) * k - this.v * c) * dt * 0.5;
      this.x += this.v * dt * 0.5;
    }
    return this.x;
  },
});
