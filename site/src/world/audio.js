var rn = null,
  ha = null,
  fp = null,
  Tl = !1;
function noiseBuffer() {
  let r = rn.createBuffer(1, rn.sampleRate * 2, rn.sampleRate),
    e = r.getChannelData(0);
  for (let t = 0; t < e.length; t++) e[t] = Math.random() * 2 - 1;
  return r;
}
function envelope(r, e, t, n, i = 0) {
  let s = rn.createGain(),
    o = rn.currentTime + i;
  (s.gain.setValueAtTime(0, o),
    s.gain.linearRampToValueAtTime(e, o + t),
    s.gain.exponentialRampToValueAtTime(0.001, o + t + n),
    r.connect(s).connect(ha),
    r.start(o),
    r.stop(o + t + n + 0.05));
}
function tone(r, e, t, n, i, s = 0) {
  let o = rn.createOscillator(),
    a = rn.currentTime + s;
  ((o.type = r),
    o.frequency.setValueAtTime(e, a),
    o.frequency.exponentialRampToValueAtTime(t, a + i),
    envelope(o, n, 0.008, i, s));
}
function noiseHit(r, e, t, n = 0) {
  let i = rn.createBufferSource();
  i.buffer = noiseBuffer();
  let s = rn.createBiquadFilter();
  ((s.type = 'bandpass'), (s.frequency.value = r), i.connect(s));
  let o = rn.createGain(),
    a = rn.currentTime + n;
  (o.gain.setValueAtTime(e, a),
    o.gain.exponentialRampToValueAtTime(0.001, a + t),
    s.connect(o).connect(ha),
    i.start(a),
    i.stop(a + t));
}
/*
 * What is on in the headphones: four slow chords, brushed drums, a little vinyl. Written note by note as it plays, so
 * there is no file to load. 74 beats a minute; the off-beats are pushed late, which is most of what makes it sleepy.
 */
const BPM = 74;
const CHORDS = [
  [38, 53, 57, 60, 64],
  [43, 53, 57, 59, 64],
  [36, 52, 55, 59, 62],
  [45, 52, 55, 60, 67],
];
const TUNE = [76, 0, 74, 72, 0, 69, 0, 67, 0, 72, 0, 74, 0, 0, 69, 0];
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const tape = { on: false, bus: null, from: 0, next: 0, timer: 0 };
function voice(type, note, at, long, loud, cut) {
  const o = rn.createOscillator();
  const f = rn.createBiquadFilter();
  const g = rn.createGain();
  o.type = type;
  o.frequency.value = hz(note);
  o.detune.setValueAtTime(-6, at);
  o.detune.linearRampToValueAtTime(7, at + long); // a tired tape deck
  f.type = 'lowpass';
  f.frequency.value = cut;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(loud, at + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0008, at + long);
  o.connect(f).connect(g).connect(tape.bus);
  o.start(at);
  o.stop(at + long + 0.05);
}
function drum(kind, at) {
  const g = rn.createGain();
  g.connect(tape.bus);
  if (kind === 'kick') {
    const o = rn.createOscillator();
    o.frequency.setValueAtTime(120, at);
    o.frequency.exponentialRampToValueAtTime(42, at + 0.12);
    g.gain.setValueAtTime(0.5, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.26);
    o.connect(g);
    o.start(at);
    o.stop(at + 0.3);
    return;
  }
  const s = rn.createBufferSource();
  const f = rn.createBiquadFilter();
  s.buffer = hiss ??= noiseBuffer();
  f.type = kind === 'hat' ? 'highpass' : 'bandpass';
  f.frequency.value = kind === 'hat' ? 7600 : 1900;
  const long = kind === 'hat' ? 0.05 : 0.17;
  g.gain.setValueAtTime(kind === 'hat' ? 0.05 : 0.17, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + long);
  s.connect(f).connect(g);
  s.start(at, Math.random());
  s.stop(at + long + 0.02);
}
let hiss = null;
function compose() {
  const eighth = 30 / BPM;
  while (tape.next * eighth + tape.from < rn.currentTime + 0.35) {
    const n = tape.next++;
    const at = tape.from + n * eighth + (n % 2 ? eighth * 0.17 : 0);
    const chord = CHORDS[Math.floor(n / 8) % 4];
    if (n % 8 === 0) (chord.slice(1).forEach((k, i) => voice('triangle', k, at + i * 0.022, eighth * 7.6, 0.055, 900)), voice('sine', chord[0], at, eighth * 5, 0.22, 400));
    if (n % 8 === 5) voice('sine', chord[0] + 12, at, eighth * 2, 0.1, 500);
    if (n % 8 === 0 || n % 8 === 5) drum('kick', at);
    if (n % 8 === 2 || n % 8 === 6) drum('snare', at);
    drum('hat', at);
    const note = n % 64 >= 16 ? TUNE[n % 16] : 0;
    if (note) voice('sine', note, at, eighth * 2.6, 0.05, 2400);
    if (Math.random() < 0.3) voice('square', 110, at + Math.random() * eighth, 0.004, 0.02, 6000);
  }
}

