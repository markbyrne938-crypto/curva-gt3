// Career, team and endurance-event rules that are only data and sums: calendars, the plan of each round, sponsor goals,
// team facilities, teams of two or three, and the events where drivers share a car.
export const CALS = [
  ['Club Cup', ['monza', 'silverstone', 'barcelona', 'imola', 'zandvoort', 'spa']],
  ['Continental Series', ['imola', 'nurburgring', 'spa', 'barcelona', 'suzuka', 'lemans']],
  ['World Tour', ['bathurst', 'suzuka', 'silverstone', 'zandvoort', 'lemans', 'nordschleife']],
];
export const calFor = (season) => CALS[(season - 1) % CALS.length];
const hash = (n) => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };
// the conditions of a round are the same every time it is looked at: they come from the season and the round
export function roundPlan(season, round) {
  const a = hash(season * 97 + round * 13), b = hash(season * 31 + round * 71 + 5), last = round === 6;
  const weather = round === 1 ? 'dry' : a < 0.42 ? 'dry' : a < 0.6 ? 'overcast' : a < 0.75 ? 'changeable' : a < 0.88 ? 'local' : 'wet';
  const tod = last ? 'd2n' : b < 0.3 ? 'afternoon' : b < 0.5 ? 'midday' : b < 0.68 ? 'morning' : b < 0.88 ? 'evening' : 'dusk';
  return { weather, tod, long: last, start: hash(season * 7 + round) < 0.4 ? 'rolling' : 'standing' };
}
export const GOALS = [
  ['clean', 'no contact all race', (r) => !r.knocks], ['limits', 'no track limits warnings', (r) => !r.limits], ['gain', 'gain 3 places from your grid slot', (r) => r.grid - r.p >= 3 || (r.grid <= 3 && r.p === 1)],
  ['mate', 'finish ahead of your team-mate', (r) => r.mate > r.p], ['fast', 'a best lap in the top three of the race', (r) => r.fastRank <= 3], ['gap', 'finish within 15 seconds of the winner', (r) => r.gap <= 15],
];
export const goalFor = (season, round) => GOALS[Math.floor(hash(season * 53 + round * 29 + 3) * GOALS.length)];
export const PRIZE = (p, tier) => Math.max(4, 40 - 4 * (p - 1)) + tier * 8;
// what a team can spend its money on. Small gains: they help, they do not win races alone
export const UPG = [
  ['crew', 'Pit crew', 'Stops 6% quicker for each step', [60, 110, 180]],
  ['tyre', 'Tyre engineer', 'Tyres start warmer and wear 6% slower for each step', [60, 110, 180]],
  ['shop', 'Bodywork', '15% less damage from a knock for each step', [40, 80, 140]],
  ['fuel', 'Engine mapping', 'Uses 3% less fuel for each step', [40, 80, 140]],
];
// ---------- teams ----------
export const TEAM_NAMES = ['Vantaro Corse', 'Halcyon', 'Northgate GT', 'Copperhill', 'Larkspur Racing', 'Orben Sport', 'Kestrel', 'Brightwater', 'Ardmoor', 'Solenne', 'Tidewell', 'Ironbridge'];
export const TEAM_COLS = ['#d0021b', '#f4f4f1', '#0f8a4b', '#ff7a00', '#1f5fd6', '#8a2be2', '#00a3b4', '#f5c400', '#5a6472', '#e04f9b', '#6cbf3a', '#b5471b'];
// drivers in order of pace, dealt out to and fro so that the teams come out even; mine: { name, col }
export function teamsOf(names, size, mine, mate) {
  const nT = Math.max(2, Math.floor(names.length / size)), out = {}, T = Array.from({ length: nT }, () => []), list = names.filter((n) => n !== 'You' && n !== mate);
  let me = Math.min(nT - 1, Math.floor(nT / 2)); T[me].push('You'); if (mate) T[me].push(mate);
  let k = 0, dir = 1; for (const n of list) { let guard = 0; while (T[k].length >= size && guard++ < nT * 2) { k += dir; if (k < 0 || k >= nT) { dir = -dir; k += dir; } } if (T[k].length >= size) break; T[k].push(n); k += dir; if (k < 0 || k >= nT) { dir = -dir; k += dir; } }
  let q = 0; T.forEach((t, i) => { let name, col; if (i === me) { name = mine.name; col = mine.col; } else { while (TEAM_NAMES[q] === mine.name || TEAM_COLS[q].toLowerCase() === mine.col.toLowerCase()) q++; name = TEAM_NAMES[q % 12]; col = TEAM_COLS[q % 12]; q++; } for (const n of t) out[n] = { id: i, name, col, me: i === me }; });
  return out; // drivers left over race for themselves
}
export function teamTable(of, pts) { // pts: { driver: points }
  const m = new Map(); for (const n in of) { const t = of[n], e = m.get(t.id) || { name: t.name, col: t.col, me: t.me, pts: 0, who: [] }; e.pts += pts[n] || 0; e.who.push(n); m.set(t.id, e); }
  return [...m.values()].sort((a, b) => b.pts - a.pts || (b.me ? 1 : 0) - (a.me ? 1 : 0));
}
// ---------- events ----------
// len: minutes on the clock; hours: what they stand for. In these you share the car with a co-driver.
export const EVENTS = [
  { id: 'lm', trk: 'lemans', title: 'Le Mans, round the clock', len: 24, hours: 24, tod: 'h24', weather: 'changeable', rivals: 19, field: 'multi', co: ['Marchetti', 'Osei'] },
  { id: 'sp', trk: 'spa', title: 'Spa, round the clock', len: 24, hours: 24, tod: 'h24', weather: 'local', rivals: 23, field: 'multi', co: ['Lindholm', 'Pereira'] },
  { id: 'ns', trk: 'nordschleife', title: 'Nordschleife, round the clock', len: 30, hours: 24, tod: 'h24', weather: 'local', rivals: 23, field: 'multi', co: ['Bergmann', 'Adeyemi'] },
  { id: 'bt', trk: 'bathurst', title: 'Bathurst, dawn to dusk', len: 20, hours: 12, tod: 'n2d', weather: 'dry', rivals: 15, field: 'mixed', co: ['Calloway', 'Nakata'] },
  { id: 'sz', trk: 'suzuka', title: 'Suzuka, into the dark', len: 20, hours: 10, tod: 'd2n', weather: 'overcast', rivals: 19, field: 'multi', co: ['Ishida', 'Romero'] },
  { id: 'mz', trk: 'monza', title: 'Monza team sprint', laps: '5', tod: 'afternoon', weather: 'dry', rivals: 11, field: 'mixed', teams: '3' },
  { id: 'sv', trk: 'silverstone', title: 'Silverstone team cup', laps: '5', tod: 'morning', weather: 'changeable', rivals: 15, field: 'mixed', teams: '2' },
  { id: 'im', trk: 'imola', title: 'Imola team relay in the rain', laps: '5', tod: 'evening', weather: 'wet', rivals: 11, field: 'mixed', teams: '3' },
];

