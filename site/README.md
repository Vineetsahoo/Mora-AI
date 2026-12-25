# Mora AI: the 3D story site

One night at 03:12, told by scrolling. A deploy breaks; the camera follows it through the log, the marble
machine, the clue wall, the three readers and the clock, and ends over the city.

```bash
cd site
npm install
npm run dev      # http://localhost:5174
npm run build    # static files in site/dist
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

How long a scene lasts is the `--len` value on its section in `index.html`.

On Vercel, set the root directory to `site`.
