# Tombolo

Landing page of an invented workshop that makes relief maps of coasts from stacked wooden sheets.
A portfolio project. The workshop, the coasts and the prices are made up. The geometry is real: the
outlines on the screen are the outlines in the cutting file.

**Live:** https://vovaddk.github.io/tombolo/

![The map from straight above fills the screen, and place names on it are the menu](docs/top.png)

The whole page is one map. From above, its place names are the menu. Scrolling moves the camera over it:
the map tilts, is sawn open, comes apart sheet by sheet and is laid flat on the boards it is cut from.
At the end it is a chart again, and its title block is the order form.

|                                           |                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| ![The sheets lifted apart](docs/lift.png) | ![The title block with scale bar, price and the order form](docs/order.png) |

## What it does

- Four named coasts, and "Another coast", which makes a new one from a number.
- A frame on a small chart chooses the ground. It moves by mouse, by touch and by arrow keys.
- Scale, contour step, sheet thickness, kinds of wood, sea sheets and the smallest piece are set in a legend,
  like the one on a chart. Each symbol is drawn from its value.
  The page always says how many times steeper than the ground the map will be.
- A saw shows what the steps leave out: the wood in section, the real ground as a line above it, and a measure of
  what is missing at the highest point of the cut.
- The cutting file is an SVG in millimetres, with one layer to cut and one to mark.
- Every setting is kept in the address, so a link opens the same map. The form is never put there.
- The order form checks the answers and sends nothing. It says so.

## What is computed, and from what

| Part                | How                                                                                                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Terrain             | Land rises while rivers cut it down: stream power law, solved as in Braun and Willett, _Geomorphology_ 180-181 (2013). Hollows drain by priority flood: Barnes, Lehman and Mulla, _Computers & Geosciences_ 62 (2014). |
| Contours            | Own marching squares. Rings are always closed, and they follow the frame where the ground leaves the map.                                                                                                              |
| Fewer points        | Own simplification that never lets two lines cross, neither in one sheet nor between a sheet and the next.                                                                                                             |
| Packing             | Skyline method on bounding boxes: J. Jylänki, _A Thousand Ways to Pack the Bin_ (2010). Several orders are tried, and the one with the fewest boards wins.                                                             |
| Exaggeration        | Sheet thickness × scale ÷ contour step.                                                                                                                                                                                |
| Weight              | Birch plywood 680 kg/m³ from a Metsä Wood data sheet. White oak 755, black cherry 560 and black walnut 610 from wood-database.com.                                                                                     |
| Laser time          | Speeds for a 60 W machine from Monport's table for birch plywood. Marking speed, travel, piercing and changing boards are assumptions.                                                                                 |
| Advice on steepness | People judge hills to be steeper than they are: Proffitt, Bhalla, Gossweiler and Midgett, _Perceiving geographical slant_ (1995). The limits between the five pieces of advice are my own.                             |
| Money               | Invented. All rates are in [`src/core/rates.ts`](src/core/rates.ts).                                                                                                                                                   |

## How the picture works

- One WebGL scene for the whole page, on a canvas fixed behind the text. Page scroll is ordinary browser
  scroll; the picture only follows it.
- The stack is one mesh. The vertex shader lifts, slides and lays the sheets flat, so moving them costs no
  new geometry.
- It draws only when something changes, at no more than two pixels per CSS pixel.
- The default map is 18,400 to 20,000 triangles in 4 to 11 draw calls, depending on the place, shadows
  included. A browser test holds every place under 600,000 triangles and 40 calls for a much larger stack.
- Terrain, contours and packing run in a worker. A newer choice cancels the older one.
- Place names are set by the script: away from each other, on one sheet where possible, and along the shore
  where the shore is smooth enough. Dark or light letters are chosen by contrast with the wood below.

Without WebGL every place is drawn as a still picture from the same outlines. Without JavaScript the page
shows two drawings made by `npm run poster` and the text. With reduced motion the map cuts from place to
place.

## Size

JavaScript, gzipped: 19 kB at the start and 9 kB in the worker, then 147 kB for the model, loaded after the first
paint. No request leaves the site. Fonts are served from it.

## Run it

Node 22.18 or newer.

```sh
npm ci --ignore-scripts
npm run dev
```

```sh
npm test                 # unit tests
npx playwright install chromium
npm run build            # types and the site in dist/
npm run test:e2e         # browser tests on the built site
npm run lint
```

## Tested

- 183 unit tests: terrain, contours, simplification, packing, plan, cutting file, prices, address, the
  places of names and their contrast, the camera.
- 33 browser tests in Chromium, as a desktop and as a phone: menu, coasts, address, frame, saw, sheets,
  download, form, keyboard, reduced motion, no WebGL, no JavaScript, widths from 320 to 1440 px, and axe in
  every place.

## Not tested

- Firefox and Safari, a real phone, and a real screen reader.
- A real laser. The file opens as SVG with the right size, but nobody has cut a map from it.
- Speed on a slow graphics card. The tests draw on the processor.

## Limits

- Packing works with rectangles, so a thin curved piece wastes much of its board.
- A contour map cannot show an overhang or a sea arch.
- Solid wood is assumed to cut as fast as birch plywood.

## Licences

Code: [MIT](LICENSE). Fonts: Rozha One and Hanken Grotesk, both under the SIL Open Font License 1.1.
Libraries: Three.js (MIT) and earcut (ISC).
