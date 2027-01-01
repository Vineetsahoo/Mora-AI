import gsap from 'gsap';
import Lenis from 'lenis';
import { createClock } from './clock.js';
import { diagnose, SAMPLES, STAGES } from './incidents.js';
import { audio } from './world/audio.js';
import { createWorld } from './world/world.js';

const $ = (id) => document.getElementById(id);
const all = (selector) => [...document.querySelectorAll(selector)];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const BROKE_AT = 192; // 03:12
const NIGHT_LENGTH = 173; // to 06:05
const READERS = ['Bedrock Nova', 'Ollama', 'the local rules'];
const STAGE_NOTES = [
  'The commit arrives.',
  'Pressed into something that runs.',
  'Measured against what you promised.',
  'Boxed, so it runs the same everywhere.',
  'Out to production.',
];

const state = { still, paused: false, off: [false, false, false], px: 0, py: 0, hasPointer: false, onStopped: null };
let world = null;
let incident = null;
let phase = 'green'; // green, running, stopped, approved

// ---------- the story, in words ----------
function paint() {
  state.phase = phase;
  state.incident = incident;
  document.body.dataset.phase = phase;
  const stopped = phase === 'stopped';
  const known = !!incident && phase !== 'approved';
  all('[data-log]').forEach((b) =>
    b.setAttribute('aria-pressed', String(!!incident && b.dataset.log === incident.log)),
  );
  $('now').innerHTML =
    phase === 'green'
      ? 'Every stage is passing. Break one, then scroll.'
      : phase === 'running'
        ? 'A new commit is on its way…'
        : stopped
          ? `<b>${escapeHtml(incident.stage)} stopped.</b> Scroll to go in after it.`
          : '<b>Fix approved.</b> The commit is moving again.';

  $('readTitle').textContent = known
    ? `It stopped at ${incident.stage}.`
    : phase === 'approved'
      ? 'Running again.'
      : 'Nothing has broken yet.';
  $('readEmpty').hidden = known;
  $('readBody').hidden = !known;
  $('steps').hidden = !known;
  $('stepsEmpty').hidden = known;
  if (incident) {
    const at = incident.log.indexOf(incident.hit);
    const marked = `${escapeHtml(incident.log.slice(0, at))}<mark>${escapeHtml(incident.hit)}</mark>${escapeHtml(incident.log.slice(at + incident.hit.length))}`;
    $('logline').innerHTML = marked;
    $('cat').textContent = incident.key;
    $('sev').textContent = incident.severity;
    $('stg').textContent = incident.stage;
    $('steps').innerHTML = incident.fix.map((step) => `<li>${escapeHtml(step)}</li>`).join('');
    $('verdict').innerHTML =
      `“${escapeHtml(incident.hit)}” is the match. <b>${incident.key[0].toUpperCase()}${incident.key.slice(1)}, ${incident.severity}.</b>`;
    world?.pin(incident);
  }
  const reader = state.off.indexOf(false);
  $('route').textContent = `${stopped ? 'This log' : 'The next log'} goes to ${READERS[reader]}.`;

  hold.disabled = !stopped;
  $('skip').hidden = !stopped;
  $('holdLabel').textContent =
    phase === 'approved' ? 'Fix approved' : stopped ? 'Hold to approve' : 'Nothing to approve yet';
  $('gate').textContent = stopped
    ? 'The fix has not run.'
    : phase === 'approved'
      ? 'Simulated: the fix ran and the incident is resolved.'
      : 'Break a stage first.';

  const done = phase === 'approved';
  $('dawnTitle').textContent = done ? 'Good morning.' : 'Still 03:12.';
  $('dawnText').textContent = done
    ? 'You said yes once. The deploy went green, the clock let go, and nobody else had to wake up.'
    : 'You walked past the lever. The fix is written, but nobody approved it, so nothing ran and the night has not moved.';
  $('dawnOne').textContent = done ? 'The fix takes off.' : 'Even the rain stopped.';
  $('dawnTwo').textContent = done ? 'Every light goes green.' : 'The fix is right here, waiting.';
  $('dawnBack').hidden = done;
  $('endTitle').textContent = done ? 'Go back to sleep.' : 'Someone is still awake.';
}