// ---------- scheduled races and ratings ----------
// Every 20 minutes there is a race at the next circuit of a shuffled list: worked out from the clock, the same for everyone.
export const SLOT = 20 * 60000;
export function slotRace(k, ids, laps) { // k: number of the slot; ids: circuits; laps(id): laps for about eight minutes
  const n = ids.length, block = Math.floor(k / n), l = ids.slice(); for (let i = n - 1; i > 0; i--) { const j = Math.floor(hash(block * 101 + i * 7 + 11) * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  const id = l[((k % n) + n) % n]; return { k, at: k * SLOT, id, laps: laps(id) };
}
// Elo over every pair of finishers; me and others: { s, ahead: did they beat me }
export function skillAfter(s, n, others) { if (!others.length) return s; let d = 0; for (const o of others) d += (o.ahead ? 0 : 1) - 1 / (1 + Math.pow(10, (o.s - s) / 400)); return Math.max(100, Math.min(4000, s + (n < 10 ? 48 : 24) * d / Math.sqrt(others.length))); }
// safety: a moving average of how clean the driving is; bad: contacts and track limits warnings; km driven
export const safetyAfter = (f, bad, km) => { const clean = Math.max(0, 100 - 260 * bad / Math.max(6, km)), k = Math.min(0.35, km / 90); return Math.max(0, Math.min(100, f + (clean - f) * k)); };
export const safetyName = (f) => (f >= 85 ? 'Very clean' : f >= 65 ? 'Clean' : f >= 40 ? 'Rough' : 'Dangerous');
