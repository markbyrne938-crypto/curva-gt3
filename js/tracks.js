// Circuit definitions: everything that differs between the tracks (geometry source, survey assets,
// pit lane, timing lines, names, reference times). The game is built for one circuit per page load.
import { MONZA_CENTER, MONZA_LINE_D } from './track-data.js';
import { SPA_CENTER } from './track-spa.js';
import { SILVERSTONE_CENTER, FIX as fixsilverstone } from './track-silverstone.js';
import { SUZUKA_CENTER, FIX as fixsuzuka } from './track-suzuka.js';
import { NURBURGRING_CENTER, FIX as fixnurburgring } from './track-nurburgring.js';
import { IMOLA_CENTER, FIX as fiximola } from './track-imola.js';
import { BARCELONA_CENTER, FIX as fixbarcelona } from './track-barcelona.js';
import { ZANDVOORT_CENTER, FIX as fixzandvoort } from './track-zandvoort.js';
import { BATHURST_CENTER, FIX as fixbathurst } from './track-bathurst.js';
import { LEMANS_CENTER, FIX as fixlemans } from './track-lemans.js';
import { NORDSCHLEIFE_CENTER, FIX as fixnordschleife } from './track-nordschleife.js';

export const TRACKS = {
  monza: {
    id: 'monza', name: 'Monza', full: 'Autodromo Nazionale Monza', km: '5.79 km', title: 'MONZA GT3',
    geom: { center: MONZA_CENTER, lineD: MONZA_LINE_D, startS: 306, hClamp: [-4, 20], sausage: /Rettifilo$|Roggia/, sausageNot: /partenza/ },
    assets: { env: 'assets/env.json', lc: 'assets/landcover.png' },
    pit: { kind: 'sd', s0: 5440, sLine: 5565, sOut: 235, sEnd: 340, wall: 6.9, boxS: 5585, boxN: 12, boxStep: 12 },
    sect: [1900, 3950],
    secNames: ['Rettifilo to Curva Grande', 'Roggia, Lesmos and Serraglio', 'Ascari to the line'],
    sMain: [5485, 560],
    boards: [['#c8102e', '#fff', 'MONZA'], ['#0b6b3a', '#fff', 'AUTODROMO'], ['#111', '#f2c500', 'GT3'], ['#f4f4f0', '#c8102e', '1922'], ['#1d3557', '#fff', 'PARCO']],
    fuelLap: 2.9,
    // clean-air lap of the AI driver model against its skill (measured solo, see test/aisim.mjs)
    qt: [[0.88, 124.9], [0.90, 121.9], [0.93, 117.1], [0.96, 112.5], [0.99, 109.1], [1.02, 108.4], [1.05, 108.0]],
    dailyRef: { lap: 109.6, sec: [36.15, 41.75, 31.45] },
    mapLabels: [['Rettifilo', 654, -1], ['Biassono', 1094, -1], ['Roggia', 1894, 1], ['Lesmo 1', 2274, 1], ['Lesmo 2', 2594, 1], ['Ascari', 3744, -1], ['Alboreto', 4994, -1]],
    pitHint: 'keep right after Alboreto', wingNote: 'More wing: more grip in Lesmo, Ascari and Alboreto, less top speed on the straights.',
    win: 'VICTORY AT MONZA', champ: 'Monza GT3 Championship',
    flag: ['#009246', '#f4f4f1', '#ce2b37'], turns: 11,
  },
  spa: {
    id: 'spa', kerbCols: 'yo', name: 'Spa-Francorchamps', full: 'Circuit de Spa-Francorchamps', km: '7.00 km', title: 'SPA GT3',
    geom: { center: SPA_CENTER, lineD: null, startS: 146, hClamp: [-40, 200], sausage: /Bus Stop/, sausageNot: null, hilly: true },
    assets: { env: 'assets/spa/env.json', lc: 'assets/spa/landcover.png' },
    // the lane leaves the track on the right at the Bus Stop, runs past the garages, loops inside
    // La Source on its own and comes down beside the run to Eau Rouge, rejoining at Raidillon
    pit: {
      kind: 'poly', s0: 6640, span: 1500, sLine: 6800, sOut: 350, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 6880, boxN: 12, boxStep: 15,
      pts: [['sd', 6640, 4.0], ['sd', 6670, 6.0], ['sd', 6700, 9.5], ['sd', 6730, 12.5], ['sd', 6765, 14.8], ['sd', 6810, 15.5], ['sd', 6900, 15.5],
        ['sd', 7000, 15.5], ['sd', 7060, 15.5], ['sd', 7120, 15.5], ['xy', -147.8, 267.6], ['xy', -155.0, 282.0], ['xy', -160.0, 293.0], ['xy', -160.5, 301.0],
        ['xy', -157.0, 307.5], ['xy', -150.0, 311.5], ['xy', -140.0, 312.5], ['sw', 345, 4.9], ['sw', 400, 5.0], ['sw', 500, 5.0], ['sw', 600, 5.0],
        ['sw', 700, 5.0], ['sw', 800, 5.0], ['sw', 900, 5.0], ['sw', 1000, 4.8], ['sw', 1040, 4.0], ['sw', 1075, 1.6], ['sw', 1105, -1.2], ['sw', 1130, -2.2]],
      walls: [[6800, 6830, 11.9, 0], [6830, 7130, 11.9, 1], [7130, 7165, 11.9, 0], [345, 1040, '1.5', 0]],
    },
    sect: [2150, 4930],
    secNames: ['La Source, Eau Rouge and Kemmel', 'Les Combes to Campus', 'Paul Frère, Blanchimont and the Bus Stop'],
    sMain: [6740, 240],
    tyreCols: ['#c22a1e', '#e2b714'], // the painted barriers seen in the aerial photos
    boards: [['#c8102e', '#fff', 'SPA'], ['#0b3d91', '#fff', 'FRANCORCHAMPS'], ['#111', '#f2c500', 'GT3'], ['#f4f4f0', '#c8102e', 'EAU ROUGE'], ['#1f5a2a', '#fff', 'ARDENNES']],
    fuelLap: 3.6,
    // measured solo (test/spaaisim.mjs); above ~1.0 the AI is held to the profile over the crests
    qt: [[0.88, 159.7], [0.90, 156.0], [0.93, 150.8], [0.96, 146.5], [0.99, 143.7], [1.02, 143.4], [1.05, 143.2]],
    dailyRef: { lap: 143.1, sec: [39.4, 64.0, 39.7] },
    mapLabels: [['La Source', 250, 1], ['Eau Rouge', 930, -1], ['Les Combes', 2300, 1], ['Bruxelles', 2930, 1], ['Pouhon', 3800, -1], ['Fagnes', 4450, 1], ['Blanchimont', 5900, -1], ['Bus Stop', 6640, 1]],
    pitHint: 'keep right into the Bus Stop', wingNote: 'More wing: more grip through Pouhon, Les Combes and the Bus Stop, less top speed on Kemmel.',
    win: 'VICTORY AT SPA', champ: 'Spa GT3 Championship',
    flag: ['#1a1a1a', '#fdda24', '#ef3340'], turns: 19,
    help: {
      p1: 'Spa is long, fast and hilly: 7 km through the Ardennes forest with 105 m of climb and fall. You reach about 270 km/h on the Kemmel straight and again before the Bus Stop. A good lap in this car is about 2:19. Use the slipstream up the Kemmel straight and on the run to the Bus Stop.',
      p2: '<b>La Source</b> is a tight right-hand hairpin straight after the start: brake hard and early. <b>Eau Rouge and Raidillon</b>: the road dips left at the bottom of the valley, then climbs right and left at up to 17%. The compression gives grip, but the car goes light over the crest at the top, so be straight and steady there. <b>Les Combes</b> is a heavy stop at the end of the Kemmel straight. <b>Pouhon</b> is a long, fast, downhill double left: don\'t brake while the car is still turning, or the rear goes light. <b>Blanchimont</b> is nearly flat out, and the <b>Bus Stop</b> chicane needs a big stop. Keep two wheels inside the white lines, or the lap is invalidated.',
      elev: 'The track rises and falls 105 m around the lap, from the Eau Rouge valley to the top of Kemmel, with gradients up to 17% at Raidillon and crests that unload the tyres. The yellow sausage kerbs in the Bus Stop will launch the car.',
      pit: 'Keep right into the Bus Stop',
    },
  },
  silverstone: {
    id: 'silverstone', kerbCols: 'bw', name: 'Silverstone', full: 'Silverstone Circuit', km: '5.88 km', title: 'SILVERSTONE GT3',
    geom: { center: SILVERSTONE_CENTER, lineD: null, startS: 5865, hClamp: [-40, 120], sausage: /$^/, sausageNot: null, hilly: true, trail: 0.8 },
    assets: { env: 'assets/silverstone/env.json', lc: 'assets/silverstone/landcover.png' },
    // the lane leaves at Vale, cuts across behind Club and runs under the long pit building, which stands at
    // an angle to the straight; it passes inside Abbey and joins on the way to Farm
    pit: {
      kind: 'poly', s0: 5270, span: 1290, sLine: 5872, sOut: 372, smooth: 90, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 60, boxN: 12, boxStep: 20,
      pts: [['sd', 5270, 3.5], ['sd', 5300, 5.0], ['sd', 5330, 8.0], ['sd', 5360, 12.8], ['sd', 5400, 20.6], ['sd', 5450, 27], ['xy', 113.9, -171.2], ['xy', 83.8, -139.6], ['xy', 46.1, -98.2], ['xy', 23.6, -74.4], ['xy', 9.6, -58.3],
        ['xy', 5.2, -43.9], ['sd', 40, 29.2], ['sd', 100, 27.4], ['sd', 200, 24.2], ['sd', 300, 20.9], ['sd', 350, 19.4], ['sd', 380, 21.5], ['sd', 420, 28], ['sd', 460, 31.5], ['sd', 500, 29], ['sd', 540, 21.5],
        ['sd', 580, 13.8], ['sd', 610, 9], ['sd', 640, 5.6], ['sd', 670, 4.0]],
      walls: [[5872, 5876, '2.6', 0], [0, 6, '2.6', 0], [6, 362, '2.6', 1]],
    },
    sect: [1880, 3960], secNames: ['Abbey, Village and the Wellington Straight', 'Brooklands, Copse and Maggotts', 'Chapel, Stowe and Club'],
    sMain: [5830, 350],
    boards: [['#0b2a5b', '#fff', 'SILVERSTONE'], ['#c8102e', '#fff', 'COPSE'], ['#111', '#f2c500', 'GT3'], ['#f4f4f0', '#0b2a5b', 'BECKETTS'], ['#1f5a2a', '#fff', 'STOWE']],
    fuelLap: 2.8, qt: [[0.90, 137.33], [0.96, 128.73], [0.99, 125.16], [1.05, 124.32]], dailyRef: { lap: 124.6, sec: [41.3, 42.8, 40.5] },
    mapLabels: [['Abbey', 430, 1], ['Village', 900, 1], ['Brooklands', 2000, 1], ['Luffield', 2250, -1], ['Copse', 3110, -1], ['Becketts', 3900, 1], ['Stowe', 5060, 1], ['Club', 5680, -1]],
    pitHint: 'keep right after Stowe', wingNote: 'More wing: more grip through Copse, Maggotts and Becketts, less top speed on the Hangar Straight.',
    win: 'VICTORY AT SILVERSTONE', champ: 'Silverstone GT3 Championship', flag: ['#012169', '#f4f4f1', '#c8102e'], turns: 18,
    help: {
      p1: 'Silverstone is a fast, open and nearly flat airfield circuit. The corners that matter most are taken in fifth and sixth gear, so smooth steering is worth more here than late braking.',
      p2: '<b>Abbey</b> is a very fast right straight after the start, then Farm runs into the slow <b>Village</b> and <b>The Loop</b>. <b>Copse</b> needs only a lift in a car with this much wing. <b>Maggotts and Becketts</b> are one long left-right-left-right: give up speed in the first part to be on line for the last, because it leads onto the Hangar Straight. Brake deep into <b>Stowe</b>, and be patient on the throttle in <b>Club</b>.',
      elev: 'The old airfield is close to flat: the lap rises and falls only a few metres, so what unloads the car here is speed, not hills.',
      pit: 'Keep right after Stowe',
    },
  },
  suzuka: {
    id: 'suzuka', name: 'Suzuka', full: 'Suzuka Circuit', km: '5.81 km', title: 'SUZUKA GT3',
    geom: { center: SUZUKA_CENTER, lineD: null, startS: 5797, hClamp: [-40, 160], sausage: /Triangle/, sausageNot: null, hilly: true, trail: 0.8, cross: { under: 2558, over: 4937 } },
    assets: { env: 'assets/suzuka/env.json', lc: 'assets/suzuka/landcover.png' },
    pit: {
      kind: 'poly', s0: 5285, span: 1145, sLine: 5700, sOut: 372, smooth: 90, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 60, boxN: 12, boxStep: 20,
      pts: [['sd', 5285, 2.6], ['sd', 5320, 2.9], ['sd', 5358, 4.4], ['xy', -320.7, 74.4], ['xy', -292.6, 64.2], ['xy', -262.6, 65.5], ['xy', -236.9, 71.5], ['xy', -219.8, 80.3], ['xy', -202.9, 94.8], ['xy', -181.6, 104.6],
        ['sd', 5625, 12.2], ['sd', 5700, 12.3], ['sd', 5780, 13.4], ['sd', 20, 14.6], ['sd', 200, 14.6], ['sd', 345, 14.6], ['sd', 385, 14.0], ['sd', 420, 12.4], ['sd', 450, 10.4], ['sd', 480, 8.0], ['sd', 510, 5.8], ['sd', 560, 4.6], ['sd', 600, 3.6]],
      walls: [[5632, 5796, '1.7', 0], [0, 340, 9.8, 1], [340, 405, 9.4, 0]],
    },
    sect: [2110, 4180], secNames: ['First Curve and the S Curves', 'Degner, Hairpin and Spoon', '130R and the Triangle'],
    sMain: [5740, 400],
    boards: [['#c8102e', '#fff', 'SUZUKA'], ['#f4f4f0', '#c8102e', '130R'], ['#111', '#f2c500', 'GT3'], ['#0b6b3a', '#fff', 'DEGNER'], ['#1d3557', '#fff', 'SPOON']],
    fuelLap: 2.6, qt: [[0.90, 136.59], [0.96, 128.28], [0.99, 125.04], [1.05, 124.4]], dailyRef: { lap: 124.5, sec: [44.8, 48.1, 31.5] },
    mapLabels: [['Turn 1', 680, 1], ['S Curves', 1500, -1], ['Degner', 2350, 1], ['Hairpin', 2930, 1], ['Spoon', 3930, -1], ['130R', 5000, -1], ['Triangle', 5450, 1]],
    pitHint: 'keep right before the Triangle', wingNote: 'More wing: more grip in the S Curves and 130R, less top speed on the back straight.',
    win: 'VICTORY AT SUZUKA', champ: 'Suzuka GT3 Championship', flag: ['#f4f4f1', '#bc002d', '#f4f4f1'], turns: 18,
    help: {
      p1: 'Suzuka is the only figure-of-eight circuit in the game: after 130R you drive over a bridge that you passed under on the way out of Degner. It is narrow, flowing and hilly, and it punishes small mistakes.',
      p2: 'The <b>S Curves</b> climb away from the first corners as one long rhythm: a wide line in one costs you in the next three. <b>Degner</b> is two rights, the second tight and slippery, then you go under the bridge to the <b>Hairpin</b>. <b>Spoon</b> tightens on the way out and leads onto the back straight. <b>130R</b> is nearly flat, and the <b>Triangle</b> chicane is the best place to pass.',
      elev: 'The lap climbs from the first corners up through the S Curves, drops under the bridge after Degner, and falls again down the pit straight.',
      pit: 'Keep right before the Triangle chicane',
    },
  },
  nurburgring: {
    id: 'nurburgring', name: 'N\u00fcrburgring', full: 'N\u00fcrburgring Grand Prix circuit', km: '5.14 km', title: 'N\u00dcRBURGRING GT3',
    geom: { center: NURBURGRING_CENTER, lineD: null, startS: 3, hClamp: [-60, 200], peaks: [[640, 1395, 29, 330]], sausage: /Chicane/, sausageNot: null, hilly: true, trail: 0.8 },
    assets: { env: 'assets/nurburgring/env.json', lc: 'assets/nurburgring/landcover.png' },
    pit: {
      kind: 'poly', s0: 4425, span: 1050, sLine: 4830, sOut: 150, smooth: 90, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 4985, boxN: 12, boxStep: 14,
      pts: [['sd', 4425, 3.5], ['sd', 4455, 4.6], ['sd', 4485, 7.4], ['sd', 4515, 10.6], ['sd', 4550, 11.8], ['sd', 4620, 12.0], ['sd', 4700, 12.0], ['sd', 4760, 12.6], ['sd', 4820, 13.6], ['sd', 4880, 14.8], ['sd', 4940, 15.4], ['sd', 5080, 15.4],
        ['sd', 40, 15.2], ['sd', 90, 14.4], ['sd', 130, 13.2], ['sd', 170, 10.6], ['sd', 210, 7.6], ['sd', 250, 5.6], ['sd', 290, 4.6], ['sd', 320, 3.8]],
      walls: [[4530, 4955, '1.5', 0], [4955, 5141, 10.4, 1], [0, 60, 10.4, 1], [60, 140, 9.2, 0]],
    },
    sect: [1530, 3280], secNames: ['Turn 1 and the arena', 'The hairpin and the S', 'Hatzenbach Curve and the chicane'],
    sMain: [4760, 260],
    boards: [['#111', '#fff', 'N\u00dcRBURG'], ['#c8102e', '#fff', 'EIFEL'], ['#111', '#f2c500', 'GT3'], ['#f4f4f0', '#111', 'GRAND PRIX'], ['#1f5a2a', '#fff', 'HATZENBACH']],
    fuelLap: 2.55, qt: [[0.90, 128.78], [0.96, 120.68], [0.99, 117.42], [1.05, 116.57]], dailyRef: { lap: 116.9, sec: [38.5, 39.8, 38.6] },
    mapLabels: [['Turn 1', 400, -1], ['Arena', 760, 1], ['Turn 6', 1640, -1], ['Hairpin', 2240, -1], ['Turn 11', 3440, -1], ['Hatzenbach', 3860, -1], ['Chicane', 4350, -1]],
    pitHint: 'keep right after the chicane', wingNote: 'More wing: more grip in the S and the Hatzenbach Curve, less top speed on the start straight.',
    win: 'VICTORY AT THE N\u00dcRBURGRING', champ: 'N\u00fcrburgring GT3 Championship', flag: ['#1a1a1a', '#dd0000', '#ffce00'], turns: 17,
    help: {
      p1: 'The modern Grand Prix circuit in the Eifel hills, not the old Nordschleife. It mixes slow hairpins with fast, falling and rising bends, and rewards good traction and strong brakes.',
      p2: '<b>Turn 1</b> is a tight downhill hairpin with a lot of room outside: the classic passing place. The <b>arena</b> is slow and fiddly. The road then drops to the <b>Hairpin</b> at the bottom of the hill and climbs back through <b>The S</b>. <b>Hatzenbach Curve</b> is taken fast before the heavy stop for the <b>chicane</b>.',
      elev: 'The lap falls from the start line to the hairpin at the far end of the circuit and climbs all the way back.',
      pit: 'Keep right after the chicane',
    },
  },
  // >>> built by mk/defs.py
  imola: {
    id: 'imola', name: "Imola", full: "Autodromo di Imola", km: '4.91 km', title: "IMOLA GT3",
    geom: { center: IMOLA_CENTER, lineD: null, startS: 0, hClamp: [-99, 480], sausage: /$^/, sausageNot: null, hilly: true, trail: 0.8 },
    assets: { env: 'assets/imola/env.json', lc: 'assets/imola/landcover.png' },
    pit: { kind: "poly", side: 1, s0: 4150.5, span: 930.0, sLine: 4300.5, sOut: 38.0, smooth: 60, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 4460.5, boxN: 12, boxStep: 20,
      pts: [["sd", 4150.5, 3.6], ["sd", 4190.5, 5.6], ["sd", 4230.5, 8.4], ["sd", 4270.5, 10.4], ["sd", 4320.5, 11.2], ["sd", 4370.5, 12.4], ["sd", 4420.5, 13.8], ["sd", 4570.5, 13.9], ["sd", 4650.5, 13.9], ["sd", 4753.5, 13.8], ["sd", 4853.5, 13.4], ["sd", 20.0, 12.2], ["sd", 60.0, 9.6], ["sd", 100.0, 7.4], ["sd", 140.0, 5.8], ["sd", 180.0, 4.6], ["sd", 210.0, 3.7]],
      walls: [[4270.5, 4410.5, "1.8", 0], [4410.5, 4430.5, 9.2, 0], [4430.5, 4652.5, 9.4, 1], [4653.5, 4869.9, 9.3, 1], [0, 8.0, 9.3, 1], [8.0, 33.0, 8.4, 0]] },
    sect: [1580, 3240], secNames: ["Tamburello, Villeneuve and Tosa", "Piratella and Acque Minerali", "Variante Alta and Rivazza"], sMain: [4430, 330],
    boards: [["#c8102e", "#fff", "IMOLA"], ["#f4f4f0", "#1f5a2a", "RIVAZZA"], ["#111", "#f2c500", "GT3"], ["#0b6b3a", "#fff", "TOSA"], ["#1d3557", "#fff", "EMILIA-ROMAGNA"]],
    fuelLap: 2.45, qt: [[0.9, 111.08], [0.96, 104.04], [0.99, 100.97], [1.05, 100.12]], dailyRef: {"lap": 100.6, "sec": [33.1, 36.2, 31.4]},
    mapLabels: [["Tamburello", 570, 1], ["Villeneuve", 1150, 1], ["Tosa", 1480, 1], ["Piratella", 2110, 1], ["Acque Minerali", 2590, -1], ["Variante Alta", 3130, 1], ["Rivazza", 3960, 1]],
    pitHint: "keep right after Rivazza", wingNote: "More wing: more grip at Piratella and Acque Minerali, less top speed on the run to Tamburello.",
    win: "VICTORY AT IMOLA", champ: "Imola GT3 Championship", flag: ["#009246", "#f4f4f1", "#ce2b37"], turns: 19,
    help: { p1: "Imola is an old-school circuit that runs anticlockwise through a park on the edge of the town. It is narrow, it climbs and drops, and the walls and gravel are close, so a clean lap is worth more here than a brave one.",
      p2: "Three chicanes break up the fast parts: <b>Tamburello</b>, <b>Villeneuve</b> and <b>Variante Alta</b>. Use the kerbs, but not all of them. <b>Tosa</b> is a long uphill hairpin and the first good passing place. <b>Piratella</b> is a blind, fast left over the top of the hill, and <b>Acque Minerali</b> drops into a dip and climbs out again. <b>Rivazza</b> is two lefts: brake downhill for the first and be patient, because the second leads onto the longest flat-out stretch.",
      elev: "From Tosa the lap climbs to Piratella, falls into the hollow at Acque Minerali, climbs again to Variante Alta and then runs all the way down to Rivazza.",
      pit: "Keep right after Rivazza" },
  },
  barcelona: {
    id: 'barcelona', name: "Barcelona", full: "Circuit de Barcelona-Catalunya", km: '4.66 km', title: "BARCELONA GT3",
    geom: { center: BARCELONA_CENTER, lineD: null, startS: 0, hClamp: [-99, 480], sausage: /$^/, sausageNot: null, hilly: true, trail: 0.8 },
    assets: { env: 'assets/barcelona/env.json', lc: 'assets/barcelona/landcover.png' },
    pit: { kind: "poly", side: 1, s0: 4319.1, span: 956.0, sLine: 4489.1, sOut: 413.0, smooth: 60, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 54.0, boxN: 12, boxStep: 20,
      pts: [["sd", 4319.1, 3.6], ["sd", 4354.1, 5.6], ["sd", 4389.1, 9.8], ["sd", 4429.1, 13.6], ["sd", 4479.1, 13.5], ["sd", 4549.1, 13.3], ["sd", 4629.1, 13.7], ["sd", 34.0, 14.7], ["sd", 114.0, 15.2], ["sd", 194.0, 15.4], ["sd", 258.0, 15.4], ["sd", 310.0, 15.4], ["sd", 360.0, 15.0], ["sd", 410.0, 14.4], ["sd", 450.0, 13.0], ["sd", 490.0, 11.2], ["sd", 530.0, 9.0], ["sd", 570.0, 6.8], ["sd", 610.0, 5.0], ["sd", 640.0, 3.8]],
      walls: [[4429.1, 4629.1, 9.1, 0], [4629.1, 4634.5, 9.6, 0], [0, 24.0, 9.6, 0], [24.0, 197.0, 10.8, 1], [198.0, 358.0, 10.8, 1], [358.0, 403.0, 10.4, 0]] },
    sect: [1600, 3110], secNames: ["Turns 1 to 3", "Turns 4 to 9", "The stadium and the last corners"], sMain: [4490, 560],
    boards: [["#c8102e", "#ffd400", "CATALUNYA"], ["#111", "#fff", "BARCELONA"], ["#111", "#f2c500", "GT3"], ["#f4f4f0", "#c8102e", "MONTMEL\u00d3"], ["#1d3557", "#fff", "TURN 9"]],
    fuelLap: 2.35, qt: [[0.9, 110.9], [0.96, 104.41], [0.99, 101.58], [1.05, 100.72]], dailyRef: {"lap": 101.2, "sec": [30.0, 36.5, 34.9]},
    mapLabels: [["Turn 1", 910, -1], ["Turn 3", 1310, -1], ["Turn 4", 1855, -1], ["Turn 5", 2200, 1], ["Turn 7", 2620, -1], ["Turn 9", 2970, -1], ["Turn 10", 3620, 1], ["Turn 12", 3850, 1], ["Last corners", 4250, -1]],
    pitHint: "keep right out of the last corner", wingNote: "More wing: more grip in Turn 3, Turn 9 and the last corners, less top speed on the long start straight.",
    win: "VICTORY IN BARCELONA", champ: "Barcelona GT3 Championship", flag: ["#c60b1e", "#ffc400", "#c60b1e"], turns: 14,
    help: { p1: "The circuit north of Barcelona has a bit of everything: a very long straight, long fast bends and a slow last sector. It is wide and well known as a test track, because a car that is quick here is quick almost anywhere. This is the layout without the old chicane before the last corner.",
      p2: "Brake late and downhill for <b>Turn 1</b>, the best passing place, and flow through Turn 2 into <b>Turn 3</b>, a right that seems to go on for ever: hold one steady line and look after the front tyres. <b>Turn 5</b> falls away as you turn in. <b>Turn 9</b> is fast, uphill and blind. After the back straight comes the slow stadium part, then two fast rights to finish: get on the power early, since the longest straight of the lap follows.",
      elev: "The start straight runs downhill to Turn 1. The road climbs through Turn 3 and Turn 4, drops to Turn 5, climbs again to Turn 9 and falls down the back straight.",
      pit: "Keep right out of the last corner" },
  },
  zandvoort: {
    id: 'zandvoort', name: "Zandvoort", full: "Circuit Zandvoort", km: '4.26 km', title: "ZANDVOORT GT3",
    geom: { center: ZANDVOORT_CENTER, lineD: null, startS: 0, hClamp: [-99, 480], sausage: /$^/, sausageNot: null, hilly: true, trail: 0.8, bank: [[735, 842, 0.24], [3585, 3790, 0.3]] },
    assets: { env: 'assets/zandvoort/env.json', lc: 'assets/zandvoort/landcover.png' },
    pit: { kind: "poly", side: 1, s0: 3968.3, span: 777.6, sLine: 4071.3, sOut: 314.0, smooth: 60, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 4191.9, boxN: 12, boxStep: 16,
      pts: [["sd", 3968.3, 3.6], ["sd", 3998.3, 5.2], ["sd", 4026.3, 7.8], ["sd", 4056.3, 11.0], ["sd", 4086.3, 13.0], ["sd", 4117.9, 12.8], ["sd", 4159.9, 12.4], ["sd", 4209.9, 12.2], ["sd", 104.0, 12.2], ["sd", 174.0, 12.0], ["xy", -212, 370], ["xy", -207.5, 383], ["xy", -202.5, 397], ["xy", -198, 409], ["xy", -193, 420], ["xy", -187.5, 431], ["xy", -181, 440], ["xy", -172.5, 447], ["xy", -160, 450], ["xy", -149, 447.8], ["xy", -140, 441.5], ["xy", -133.5, 433], ["xy", -130, 422], ["xy", -130, 411], ["xy", -133, 400], ["xy", -137, 390], ["xy", -141, 379.5], ["xy", -145, 368.5], ["xy", -149, 357], ["sd", 490.0, 4.4], ["sd", 520.0, 3.6]],
      walls: [[4078.3, 4099.3, 8.2, 0], [4099.9, 4183.9, 8.2, 0], [4183.9, 4225.3, 8.2, 1], [0, 174.0, 8.2, 1], [174.0, 329.0, "1.4", 0]] },
    sect: [1290, 2600], secNames: ["Tarzan and Hugenholtz", "Scheivlak to Turn 10", "The chicane and Luyendyk"], sMain: [3960, 250],
    boards: [["#ff6a00", "#fff", "ZANDVOORT"], ["#f4f4f0", "#1d3557", "TARZAN"], ["#111", "#f2c500", "GT3"], ["#1d3557", "#fff", "NOORDZEE"], ["#ff6a00", "#111", "SCHEIVLAK"]],
    fuelLap: 2.15, qt: [[0.9, 105.89], [0.96, 99.76], [0.99, 97.23], [1.05, 96.42]], dailyRef: {"lap": 96.8, "sec": [30.4, 31.3, 35.2]},
    mapLabels: [["Tarzan", 320, 1], ["Hugenholtz", 790, -1], ["Scheivlak", 1640, 1], ["Masters", 2170, -1], ["Turn 10", 2430, 1], ["Hans Ernst", 3080, 1], ["Luyendyk", 3680, -1]],
    pitHint: "keep right out of Luyendyk", wingNote: "More wing: more grip at Scheivlak and through the dunes, less top speed up to Tarzan.",
    win: "VICTORY AT ZANDVOORT", champ: "Zandvoort GT3 Championship", flag: ["#ae1c28", "#f4f4f1", "#21468b"], turns: 14,
    help: { p1: "Zandvoort winds through sand dunes beside the North Sea. It is short, narrow and very fast, with two steeply banked corners. Sand lies just off the road, so stay inside the lines.",
      p2: "<b>Tarzan</b>, at the end of the straight, is the classic passing place: a wide hairpin with several lines through it. <b>Hugenholtz</b> is a banked hairpin, steep enough to hold you: go in high and drop down to the inside. The road then runs flat out over the dunes to <b>Scheivlak</b>, a fast, blind right that needs courage. The <b>Hans Ernst</b> chicane is the last heavy stop. <b>Luyendyk</b> is banked by about 18 degrees and is taken flat out.",
      elev: "The dunes give the lap many small rises and dips rather than one big hill. The height data here is smooth, so the smallest humps are missing.",
      pit: "Keep right out of the last banked corner" },
  },
  bathurst: {
    id: 'bathurst', name: "Bathurst", full: "Mount Panorama, Bathurst", km: '6.21 km', title: "BATHURST GT3",
    geom: { center: BATHURST_CENTER, lineD: null, startS: 0, hClamp: [-99, 480], sausage: /$^/, sausageNot: null, hilly: true, trail: 0.8 },
    assets: { env: 'assets/bathurst/env.json', lc: 'assets/bathurst/landcover.png' },
    pit: { kind: "poly", side: -1, s0: 5593.2, span: 940.5, sLine: 6005.2, sOut: 185.0, smooth: 24, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 6043.2, boxN: 12, boxStep: 20,
      pts: [["sd", 5593.2, -2.6], ["sd", 5673.2, -3.4], ["sd", 5733.2, -3.9], ["xy", 547.5, 870], ["xy", 549.5, 900], ["xy", 550.7, 920], ["xy", 551.8, 940], ["xy", 552, 960], ["xy", 550.5, 969], ["xy", 546.5, 975], ["xy", 540.5, 978.5], ["xy", 535, 984], ["xy", 530, 990.5], ["xy", 524, 997], ["xy", 517, 1001], ["xy", 508, 1004.5], ["xy", 499, 1009], ["xy", 491, 1015.5], ["xy", 484, 1021.5], ["xy", 476, 1025.8], ["xy", 465, 1029], ["sd", 6033.2, -13.6], ["sd", 6063.2, -13.2], ["sd", 6133.2, -13.2], ["sd", 80.0, -13.2], ["sd", 160.0, -13.2], ["xy", 120, 1088], ["xy", 110, 1086.6], ["xy", 100, 1083.6], ["xy", 92, 1079.2], ["xy", 84, 1072.8], ["xy", 78, 1065], ["xy", 74.5, 1057], ["xy", 72.8, 1048], ["xy", 71, 1038], ["xy", 67.8, 1021], ["xy", 63, 1002], ["sd", 335.0, -4.8], ["sd", 358.0, -3.8]],
      walls: [[5999.2, 6033.2, 8.0, 0], [6033.2, 6155.2, 8.0, 1], [6155.7, 6175.1, 7.6, 1], [0, 164.0, 7.6, 1], [164.0, 186.0, 7.2, 0]] },
    sect: [1850, 3850], secNames: ["Mountain Straight and the Cutting", "Across the top and down the Esses", "Conrod Straight and the Chase"], sMain: [6000, 170],
    boards: [["#00843d", "#ffcd00", "BATHURST"], ["#f4f4f0", "#111", "MOUNT PANORAMA"], ["#111", "#f2c500", "GT3"], ["#c8102e", "#fff", "THE CHASE"], ["#1d3557", "#fff", "CONROD"]],
    fuelLap: 3.1, qt: [[0.9, 133.62], [0.96, 125.03], [0.99, 121.27], [1.05, 120.18]], dailyRef: {"lap": 120.9, "sec": [37.2, 42.5, 41.2]},
    mapLabels: [["Hell Corner", 228, -1], ["Griffins", 1390, -1], ["The Cutting", 1840, -1], ["Reid Park", 2080, 1], ["McPhillamy", 2830, 1], ["Skyline", 3150, 1], ["The Dipper", 3390, -1], ["Forrest's Elbow", 3720, 1], ["The Chase", 5400, 1], ["Murray's", 5910, 1]],
    pitHint: "keep left before Murray's Corner", wingNote: "More wing: more grip across the mountain, less top speed on Conrod Straight.",
    win: "VICTORY AT BATHURST", champ: "Bathurst GT3 Championship", flag: ["#012169", "#f4f4f1", "#e4002b"], turns: 23,
    help: { p1: "Mount Panorama is a public road that climbs a mountain, runs along the top between concrete walls and dives back down. There is almost no run-off up there: a small mistake on the mountain ends in the wall. Learn it slowly.",
      p2: "<b>Hell Corner</b> leads onto Mountain Straight. <b>The Cutting</b> is steep, tight and uphill, and passing there rarely works. Across the top, <b>Sulman Park</b> and <b>McPhillamy</b> are fast and blind. At <b>Skyline</b> the road falls away in front of you: brake before the crest, then place the car carefully through <b>The Esses</b> and <b>The Dipper</b>. A clean <b>Forrest's Elbow</b> sets your speed all the way down <b>Conrod Straight</b>. <b>The Chase</b> starts with a very fast right and a hard stop, the best passing place.",
      elev: "The lap climbs about 175 metres from the pit straight to the top of the mountain, at up to 1 in 6, and drops all of it again between Skyline and the end of Conrod Straight.",
      pit: "Keep left on the approach to Murray's Corner; the pits are on the left here" },
  },
  lemans: {
    id: 'lemans', name: "Le Mans", full: "Circuit de la Sarthe, Le Mans", km: '13.63 km', title: "LE MANS GT3",
    geom: { center: LEMANS_CENTER, lineD: null, startS: 0, hClamp: [-99, 480], sausage: /$^/, sausageNot: null, hilly: true, trail: 0.8 },
    assets: { env: 'assets/lemans/env.json', lc: 'assets/lemans/landcover.png' },
    pit: { kind: "poly", side: 1, s0: 12695.1, span: 1602.0, sLine: 13325.1, sOut: 240.0, smooth: 40, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 13435.1, boxN: 12, boxStep: 20,
      pts: [["sd", 12695.1, 2.0], ["sd", 12795.1, 3.0], ["sd", 12875.1, 3.8], ["sd", 12940.1, 4.0], ["sd", 12960.1, 6.0], ["xy", -801.6, 666.9], ["xy", -810.3, 695.3], ["xy", -816.0, 726.7], ["xy", -827.0, 740.8], ["xy", -844.4, 748.6], ["xy", -856.4, 762.7], ["xy", -861.2, 782.1], ["xy", -863.9, 812.1], ["xy", -871.4, 851.0], ["xy", -876.8, 877.9], ["xy", -885.2, 897.4], ["xy", -895.4, 910.9], ["sd", 13297.1, 21.5], ["sd", 13325.1, 17.6], ["sd", 13365.1, 17.4], ["sd", 13435.1, 17.2], ["sd", 13515.1, 16.9], ["sd", 75.0, 16.8], ["sd", 155.0, 16.6], ["sd", 205.0, 16.0], ["sd", 245.0, 14.8], ["sd", 295.0, 14.6], ["sd", 335.0, 15.6], ["sd", 375.0, 17.8], ["sd", 435.0, 18.4], ["sd", 535.0, 18.6], ["sd", 635.0, 18.4], ["sd", 667.0, 17.6], ["sd", 687.0, 14.8], ["sd", 707.0, 10.6], ["sd", 730.0, 6.8], ["sd", 755.0, 4.6], ["sd", 775.0, 3.8]],
      walls: [[13327.1, 13425.1, 9.6, 0], [13425.1, 13521.5, 10.4, 1], [0, 54.0, 10.4, 1], [55.0, 150.0, 10.4, 1], [150.0, 241.0, 8.8, 0]] },
    sect: [4120, 8000], secNames: ["Dunlop, Tertre Rouge and the first chicane", "The Hunaudi\u00e8res straight and Mulsanne", "Indianapolis, the Porsche Curves and the Ford chicanes"], sMain: [13290, 330],
    boards: [["#1d3557", "#fff", "LA SARTHE"], ["#f4f4f0", "#c8102e", "LE MANS"], ["#111", "#f2c500", "GT3"], ["#0b6b3a", "#fff", "MULSANNE"], ["#c8102e", "#fff", "ARNAGE"]],
    fuelLap: 6.7, qt: [[0.9, 258.63], [0.96, 242.01], [0.99, 235.0], [1.05, 233.33]], dailyRef: {"lap": 234.6, "sec": [73.0, 65.5, 96.2]},
    mapLabels: [["Dunlop", 710, 1], ["Tertre Rouge", 1750, 1], ["Chicane 1", 3960, 1], ["Chicane 2", 5950, -1], ["Mulsanne", 7560, 1], ["Indianapolis", 9630, 1], ["Arnage", 9960, 1], ["Porsche Curves", 11580, -1], ["Ford", 13100, 1]],
    pitHint: "keep right before the Ford chicanes", wingNote: "Less wing pays here: more than half the lap is flat out. Too little makes the Porsche Curves hard work.",
    win: "VICTORY AT LE MANS", champ: "Le Mans GT3 Championship", flag: ["#0055a4", "#f4f4f1", "#ef4135"], turns: 38,
    help: { p1: "The Circuit de la Sarthe is 13.6 kilometres long, and most of it is ordinary public road for the rest of the year. A lap takes a GT3 car about four minutes, more than half of it at full throttle. Slipstream and top speed count for more here than anywhere else.",
      p2: "After the start the road climbs to the <b>Dunlop</b> chicane and falls through the Esses to <b>Tertre Rouge</b>, the corner that matters most, because the long Hunaudi\u00e8res straight follows. Two chicanes break the straight: brake from top speed and use the marker boards. <b>Mulsanne</b> is a slow right with an awkward kinked approach. <b>Indianapolis</b> is a fast right into a banked left, then comes <b>Arnage</b>, the slowest corner. The <b>Porsche Curves</b> are fast and lined with walls. The <b>Ford</b> chicanes finish the lap.",
      elev: "The circuit is nearly flat apart from the climb to the Dunlop bridge and the drop through the Esses, with one gentle crest before Mulsanne.",
      pit: "Keep right before the Ford chicanes" },
  },
  nordschleife: {
    id: 'nordschleife', name: "Nordschleife", full: "N\u00fcrburgring Nordschleife", km: '20.8 km', title: "NORDSCHLEIFE GT3",
    geom: { center: NORDSCHLEIFE_CENTER, lineD: null, startS: 0, hClamp: [-99, 480], sausage: /$^/, sausageNot: null, hilly: true, trail: 0.8, bank: [[11880, 11992, 0.16], [16775, 16835, 0.1]] },
    assets: { env: 'assets/nordschleife/env.json', lc: 'assets/nordschleife/landcover.png' },
    pit: { kind: "poly", side: 1, s0: 20278.0, span: 580.0, sLine: 20463.0, sOut: 80.0, smooth: 34, half: 3.6, boxShift: 2.0, fastShift: -1.5, boxS: 20574.0, boxN: 12, boxStep: 13,
      pts: [["sd", 20278.0, 1.0], ["sd", 20338.0, 1.4], ["sd", 20378.0, 1.8], ["sd", 20418.0, 2.2], ["sd", 20438.0, 3.4], ["sd", 20458.0, 6.0], ["sd", 20480.0, 7.9], ["sd", 20518.0, 8.3], ["sd", 20548.0, 8.4], ["sd", 20568.0, 9.2], ["sd", 20593.0, 11.0], ["sd", 20623.0, 12.6], ["sd", 20648.0, 13.2], ["sd", 50.0, 13.0], ["sd", 70.0, 10.4], ["sd", 90.0, 8.4], ["sd", 115.0, 7.0], ["sd", 140.0, 5.4], ["sd", 165.0, 4.2], ["sd", 190.0, 3.4]],
      walls: [[20454.0, 20667.4, ".7", 0], [0, 86.0, ".7", 0]] },
    sect: [6300, 13180], secNames: ["Hatzenbach to Metzgesfeld", "Kallenhard to Hohe Acht", "Wippermann to Hohenrain"], sMain: [20600, 150],
    boards: [["#111", "#fff", "NORDSCHLEIFE"], ["#c8102e", "#fff", "EIFEL"], ["#111", "#f2c500", "GT3"], ["#0b6b3a", "#fff", "KARUSSELL"], ["#f4f4f0", "#111", "ADENAU"]],
    fuelLap: 10.4, qt: [[0.9, 443.02], [0.96, 415.65], [0.99, 404.42], [1.05, 401.1]], dailyRef: {"lap": 404.0, "sec": [122.5, 142.3, 139.3]},
    mapLabels: [["Hatzenbach", 800, 1], ["Flugplatz", 2300, 1], ["Aremberg", 3810, 1], ["Adenauer Forst", 5100, -1], ["Wehrseifen", 7330, 1], ["Bergwerk", 8840, 1], ["Karussell", 11940, -1], ["Br\u00fcnnchen", 14100, 1], ["Pflanzgarten", 14900, 1], ["D\u00f6ttinger H\u00f6he", 18700, 1]],
    pitHint: "keep right after Hohenrain", wingNote: "A balanced setup works best: grip for the forest, but the last three kilometres are flat out.",
    win: "VICTORY ON THE NORDSCHLEIFE", champ: "Nordschleife GT3 Championship", flag: ["#1a1a1a", "#dd0000", "#ffce00"], turns: 73,
    help: { p1: "The old Nordschleife is a 20.8 kilometre lap through the Eifel forest, with more corners than you will remember on your first evening. The guard rails stand close to the road the whole way round. This is the closed loop on its own, with the start on the old pit straight.",
      p2: "Learn it in pieces. <b>Hatzenbach</b> is a chain of quick bends in the trees. <b>Flugplatz</b> and <b>Schwedenkreuz</b> are fast, over crests that lighten the car. <b>Fuchsr\u00f6hre</b> dives into a dip and shoots up to <b>Adenauer Forst</b>, which catches everyone once. From <b>Breidscheid</b> the road climbs for five kilometres to the <b>Karussell</b>: drop into its banked concrete and let it carry you round. <b>Br\u00fcnnchen</b> and <b>Pflanzgarten</b> are rolling and blind. After <b>Galgenkopf</b> comes the long straight at <b>D\u00f6ttinger H\u00f6he</b>. Brake early for anything you cannot see over.",
      elev: "Nearly 290 metres separate the lowest point at Breidscheid from the highest at the Hohe Acht. Crests lift the car and dips press it down: both change how much grip you have.",
      pit: "Keep right after Hohenrain" },
  },
  // <<<
};
// settings measured along each centreline live beside it
for (const [id, f] of Object.entries({ silverstone: fixsilverstone, suzuka: fixsuzuka, nurburgring: fixnurburgring, imola: fiximola, barcelona: fixbarcelona, zandvoort: fixzandvoort, bathurst: fixbathurst, lemans: fixlemans, nordschleife: fixnordschleife })) { const d = TRACKS[id], { geom, ...rest } = f; Object.assign(d.geom, geom); Object.assign(d, rest); }

// Which circuit this page load builds: the URL (#spa, #monza), else the last one chosen.
export function pickTrack(saved) {
  const h = (location.hash || '').replace('#', '');
  if (TRACKS[h]) return TRACKS[h];
  return TRACKS[saved] || TRACKS.monza;
}
