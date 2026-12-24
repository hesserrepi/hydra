// Materials: base layers that look like stuff, after Hesse's own sketches. They
// live in public/extensions/materials/materials.js (its header comment documents
// them) and are listed here so the autoloader and the extensions window know them.
//
// The url points at the fork on jsDelivr so a `+`-added loadScript line also
// works in other hydra editors; here extensionsForURL maps it to the local copy.

const DIR = 'materials'
export const MATERIALS_CDN = `https://cdn.jsdelivr.net/gh/hesserrepi/hydra@main/public/extensions/${DIR}/`

export const materials = [{
  id: `${DIR}/materials`,
  collection: DIR,
  name: 'materials',
  author: 'hesserrepi',
  file: `${DIR}/materials.js`,
  url: `${MATERIALS_CDN}materials.js`,
  documentation: `https://github.com/hesserrepi/hydra/blob/main/public/extensions/${DIR}/materials.js`,
  thumbnail: `extensions/${DIR}/thumbnails/materials.png`,
  autoload: true,
  requires: ['picture-shaders/lissajous'], // neon() draws with lissajous()
  description: 'Base layers that look like stuff: sand, satin, lichen, lacquer, pebbles, neon, paint, tilt. Plus finishes for any source: grit (grains and cells), linger (wet trails), dye (drifting colours). sand, lichen and lacquer run in o3, o2 and o1 by themselves.',
  provides: {
    globals: ['sand', 'satin', 'lichen', 'lacquer', 'pebbles', 'neon', 'paint', 'tilt', 'tilt_c'],
    methods: ['grit', 'linger', 'dye']
  },
  // one line per function, for the editor hints
  notes: {
    sand: 'Coloured dust that settles in mirrored drifts. grain: low = coarse, high = fine. Runs in its own output (o3).',
    satin: 'A sheet of cloth hanging in slow folds. sheen: 0 = matte, 1 = shiny. hue: 0-1 round the colour wheel.',
    lichen: 'Crusts of overlapping round cells, like lichen or poured acrylic. cells: low = big blisters. Runs in its own output (o2).',
    lacquer: 'Glaze that slowly changes colour, with bright seams running through it. Runs in its own output (o1).',
    pebbles: 'Smooth stones lit from one side, with transparent gaps: sand().layer(pebbles()).',
    neon: 'One bright wire bending through Lissajous figures; b and c are lists of frequencies.',
    paint: 'A soft brush shape that leaves itself behind. Send it to the buffer it reads: paint(4, 5, o1).out(o1)',
    tilt: 'osc() that jumps with the bass (a.fft[0]).',
    tilt_c: 'Same as tilt().',
    grit: 'Scatter the image like grains (small amount) or cells (big amount).',
    linger: 'Blend with a buffer several times over, for slow wet trails.',
    dye: 'The drifting blue, violet and magenta colours of the sketches.'
  },
  examples: [`lichen()
  .layer(osc(20, 0.05, 1).mask(shape(4, 0.4, 0.01)))
  .out()`, `satin(4, 0.8, 0.95)
  .modulate(sand(), 0.05)
  .out()`, `pebbles(6, 4)
  .mult(lichen(40).saturate(1.4).brightness(0.2))
  .out()`, `osc(6, 0.05, 1)
  .dye()
  .grit(24, 0.15, 0.3)
  .linger(o0)
  .out()`]
}]
