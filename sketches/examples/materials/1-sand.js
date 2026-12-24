// Coloured dust in mirrored drifts, with a dark stone lying on it.
// It runs in o3 by itself, so nothing on top gets dragged into the dust.
sand(64, 6)                       // try sand(20, 3) for coarse sand
  .saturate(1.3)
  .mult(shape(60, 0.3, 0.02).invert())
  .add(satin(2, 0.4, 0.05).mult(shape(60, 0.3, 0.02)))
  .out()
