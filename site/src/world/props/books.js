import { BackSide, BufferAttribute, CanvasTexture, Color, FrontSide, Group, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import gsap from 'gsap';
import { RULES, SAMPLES, STAGES } from '../../incidents.js';
import { audio } from '../audio.js';
import { spring } from './cut.js';

const { lerp, smoothstep } = MathUtils;
/*
 * The shelf holds Mora's runbooks. Five of them are the five local rules, printed from the same data the site matches
 * logs with, so a book can never disagree with the machine. A book tips out when pointed at, and when it is taken it
 * slides off the shelf, turns round and opens; its pages bend as they turn.
 */
const DEEP = 0.17;
const SHELF = { y: 1.617, z: -3.386 };
const rule = (key) => RULES.find((r) => r.key === key);
const about = {
  build: 'Read the first error, not the last. The rest are usually its echo.',
  test: 'Run it again before you fix it. If it passes, the test is the bug.',
  config: 'It worked locally because locally had the variable.',
  dependency: 'Nobody upgraded anything. The lockfile disagrees.',
  infrastructure: 'Killed is not crashed. The pod did what it was told to.',
};
//          x      wide   tall   cloth     foil       title
const BOOKS = [
  [3.407, 0.034, 0.219, '#8e1410', '#f3c77a', 'Infrastructure', 'infrastructure'],
  [3.452, 0.048, 0.247, '#0f5257', '#e9d9b0', 'Dependency', 'dependency'],
  [3.497, 0.034, 0.235, '#cfc3aa', '#7b2a1c', 'The readers', 'readers'],
  [3.5385, 0.041, 0.213, '#182c78', '#d9dcea', 'Test', 'test'],
  [3.5865, 0.047, 0.209, '#b47716', '#2a1606', 'Config', 'config'],
  [3.634, 0.04, 0.241, '#17512b', '#ecd9a0', 'Build', 'build'],
  [3.678, 0.04, 0.247, '#15131a', '#ff5a3c', '03:12', 'night'],
  [3.7265, 0.041, 0.268, '#c4561a', '#1f1008', 'Untitled', 'blank'],
];
const INK = '#231a14';
const PAPER = '#efe5cf';

function wrap(g, text, x, y, width, lead) {
  let line = '';
  for (const word of text.split(' ')) {
    if (line && g.measureText(`${line} ${word}`).width > width) {
      g.fillText(line, x, y);
      y += lead;
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  g.fillText(line, x, y);
  return y + lead;
}

/** Draws page n of a book. Even pages are on the left. */
function print(g, W, H, [, , , cloth, , title, key], n) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  const left = n % 2 === 0;
  // the gutter falls into shadow, and the paper has a tooth
  const gutter = g.createLinearGradient(left ? W : 0, 0, left ? W * 0.72 : W * 0.28, 0);
  gutter.addColorStop(0, 'rgba(40,26,14,.34)');
  gutter.addColorStop(1, 'rgba(60,34,14,0)');
  const M = 58;
  const wide = W - M * 2;
  const tint = key === 'readers' ? '#7b2a1c' : key === 'night' ? '#c23a22' : cloth;
  const r = rule(key);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  const big = (text, y, size, color = INK) => {
    g.fillStyle = color;
    do g.font = `860 ${size}px "Archivo Variable"`;
    while (g.measureText(text).width > wide && (size -= 3) > 20);
    g.fillText(text, M, y);
    return size;
  };
  const body = (text, y, size = 31, color = INK) => {
    g.fillStyle = color;
    g.font = `700 ${size}px "Atkinson Hyperlegible"`;
    return wrap(g, text, M, y, wide, size * 1.42);
  };
  const hand = (text, y, size = 40, color = '#b3261a') => {
    g.save();
    g.translate(M, y);
    g.rotate(-0.045);
    g.fillStyle = color;
    g.font = `400 ${size}px "Permanent Marker"`;
    wrap(g, text, 0, 0, wide, size * 1.25);
    g.restore();
  };
  if (r) {
    const sample = SAMPLES.find(([, log]) => r.re.test(log) && RULES.find((q) => q.re.test(log)) === r)?.[1] ?? '';
    if (n === 0) {
      g.fillStyle = tint;
      g.fillRect(0, 0, W, H);
      g.save();
      g.translate(W * 0.78, H - M);
      g.rotate(-Math.PI / 2);
      let size = 260;
      g.fillStyle = PAPER;
      do g.font = `860 ${size}px "Archivo Variable"`;
      while (g.measureText(title).width > H - M * 2 && (size -= 4) > 40);
      g.fillText(title, 0, 0);
      g.restore();
    } else if (n === 1) {
      body('Severity', 112, 28, '#6b5a48');
      big(r.severity, 190, 92, tint);
      body('It says one of these', 300, 28, '#6b5a48');
      let y = 356;
      g.fillStyle = INK;
      g.font = '400 33px "JetBrains Mono"';
      for (const word of r.re.source.split('|')) (g.fillText(word, M, y), (y += 52));
    } else if (n === 2) {
      big('Where it stops', 126, 60);
      STAGES.forEach((stage, i) => {
        const y = 214 + i * 88;
        const hit = stage === r.stage;
        const past = i > STAGES.indexOf(r.stage);
        g.fillStyle = past ? '#c9bda5' : hit ? '#c2301c' : '#2c7a49';
        if (i) g.fillRect(M + 19, y - 74, 6, 60);
        g.beginPath();
        g.arc(M + 22, y, hit ? 21 : 14, 0, 7);
        g.fill();
        g.fillStyle = past ? '#a99b84' : INK;
        g.font = `${hit ? 860 : 500} ${hit ? 40 : 32}px "Archivo Variable"`;
        g.fillText(stage, M + 66, y + 12);
      });
    } else if (n === 3) {
      big('Do this', 126, 60);
      let y = 206;
      r.fix.forEach((step, i) => {
        g.fillStyle = tint;
        g.font = '860 62px "Archivo Variable"';
        g.fillText(String(i + 1), M, y + 22);
        g.fillStyle = INK;
        g.font = '700 29px "Atkinson Hyperlegible"';
        y = wrap(g, step, M + 66, y, wide - 66, 40) + 34;
      });
    } else if (n === 4) {
      body('The line that matched', 112, 28, '#6b5a48');
      g.fillStyle = '#17100c';
      g.fillRect(0, 150, W, 330);
      g.fillStyle = '#ffb9ab';
      g.font = '400 31px "JetBrains Mono"';
      wrap(g, sample, M, 212, wide, 47);
    } else hand(about[key], 190, 50);
  } else if (key === 'readers') {
    const who = [
      ['Bedrock Nova', 'Asked first. A large model in Amazon’s cloud. It reads anything, as long as the cloud answers.', '#c46a10'],
      ['Ollama', 'Asked second. A model on your own machine. Slower, but it does not need the internet.', '#0f6f8d'],
      ['Local rules', 'Asked last. Five patterns, tried in order. No network, so there is nothing to lose.', '#3f7d1c'],
    ];
    if (n === 0) (big('Three', 210, 190, tint), big('readers,', 340, 150, tint), big('one after', 470, 150, tint), big('another.', 600, 150, tint));
    else if (n < 4) {
      const [name, text, c] = who[n - 1];
      g.fillStyle = c;
      g.fillRect(0, 0, W, 250);
      big(name, 200, 88, PAPER);
      body(text, 340, 35);
    } else if (n === 4) hand('All three answer in the same shape, so nobody downstream knows who it was.', 190, 44);
  } else if (key === 'night') {
    const notes = [
      ['03:12', 'Deploy 482 went red. Three replicas, all killed, all for the same reason.'],
      ['03:12', 'Read the log. It is mostly the machine talking to itself.'],
      ['03:12', 'Found the line. Wrote down three steps. They are good steps.'],
      ['03:12', 'Asked for a yes. The server will not run anything without one, and it is right.'],
      ['03:12', 'Still 03:12.'],
      ['', 'Whoever reads this: there is a red lever.'],
    ];
    const [time, text] = notes[n];
    if (time) big(time, 180, 170, tint);
    body(text, time ? 290 : 190, 40);
  } else if (n === 0) hand('Left empty on purpose.', 200, 58, '#231a14');
  else if (n === 1) hand('It is for the failure nobody has seen yet.', 200, 50, '#231a14');
  g.fillStyle = gutter;
  g.fillRect(0, 0, W, H);
}

function cloth() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let y = 0; y < 128; y += 2)
    for (let x = 0; x < 128; x += 2) {
      const v = 128 + ((x / 2 + y / 2) % 2 ? 34 : -34) + (Math.random() - 0.5) * 40;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 2, 2);
    }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

