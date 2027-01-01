# Mora AI: the 3D story site

One night at 03:12, told by scrolling. A deploy breaks; the camera follows it through the log, the marble
machine, the clue wall, the three readers and the clock, and ends over the city.

```bash
cd site
npm install
npm run dev      # http://localhost:5174
npm run build    # static files in site/dist
npm test         # the traffic simulation: no collisions, nobody runs a red light
```

It is a static page. The log matching runs in the browser and it does not call the Express API.

| File | Scene |
| --- | --- |
| `src/main.js` | Scroll, text, controls |
| `src/world/world.js` | Camera shots and the order of the scenes |
| `src/world/room.js` | The room, lighting, post-processing and quality levels |
| `src/world/log-tunnel.js` | Inside the log |
| `src/world/machine.js` | The marble machine |
| `src/world/board.js` | The clue wall |
| `src/world/minds.js` | Bedrock Nova, Ollama and the local rules |
| `src/world/clockwork.js` | Inside the clock: approval |
| `src/world/city.js` | The city: morning, or still 03:12 |

Shared by every scene:

| File | What it does |
| --- | --- |
| `src/world/grade.js` | Colour grade per scene (slope, offset, power, split tone, halation), depth of field, grain |
| `src/world/surface.js` | Worn brass and steel, turned clock wheels, Fresnel glass |
| `src/world/wind.js` | One gust for the plant, notes, trees, leaves and paper plane |
| `src/world/pane.js` | Rain on the window: drops that bend the view, breath you can wipe |
| `src/world/traffic.js` | Cars that follow each other (Intelligent Driver Model) and obey the lights |
| `tools/make-cork.py` | Draws the cork texture |

The props (`src/world/props/`): `cut.js` takes objects out of the baked room model, `robot.js` is Mora, `books.js` the
runbooks (printed from the rules in `src/incidents.js`), `desk.js` the mug, headphones, notepad, drawer and poster,
`duck.js` the duck, `toss.js` the paper and the bin, `terminal.js` the monitor. `index.js` ties them together.

To make something touchable in the room, add it to `SPOTS` in `world.js` and handle its id in `act`. The other scenes
each have their own `pick`, `hover`, `act` and `drag`. With reduced motion on, nothing moves by itself.

How long a scene lasts is the `--len` value on its section in `index.html`.

On Vercel, set the root directory to `site`.
