// npm run types
// Writes TypeScript declarations for hydra, hyper-hydra and extra shaders so that
// editors with a JavaScript language server (VS Code, Zed, Sublime LSP, neovim...)
// offer autocomplete, hover docs and parameter hints in sketch files:
//   editors/vscode/types/hydra.d.ts        (used by sketches/jsconfig.json and the VS Code extension)
//   editors/vscode/data/extensions.json    (extension list and examples for the VS Code extension)
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
// as a data: URL so Node doesn't need "type": "module"; relative imports are inlined the same way
const dataURL = (p) => 'data:text/javascript;base64,' + Buffer.from(read(p).replace(
  /(\bfrom\s+['"])(\.\.?\/[^'"]+)(['"])/g,
  (m, before, rel, after) => before + dataURL(path.join(path.dirname(p), rel)) + after
)).toString('base64')
const importSource = (p) => import(dataURL(p))

const glslFunctions = (await importSource('node_modules/hydra-synth/src/glsl/glsl-functions.js')).default()
const { extensions, collections } = await importSource('src/extensions/registry.js')

// extra shaders, picture shaders and the curves' lib-*.js files are plain setFunction() calls: run them against a stub to read their definitions
const shaderDefs = new Map() // name -> { def, ext }
const isShaderFile = (e) => e.collection === 'extra-shaders' || e.collection === 'picture-shaders' ||
  (e.collection === 'curves' && /\/lib-[^/]+\.js$/.test(e.file))
for (const ext of extensions.filter(isShaderFile)) {
  const defs = []
  vm.runInNewContext(read(`public/extensions/${ext.file}`), { setFunction: (def) => defs.push(def), window: {}, console })
  defs.forEach((def) => { if (!shaderDefs.has(def.name)) shaderDefs.set(def.name, { def, ext }) })
}

const isTexture = (input) => input.type === 'sampler2D' || input.type === 'vec4'
const paramType = (input) => (isTexture(input) ? 'HydraTexture' : input.type === 'float' ? 'HydraParam' : 'any')
const fmt = (v) => (typeof v === 'number' ? String(+v.toFixed(6)) : JSON.stringify(v))

function params(def) {
  const inputs = [...def.inputs]
  const list = []
  if (def.type === 'combine' || def.type === 'combineCoord') list.push({ name: 'texture', type: 'HydraTexture', optional: false })
  inputs.forEach((input) => list.push({
    name: input.name.replace(/^_/, ''),
    type: paramType(input),
    optional: !isTexture(input) || input.default != null,
    default: input.default
  }))
  return list
}

function doc(lines) {
  const body = lines.filter((l) => l !== undefined && l !== null)
  if (body.length === 0) return ''
  return `  /**\n${body.map((l) => (l ? `   * ${l}` : '   *')).join('\n')}\n   */\n`
}

function shaderDoc(def, origin) {
  const kind = {
    src: 'source', coord: 'coordinate transform', color: 'color transform',
    combine: 'blends in another texture', combineCoord: 'modulates coordinates with another texture'
  }[def.type] || def.type
  // first line shows every default at once: VS Code puts it right under the signature in parameter hints
  const hasDefault = (p) => p.default !== undefined && p.default !== null && p.type !== 'HydraTexture'
  const call = params(def).map((p) => (hasDefault(p) ? `${p.name} = ${fmt(p.default)}` : p.name)).join(', ')
  return [
    `\`${def.name}(${call})\``,
    '',
    `${kind}${origin ? ` (${origin})` : ''}`,
    ...params(def).filter(hasDefault).map((p) => `@param ${p.name} default ${fmt(p.default)}`)
  ]
}

const signature = (def) => params(def).map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`).join(', ')

const extOrigin = (ext) => {
  const collection = collections.find((c) => c.id === ext.collection)
  return `${collection.name}/${ext.id.split('/')[1]}, loaded automatically`
}
const extDoc = (ext) => [ext.description, `From ${extOrigin(ext)}.`, `@see ${ext.documentation}`]

// sources (osc(), noise()...) and chained methods
const globalsOut = []
const methodsOut = []
const seenGlobals = new Set()
const seenMethods = new Set(['out'])

for (const def of glslFunctions) {
  if (def.type === 'src') {
    seenGlobals.add(def.name)
    globalsOut.push(doc(shaderDoc(def)).replace(/^ {2}/gm, '') + `declare function ${def.name}(${signature(def)}): HydraSource`)
  } else {
    seenMethods.add(def.name)
    methodsOut.push(doc(shaderDoc(def)) + `  ${def.name}(${signature(def)}): HydraSource`)
  }
}

for (const [name, { def, ext }] of shaderDefs) {
  const lines = [...shaderDoc(def, extOrigin(ext)), `@see ${ext.documentation}`]
  if (def.type === 'src') {
    if (seenGlobals.has(name)) continue
    seenGlobals.add(name)
    globalsOut.push(doc(lines).replace(/^ {2}/gm, '') + `declare function ${name}(${signature(def)}): HydraSource`)
  } else {
    if (seenMethods.has(name)) continue
    seenMethods.add(name)
    methodsOut.push(doc(lines) + `  ${name}(${signature(def)}): HydraSource`)
  }
}

// hyper-hydra: names come from the registry. Most of its functions are setFunction() calls too:
// run each file against a permissive stub of hydra to read their parameters and defaults.
// Functions it builds some other way keep a loose (...args) signature.
function hyperDefinitions(file) {
  const defs = new Map()
  const setFunction = (def) => { if (def?.name && !defs.has(def.name)) defs.set(def.name, def) }
  const stub = new Proxy(function () {}, {
    get: (t, k) => (k === 'setFunction' ? setFunction : k === Symbol.toPrimitive ? () => 0
      : k === Symbol.iterator ? [][Symbol.iterator] : k === 'then' ? undefined : k === 'length' ? 0 : stub),
    apply: () => stub,
    construct: () => stub,
    set: () => true
  })
  const synth = new Proxy({ setFunction }, { get: (t, k) => (k in t ? t[k] : stub) })
  const context = vm.createContext({
    hydraSynth: { synth, regl: stub, sandbox: { makeGlobal: true }, o: [stub, stub, stub, stub], s: [stub, stub, stub, stub] },
    location: { href: '' }, console: { log () {}, warn () {}, error () {} }, document: stub, navigator: stub,
    setTimeout () {}, setInterval () {}, requestAnimationFrame () {}, width: 1280, height: 720
  })
  for (const name of ['o0', 'o1', 'o2', 'o3', 's0', 's1', 's2', 's3', 'src', 'osc', 'noise', 'solid', 'loadScript']) context[name] = stub
  context.window = context.global = context.globalThis = context
  try { vm.runInContext(read(`public/extensions/${file}`), context, { timeout: 2000 }) } catch (e) { /* keep what was defined before the stub ran out */ }
  return defs
}
// hyper-hydra/arithmetics wraps two definitions in one function: add(0.5) uses _add_single, add(texture, amount) uses _add
function hyperSignatures(name, defs, lines, declare) {
  const own = defs.get(name) || defs.get('_' + name)
  const single = defs.get('_' + name + '_single')
  if (!own) return null
  const one = (def) => doc(lines({ ...def, name })) + `${declare}${name}(${signature(def)}): HydraSource`
  if (!single) return one(own)
  const value = { ...single, inputs: single.inputs.map((i) => ({ ...i, name: 'value' })) }
  return one(value) + '\n' + one({ ...own, type: 'combine' })
}
const hyperDefs = new Map()
for (const ext of extensions.filter((e) => e.collection === 'hyper-hydra' && e.autoload)) {
  for (const [name, def] of hyperDefinitions(ext.file)) if (!hyperDefs.has(name)) hyperDefs.set(name, def)
}

const sourceGlobals = new Set(['arithmetics', 'convolutions', 'src', 'vec4', 'text'])
const propertyMethods = new Set(['rgb', 'cmyk', 'hsv', 'hsl', 'yuv', 'yiq']) // colorspaces: s.hsv.hOffsetFrom(...)
const arraysOut = []
const arrayStaticsOut = []
const outputMembers = []
const sourceMembers = []
const mouseMembers = []
const seenArrays = new Set(['fast', 'smooth', 'ease', 'offset', 'fit'])
const seenMembers = new Set()
const noSignature = new Set(['canvas', 'hydraText', 'hydraTap', 'hydraWrap', 'hydraPip', 'hydraPictureInPicture', 'hydraColorspaces', 'oS'])

for (const ext of extensions.filter((e) => e.collection === 'hyper-hydra' && e.autoload)) {
  const { globals = [], methods = [], arrays = [], members = {} } = ext.provides
  const lines = extDoc(ext)
  const short = ext.id.split('/')[1]
  for (const name of globals) {
    if (seenGlobals.has(name)) continue
    seenGlobals.add(name)
    if (propertyMethods.has(name) || noSignature.has(name)) {
      globalsOut.push(doc(lines).replace(/^ {2}/gm, '') + `declare var ${name}: any`)
    } else {
      const returns = sourceGlobals.has(short) ? 'HydraSource' : 'any'
      const typed = hyperSignatures(name, hyperDefs, (def) => [...shaderDoc(def, extOrigin(ext)), `@see ${ext.documentation}`], 'declare function ')
      globalsOut.push(typed ? typed.replace(/^ {2}/gm, '') : doc(lines).replace(/^ {2}/gm, '') + `declare function ${name}(...args: HydraArg[]): ${returns}`)
    }
  }
  for (const name of methods) {
    if (seenMethods.has(name)) continue
    seenMethods.add(name)
    if (propertyMethods.has(name)) methodsOut.push(doc(lines) + `  ${name}: any`)
    else if (short === 'blend' && !hyperDefs.has(name)) methodsOut.push(doc(lines) + `  ${name}(texture?: HydraTexture, amount?: HydraParam): HydraSource`)
    else if (short === 'swizzle') methodsOut.push(`  /** Swizzle channels, from hyper-hydra/swizzle. @see ${ext.documentation} */\n  ${name}(): HydraSource`)
    else {
      const typed = hyperSignatures(name, hyperDefs, (def) => [...shaderDoc(def, extOrigin(ext)), `@see ${ext.documentation}`], '  ')
      methodsOut.push(typed || doc(lines) + `  ${name}(...args: HydraArg[]): HydraSource`)
    }
  }
  for (const name of arrays) {
    if (seenArrays.has(name)) continue
    seenArrays.add(name)
    arraysOut.push(doc(lines) + `  ${name}(...args: any[]): T[]`)
  }
  for (const [obj, props] of Object.entries(members)) {
    const target = { output: outputMembers, source: sourceMembers, mouse: mouseMembers, Array: arrayStaticsOut }[obj]
    for (const prop of props) {
      if (!target || seenMembers.has(`${obj}.${prop}`)) continue
      seenMembers.add(`${obj}.${prop}`)
      target.push(doc(lines) + (obj === 'mouse' ? `  ${prop}: number` : `  ${prop}(...args: any[]): any`))
    }
  }
}

// effects written for this editor: signatures by hand
const effectTypes = {
  ink: `type InkMode = 'push' | 'fluid' | 'comb'