function spine([, wide, tall, color, foil, title]) {
  const c = document.createElement('canvas');
  c.height = 640;
  c.width = Math.round((640 * wide) / tall);
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, 640);
  g.fillStyle = foil;
  g.fillRect(0, 44, c.width, 5);
  g.fillRect(0, 56, c.width, 2);
  g.fillRect(0, 584, c.width, 5);
  g.fillRect(0, 578, c.width, 2);
  g.translate(c.width / 2, 86);
  g.rotate(Math.PI / 2);
  let size = c.width * 0.66;
  g.textBaseline = 'middle';
  do g.font = `800 ${size}px "Archivo Variable"`;
  while (g.measureText(title).width > 460 && (size -= 2) > 10);
  g.fillText(title, 0, 3);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function createBooks({ scene, still, onChange }) {
  const weave = cloth();
  const leaf = new MeshStandardMaterial({ color: 0xe6d9bd, roughness: 0.95 });
  const W = 520;
  const FINE = 1.75; // printed at this many pixels per unit of layout
  const sheet = (H) => {
    const c = document.createElement('canvas');
    c.width = W * FINE;
    c.height = H * FINE;
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return { c, t, n: -1 };
  };
  const pageMaterial = (side = FrontSide) => new MeshStandardMaterial({ roughness: 0.92, side, color: 0xd9d4c8, emissive: 0xffffff, emissiveIntensity: 0.1 });

  const books = BOOKS.map((spec, i) => {
    const [x, wide, tall, color, , title] = spec;
    const root = new Group();
    root.userData.prop = `book${i}`;
    const cover = new MeshStandardMaterial({ color: new Color(color), roughness: 0.78, bumpMap: weave, bumpScale: 0.5 });
    const back = new MeshStandardMaterial({ map: spine(spec), roughness: 0.62, bumpMap: weave, bumpScale: 0.3 });
    const board = new RoundedBoxGeometry(0.0032, tall, DEEP, 2, 0.0014);
    const half = wide / 2;
    const block = new RoundedBoxGeometry(half - 0.0036, tall - 0.01, DEEP - 0.008, 1, 0.001);
    const side = [1, -1].map((s) => {
      const hinge = new Group();
      const lid = new Mesh(board, cover);
      lid.position.set(-s * 0.0016, tall / 2, -DEEP / 2);
      const pages = new Mesh(block, leaf);
      pages.position.set(-s * (0.0032 + (half - 0.0036) / 2), tall / 2, -DEEP / 2 + 0.003);
      hinge.add(lid, pages);
      root.add(hinge);
      return { s, hinge };
    });
    const bone = new Mesh(new RoundedBoxGeometry(wide, tall, 0.0036, 2, 0.0016), [cover, cover, cover, cover, back, cover]);
    bone.position.set(0, tall / 2, 0.0005);
    root.add(bone);
    const lean = i === 7 ? -0.21 : 0;
    root.position.set(x + (i === 7 ? 0.004 : 0), SHELF.y, SHELF.z);
    root.rotation.z = lean;
    scene.add(root);
    return { i, spec, title, wide, tall, half, root, side, bone, lean, rest: root.position.clone(), tip: spring(190, 17), k: 0, open: 0, busy: false };
  });

  // one set of page meshes, lent to whichever book is out
  let out = null;
  let spread = 0;
  const SPREADS = 3;
  let pages = null;
  function lend(b) {
    const H = Math.round((W * (b.tall - 0.012)) / (DEEP - 0.01));
    const flat = new PlaneGeometry(DEEP - 0.01, b.tall - 0.012);
    const still2 = [0, 1].map((k) => {
      const m = new Mesh(flat, pageMaterial());
      const s = k ? -1 : 1; // the front cover carries the left page
      m.rotation.y = (-s * Math.PI) / 2;
      m.position.set(-s * (b.half + 0.0003), b.tall / 2, -DEEP / 2 + 0.003);
      b.side[k].hinge.add(m);
      return m;
    });
    const N = 22;
    const bent = new PlaneGeometry(DEEP - 0.01, b.tall - 0.012, N, 1);
    const flying = [FrontSide, BackSide].map((face, k) => {
      const geometry = k ? bent.clone() : bent;
      if (k) {
        const { uv } = geometry.attributes;
        for (let j = 0; j < uv.count; j++) uv.setX(j, 1 - uv.getX(j));
        geometry.setAttribute('position', bent.attributes.position);
        geometry.setAttribute('normal', bent.attributes.normal);
      }
      const m = new Mesh(geometry, pageMaterial(face));
      m.visible = false;
      m.frustumCulled = false;
      b.root.add(m);
      return m;
    });
    const sheets = Array.from({ length: SPREADS * 2 }, () => sheet(H));
    pages = { still2, flying, sheets, bent, N, turn: 0, to: 0 };
    sheets.forEach((s, n) => {
      const g = s.c.getContext('2d');
      g.scale(FINE, FINE);
      print(g, W, H, b.spec, n);
      s.t.needsUpdate = true;
    });
    lay();
  }
  const wear = (mesh, n) => {
    const { t } = pages.sheets[n];
    if (mesh.material.map === t) return;
    if (!mesh.material.map) mesh.material.needsUpdate = true;
    mesh.material.map = mesh.material.emissiveMap = t;
  };
  function lay() {
    wear(pages.still2[0], spread * 2);
    wear(pages.still2[1], spread * 2 + 1);
  }
  /** Bend the page: it leads at the free edge while it is being lifted and drags behind while it falls. */
  function bend(b, turn) {
    const { bent, N } = pages;
    const at = bent.attributes.position;
    const long = DEEP - 0.01;
    const angle = turn * Math.PI;
    const curl = Math.sin(angle) * (0.95 - 1.5 * turn);
    let x = -0.004;
    let z = -b.half - 0.0012;
    for (let i = 0; i <= N; i++) {
      for (const row of [0, 1]) at.setXYZ(row * (N + 1) + i, x, (row ? 0 : b.tall - 0.012) + 0.006, z);
      const a = angle + curl * (i / N) ** 1.3 * 1.3;
      x -= (Math.cos(a) * long) / N;
      z -= (Math.sin(a) * long) / N;
    }
    at.needsUpdate = true;
    bent.computeVertexNormals();
  }
  function takeBack() {
    if (!pages) return;
    for (const m of [...pages.still2, ...pages.flying]) (m.removeFromParent(), m.geometry.dispose(), m.material.dispose());
    pages.sheets.forEach((s) => s.t.dispose());
    pages = null;
  }

  function put(b, now = false) {
    if (!b) return;
    if (out === b) out = null;
    gsap.killTweensOf(b);
    audio.play('page');
    gsap.to(b, { open: 0, duration: still || now ? 0 : 0.42, ease: 'power2.inOut' });
    gsap.to(b, { k: 0, duration: still || now ? 0 : 0.8, delay: still || now ? 0 : 0.16, ease: 'power3.inOut', onComplete: () => !out && takeBack() });
    onChange?.();
  }
  function take(i) {
    const b = books[i];
    if (out === b) return;
    if (out) put(out);
    takeBack();
    gsap.killTweensOf(b);
    out = b;
    spread = 0;
    lend(b);
    audio.play('tap');
    gsap.to(b, { k: 1, duration: still ? 0 : 1.15, ease: 'power3.inOut' });
    gsap.to(b, { open: 1, duration: still ? 0 : 0.7, delay: still ? 0 : 0.62, ease: 'power2.out', onStart: () => audio.play('page') });
    onChange?.();
  }
  function flip(by) {
    const next = spread + by;
    if (!out || !pages || pages.busy || next < 0 || next >= SPREADS) return false;
    const { still2, flying } = pages;
    const [low, high] = by > 0 ? [spread, next] : [next, spread];
    wear(flying[0], low * 2 + 1); // seen while it lies on the right
    wear(flying[1], high * 2); // and once it has turned over
    wear(still2[0], low * 2);
    wear(still2[1], high * 2 + 1);
    pages.busy = true;
    const mine = pages;
    const run = { t: by > 0 ? 0 : 1 };
    flying.forEach((m) => (m.visible = true));
    audio.play('page');
    gsap.to(run, {
      t: by > 0 ? 1 : 0,
      duration: still ? 0 : 0.72,
      ease: 'power2.inOut',
      onUpdate: () => pages === mine && bend(out ?? books[0], run.t),
      onComplete() {
        if (pages !== mine) return;
        flying.forEach((m) => (m.visible = false));
        spread = next;
        lay();
        pages.busy = false;
        onChange?.();
      },
    });
    if (!still) bend(out, run.t);
    return true;
  }

  const show = new Vector3(2.9, 1.5, -2.62); // where an open book hangs, facing the visit camera
  let over = -1;
  const at = new Vector3();
  return {
    roots: books.map((b) => b.root),
    titles: BOOKS.map((b) => b[5]),
    count: BOOKS.length,
    take,
    put: () => put(out),
    flip,
    get out() {
      return out ? out.i : -1;
    },
    where: () => ({ spread, last: SPREADS - 1 }),
    label: (i) => (books[i] === out ? (spread < SPREADS - 1 ? 'Turn the page' : 'Put it back') : `Read “${books[i].title}”`),
    hover(i) {
      over = i;
    },
    frame(time, dt, pointer) {
      for (const b of books) {
        b.tip.to = over === b.i && b !== out && b.k < 0.05 ? 1 : 0;
        const tip = still ? 0 : b.tip.step(dt);
        const slide = smoothstep(b.k, 0, 0.34);
        const fly = smoothstep(b.k, 0.2, 1);
        const size = lerp(1, 1.28, fly);
        at.copy(show);
        at.y -= (b.tall * size) / 2;
        b.root.position.copy(b.rest);
        b.root.position.z += tip * 0.045 + slide * 0.21;
        b.root.position.lerp(at, fly);
        b.root.position.y += Math.sin(fly * Math.PI) * 0.07 + (still ? 0 : Math.sin(time * 0.9) * 0.0025 * fly);
        const sway = still ? 0 : fly;
        b.root.rotation.set(tip * 0.1 * (1 - fly) - 0.05 * fly + pointer.y * 0.05 * sway, Math.PI * smoothstep(b.k, 0.3, 1) + pointer.x * 0.1 * sway, b.lean * (1 - slide));
        b.root.scale.setScalar(size);
        for (const { s, hinge } of b.side) {
          hinge.position.x = s * lerp(b.half, 0.002, b.open);
          hinge.rotation.y = (-s * Math.PI * b.open) / 2;
        }
        b.bone.position.z = 0.0005;
        b.bone.scale.x = lerp(1, 0.75, b.open);
      }
    },
  };
}
