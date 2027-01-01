import assert from 'node:assert/strict';
import test from 'node:test';
import { Object3D, Scene } from 'three';
import { RULES, SAMPLES, diagnose } from '../src/incidents.js';
import { createTerminal, keyIndex } from '../src/world/props/terminal.js';
import { createToss } from '../src/world/props/toss.js';

const desk = () => {
  const o = new Object3D();
  o.position.set(2.62, 0.78, -2.95);
  return o;
};
const floor = () => {
  const o = new Object3D();
  o.position.set(3.6, 0.042, -2.45);
  return o;
};

test('a clicked ball mostly goes in, always comes to rest, and never leaves the numbers', () => {
  let scored = 0;
  let missed = 0;
  const throws = 40;
  for (let n = 0; n < throws; n++) {
    const toss = createToss({ scene: new Scene(), sources: [desk(), floor()], onScore: () => scored++, onMiss: () => missed++ });
    // every fourth throw is meant to be a bad one, so walk through the cycle
    for (let k = 0; k <= n % 4; k++) {
      toss.lob(n % 2);
      for (let i = 0; i < 60 * 8; i++) toss.frame(1 / 60);
      const { x, y, z } = toss.roots[n % 2].position;
      assert.ok([x, y, z].every(Number.isFinite) && y > -0.01 && y < 1.2, `resting at ${x},${y},${z}`);
    }
  }
  assert.ok(scored > throws * 0.75, `only ${scored} went in`);
});

const terminal = (state = {}) => {
  const said = [];
  const s = { phase: 'green', incident: null, onCommand: (...a) => said.push(a), ...state };
  const t = createTerminal({ state: s, press() {}, say() {}, lamp: () => true, visit: (id) => said.push(['visit', id]) });
  t.open();
  const run = (text) => {
    for (const c of text) t.key({ key: c, code: '' });
    t.key({ key: 'Enter', code: 'Enter' });
    const out = [];
    const g = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (x) => out.push(x) : k === 'measureText' ? () => ({ width: 0 }) : () => {}), set: () => true });
    t.draw(g, 0);
    return out.join('\n');
  };
  return { run, said };
};

test('the terminal refuses to skip the approval, and survives nonsense', () => {
  const log = SAMPLES[0][1];
  const { run, said } = terminal({ phase: 'stopped', incident: diagnose(log) });
  assert.match(run('approve'), /Approval required/);
  assert.match(run('status'), /Deploy {3}failed/);
  assert.match(run('constructor'), /not something I know/);
  run('');
  run('break memory');
  assert.deepEqual(said, [['break', log]]);
});

test('letters land on their own keys', () => {
  assert.equal(keyIndex('KeyQ'), 15);
  assert.equal(keyIndex('Space'), 60);
  assert.equal(keyIndex('F13'), -1);
});

test('every rule has a sample its runbook can print', () => {
  for (const r of RULES) assert.ok(SAMPLES.some(([, log]) => diagnose(log)?.key === r.key), r.key);
});