/** Options of ink(); numbers may also be functions, e.g. () => time % 2. See public/extensions/effects/hydra-ink.js. */
interface InkOptions {
  mode?: InkMode
  radius?: HydraParam
  force?: HydraParam
  relax?: HydraParam
  decay?: HydraParam
  dissipation?: HydraParam
  curl?: HydraParam
  iterations?: number
  resolution?: number
  tines?: HydraParam
  spacing?: HydraParam
  sharpness?: HydraParam
  drop?: HydraParam
  button?: 0 | 1 | 2
  key?: 'shift' | 'alt' | 'ctrl' | 'meta'
  id?: string
}`,
  song: `/** A song as hydra-song knows it. */
interface SongTrack {
  /** Spotify track id, null for a song started by hand. */
  id: string | null
  uri: string | null
  name: string
  /** First artist. */
  artist: string
  artists: string[]
  album: string
  /** Length in seconds (0 if unknown). */
  duration: number
  source: 'spotify' | 'manual'
}
/** Seconds, or 'm:ss' / 'm:ss.d' text. */
type SongTime = number | string
type SongMatch = string | RegExp | ((track: SongTrack) => boolean)
/** How song.video() / uboa() play a video along with a song. */
interface SongVideoOptions {
  /** The hydra source to play on (default s0). */
  source?: HydraExternalSource
  /** Song time where the video starts, e.g. '0:42' (default 0). */
  at?: SongTime
  /** Extra seconds; + = the video runs later (default 0). */
  offset?: number
  /** true: src(source).out(o0) when the song starts; a function shows it your own way; false: only play it. */
  show?: boolean | ((source: HydraExternalSource, track: SongTrack) => void)
  /** Runs when the song stops or another one starts. */
  end?: (source: HydraExternalSource) => void
  /** Also play the video's own sound (default false: the sound comes from Spotify). */
  sound?: boolean
  /** Repeat the video while the song plays (default false). */
  loop?: boolean
  /** Drift in seconds after which the video jumps instead of speeding up or slowing down (default 0.35). */
  seekAfter?: number
}
interface SongVideo {
  video: HTMLVideoElement
  source: HydraExternalSource
  remove(): void
}
/** Look of the lyrics; numbers and colours may be functions. See public/extensions/effects/hydra-song.js. */
interface LyricsStyle {
  font?: string | (() => string)
  weight?: number | string | (() => number | string)
  /** Text height as a fraction of the screen height (0.08). */
  size?: number | (() => number)
  color?: string | (() => string)
  /** Colour of the words already sung, when the lyrics have word timing. */
  highlight?: string | null | (() => string | null)
  outline?: string | null | (() => string | null)
  outlineWidth?: number | (() => number)
  shadow?: boolean | (() => boolean)
  /** Colour of a soft light around the letters (replaces the shadow). */
  glow?: string | null | (() => string | null)
  /** How far the glow reaches, as a fraction of size (default 0.5). */
  glowSize?: number | (() => number)
  /** Colour behind everything; null = transparent. */
  background?: string | null | (() => string | null)
  position?: 'center' | 'top' | 'bottom' | [number | (() => number), number | (() => number)] | (() => 'center' | 'top' | 'bottom' | [number, number])
  align?: 'center' | 'left' | 'right'
  /** Widest line as a fraction of the screen width (0.86). */
  width?: number | (() => number)
  uppercase?: boolean | (() => boolean)
  /** Also show the following line, dimmed. */
  next?: boolean | (() => boolean)
  /** Seconds a line takes to fade in and out (0.25). */
  fade?: number | (() => number)
  /** Show each line this many seconds early. */
  lead?: number | (() => number)
}
interface LyricsLine { time: number; text: string; words: { time: number; text: string }[] | null }
interface SongLyrics {
  /** Draw the current line on a canvas and use it as this hydra source: song.lyrics.init(s1), then src(s1). */
  init(source?: any, style?: LyricsStyle): any
  style(style: LyricsStyle): SongLyrics
  /** Use this LRC text for the current song. */
  set(lrc: string): SongLyrics
  load(url: string): Promise<SongLyrics>
  /** Empty the lyrics remembered in this browser. */
  forget(): SongLyrics
  /** Text of the line being sung ('' between lines or without lyrics). */
  readonly line: string
  readonly next: string
  readonly index: number
  /** 0-1 through the current line. */
  readonly lineProgress: number
  readonly current: LyricsLine | null
  lines: LyricsLine[]
  plain: string | null
  status: 'none' | 'loading' | 'synced' | 'plain' | 'missing'
  /** false: never ask lrclib.net. */
  online: boolean
  canvas: HTMLCanvasElement | null
}`
}
const effectSignatures = {
  song: {
    global: `declare const song: {
  /** Seconds into the song; keeps running between updates. */
  readonly time: number
  /** 0-1 through the song. */
  readonly progress: number
  readonly playing: boolean
  readonly track: SongTrack | null
  /** Seconds added by sync() / nudge(). */
  readonly offset: number
  /** Beats since the start, after song.bpm(). */
  readonly beat: number
  readonly connected: boolean
  lyrics: SongLyrics
  /** Follow what plays in Spotify. The client id is remembered, afterwards song.connect() is enough. */
  connect(clientId?: string | { clientId?: string; interval?: number; redirectUri?: string; hud?: boolean }, options?: { interval?: number; redirectUri?: string; hud?: boolean }): typeof song
  disconnect(): typeof song
  logout(): typeof song
  /** By hand: this song is playing and is \`at\` in now. song.start('artist - title', 5) */
  start(name?: string | Partial<SongTrack> | SongTime, at?: SongTime): typeof song
  /** The song is at this time now. */
  sync(at: SongTime): typeof song
  /** Shift everything by seconds (positive = later). Ctrl+Alt+Left/Right do it in 0.1 s steps. */
  nudge(seconds?: number): typeof song
  pause(): typeof song
  resume(): typeof song
  /** Run fn when a matching song starts, and right away if it is playing. '*' = songs nothing else matches. */
  on(match: SongMatch, fn: (track: SongTrack) => void): typeof song
  off(match?: SongMatch): typeof song
  /** Inside a song.on function: run fn when the song reaches this time. */
  cue(time: SongTime, fn: (track: SongTrack) => void): typeof song
  /** Give the tempo so that song.beat counts beats. */
  bpm(bpm: number | null, firstBeat?: SongTime): typeof song
  /** While a matching song plays, play this video on s0 at the song's position (muted). url null removes it. */
  video(match: SongMatch, url: string | null, options?: SongVideoOptions): SongVideo | null
  /** Show or hide the small status line. */
  hud(show?: boolean): typeof song
  status(): string
}`
  },
  uboa: {
    global: `/** Play vids/uboa.mp4 on s0, in sync, only while Uboa - The Origin of My Depression plays on the connected Spotify account, with the synced lyrics (Newsreader, on s1) as translucent glowing light on top. */
