// Materials: base layers that look like stuff
// Sand, satin, lichen, lacquer... to put other things on top of, or to modulate
// and mask with. They are the recipes and named functions from Hesse's own
// sketches (September - December 2026) turned into reusable functions.
//
// sand(grain, folds, speed, buffer = o3)
//     coloured dust that settles in mirrored drifts.
//     grain  cells of the voronoi that scatters it: low = coarse, high = fine
//     folds  kaleid sides; leave it out and it wanders between 1 and 17
// satin(folds, sheen, hue, speed)
//     a sheet of cloth hanging in slow folds, blue unless you say otherwise.
//     folds  how many, sheen 0 = matte, 1 = shiny, hue 0-1 round the colour wheel
// lichen(cells, growth, speed, buffer = o2)
//     crusts of overlapping round cells, like lichen or poured acrylic.
//     cells  low = big blisters, high = small ones
//     growth how far the cells push the crust around
// lacquer(tiles, shine, speed, buffer = o1)
//     glaze that slowly changes colour, with bright seams running through it.
//     tiles  how many times the seams repeat
//     shine  brightness of the seams
// pebbles(columns, rows, size, sway)
//     smooth stones lit from one side. The gaps are transparent, so they can go
//     straight on top of something: sand().layer(pebbles()).
// neon(b, c, sb, sc)
//     one bright wire bending through Lissajous figures. b and c are the lists of
//     frequencies, sb the speed of b, sc how smoothly c changes. Needs lissajous().
// paint(sides, pace, buffer = o0)
//     a soft brush shape that leaves itself behind. Send it to the buffer it
//     reads: paint(4, 5, o1).out(o1)
// tilt(freq, speed, react, colour)     also as tilt_c()
//     osc() that jumps with the bass (a.fft[0]).
//
// and three finishes to chain on any source:
// .grit(cells, amount, speed)   scatter it like grains (small amount) or cells (big)
// .linger(buffer = o0, times)   blend with that buffer `times` times over, for slow wet trails
// .dye(speed)                   the drifting blue / violet / magenta colours of the sketches
//
// sand, lichen and lacquer feed back into themselves, so each one runs in
// an output of its own and hands you src(buffer). What you chain after it is not
// fed back, and the material stays intact under the other layers:
//     lichen().layer(src(s0)).out()
// They use different outputs, so all three can run together. Don't .out() into
// those yourself, or pass another buffer: lichen(24, 0.1, 0.4, o3).
// The buffer is switched to linear interpolation and stays that way.
(() => {
  const H = [window.hydraSynth, window._hydra, window.hydra, window.h].find((h) => h?.regl)
  if (!H) return
  const g = H.sandbox.makeGlobal ? window : H.synth
  // chained functions live on the prototype shared by every source
  const chainPrototype = Object.getPrototypeOf(H.generator.sourceClass.prototype)

  // glow, screen, inversion and mirrorX as in hyper-hydra, under private names:
  // loading hydra-blend would also replace layer(), mask() and luma() in the sketch
  g.setFunction({
    name: '_materialGlow',
    type: 'combine',
    inputs: [{ name: 'amount', type: 'float', default: 1 }],
    glsl: `
    vec3 room = 1.0 - _c0.rgb;
    room = mix(room, vec3(1e-6), vec3(equal(room, vec3(0.0))));
    vec3 lit = min(_c1.rgb * _c1.rgb / room, vec3(1.0));
    return vec4(mix(_c0.rgb, lit, amount), 1.0);`
  })
  g.setFunction({
    name: '_materialScreen',
    type: 'combine',
    inputs: [{ name: 'amount', type: 'float', default: 1 }],
    glsl: `
    vec3 screened = 1.0 - (1.0 - _c0.rgb) * (1.0 - _c1.rgb);
    return vec4(mix(_c0.rgb, screened, amount), 1.0);`
  })
  g.setFunction({
    name: '_materialInversion',
    type: 'coord',
    inputs: [],
    glsl: `return _st / max(dot(_st, _st), 1e-6);`
  })
  g.setFunction({
    name: '_materialMirrorX',
    type: 'coord',
    inputs: [{ name: 'pos', type: 'float', default: 0 }],
    glsl: `return vec2(abs(_st.x - pos) + pos, _st.y);`
  })
  // stones on an offset grid; rnd differs per stone so that no two are alike
  g.setFunction({
    name: 'pebbles',
    type: 'src',
    inputs: [
      { name: 'columns', type: 'float', default: 7 },
      { name: 'rows', type: 'float', default: 5 },
      { name: 'size', type: 'float', default: 0.9 },
      { name: 'sway', type: 'float', default: 0.3 }
    ],
    glsl: `
    vec2 grid = _st * vec2(columns, rows);
    vec4 stone = vec4(0.0);
    float top = -1.0;
    // a stone may reach into the cells around it; the one highest up wins
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 cell = floor(grid) + vec2(float(i), float(j));
        vec3 rnd = fract(sin(vec3(
          dot(cell, vec2(127.1, 311.7)),
          dot(cell, vec2(269.5, 183.3)),
          dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
        vec2 d = grid - cell - 0.5 - (rnd.xy - 0.5) * 0.4;
        d += sway * 0.5 * vec2(sin(time * 0.31 + rnd.x * 6.283), cos(time * 0.27 + rnd.y * 6.283));
        float turn = (rnd.z - 0.5) * 6.0 + sway * 0.6 * sin(time * 0.2 + rnd.x * 6.283);
        d = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * d;
        d /= max(size, 0.01) * vec2(0.6 + 0.2 * rnd.y, 0.44 + 0.2 * rnd.x);
        // each stone is a little lopsided and a little square
        d += 0.45 * d.yx * d.yx * (rnd.xy - 0.5);
        float r2 = mix(dot(d, d), sqrt(dot(d * d, d * d)) * 1.15, rnd.y * 0.7);
        if (r2 < 1.0 && rnd.z + 0.001 > top) {
          top = rnd.z + 0.001;
          float h = sqrt(1.0 - r2);
          vec2 n = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * d;
          float light = clamp(dot(vec3(n, h), normalize(vec3(-0.7, -0.45, 0.55))), 0.0, 1.0);
          vec3 body = mix(vec3(1.0, 0.93, 0.84), vec3(0.55, 0.47, 0.42), rnd.x);
          // mineral clouds and fine speckle
          body *= 0.95 + 0.12 * _noise(vec3(n * 1.6, rnd.x * 90.0)) + 0.06 * _noise(vec3(n * 14.0, rnd.y * 90.0));
          stone = vec4(body * (0.12 + 0.88 * light) * smoothstep(0.0, 0.5, h), 1.0);
        }
      }
    }
    return stone;`
  })

  // Cloth as a height map: sine folds bent by two sizes of noise, lit from its slope.
  // The threads scatter the light a little, so shaded edges break up into dust.
  const drape = (P) => {
    const bend = `(0.55 * _noise(vec3(${P} * 0.55, tt)) + 0.12 * _noise(vec3(${P} * vec2(1.1, 2.3) + 7.0, tt * 1.3)))`
    const lean = `(${P}.y * 1.5 + ${P}.x * 0.45 + ${bend} * 1.6)`
    return `(sin(${lean} * folds) + 0.35 * sin(${lean} * folds * 2.0 + ${P}.x * 1.3 + 1.0)) / max(folds, 0.5)`
  }
  g.setFunction({
    name: 'satin',
    type: 'src',
    inputs: [
      { name: 'folds', type: 'float', default: 3 },
      { name: 'sheen', type: 'float', default: 0.6 },
      { name: 'hue', type: 'float', default: 0.64 },
      { name: 'speed', type: 'float', default: 1 }
    ],
    glsl: `
    float tt = time * speed * 0.06;
    vec2 p = (_st - 0.5) * vec2(2.0 * resolution.x / resolution.y, 2.0);
    vec2 px = p + vec2(0.01, 0.0);
    vec2 py = p + vec2(0.0, 0.01);
    float h = ${drape('p')};
    vec2 slope = vec2(${drape('px')} - h, ${drape('py')} - h) / 0.01;
    float dust = fract(sin(dot(floor(_st * resolution), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    vec3 n = normalize(vec3(-slope * 0.45 + dust * 0.16, 1.0));
    float light = clamp(dot(n, normalize(vec3(-0.35, -0.75, 0.55))), 0.0, 1.0);
    float shine = pow(clamp(dot(n, normalize(vec3(-0.2, -0.45, 0.88))), 0.0, 1.0), 14.0);
    // the hue drifts between the lit and the shaded side of a fold
    vec3 wheel = clamp(abs(fract(hue + 0.09 * (0.6 - light) + 0.04 * n.x + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    vec3 cloth = mix(vec3(0.5), wheel, 0.85);
    vec3 c = cloth * (0.2 + 0.75 * light * light) + mix(cloth, vec3(1.0), 0.55) * shine * sheen;
    return vec4(c, 1.0);`
  })

  const value = (v) => (typeof v === 'function' ? v({ time: H.synth.time, bpm: H.synth.bpm }) : v)
  // 0 when there is no microphone
  const fft = (bin) => window.a?.fft?.[bin] || 0

  // outputs start out with nearest-neighbour sampling, which tears feedback into blocks
  const linear = (output) => {
    const gl = H.regl._gl
    const framebuffer = gl.getParameter(gl.FRAMEBUFFER_BINDING)
    const texture = gl.getParameter(gl.TEXTURE_BINDING_2D)
    output.fbos.forEach((fbo) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo._framebuffer.framebuffer)
      const attached = gl.getFramebufferAttachmentParameter(
        gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME)
      gl.bindTexture(gl.TEXTURE_2D, attached)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    })
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  }
  // run a feedback material in its own output and return that output as a source
  const live = (chain, buffer) => {
    linear(buffer)
    chain.out(buffer)
    return g.src(buffer)
  }

  chainPrototype.grit = function (cells = 64, amount = 0.1, speed = 1) {
    return this.modulate(g.voronoi(cells, speed, 2), amount)
  }
  chainPrototype.linger = function (buffer = g.o0, times = 3) {
    return this.blend(buffer, () => 1 - Math.pow(0.5, value(times)))
  }
  chainPrototype.dye = function (speed = 1) {
    return this.color(
      [-3, 0.0000001, -7, -2.999999].smooth().fast(0.1 * speed),
      [-0.3, 0.3].smooth().fast(0.01 * speed),
      [1, 2, 0.5, -1, 3].smooth().fast(0.5 * speed))
  }

  g.sand = (grain = 64, folds, speed = 1, buffer = g.o3) => live(
    g.osc(16, -0.1, 1)
      ._materialGlow(g.src(buffer).invert().modulateRotate(buffer),
        [0.5, 0.87, 0.2, 0.75, 0.55, 0.92, -0.3, 0.5].smooth().fast(0.1))
      .grit(grain, 0.1, speed)
      .blend(buffer)
      .diff(g.src(buffer)._materialMirrorX(0.3))
      .grit(grain, 0.1, speed)
      .kaleid(folds ?? [4, 12, 1, 1, 1, 7, 11, 17, 12, 8, 3, 2, 5, 4, 2, 6, 6, 6, 2, 4].smooth().fast(0.01))
      .modulateScale(buffer),
    buffer)

  g.lichen = (cells = 24, growth = 0.1, speed = 0.4, buffer = g.o2) => live(
    g.shape([0.5, 1, 563, 3, 0.7, 99, 3, 4, 0.5, 7, 0.99, -1, 0].smooth(3).fast(0.5))
      ._materialInversion()
      .grit(cells, growth, speed)
      .dye()
      .modulate(buffer)
      .blend(buffer)
      ._materialGlow(g.gradient().invert(), () => Math.cos(H.synth.time / 640))
      .repeat(1, [3, 7, 128, 64, 2, 0.5, 77, 128, 3].smooth(1).fast(0.1))
      .blend(buffer)
      .brightness([-0.3, 0.25].smooth().fast(0.001))
      .diff(buffer, 0.9)
      ._materialScreen(g.osc(4, 0.1), 0.5)
      .modulateRepeat(g.voronoi([4, 16, 64, 32, 2].smooth(2).fast(0.01), 0.1, 2))
      .grit(cells, growth, speed),
    buffer)

  g.lacquer = (tiles = 4, shine = 1, speed = 1, buffer = g.o1) => live(
    g.gradient()
      .modulateKaleid(g.solid(3))
      .color(
        [1, -1.2].smooth(1).fast(0.05 * speed),
        [3, 0.2, -1, 0.5].smooth(1).fast(0.1 * speed),
        [-7, -3].smooth(1).fast(0.1 * speed))
      .modulateRepeat(g.tilt(tiles, () => 3 * speed, () => fft(1)))
      .mult(g.paint(4, 5, buffer))
      .blend(g.src(buffer).scrollY(() => fft(1) * 0.3))
      .linger(buffer, 2)
      .invert(),
    buffer).brightness(() => (value(shine) - 1) * 0.3)

  g.tilt = (freq = 4, speed = 3, react = 0.1, colour = 2) =>
    g.osc(freq, () => value(speed) + value(react) * fft(0), colour)
  g.tilt_c = g.tilt

  g.paint = (sides = 4, pace = 5, buffer = g.o0) =>
    g.shape(sides, [0.25, 0.5, 0.25, 0.75], [-0.1, 0.1, -0.1, 0.1, -0.1].smooth(1).fast(pace))
      .linger(buffer, 3)

  g.neon = (b = [1, 2, 3, 4, 5, 4, 3, 2], c = [2, 3, 4, 5, 6, 5, 4, 3], sb = 1, sc = 1) =>
    g.lissajous(b.fast(sb).smooth(1), c.fast(0.35).smooth(sc))
})()
