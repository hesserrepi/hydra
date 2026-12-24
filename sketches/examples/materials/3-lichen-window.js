// Lichen as a base layer, seen through a neon wire that has been bent out of shape.
lichen(24)                        // try lichen(10) for big blisters
  .mult(neon().modulateScale(noise(3), 0.4).add(solid(1, 1, 1), 0.6))
  .out()
