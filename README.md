# Gabian 🐦

**You are a seagull in Marseille. Lunch belongs to whoever takes it.**

[![Gabian](docs/cover.jpg)](https://benjamin-bellantonio.com/gabian/)

### [▶ Play it in your browser](https://benjamin-bellantonio.com/gabian/)

Videos: [the trailer](https://benjamin-bellantonio.com/gabian/media/trailer.mp4) (25 s, sound on) and [just flying](https://benjamin-bellantonio.com/gabian/media/flying.mp4) (10 s)

A *gabian* is what people in Marseille call their seagulls. This one flies over the real, laser-scanned Vieux-Port at sunset, steals pizza, repaints cars, ruins blouses and owes the Bonne Mère an apology.

| | |
|---|---|
| ![Between the masts](docs/masts.jpg) | ![Along the quay](docs/quay.jpg) |
| ![Pardon, Bonne Mère](docs/bonne-mere.jpg) | ![The sardine that blocked the port](docs/sardine.jpg) |

## Fully vibecoded, for fun

This is a pet project. All of the code was written by AI ([Claude Code](https://claude.com/claude-code)) from chat messages such as "it's too fun, make it more gangsta" and "it shit on the bonne mère? haha". Nobody typed the shaders by hand. Expect odd corners, and please don't take it as a reference for anything.

## Controls

| Key | |
|---|---|
| `A` `D`, mouse | turn, look |
| `W` | faster |
| `S` | brake, hold to land |
| `Space` | climb, take off |
| `Shift` | dive |
| `F` or click | poop |
| `E` | cry |
| `P` / `M` / `N` | pause / sound / music |

Swoop low over a terrace and the beak does the rest. A round lasts three minutes; "Just explore" has no clock.

It wants a desktop computer with a decent graphics card and downloads a lot of city, so the first load takes a while. It has only been tested in Chrome on a Mac.

## Run it yourself

```bash
npm install
npm run dev      # http://127.0.0.1:5188
npm run build
```

Plain JavaScript, [three.js](https://threejs.org) and hand-made (well, AI-made) shaders, built with Vite. `tools/` holds the scripts that turned the open data into the game's files.

## Credits

- City: IGN LiDAR HD, BD ORTHO and BD TOPO (Licence Ouverte 2.0), © OpenStreetMap contributors (ODbL)
- House fronts: [Panoramax](https://panoramax.fr) street pictures (Licence Ouverte 2.0)
- Cars: models by razor24, attix84work, Comrade1280, Anserkon and others (CC BY 4.0), modified; the full list with links is in [public/vehicles/CREDITS.txt](public/vehicles/CREDITS.txt)
- Everything else (people, textures, food, sounds, fonts): see the `CREDITS.txt` in each folder of [public](public)

Not connected to any shop, brand or church that appears in it. The people are not real. The seagulls are.