declare function uboa(options?: SongVideoOptions & { url?: string; /** Lyrics style, or false for no lyrics. */ lyrics?: LyricsStyle | false; /** Source for the lyrics (default s1). */ lyricsSource?: HydraExternalSource; /** Your own look for the words: (text, video) => chain. */ letters?: (text: HydraExternalSource, video: HydraExternalSource) => any }): SongVideo | null`
  },
  ink: {
    global: `declare const ink: {\n  (source: HydraTexture, mode?: InkMode | InkOptions, options?: InkOptions): HydraSource\n  /** Undo every deformation, or only the layer with this id. */\n  reset(id?: string): void\n}`,
    method: `  ink(mode?: InkMode | InkOptions, options?: InkOptions): HydraSource`
  }
}
for (const ext of extensions.filter((e) => e.collection === 'effects')) {
  const lines = extDoc(ext)
  const { globals = [], methods = [] } = ext.provides
  const short = ext.id.split('/')[1]
  if (effectTypes[short]) globalsOut.push(effectTypes[short])
  for (const name of globals) {
    if (seenGlobals.has(name)) continue
    seenGlobals.add(name)
    globalsOut.push(doc(lines).replace(/^ {2}/gm, '') + (effectSignatures[name]?.global || `declare function ${name}(...args: HydraArg[]): HydraSource`))
  }
  for (const name of methods) {
    if (seenMethods.has(name)) continue
    seenMethods.add(name)
    methodsOut.push(doc(lines) + (effectSignatures[name]?.method || `  ${name}(...args: HydraArg[]): HydraSource`))
  }
}

// materials: signatures by hand (they are functions around chains, not plain setFunction() calls)
const materialSignatures = {
  sand: 'grain: HydraParam = 64, folds: HydraParam = wandering, speed: HydraParam = 1, buffer: HydraOutput = o3',
  satin: 'folds: HydraParam = 3, sheen: HydraParam = 0.6, hue: HydraParam = 0.64, speed: HydraParam = 1',
  lichen: 'cells: HydraParam = 24, growth: HydraParam = 0.1, speed: HydraParam = 0.4, buffer: HydraOutput = o2',
  lacquer: 'tiles: HydraParam = 4, shine: number | (() => number) = 1, speed: number = 1, buffer: HydraOutput = o1',
  pebbles: 'columns: HydraParam = 7, rows: HydraParam = 5, size: HydraParam = 0.9, sway: HydraParam = 0.3',
  neon: 'b: number[] = [1, 2, 3, 4, 5, 4, 3, 2], c: number[] = [2, 3, 4, 5, 6, 5, 4, 3], sb: number = 1, sc: number = 1',
  paint: 'sides: HydraParam = 4, pace: number = 5, buffer: HydraOutput = o0',
  tilt: 'freq: HydraParam = 4, speed: number | (() => number) = 3, react: number | (() => number) = 0.1, colour: HydraParam = 2',
  grit: 'cells: HydraParam = 64, amount: HydraParam = 0.1, speed: HydraParam = 1',
  linger: 'buffer: HydraOutput = o0, times: number | (() => number) = 3',
  dye: 'speed: number = 1'
}
materialSignatures.tilt_c = materialSignatures.tilt
// 'a: T = 1, b: U = 2' -> [{ name, type, default }]
const materialParams = (name) => materialSignatures[name].split(/, (?=\w+: )/).map((p) => {
  const [, param, type, fallback] = p.match(/^(\w+): (.*) = (.*)$/)
  return { name: param, type, fallback }
})
for (const ext of extensions.filter((e) => e.collection === 'materials')) {
  const { globals, methods } = ext.provides
  const add = (name, seen, out, before, indent) => {
    if (seen.has(name)) return
    seen.add(name)
    const list = materialParams(name)
    const lines = [`\`${name}(${list.map((p) => `${p.name} = ${p.fallback}`).join(', ')})\``, '', ext.notes[name], `@see ${ext.documentation}`]
    const text = doc(lines)
    out.push((indent ? text : text.replace(/^ {2}/gm, '')) + `${before}${name}(${list.map((p) => `${p.name}?: ${p.type}`).join(', ')}): HydraSource`)
  }
  globals.forEach((name) => add(name, seenGlobals, globalsOut, 'declare function ', false))
  methods.forEach((name) => add(name, seenMethods, methodsOut, '  ', true))
}

