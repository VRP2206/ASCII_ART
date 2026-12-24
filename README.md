# ASCII art

Fullscreen, animated ASCII art for the browser. Every frame is a grid of printable ASCII characters.

- `/christmas`: a tree on a snowy night, with "Merry Christmas" written in light behind it. Move the pointer to push the snow; click, tap or press space to change the lights.

`/` redirects to `/christmas` (see `vercel.json`).

## Run it

No build step, no dependencies:

    npx serve public

## Add a piece

1. Copy `public/christmas/` to `public/<name>/`, which becomes `/<name>`.
2. Write `scene.js`. It exports `layout(g)`, called on load and resize, and `draw(g, t, dt, pointer)`, called each frame. `public/lib/ascii.js` handles the grid, glyphs, glow and input.
3. To write other words, add the letters you need to `lettering.js`. Each one is a few pen strokes.

## Deploy

Import the repo in Vercel (settings come from `vercel.json`), then add `ascii.vrp.dev` under Settings > Domains and create the DNS record Vercel shows.
