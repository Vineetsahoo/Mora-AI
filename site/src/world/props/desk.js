import { AdditiveBlending, CanvasTexture, CatmullRomCurve3, CircleGeometry, Color, Group, LatheGeometry, MathUtils, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, ShaderMaterial, TubeGeometry, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import gsap from 'gsap';
import { audio } from '../audio.js';
import { wind } from '../wind.js';
import { spring } from './cut.js';
import { createDuck } from './duck.js';

const { clamp, damp, lerp, smoothstep } = MathUtils;

/** The mug: hover to stir, click to drink. Three sips empty it; look away long enough and it is full again. */
export function createMug({ scene, blob, still, dusk }) {
  // Thrown on a wheel rather than cut from the room: this one gets looked at from a hand's width away.
  const root = new Group();
  root.position.set(2.47, 0.758, -3.07);
  const clay = new MeshPhysicalMaterial({ color: 0xd2571a, roughness: 0.42, clearcoat: 0.85, clearcoatRoughness: 0.16, emissive: 0x2a0b02, emissiveIntensity: 0.5 });
  clay.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec3 vPot;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPot=position;')}`;
    // the glaze pools and runs thin over the rim, and the potter's fingers left rings
    shader.fragmentShader = `varying vec3 vPot;\n${shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
  float a=atan(vPot.z,vPot.x); float run=.0135+.0022*sin(a*3.+1.)+.0014*sin(a*7.); float bare=1.-smoothstep(run-.0008,run+.0008,vPot.y);
  float ring=.5+.5*sin(vPot.y*900.+sin(a*2.)*1.2); float fleck=step(.985,fract(sin(dot(floor(vPot*900.),vec3(12.9,78.2,37.7)))*43758.5));
  diffuseColor.rgb*=.90+.12*ring; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.055,.02),fleck*.6);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.45,.31,.20),bare); roughnessFactor=mix(roughnessFactor+.10*(ring-.5),.95,bare);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.33,.19),smoothstep(.0945,.0968,vPot.y)*.8);`,
    )}`;
  };
  clay.customProgramCacheKey = () => 'clay';
  const line = [[0, 0.0015], [0.031, 0.0015], [0.0325, 0], [0.0365, 0.0005], [0.0405, 0.005], [0.0425, 0.013], [0.0432, 0.03], [0.0432, 0.07], [0.0436, 0.09], [0.0436, 0.0952], [0.0424, 0.0972], [0.0406, 0.0964], [0.0394, 0.093], [0.039, 0.07], [0.0388, 0.022], [0.034, 0.0085], [0, 0.0075]].map((q) => new Vector2(...q));
  root.add(new Mesh(new LatheGeometry(line, 72), clay));
  const grip = new CatmullRomCurve3([[0.041, 0.078], [0.056, 0.083], [0.0725, 0.074], [0.0755, 0.053], [0.066, 0.03], [0.051, 0.0225], [0.0405, 0.026]].map(([x, y]) => new Vector3(x, y, 0)));
  const handle = new Mesh(new TubeGeometry(grip, 56, 0.0062, 16), clay);
  handle.scale.z = 1.35;
  root.add(handle);
  root.userData.prop = 'mug';
  scene.add(root);
  const u = { t: { value: 0 }, stir: { value: 0 }, sip: { value: 0 }, d: dusk };
  const coffee = new Mesh(
    new CircleGeometry(0.0368, 48).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms: u,
      vertexShader:
        'varying vec2 p; varying vec3 e,n; uniform float t,sip; void main(){ p=vec2(position.x,-position.z)/.0368; vec3 q=position; q.y+=sip*.004*(p.x*sin(t*11.)+p.y*cos(t*9.)); n=normalMatrix*vec3(0.,1.,0.); vec4 w=modelViewMatrix*vec4(q,1.); e=-w.xyz; gl_Position=projectionMatrix*w; }',
      fragmentShader: `uniform float t,stir,sip,d; varying vec2 p; varying vec3 e,n;
        float h(vec2 q){ vec3 a=fract(vec3(q.xyx)*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
        float v(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ float r=length(p); float a=stir*(1.25-r)*3.2; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
          float crema=v(q*3.+3.)*.6+v(q*7.)*.4; crema=smoothstep(.52,.78,crema+.30*smoothstep(.72,1.,r)-.08);
          vec3 c=mix(vec3(.020,.0075,.003),vec3(.34,.155,.05),crema*.8); c+=vec3(.30,.14,.05)*smoothstep(.90,.97,r)*.5;
          vec3 N=normalize(n+vec3(sin(t*7.+p.x*9.),0.,cos(t*6.+p.y*8.))*(.02+.12*sip)); float f=pow(1.-max(0.,dot(N,normalize(e))),4.);
          c+=mix(vec3(1.,.62,.3),vec3(.8,.85,1.),d)*(f*.35+pow(max(0.,dot(N,normalize(normalize(e)+vec3(-.6,.7,.1)))),60.)*.9*(1.-crema*.7));
          gl_FragColor=vec4(c,1.); }`,
    }),
  );
  root.add(coffee);
  // Steam: one sheet that always faces you, with the wisps drawn on it. A hand near it bends it.
  const su = { t: u.t, o: { value: 0 }, bend: { value: 0 }, wind: wind.u };
  const steam = new Mesh(
    new PlaneGeometry(0.15, 0.27).translate(0, 0.135, 0),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: su,
      vertexShader:
        'varying vec2 u; void main(){ u=uv; vec4 w=modelMatrix*vec4(0.,0.,0.,1.); vec3 to=cameraPosition-w.xyz; vec3 side=normalize(vec3(to.z,0.,-to.x)); w.xyz+=side*position.x+vec3(0.,position.y,0.); gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform float t,o,bend; uniform vec2 wind; varying vec2 u;
        float h(vec2 q){ vec3 a=fract(vec3(q.xyx)*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
        float v(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 p=vec2(u.x-.5,u.y); p.x-=(bend*.34+wind.x*.10)*p.y*p.y; p.x+=(v(vec2(p.y*3.-t*.55,t*.12))-.5)*.34*p.y; float wide=.10+.24*p.y;
          float n=v(vec2(p.x*13./(1.+p.y),p.y*4.2-t*.62))*.62+v(vec2(p.x*27.,p.y*9.-t*1.0+5.))*.38; float strand=smoothstep(.46,.80,n);
          float a=strand*smoothstep(wide,wide*.15,abs(p.x))*smoothstep(0.,.10,p.y)*pow(1.-p.y,1.5); gl_FragColor=vec4(vec3(1.,.90,.80)*a*o,1.); }`,
    }),
  );
  steam.position.y = 0.075;
  steam.frustumCulled = false;
  root.add(steam);

  const rest = root.position.clone();
  const lift = { k: 0, tilt: 0 };
  const tiltX = spring(200, 9);
  const tiltZ = spring(200, 9);
  let level = 3;
  let shown = 3;
  let left = 0; // seconds since anybody looked at it
  let over = false;
  let was = null;
  let busy = false;
  const v = new Vector3();
  return {
    root,
    get level() {
      return level;
    },
    label: () => (level ? 'Drink some coffee' : 'Empty. Look away for a bit.'),
    hover(on) {
      over = on;
      was = null;
    },
    act(done) {
      if (busy) return;
      if (!level) {
        tiltZ.v += 5;
        audio.play('tap');
        return done?.(false);
      }
      busy = true;
      const line = gsap.timeline({ onComplete: () => (busy = false) });
      const s = still ? 0 : 1;
      line
        .to(lift, { k: 1, duration: 0.5 * s, ease: 'power3.out' })
        .to(lift, { tilt: 1, duration: 0.4 * s, ease: 'power2.inOut', onStart: () => audio.play('sip') }, 0.28 * s)
        .add(() => {
          level--;
          done?.(true);
        })
        .to(lift, { tilt: 0, duration: 0.35 * s, ease: 'power2.inOut' }, '+=0.12')
        .to(lift, { k: 0, duration: 0.5 * s, ease: 'power3.inOut', onComplete: () => audio.play('tap') }, '-=0.1');
    },
    frame(time, dt, camera, pointer, looking) {
      u.t.value = time;
      left = looking ? 0 : left + dt;
      if (!level && left > 6) level = 3;
      shown = damp(shown, level, 6, dt);
      const now = { x: pointer.x, y: pointer.y };
      const moved = was ? Math.hypot(now.x - was.x, now.y - was.y) : 0;
      if (over && was && !still) {
        u.stir.value += moved * 9;
        tiltZ.v -= (now.x - was.x) * 9;
        tiltX.v += (now.y - was.y) * 9;
      }
      su.bend.value = damp(su.bend.value, over && was ? clamp((now.x - was.x) / Math.max(dt, 0.008), -2, 2) : 0, 3, dt);
      was = now;
      u.stir.value += still ? 0 : dt * 0.05;
      u.sip.value = damp(u.sip.value, busy ? 1 : Math.min(1, Math.abs(tiltZ.v) * 0.3), 5, dt);
      coffee.position.y = lerp(0.012, 0.081, shown / 3);
      const small = lerp(0.8, 1, shown / 3);
      coffee.scale.set(small, 1, small);
      coffee.visible = shown > 0.06;
      // up and towards whoever is drinking it
      v.copy(camera.position).sub(rest).setY(0).normalize();
      root.position.copy(rest).addScaledVector(v, lift.k * 0.1);
      root.position.y += lift.k * 0.13;
      root.rotation.set(tiltX.step(dt) * 0.12 + v.z * lift.tilt * 0.85, 0, tiltZ.step(dt) * 0.12 - v.x * lift.tilt * 0.85);
      steam.rotation.set(0, 0, 0);
      su.o.value = damp(su.o.value, still ? 0.1 : (0.05 + 0.13 * (shown / 3)) * (1 - 0.7 * dusk.value) * (shown > 0.3 ? 1 : 0), 3, dt);
      blob.material.opacity = 0.75 * (1 - 0.7 * lift.k);
      blob.scale.setScalar(1 + lift.k * 0.8);
    },
  };
}