// p5 forms written for this editor: signatures by hand
const p5FormTypes = {
  radiolaria: `type RadiolariaForm = 'ring' | 'cage' | 'lattice' | 'bush' | 'star' | 'basket'
type RadiolariaPaletteName = 'haeckel' | 'cyanotype' | 'gilded' | 'ink' | 'neon'
interface RadiolariaPalette {
  bg?: string; bone?: string; shade?: string; hatch?: string; outline?: string; glow?: string
  /** light, middle and dark colour of the red capsule */
  core?: [string, string, string]
  nucleus?: string; cone?: string; symbiont?: string; symbiontDark?: string
}
/** A number, or a function of the specimen's age in seconds, read every frame. */
type RadiolariaValue<T = number> = T | ((t: number) => T)
/** Options of radiolaria(). See public/extensions/p5-forms/radiolaria.js for what each one does. */
interface RadiolariaOptions {
  form?: RadiolariaValue<RadiolariaForm>
  /** centre, as a fraction of the canvas (0.5) */
  x?: RadiolariaValue
  y?: RadiolariaValue
  /** radius, as a fraction of the shorter side of the canvas (0.42) */
  size?: RadiolariaValue
  rotation?: RadiolariaValue
  seed?: RadiolariaValue
  /** grow once, grow and regrow as new variations, or show fully grown */
  life?: RadiolariaValue<'grow' | 'cycle' | 'still'>
  /** seconds to grow up (12) */
  grow?: RadiolariaValue
  /** seconds of one life when life is 'cycle' (40) */
  cycle?: RadiolariaValue
  /** seconds before growing starts */
  delay?: RadiolariaValue
  /** 0-1, overrides life */
  growth?: RadiolariaValue
  speed?: RadiolariaValue
  sway?: RadiolariaValue
  /** 3D forms: radians per second */
  spin?: RadiolariaValue
  /** 3D forms: tilt towards the viewer, radians */
  tilt?: RadiolariaValue
  thorns?: RadiolariaValue
  thornLength?: RadiolariaValue
  /** levels of side branches */
  branching?: RadiolariaValue
  children?: RadiolariaValue
  spread?: RadiolariaValue
  ratio?: RadiolariaValue
  curl?: RadiolariaValue
  /** size of the red capsule, 0 for none */
  core?: RadiolariaValue
  symbionts?: RadiolariaValue
  palette?: RadiolariaValue<RadiolariaPaletteName | RadiolariaPalette>
  glow?: RadiolariaValue
  shading?: RadiolariaValue
  hatch?: RadiolariaValue
  outline?: RadiolariaValue
  /** opacity of the far side of 3D forms */
  depth?: RadiolariaValue
  /** ring, cage */
  rings?: RadiolariaValue
  /** ring, cage, lattice, basket */
  spines?: RadiolariaValue
  spineLength?: RadiolariaValue
  /** cage: horizontal ring */
  girdle?: RadiolariaValue
  /** cage: 1 apical horn, 2 also a basal one */
  horn?: RadiolariaValue
  /** lattice, basket */
  pores?: RadiolariaValue
  /** lattice: girdling bands, 0-3 */
  bands?: RadiolariaValue
  /** bush */
  arms?: RadiolariaValue
  armLength?: RadiolariaValue
  droop?: RadiolariaValue
  /** star */
  blades?: RadiolariaValue
  bladeLength?: RadiolariaValue
  bladeWidth?: RadiolariaValue
  teeth?: RadiolariaValue
  /** basket */
  columns?: RadiolariaValue
}
interface RadiolariaSpecimen {
  /** Draw on the p5 canvas; call it from p5.draw. */
  draw(): RadiolariaSpecimen
  set(options: RadiolariaOptions): RadiolariaSpecimen
  /** Start growing again from nothing. */
  grow(): RadiolariaSpecimen
  /** A new variation (random seed when left out), grown again. */
  reseed(seed?: number): RadiolariaSpecimen
  options: RadiolariaOptions
  /** current growth, 0-1 */
  growth: number
}
interface RadiolariaPlateOptions extends RadiolariaOptions {
  /** form names or option objects, default all six */
  forms?: (RadiolariaForm | RadiolariaOptions)[]
  cols?: number
  rows?: number
  /** false: transparent, for layering in hydra */
  background?: boolean
  /** false: don't set p5.draw */
  draw?: boolean
  /** seconds between specimens starting to grow (1.5) */
  stagger?: number
  grain?: number
  vignette?: number
}
interface RadiolariaPlate {
  specimens: RadiolariaSpecimen[]
  draw(): void
  set(options: RadiolariaOptions): RadiolariaPlate
  grow(): RadiolariaPlate
  reseed(): RadiolariaPlate
}
/** Options of radiolaria.swarm(). A preset JSON file holds exactly these. */
interface RadiolariaSwarmOptions {
  /** which a.fft bin to watch (0) */
  bin?: RadiolariaValue
  /** spawn when the bin rises past this (0.6) */
  threshold?: RadiolariaValue
  /** and only after it has fallen below this (0.45) */
  rearm?: RadiolariaValue
  /** seconds, shortest gap between two spawns (0.25) */
  cooldown?: RadiolariaValue
  /** 'audio', a test level, or a function of time */
  level?: 'audio' | 'pulse' | 'sine' | 'random' | 'mouse' | ((t: number) => number)
  /** seconds, for the 'pulse' and 'sine' levels (1.5) */
  period?: RadiolariaValue
  /** how many live at once (10) */
  max?: RadiolariaValue
  /** 'retire' dissolves the oldest, 'skip' ignores the peak */
  overflow?: 'retire' | 'skip'
  /** seconds of one life (1.5, 4, 2) */
  grow?: RadiolariaValue
  hold?: RadiolariaValue
  dissolve?: RadiolariaValue
  /** [min, max] radius, or one number ([0.06, 0.14]) */
  size?: RadiolariaValue | [number, number]
  /** how much a louder peak enlarges it (1) */
  punch?: RadiolariaValue
  /** keep this far from the edges (0.1) */
  margin?: RadiolariaValue
  /** keep this far from the others, if it can (0.15) */
  spacing?: RadiolariaValue
  /** attempts at a free position before giving up (10) */
  tries?: RadiolariaValue
  /** form names to pick from, default all six */
  forms?: RadiolariaForm[]
  /** a palette name or a list to pick from ('neon') */
  palette?: RadiolariaPaletteName | RadiolariaPalette | RadiolariaPaletteName[]
  rotate?: boolean
  glow?: RadiolariaValue
  /** any other specimen options, used for every spawn */
  options?: RadiolariaOptions
  seed?: RadiolariaValue
  background?: boolean
  grain?: RadiolariaValue
  vignette?: RadiolariaValue
  /** draw a level meter with the threshold on it */
  debug?: boolean
  /** set p5.draw to this swarm's draw */
  draw?: boolean
  /** applied to hydra's audio object a */
  audio?: { bins?: number; cutoff?: number; scale?: number; smooth?: number }
  onSpawn?: (specimen: RadiolariaSpecimen, loudness: number) => void
}
interface RadiolariaSwarm {
  /** Draw every live specimen; call it from p5.draw. */
  draw(): void
  /** Spawn one by hand, whatever the level is doing. */
  trigger(extra?: { loudness?: number; options?: RadiolariaOptions }): RadiolariaSpecimen | null
  set(options: RadiolariaSwarmOptions): RadiolariaSwarm
  /** Dissolve every specimen, or remove them at once with clear(false). */
  clear(fade?: boolean): RadiolariaSwarm
  /** Load a JSON parameter set by name, path or URL, and apply it. */
  load(preset: string): Promise<RadiolariaSwarm>
  /** Resolves once a { preset } given at startup is in. */
  ready: Promise<unknown>
  specimens: RadiolariaSpecimen[]
  /** how many are not dissolving */
  live: number
  spawned: number
  /** the level read this frame */
  level: number
  /** name of the parameter set that was loaded */
  preset?: string
  options: RadiolariaSwarmOptions
}
interface RadiolariaPresetIndex {
  collection: string
  description: string
  presets: { name: string; description: string }[]
}`,
  snowflake: `type SnowflakeHabit = 'bentley' | 'plate' | 'sectored' | 'broad' | 'stellar' | 'dendrite' | 'fern' | 'feather' | 'needle' | 'thick'
type SnowflakePaletteName = 'bentley' | 'frost' | 'cyanotype' | 'gilded' | 'ink' | 'neon'
interface SnowflakePalette {
  bg?: string
  /** colours from thin, shaded ice through ice to bright ridges and rims */
  deep?: string; ice?: string; bright?: string
  glow?: string
}
/** A value, or a function of the crystal's age in seconds, read every frame. */
type SnowflakeValue<T = number> = T | ((t: number) => T)
/** The weather around a growing crystal (Gravner-Griffeath model). Every habit sets these. */
interface SnowflakeWeather {
  /** water vapour around the crystal (~0.35-0.8): more grows branches, less grows plates */
  rho?: SnowflakeValue
  /** how hard it is for tips to grow (~1-2) */
  beta?: SnowflakeValue
  /** how easily concave spots fill in (~0.15-0.4) */
  alpha?: SnowflakeValue
  /** ... while the vapour there is below this (~0.03-0.12) */
  theta?: SnowflakeValue
  /** share of vapour that freezes at once (~0.001-0.05) */
  kappa?: SnowflakeValue
  /** quasi-liquid layer melting back to vapour (~0.015-0.14) */
  mu?: SnowflakeValue
  /** ice melting back to vapour (~0.0001) */
  gamma?: SnowflakeValue
  /** random fluctuation of the vapour; the crystal stays symmetric */
  noise?: SnowflakeValue
}
/** One stage of a crystal's life: a habit (or weather values), from the fraction "at" of the radius on. */
type SnowflakePhase = SnowflakeHabit | ({ habit?: SnowflakeHabit; at?: number } & { [K in keyof SnowflakeWeather]?: number })
/** Options of snowflake(). See public/extensions/p5-forms/snowflake.js for what each one does. */
interface SnowflakeOptions extends SnowflakeWeather {
  /** the weather it grows in; 'bentley' (default) is a random life story from the seed */
  habit?: SnowflakeValue<SnowflakeHabit>
  /** habits in the order the crystal meets them, e.g. ['plate', { habit: 'fern', at: 0.4 }]; overrides habit */
  climate?: SnowflakePhase[] | ((t: number) => SnowflakePhase[])
  /** centre, as a fraction of the canvas (0.5) */
  x?: SnowflakeValue
  y?: SnowflakeValue
  /** radius, as a fraction of the shorter side of the canvas (0.42) */
  size?: SnowflakeValue
  rotation?: SnowflakeValue
  /** turning speed, radians per second */
  spin?: SnowflakeValue
  seed?: SnowflakeValue
  /** grow once, grow and regrow as new crystals, or show fully grown */
  life?: SnowflakeValue<'grow' | 'cycle' | 'still'>
  /** seconds to grow up (14) */
  grow?: SnowflakeValue
  /** seconds of one life when life is 'cycle' (40) */
  cycle?: SnowflakeValue
  /** seconds before growing starts */
  delay?: SnowflakeValue
  /** 0-1, overrides life */
  growth?: SnowflakeValue
  speed?: SnowflakeValue
  /** 6, or 3 for a trigonal crystal */
  fold?: SnowflakeValue<3 | 6>
  /** fold 3: how unequal the two sets of faces grow, 0-1 (0.6) */
  trigonal?: SnowflakeValue
  /** 0-1, a second crystal turned 30 degrees on top: twelve branches */
  twin?: SnowflakeValue
  /** lattice cells from centre to tip (120); more is finer but slower */
  resolution?: SnowflakeValue
  /** milliseconds of simulation per frame, shared by every crystal (8) */
  budget?: SnowflakeValue
  palette?: SnowflakeValue<SnowflakePaletteName | SnowflakePalette>
  /** raking light on the relief (1) */
  relief?: SnowflakeValue
  /** direction the light comes from, radians (-2.2: top left) */
  light?: SnowflakeValue
  /** bright rim along the edges (1) */
  rim?: SnowflakeValue
  /** engraved lines left by the growth front (0.6) */
  rings?: SnowflakeValue
  ringCount?: SnowflakeValue
  /** how much thickness shows as brightness (1) */
  contrast?: SnowflakeValue
  /** halo around the crystal, 0 for none (1) */
  glow?: SnowflakeValue
  opacity?: SnowflakeValue
}
interface SnowflakeFlake {
  /** Draw on the p5 canvas; call it from p5.draw. */
  draw(): SnowflakeFlake
  set(options: SnowflakeOptions): SnowflakeFlake
  /** Start growing again from nothing (the crystal is kept). */
  grow(): SnowflakeFlake
  /** A new crystal (random seed when left out), grown again. */
  reseed(seed?: number): SnowflakeFlake
  options: SnowflakeOptions
  /** current growth, 0-1 */
  growth: number
}
interface SnowflakePlateOptions extends SnowflakeOptions {
  /** habit names or option objects, default nine */
  habits?: (SnowflakeHabit | SnowflakeOptions)[]
  cols?: number
  rows?: number
  /** false: transparent, for layering in hydra */
  background?: boolean
  /** false: don't set p5.draw */
  draw?: boolean
  /** seconds between crystals starting to grow (1.2) */
  stagger?: number
  grain?: number
  vignette?: number
}
interface SnowflakePlate {
  flakes: SnowflakeFlake[]
  draw(): void
  set(options: SnowflakeOptions): SnowflakePlate
  grow(): SnowflakePlate
  reseed(): SnowflakePlate
}
interface SnowfallOptions {
  /** number of falling crystals (60) */
  count?: SnowflakeValue
  /** distinct crystals, grown once and reused (6) */
  kinds?: SnowflakeValue
  habits?: (SnowflakeHabit | SnowflakeOptions)[]
  /** radius, as a fraction of the shorter side (0.05) */
  size?: SnowflakeValue
  /** how much size, brightness and speed vary with distance, 0-1 (1) */
  depth?: SnowflakeValue
  speed?: SnowflakeValue
  /** sideways drift, negative to the left (0.2) */
  wind?: SnowflakeValue
  sway?: SnowflakeValue
  seed?: SnowflakeValue
  /** lattice cells from centre to tip of each kind (60) */
  resolution?: SnowflakeValue
  palette?: SnowflakeValue<SnowflakePaletteName | SnowflakePalette>
  glow?: SnowflakeValue
  /** false: transparent, for layering in hydra */
  background?: SnowflakeValue<boolean>
  /** false: don't set p5.draw */
  draw?: boolean
}
interface Snowfall {
  draw(): void
  set(options: SnowfallOptions): Snowfall
  reseed(seed?: number): Snowfall
}`,
  'proof-spine': `type ProofSpineMode = 'grow' | 'lightning' | 'search' | 'assemble' | 'sway' | 'still'
type ProofSpineAudioTarget = 'speed' | 'progress' | 'sway' | 'glow' | 'strike'
type ProofSpineShape = 'spine' | 'fan' | 'river' | 'spiral' | 'ring' | 'star' | 'harmonograph'
/** A value, or a function of the tree's age in seconds, read every frame. */
type ProofSpineValue<T = number> = T | ((t: number) => T)
/** Options of proofSpine(). See public/extensions/p5-forms/proof-spine.js for what each one does. */
interface ProofSpineOptions {
  /** how it is drawn and evolves ('grow') */
  mode?: ProofSpineValue<ProofSpineMode>
  /** the overall form of the trunk ('spine') */
  shape?: ProofSpineValue<ProofSpineShape>
  /** your own trunk: s from 0 (root) to 1, x and y in about -0.5..0.5 */
  path?: (s: number) => [number, number]
  /** any CSS colour, [r, g, b] (0-255 or 0-1), or a hue 0-1 ('#d24dff') */
  color?: ProofSpineValue<string | number | number[]>
  /** CSS colour; false = transparent; null = draw on top without clearing ('#050307') */
  background?: ProofSpineValue<string | false | null>
  /** centre, as a fraction of the canvas (0.5) */
  x?: ProofSpineValue
  y?: ProofSpineValue
  /** fraction of the canvas the tree fills (0.92) */
  size?: ProofSpineValue
  seed?: ProofSpineValue
  /** how many branches (320) */
  branches?: ProofSpineValue
  /** halo width, 0 = none (1) */
  halo?: ProofSpineValue
  /** glow around the trunk (1) */
  glow?: ProofSpineValue
  /** amount of background dust (1) */
  dust?: ProofSpineValue
  /** true, false, how many, or the names (22) */
  labels?: ProofSpineValue<boolean | number | string[]>
  /** the name at the root ('mainTheorem') */
  goal?: ProofSpineValue<string>
  /** true, false, or lines of text (bottom left) */
  legend?: ProofSpineValue<boolean | string[]>
  /** false hides every name and the legend (true) */
  text?: ProofSpineValue<boolean>
  /** label size in pixels */
  textSize?: ProofSpineValue
  /** seconds of one run */
  duration?: ProofSpineValue
  /** seconds it stays finished before starting again (4) */
  hold?: ProofSpineValue
  /** seconds between lightning strikes (4) */
  period?: ProofSpineValue
  /** 0-1, how much of a struck tree stays visible (0.12) */
  afterglow?: ProofSpineValue
  loop?: ProofSpineValue<boolean>
  /** a new tree every run */
  vary?: ProofSpineValue<boolean>
  /** 0-1, overrides the clock */
  progress?: ProofSpineValue
  /** sway amount (1 in 'sway' mode, else 0) */
  sway?: ProofSpineValue
  speed?: ProofSpineValue
  opacity?: ProofSpineValue
  /** trunks of the 'star' shape (5) */
  arms?: ProofSpineValue
  /** turns of the 'spiral' shape (1.6) */
  turns?: ProofSpineValue
  /** frequencies of the 'harmonograph' shape (2, 3) */
  f1?: ProofSpineValue
  f2?: ProofSpineValue
  /** how fast the 'harmonograph' figure shrinks (0.5) */
  damp?: ProofSpineValue
  /** listen: true = hydra's a.fft averaged, a number = one bin a.fft[n], or a function giving 0-1 */
  audio?: boolean | number | (() => number)
  /** what the sound drives (['speed', 'sway', 'glow', 'strike']) */
  audioTo?: ProofSpineValue<ProofSpineAudioTarget | ProofSpineAudioTarget[]>
  /** how strongly it responds (1) */
  audioGain?: ProofSpineValue
  /** animation speed in silence, for 'speed' (0.1) */
  audioFloor?: ProofSpineValue
  /** 0-1, how loud a beat must be, for 'strike' (0.5) */
  audioPeak?: ProofSpineValue
}
interface ProofSpineTree {
  /** draw it on the p5 canvas; call from p5.draw */
  draw(): ProofSpineTree
  set(options: ProofSpineOptions): ProofSpineTree
  /** run the animation again from the start */
  restart(): ProofSpineTree
  /** a new tree (random when seed is left out) */
  reseed(seed?: number): ProofSpineTree
  /** how far the current run is, 0-1 */
  readonly progress: number
  /** smoothed loudness 0-1 while it listens */
  readonly level: number
  /** how many beats it has heard */
  readonly beats: number
}`
}
const p5FormSignatures = {
  radiolaria: `declare const radiolaria: {
  /** A growing radiolarian drawn on a p5 canvas: radiolaria(p5, { form: 'bush' }), then r.draw() in p5.draw. */
  (p5: P5, options?: RadiolariaOptions): RadiolariaSpecimen
  (options?: RadiolariaOptions): RadiolariaSpecimen
  /** Several specimens laid out like a plate; sets p5.draw unless draw is false. */
  plate(p5: P5, options?: RadiolariaPlateOptions): RadiolariaPlate
  /** Spawns a specimen at a random free position on every audio peak. */
  swarm(p5: P5, options?: RadiolariaSwarmOptions & { preset?: string }): RadiolariaSwarm
  swarm(options?: RadiolariaSwarmOptions & { preset?: string }): RadiolariaSwarm
  /** Read one JSON parameter set from presets/radiolaria-swarm/ (by name, path or URL). */
  loadPreset(name: string): Promise<{ name?: string; description?: string; swarm?: RadiolariaSwarmOptions } & RadiolariaSwarmOptions>
  /** Read presets/radiolaria-swarm/index.json, which lists the parameter sets. */
  loadPresets(): Promise<RadiolariaPresetIndex>
  /** Where a parameter set is loaded from. */
  presetURL(name: string): string
  /** Paint the dark plate background. */
  backdrop(p5: P5, options?: { palette?: RadiolariaPaletteName | RadiolariaPalette; grain?: number; vignette?: number }): void
  forms: RadiolariaForm[]
  palettes: Record<RadiolariaPaletteName, RadiolariaPalette>
  /** Every option with its default for a form. */
  defaults(form: RadiolariaForm): RadiolariaOptions
}`,
  proofSpine: `declare const proofSpine: {
  /** A glowing proof tree on a p5 canvas: proofSpine(p5, { mode: 'grow' }), then tree.draw() in p5.draw. */
  (p5: P5, options?: ProofSpineOptions): ProofSpineTree
  (options?: ProofSpineOptions): ProofSpineTree
  /** The same, and sets p5.draw to draw it. */
  show(p5: P5, options?: ProofSpineOptions): ProofSpineTree
  modes: ProofSpineMode[]
  shapes: ProofSpineShape[]
  /** the lemma names it picks labels from */
  lemmas: string[]
  /** Every option with its default for a mode. */
  defaults(mode?: ProofSpineMode): ProofSpineOptions
}`,
  snowflake: `declare const snowflake: {
  /** A snow crystal growing on a p5 canvas: snowflake(p5, { habit: 'fern' }), then f.draw() in p5.draw. */
  (p5: P5, options?: SnowflakeOptions): SnowflakeFlake
  (options?: SnowflakeOptions): SnowflakeFlake
  /** Several crystals laid out like a page of Bentley's photographs; sets p5.draw unless draw is false. */
  plate(p5: P5, options?: SnowflakePlateOptions): SnowflakePlate
  /** Small grown crystals falling, tumbling and drifting; sets p5.draw unless draw is false. */
  snowfall(p5: P5, options?: SnowfallOptions): Snowfall
  /** Paint the black velvet background. */
  backdrop(p5: P5, options?: { palette?: SnowflakePaletteName | SnowflakePalette; grain?: number; vignette?: number }): void
  habits: SnowflakeHabit[]
  /** the weather of every habit */
  weather: Record<Exclude<SnowflakeHabit, 'bentley'>, SnowflakeWeather>
  palettes: Record<SnowflakePaletteName, SnowflakePalette>
  /** Every option with its default for a habit. */
  defaults(habit?: SnowflakeHabit): SnowflakeOptions
}`
}
for (const ext of extensions.filter((e) => e.collection === 'p5-forms')) {
  const short = ext.id.split('/')[1]
  if (p5FormTypes[short]) globalsOut.push(p5FormTypes[short])
  for (const name of ext.provides.globals || []) {
    if (seenGlobals.has(name)) continue
    seenGlobals.add(name)
    globalsOut.push(doc(extDoc(ext)).replace(/^ {2}/gm, '') + (p5FormSignatures[name] || `declare const ${name}: any`))
  }
}