function breakWith(log) {
  const found = diagnose(log);
  if (!found) return false;
  incident = found;
  phase = 'running';
  pull.f = 0;
  hold.style.setProperty('--f', 0);
  if (world) world.breakAt(found);
  else phase = 'stopped';
  paint();
  return true;
}
state.onStopped = () => {
  if (phase !== 'running') return;
  phase = 'stopped';
  paint();
};

// ---------- controls ----------
all('.kinds').forEach((box) => {
  box.innerHTML = SAMPLES.map(
    ([name, log]) => `<button data-log="${escapeHtml(log)}" aria-pressed="false">${name}</button>`,
  ).join('');
});
all('[data-log]').forEach((b) => (b.onclick = () => breakWith(b.dataset.log)));

all('[data-core]').forEach((b) => {
  b.onclick = () => {
    const i = +b.dataset.core;
    state.off[i] = !state.off[i];
    b.setAttribute('aria-pressed', String(state.off[i]));
    b.querySelector('em').textContent = state.off[i] ? 'unplugged, plug back' : 'online, unplug';
    audio.play('tap');
    world?.reread();
    paint();
  };
  // Pointing at a reader makes it lean out of the line-up.
  const point = (i) => () => (state.pointed = i);
  b.addEventListener('pointerenter', point(+b.dataset.core));
  b.addEventListener('focus', point(+b.dataset.core));
  b.addEventListener('pointerleave', point(-1));
  b.addEventListener('blur', point(-1));
});

const hold = $('hold');
const pull = { f: 0 };
let pulling = null;
const showPull = () => {
  hold.style.setProperty('--f', pull.f);
  world?.pull(pull.f);
};
function startPull() {
  if (phase !== 'stopped' || pulling) return;
  pulling = gsap.to(pull, {
    f: 1,
    duration: (still ? 0.4 : 1.1) * (1 - pull.f),
    ease: 'power1.in',
    onUpdate: showPull,
    onComplete() {
      pulling = null;
      if (world && !world.approve()) return;
      phase = 'approved';
      paint();
      // The lever is the payoff's trigger: the flight plays by itself unless the reader is already moving.
      // Any scroll, touch or key takes the controls back.
      const glide = (t) => 0.5 - Math.cos(Math.PI * t) / 2;
      const from = scrollY;
      if (!still) gsap.delayedCall(3.2, () => Math.abs(scrollY - from) < 40 && goTo('dawn', LANDINGS.dawn, 13, glide));
    },
  });
}
function letGo() {
  if (!pulling) return;
  pulling.kill();
  pulling = null;
  gsap.to(pull, { f: 0, duration: 0.3, onUpdate: () => hold.style.setProperty('--f', pull.f) });
  world?.release();
}
hold.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  hold.setPointerCapture(e.pointerId);
  startPull();
});
['pointerup', 'pointercancel', 'lostpointercapture', 'blur', 'keyup'].forEach((type) =>
  hold.addEventListener(type, letGo),
);
hold.addEventListener('keydown', (e) => {
  if (e.key !== ' ' && e.key !== 'Enter') return;
  e.preventDefault();
  if (!e.repeat) startPull();
});
hold.addEventListener('contextmenu', (e) => e.preventDefault());
$('skip').onclick = () => {
  $('gate').textContent = 'Refused (400): Approval required before execution.';
  audio.play('clunk');
};

all('[data-layer]').forEach((b) => {
  b.onclick = () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    const { layer } = b.dataset;
    b.setAttribute('aria-pressed', String(on));
    audio.play('tap');
    if (on && (layer === 'wire' || layer === 'clay')) {
      const other = document.querySelector(`[data-layer=${layer === 'wire' ? 'clay' : 'wire'}]`);
      other.setAttribute('aria-pressed', 'false');
      world?.layer(other.dataset.layer, false);
    }
    world?.layer(layer, on);
  };
});

