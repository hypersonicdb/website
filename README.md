# Webpage

Astro + React site with an animated hypergraph (three.js).

## Requirements

Node.js 22.24.0 (see `.nvmrc`). Older versions are rejected by Astro.

```bash
nvm install   # once, installs the version from .nvmrc
nvm use       # in every new terminal
npm install   # once, and after dependency changes
```

## Development server

```bash
npm run dev
```

Open http://localhost:4321. Changes in `src/` reload automatically. If the port is
taken, Astro picks another one and prints the address.

Stop it with `Ctrl+C`. If it is running in the background:

```bash
npx astro dev status
npx astro dev logs
npx astro dev stop
```

## Production build

```bash
npm run build     # output in dist/
npm run preview   # serve the build locally
```

## Animation

Settings (colors, dot size, speed and so on) are props of `<HypergraphHalftone />`
in `src/pages/index.astro`. The section height is set by `.hero` in the same file.
