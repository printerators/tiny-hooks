# Tiny Hooks

Make small 3D-printable hooks to stick on a wall or a cabinet door with double-sided tape or glue, for keys, cables
and small tools. Set the peg's diameter and length and the plate's size, watch the 3D preview, and download the STL. Everything runs in the
browser: the hook is written in Swift with [Cadova](https://cadova.org) and compiled to WebAssembly, so there is no
server and nothing is uploaded.

The hook is a flat plate with a round peg leaning back 15°. The standard one is a 5 mm peg, 10 mm long, on a
20 × 10 × 2 mm plate. The plate is never made smaller than the peg plus 1 mm on each side. It prints as it is, plate
down, without supports.

## Layout

| Path | What it is |
|---|---|
| `Web/index.html` | The page: 3D preview and the sliders, which come from the model's own parameters |
| `Web/apps.js` | The Printerators header and generators menu, the same file in every generator's repo |
| `Sources/TinyHook` | The hook model (Cadova, Swift) |
| `Sources/Customizer` | Exposes the model and its settings to the page |
| `Scripts/build-site.sh` | Builds the static site into `Site/` |
| `Scripts/finish-site.sh` | Adds our page to a built customizer (run by `build-site.sh` and the publish workflow) |
| `.github/workflows/publish.yml` | Builds, tests and publishes the site to GitHub Pages on every push to `main` |

## Build and run

The model is compiled to WebAssembly, which needs the Swift 6.4.0 toolchain from swift.org (the Swift that comes with
Xcode cannot do it).

```
./Scripts/build-site.sh
python3 -m http.server --directory Site 8050
```

Then open http://localhost:8050.

## Test

```
swift test      # the hook model
npm install     # once, for the page tests
npm test        # the page in a simulated browser, with the real model (needs the built site)
```

## Licence

MIT, see `LICENSE`.
