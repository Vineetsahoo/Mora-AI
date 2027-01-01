import { CircleGeometry, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { audio } from '../audio.js';
import { createBooks } from './books.js';
import { createDrawer, createMug, createPad, createPhones, createPoster } from './desk.js';
import { createRobot } from './robot.js';
import { createTerminal } from './terminal.js';
import { createToss } from './toss.js';

/** What is taken out of the baked room. Boxes are [x, y, z] in metres. */
export const CUTS = {
  machine: { from: [3.08, 0.012, -3.625], to: [4.02, 1.12, -2.872], not: ['floor', 'plaster', 'cream'], drop: true }, // an old shelf used to stand here
  bin: { from: [3.75, 0.004, -2.89], to: [4.09, 0.32, -2.55], not: ['floor', 'plaster', 'cream'], drop: true },
  books: { from: [3.38, 1.6165, -3.562], to: [3.82, 1.9, -3.37], drop: true },
  coffee: { from: [2.42, 0.83, -3.12], to: [2.52, 0.85, -3.02], only: ['soil'], drop: true },
  mug: { from: [2.42, 0.7581, -3.12], to: [2.56, 0.86, -3.02], only: ['orange'], drop: true },
  phones: { from: [2.51, 0.7515, -3.345], to: [2.69, 0.81, -3.09], only: ['black', 'dark', 'fabric'] },
  pen: { from: [2.37, 0.769, -3.38], to: [2.5, 0.783, -3.2], only: ['black'] },
  drawer: { from: [2.234, 0.58, -2.8798], to: [2.626, 0.71, -2.845], only: ['timber', 'brass'] },
  poster: { from: [1.11, 1.21, -3.5915], to: [1.59, 1.83, -3.56], not: ['plaster'] },
  ball: { from: [3.55, -0.02, -2.51], to: [3.66, 0.1, -2.4], only: ['paper'] },
};

/** The things on the menu, in the order they are offered. */
export const MENU = [
  ['robot', 'Mora'],
  ['shelf', 'Runbooks'],
  ['screen', 'Terminal'],
  ['mug', 'Coffee'],
  ['phones', 'Headphones'],
  ['drawer', 'Drawer'],
  ['pad', 'Notepad'],
  ['ball0', 'Paper'],
  ['poster', 'Poster'],
  ['lamp', 'Lamp'],
];

export function createProps(ctx) {
  const { nodes, scene, state, still, piece, blobs, posterExtra, wood, aniso, press, lamp, visit, say, dusk } = ctx;
  const robot = createRobot({ nodes, scene, state, blob: blobs.robot, say, still });
  const mug = createMug({ scene, piece, blob: blobs.mug, still, dusk });
  const phones = createPhones({ scene, piece, still });
  const pad = createPad({ scene, piece, state, still, aniso });
  const drawer = createDrawer({ scene, piece, wood, say, still, onOpen: (open) => robot.notice(new Vector3(2.43, 0.7, -2.7), open ? 3 : 1) });
  const poster = createPoster({ scene, piece, extra: posterExtra, still });
  const books = createBooks({ scene, still, onChange: () => state.onMenu?.() });
  const terminal = createTerminal({ state, press, say, lamp, visit });
  const floorBall = piece('ball', 3.603, 0.042, -2.4525);
  scene.add(floorBall);
  let score = 0;
  const toss = createToss({
    scene,
    sources: [nodes.paper_ball, floorBall],
    onScore(thrown) {
      if (!thrown) return;
      score++;
      audio.play('ping');
      robot.cheer();
      say('robot', ['In.', 'Two for two, if we don’t count the others.', 'You could do this for a living.', 'In. The deploy is still broken, though.'][Math.min(score, 4) - 1], 2600);
    },
    onMiss(at) {
      if (at) robot.notice(at, 2);
      robot.feel('sad', 1.4);
      say('robot', at ? 'Close.' : 'Gone. There is nothing out there.', 2200);
    },
  });
  // things without a mesh of their own to hit
  const clock = new Mesh(new CircleGeometry(0.17, 24), new MeshBasicMaterial());
  clock.position.set(1.35, 2.18, -3.53);
  clock.visible = false;
  clock.userData.prop = 'clock';
  scene.add(clock);
  nodes.screen.userData.prop = 'screen';

  const hands = { v: 0, x: 0 };
  let hovered = null;
  let grabbed = null;
  const at = new Vector3();
  const mid = new Vector3();
  const one = { mug, phones, pad, drawer, poster };

  function label(id) {
    if (id.startsWith('book')) return books.label(+id[4]);
    if (id.startsWith('ball') || id === 'bin') return toss.label(id);
    if (id === 'robot') return 'Pick Mora up, or say hello';
    if (id === 'duck') return drawer.duckLabel();
    if (id === 'screen') return 'Sit down and type';
    if (id === 'clock') return state.phase === 'approved' ? 'It runs again' : 'Try to move the time';
    if (id === 'floor') return null;
    return one[id]?.label();
  }
  return {
    robot,
    books,
    terminal,
    roots: [robot.root, mug.root, phones.root, ...pad.roots, drawer.root, drawer.duck, poster.root, ...books.roots, ...toss.roots, clock, nodes.screen],
    label,
    drags: (id) => id === 'robot' || id.startsWith('ball'),
    owns: (id) => id === 'floor' || label(id) !== undefined,
    hover(id) {
      if (id === hovered) return;
      hovered = id;
      books.hover(id?.startsWith('book') ? +id[4] : -1);
      for (const name in one) one[name].hover?.(name === id);
    },
    /** `from` is 'menu' when it was chosen from the list: then the camera goes to look as well. */
    act(id, spot, from) {
      if (id.startsWith('book')) {
        const i = +id[4];
        if (books.out === i) {
          if (!books.flip(1)) visit(null);
        } else {
          books.take(i);
          visit('book');
        }
        return;
      }
      if (from && ['mug', 'phones', 'poster', 'robot', 'lamp', 'ball0'].includes(id)) visit(id);
      if (id === 'robot') robot.act();
      else if (id === 'mug')
        mug.act((drank) => {
          state.jolt = drank ? 1 : 0;
          if (drank && mug.level === 0) say('robot', 'That was the last of it.');
        });
      else if (id === 'phones') {
        const on = phones.act();
        if (on) (robot.feel('happy', 3), say('robot', 'Oh, this one.', 2400));
      } else if (id === 'pad' || id === 'drawer') {
        if (id === 'pad' || !drawer.open) visit(id);
        else visit(null);
        one[id].act();
      } else if (id === 'duck') drawer.squeak();
      else if (id === 'poster') poster.act();
      else if (id === 'screen') visit('screen');
      else if (id === 'shelf') visit('shelf');
      else if (id === 'lamp') lamp();
      else if (id === 'bin') toss.empty();
      else if (id.startsWith('ball')) toss.lob(+id[4]);
      else if (id === 'clock') {
        hands.v += state.phase === 'approved' ? 9 : 5;
        audio.play(state.phase === 'approved' ? 'whirr' : 'spring');
        if (state.phase !== 'approved') say('robot', 'It won’t go. Not until somebody says yes.', 3000);
      } else if (id === 'floor' && spot) {
        robot.go(spot.x, spot.z);
        robot.feel('calm', 0.1);
      }
    },
    grab(id, far) {
      grabbed = id;
      if (id === 'robot') robot.pickUp();
      else toss.grab(+id[4], far);
    },
    carry(ray, dt, camera) {
      if (!grabbed) return;
      if (grabbed !== 'robot') return toss.carry(ray, dt);
      // Mora hangs over whatever is under the pointer: the desk if the ray crosses it, else the floor.
      const meet = (y) => {
        const k = (y - ray.origin.y) / ray.direction.y;
        return k > 0 && at.copy(ray.origin).addScaledVector(ray.direction, k);
      };
      if (meet(0.75) && at.x > 1.32 && at.x < 2.68 && at.z > -3.6 && at.z < -2.8) at.y = 0.98;
      else if (meet(0) && at.x > -0.4 && at.z > -4.2 && at.x < 5 && at.z < 0.8) at.y = 0.36;
      else {
        // over a wall or the dark: an upright sheet through the middle of the room
        camera.getWorldDirection(at).setY(0).normalize();
        const k = mid.set(2.1, 0, -2.2).sub(ray.origin).dot(at) / ray.direction.dot(at);
        at.copy(ray.origin).addScaledVector(ray.direction, k > 0.2 && k < 30 ? k : 2);
      }
      at.set(Math.min(4, Math.max(0.25, at.x)), Math.min(2, Math.max(0.12, at.y)), Math.min(-0.2, Math.max(-3.35, at.z)));
      robot.carry(at);
    },
    release(camera) {
      if (grabbed === 'robot') {
        robot.drop();
        say('robot', robot.at.z < -2.8 && robot.at.x > 1.3 && robot.at.x < 2.7 ? 'Better view.' : 'Warn me next time.', 2400);
      } else if (grabbed) toss.release(camera);
      grabbed = null;
    },
    morning: () => toss.morning(),
    /** The visit is over: tidy up. */
    leave() {
      books.put();
      terminal.close();
    },
    /** Extra minutes on the wall clock: at 03:12 the hands strain and fall back. */
    minutes(dt) {
      if (still) return 0;
      if (state.phase === 'approved') hands.v *= Math.exp(-1.4 * dt);
      else hands.v += (-hands.x * 190 - hands.v * 9) * dt;
      hands.x += hands.v * dt;
      if (state.phase === 'approved' && Math.abs(hands.v) < 0.4) hands.x += (Math.round(hands.x / 12) * 12 - hands.x) * (1 - Math.exp(-3 * dt));
      return hands.x * 60;
    },
    /** Where the speaker's head is, for the bubble. */
    mouth(who, out) {
      if (who === 'duck') return out.copy(drawer.duck.position).setY(drawer.duck.position.y + 0.12);
      return out.copy(robot.at).setY(robot.at.y + 0.4);
    },
    frame(time, dt, camera, pointer, looking) {
      const beat = audio.beat();
      robot.frame(time, dt, camera, beat);
      mug.frame(time, dt, camera, pointer, looking);
      phones.frame(time, dt, beat);
      pad.frame(time);
      drawer.frame(dt);
      poster.frame(dt);
      books.frame(time, dt, pointer);
      toss.frame(dt);
      return beat;
    },
  };
}