// curves drawn on a canvas: signatures by hand
const curveTypes = {
  harmonograph: `/** A number, or a function read every frame. */
type HarmonographValue<T = number> = T | (() => T)
/** The live values handed to a custom pen. */
interface HarmonographParams { f1: number; f2: number; f3: number; f4: number; p1: number; p2: number; p3: number; p4: number; damp: number; mix: number }
/** Options of harmonograph(). See public/extensions/curves/harmonograph.js for what each one does. */
interface HarmonographOptions {
  f1?: HarmonographValue; f2?: HarmonographValue; detune?: HarmonographValue; mix?: HarmonographValue
  damp?: HarmonographValue; drift?: HarmonographValue; phaseDrift?: HarmonographValue; speed?: HarmonographValue
  until?: HarmonographValue; fade?: HarmonographValue; size?: HarmonographValue; line?: HarmonographValue
  color?: HarmonographValue<string>; background?: HarmonographValue<string>
  /** phases of the first swing; omit for random */
  seed?: number
  /** your own pen path, x and y in about -1..1 */
  pen?: (t: number, P: HarmonographParams) => [number, number]
}
interface Harmonograph {
  canvas: HTMLCanvasElement
  /** how many swings so far */
  readonly swing: number
  /** change options while it draws */
  set(options: HarmonographOptions): Harmonograph
  /** drift and release a new swing now */
  next(): Harmonograph
  clear(): Harmonograph
  stop(): void
}`
}
const curveSignatures = {
  harmonograph: `declare const harmonograph: {
  (source?: HydraExternalSource | HarmonographOptions, options?: HarmonographOptions): Harmonograph
  defaults: HarmonographOptions
  /** the classic pen path, for use inside your own */
  pen: (t: number, P: HarmonographParams) => [number, number]
}`
}
for (const ext of extensions.filter((e) => e.collection === 'curves' && !isShaderFile(e))) {
  const short = ext.id.split('/')[1]
  if (curveTypes[short]) globalsOut.push(curveTypes[short])
  for (const name of ext.provides.globals || []) {
    if (seenGlobals.has(name)) continue
    seenGlobals.add(name)
    globalsOut.push(doc(extDoc(ext)).replace(/^ {2}/gm, '') + (curveSignatures[name] || `declare const ${name}: any`))
  }
}

