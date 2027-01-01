import { audio } from '../audio.js';
import { SAMPLES, STAGES } from '../../incidents.js';

/*
 * The monitor, when somebody sits down at it. Whatever is typed on the real keyboard is typed on the one on the desk,
 * key for key. It only knows about things that exist on this page, and it refuses to skip the approval.
 */
const ROWS = ['Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace', 'Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash', 'CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter Enter', 'ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ArrowUp ShiftRight ShiftRight', 'ControlLeft MetaLeft AltLeft Fn Space - - - - - AltRight ArrowLeft ArrowDown ArrowRight'].map((r) => r.split(' '));
export const keyIndex = (code) => {
  for (let r = 0; r < 5; r++) {
    const k = ROWS[r].indexOf(code);
    if (k >= 0) return r * 14 + k;
  }
  return -1;
};
const NAMES = ['memory', 'module', 'test', 'version', 'manifest'];

export function createTerminal({ state, press, say, lamp, visit }) {
  let lines = [];
  let typed = '';
  let queue = '';
  let wait = 0;
  let active = false;
  const history = [];
  let back = 0;
  const print = (...text) => {
    for (const t of text) lines.push(t);
    lines = lines.slice(-14);
  };
  const COMMANDS = {
    help: () => print('  status    where the deploy is', '  logs      the line that matters', '  break X   memory, module, test, version, manifest', '  approve   run the fix', '  lights    the desk lamp', '  music     the headphones', '  mora      say hello', '  exit      step back'),
    status() {
      const k = state.incident?.k ?? -1;
      const open = state.phase === 'stopped' || state.phase === 'running';
      STAGES.forEach((s, i) => print(`${open && i === k ? '!  ' : open && i > k ? '-  ' : 'ok '} ${s}${open && i === k ? '   failed 03:12' : open && i > k ? '   skipped' : ''}`));
    },
    logs() {
      if (!state.incident) return print('nothing has failed yet. try: break memory');
      print(`! ${state.incident.log}`, `matched "${state.incident.hit}"`, `${state.incident.key}, ${state.incident.severity}`);
    },
    break(what) {
      const i = NAMES.indexOf(what);
      if (i < 0) return print('break what? memory, module, test, version, manifest');
      state.onCommand('break', SAMPLES[i][1]);
      print(`pushed a commit. ${SAMPLES[i][0].toLowerCase()} is on its way.`);
    },
    approve() {
      if (state.phase === 'approved') return print('already approved. go to bed.');
      print('! 400  Approval required before execution.', 'not from in here. there is a lever.');
      audio.play('clunk');
    },
    lights: () => print(lamp() ? 'lamp on' : 'lamp off'),
    music: () => print(audio.music() ? 'playing' : 'stopped'),
    mora() {
      print('hello.');
      say('robot', 'I can hear you typing.');
    },
    clear: () => (lines = []),
    exit: () => visit(null),
    sudo: () => print('nice try.'),
    ls: () => print('coffee  duck  runbooks  one red lever'),
  };
  COMMANDS.hello = COMMANDS.hi = COMMANDS.mora;
  function submit() {
    const [name, ...rest] = typed.trim().toLowerCase().split(/\s+/);
    print(`$ ${typed}`);
    if (typed.trim()) history.push(typed);
    back = history.length;
    typed = '';
    if (!name) return;
    if (Object.hasOwn(COMMANDS, name)) COMMANDS[name](rest.join(' '));
    else print(`${name}: not something I know. try: help`);
  }
  return {
    get active() {
      return active;
    },
    open() {
      if (!active && !lines.length) print('mora 1.0  03:12', 'type help, or anything else.');
      active = true;
    },
    close() {
      active = false;
      queue = '';
    },
    /** A real key. Returns true when it was used. */
    key(e) {
      if (!active || e.ctrlKey || e.metaKey || e.altKey) return false;
      press(keyIndex(e.code));
      if (e.key === 'Enter') submit();
      else if (e.key === 'Backspace') typed = typed.slice(0, -1);
      else if (e.key === 'ArrowUp') typed = history[(back = Math.max(0, back - 1))] ?? typed;
      else if (e.key === 'ArrowDown') typed = history[(back = Math.min(history.length, back + 1))] ?? '';
      else if (e.key.length === 1 && typed.length < 48) typed += e.key;
      else return false;
      return true;
    },
    /** Type a command as if by hand: for touch screens and the buttons under the picture. */
    type(text) {
      typed = '';
      queue = `${text}\n`;
    },
    frame(dt) {
      if (!queue) return false;
      wait -= dt;
      if (wait > 0) return false;
      wait = 0.045 + Math.random() * 0.05;
      const c = queue[0];
      queue = queue.slice(1);
      press(keyIndex(c === '\n' ? 'Enter' : c === ' ' ? 'Space' : `Key${c.toUpperCase()}`));
      if (c === '\n') submit();
      else typed += c;
      return true;
    },
    draw(g, time) {
      g.fillStyle = '#071418';
      g.fillRect(0, 0, 1024, 578);
      g.fillStyle = '#10272d';
      g.fillRect(0, 0, 1024, 56);
      g.font = '400 24px "JetBrains Mono"';
      const [text, color] = state.phase === 'stopped' ? [`deploy #482  stopped at ${state.incident.stage}`, '#ff6a50'] : state.phase === 'running' ? ['deploy #482  running', '#ecc06a'] : ['deploy #482  green', '#6fffb0'];
      g.fillStyle = color;
      g.beginPath();
      g.arc(34, 28, 8, 0, 7);
      g.fill();
      g.fillText(text, 56, 36);
      if (audio.playing) {
        g.fillStyle = '#ecc06a';
        const { hit } = audio.beat();
        for (let i = 0; i < 9; i++) {
          const h = 5 + 26 * hit * Math.abs(Math.sin(i * 1.7 + time * 3)) + 7 * Math.abs(Math.sin(time * 2 + i));
          g.fillRect(880 + i * 13, 42 - h, 8, h);
        }
      }
      let y = 96;
      for (const line of lines) {
        g.fillStyle = line.startsWith('!') ? '#ff8d78' : line.startsWith('$') ? '#ffffff' : line.startsWith('ok') ? '#6fffb0' : line.startsWith('-') ? '#5d7c7b' : '#8fc4bd';
        g.fillText(line.slice(0, 66), 24, y);
        y += 30;
      }
      g.fillStyle = '#fff';
      g.fillText(`$ ${typed}`, 24, y);
      if (time % 1.06 < 0.6) g.fillRect(26 + g.measureText(`$ ${typed}`).width, y - 21, 13, 27);
    },
  };
}
