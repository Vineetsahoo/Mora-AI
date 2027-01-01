import assert from 'node:assert/strict';
import test from 'node:test';
import { CAR, createTraffic, phaseAt } from '../src/world/traffic.js';

const CROSSINGS = [19, -25, -69];
const make = (seed = 7) => createTraffic({ crossings: CROSSINGS, random: () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646 });

test('nobody ever drives into the car ahead', () => {
  for (const seed of [7, 99, 1234]) {
    const traffic = make(seed);
    for (let i = 0; i < 60 * 120; i++) {
      traffic.advance(1 / 60);
      for (const { cars, length } of traffic.lanes)
        cars.forEach((car, k) => {
          const gap = (((cars[(k + 1) % cars.length].s - car.s) % length) + length) % length;
          assert.ok(gap > CAR * 0.98, `gap ${gap.toFixed(2)} at ${traffic.time.toFixed(1)}s`);
        });
    }
  }
});

test('nobody crosses the line long after it turned red', () => {
  const traffic = make();
  const since = [9, 9, 9];
  for (let i = 0; i < 60 * 120; i++) {
    const before = traffic.cars.map((c) => c.s);
    traffic.advance(1 / 60);
    CROSSINGS.forEach((_, k) => (since[k] = phaseAt(traffic.time, k) === 1 ? 0 : since[k] + 1 / 60));
    traffic.cars.forEach((car, n) => {
      if (!car.lane.avenue) return;
      for (const stop of car.lane.stops)
        if (before[n] + CAR / 2 < stop.s && car.s + CAR / 2 >= stop.s) assert.ok(since[stop.i] < 1, `ran a red ${since[stop.i].toFixed(1)}s old`);
    });
  }
});

test('the two streets never have green together, and both get a turn', () => {
  const seen = new Set();
  for (let t = 0; t < 60; t += 0.1) seen.add(phaseAt(t, 0));
  assert.deepEqual([...seen].sort(), [-1, 0, 1]);
});

test('traffic keeps flowing and long frames are safe', () => {
  const traffic = make();
  const from = traffic.cars.map((c) => c.dist);
  for (let i = 0; i < 400; i++) traffic.advance(0.25);
  traffic.cars.forEach((car, i) => assert.ok(car.dist - from[i] > 40, 'a car is stuck'));
  for (const n of [...traffic.ride, ...traffic.move]) assert.ok(Number.isFinite(n));
});