const dts = `// Generated by scripts/generate-types.mjs (npm run types) - do not edit.
// Autocomplete for hydra (hydra-synth ${JSON.parse(read('node_modules/hydra-synth/package.json')).version}),
// hyper-hydra and extra shaders. Extensions are loaded automatically by the editor
// the first time a sketch uses one of their functions.

/** A number, an array of numbers (cycled by bpm) or a function of time. */
type HydraParam = number | number[] | ((args: { time: number; bpm: number }) => number)
/** Anything that can be sampled: a chain, an output (o0-o3) or an external source (s0-s3). */
type HydraTexture = HydraSource | HydraOutput | HydraExternalSource
type HydraArg = HydraParam | HydraTexture

interface HydraSource {
  /** Render this chain to an output (default o0). */
  out(output?: HydraOutput): void
${methodsOut.join('\n')}
}

/** An output buffer: o0, o1, o2, o3. */
interface HydraOutput {
${outputMembers.join('\n')}
}

interface HydraSourceParams { [key: string]: any }

/** An external source: s0, s1, s2, s3. Use with src(s0). */
interface HydraExternalSource {
  /** Webcam. index picks the camera. */
  initCam(index?: number, params?: HydraSourceParams): void
  /** Video file or url. */
  initVideo(url: string, params?: HydraSourceParams): void
  /** Image file or url. */
  initImage(url: string, params?: HydraSourceParams): void
  /** Screen or window capture. */
  initScreen(index?: number, params?: HydraSourceParams): void
  /** Stream from another hydra instance on the patch bay. */
  initStream(streamName: string, params?: HydraSourceParams): void
  /** Any canvas, image or video element: s0.init({ src: el }). */
  init(opts: { src: any; dynamic?: boolean }, params?: HydraSourceParams): void
  clear(): void
${sourceMembers.join('\n')}
}

declare const o0: HydraOutput
declare const o1: HydraOutput
declare const o2: HydraOutput
declare const o3: HydraOutput
declare const s0: HydraExternalSource
declare const s1: HydraExternalSource
declare const s2: HydraExternalSource
declare const s3: HydraExternalSource

/** Show one output, or all four in a grid when called without an argument. */
declare function render(output?: HydraOutput): void
/** Clear all outputs and stop the current sketch. */
declare function hush(): void
declare function setResolution(width: number, height: number): void
/** Load a script, e.g. another hydra extension. Bundled extensions don't need it. */
declare function loadScript(url: string): Promise<void>
/** Define a new glsl function. */
declare function setFunction(definition: {
  name: string
  type: 'src' | 'coord' | 'color' | 'combine' | 'combineCoord'
  inputs: { name: string; type: 'float' | 'sampler2D' | 'vec4'; default?: any }[]
  glsl: string
}): void
/** Called every frame with the milliseconds since the last frame. */
declare var update: (dt: number) => void
/** Seconds since the sketch started. */
declare var time: number
/** Speed of time (default 1). */
declare var speed: number
/** Beats per minute; arrays in parameters step on each beat. */
declare var bpm: number
/** Limit the frame rate. */
declare var fps: number | undefined
declare var width: number
declare var height: number
declare var mouse: {
  x: number
  y: number
${mouseMembers.join('\n')}
}
/** Microphone input. */
declare var a: {
  /** Volume per frequency bin, 0-1. Use as () => a.fft[0] */
  fft: number[]
  setBins(numBins: number): void
  setSmooth(smooth: number): void
  setCutoff(cutoff: number): void
  setScale(scale: number): void
  setMax(max: number): void
  show(): void
  hide(): void
  onBeat: () => void
}
/** The hydra-synth instance. */
declare var hydraSynth: any

// browser globals sketches commonly use (the DOM types are left out so they
// don't clash with hydra names like blur or screen)
declare var window: any
declare var document: any
declare var console: any
declare var navigator: any
declare function fetch(input: any, init?: any): Promise<any>
declare function setTimeout(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number
declare function setInterval(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number
declare function clearTimeout(id?: number): void
declare function clearInterval(id?: number): void
declare function requestAnimationFrame(callback: (time: number) => void): number

// p5.js. Its full types come from @types/p5 when it can be found (npm install in
// this repository); elsewhere p5 calls are untyped but still allowed.
declare const _P5Library: typeof import('p5')
/**
 * p5.js in instance mode, drawn on a canvas behind hydra: p5 = new P5().
 * Every p5 call starts with p5. (p5.rect(...), p5.mouseX); redefine p5.draw to animate.
 * Use it in hydra with s0.init({ src: p5.canvas }). Running new P5() again replaces
 * the previous canvas unless keep is true.
 * @see https://p5js.org/reference/
 */
declare class P5 extends _P5Library {
  constructor(options?: { width?: number; height?: number; mode?: 'P2D' | 'WEBGL'; keep?: boolean })
  /** The p5 canvas, to use as a hydra source: s0.init({ src: p5.canvas }) */
  canvas: any
  width: number
  height: number
  mode: 'P2D' | 'WEBGL'
  /** Show the p5 canvas behind hydra. */
  show(): void
  /** Hide the p5 canvas (it still works as a source). */
  hide(): void
  /** Clear the canvas to transparent. */
  clear(): void
}
/** Conventionally the P5 instance: p5 = new P5() */
declare var p5: P5

${globalsOut.join('\n')}

interface Array<T> {
  /** Speed at which the array is cycled through. */
  fast(speed?: number): T[]
  /** Smooth between values (0-1). */
  smooth(smooth?: number): T[]
  /** Easing between values, e.g. 'easeInOutCubic', 'sin', or a function. */
  ease(ease?: 'linear' | 'easeInQuad' | 'easeOutQuad' | 'easeInOutQuad' | 'easeInCubic' | 'easeOutCubic' | 'easeInOutCubic' | 'easeInQuart' | 'easeOutQuart' | 'easeInOutQuart' | 'easeInQuint' | 'easeOutQuint' | 'easeInOutQuint' | 'sin' | ((t: number) => number)): T[]
  /** Shift the timing of the array (0-1). */
  offset(offset?: number): T[]
  /** Map the values to a new range. */
  fit(low?: number, high?: number): T[]
${arraysOut.join('\n')}
}

interface ArrayConstructor {
${arrayStaticsOut.join('\n')}
}
`

