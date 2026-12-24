# Bundled extensions

Third-party hydra extensions served by the editor. Files are copied unmodified from
upstream by `scripts/vendor-extensions.sh`; each folder's `SOURCE` names the exact
commit and its `LICENSE` is the upstream license.

| folder | upstream | author | license |
| --- | --- | --- | --- |
| `hyper-hydra/` | https://github.com/geikha/hyper-hydra | geikha | GPL-3.0 |
| `extra-shaders/` | https://gitlab.com/metagrowing/extra-shaders-for-hydra | Thomas Jourdan | AGPL-3.0 |

`picture-shaders/` is not vendored: it holds shaders written for this editor from
reference pictures, see its README.

`effects/` is not vendored: it holds interactive effects written for this editor,
such as `hydra-ink.js` (drag to push the colours around like ink on water) and
`hydra-song.js` (follow a song playing in Spotify, run functions when it starts, show
its synced lyrics).

`p5-forms/` is not vendored either: p5.js drawing functions written for this editor,
such as `radiolaria.js` (growing Haeckel radiolarians) and `snowflake.js` (snow
crystals after Wilson Bentley) and `proof-spine.js` (a glowing proof tree), used in hydra through
`s0.init({ src: p5.canvas })`.

`curves/` is not vendored either: simple geometric curves that keep evolving,
such as `harmonograph.js` (damped pendulums that drift between swings, drawn on a
canvas used as `s0`) and `lib-superformula.js` (Gielis' superformula as the
`superformula()` and `superbloom()` sources).

`materials/` is not vendored either: base layers that look like stuff (`sand()`,
`satin()`, `lichen()`, `lacquer()`, `pebbles()`...) and finishes to chain on any
source (`.grit()`, `.linger()`, `.dye()`).

Do not edit the vendored files here; fix things upstream and re-run
`npm run vendor-extensions`. Which function names load which file is defined in
`src/extensions/registry.js`.

The community extension catalog (`../hydra-extensions/`) and the editor translations
(`../l10n/`) are copied the same way from https://github.com/hydra-synth/hydra-extensions
and https://github.com/hydra-synth/l10n.