/** Headphones: put them on and the room has a soundtrack. Everything that can nod, nods. */
export function createPhones({ scene, piece, still }) {
  const root = piece('phones', 2.6, 0.752, -3.22);
  root.userData.prop = 'phones';
  scene.add(root);
  const rest = root.position.clone();
  const up = spring(110, 13);
  const turn = spring(60, 9);
  let over = false;
  return {
    root,
    label: () => (audio.playing ? 'Take them off' : 'Put the headphones on'),
    hover: (on) => (over = on),
    act() {
      const on = audio.music();
      turn.v += 5;
      return on;
    },
    frame(time, dt, beat) {
      up.to = audio.playing ? 1 : over ? 0.14 : 0;
      turn.to = audio.playing ? 0.5 : 0;
      const k = still ? up.to : up.step(dt);
      root.position.y = rest.y + k * 0.085 + (still ? 0 : k * 0.008 * Math.sin(time * 1.4));
      root.rotation.set(k * 0.5, still ? 0 : turn.step(dt) + k * Math.sin(time * 0.6) * 0.25, k * Math.sin(beat.phase * Math.PI) * 0.09);
      root.scale.setScalar(1 + beat.hit * 0.045 * (audio.playing ? 1 : 0));
    },
  };
}

/** The notepad: the pen gets up and writes down the three steps, in order, the way Mora proposes them. */
export function createPad({ scene, piece, state, still, aniso }) {
  const pen = piece('pen', 2.435, 0.776, -3.29);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 650;
  const g = c.getContext('2d');
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = aniso;
  const page = new Mesh(new PlaneGeometry(0.208, 0.264).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map, roughness: 0.9 }));
  page.position.set(2.43, 0.7707, -3.3);
  const pad = new Group();
  pad.userData.prop = pen.userData.prop = 'pad';
  pad.add(page);
  scene.add(pad, pen);
  const rest = pen.position.clone();
  const aside = new Vector3(2.302, 0.757, -3.27); // where it is put down afterwards, clear of the writing
  let turned = 0;
  const run = { k: 0, up: 0 };
  let strokes = [];
  let drawn = -1;
  let wrote = null;
  const tip = new Vector3();
  function plan() {
    const list = state.incident?.fix ?? ['Nothing is broken yet.'];
    strokes = [];
    let y = 128;
    list.forEach((step, i) => {
      let line = state.incident ? `${i + 1}. ` : '';
      g.font = '400 31px "Permanent Marker"';
      for (const word of step.split(' ')) {
        if (g.measureText(line + word).width > 408) {
          strokes.push([line, 56, y]);
          y += 42;
          line = '    ';
        }
        line += `${word} `;
      }
      strokes.push([line, 56, y]);
      y += 62;
    });
  }
  function draw(k) {
    g.fillStyle = '#f3ecda';
    g.fillRect(0, 0, 512, 650);
    g.fillStyle = '#9db7c955';
    for (let y = 98; y < 640; y += 42) g.fillRect(0, y + 40, 512, 2);
    g.fillStyle = '#c9574a66';
    g.fillRect(40, 0, 2, 650);
    g.font = '400 31px "Permanent Marker"';
    g.fillStyle = '#1b2a4a';
    g.textBaseline = 'alphabetic';
    const total = strokes.reduce((n, [t]) => n + t.length, 0);
    let budget = k * total;
    for (const [text, x, y] of strokes) {
      if (budget <= 0) break;
      const part = text.slice(0, Math.ceil(budget));
      g.fillText(part, x, y);
      const w = g.measureText(part).width;
      tip.set(2.43 + ((x + w) / 512 - 0.5) * 0.208, 0.774, -3.3 + (y / 650 - 0.5) * 0.264);
      budget -= text.length;
    }
    map.needsUpdate = true;
  }
  draw(0);
  return {
    roots: [pad, pen],
    label: () => 'Write down the fix',
    act() {
      if (run.up > 0.01) return;
      plan();
      wrote = state.incident;
      drawn = -1;
      run.k = 0;
      const chars = strokes.reduce((n, [t]) => n + t.length, 0);
      const s = still ? 0 : 1;
      gsap
        .timeline()
        .to(run, { up: 1, duration: 0.35 * s, ease: 'power2.out' })
        .to(run, { k: 1, duration: chars * 0.026 * s, ease: 'none' })
        .to(run, { up: 0, duration: 0.5 * s, ease: 'power3.inOut', onComplete: () => audio.play('tap') });
    },
    frame(time) {
      if (wrote && wrote !== state.incident && run.up < 0.01) {
        // a different failure: that page is torn off
        wrote = null;
        strokes = [];
        run.k = 0;
        drawn = -1;
      }
      if (run.k !== drawn) {
        if (strokes.length && Math.floor(run.k * 90) !== Math.floor(drawn * 90) && run.k < 1) audio.play('scratch');
        draw((drawn = run.k));
      }
      const jig = still ? 0 : run.up * (run.k > 0 && run.k < 1 ? 1 : 0);
      if (run.up > 0.98) turned = 1;
      pen.position.copy(turned ? aside : rest).lerp(tip.clone().add(new Vector3(0.034 + Math.sin(time * 41) * 0.0022 * jig, 0.048 + Math.abs(Math.sin(time * 33)) * 0.003 * jig, 0.03 + Math.cos(time * 37) * 0.003 * jig)), run.up);
      pen.rotation.set(run.up * 0.5, lerp(turned * 0.62, -0.25, run.up), run.up * 0.72);
    },
  };
}