// example sketches under sketches/examples/<topic>/, for the 'Insert example' command
const examplesDir = path.join(root, 'sketches/examples')
const sketchExamples = fs.existsSync(examplesDir) ? fs.readdirSync(examplesDir).flatMap((topic) =>
  fs.readdirSync(path.join(examplesDir, topic)).filter((f) => f.endsWith('.js')).sort((a, b) => parseInt(a) - parseInt(b) || a.localeCompare(b)).map((file) => {
    const code = fs.readFileSync(path.join(examplesDir, topic, file), 'utf8')
    return { topic, name: file.replace(/^\d+-/, '').replace(/\.js$/, ''), description: code.match(/^\/\/ (.*)/)?.[1] || '', code }
  })) : []

// sources for the 'Insert source' picker (Shift+Tab on an empty line in VS Code): every
// function that starts a chain, never an effect (hyper-hydra's are left out on purpose). `snippet` is VS Code snippet syntax with the
// defaults as placeholders; textures default to o0.
const snippetText = (v) => String(v).replace(/[$}\\]/g, (c) => '\\' + c)
const callSnippet = (name, def) => `${name}(${params(def).map((p, i) =>
  `\${${i + 1}:${snippetText(p.type === 'HydraTexture' ? 'o0' : p.default != null ? fmt(p.default) : '')}}`).join(', ')})`
