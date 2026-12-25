# 21. At a car the camera closes down, and the light wall becomes a pool of light

Date: 2026-12-25. Status: accepted.

## Context

Up to version 1.0 a car was lit the same way everywhere. In the hall that is right, because there the visitor looks at a room. At a car it was not: the light wall, 8.8 × 4.7 m in the full colour of the paint, was the largest and brightest thing in the picture. A red car stood before a red wall, so its outline was lost, and the exposure of the hall turned white and red paint flat, because the tone mapping had little room left above them. A photographer who walks up to a car in such a hall changes two things: they close the lens, and they put the light behind the car.

## Decision

At a car, on its page and in the configurator, four things differ from the hall. All of them hang on one number, 0 in the hall and 1 at a car, which goes with the flight (`stage/car-light.ts`).

- **The camera closes down by one stop:** an exposure of 1 in place of 2. The baked hall, its floor and its steel get darker by half.
- **The light on the cars gets this stop back.** A car mirrors its picture of light at strength 1 there, and at 0.5 in the hall. Exposure times light is the same in both places, so a car's paint looks the same from the doorway and from close by, and it never jumps on the way.
- **The light wall steps back.** Its light gathers in a pool low behind the car: twice as bright in the middle as in the hall, which the closed lens halves again, and almost dark at the ends of the wall. On the hall it throws 60% of its light. So the outline of the car stands before the brightest place. The name stays as bright on the screen as in the hall, in the wall's colour mixed with a third of white.
- **The lamps glare.** The headlights have the strength 300 in the seed, so that the bloom of the level High spreads around them. In the hall, where ten lamps are in one picture, they get an eighth.

The views come closer and lower, with a longer lens of 36° in place of 42°: the car fills more of the picture, and its proportions are truer.

## Alternatives

- **Dim the hall in place of the camera.** The picture would be the same. But the hall is made of baked parts, steel with a mirrored picture, glass, lamps and a sky, and each would need its own factor. The exposure is one number at the end of the picture.
- **The same light in the hall too.** Seen from the doorway, the five even walls in their colours are what makes the hall, and a pool behind a car 40 m away is a smudge.
- **Real lamps on the car.** Every pixel would pay for them in every frame ([ADR 12](0012-factory-hall-in-baked-light-on-a-matte-floor.md)).

## Consequences

- **No cost in a frame.** The wall's shader works out one distance more. While the camera flies between the hall and a car, the engine writes one number into the materials of the cars.
- **The pictures of light know it.** A wall that has stepped back lights the car and the steel differently, so the pictures are made again after such a flight, as they were already, because the other walls go dark.
- **Black cars get very dark.** They mirror a darker room, as a black car does at night. Their lamps, the outline on the floor and the pool behind them draw their shape.
- **When to think again:** if visitors say that they cannot see a black car, more light in its bay's picture helps before a brighter camera does.