$('samples').innerHTML = SAMPLES.map(([name]) => `<button type="button">${name}</button>`).join('');
all('#samples button').forEach((b, i) => (b.onclick = () => ($('input').value = SAMPLES[i][1])));
$('run').onclick = () => {
  const log = $('input').value.trim();
  if (!log) return void ($('result').textContent = 'Paste a failure log first.');
  if (!breakWith(log)) {
    $('result').textContent =
      'None of the five local rules match this log. A model higher in the chain would be the one to read it.';
    return;
  }
  $('result').innerHTML =
    `<b>${escapeHtml(incident.stage)}</b>: ${incident.key} failure, ${incident.severity}. Matched “${escapeHtml(incident.hit)}”. <a href="#log">Fly through this log</a>`;
};
$('sound').onclick = ({ currentTarget: b }) => {
  const on = audio.toggle();
  b.textContent = on ? 'Sound on' : 'Sound off';
  b.setAttribute('aria-pressed', String(on));
};
$('pause').onclick = ({ currentTarget: b }) => {
  state.paused = !state.paused;
  b.textContent = state.paused ? 'Play' : 'Pause';
  b.setAttribute('aria-pressed', String(state.paused));
};
$('pause').hidden = still;
$('again').onclick = () => {
  goTo('top', 0, 2.4);
  breakWith(SAMPLES[(SAMPLES.findIndex(([, log]) => log === incident?.log) + 1) % SAMPLES.length][1]);
};

// ---------- scroll ----------
const lenis = still ? null : new Lenis({ lerp: 0.11, wheelMultiplier: 0.95 });
const sections = all('main > section');
const boxes = {};
const progress = {};
const cues = all('[data-cue]').map((el) => {
  const [from, to] = el.dataset.cue.split(' ').map(Number);
  return { el, from, to, id: el.closest('section').id, keep: 'keep' in el.dataset, shown: null };
});
const stageName = $('stageName');
$('track').innerHTML = STAGES.map((name) => `<li>${name}</li>`).join('');
const trackItems = all('#track li');

function measure() {
  const vh = innerHeight;
  for (const s of sections) {
    const start = s.id === 'top' ? 0 : s.offsetTop - vh * 0.5;
    const end = s.id === 'end' ? document.documentElement.scrollHeight - vh : s.offsetTop + s.offsetHeight - vh * 0.5;
    boxes[s.id] = { start, size: Math.max(1, end - start) };
  }
  world?.layout(boxes);
}
function goTo(id, part = 0.5, duration = 1.6, easing) {
  const y = id === 'top' ? 0 : boxes[id].start + boxes[id].size * part;
  if (lenis) lenis.scrollTo(y, { duration, force: true, ...(easing && { easing }) });
  else scrollTo(0, y);
}
// Links land in the middle of a scene, where its text is on screen, not on its first pixel.
const LANDINGS = { log: 0.16, ride: 0.1, board: 0.84, analyzers: 0.86, approve: 0.55, dawn: 0.8 };
// Scenes that open as pure film: the text side darkens only once the text arrives.
const SHADE_FROM = { board: 0.73, analyzers: 0.77, approve: 0.35, dawn: 0.66 };
const SHADE_TO = { board: 2, analyzers: 0.96, approve: 0.82, dawn: 0.93 };
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (!link) return;
  const id = link.getAttribute('href').slice(1);
  if (!boxes[id]) return;
  e.preventDefault();
  goTo(id, LANDINGS[id] ?? 0.5, 1.8);
  const target = $(id);
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
});
// Tabbing into a pinned scene should bring that scene on screen.
document.addEventListener('focusin', ({ target }) => {
  const section = target.closest?.('section.film');
  if (!section || section === target || !target.matches(':focus-visible')) return;
  const cue = target.closest('.cue');
  const unseen = cue && +cue.style.opacity < 0.5;
  if (unseen || progress[section.id] <= 0.05 || progress[section.id] >= 0.95) goTo(section.id, LANDINGS[section.id] ?? 0.5, 0.6);
});