/** The top drawer. There is a duck in it. */
export function createDrawer({ scene, piece, wood, say, still, onOpen }) {
  const root = new Group();
  root.userData.prop = 'drawer';
  const front = piece('drawer', 2.43, 0.6445, -2.875);
  front.position.set(0, 0, 0);
  root.position.set(2.43, 0.6445, -2.875);
  root.add(front);
  const board = new MeshStandardMaterial({ map: wood.map, normalMap: wood.normal, color: 0x7d5a40, roughness: 0.75 });
  const put = (w, h, d, x, y, z) => {
    const m = new Mesh(new RoundedBoxGeometry(w, h, d, 1, 0.002), board);
    m.position.set(x, y, z);
    root.add(m);
  };
  put(0.36, 0.006, 0.34, 0, -0.053, -0.178);
  for (const s of [-1, 1]) put(0.008, 0.088, 0.34, s * 0.176, -0.012, -0.178);
  put(0.36, 0.088, 0.008, 0, -0.012, -0.344);
  scene.add(root);

  const duck = createDuck();
  duck.userData.prop = 'duck';
  scene.add(duck);
  const blob = new Mesh(new CircleGeometry(0.05, 24).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false }));
  blob.visible = false;
  scene.add(blob);

  const slide = spring(120, 15);
  const press = spring(300, 11, 1);
  const spin = spring(60, 7);
  const jump = { k: 0 };
  let out = false; // the duck is on the desk
  let over = false;
  let asked = 0;
  const inside = new Vector3();
  const spot = new Vector3(2.29, 0.751, -2.9);
  const ASK = ['What changed since it last worked?', 'Read me the error. Out loud.', 'Is it the code, or where the code runs?', 'What did you expect to happen?', 'Have you explained it to me yet?'];
  function squeak() {
    press.v = -9;
    spin.v += 3;
    audio.play('duck');
    say('duck', ASK[asked++ % ASK.length], 4200);
  }
  return {
    root,
    duck,
    get open() {
      return slide.to > 0.5;
    },
    label: () => (slide.to > 0.5 ? 'Close the drawer' : 'Open the drawer'),
    duckLabel: () => 'Ask the duck',
    hover: (on) => (over = on),
    act() {
      const open = slide.to < 0.5;
      slide.to = open ? 1 : 0;
      audio.play('drawer');
      onOpen(open);
      if (!open || out) return;
      gsap.delayedCall(still ? 0 : 0.75, () => {
        if (slide.to < 0.5 || out) return;
        out = true;
        audio.play('duck');
        gsap.to(jump, { k: 1, duration: still ? 0 : 0.62, ease: 'none', onComplete: () => ((press.v = -7), squeak()) });
      });
    },
    squeak,
    get duckOut() {
      return out;
    },
    frame(dt) {
      const k = still ? slide.to : Math.max(0, slide.step(dt));
      root.position.z = -2.875 + k * 0.235 + (over && slide.to < 0.5 ? 0.012 : 0);
      inside.set(2.43, 0.6, root.position.z - 0.13);
      duck.position.lerpVectors(inside, spot, smoothstep(jump.k, 0, 1));
      duck.position.y = lerp(inside.y, spot.y, jump.k) + Math.sin(jump.k * Math.PI) * 0.16;
      const s = clamp(still ? 1 : press.step(dt), 0.55, 1.4);
      duck.scale.set(0.085 / Math.sqrt(s), 0.085 * s, 0.085 / Math.sqrt(s));
      duck.rotation.set(-Math.sin(jump.k * Math.PI) * 0.6, 0.35 + (still ? 0 : spin.step(dt)) + jump.k * 0.15, 0);
      duck.visible = out || k > 0.04;
      blob.visible = out;
      blob.position.set(duck.position.x, 0.7525, duck.position.z);
      blob.material.opacity = 0.35 * jump.k;
    },
  };
}

