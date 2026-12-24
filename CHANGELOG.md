# Changelog
# [Unreleased]
## Added
- materials: base layers after Hesse's own sketches, `sand()`, `satin()`, `lichen()`, `lacquer()`, `pebbles()`, `neon()`, `paint()`, `tilt()`, and the finishes `.grit()`, `.linger()`, `.dye()` (examples in `sketches/examples/materials`)
- the dev server always listens on http://127.0.0.1:5173 (also for `npm run live`) and stops with an error if 5173 is taken, so the Spotify login can always return
- the project's open-licensed font kit in `public/fonts/` (`fonts/hydra-fonts.js` loader, `fonts/fonts.css`)
- `uboa()`: plays `vids/uboa.mp4` on s0 only while Uboa - The Origin of My Depression plays on the connected Spotify account, looping, with its synced lyrics centred in Newsreader as translucent, softly glowing light over the untouched video; lyrics style `glow` / `glowSize`, kept at the song's position; `song.video(match, url, options)` does the same for any song and video. `npm run dev` serves the repo's `vids/` folder (not committed)
- `radiolaria.swarm()`: spawns a radiolarian at a random free position on each audio peak, with a lifecycle and JSON parameter presets (examples 17-18)
- bundled [hyper-hydra](https://github.com/geikha/hyper-hydra) and [extra-shaders-for-hydra](https://gitlab.com/metagrowing/extra-shaders-for-hydra) extensions, which load automatically the first time a sketch uses one of their functions
- `hyper-hydra` and `extra shaders` tabs in the extensions window
- `loadScript` calls to these extensions' usual URLs use the bundled copies
- `npm run live`: watches `sketches/` (or given files) and runs a sketch file whenever it is saved, from any editor
- VS Code extension in `editors/vscode`: run line / block / file with the web editor's keys, autocomplete for hydra, hyper-hydra and extra shaders, errors shown in the code
- dev server endpoint `POST /__hydra/eval` (local requests only) used by the VS Code extension
- `npm run types` generates `editors/vscode/types/hydra.d.ts`
- p5.js is bundled (1.11) instead of loaded from a CDN; `new P5()` replaces the previous p5 canvas unless `{ keep: true }`
- p5 + hydra example sketches in `sketches/examples/p5`, also offered by the VS Code extension's `Insert example`
- p5 autocomplete through `@types/p5`
- `picture shaders` collection in `public/extensions/picture-shaders/` for shaders made from reference pictures, with its own extensions tab
- `moebius()`, `moebiusColor()` and `.engrave()` picture shaders, after Escher's Möbius Strip I
- `lissajous()` and `lissajousTable()` picture shaders, after a table of Lissajous figures
- `chladni()` and `chladniTable()` picture shaders, after Chladni's sound figures
- `radiolaria()`: growing radiolarian skeletons after Haeckel's Stephoidea plate, drawn with p5 (forms ring, cage, lattice, bush, star and basket), with `radiolaria.plate()` and five p5 + hydra examples; loads automatically and has autocomplete
- `snowflake()`: snow crystals grown by a vapour-diffusion simulation after Wilson Bentley's photomicrographs (habits plate, sectored, broad, stellar, dendrite, fern, feather, needle, thick, or a random life story), with weather that can change while they grow, `snowflake.plate()`, `snowflake.snowfall()` and five p5 + hydra examples; loads automatically and has autocomplete
- `proofSpine()`: a glowing proof tree drawn with p5 (jagged trunk, haloed branches, lemma names on leader lines, dust; `text: false` hides all names) in any colour, in seven shapes (spine, fan, river, spiral, ring, star, harmonograph, or your own path) and five animations (grow, lightning, search, assemble, sway) that can follow audio (`audio`, `audioTo`: speed, progress, sway, glow, strike), with seven p5 + hydra examples and a playground page at `/playgrounds/proof-spine.html` (every mode and shape, microphone, test beat or audio file); loads automatically and has autocomplete
- parameter hints show every default of a function on one line, e.g. `thresh(threshold = 0.5, tolerance = 0.04)`
- parameter names and defaults for about 160 hyper-hydra functions (arithmetics, blend, colorspaces, convolutions, fractals, gradientmap, swizzle), read from their definitions by `npm run types`; `add(0.5)`-style and `mod(texture)`-style calls show as two overloads
- `ink()`: click and drag on the canvas to push the colours around like ink on water, in `push`, `fluid` or `comb` (marbling) mode; loads automatically and has autocomplete
- `song`: keeps a sketch in time with a song playing in Spotify (`song.connect()`, `song.time`), runs a function when a song starts even if you join late (`song.on()`, `song.cue()`, `song.sync()`, `song.nudge()`), and shows the synced lyrics from a local `.lrc` file or lrclib.net as a hydra source (`song.lyrics.init(s1)`); loads automatically and has autocomplete
- `curves` collection with its own extensions tab: `harmonograph()` (damped pendulums drawn on a canvas used as `s0`, restarting with drifted frequencies so the drawing keeps evolving, with an optional custom pen path) and the `superformula()` and `superbloom()` sources (Gielis' superformula, still or morphing on its own with echo layers); they load automatically, have autocomplete and four examples in `sketches/examples/curves`
- the editor works offline: hydra-synth, the Chivo font, the translations, the extension catalog and the libraries `hydra-debug` loads are served locally instead of from CDNs
- bundled example gif and image for the hydra-gif and hydra-src examples
- VS Code: `shift+tab` on an empty line of a sketch opens a list of every source (hydra, extra and picture shaders, curves, p5 forms) and inserts the picked one with its defaults (`Hydra: Insert source`)

## Changed
- hydra-synth is now the version installed by npm (1.4.0) instead of the latest one on jsdelivr
- the favicon is a local svg

# [1.5.3] - 2023 - 02 - 19
- fixed error reporting
- removed devtools
  
# [1.5.2] - 2023 - 02 - 10
- updated upload text, removed default

# [1.5.1] - 2023 - 07 - 19
## Added
- extension loader

## Changed
- refactored some event names
- separated stores by functionality

# [1.5.0] - 2023 - 07 - 14
- switch to ES6 syntax
- working with vite bundler. KNOWN BUG/CHANGE: editor now requires `const n = 4` instead of `n=4` this breaks some examples

## Fixed
- global eval working again when switched to `window.eval` instead of `eval`

# [1.4.3] - 2024 - 02-09
## Changed
- updated text for uploading to gallery
  
# [1.4.1] - 2023 - 07-13
## Added
- showCode=false url parameter working again
  
# [1.4.1] - 2023 - 07-05
## Added
- id `hydra-canvas` to hydra canvas element
- exposed running hydra instance as `hydraSynth`
  
# [1.4.0] - 2023 - 07-35
### - this repo now only contains the frontend code for hydra web editor. for backend code, see: https://github.com/hydra-synth/hydra-server

## Added
- Chinese translation
  
## [1.4.0] - 2023 - 06-08
- refactored and streamlined webRTC signalling server
- use socketIds for signalling rather than client-generated Ids
- webrtc working locally without using certificates -- should make it easier to develop locally

## [1.3.11] - 2023-06-05
## Changed
- removed https and certificate-loading code; ideally this should be handled by the nginx server

## [1.3.10] - 2023-06-04
- disabled all gallery-related code, hopefully will help editor crashing

## [1.3.9] - 2023-05-30
### Added
- documentation for self-generating certificates
  
### Fixed
- import/export resolution
  
## [1.3.8] - 2022-06-11
### Added
- Indonesian and Brazillian portuguese translation

### Fixes
- layout wrapping with lots of languages

## [1.3.7] - 2022-05-23
### Added
- Arabic translation
- rtl text for arabic

### Changed
- relative URLS for submodules
- filtered @ symbol from twitter uploads

## [1.3.6] - 2022-04-27
### Fixed
- re-added cc licensing info to example sketches

### Added
- spanish translation

## [1.3.5] - 2022-04-14
### Added
- url parameters for updating translation: l10n-url and l10n-lang

## [1.3.4] - 2022-04-11
### Fixed
- fixed audio canvas showing
- patch bay working

## [1.3.3] - 2022-04-07
- fixed share screen

## [1.3.2] - 2022-03-21
### Added 
- japanese translation

## [1.3.1] - 2022-03-05
### Added 
- path to hydra garden
- internationalization of info window and toolbar
- header for selecting language

## [1.3.0] - 2022-02-11
### Changed
- large refactor to use choo + modules

## [1.2.15] - 2022-02-09
### Added
- added api and docs as submodules in folder /frontend
- server enpoint for '/api' and '/docs' referring to function documentation
- added instructions for cloning submodules

### Changed
- subfolders for different frontend endpoints in 'frontend'
- removed unused 'backend/app' files
- less unnecessary server logging

## [1.2.14] - 2022-01-25
### Changed
- Editor easier to scroll
- saving screenshot also saves code
- separate keymaps file
- updated hydra-synth

### Fixed
- `show-code=false` in URL correctly hides all elements 
- async no longer added to gallery sketches

## [1.2.14] - 2022-01-09
### Changed
- restructured repo to contain frontend and backend subfolders
- removed extraneous/unused files

## [1.2.13] - 2021-12-19
### Changed
- removed all keymaps based on arrow keys

## [1.2.12] - 2021-12-13
- bundle size optimizations: removed prettier and added js-beautify
- loaded p5js separately

## [1.2.11] - 2021-12-13
### Changed
- switched keymaps: ctrl+left and right arrow uses default editor behavior, ctrl+shift + arrow keys cycle between previous sketches
- removed old forum link

## [1.2.10] - 2021-10-28
### Fixed 
- code with trailing comments now evaluates
- error loggin in on-screen console now shows up

## [1.2.9] - 2021-10-26
### Added 
- Added load script function
- added README examples of loading script

### Changed
- updated prettier formatting

### Changed
- updated screen capture info in readme

## [1.2.8] - 2021-10-26
### Changed
- updated to latest version of hydra synth
- removed extra log statements

## [1.2.7] - 2021-02-28
### Changed
 - Updated p5.js

## [1.2.6] - 2021-02-28
### Changed
 - Saved Mutator updates into URL state
 
## [1.2.5] - 2021-02-13
### Changed
 - Updated Mutator by Jamie Fenton

## [1.2.4] - 2020-04-27
### Fixed
 - Initial example loading
 - pb.setStream()

## [1.2.3] - 2020-04-26
### Added
 - Added new examples

### Changed
 - does not load code to url when found in database

## [1.2.2] - 2020-04-26
### Changed
 - checks whether is ios in order to specify precision value
 - resolution independent of browser zoom level
 - code not repeated at bottom

## [1.2.1] - 2020-04-14
### Added
 - Changelog
 - Run button
 - Code reloaded on url change
 - Code is saved on Ctrl+shift+enter
 - Code flash for Ctrl+shift+enter