let shownStage = -1;
function onFrame() {
  const y = scrollY;
  for (const s of sections) progress[s.id] = clamp((y - boxes[s.id].start) / boxes[s.id].size, 0, 1);

  // Nothing broken yet? Walking into the log at 03:12 breaks the default thing.
  if (phase === 'green' && progress.top > 0.45) breakWith(SAMPLES[0][1]);
  world?.setScroll(y, progress);

  // Hero type: the lines are squeezed narrow and pulled apart as the camera leans in.
  const lean = clamp(progress.top / 0.42, 0, 1);
  document.documentElement.style.setProperty('--lean', still ? 0 : lean.toFixed(4));
  document.body.dataset.lean = !still && lean > 0.5 ? 'on' : 'off'; // the hero's buttons have faded out

  for (const cue of cues) {
    const p = progress[cue.id];
    const fade = still ? 0.001 : 0.05;
    const o = clamp((p - cue.from) / fade, 0, 1) * clamp((cue.to - p) / fade, 0, 1);
    if (o === cue.shown) continue;
    cue.shown = o;
    cue.el.style.opacity = o;
    // Controls stay reachable by keyboard while out of sight; focusing one brings its scene up.
    cue.el.style.visibility = o || cue.keep ? 'visible' : 'hidden';
    cue.el.style.pointerEvents = o ? '' : 'none';
  }
  const scrim = all('.side').some((s) => progress[s.id] > (SHADE_FROM[s.id] ?? 0.12) && progress[s.id] < (s.id === 'read' ? 0.72 : 0.88));
  for (const id in SHADE_FROM) $(id).style.setProperty('--shade', clamp((progress[id] - SHADE_FROM[id]) / 0.06, 0, 1) * clamp((SHADE_TO[id] - progress[id]) / 0.06, 0, 1));
  document.body.dataset.scrim = scrim ? 'on' : 'off';
  document.body.dataset.film = progress.log > 0 && progress.ride < 1 ? 'on' : 'off';

  if (!world) return;
  if (progress.log > 0 && progress.log < 1)
    $('lines').textContent = world.linesPassed(progress.log).toLocaleString('en');
  if (progress.ride > 0 && progress.ride < 1) paintRide();
  if (progress.parts > 0 && progress.parts < 1) paintLabels();
  hud(BROKE_AT + state.dawn * NIGHT_LENGTH);
}
const labels = all('#labels li');
function paintLabels() {
  const p = progress.parts;
  const pinned = innerWidth >= 760;
  labels.forEach((li, i) => {
    li.style.opacity = clamp((p - 0.5 - i * 0.03) / 0.06, 0, 1) * clamp((0.88 - p) / 0.05, 0, 1);
    const at = pinned && world.labelAt(li.dataset.part);
    if (at) li.style.transform = `translate(${Math.min(at.x, innerWidth - 264).toFixed(1)}px, ${Math.min(at.y, innerHeight - 176).toFixed(1)}px)`;
  });
}
function paintRide() {
  const at = world.stageAt();
  const near = Math.round(at);
  const offset = Math.abs(at - near); // 0 at a station, .5 halfway between two
  const failedHere = phase !== 'approved' && incident && progress.ride >= 0.74;
  const i = failedHere ? incident.k : near;
  stageName.style.setProperty('--wide', still ? 1 : (1 - Math.min(1, offset * 2)).toFixed(3));
  const key = i + (failedHere ? 10 : 0);
  if (key === shownStage) return;
  shownStage = key;
  stageName.textContent = STAGES[i];
  stageName.classList.toggle('failed', !!failedHere);
  $('stageNote').textContent = failedHere ? 'The gate is shut. Everything after this is skipped.' : STAGE_NOTES[i];
  trackItems.forEach((li, n) => {
    li.className = failedHere && n === i ? 'failed' : failedHere && n > i ? 'skipped' : n <= i ? 'passed' : '';
  });
}