/** The poster hangs from one nail. Somebody wrote on the wall behind it. */
export function createPoster({ scene, piece, extra, still }) {
  const root = piece('poster', 1.35, 1.8, -3.575);
  root.userData.prop = 'poster';
  scene.add(root);
  for (const m of extra) root.attach(m);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 420;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.font = '400 92px "Permanent Marker"';
  g.textAlign = 'center';
  g.translate(256, 160);
  g.rotate(-0.07);
  g.fillText('it was', 0, 0);
  g.font = '400 168px "Permanent Marker"';
  g.fillText('DNS', 0, 150);
  g.fillRect(-150, 176, 300, 9);
  const map = new CanvasTexture(c);
  const note = new Mesh(new PlaneGeometry(0.34, 0.28), new MeshBasicMaterial({ color: new Color('#c9b294'), alphaMap: map, transparent: true, depthWrite: false }));
  note.position.set(1.35, 1.47, -3.5965);
  note.visible = false;
  scene.add(note);
  const swing = spring(26, 1.7);
  let over = false;
  return {
    root,
    label: () => (Math.abs(swing.to) > 0.5 ? 'Straighten the poster' : 'Look behind the poster'),
    hover(on) {
      if (on && !over) swing.v += 0.35;
      over = on;
    },
    act() {
      swing.to = swing.to ? 0 : 1.32;
      audio.play('squeak');
    },
    frame(dt) {
      root.rotation.z = still ? swing.to : swing.step(dt);
      note.visible = Math.abs(root.rotation.z) > 0.08;
    },
  };
}