const callLabel = (name, def) => `${name}(${params(def).map((p) =>
  (p.type !== 'HydraTexture' && p.default != null ? `${p.name} = ${fmt(p.default)}` : p.name)).join(', ')})`
const sources = []
const seenSources = new Set()
const addSource = (source) => { if (!seenSources.has(source.name)) { seenSources.add(source.name); sources.push(source) } }
// prev() reads the output it is drawn into: WebGL refuses the feedback loop and it stays black
for (const def of glslFunctions.filter((d) => d.type === 'src' && d.name !== 'prev')) {
  addSource({ name: def.name, group: 'hydra', signature: callLabel(def.name, def), snippet: callSnippet(def.name, def) })
}
for (const [name, { def, ext }] of shaderDefs) {
  if (def.type !== 'src') continue
  const collection = collections.find((c) => c.id === ext.collection).name
  addSource({ name, group: collection === 'extra shaders' ? `${collection}: ${ext.name}` : collection,
    signature: callLabel(name, def), snippet: callSnippet(name, def), description: ext.description })
}
for (const ext of extensions.filter((e) => e.collection === 'materials')) {
  for (const name of ext.provides.globals.filter((n) => n !== 'tilt_c')) {
    const list = materialParams(name)
    // paint() has to be sent to the buffer it reads, which the end of the chain decides
    const shown = list.filter((p) => p.name !== 'buffer' && p.fallback !== 'wandering')
    const positional = list.findIndex((p) => p.fallback === 'wandering')
    const filled = positional < 0 ? shown : list.slice(0, positional)
    addSource({ name, group: 'materials', signature: `${name}(${list.map((p) => `${p.name} = ${p.fallback}`).join(', ')})`,
      snippet: `${name}(${filled.map((p, i) => `\${${i + 1}:${snippetText(p.fallback)}}`).join(', ')})`, description: ext.notes[name] })
  }
}
// drawn on a canvas: set it up as s0 and start the chain with src(s0)
const p5Setup = 'p5 = new P5()\np5.hide()\ns0.init({ src: p5.canvas })\n'
const canvasSources = {
  harmonograph: 'h = harmonograph(${1:s0})\nsrc(${1:s0})',
  radiolaria: p5Setup + "r = radiolaria(p5, { form: '${1|bush,ring,cage,lattice,star,basket|}', life: 'cycle' })\np5.draw = () => { radiolaria.backdrop(p5); r.draw() }\nsrc(s0)",
  snowflake: p5Setup + "f = snowflake(p5, { habit: '${1|bentley,plate,sectored,broad,stellar,dendrite,fern,feather,needle,thick|}', life: 'cycle' })\np5.draw = () => { snowflake.backdrop(p5); f.draw() }\nsrc(s0)",
  proofSpine: p5Setup + "tree = proofSpine.show(p5, { mode: '${1|grow,lightning,search,assemble,sway,still|}', shape: '${2|spine,fan,river,spiral,ring,star,harmonograph|}' })\nsrc(s0)"
}
for (const ext of extensions.filter((e) => e.collection === 'p5-forms' || e.collection === 'curves')) {
  for (const name of ext.provides.globals || []) {
    if (!canvasSources[name]) continue
    addSource({ name, group: `${collections.find((c) => c.id === ext.collection).name} (drawn into s0)`,
      signature: `${name}(...)  then src(s0)`, snippet: canvasSources[name], description: ext.description })
  }
}
const missingCanvas = Object.keys(canvasSources).filter((name) => !seenSources.has(name))
if (missingCanvas.length) throw new Error(`canvas sources not in the registry: ${missingCanvas.join(', ')}`)
// hydra first, then the shader collections, then the drawn ones
const groupRank = (group) => (group === 'hydra' ? 0 : group.includes('(drawn into') ? 2 : 1)
sources.sort((a, b) => groupRank(a.group) - groupRank(b.group))

const data = {
  collections,
  sketches: sketchExamples,
  sources,
  extensions: extensions.map(({ id, collection, name, author, documentation, description, examples, autoload, provides }) =>
    ({ id, collection, name: name || id.split('/')[1], author, documentation, description, examples, autoload, provides }))
}

const outDir = path.join(root, 'editors/vscode')
fs.mkdirSync(path.join(outDir, 'types'), { recursive: true })
fs.mkdirSync(path.join(outDir, 'data'), { recursive: true })
fs.writeFileSync(path.join(outDir, 'types/hydra.d.ts'), dts)
fs.writeFileSync(path.join(outDir, 'data/extensions.json'), JSON.stringify(data, null, 2) + '\n')
console.log(`wrote editors/vscode/types/hydra.d.ts (${seenGlobals.size} functions, ${seenMethods.size} methods) and editors/vscode/data/extensions.json`)
