// Cloth in slow folds; the bass makes it shine. a.show() shows the sound levels.
satin(3, () => 0.4 + a.fft[0], 0.64)   // folds, sheen, hue 0-1
  .grit(200, 0.01, 0.2)
  .out()