// ---------- pointer: look around, touch things, drag them ----------
// The rule everywhere: a thing shows it can be touched before you touch it (cursor, label, a small movement),
// answers at once when you do, and lets go gently.
const tip = $('tip');
const hinted = new Set();
let tipUntil = 0;
let gripped = null; // { id, x, y, moved }
let pickAt = null; // the last pointer position not looked up yet
// With the words out of the way the page itself is what gets the pointer.
const onScene = (target) => target.matches?.('section, .pin, main, body, html, canvas');
function say(text, x, y, ms = 0) {
  tip.classList.toggle('on', !!text);
  tipUntil = ms ? performance.now() + ms : 0;
  if (!text) return;
  if (tip.textContent !== text) tip.textContent = text;
  const flip = x > innerWidth - 240;
  tip.style.transform = `translate(${x + (flip ? -14 : 18)}px, ${Math.min(y + 18, innerHeight - 48)}px) translateX(${flip ? '-100%' : '0'})`;
}
/** Look up what is under the pointer once a frame at most, however fast the mouse reports. */
function lookUnder() {
  if (!pickAt || !world || gripped) return;
  const { x, y, free } = pickAt;
  pickAt = null;
  const thing = free ? world.pick(x, y) : null;
  world.hover(thing);
  document.body.style.cursor = !thing?.label ? (roaming && free && !world.seeing() ? 'grab' : '') : thing.drag || thing.carry ? 'grab' : 'pointer';
  const scene = world.where();
  const hint = free && !hinted.has(scene) && world.hint();
  if (hint) {
    hinted.add(scene);
    say(hint, x, y, 3600);
  } else if (thing?.label) say(thing.label, x, y);
  else if (!tipUntil || performance.now() > tipUntil) say('');
  else say(tip.textContent, x, y, tipUntil - performance.now());
}
addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType !== 'mouse' && !gripped) return;
    state.hasPointer = e.pointerType === 'mouse';
    state.tx = (e.clientX / innerWidth) * 2 - 1;
    state.ty = (e.clientY / innerHeight) * 2 - 1;
    if (gripped) {
      const [dx, dy] = [e.clientX - gripped.x, e.clientY - gripped.y];
      [gripped.x, gripped.y] = [e.clientX, e.clientY];
      gripped.moved += Math.abs(dx) + Math.abs(dy);
      if (gripped.drag) world.drag(gripped.id, dx / innerHeight, dy / innerHeight);
      if (gripped.carry && gripped.moved > 6) {
        // only once it is clearly a drag: a click on Mora is a hello
        if (!gripped.lifted) (world.grab(gripped, e.clientX, e.clientY), (gripped.lifted = true), say(''), (document.body.style.cursor = 'grabbing'));
        world.carry(e.clientX, e.clientY);
      }
      return;
    }
    pickAt = { x: e.clientX, y: e.clientY, free: onScene(e.target) };
  },
  { passive: true },
);
addEventListener('pointerdown', (e) => {
  dragged = false;
  if (e.button || !world || !onScene(e.target)) return;
  let thing = world.pick(e.clientX, e.clientY);
  if (roaming && !world.seeing() && !thing?.drag && !thing?.carry && !thing?.hold) thing = { id: 'orbit', drag: true };
  if (!thing) return;
  // On a touch screen a drag is a scroll, so only the levers take the finger. Unless you came in to look around.
  if (e.pointerType !== 'mouse' && !thing.hold && !roaming) return;
  if (thing.drag || thing.hold || thing.carry) e.preventDefault();
  gripped = { ...thing, x: e.clientX, y: e.clientY, moved: 0 };
  if (thing.drag) document.body.style.cursor = 'grabbing';
  if (thing.hold) startPull();
});
const drop = () => {
  if (gripped?.hold) letGo();
  if (gripped?.lifted) world.letGo();
  if (gripped) document.body.style.cursor = '';
  dragged = gripped?.moved > 6; // the click that follows belongs to the drag, however late it comes
  gripped = null;
};
let dragged = false;
['pointerup', 'pointercancel', 'blur'].forEach((type) => addEventListener(type, drop));
document.documentElement.addEventListener('pointerleave', () => {
  state.tx = state.ty = 0;
  world?.hover(null);
  say('');
});
addEventListener('click', (e) => {
  if (dragged) return void (dragged = false);
  if (!world || !onScene(e.target)) return;
  const thing = world.pick(e.clientX, e.clientY);
  // a click on nothing, close up, is a step back
  if (world.seeing() && (!thing || thing.id === 'floor') && !world.where()) return back();
  if (thing && !thing.hold) world.act(thing.id, thing.at);
});
// A reader clicked in the scene is the same as its button.
state.onCore = (i) => document.querySelector(`[data-core="${i}"]:not(:disabled)`)?.click();

