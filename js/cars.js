// The four car types. None is a real model: each stands for an engine layout found in GT3 racing, with its
// own weight distribution, power curve, gearing and sound. Balance of performance (small grip, power and
// weight changes, see test/bop.mjs) keeps their lap times together, so the choice is about character.
export const CARS = [
  {
    id: 'v8', name: 'Front V8', eng: '6.2-litre V8, front', fact: '~550 hp',
    desc: 'Long bonnet, big torque and a planted rear. The easiest to place, happiest on long fast corners.',
    P: {}, snd: 'v8',
    look: { nose: 0, cab: 0, tail: 0, lights: 'bar' },
  },
  {
    id: 'v10', name: 'Mid V10', eng: '5.2-litre V10, middle', fact: '~550 hp',
    desc: 'Weight in the middle and little inertia: it darts into slow corners and revs hard. Be smooth on the brakes.',
    P: {
      massBase: 1345, a: 1.50, wheelbase: 2.62, Iz: 1820, Iyy: 1900, hCG: 0.405, aeroFront: 0.372, brakeBias: 0.615, muRear: 1.062, fdK: 1.012,
      trackR: 1.65, redline: 8600, limiter: 8700, engInertia: 0.12, engBrake: 46,
      torque: [[1000, 228], [2500, 335], [4000, 442], [5500, 515], [6500, 540], [7500, 521], [8600, 459], [8900, 0]],
    }, snd: 'v10',
    look: { nose: 1, cab: -0.24, tail: 0.3, lights: 'y' },
  },
  {
    id: 'f6', name: 'Rear flat-six', eng: '4.2-litre flat-six, rear', fact: '~550 hp',
    desc: 'The engine sits over the driven wheels: superb traction and braking, but a light front end. Slow in, fast out.',
    P: {
      massBase: 1330, a: 1.515, wheelbase: 2.50, Iz: 2200, Iyy: 1980, hCG: 0.41, aeroFront: 0.335, brakeBias: 0.585, muRear: 1.105, fdK: 1.075,
      trackF: 1.70, trackR: 1.62, kR: 162000, redline: 9150, limiter: 9250, engInertia: 0.10, engBrake: 44, lsdLock: 0.4,
      torque: [[1000, 228], [2500, 334], [4000, 430], [5500, 494], [6500, 514], [7500, 510], [8400, 474], [9150, 433], [9450, 0]],
    }, snd: 'f6',
    look: { nose: 2, cab: 0.02, tail: 1, lights: 'line' },
  },
  {
    id: 'v6t', name: 'Turbo V6', eng: '3.0-litre twin-turbo V6, middle', fact: '~550 hp',
    desc: 'A wall of mid-range torque out of slow corners, after a breath of turbo lag. Get on the throttle early.',
    P: {
      massBase: 1330, a: 1.485, wheelbase: 2.66, Iz: 2010, hCG: 0.40, aeroFront: 0.378, brakeBias: 0.62, muRear: 1.056, fdK: 0.885,
      redline: 7500, limiter: 7600, engInertia: 0.13, engBrake: 34, turbo: 0.42,
      torque: [[1000, 260], [2200, 490], [3200, 660], [4500, 690], [5500, 668], [6500, 598], [7500, 514], [7800, 0]],
    }, snd: 'v6t',
    look: { nose: 3, cab: -0.14, tail: 0.15, lights: 'round' },
  },
];
// The slower class in a multi-class race: production-based cars with less power, less downforce and harder tyres.
export const CLUB = [
  { id: 'g4a', cls: 'GT4', name: 'GT4 V8', eng: '5.0-litre V8, front', fact: '~430 hp', desc: '', snd: 'v8',
    P: { massBase: 1450, CdA: 0.88, ClA: 1.45, mu: 1.86, muRear: 1.10, aeroFront: 0.37, engBrake: 30, torque: [[1000, 250], [2500, 360], [4000, 432], [5500, 452], [6500, 440], [7500, 400], [8500, 340], [8800, 0]] }, look: { nose: 0, cab: 0, tail: 1, lights: 'line', cls: 'GT4' } },
  { id: 'g4b', cls: 'GT4', name: 'GT4 flat-six', eng: '4.0-litre flat-six, middle', fact: '~420 hp', desc: '', snd: 'f6',
    P: { massBase: 1430, a: 1.47, Iz: 2050, CdA: 0.90, ClA: 1.45, mu: 1.85, muRear: 1.115, aeroFront: 0.36, engBrake: 32, brakeBias: 0.61, torque: [[1000, 240], [2500, 340], [4000, 408], [5500, 440], [6500, 436], [7500, 404], [8500, 346], [8800, 0]] }, look: { nose: 3, cab: 0.02, tail: 1, lights: 'y', cls: 'GT4' } },
];
export const carById = (id) => CARS.find((c) => c.id === id) || CLUB.find((c) => c.id === id) || CARS[0];