const QUIET = { on: false, hit: 0, phase: 0 };
export const audio = {
  get playing() {
    return tape.on;
  },
  /** Headphones on or off. Turns the page's sound on if it was off: putting them on is asking for it. */
  music() {
    if (!tape.on && !Tl) audio.onSound?.(audio.toggle());
    tape.on = !tape.on;
    clearInterval(tape.timer);
    if (tape.on) {
      tape.bus ??= rn.createGain();
      tape.bus.connect(ha);
      tape.bus.gain.setTargetAtTime(0.8, rn.currentTime, 0.2);
      tape.from = rn.currentTime + 0.12;
      tape.next = 0;
      compose();
      tape.timer = setInterval(compose, 90);
    } else tape.bus.gain.setTargetAtTime(0, rn.currentTime, 0.15);
    return tape.on;
  },
  /** Where the music is: hit jumps to 1 on every beat and falls, phase runs 0..2 over two beats. */
  beat() {
    if (!tape.on || !Tl) return QUIET;
    const b = Math.max(0, (rn.currentTime - tape.from) * (BPM / 60));
    return { on: true, hit: Math.exp(-(b % 1) * 5), phase: b % 2 };
  },
  toggle() {
    if (!rn) {
      ((rn = new AudioContext()), (ha = rn.createGain()), ha.connect(rn.destination));
      let r = rn.createBufferSource();
      ((r.buffer = noiseBuffer()), (r.loop = !0));
      let e = rn.createBiquadFilter();
      ((e.type = 'lowpass'),
        (e.frequency.value = 1400),
        (fp = rn.createGain()),
        (fp.gain.value = 0),
        r.connect(e).connect(fp).connect(ha),
        r.start());
    }
    return ((Tl = !Tl), rn.resume(), ha.gain.setTargetAtTime(Tl ? 1 : 0, rn.currentTime, 0.1), Tl);
  },
  tick() {},
  play(r) {
    Tl &&
      (r === 'whoosh' && (noiseHit(260, 0.7, 1.1), noiseHit(900, 0.25, 0.7, 0.08)),
      r === 'squeak' && (tone('square', 700, 1500, 0.06, 0.09), tone('square', 1400, 620, 0.05, 0.14, 0.09)),
      r === 'clunk' && (tone('triangle', 140, 40, 0.5, 0.35), noiseHit(900, 0.5, 0.12)),
      r === 'tap' && noiseHit(3200, 0.12, 0.04),
      r === 'ping' && tone('sine', 880, 875, 0.14, 0.6),
      r === 'whirr' && noiseHit(420, 0.3, 0.5),
      r === 'rustle' && (noiseHit(5200, 0.16, 0.22), noiseHit(3800, 0.12, 0.3, 0.12)),
      r === 'thunder' && (noiseHit(90, 0.9, 2.6, 0.5), noiseHit(170, 0.35, 1.4, 0.4)),
      r === 'spring' && tone('triangle', 240, 520, 0.12, 0.16),
      r === 'page' && (noiseHit(2600, 0.2, 0.16), noiseHit(4200, 0.12, 0.22, 0.05)),
      r === 'paper' && noiseHit(3000, 0.16, 0.07),
      r === 'whip' && noiseHit(1500, 0.14, 0.16),
      r === 'scratch' && noiseHit(5200, 0.05, 0.035),
      r === 'key' && (noiseHit(2300 + Math.random() * 900, 0.13, 0.028), tone('triangle', 190, 120, 0.05, 0.03)),
      r === 'drawer' && (noiseHit(480, 0.3, 0.4), tone('triangle', 120, 60, 0.2, 0.12, 0.34)),
      r === 'sip' && (noiseHit(1100, 0.1, 0.34), noiseHit(1700, 0.07, 0.25, 0.1)),
      r === 'duck' && (tone('square', 620, 1240, 0.05, 0.07), tone('square', 1180, 560, 0.045, 0.13, 0.08)),
      r === 'chirp' && (tone('sine', 620, 980, 0.1, 0.09), tone('sine', 980, 1310, 0.08, 0.1, 0.1)),
      r === 'cheer' && [523, 659, 784, 1047].forEach((e, t) => tone('triangle', e, e, 0.1, 0.28, t * 0.09)));
  },
};
