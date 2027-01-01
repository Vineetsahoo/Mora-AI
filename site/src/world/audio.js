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
export const audio = {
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
      r === 'cheer' && [523, 659, 784, 1047].forEach((e, t) => tone('triangle', e, e, 0.1, 0.28, t * 0.09)));
  },
};
