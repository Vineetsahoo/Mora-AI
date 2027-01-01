import { Vector2 } from 'three';

/*
 * One wind for the whole site, so the plant, the notes, the rain, the street trees and the litter all answer the same
 * gust. x is how hard it blows right now (about 0.2 to 1.5), y is how far the air has travelled, which is what
 * anything that sways should use as its clock: it never jumps when the strength changes.
 */
const wave = (t) => 0.5 + 0.5 * Math.sin(t);
/** Strength at a moment: a breeze, with a proper gust every so often. Pure, so it can be reasoned about. */
export const breeze = (t) => 0.22 + 0.22 * wave(t * 0.43) + 0.75 * Math.pow(wave(t * 0.21 + 1) * wave(t * 0.57), 3);

export const wind = {
  u: { value: new Vector2(0.3, 0) },
  extra: 0,
  update(time, dt, still) {
    if (still) return;
    this.extra *= Math.exp(-1.1 * dt);
    this.u.value.x = breeze(time) + this.extra;
    this.u.value.y = (this.u.value.y + this.u.value.x * dt) % 4000;
  },
  /** Somebody blew on it. */
  blow(amount = 1) {
    this.extra = Math.min(2, this.extra + amount);
  },
};
