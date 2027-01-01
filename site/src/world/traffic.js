/*
 * The cars. Not cars on rails: every driver follows the one ahead with the Intelligent Driver Model (Treiber, Hennecke
 * and Helbing, 2000), speeds up to their own idea of a good speed, and stops at red. Three crossings, two phases each,
 * with a pause between them for the junction to clear. No three.js in here, so it can be tested on its own.
 */
export const CAR = 1.36; // length, in storeys
const NORTH = 62;
const SOUTH = -104;
const REACH = 75; // how far the cross streets run either side
const CYCLE = 24;
const GREEN = 11; // avenue
const CLEAR = 2.6; // everybody red
const SOON = 2.2; // hardest anyone accelerates
const FIRM = 3.2; // comfortable braking
const HARD = 7; // anything beyond this and they run the light instead

/** What a crossing shows at time t: 1 the avenue goes, -1 the cross street goes, 0 nobody. */
export function phaseAt(t, crossing) {
  const c = (((t + crossing * 1.6) % CYCLE) + CYCLE) % CYCLE;
  if (c < GREEN) return 1;
  if (c < GREEN + CLEAR || c >= CYCLE - CLEAR) return 0;
  return -1;
}

/** IDM: gap to the bumper ahead, own speed, their speed, wished-for speed. */
export function follow(gap, v, ahead, wish) {
  const want = 0.42 + Math.max(0, v * 0.85 + (v * (v - ahead)) / (2 * Math.sqrt(SOON * FIRM)));
  return SOON * (1 - (v / wish) ** 4 - (want / Math.max(gap, 0.05)) ** 2);
}

export function createTraffic({ random, crossings, parked = [] }) {
  const lanes = [];
  for (const side of [-1, 1])
    for (const x of [0.68, 1.92]) {
      const down = side > 0; // the right-hand side drives away from the window
      lanes.push({
        length: NORTH - SOUTH,
        avenue: true,
        turn: down ? 0 : Math.PI,
        place: (s) => [side * x, down ? NORTH - s : SOUTH + s],
        stops: crossings.map((z, i) => ({ i, s: down ? NORTH - (z + 4.7) : z - 4.7 - SOUTH })),
      });
    }
  crossings.forEach((z, i) => {
    for (const way of [-1, 1])
      lanes.push({
        length: REACH * 2,
        avenue: false,
        turn: way > 0 ? -Math.PI / 2 : Math.PI / 2,
        place: (s) => [way * (s - REACH), z + way * 1.05],
        stops: [{ i, s: REACH - 5.4 }],
      });
  });
  const cars = [];
  for (const lane of lanes) {
    lane.cars = [];
    const many = Math.floor(lane.length / (lane.avenue ? 6.6 : 13));
    for (let k = 0; k < many; k++) {
      const s = ((k + 0.25 + random() * 0.5) / many) * lane.length;
      const car = { lane, s, v: 2, wish: 3.6 + random() * 1.5, id: random(), sway: (random() - 0.5) * 0.12, dist: 0, brake: 0, dive: 0, a: 0 };
      lane.cars.push(car);
      cars.push(car);
    }
  }
  const total = cars.length + parked.length;
  const ride = new Float32Array(total * 4); // x, z, heading, who
  const move = new Float32Array(total * 4); // distance rolled, brake light, nose dive, engine on
  parked.forEach(([x, z, id], i) => {
    ride.set([x, z, x > 0 ? 0 : Math.PI, id], (cars.length + i) * 4);
  });

  let time = 0;
  function step(dt) {
    time += dt;
    for (const lane of lanes) {
      const row = lane.cars;
      for (let i = 0; i < row.length; i++) {
        const car = row[i];
        const next = row[(i + 1) % row.length];
        const gap = ((((next.s - car.s) % lane.length) + lane.length) % lane.length || lane.length) - CAR;
        let a = follow(gap, car.v, next.v, car.wish);
        for (const stop of lane.stops) {
          const show = phaseAt(time, stop.i);
          if (show === (lane.avenue ? 1 : -1)) continue;
          const left = stop.s - (car.s + CAR / 2);
          if (left > -0.05 && left < 30 && (car.v * car.v) / (2 * Math.max(left, 0.01)) < HARD) a = Math.min(a, follow(left + 0.35, car.v, 0, car.wish));
        }
        car.a = Math.max(-HARD * 1.4, a);
      }
      for (const car of row) {
        const v = Math.max(0, car.v + car.a * dt);
        const go = ((car.v + v) / 2) * dt;
        car.a = (v - car.v) / dt;
        car.v = v;
        car.s = (car.s + go) % lane.length;
        car.dist += go;
        car.brake += ((car.a < -0.35 || v < 0.08 ? 1 : 0) - car.brake) * Math.min(1, dt * 14);
        car.dive += (Math.max(-0.05, Math.min(0.07, -car.a * 0.016)) - car.dive) * Math.min(1, dt * 7);
      }
    }
  }
  function write() {
    cars.forEach((car, i) => {
      const [x, z] = car.lane.place(car.s);
      const across = car.lane.avenue;
      ride.set([x + (across ? car.sway : 0), z + (across ? 0 : car.sway), car.lane.turn, car.id], i * 4);
      move.set([car.dist % 1000, car.brake, car.dive, 1], i * 4);
    });
  }
  // Let it run in, and stop the clock with the avenue on red: that is the moment the night hangs in.
  const still = GREEN + CLEAR + 3;
  for (let i = 0; i < (CYCLE * 2 + still) * 20; i++) step(1 / 20);
  write();

  const signal = [0, 0, 0];
  const show = () => crossings.forEach((_, i) => (signal[i] = phaseAt(time, i) === 1 ? 1 : 0));
  show();
  return {
    cars,
    lanes,
    ride,
    move,
    total,
    signal,
    get time() {
      return time;
    },
    /** Move everything on by dt seconds. Long frames are cut up so nobody drives through anybody. */
    advance(dt) {
      if (dt <= 0) return false;
      const parts = Math.ceil(dt / 0.034);
      for (let i = 0; i < parts; i++) step(dt / parts);
      write();
      show();
      return true;
    },
  };
}
