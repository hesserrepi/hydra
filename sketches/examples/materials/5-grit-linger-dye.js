// The three finishes on a plain oscillator: change one number at a time to feel each.
tilt(6, 0.3, 1, 1.5)              // jumps with the bass
  .rotate(0.8)
  .dye()                          // drifting blue, violet and magenta
  .grit(24, 0.2, 0.3)             // cells; .grit(64, 0.1) gives grains
  .linger(o0, 3)                  // wet trails, 0 = none
  .out()