// ---------- looking around the room ----------
let roaming = false;
let opener = null;
const bar = $('bar');
const row = bar.querySelector('.row');
const tried = new Set();
/** The buttons under the picture: everything the mouse can do in here, for a thumb or a keyboard. */
function layBar() {
  const id = world?.seeing() ?? null;
  const show = roaming || !!id;
  document.body.dataset.away = show ? 'on' : 'off';
  document.body.dataset.roam = roaming ? 'on' : 'off';
  bar.hidden = !show;
  if (!show) return;
  const focused = row.contains(document.activeElement) ? [...row.children].indexOf(document.activeElement) : -1;
  row.replaceChildren(
    ...world.menu().map(([name, run]) => {
      const b = document.createElement('button');
      b.textContent = name;
      b.disabled = !run;
      if (!id && tried.has(name)) b.dataset.done = 'yes';
      b.onclick = () => {
        if (!id) tried.add(name);
        run();
        layBar();
      };
      return b;
    }),
  );
  if (focused >= 0) row.children[Math.min(focused, row.children.length - 1)]?.focus();
  $('back').textContent = id ? (id === 'book' ? 'Put it back' : 'Step back') : 'Leave the room';
}
state.onVisit = state.onMenu = () => layBar();
function look(on, from) {
  if (!world || roaming === on) return;
  roaming = on;
  if (on) {
    opener = from;
    lenis?.stop();
    world.roam(true);
  } else {
    world.see(null);
    world.roam(false);
    lenis?.start();
  }
  layBar();
  if (on) row.querySelector('button')?.focus({ focusVisible: false });
  else opener?.focus({ preventScroll: true, focusVisible: false });
}
/** One step out: from a page to the room, from the room to the site. */
function back() {
  if (world?.seeing()) world.see(null);
  else look(false);
}
$('back').onclick = back;
all('[data-roam]').forEach((b) => (b.onclick = () => look(true, b)));
addEventListener('keydown', (e) => {
  stir();
  const onButton = e.target.closest?.('button, a, textarea');
  if (e.key === 'Escape' && (roaming || world?.seeing())) return (e.preventDefault(), back());
  if (onButton && (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab')) return;
  if (e.target.matches?.('textarea')) return;
  if (world?.key(e)) return e.preventDefault();
  if (world?.seeing() === 'book' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) (e.preventDefault(), world.menu()[e.key === 'ArrowRight' ? 1 : 0][1]?.());
});
addEventListener(
  'wheel',
  (e) => {
    if (roaming) {
      if (!world.seeing()) world.zoom(Math.sign(e.deltaY) * Math.min(0.12, Math.abs(e.deltaY) * 0.0012));
    } else if (world?.seeing()) world.see(null); // scrolling on is leaving
  },
  { passive: true },
);
addEventListener('touchmove', () => !roaming && world?.seeing() && world.see(null), { passive: true });

// ---------- somebody in the room says something ----------
const bubble = $('say');
let talking = null;
state.onSay = (who, text, ms = 3400) => {
  bubble.firstElementChild.textContent = text;
  talking = { who, until: performance.now() + Math.max(ms, 1200 + text.length * 48) };
};
function followMouth() {
  const at = talking && performance.now() < talking.until ? world?.mouth(talking.who) : null;
  bubble.classList.toggle('on', !!at);
  if (!at) return;
  const half = bubble.firstElementChild.offsetWidth / 2 + 12;
  bubble.style.transform = `translate(${clamp(at.x, half, innerWidth - half).toFixed(1)}px, ${Math.max(at.y, 130).toFixed(1)}px)`;
}

// ---------- nobody is there ----------
let lastStir = performance.now();
function stir() {
  lastStir = performance.now();
}
['pointermove', 'pointerdown', 'wheel', 'touchstart', 'scroll'].forEach((type) => addEventListener(type, stir, { passive: true }));
function daydream() {
  const alone = !still && !state.paused && !roaming && !world.seeing() && phase === 'green' && progress.top < 0.02 && performance.now() - lastStir > 45000;
  world.film(alone);
  if (alone) document.body.dataset.film = 'reel';
}
audio.onSound = (on) => {
  $('sound').textContent = on ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', String(on));
};

// ---------- start ----------
const [bootClock, hud] = all('[data-clock]').map(createClock);
const boot = $('boot');
const loaded = { m: 0 };
const rollTo = (m, duration) =>
  gsap.to(loaded, {
    m,
    duration: still ? 0 : duration,
    ease: 'power2.out',
    overwrite: true,
    onUpdate: () => bootClock(loaded.m),
  });
bootClock(0);
hud(BROKE_AT);
paint();
history.scrollRestoration = 'manual';
lenis?.stop();

async function start() {
  try {
    rollTo(120, 2.2);
    await Promise.all(
      ['800 40px "Archivo Variable"', '400 40px "Permanent Marker"', '400 23px "JetBrains Mono"'].map((f) =>
        document.fonts.load(f),
      ),
    );
    const names = ['floor', 'timber', 'plaster', 'fabric', 'cork', 'steel', 'rug', 'leaf'];
    const url = (name) => `${import.meta.env.BASE_URL}scene/${name}`;
    world = await createWorld($('scene'), state, {
      tex: Object.fromEntries(names.map((n) => [n, url(`${n}.webp`)])),
      night: url('night.webp'),
      dawn: url('dawn.webp'),
      glb: url('room.glb'),
    });
  } catch (error) {
    console.error(error);
    document.body.classList.add('flat');
  }
  measure();
  onFrame();
  world?.calibrate();
  addEventListener('resize', () => {
    world?.resize();
    measure();
  });
  new ResizeObserver(measure).observe(document.querySelector('main'));

  const tick = (ms) => {
    requestAnimationFrame(tick);
    lenis?.raf(ms);
    onFrame();
    lookUnder();
    followMouth();
    if (world) daydream();
    // The table is opaque; do not draw a room nobody can see.
    const cover = $('under').getBoundingClientRect();
    if (world && !document.hidden && !(cover.top <= 0 && cover.bottom >= innerHeight)) world.render(ms / 1000);
  };
  requestAnimationFrame(tick);
  if (import.meta.env.DEV) {
    // Review helper: jump to a moment and settle it without waiting for real frames.
    let t = 1000;
    const shot = (id, part, frames = 70) => {
      const y = id === 'top' ? boxes.top.size * part : boxes[id].start + boxes[id].size * part;
      lenis ? lenis.scrollTo(y, { immediate: true, force: true }) : scrollTo(0, y);
      gsap.ticker.lagSmoothing(0);
      gsap.killTweensOf(state, 'intro');
      state.intro = 0;
      for (let i = 0; i < frames; i++) onFrame(), world.render((t += 0.045));
      return JSON.stringify(world.info());
    };
    window.__mora = { gsap, world, state, goTo, progress, boxes, shot };
  }

  await rollTo(BROKE_AT, 0.35);
  const reveal = () => {
    document.body.classList.add('ready');
    lenis?.start();
    world?.open();
    // Said once, when the room has settled, by the one who would say it.
    if (!location.hash) gsap.delayedCall(still ? 0.5 : 4.6, () => innerWidth >= 760 && phase === 'green' && progress.top < 0.1 && !roaming && state.onSay('robot', 'You can touch things in here.', 4200));
    const id = location.hash.slice(1);
    if (boxes[id]) goTo(id, LANDINGS[id] ?? 0.5, 0.01);
  };
  if (still) {
    boot.remove();
    reveal();
    return world?.warm();
  }
  // The loader's clock is the page's clock: it shrinks into the bar and stays stuck there.
  const from = boot.querySelector('.clock').getBoundingClientRect();
  const to = $('hud').getBoundingClientRect();
  gsap
    .timeline({ onComplete: () => boot.remove() })
    .to(boot.querySelector('.clock'), {
      x: to.left + to.width / 2 - (from.left + from.width / 2),
      y: to.top + to.height / 2 - (from.top + from.height / 2),
      scale: to.height / from.height,
      duration: 0.9,
      ease: 'power4.inOut',
    })
    .to(boot.querySelector(':scope > i'), { opacity: 0, duration: 0.65, ease: 'power2.inOut' }, 0.3)
    .add(reveal, 0.65)
    .add(() => world?.warm());
}
start();
