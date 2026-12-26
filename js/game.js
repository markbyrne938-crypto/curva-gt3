// GT3 at Monza and Spa-Francorchamps — game shell: menus, race/time-trial logic, camera, HUD, render loop.
import { buildTrack, sample, locate, surfaceHeight, roadSlope, worldHeight, surfaceAt } from './track.js';
import { CARS, CLUB, carById } from './cars.js';
import { Online } from './online.js';
import { Car, GT3, speedProfile, carFromSetup, SETUP_DEFAULT, hotPressure } from './physics.js';
import { buildWorld, TOD, TOD_HOUR, todAt } from './world.js';
import { Weather, WEATHER, rng } from './weather.js';
import { Pacer } from './pace.js';
import { makeCockpit, drawDash, drawMirror, turnWheel, EYE } from './cockpit.js';
import { Post } from './post.js';
import { Engineer } from './engineer.js';
import { makePodium, stepPodium } from './podium.js';
import { makeCar, setCarFar, repaint, LIVERIES, setBrakeLights, setDiscGlow, makeBlob, setCarEnvironment, makeCrew, addLightBar, flashLightBar, setCarLights } from './car.js';
import { RaceControl, SECT } from './race.js';
import { Recorder, buildTVCams, buildCornerCams, replayCamera, nextMode, CAM_NAMES } from './replay.js';
import { AICar, resolveContacts, aeroInteractions } from './ai.js';
import { CarAudio } from './audio.js';
import { Commentator } from './commentary.js';
import { Input } from './input.js';
import { CarFX } from './fx.js';
import { serviceTime, buildPit, pitDrive, pitStep, maybeEnterPit } from './pit.js';
import { TRACKS, pickTrack } from './tracks.js';
import { OUTLINES } from './outlines.js';
import { Studio, cleanArt } from './studio.js';
import { Profile, ACH } from './profile.js';
import { Photo } from './photo.js';
import { standalone, canInstall, install, installHelp, saveAll, offlineOk } from './app.js';
import { LANGS, setLang, tr, langNow, guessLang } from './i18n.js';
import { lapOk, lapFacts } from './verify.js';
import { CALS, calFor, roundPlan, goalFor, PRIZE, UPG, teamsOf, teamTable, EVENTS, SLOT, slotRace, skillAfter, safetyAfter, safetyName } from './career.js';

const THREE = window.THREE;
// everything that takes graphics memory: the renderer listens for the 'dispose' of each thing it uploads, so that is
// where it is noted. A change of circuit releases the lot; what is still wanted uploads itself again.
const onGpu = new Set();
if (THREE) { const P = THREE.EventDispatcher.prototype, add = P.addEventListener, rem = P.removeEventListener;
  P.addEventListener = function (type, fn) { if (type === 'dispose') onGpu.add(this); return add.call(this, type, fn); };
  P.removeEventListener = function (type, fn) { if (type === 'dispose') onGpu.delete(this); return rem.call(this, type, fn); }; }
async function start(carry = {}) {
const $ = (id) => document.getElementById(id);
const loadTxt = $('loadTxt');
// Everything below belongs to one circuit. Changing circuit stops it, frees its graphics memory and starts again in the
// same page: the picture, the sound and full screen carry on (carry = { renderer, audio, touched }).
const life = new AbortController(); let dead = false, ticker = 0;
const listen = (el) => ({ addEventListener: (type, fn, o) => el.addEventListener(type, fn, Object.assign({}, typeof o === 'object' ? o : { capture: !!o }, { signal: life.signal })) });

if (!THREE) {
  loadTxt.textContent = 'The 3D engine could not be loaded. Check your connection and reload.';
  throw new Error('THREE missing');
}

// ---------- settings ----------
const COLORS = ['#d0021b', '#f5c400', '#1f5fd6', '#f4f4f1', '#1a1a1a', '#0f8a4b', '#ff7a00', '#8a2be2'];
const DEFAULTS = {
  fps: '60', effects: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'off' : 'on', camMove: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'calm' : 'normal', diag: 'off', livery: 'twin', color2: '#f2f2ee',   car: 'v8', field: 'mixed',   steerMode: 'drag', steerFine: 'normal', pedals: 'slide', side: 'right', autoGas: 'off', ctlSize: 100, ctlUp: 0, steerSens: 80, steerSmooth: 18, tiltRange: 28, tiltZero: 0, tiltSign: 1, tiltCal: false, gears: 'auto', abs: 'on', tc: '2', stability: 'on', line: '1', camera: '0',
  lang: guessLang(), laps: '3', teams: '1', rivals: '9', difficulty: '0.965', grid: 'back', start: 'standing', radio: 'voice', units: 'kmh', level: 'custom', pitRule: '0', use: '1', pitTyres: '4', pitFuel: 'finish', pitRepair: 'on', pitCompound: 'auto', weather: 'dry', tod: 'afternoon', flags: 'on', cb: 'off', sound: 'on', music: 'menu', commentary: 'replay', vMaster: 100, vEng: 100, vFx: 100, vMusic: 45, vVoice: 100, vibrate: 'on', quality: 'high', color: COLORS[0],
};
// records that belong to one circuit are kept per circuit (Monza keeps its original keys)
const PER_TRACK = new Set(['setup', 'best2', 'sect1', 'champ1', 'daily1', 'ghostImp']);
let trackId = 'monza';
const skey = (k) => 'monzagt3.' + (trackId !== 'monza' && PER_TRACK.has(k) ? trackId + '.' : '') + k;
const store = {
  get(k, d) { try { const v = localStorage.getItem(skey(k)); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
  of(id, k) { try { return JSON.parse(localStorage.getItem('monzagt3.' + (id !== 'monza' ? id + '.' : '') + k)); } catch (_) { return null; } }, // another circuit's record
  set(k, v) { try { localStorage.setItem(skey(k), JSON.stringify(v)); } catch (_) {} },
};
const TRACK = pickTrack(store.get('track', 'monza'));
trackId = TRACK.id;
store.set('track', TRACK.id);
// the page's circuit: titles, flag and help text
{
  $('menuTitle').innerHTML = `CURVA GT3<small>${TRACK.full} · ${TRACK.km}</small>`;
  $('menuTurns').textContent = TRACK.turns;
  $('menuFlag').innerHTML = TRACK.flag.map((c) => `<i style="background:${c}"></i>`).join('');
  $('helpTitle').textContent = 'HOW TO DRIVE ' + TRACK.name.toUpperCase();
  if (TRACK.help) {
    $('help1').innerHTML = TRACK.help.p1; $('help2').innerHTML = TRACK.help.p2;
    $('helpElev').textContent = TRACK.help.elev; $('helpPit').textContent = TRACK.help.pit;
  }
  for (const e of document.querySelectorAll('.trkName')) e.textContent = TRACK.name;
  $('goTrack').querySelector('svg').innerHTML = `<path d="${OUTLINES[TRACK.id][0]}"/>`;
}
// the circuit picker: every circuit with its shape, size, climb and your best lap there
function renderTracks() {
  $('trkList').innerHTML = Object.values(TRACKS).map((d) => { const b = store.of(d.id, 'best2'); return `<button class="trkc" data-trk="${d.id}" aria-pressed="${d.id === TRACK.id}"><svg viewBox="0 0 100 64" aria-hidden="true"><path d="${OUTLINES[d.id][0]}"/></svg><b>${d.name}</b><small>${d.km} · ${d.turns} turns</small><small>${OUTLINES[d.id][1]} m of elevation</small><small>Best lap ${b && b.time ? fmt(b.time) : '—'}</small></button>`; }).join('');
}
const PF = new Profile(store, (a) => { PF.queue.push(a); });
const hot = null;
let S = Object.assign({}, DEFAULTS, store.get('settings', {}), (hot && hot.data && hot.data.settings) || {});
for (const k in S) if (!(k in DEFAULTS)) delete S[k];
// a daily challenge sets its own conditions for the session; they are never saved as the player's settings
const OV = { orig: null }; // the player's own values of the settings a challenge overrides
const ovOn = (o) => { if (!OV.orig) OV.orig = {}; for (const k in o) { if (!(k in OV.orig)) OV.orig[k] = S[k]; S[k] = o[k]; } }, ovOff = () => { if (OV.orig) { Object.assign(S, OV.orig); OV.orig = null; } };
const saveSettings = () => store.set('settings', Object.assign({}, S, OV.orig || {}));
if (hot && hot.snapshot) hot.snapshot(() => ({ settings: S }));

const PRESETS = {
  novice: { abs: 'on', tc: '2', stability: 'on', gears: 'auto', line: '2', pedals: 'simple' },
  intermediate: { abs: 'on', tc: '1', stability: 'off', gears: 'auto', line: '1', pedals: 'slide' },
  pro: { abs: 'off', tc: '0', stability: 'off', gears: 'manual', line: '0', pedals: 'slide' },
};
const SET_UI = [
  ['lang', 'Language', LANGS],
  ['level', 'Driving aids', [['novice', 'Novice'], ['intermediate', 'Intermediate'], ['pro', 'Pro'], ['custom', 'Custom']]],
  ['steerMode', 'Steering', [['drag', 'Drag'], ['buttons', 'Buttons'], ...(typeof DeviceMotionEvent !== 'undefined' && matchMedia('(pointer:coarse)').matches ? [['tilt', 'Tilt']] : [])]],
  ['steerSens', 'Steering travel', { range: [40, 150, 5], unit: 'px', hint: 'more travel means gentler steering', when: () => S.steerMode === 'drag' }],
  ['steerFine', 'Near the centre', [['direct', 'Direct'], ['normal', 'Normal'], ['fine', 'Extra fine']]],
  ['tiltRange', 'Tilt for full lock', { range: [12, 50, 1], unit: '°', hint: 'a bigger angle means gentler steering', when: () => S.steerMode === 'tilt' }],
  ['calib', 'Steering calibration', { act: () => [['calLap', 'Drive a calibration lap'], ...(S.steerMode === 'tilt' ? [['calTilt', 'Re-centre tilt']] : [])], when: () => S.steerMode !== 'buttons' }],
  ['autoGas', 'Throttle', [['off', 'By hand'], ['on', 'Automatic (you steer and brake)']]],
  ['pedals', 'Pedals', [['slide', 'Slide'], ['height', 'By height'], ['simple', 'On / off']]],
  ['side', 'Pedal position', () => [['right', 'Right'], ['left', 'Left'], ...(S.steerMode === 'tilt' ? [['split', 'Brake left, throttle right']] : [])]],
  ['ctlSize', 'Size of the controls', { range: [80, 140, 5], unit: '%', hint: 'pedals, steering buttons and paddles' }],
  ['ctlUp', 'Height of the controls', { range: [0, 90, 5], unit: 'px', hint: 'moves the controls up from the bottom edge' }],
  ['gears', 'Gearbox', [['auto', 'Automatic'], ['manual', 'Manual paddles']]],
  ['abs', 'ABS', [['on', 'On'], ['off', 'Off']]],
  ['tc', 'Traction control', [['2', 'High'], ['1', 'Low'], ['0', 'Off']]],
  ['stability', 'Stability aid', [['on', 'On'], ['off', 'Off']]],
  ['line', 'Racing line', [['0', 'Off'], ['1', 'Braking zones'], ['2', 'Full']]],
  ['camera', 'Camera', [['0', 'Chase'], ['4', 'Low chase'], ['1', 'Far chase'], ['2', 'Bonnet'], ['3', 'Cockpit']]],
  ['camMove', 'Camera movement', [['calm', 'Calm'], ['normal', 'Normal'], ['strong', 'Strong']]],
  ['laps', 'Race length', () => [...['1', '2', '3', '5', '10'].map((n) => [n, `${n} lap${n === '1' ? '' : 's'}, ${Math.max(1, Math.round(n * (TRACK.refLap || DAILY_REF.lap) * 1.04 / 60))} min`]), ['t20', '20 min'], ['t40', '40 min'], ['t60', '60 min']]],
  ['rivals', 'Rivals', [['5', '5'], ['9', '9'], ['11', '11'], ['15', '15'], ['19', '19'], ['23', '23']]],
  ['difficulty', 'Rival pace', [['0.93', 'Club'], ['0.965', 'Pro'], ['0.995', 'Elite']]],
  ['teams', 'Teams', [['1', 'Every driver alone'], ['2', 'Pairs'], ['3', 'Threes']]],
  ['grid', 'Start from', [['back', 'Back row'], ['middle', 'Middle'], ['pole', 'Pole']]],
  ['start', 'Start type', [['standing', 'Standing, five lights'], ['rolling', 'Rolling, two by two']]],
  ['car', 'Car', CARS.map((c) => [c.id, c.name])],
  ['field', 'Rival cars', [['mixed', 'All types'], ['same', 'Same as yours'], ['multi', 'Two classes: GT3 and GT4']]],
  ['color', 'Car colour', 'color'],
  ['color2', 'Second colour', 'color'],
  ['studio', 'Paint studio', { act: () => [['studio', 'Colours, number, stickers']], when: () => G.state === 'menu' }],
  ['livery', 'Paint scheme', () => liveries()],
  ['cb', 'Colours', [['off', 'Standard'], ['on', 'Colour-blind friendly']]],
  ['backup', 'Your progress', { act: () => [['backup', 'Move to another phone or browser']] }],
  ['offline', 'Offline play', { act: () => [['offline', 'Save all circuits']], when: () => offlineOk() }],
  ['install', 'Home screen', { act: () => [['install', 'Add the game']], when: () => !standalone() && (canInstall() || !!installHelp()) }],
  ['units', 'Units', [['kmh', 'km/h'], ['mph', 'mph']]],
  ['pitRule', 'Pit stop rule (races)', [['0', 'Free'], ['1', 'One mandatory stop']]],
  ['use', 'Tyre wear and fuel use', [['1', 'Real'], ['2', '×2'], ['4', '×4']]],
  ['pitTyres', 'At the stop: tyres', [['4', 'Four new'], ['0', 'Keep']]],
  ['pitFuel', 'At the stop: fuel', [['finish', 'To the finish'], ['0', 'None']]],
  ['pitRepair', 'At the stop: repairs', [['on', 'Repair damage'], ['off', 'No repairs']]],
  ['pitCompound', 'At the stop: tyre type', [['auto', 'Best for the track'], ['slick', 'Slicks'], ['wet', 'Wets']]],
  ['weather', 'Weather (races, weekends)', [['dry', 'Dry'], ['overcast', 'Overcast'], ['changeable', 'Changeable'], ['local', 'Local showers'], ['drying', 'Drying'], ['wet', 'Rain'], ['random', 'Random']]],
  ['tod', 'Time of day', [...Object.entries(TOD).map(([k, v]) => [k, v.label]), ['night', 'Night'], ['d2n', 'Day into night'], ['n2d', 'Night into day'], ['h24', 'A full day in one race']]],
  ['flags', 'Race control (races)', [['on', 'Flags, safety car, failures'], ['off', 'Off']]],
  ['radio', 'Engineer and spotter', [['voice', 'Voice and text'], ['text', 'Text only'], ['off', 'Off']]],
  ['commentary', 'Commentary', [['replay', 'Replays and podium'], ['live', 'Races too'], ['off', 'Off']]],
  ['sound', 'Sound', [['on', 'On'], ['off', 'Off']]],
  ['vMaster', 'Overall volume', { range: [0, 100, 5], unit: '%', hint: 'everything', when: () => S.sound === 'on' }],
  ['vEng', 'Engines', { range: [0, 100, 5], unit: '%', hint: 'your engine and the rivals', when: () => S.sound === 'on' }],
  ['vFx', 'Tyres, wind and crowd', { range: [0, 100, 5], unit: '%', hint: 'everything around the engines', when: () => S.sound === 'on' }],
  ['vVoice', 'Radio and commentary voices', { range: [0, 100, 5], unit: '%', hint: 'spoken messages', when: () => S.sound === 'on' }],
  ['music', 'Music', [['menu', 'In the menus'], ['always', 'Also while driving'], ['off', 'Off']]],
  ['vMusic', 'Music volume', { range: [0, 100, 5], unit: '%', hint: 'the music', when: () => S.sound === 'on' && S.music !== 'off' }],
  ...('vibrate' in navigator ? [['vibrate', 'Vibration', [['on', 'On'], ['off', 'Off']]]] : []),
  ['quality', 'Graphics', [['high', 'High'], ['low', 'Battery saver'], ['lite', 'Older phones']]],
  ['effects', 'Speed blur and glow', [['on', 'On'], ['off', 'Off']]],
  ['diag', 'Performance readout', [['off', 'Off'], ['on', 'On (frame rate and steering)']]],
  ['fps', 'Frame rate', [['60', 'As fast as the screen'], ['30', '30 (cooler, longer battery)']]],
];
const SET_TABS = {
  'Driving': 'level autoGas gears abs tc stability line',
  'Controls': 'steerMode steerSens steerFine tiltRange calib pedals side ctlSize ctlUp vibrate',
  'Race': 'laps rivals teams difficulty grid start field weather tod flags',
  'Pit stops': 'pitRule use pitTyres pitFuel pitRepair pitCompound',
  'Paint': 'car studio livery color color2',
  'View': 'lang camera camMove units cb',
  'Sound': 'sound vMaster vEng vFx vVoice radio commentary music vMusic',
  'System': 'quality effects fps diag install offline backup',
};
let setTab = 'Driving';
function renderSettings() {
  $('setTabs').innerHTML = Object.keys(SET_TABS).map((k) => `<button role="tab" data-tab="${k}" aria-selected="${k === setTab}">${k}</button>`).join('');
  const keys = SET_TABS[setTab].split(' ');
  $('setList').innerHTML = keys.map((k) => SET_UI.find((q) => q[0] === k)).filter(Boolean).map(([k, label, opts]) => {
    if (typeof opts === 'function') opts = opts();
    if (opts.when && !opts.when()) return '';
    if (opts.range) return `<div class="set"><label for="s_${k}">${label}</label><span><input id="s_${k}" data-r="${k}" type="range" min="${opts.range[0]}" max="${opts.range[1]}" step="${opts.range[2]}" value="${S[k]}" aria-label="${label}: ${opts.hint}"> <output id="o_${k}">${S[k]}${opts.unit}</output></span></div>`;
    if (opts.act) return `<div class="set"><span class="lab">${label}</span><div class="seg">${opts.act().map(([v, t]) => `<button data-act="${v}">${t}</button>`).join('')}</div></div>`;
    if (opts === 'color') return `<div class="set"><span class="lab">${label}</span><div class="seg">${COLORS.map((c) => `<button class="sw" data-k="${k}" data-v="${c}" aria-pressed="${S[k] === c}" aria-label="Colour ${c}" style="background:${c}"></button>`).join('')}</div></div>`;
    return `<div class="set"><span class="lab">${label}</span><div class="seg">${opts.map(([v, t]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${String(S[k]) === v}">${t}</button>`).join('')}</div></div>`;
  }).join('');
}
$('setTabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (!b) return; setTab = b.dataset.tab; setNote(''); renderSettings(); $('setScr').scrollTop = 0; const q = $('setTabs').querySelector('[aria-selected=true]'); q.scrollIntoView({ block: 'nearest', inline: 'center' }); };
listen($('setList')).addEventListener('click', (e) => {
  const act = e.target.closest('button[data-act]');
  if (act) { if (act.dataset.act === 'backup') openBackup(); else if (act.dataset.act === 'offline') saveAll(setNote); else if (act.dataset.act === 'install') { if (canInstall()) install().then(renderSettings); else setNote(installHelp()); } else if (act.dataset.act === 'studio') openStudio('settings'); else if (act.dataset.act === 'calTilt') openTiltCal(); else startCalLap(); return; }
  const b = e.target.closest('button[data-k]'); if (!b) return;
  const k = b.dataset.k;
  setNote('');
  if (k === 'steerMode' && b.dataset.v === 'tilt') { chooseTilt(); return; }
  S[k] = b.dataset.v;
  if (k === 'quality') setNote(S.quality === builtQ ? '' : G.state === 'menu' ? 'The circuit is rebuilt with this detail when you press Done.' : 'The new detail level takes full effect the next time you open the game.');
  if (k === 'level' && PRESETS[S.level]) Object.assign(S, PRESETS[S.level]);
  else if (PRESETS[S.level] && k in PRESETS[S.level]) S.level = 'custom';
  saveSettings(); renderSettings(); applySettings();
});
listen($('setList')).addEventListener('input', (e) => {
  const k = e.target.dataset.r; if (!k) return;
  S[k] = +e.target.value; $('o_' + k).textContent = S[k] + SET_UI.find((q) => q[0] === k)[2].unit; saveSettings(); applySettings();
});
function setNote(t) { $('setNote').textContent = t; $('setNote').hidden = !t; }

// ---------- tilt steering and the calibration lap ----------
async function chooseTilt() {
  const prev = S.steerMode;
  S.steerMode = 'tilt'; saveSettings(); // saved first: allowing motion access can reload the page
  setNote('Asking for motion access…');
  const ok = await input.enableTilt();
  if (!ok) {
    S.steerMode = prev === 'tilt' ? 'drag' : prev; saveSettings(); renderSettings(); applySettings();
    setNote('Tilt steering is not available here. It needs a phone browser with motion access.');
    return;
  }
  setNote(''); renderSettings(); applySettings(); openTiltCal();
}
let tiltStep = 0, tiltRAF = 0, tiltZ = 0;
const TILT_TXT = ['Hold the phone upright like a steering wheel, the way you will drive, pointing straight ahead. Then tap Set.',
  'Now turn it to the right, as far as is comfortable, hold it there and tap Set.'];
const wrap180 = (d) => ((d + 540) % 360) - 180;
async function openTiltCal() {
  if (!input.tiltLive() && !(await input.enableTilt())) { setNote('No motion readings are arriving, so tilt cannot be calibrated here.'); return; }
  tiltStep = 0; $('tiltTxt').textContent = TILT_TXT[0]; $('tiltSet').textContent = 'Set'; $('tiltCal').hidden = false;
  const loop = () => {
    if ($('tiltCal').hidden) return;
    const d = tiltStep === 0 ? 0 : wrap180(input.tilt.ang - tiltZ);
    $('tiltDot').style.left = Math.max(2, Math.min(98, 50 + Math.abs(d))) + '%';
    tiltRAF = requestAnimationFrame(loop);
  };
  cancelAnimationFrame(tiltRAF); loop();
}
$('tiltCancel').onclick = () => { $('tiltCal').hidden = true; if (!S.tiltCal) { S.steerMode = 'drag'; saveSettings(); renderSettings(); applySettings(); } };
$('tiltSet').onclick = () => {
  if (tiltStep === 0) { tiltZ = input.tilt.ang; tiltStep = 1; $('tiltTxt').textContent = TILT_TXT[1]; return; }
  const d = wrap180(input.tilt.ang - tiltZ);
  if (Math.abs(d) < 12) { $('tiltTxt').textContent = 'That was only ' + Math.round(Math.abs(d)) + '°. Turn it further to the right, at least 12°, and tap Set.'; return; }
  S.tiltZero = +tiltZ.toFixed(1); S.tiltSign = Math.sign(d); S.tiltRange = Math.round(Math.max(12, Math.min(50, Math.abs(d) * 0.9))); S.tiltCal = true;
  saveSettings(); applySettings(); renderSettings(); $('tiltCal').hidden = true;
  setNote(`Tilt steering is set: ${S.tiltRange}° gives full lock.`);
};
function startCalLap() {
  if (G.state !== 'menu') { setNote('Go back to the main menu first: the calibration lap is a time-trial lap.'); return; }
  $('settings').hidden = true; G.W = null; begin('tt');
  G.cal = { t: 0, sat: 0, rev: 0, dir: 0, ext: 0 };
  flash('CALIBRATION', 'Drive one normal lap. Your steering is tuned at the line.', 4);
}
// Watches the hand, not the car: time spent at the stop (needs more lock per movement) and quick
// back-and-forth corrections (needs a gentler, smoother response).
function calTick(dt) {
  const c = G.cal; if (!c || input.raw === null || player.speed < 12) return;
  const r = input.raw; c.t += dt; if (Math.abs(r) > 0.98) c.sat += dt;
  if (c.dir >= 0 && r < c.ext - 0.18) { if (c.dir > 0) c.rev++; c.dir = -1; c.ext = r; }
  else if (c.dir <= 0 && r > c.ext + 0.18) { if (c.dir < 0) c.rev++; c.dir = 1; c.ext = r; }
  else if (c.dir > 0) c.ext = Math.max(c.ext, r); else if (c.dir < 0) c.ext = Math.min(c.ext, r);
}
function calDone() {
  const c = G.cal; G.cal = null; if (!c) return '';
  if (c.t < 30) return 'Not enough analogue steering to tune: settings unchanged';
  const k = S.steerMode === 'tilt' ? 'tiltRange' : 'steerSens', lim = S.steerMode === 'tilt' ? [12, 50] : [40, 150];
  const sat = c.sat / c.t, rev = c.rev / c.t * 60; // share of time at the stop; reversals a minute
  let f = 1, sm = +S.steerSmooth, why = 'Your steering already suits you: no change';
  if (rev > 45) { f = Math.min(1.35, 1 + (rev - 45) / 150); sm = Math.max(9, sm - 4); why = 'Many quick corrections: steering made gentler and smoother'; }
  else if (sat > 0.05) { f = Math.max(0.75, 1 - sat * 1.5); why = 'Often at full lock: steering made more direct'; }
  else if (rev < 22 && sm < 24) { sm = Math.min(24, sm + 3); why = 'Calm hands: steering made quicker to respond'; }
  S[k] = Math.round(Math.max(lim[0], Math.min(lim[1], S[k] * f))); S.steerSmooth = sm;
  saveSettings(); applySettings(); return why;
}

// ---------- car setup ----------
let SU = Object.assign({}, SETUP_DEFAULT, store.get('setup', {}) || {});
const SU_UI = [
  ['wing', 'Rear wing', 1, 9, 1, (v) => v + (v === 3 ? ' · baseline' : ''), TRACK.wingNote],
  ['bias', 'Brake bias', 56, 70, 0.5, (v) => v.toFixed(1) + '% front', 'Forward: stable but the fronts lock first. Rearward: the car rotates on the brakes and can snap round.'],
  ['diff', 'Differential lock', 10, 70, 5, (v) => v + '%', 'Higher: better traction out of the chicanes, more understeer on turn-in and power oversteer when it lets go.'],
  ['arbF', 'Front anti-roll bar', 1, 7, 1, (v) => String(v), 'Stiffer front bar: sharper response, more understeer at the limit.'],
  ['arbR', 'Rear anti-roll bar', 1, 7, 1, (v) => String(v), 'Stiffer rear bar: more rotation, a looser rear on corner exit.'],
  ['pF', 'Front pressure (cold)', 20, 26, 0.1, (v) => v.toFixed(1) + ' psi', 'Aim for about 27.5 psi hot. Low pressure overheats the tyre; high pressure shrinks the contact patch.'],
  ['pR', 'Rear pressure (cold)', 20, 26, 0.1, (v) => v.toFixed(1) + ' psi', ''],
  ['fd', 'Final drive', 2.9, 3.3, 0.01, (v) => v.toFixed(2), 'Shorter (higher number): quicker acceleration, but you hit the limiter sooner in 6th.'],
];
function setupSummary() {
  const P = carFromSetup(SU, carById(S.car));
  const top = P.limiter * 2 * Math.PI / 60 * P.rWheel / (P.gears[5] * P.finalDrive); // m/s at the limiter in 6th
  // drag-limited top speed: power = drag + rolling at full power (~410 kW at the wheels)
  // drag-limited top speed, relative to the baseline car's top speed on the main straight
  const dragTop = (Q) => { let v = 60; for (let k = 0; k < 40; k++) v = Math.cbrt((373000 - (Q.massBase * 9.81 + 0.5 * 1.2 * Q.ClA * v * v) * 0.013 * v) / (0.5 * 1.2 * Q.CdA)); return v; };
  let vMax = 0; for (let i = 0; i < T.N; i++) vMax = Math.max(vMax, vp[i]);
  const vd = vMax * dragTop(P) / dragTop(GT3);
  const kmh = (v) => S.units === 'mph' ? Math.round(v * 2.237) + ' mph' : Math.round(v * 3.6) + ' km/h';
  const hot = (p) => hotPressure(p, 90).toFixed(1);
  $('suSum').innerHTML = `<span>Est. top speed <b>${kmh(Math.min(top, vd))}</b>${top < vd ? ' (limiter)' : ''}</span><span>Downforce <b>${Math.round(P.ClA / GT3.ClA * 100)}%</b></span><span>Aero balance <b>${Math.round(P.aeroFront * 100)}% front</b></span><span>Hot pressures <b>${hot(SU.pF)} / ${hot(SU.pR)} psi</b></span>`;
}
function renderSetup() {
  $('suList').innerHTML = SU_UI.map(([k, label, lo, hi, st, fmtV, note]) => `<div class="set"><label for="su_${k}">${label} <span class="suv" id="suv_${k}">${fmtV(SU[k])}</span></label><input id="su_${k}" type="range" min="${lo}" max="${hi}" step="${st}" value="${SU[k]}">${note ? `<div class="sunote">${note}</div>` : ''}</div>`).join('');
  setupSummary();
}
listen($('suList')).addEventListener('input', (e) => {
  const k = e.target.id.slice(3), row = SU_UI.find((r) => r[0] === k); if (!row) return;
  SU[k] = +e.target.value; $('suv_' + k).textContent = row[5](SU[k]); store.set('setup', SU); setupSummary();
});
$('goSetup').onclick = () => { renderSetup(); $('setup').hidden = false; };
$('suDone').onclick = () => { $('setup').hidden = true; };
$('suReset').onclick = () => { SU = Object.assign({}, SETUP_DEFAULT); store.set('setup', SU); renderSetup(); };

// ---------- car choice ----------
// Cards for the four types with a rendered picture (drawn once with the game's own renderer, then copied).
const carPics = {};
const myArt = () => cleanArt(S.art), artKey = () => S.color + S.color2 + S.livery + JSON.stringify(S.art || 0);
const myLivery = () => ({ style: S.livery, c2: S.color2, hero: true, art: myArt() });
function carPicture(c) {
  const key = c.id + artKey(); if (carPics[key]) return carPics[key];
  const sc = new THREE.Scene(), m = makeCar(S.color, myArt().num, '#111111', c.look, myLivery()); sc.add(m);
  sc.add(new THREE.HemisphereLight('#ffffff', '#555a60', 0.95)); const l = new THREE.DirectionalLight('#ffffff', 1.1); l.position.set(-4, 6, -5); sc.add(l);
  const cam = new THREE.PerspectiveCamera(17, 2, 0.1, 50); cam.position.set(-6.2, 2.3, -7.6); cam.lookAt(0, 0.52, 0);
  const cv = document.createElement('canvas'); cv.width = 360; cv.height = 180;
  const bg = renderer.getClearColor(new THREE.Color()).clone(), ba = renderer.getClearAlpha(), w = canvas.width, h = canvas.height;
  sc.background = new THREE.Color('#1c1f25'); cam.aspect = w / h; if (w / h < 2) cam.fov = 2 * Math.atan(Math.tan(8.5 * Math.PI / 180) * 2 / (w / h)) * 180 / Math.PI; cam.updateProjectionMatrix();
  renderer.render(sc, cam); renderer.setClearColor(bg, ba);
  // the middle 2:1 part of the frame
  const cw = Math.min(w, h * 2), chh = cw / 2; cv.getContext('2d').drawImage(canvas, (w - cw) / 2, (h - chh) / 2, cw, chh, 0, 0, 360, 180);
  m.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); m.userData.paint.map.dispose();
  return (carPics[key] = cv.toDataURL('image/jpeg', 0.85));
}
function renderCars() {
  $('carList').innerHTML = CARS.map((c) => `<button class="carc" data-car="${c.id}" aria-pressed="${S.car === c.id}"><img alt="" width="360" height="180" src="${carPicture(c)}"><b class="disp">${c.name}</b><small>${c.eng}</small><span>${c.desc}</span></button>`).join('');
  $('carNote').textContent = 'Weight and power are balanced so that all four lap within a few tenths of each other: choose the one that suits you.';
}
$('carList').onclick = (e) => { const b = e.target.closest('[data-car]'); if (!b) return; S.car = b.dataset.car; saveSettings(); for (const x of $('carList').children) x.setAttribute('aria-pressed', x === b); carLabel(); };
function carLabel() { $('goCar').textContent = 'Car: ' + carById(S.car).name; $('menuCar').textContent = carById(S.car).eng; }
$('goCar').onclick = () => { renderCars(); $('cars').hidden = false; };
$('goTrack').onclick = () => { renderTracks(); $('tracks').hidden = false; const c = $('trkList').querySelector('[aria-pressed=true]'); if (c) c.scrollIntoView({ block: 'center' }); };
$('trkDone').onclick = () => { $('tracks').hidden = true; };
$('trkList').onclick = (e) => { const b = e.target.closest('[data-trk]'); if (!b) return; $('tracks').hidden = true; if (b.dataset.trk !== TRACK.id) restart(b.dataset.trk); };
$('carDone').onclick = () => { $('cars').hidden = true; };
let studio = null, studioBack = '';
function openStudio(back) {
  if (!studio) studio = new Studio({ renderer, el: $('studio'), colors: COLORS, liveries: () => liveries(),
    get: () => ({ spec: carById(S.car), color: S.color, color2: S.color2, livery: S.livery, art: myArt() }),
    set: (o) => { Object.assign(S, o); saveSettings(); }, slots: { get: () => store.get('designs', []) || [], set: (v) => store.set('designs', v) },
    done: () => { $('menu').hidden = false; if (studioBack === 'cars') { renderCars(); $('cars').hidden = false; } else if (studioBack === 'settings') { renderSettings(); $('settings').hidden = false; } } });
  studioBack = back; $('cars').hidden = $('settings').hidden = $('menu').hidden = true; studio.open();
}
$('carPaint').onclick = () => openStudio('cars'); $('stDone').onclick = () => studio.close();
carLabel();

// ---------- renderer / scene ----------
const canvas = $('gl');
let renderer;
try {
  renderer = carry.renderer || new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (err) {
  loadTxt.textContent = 'WebGL is not available on this device or browser.';
  throw err;
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 3000);

// Survey data: barriers, kerbs, grandstands, buildings, old oval, trees (env.json) and the land-cover raster
// (landcover.png: one byte per square metre, class ids in track.js LC).
async function loadSurvey() {
  const envRes = await fetch(TRACK.assets.env);
  if (!envRes.ok) throw new Error('env.json ' + envRes.status);
  const env = await envRes.json();
  const pngRes = await fetch(TRACK.assets.lc);
  if (!pngRes.ok) throw new Error('landcover.png ' + pngRes.status);
  const url = URL.createObjectURL(await pngRes.blob());
  const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('landcover decode')); im.src = url; });
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const px = cx.getImageData(0, 0, img.width, img.height).data;
  URL.revokeObjectURL(url);
  const data = new Uint8Array(img.width * img.height);
  for (let k = 0; k < data.length; k++) data[k] = px[k * 4];
  return { env, lc: { data, W: img.width, H: img.height, x0: env.lc.x0, y1: env.lc.y1, res: env.lc.res } };
}
let survey;
try {
  loadTxt.textContent = 'Loading the circuit survey…';
  survey = await loadSurvey();
} catch (err) {
  loadTxt.textContent = 'The circuit data could not be loaded. Reload the page to try again.';
  throw err;
}
loadTxt.textContent = 'Building the circuit…';
await new Promise((r) => setTimeout(r, 30)); // let the loading text paint
const T = buildTrack(survey.env, survey.lc, TRACK);
T.def = TRACK;
SECT[0] = TRACK.sect[0]; SECT[1] = TRACK.sect[1]; // this circuit's timing lines
const PIT = buildPit(T, TRACK.pit);
const QUAL = { high: 1, low: 0, lite: -1 }, builtQ = S.quality;
const world = buildWorld(scene, T, renderer, QUAL[S.quality] ?? 1, survey.env);
const vp = world.vp;
// ---------- weather and time of day ----------
let skyKey = '', envKey = '';
// the hour on the clock: a fixed setting, or one that moves through the race (day into night, night into day)
const HOUR_RUN = { d2n: [17.2, 21.6], n2d: [3.8, 8.8], h24: [15, 39] };
function hourNow() {
  const run = HOUR_RUN[S.tod]; if (!run) return S.tod;
  if (G.mode !== 'race' || !G.dur || G.state === 'menu') return run[0];
  return +((run[0] + (run[1] - run[0]) * Math.min(1, G.raceTime / G.dur)) % 24).toFixed(3);
}
// race distance: a number of laps, or a clock ('t20' = 20 minutes). In a timed race the lap the leader
// starts last before the clock runs out is the final one; until then the distance is an estimate.
const timed = () => String(S.laps)[0] === 't';
const minutes = () => +String(S.laps).slice(1);
// championship and career rounds keep their length in time: fewer laps on the very long circuits
const lapsSet = () => (G.W && G.W.champ && T.L > 9000 ? Math.max(1, Math.round(+S.laps * 5500 / T.L)) : +S.laps);
const refLap = () => G.refLap || (TRACK.refLap || DAILY_REF.lap) * 1.03;
function raceLaps() {
  if (!timed()) return lapsSet();
  if (G.finalLap) return G.finalLap;
  const left = Math.max(0, G.dur - G.raceTime); let lead = Math.max(0, G.prog || 0), lap = Math.max(1, G.lap || 1);
  for (const a of ais) if (!a.retired) { lead = Math.max(lead, a.prog); lap = Math.max(lap, a.lap); }
  return Math.max(lap, Math.ceil(lead / T.L + left / refLap()));
}
function applyEnvironment(force) {
  const wx = G.wx;
  const hr = hourNow(), k = hr + '|' + wx.cloud.toFixed(2) + '|' + wx.rain.toFixed(2);
  if (!force && k === skyKey) return;
  skyKey = k;
  const r = world.setSky(hr, wx.cloud, wx.rain);
  // tyres cool towards the air, warmed by a sunny track
  G.amb = r.amb + 7 * r.trackSun;
  wx.amb = r.amb;
  // (reflections on the cars: on a changing sky they are redrawn in a few steps)
  const D = todAt(typeof hr === 'number' ? hr : TOD_HOUR[hr] || 15), ek = (typeof hr === 'number' ? 'h' + Math.round(D.light * 6) + (D.el < 0) : hr) + '|' + (force ? Math.round(wx.cloud * 4) : 'x');
  if (force || (typeof hr === 'number' && ek !== envKey && envKey.split('|')[0] !== ek.split('|')[0])) if (ek !== envKey) { envKey = ek; setCarEnvironment(renderer, r.sunDir, { top: '#' + r.top.getHexString(), hor: '#' + r.hor.getHexString(), sunI: r.sunI, dim: D.light }); }
}
const WX_RANDOM = () => { const r = Math.random(); return r < 0.5 ? 'dry' : r < 0.65 ? 'overcast' : r < 0.79 ? 'changeable' : r < 0.9 ? 'drying' : 'wet'; };
function weatherFor(mode) {
  let m = S.weather;
  if (mode === 'tt' && !G.daily) m = 'dry'; // time-trial records are set in the dry
  if (mode === 'menu') m = m === 'random' ? 'dry' : m;
  if (m === 'random') {
    const W = G.W;
    if (W) { W.wxs = W.wxs || {}; m = W.wxs[mode] = W.wxs[mode] || WX_RANDOM(); } else m = WX_RANDOM();
  }
  const seed = G.daily ? G.daily.seed : G.W && G.W.seed ? G.W.seed + (mode === 'race' ? 7 : mode === 'quali' ? 3 : 1) : (Math.random() * 1e9) | 0;
  return new Weather(T, m, seed);
}
function wxTick(dt, cars) {
  const wx = G.wx;
  if (dt > 0) wx.update(dt, cars);
  world.shadeStep();
  G.wxT = (G.wxT || 0) - dt;
  if (G.wxT > 0) return;
  G.wxT = 0.5;
  world.setWet(wx.anyWater ? wx : null);
  applyEnvironment(false); 
  const rainOn = wx.rain > 0.05 || wx.wetness > 0.12, dark = world.dark || 0;
  for (const m of meshes) setCarLights(m.mesh, rainOn, dark);
  for (const c of cars) if (c) c.amb = G.amb;
  // dirt: a little from every lap, a lot from grass and gravel, more in the wet
  const grime = (c, m) => {
    if (!c || !m) return; const w = m.mesh.userData.wear; if (!w) return; const v = Math.abs(c.vx || 0);
    if (v > 3) { const l = locate(T, c.x, c.y, c.trackI), sf = surfaceAt(T, l.i, l.d); c.dirt = Math.min(1, (c.dirt || 0) + 0.5 * (sf === 'grass' || sf === 'gravel' ? 0.09 : 0.00035 + wx.wetness * 0.0016) * Math.min(1, v / 25)); }
    w.uDirt.value = c.dirt || 0; w.uDmg.value = c.damage || 0;
  };
  grime(player, playerMesh); for (const a of ais) grime(a.car, a.mesh);
}
// rain where the car (or the camera's subject) is: showers can cover only part of the circuit
const rainHere = (x, y) => (!G.wx ? 0 : !G.wx.cells ? G.wx.rain : x !== undefined ? G.wx.rainXY(x, y) : player ? G.wx.rainXY(player.x, player.y) : G.wx.rain);
const audio = carry.audio || new CarAudio();
const fx = new CarFX(scene, S.quality === 'high' ? 1 : 0, (x, y, hint) => { const l = locate(T, x, y, hint); return surfaceHeight(T, l.s, l.d); });
// sound environment along the lap: crowd level (grandstands near the track) and overhead structures
const SND = (() => {
  const N = T.N, crowd = new Float32Array(N), over = new Uint8Array(N), env = survey.env;
  for (const st of env.stands) {
    const p = st.p; let cx = 0, cy = 0, m = p.length / 2 - 1;
    for (let k = 0; k < m; k++) { cx += p[2 * k] / m; cy += p[2 * k + 1] / m; }
    const l = locate(T, cx, cy, -1);
    if (l.i < 0) continue;
    const w = Math.max(0, 1 - Math.max(0, Math.abs(l.d) - 15) / 90);
    for (let o = -60; o <= 60; o++) { const j = (l.i + o + N) % N; crowd[j] = Math.min(1, crowd[j] + w * Math.max(0, 1 - Math.abs(o) / 60) * 0.6); }
  }
  for (const i of env.bridges) for (let o = -2; o <= 2; o++) over[(i + o + N) % N] = 1;
  const op = env.oval ? env.oval.p : [];
  for (let k = 0; k < op.length / 2; k++) { const l = locate(T, op[2 * k], op[2 * k + 1], -1); if (l.i >= 0 && Math.abs(l.d) < 9) for (let o = -2; o <= 2; o++) over[(l.i + o + N) % N] = 1; }
  return { crowd, over };
})();
const input = new Input(document.body, life.signal);

// Adaptive resolution: if the device cannot hold ~50 fps, the render scale steps down (a steady frame
// rate matters more than sharpness); it steps back up after a long run of full-rate frames.
const dyn = { post: true, scale: 1, shadows: true, light: false, half: false, ceil: 1, q: S.quality };
{ const p = store.get('perf3', null); if (p && p.q === S.quality) Object.assign(dyn, p, { half: !!p.half && Date.now() - (p.at || 0) < 864e5 }); }
Object.assign(dyn, { ema: 16.7, t: 0, good: 0 });
const savePerf = () => store.set('perf3', { scale: dyn.scale, shadows: dyn.shadows, light: dyn.light, half: dyn.half, ceil: dyn.ceil, q: dyn.q, at: Date.now() });
if (!dyn.shadows) world.setShadows(false);
if (dyn.light) world.cull.lighten();
const touchScreen = matchMedia('(pointer: coarse)').matches;
function basePR() { return Math.min(window.devicePixelRatio || 1, S.quality === 'high' ? (touchScreen ? 1.6 : 2) : S.quality === 'lite' ? 1 : 1.25); }
function applyPR() { const pr = Math.max(0.6, basePR() * dyn.scale); if (Math.abs(renderer.getPixelRatio() - pr) > 0.01) { renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight, false); } }
// on-screen readout: frame times and what the steering is doing, to read off or screenshot
const DG = { t: [], at: 0, gpu: null };
function diagTick(ms) {
  const el = $('diag'), on = S.diag === 'on' && (G.state === 'race' || G.state === 'countdown'); if (el.hidden === on) el.hidden = !on; if (!on) return;
  if (ms < 1000) DG.t.push(ms); if (DG.t.length > 240) DG.t.shift(); const now = performance.now(); if (now - DG.at < 500 || DG.t.length < 10) return; DG.at = now;
  if (DG.gpu === null) { DG.gpu = ''; try { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); DG.gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).replace(/^ANGLE \(|\)$/g, '').slice(0, 44); } catch (_) {} }
  const s = DG.t.slice().sort((a, b) => a - b), avg = s.reduce((a, b) => a + b, 0) / s.length, p95 = s[Math.floor(s.length * 0.95)], late = s.filter((v) => v > avg * 1.6).length;
  const I = input, lg = G.live ? [...ON.others.values()].map((o) => o.lagMs || 0) : [];
  el.textContent = `${(1000 / avg).toFixed(0)} fps · ${avg.toFixed(1)} ms · slow 5%: ${p95.toFixed(0)} ms · uneven ${late}/${s.length}\n${canvas.width}×${canvas.height} (${Math.round(dyn.scale * 100)}%) · ${S.quality}${renderer.shadowMap.enabled && dyn.shadows ? ' + shadows' : ''} · ${(renderer.info.render.triangles / 1000).toFixed(0)}k tri · ${renderer.info.render.calls} calls\n${S.steerMode} ${(I.steer * 100).toFixed(0)}% · wheels ${((player.delta || 0) * 57.3).toFixed(1)}° · gas ${(I.throttle * 100).toFixed(0)}% · brake ${(I.brake * 100).toFixed(0)}%${lg.length ? '\nonline delay +' + Math.max(...lg) + ' ms' : ''}\n${DG.gpu}`;
}
function adaptRes(dtMs) {
  diagTick(dtMs);
  if (dtMs > 250) { disturbed(); return; }
  if (performance.now() < calm) return;
  dtMs = Math.min(dtMs, 60); // (one long frame must not count as many) // tab switch or a one-off stall: not the device's steady speed
  dyn.ema += (dtMs - dyn.ema) * 0.05; dyn.t += dtMs;
  if (dyn.t < 1000) return;
  dyn.t = 0; dyn.slow = dyn.slow || 0;
  const goal = S.fps === '30' || dyn.half ? 33.4 : 16.7;
  // some phones hold every page at 30 frames a second to save power: a smaller picture cannot help
  // there, so if two steps down brought no gain, go back to the sharp one and stay
  if (dyn.capped) { if (dyn.ema < 25) dyn.capped = false; return; }
  if (dyn.ema <= goal * 1.23) dyn.bad = 0;
  else if ((dyn.bad = (dyn.bad || 0) + 1) < 4) return; // slow for four seconds running: this phone, not a passing banner
  if (dyn.ema > goal * 1.23) {
    if (dyn.probe && dyn.scale < 1 && Math.abs(dyn.ema - 33.3) < 1.6 && Math.abs(dyn.probe.ema - dyn.ema) < 1.2 && ++dyn.probe.n >= 2) { dyn.capped = true; dyn.scale = dyn.probe.scale; dyn.probe = null; applyPR(); savePerf(); return; }
    // one step a second, cheapest to look at first; what a phone needs is remembered, so later races start steady
    if (dyn.post && post && S.effects === 'on' && S.quality === 'high') dyn.post = false; // the screen effects go first
    else if (dyn.scale > 0.8) { if (!dyn.probe) dyn.probe = { ema: dyn.ema, scale: dyn.scale, n: 0 }; if (dyn.stepped) dyn.ceil = dyn.scale - 0.01; dyn.scale = Math.max(0.72, dyn.scale * 0.85); applyPR(); }
    else if (dyn.shadows && renderer.shadowMap.enabled) { dyn.shadows = false; world.dropShadows(); }
    else if (!dyn.light) { dyn.light = true; world.cull.lighten(); }
    else if (dyn.scale > 0.5) { if (!dyn.probe) dyn.probe = { ema: dyn.ema, scale: dyn.scale, n: 0 }; if (dyn.stepped) dyn.ceil = dyn.scale - 0.01; dyn.scale = Math.max(0.5, dyn.scale * 0.85); applyPR(); }
    else if (!dyn.half && goal < 20) { if (++dyn.slow >= 4) { dyn.half = true; dyn.slow = 0; dyn.ema = 33.4; } } // everything tried: an even 30
    else if (S.quality !== 'lite' && ++dyn.slow === 8) toast('SLOW? TRY SETTINGS › GRAPHICS', 'y');
    dyn.good = 0; dyn.stepped = false; savePerf();
  } else if (dyn.ema < goal * 1.066) {
    dyn.probe = null; dyn.slow = 0;
    if (++dyn.good >= 25 && dyn.scale < Math.min(1, dyn.ceil)) { dyn.scale = Math.min(1, dyn.ceil, dyn.scale * 1.1); dyn.good = 0; dyn.stepped = true; applyPR(); savePerf(); }
  } else { dyn.good = 0; dyn.slow = 0; }
}
let post = null;
function resize() {
  const w = window.innerWidth, h = window.innerHeight; sized = w + 'x' + h;
  input.half = Math.round(Math.min(S.steerMode === 'drag' ? +S.steerSens : 70, w * 0.22)); $('touch').style.setProperty('--half', input.half + 'px');
  const pr = Math.max(0.6, basePR() * dyn.scale);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 78 : 58;
  camera.updateProjectionMatrix();
  drawMiniBase(); if (G.state === 'menu') requestAnimationFrame(drawMenuMap);
}
let needSize = false, sized = '', calm = 0;
listen(window).addEventListener('resize', () => { needSize = true; }); // done with the next picture, so the screen is never blank in between
// something outside the game (a banner, a call, a focus change): its stutter says nothing about this phone's speed
const disturbed = () => { calm = performance.now() + 2500; dyn.t = 0; dyn.bad = 0; };
for (const n of ['blur', 'focus']) listen(window).addEventListener(n, disturbed);

// ---------- cars ----------
const RIVALS = [
  ['Conti', '#f5c400', 7], ['Moretti', '#1f5fd6', 11], ['Weber', '#f4f4f1', 33], ['Laurent', '#0f8a4b', 4], ['Novak', '#ff7a00', 63],
  ['Silva', '#1a1a1a', 21], ['Hansen', '#8a2be2', 88], ['Dubois', '#00a3b4', 14], ['Galli', '#9b1c1c', 27], ['Marino', '#c0c6cc', 55], ['Kowalski', '#e04f9b', 92],
  ['Lindqvist', '#2fb5e8', 17], ['Okafor', '#3f7d20', 39], ['Tanaka', '#e8e2d0', 8], ['Herrera', '#b5471b', 72], ['Vance', '#5a6472', 46], ['Petrov', '#d6a419', 19],
  ['Aydin', '#7b1fa2', 31], ['Fournier', '#0b5d8c', 66], ['Costa', '#6cbf3a', 5], ['Brandt', '#2b2f36', 99], ['Mbeki', '#f28ab2', 28], ['Whitlock', '#a33b20', 77],
];
// what each of them is like: aggression, consistency, wet skill, starts, tyre care (0..1), and how the engineer puts it
const TRAITS = Object.fromEntries(Object.entries({
  Conti: [0.6, 0.9, 0.5, 0.7, 0.6, 'the reference, rarely makes a mistake'], Moretti: [0.95, 0.35, 0.4, 0.8, 0.3, 'a late braker, watch the inside'], Weber: [0.3, 0.95, 0.7, 0.4, 0.95, 'smooth, always quick at the end'],
  Laurent: [0.5, 0.6, 0.98, 0.5, 0.6, 'very good in the wet'], Novak: [0.9, 0.5, 0.6, 0.95, 0.3, 'a rocket off the line'], Silva: [0.75, 0.5, 0.95, 0.6, 0.4, 'brave, and fast in the rain'],
  Hansen: [0.2, 0.9, 0.7, 0.3, 0.9, 'gives you room'], Dubois: [0.45, 0.35, 0.3, 0.6, 0.5, 'makes errors under pressure'], Galli: [0.98, 0.4, 0.3, 0.7, 0.2, 'defends hard'],
  Marino: [0.5, 0.7, 0.4, 0.5, 0.8, 'looks after the tyres'], Kowalski: [0.7, 0.55, 0.8, 0.9, 0.4, 'gets good starts'], Lindqvist: [0.35, 0.8, 0.95, 0.5, 0.7, 'at home in the rain'], Okafor: [0.8, 0.6, 0.4, 0.8, 0.4, 'will try the outside'],
  Tanaka: [0.4, 0.92, 0.6, 0.6, 0.8, 'very consistent'], Herrera: [0.9, 0.3, 0.5, 0.7, 0.2, 'fast, but wild'], Vance: [0.3, 0.7, 0.4, 0.2, 0.8, 'slow starts, strong finishes'], Petrov: [0.7, 0.7, 0.8, 0.5, 0.5, 'hard to pass'],
  Aydin: [0.85, 0.5, 0.5, 0.9, 0.3, 'attacks early'], Fournier: [0.4, 0.75, 0.6, 0.4, 0.7, 'patient'], Costa: [0.65, 0.45, 0.7, 0.8, 0.4, 'quick on lap one'], Brandt: [0.55, 0.85, 0.5, 0.5, 0.7, 'solid everywhere'],
  Mbeki: [0.6, 0.6, 0.6, 0.6, 0.6, 'new this season'], Whitlock: [0.25, 0.6, 0.9, 0.3, 0.85, 'a rain specialist'],
}).map(([k, [ag, co, wet, st, ty, say]]) => [k, { ag, co, wet, st, ty, say }]));
const clubOf = (r) => { const k = RIVALS.findIndex((q) => q[0] === r.name); return S.field === 'multi' && k % 2 === 1 ? CLUB[(k >> 1) % CLUB.length] : null; }; // every second rival in a two-class race
// which car type a rival drives (each team keeps its own), and the speed profile of a type on this circuit
const carOf = (r) => clubOf(r) || (S.field === 'same' ? carById(S.car) : CARS[(Math.max(0, RIVALS.findIndex((q) => q[0] === r.name)) * 3 + 1) % CARS.length]);
const VPS = { v8: vp };
const vpOf = (spec) => VPS[spec.id] || (VPS[spec.id] = speedProfile(T, carFromSetup(null, spec)));
let cockpit = null;
let player = null, playerMesh = null, playerBlob = null, ais = [], ghostMesh = null;
const meshes = []; // {mesh, blob}
function clearCars() {
  // take the old cars out of graphics memory too, or every race would leave its field behind
  const wipe = (o) => { if (o.geometry) o.geometry.dispose(); for (const m of [].concat(o.material || [])) { for (const k of ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'emissiveMap', 'alphaMap', 'bumpMap']) if (m[k]) m[k].dispose(); m.dispose(); } };
  for (const m of meshes) { scene.remove(m.mesh); scene.remove(m.blob); m.mesh.traverse(wipe); m.blob.geometry.dispose(); m.blob.material.dispose(); }
  meshes.length = 0; ais = []; player = null; playerMesh = null; ghostMesh = null;
}
function addMesh(color, number, accent, spec, livery) {
  const mesh = makeCar(color, number, accent, spec ? spec.look : null, livery); const blob = makeBlob(world.tx.blob);
  world.lampLit(mesh);
  scene.add(mesh); scene.add(blob); const o = { mesh, blob }; meshes.push(o); return o;
}
// ---------- race control, timing, replays ----------
const RC = new RaceControl({
  T, PIT, vp, scene,
  weather: () => G.wx,
  makeSC: () => { const o = addMesh('#eeeeee', 'SC', '#111111'); addLightBar(o.mesh); return o; },
  removeSC: (o) => { scene.remove(o.mesh); scene.remove(o.blob); const k = meshes.indexOf(o); if (k >= 0) meshes.splice(k, 1); },
  flash: (a, b, t) => flash(a, b, t), toast: (t, c) => toast(t, c),
  onPenalty: (e, s, v) => { if (e.me) eng.say(`${s} second penalty for the contact with ${v.name}`, 2, 'pen', 3); else if (v.me) eng.say(`${e.name} gets a penalty for that`, 2, 'pen', 3); },
});
const eng = new Engineer({ tr, lang: langNow, T, el: $('radio'), setting: (k) => S[k], volume: () => S.sound === 'on' ? S.vVoice / 100 * S.vMaster / 100 : 0, el2: $('rpSay'), replay: () => G.state === 'replay' || G.state === 'podium' });
const com = new Commentator(eng, (k) => S[k]);
const TVCAMS = (() => {
  const polys = [...survey.env.stands.map((o) => o.p), ...survey.env.blds.map((o) => o.p)];
  const inPoly = (p, x, y) => { let c = false; for (let a = 0, n = p.length / 2, b = n - 1; a < n; b = a++) { const xa = p[2 * a], ya = p[2 * a + 1], xb = p[2 * b], yb = p[2 * b + 1]; if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) c = !c; } return c; };
  // (a low camera must not have a braking board between itself and the car)
  const boardHides = (x0, y0, x1, y1) => (world.boardsAt || []).some(([x, y]) => { const dx = x1 - x0, dy = y1 - y0, n = dx * dx + dy * dy, t = n ? ((x - x0) * dx + (y - y0) * dy) / n : 0; return t > 0 && t < 0.9 && Math.hypot(x0 + dx * t - x, y0 + dy * t - y) < 1.4; });
  T.dirCams = buildCornerCams(T, (x, y) => polys.some((p) => inPoly(p, x, y)), (x0, y0, x1, y1) => world.sees(x0, y0, x1, y1) && !boardHides(x0, y0, x1, y1));
// positions that turned out to have a stand, a bridge or a bank in front of them
  const POOR = { monza: [520], imola: [750, 'Variante Alta'], spa: ['La Source', 'Start straight'], bathurst: [6040], lemans: [4200, 11330], nordschleife: [17770, 18460, 'Schmitz-Kurve', 'Hocheichen'] }[TRACK.id] || [];
  T.dirCams = T.dirCams.filter((c) => !POOR.includes(c.name));
  return buildTVCams(T, (x, y) => polys.some((p) => inPoly(p, x, y)), world.sees).filter((c) => !POOR.includes(Math.round(c.s)));
})();
let E0 = null; // the player's timing entry
function toast(text, cls = '') {
  const el = $('toast'); el.textContent = text; el.className = cls; el.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { el.hidden = true; }, 3200);
}
// Place a car mesh: z is the road height, roadPitch/roadRoll the road plane under the car (nose-up,
// left-up positive); body pitch/roll/heave are the sprung body's motion relative to it.
function poseMesh(o, x, y, h, z = 0, opts = {}) {
  o.mesh.rotation.order = 'YXZ';
  o.mesh.position.set(x, z, -y); o.mesh.rotation.set(opts.roadPitch || 0, h - Math.PI / 2, -(opts.roadRoll || 0));
  o.blob.position.set(x, z + 0.03, -y); o.blob.rotation.z = h - Math.PI / 2;
  const u = o.mesh.userData;
  if (opts.wheelRot !== undefined) for (const w of u.wheels) w.spin.rotation.x = -opts.wheelRot;
  if (opts.delta !== undefined) { u.wheels[0].pivot.rotation.y = opts.delta; u.wheels[1].pivot.rotation.y = opts.delta; }
  if (opts.pitch !== undefined) { u.body.rotation.x = opts.pitch; u.body.rotation.z = opts.roll; u.body.position.y = opts.heave || 0; }
  if (opts.brake !== undefined) setBrakeLights(o.mesh, opts.brake);
}
const clampA = (v, m) => Math.max(-m, Math.min(m, v || 0));
// Physics runs in fixed steps; each frame is drawn between the last two steps (alpha = fraction of a
// step since the newer one), so the motion on screen is smooth whatever the display's frame rate.
// ---------- sound and vibration ----------
const sndEnv = { rivals: [], wall: 30, bridge: false, crowd: 0 };
let hapT = 0, prevKerb = false, prevLock = 0;
let touched = !!carry.touched; // browsers allow sound only after a touch
function musicTick() { const drv = ['race', 'countdown', 'replay', 'podium'].includes(G.state); audio.setMusic(touched && S.sound === 'on' && (S.music === 'always' ? G.state !== 'paused' : S.music === 'menu' && !drv && G.state !== 'paused')); }
const micP = { x: 0, y: 0, z: 0 };
function replaySound(rp, dt) {
  const list = [], c = camera, e = c.matrixWorld.elements, jump = Math.hypot(c.position.x - micP.x, c.position.z - micP.z) > 8 + 100 * dt; Object.assign(micP, { x: c.position.x, y: c.position.y, z: c.position.z });
  rp.slots.forEach((sl) => { const q = sl.q; if (!q || !sl.o.mesh.visible || !q.rpm) return; const dx = q.x - c.position.x, dz = -q.y - c.position.z, dy = q.zV - c.position.y, d = Math.hypot(dx, dy, dz); const closing = jump || sl.dq === undefined || dt <= 0 ? sl.cl || 0 : Math.max(-85, Math.min(85, (sl.dq - d) / dt / Math.max(1, rp.speed))); sl.dq = d; sl.cl = (sl.cl || 0) + (closing - (sl.cl || 0)) * 0.35; if (d > 420) return;
    list.push({ kind: sl.kind, rpm: q.rpm * (rp.speed < 1 ? 0.55 : 1), load: q.thr, dist: d, pan: Math.max(-0.9, Math.min(0.9, (dx * e[0] + dy * e[1] + dz * e[2]) / (d || 1))), closing: rp.speed < 1 ? 0 : sl.cl, v: q.speed }); });
  list.sort((a, b) => a.dist - b.dist); const m = rp.st.mode === 'roof' || rp.st.mode === 'chase', i = Math.floor((rp.st.sCar || 0) / T.ds) % T.N;
  audio.replay(list, { on: m, crowd: SND.crowd[i], rain: rainHere(c.position.x, -c.position.z) }, !rp.play);
}
function updateSound(dt, inp) {
  const p = player, ch = Math.cos(p.h), sh = Math.sin(p.h);
  const list = [];
  for (const a of ais) {
    const dx = a.x - p.x, dy = a.y - p.y, d = Math.hypot(dx, dy);
    if (d > 220) continue;
    const c = a.car, ux = dx / (d || 1), uy = dy / (d || 1);
    // closing speed along the line between the cars (positive when approaching)
    const closing = (Math.cos(c.h) * c.vx - Math.sin(c.h) * c.vy) * -ux + (Math.sin(c.h) * c.vx + Math.cos(c.h) * c.vy) * -uy
      + (ch * p.vx - sh * p.vy) * ux + (sh * p.vx + ch * p.vy) * uy;
    const right = -(dx * -sh + dy * ch) / (d || 1); // + to the right of the player
    list.push({ ahead: dx * ch + dy * sh, v: c.speed, kind: a.car.P.snd, dist: d, pan: Math.max(-0.9, Math.min(0.9, right)), rpm: c.rpm, load: a.throttle !== undefined ? a.throttle : 0.8, closing: Math.max(-90, Math.min(90, closing)) });
  }
  list.sort((a, b) => a.dist - b.dist);
  sndEnv.rivals = list.slice(0, 3);
  const i = p.trackI;
  if (i >= 0) {
    sndEnv.wall = Math.max(0.5, p.d >= 0 ? T.wallR[i] - p.d : T.wallL[i] + p.d);
    sndEnv.wallL = Math.max(0.5, T.wallL[i] + p.d); sndEnv.wallR = Math.max(0.5, T.wallR[i] - p.d); sndEnv.bridge = !!SND.over[i]; sndEnv.crowd = G.state === 'attract' ? 0 : SND.crowd[i];
  }
  sndEnv.rain = G.wx ? rainHere() : 0; sndEnv.cockpit = G.cam === 3;
  audio.update(p, inp, sndEnv, timeAll, dt);
  // vibration (Android): kerb ribs, lock-ups, running off
  if (S.vibrate === 'on' && navigator.vibrate && G.state !== 'attract') {
    hapT -= dt;
    const kerb = p.surfF === 'kerb' || p.surfR === 'kerb', off = p.surfF === 'gravel' || p.surfF === 'grass';
    try {
      if (kerb && !prevKerb && p.speed > 8) { navigator.vibrate(18); hapT = 0.12; }
      else if ((kerb || off) && p.speed > 5 && hapT <= 0) { navigator.vibrate(off ? 14 : 9); hapT = off ? 0.09 : 0.11; }
      else if (p.lock >= 1 && prevLock < 1) { navigator.vibrate([12, 30, 12]); hapT = 0.15; }
      else if (hapT <= 0 && p.speed > 12 && Math.max(p.flat[0], p.flat[1]) > 0.2) { navigator.vibrate(6); hapT = Math.max(0.09, 4.3 / p.speed); } // a flat spot thumps with the wheel
      else if (hapT <= 0 && p.speed > 4 && p.spin) { navigator.vibrate(16); hapT = 0.09; } // wheelspin: a fast buzz
      else if (hapT <= 0 && p.speed > 15 && p.wUse && Math.max(p.wUse[0], p.wUse[1]) > 0.97) { navigator.vibrate(5); hapT = 0.22; } // front tyres at the limit: a light tick
    } catch (_) {}
    prevKerb = kerb; prevLock = p.lock;
  }
}

const POSE = ['x', 'y', 'zV', 'roadPitchV', 'roadRollV', 'pitchRelV', 'rollRelV', 'bz', 'wheelRot', 'delta'];
function savePose(c) {
  const p = c._pp || (c._pp = {});
  for (const k of POSE) p[k] = c[k] || 0;
  p.h = c.h;
}
function lerpPose(c, alpha) {
  const p = c._pp, out = c._ip || (c._ip = {});
  if (!p || alpha >= 1 || Math.hypot(c.x - p.x, c.y - p.y) > 6) { for (const k of POSE) out[k] = c[k] || 0; out.h = c.h; return out; }
  const b = 1 - alpha;
  for (const k of POSE) out[k] = p[k] * b + (c[k] || 0) * alpha;
  let dh = c.h - p.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  out.h = p.h + dh * alpha;
  return out;
}
function poseCar(o, c, brake, alpha = 1) {
  const q = lerpPose(c, alpha);
  poseMesh(o, q.x, q.y, q.h, q.zV, {
    roadPitch: q.roadPitchV, roadRoll: q.roadRollV, wheelRot: q.wheelRot, delta: q.delta,
    pitch: -clampA(q.pitchRelV, 0.06), roll: -clampA(q.rollRelV, 0.07), heave: clampA(q.bz, 0.08), brake,
  });
  return q;
}
// height and tilt of the road at an arbitrary pose (ghost car)
function roadPose(x, y, h, hint) {
  const loc = locate(T, x, y, hint);
  const sl = roadSlope(T, loc.s, loc.d);
  const along = sl.gx * Math.cos(h) + sl.gy * Math.sin(h), left = -sl.gx * Math.sin(h) + sl.gy * Math.cos(h);
  return { i: loc.i, z: surfaceHeight(T, loc.s, loc.d), roadPitch: Math.atan(along), roadRoll: Math.atan(left) };
}

// ---------- session state ----------
const G = {
  state: 'loading', mode: null, raceTime: 0, go: false, lightsT: 0, lightsOutAt: 0, lights: 0,
  lap: 0, lapStart: 0, lastLap: null, bestLap: null, invalid: false, check: [false, false], prog: 0,
  limits: 0, penalty: 0, offNow: false, finished: false, finishTime: 0, msg: '', msgT: 0, cam: +S.camera,
  curTrace: null, bestTrace: null, ghostRec: [], ghostBest: null, recT: 0, shake: 0, attract: null,
  wx: null, amb: 24, daily: null,
};
G.wx = new Weather(T, 'dry', 1);
const TRACE = 10; // metres per delta sample
const bestKey = () => 'best2'; // v2: lap now starts at the real finish line
G.bestTT = store.get(bestKey(), null);
// A record from the version with the earlier circuit survey keeps its time. Its ghost stays only if that path still fits this
// road, and its distance-time trace is stretched to the new length.
const fitsRoad = (g) => { try { return lapFacts(T, vpOf(carById(S.car)), g).off <= 0.05; } catch (_) { return false; } };
if (G.bestTT) {
  const b = G.bestTT, n = Math.ceil(T.L / TRACE) + 2, t = b.trace;
  if (t && t.length > 2 && t.length !== n) b.trace = Array.from({ length: n }, (_, k) => { const x = k * (t.length - 1) / (n - 1), i = Math.min(t.length - 2, Math.floor(x)); return +(t[i] + (t[i + 1] - t[i]) * (x - i)).toFixed(3); });
  if (b.ghost && !fitsRoad(b.ghost)) b.ghost = null;
}

const lengthText = () => (timed() ? `${minutes()}-minute endurance` : `${lapsSet()} lap${lapsSet() === 1 ? '' : 's'}`);
const ROLL = { from: 270, v: 22 }; // rolling start: metres before the line where the formation begins, its speed (m/s)
const rolling = () => S.start === 'rolling' && G.mode === 'race' && !G.live;
function gridSlot(k) {
  if (rolling()) { const s = T.L - ROLL.from - (k >> 1) * 11 - (k & 1) * 1.5, i = Math.floor(s / T.ds), side = k % 2 ? 1 : -1; return { s, d: side * Math.min(2.3, (side > 0 ? T.wr[i] : T.wl[i]) - 1.5) }; }
  const sd = 12 + k * 8; const s = T.L - sd - 1.0; const d = (k % 2 === 0 ? -1 : 1) * 2.6;
  return { s, d };
}
function placeOn(car, s, d) {
  const sp = sample(T, s); car.reset(sp.x + sp.nx * d, sp.y + sp.ny * d, sp.hd); car.trackI = -1;
}

function applySettings() {
  input.mode = S.steerMode; input.sens = +S.steerSens; input.smooth = +S.steerSmooth;
  Object.assign(input.tilt, { range: +S.tiltRange, zero: +S.tiltZero, sign: +S.tiltSign });
  input.pedals = S.pedals; input.fine = { direct: 0.8, normal: 0.5, fine: 0.3 }[S.steerFine] || 0.5;
  const side = S.side === 'split' && S.steerMode !== 'tilt' ? 'right' : S.side, tEl = $('touch');
  input.flip = side === 'left'; tEl.dataset.side = side; tEl.dataset.steer = S.steerMode; tEl.dataset.auto = S.autoGas; $('hud').dataset.side = side;
  for (const [k, v] of [['--cs', S.ctlSize / 100], ['--cu', S.ctlUp + 'px']]) tEl.style.setProperty(k, v);
  $('gas').querySelector('b').textContent = S.autoGas === 'on' ? 'AUTO' : 'THROTTLE';
  $('btnL').hidden = $('btnR').hidden = S.steerMode !== 'buttons';
  $('steerHint').hidden = S.steerMode !== 'drag' || store.get('steered', 0) > 2;
  $('paddles').hidden = S.gears !== 'manual';
  if (player) player.assist = { abs: S.abs === 'on', tc: +S.tc, stability: S.stability === 'on', autoShift: S.gears === 'auto' };
  setLang(S.lang); document.body.classList.toggle('cb', S.cb === 'on'); world.linePalette(S.cb === 'on'); world.setRacingLine(+S.line);
  G.cam = +S.camera;
  audio.setEnabled(S.sound === 'on'); audio.setVolumes({ master: S.vMaster / 100, eng: S.vEng / 100, fx: S.vFx / 100, music: S.vMusic / 100 }); musicTick();
  $('unit').textContent = S.units === 'mph' ? 'mph' : 'km/h';
  $('raceDesc').textContent = `${lengthText()} · ${S.rivals} rivals`;
  { const pk = artKey(); if (playerMesh && playerMesh.pk !== pk) { playerMesh.pk = pk; repaint(playerMesh.mesh, S.color, myArt().num, carById(S.car).look, myLivery()); } }
  $('menuBest').textContent = G.bestTT ? fmt(G.bestTT.time) : '—';
  resize();
}

function fmt(t) {
  if (t === null || t === undefined || !isFinite(t)) return '–';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function defaultRoster(nOverride) {
  const n = nOverride || +S.rivals, skill0 = +S.difficulty;
  // faster rivals start nearer the front, spread ±1.2%
  return RIVALS.slice(0, n).map(([name, color, number], k) => ({ name, color, number, skill: skill0 * (1.012 - 0.024 * (k / Math.max(1, n - 1))) }));
}
// Clean-air lap of the AI driver model against its skill (measured solo, see test/aisim.mjs)
const QT = TRACK.qt;
function aiLapTime(skill) {
  let k = 0; while (k < QT.length - 2 && skill > QT[k + 1][0]) k++;
  const [a, ta] = QT[k], [b, tb] = QT[k + 1];
  return ta + (tb - ta) * (skill - a) / (b - a);
}
const gauss = () => { let u = 0; for (let k = 0; k < 6; k++) u += Math.random(); return (u - 3) / Math.sqrt(0.5); };
function aiQualiTime(skill) {
  // best of two flying laps on low fuel, with the odd scrappy lap
  const lap = () => aiLapTime(skill) - 0.35 + 0.2 * gauss() + (Math.random() < 0.08 ? 0.6 + Math.random() * 1.6 : 0);
  return Math.min(lap(), lap());
}

function startSession(mode) {
  clearCars(); fx.clear();
  G.dur = mode === 'race' ? (timed() ? minutes() * 60 : lapsSet() * refLap()) : 0; G.finalLap = 0; G.liveBest = null; G.liveLast = null; G.hudWx = 0; G.leadDone = false; G.swapped = false; G.refLap = 0; G.winWarn = 0;
  G.wx = weatherFor(mode); G.wxT = 0; applyEnvironment(true); world.setWet(G.wx.anyWater ? G.wx : null);
  G.cal = null; G.knocks = 0; G.inKnock = 0; G.gridP = 0;
  G.mode = mode; G.state = 'countdown'; G.raceTime = 0; G.go = false; G.lights = 0; G.lightsT = 0;
  G.lap = 0; G.lastLap = null; G.bestLap = null; G.invalid = false; G.check = [false, false]; G.limits = 0; G.penalty = 0;
  G.finished = false; G.offNow = false; G.curTrace = new Float32Array(Math.ceil(T.L / TRACE) + 2).fill(NaN);
  // time trial: your own best lap, or a ghost loaded from a code; daily challenges run without one
  const gsrc = mode !== 'tt' || G.daily ? null : G.impGhost || G.bestTT;
  G.bestTrace = gsrc && gsrc.trace ? Float32Array.from(gsrc.trace) : null;
  G.ghostBest = gsrc && gsrc.ghost ? gsrc.ghost : null;
  G.ghostRec = []; G.recT = 0; G.msg = ''; G.msgT = 0; G.missedStop = false;
  player = new Car(T, carFromSetup(SU, carById(S.car)));
  // (timed races scale fuel use and tyre wear to those of a one-hour race, so a short one still needs a plan)
  player.useMul = mode === 'tt' ? 1 : +S.use * (mode === 'race' && timed() ? 60 / minutes() : 1);
  player.weather = G.wx; player.compound = G.wx.bestFor('slick'); player.amb = G.amb;
  G.sec = [null, null];
  G.pitReq = false; G.pitSt = null; G.stops = 0; G.fuelLap = TRACK.fuelLap * player.useMul; G.fuelAtLap = null;
  // race: fuel for the distance plus a reserve, tyres from cold; time trial: light fuel, tyres warm from an out-lap
  player.fuel = mode === 'race' ? Math.min(110, 3 + TRACK.fuelLap * player.useMul * Math.ceil(G.dur / refLap())) : 12;
  const up = G.W && G.W.C && G.W.C.car ? career().up || {} : {}; player.wearK = 1 - 0.06 * (up.tyre || 0); player.tough = 1 - 0.15 * (up.shop || 0); player.thrift = 1 - 0.03 * (up.fuel || 0); G.quick = 1 - 0.06 * (up.crew || 0);
  player.resetTyres(mode === 'race' ? 62 : 82); player.team = 0; G.co = null; G.coLap = false; G.ff = false; G.coN = 0; G.next = G.event && G.event.co ? G.event.co[0] : ''; G.teams = {}; coBar();
  playerMesh = addMesh(S.color, myArt().num, '#111111', carById(S.car), myLivery()); playerMesh.pk = artKey();
  cockpit = makeCockpit(); playerMesh.mesh.userData.body.add(cockpit);
  const W = G.W;
  const roster = mode === 'race' ? (W ? W.roster : defaultRoster()) : [];
  const n = roster.length, total = n + 1;
  // grid: from qualifying in a weekend, otherwise from the settings (rivals in pace order)
  const order = mode === 'race' && W && W.grid ? W.grid : null;
  const pSlot = G.live && mode === 'race' ? G.live.slot : mode === 'race' ? (order ? order.indexOf('You') : S.grid === 'pole' ? 0 : ((back) => S.grid === 'middle' ? Math.floor((back + 1) / 2) : back)(S.field === 'multi' ? roster.filter((r) => !clubOf(r)).length : total - 1)) : 0;
  if (mode === 'race') { const pg = gridSlot(pSlot); placeOn(player, pg.s, pg.d); G.prog = pg.s - T.L; }
  else if (mode === 'tt') { const s0 = T.L - 60; placeOn(player, s0, sample(T, s0).drl); G.prog = s0 - T.L; }
  else { // practice and qualifying start from the garage
    const box = PIT.boxes[5];
    if (PIT.kind === 'poly') { // a pit lane with its own path: stand in the box, facing down the lane
      const q = PIT.pt(box, PIT.boxShift(box));
      player.reset(q.x, q.y, q.hd); player.trackI = -1; player.pitLane = PIT; player._pitU = box;
      const lo = locate(T, q.x, q.y); player.pitSide = true; G.prog = lo.s - T.L;
    } else {
      const s0 = PIT.s0 + box, dB = PIT.laneD(box) + Math.max(0, Math.min(6, PIT.garageD(box) - 2.4 - PIT.laneD(box)));
      placeOn(player, s0, dB); player.pitSide = true; G.prog = s0 - T.L;
    }
    player.fuel = mode === 'quali' ? 16 : 40; player.resetTyres(38);
    G.pitSt = { box, phase: 'out', t: 0, sv: {}, done: true, applied: true }; G.pitT0 = 0;
    G.pitManual = !player.assist.autoShift; player.assist.autoShift = true;
  }
  // two classes: the faster one starts in front, and you start in it
  const slots = S.field === 'multi' && !order && !G.live ? (() => { const f = roster.map((r, k) => [k, clubOf(r) ? 1 : 0]).sort((a, b) => a[1] - b[1] || a[0] - b[0]).map((q) => q[0]); return f; })() : null;
  if (mode === 'race' && !G.live) { const C = W && W.C; G.teams = C ? champTeams(C) : S.teams !== '1' ? teamsOf(['You', ...roster.slice().sort((a, b) => b.skill - a.skill).map((r) => r.name)], +S.teams, { name: myArt().name || 'Your team', col: S.color }) : {}; if (G.teams.You) player.team = G.teams.You.id + 1; }
  let slot = 0;
  for (let kk = 0; kk < n; kk++) {
    const k = slots ? slots[kk] : kk, r = roster[k];
    let gslot;
    if (order) gslot = order.indexOf(r.name); else { if (slot === pSlot) slot++; gslot = slot++; }
    const g = gridSlot(gslot);
    const spec = carOf(r), ai = new AICar(T, vpOf(spec), { P: carFromSetup(null, spec), spec, s: g.s, d: g.d, skill: r.skill * (W ? W.form[r.name] || 1 : 1), name: r.name, color: (G.teams[r.name] || r).col || r.color, number: r.number, trait: TRAITS[r.name] }); ai.car.team = G.teams[r.name] ? G.teams[r.name].id + 1 : 0;
    ai.car.fuel = player.fuel; ai.car.resetTyres(player.tT[0]);
    ai.car.weather = G.wx; ai.car.compound = player.compound; ai.car.amb = G.amb; ai.gamble = 4 + Math.random() * 40; ai.wxT = 0;
    ai.slot = gslot; ai.mesh = addMesh(ai.color, r.number, '#111', spec, G.teams[r.name] && G.teams[r.name].me ? { style: S.livery, c2: S.color2 } : null);
    ai.car.useMul = player.useMul;
    { const m = k % (PIT.boxes.length - 1); ai.box = PIT.boxes[m >= 5 ? m + 1 : m]; } // (two cars of a team share a box; the sixth is yours)
    const L = raceLaps();
    ai.pitT = timed() ? G.dur * (0.3 + 0.4 * Math.random()) : 0; ai.swapped = false; // endurance: when this team plans its driver change
    ai.pitLap = timed() ? 0 : S.pitRule === '1' && L >= 3 ? 2 + Math.floor(Math.random() * (L - 2)) : 0; // stop at the end of this lap
    ais.push(ai);
  }
  if (G.ghostBest) {
    ghostMesh = addMesh('#9fd3ff', 1, '#9fd3ff', carById(S.car));
    ghostMesh.mesh.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; o.material = ms.map((m) => { const c = m.clone(); c.transparent = true; c.opacity = 0.28; c.depthWrite = false; return c; }); if (o.material.length === 1) o.material = o.material[0]; } });
    ghostMesh.blob.visible = false; ghostMesh.mesh.visible = false;
  }
  // timing entries (the tower, sectors, flags) and the replay recorder
  const ent = (o) => Object.assign(o, { out: false });
  E0 = ent({ name: 'You', me: true, color: S.color, car: player, ai: null, prog: () => G.prog, finished: () => G.finished, finishTime: () => G.finishTime });
  const entries = [E0, ...ais.map((a) => (a.ent = ent({ name: a.name, color: a.color, car: a.car, ai: a, cls: a.spec && a.spec.cls, prog: () => a.prog, finished: () => a.finished, finishTime: () => a.finishTime })))];
  RC.start(mode, entries, mode === 'race' ? raceLaps() + 12 : 0, mode === 'race' ? null : store.get('sect1', null));
  G.rec = new Recorder(ais.length + 2, 240, 20); G.scMeshR = null;
  G.towerT = 0; if (mode === 'race') G.gridP = standings().findIndex((e) => e.me) + 1;
  applySettings();
  input.clear();
  world.setLights(0);
  showOnly('play');
  eng.reset(); com.reset(); G.roll = null;
  if (mode === 'race' && rolling()) { // the field is already moving, two by two; your car holds its place until the green light
    G.roll = { s: T.L - ROLL.from, v: ROLL.v }; world.setLights(5);
    const go = (c) => { c.vx = ROLL.v; c.gear = 2; c.rpm = 5000; };
    const pl = G.roll.pilot = new AICar(T, vpOf(carById(S.car)), { s: player.s, d: 0, skill: 0.95, name: 'pilot' }); pl.car = player; G.roll.manual = !player.assist.autoShift; player.assist.autoShift = true;
    [[player, pl, pSlot], ...ais.map((a) => [a.car, a, order ? order.indexOf(a.name) : a.slot])].forEach(([c, a, k]) => { go(c); const g = gridSlot(k); a.form = { s: g.s, d: g.d, v: ROLL.v, k }; a.offset = g.d - sample(T, g.s).drl; });
    flash('ROLLING START', 'Your car holds formation. Race on the green light', 4);
  }
  if (mode === 'tt') { G.go = true; G.state = 'race'; flash('GO', 'Time trial: cross the line to start a lap'); }
  if (mode === 'quali' || mode === 'practice') {
    G.go = true; G.state = 'race';
    flash(mode === 'quali' ? 'QUALIFYING' : 'PRACTICE', mode === 'quali' ? 'Out-lap, then three timed laps' : 'Free running: end the session from the pause menu', 2.5);
  }
  $('pEnd').hidden = !(mode === 'quali' || mode === 'practice');
  camInit = true;
}

function showOnly(which) {
  if (which !== 'play' && which !== 'pause') $('coBar').hidden = true; else setTimeout(coBar, 0);
  $('menu').hidden = which !== 'menu'; if (which === 'menu') drawMenuMap();
  $('hud').hidden = which !== 'play';
  $('touch').hidden = which !== 'play';
  $('pause').hidden = which !== 'pause';
  $('results').hidden = which !== 'results'; $('podium').hidden = which !== 'podium';
  $('settings').hidden = true; $('help').hidden = true;
  if (which === 'pause') { $('hud').hidden = false; }
  $('posBox').hidden = G.mode !== 'race'; document.body.dataset.mode = G.mode || '';
  $('tower').hidden = G.mode !== 'race' || !!G.live; if (!G.live) $('liveBoard').hidden = true;
  $('replayUI').hidden = which !== 'replay';
  if (which === 'replay') { $('hud').hidden = true; $('touch').hidden = true; }
  $('hub').hidden = true;
  const wk = !!G.W && G.mode !== 'tt';
  $('resLive').hidden = !G.live; $('pLive').hidden = $('pLen').hidden = !G.live || G.mode === 'race'; $('pRestart').hidden = !!(G.live && G.mode === 'race');
  $('resAgain').hidden = wk || !!G.live; $('resNext').hidden = !wk;
  $('aLim').hidden = G.mode !== 'race';
  $('pitBtn').hidden = !(G.mode === 'race' || G.mode === 'practice' || G.mode === 'quali');
}

function flash(text, sub = '', t = 2) { G.msg = text; G.msgSub = sub; G.msgT = t; }

// ---------- attract mode (menu background) ----------
function startAttract() {
  G.co = null; coBar(); if (G.event || G.planOn) { G.event = null; G.planOn = false; ovOff(); }
  endGuide(false);
  endLive();
  endDaily();
  clearCars(); G.state = 'menu'; G.mode = null;
  G.wx = weatherFor('menu'); G.wxT = 0; applyEnvironment(true); world.setWet(G.wx.anyWater ? G.wx : null);
  for (let k = 0; k < 6; k++) {
    const [name, color, number] = RIVALS[k];
    const s = 120 + k * 45;
    const spec = carOf({ name }), ai = new AICar(T, vpOf(spec), { P: carFromSetup(null, spec), spec, s, d: sample(T, s).drl, skill: 0.95 - k * 0.004, name, color, number });
    ai.car.resetTyres(85); ai.car.fuel = 20; ai.car.weather = G.wx; ai.car.compound = G.wx.bestFor('slick');
    ai.place(s, sample(T, s).drl, vp[Math.floor(s / T.ds)] * 0.85); ai.react = 0;
    ai.mesh = addMesh(color, number, '#111', spec); ais.push(ai);
  }
  G.attract = { t: 0, target: 0 };
  showOnly('menu');
  world.setLights(0);
}

// ---------- camera ----------
// pit crews: a small pool placed at whichever cars are being serviced
const crews = [], WHITE = new THREE.Color('#ffffff');
function updateCrews() {
  const list = [];
  if (G.pitSt && G.pitSt.phase === 'service' && playerMesh) list.push(playerMesh.mesh);
  for (const a of ais) if (a.pitSt && a.pitSt.phase === 'service') list.push(a.mesh.mesh);
  while (crews.length < list.length && crews.length < 4) { const c = makeCrew(); scene.add(c); crews.push(c); }
  crews.forEach((c, k) => {
    const m = list[k]; c.visible = !!m; if (!m) return;
    c.position.copy(m.position); c.rotation.set(0, m.rotation.y, 0);
    const pc = m.userData.team; if (pc) c.userData.suit.color.copy(pc).lerp(WHITE, 0.45);
  });
}
let camInit = true;
const camG = { x: 0, y: 0 }; let camT = 0, camAmp = 0;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let camYaw = 0;
let camZ = 0;
// cockpit: the driver's eye in the car body (rolls and pitches with it), the head leaning against the
// g-forces and shaken by the road, the horizon partly steadied as a driver's neck does
const eyeP = new THREE.Vector3(), eyeL = new THREE.Vector3(), upB = new THREE.Vector3(), headV = { x: 0, y: 0 };
function setCockpit(on) {
  if (!playerMesh || !cockpit) return;
  cockpit.visible = on;
  $('hud').classList.toggle('cockpit', on);
  const gm = playerMesh.mesh.userData.glassMesh; if (gm) gm.visible = !on; if (playerMesh.mesh.userData.shell) playerMesh.mesh.userData.shell.visible = !on;
  // from inside, the shell's inner faces (roof, pillars) are hidden so the trim shows; the bonnet still shows
  const pm = playerMesh.mesh.userData.paint, side = on ? THREE.FrontSide : THREE.DoubleSide;
  if (pm && pm.side !== side) { pm.side = side; pm.needsUpdate = true; }
  const dec = playerMesh.mesh.userData.dec; if (dec && dec.side !== side) { dec.side = side; dec.needsUpdate = true; } // (the windscreen banner is read from outside only)
  const near = on ? 0.06 : 0.5;
  if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
}
const camK = () => S.camMove === 'calm' ? 0.35 : S.camMove === 'strong' ? 1.5 : 1;
function cockpitCamera(dt, v) {
  const body = playerMesh.mesh.userData.body;
  body.updateWorldMatrix(true, false);
  const ex = (k) => 1 - Math.exp(-k * dt);
  // head lean: lateral and longitudinal g move the head a couple of centimetres
  headV.x += (Math.max(-2, Math.min(2, -(player.ay || 0) / 9.81)) * 0.026 * camK() - headV.x) * ex(6);
  headV.y += (Math.max(-2, Math.min(2, (player.ax || 0) / 9.81)) * 0.02 * camK() - headV.y) * ex(6);
  const kerb = player.surfF === 'kerb' || player.surfR === 'kerb', off = player.surfF === 'gravel' || player.surfF === 'grass';
  const buzz = (kerb ? 0.006 : 0) + (off ? 0.009 : 0) + Math.min(0.0025, v * 0.00004);
  eyeP.set(EYE[0] + headV.x + (Math.random() - 0.5) * buzz, EYE[1] + (Math.random() - 0.5) * buzz * 1.4, EYE[2] + headV.y);
  body.localToWorld(eyeP);
  eyeL.set(EYE[0] + headV.x * 0.5 + Math.max(-1.6, Math.min(1.6, -(player.delta || 0) * 9)), EYE[1] - (camera.aspect < 1 ? 1.5 : 0.95) - headV.y * 14, EYE[2] - 12); body.localToWorld(eyeL);
  upB.set(0, 1, 0).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion()));
  camera.up.set(upB.x * 0.45, 0.55 + upB.y * 0.45, upB.z * 0.45).normalize();
  camera.position.copy(eyeP); camera.lookAt(eyeL);
  if (G.shake > 0) { camera.position.y += (Math.random() - 0.5) * G.shake * 0.3; G.shake = Math.max(0, G.shake - dt * 0.8); }
  const wide = camera.aspect < 1; // (asking the window for its size here would force a page layout every frame)
  const f = (wide ? 78 : 58) + camK() * Math.min(5, v * v * 0.0011);
  if (Math.abs(camera.fov - f) > 0.004) { camera.fov = f; camera.updateProjectionMatrix(); }
  // the wheel turns with the front wheels (about 13:1) and its display updates at 15 Hz
  const u = cockpit.userData;
  turnWheel(cockpit, Math.max(-1.9, Math.min(1.9, (player.delta || 0) * 6.5)));
  const now = performance.now();
  if (now - u.lastDraw > 66) {
    u.lastDraw = now;
    const kmh = S.units === 'mph' ? player.speed * 2.23694 : player.speed * 3.6;
    const uP = PIT.uCar(player);
    drawDash(cockpit, { rpm: player.rpm, red: player.P.redline, gear: player.reverse ? 'R' : String(player.gear), speed: Math.round(kmh), unit: S.units === 'mph' ? 'MPH' : 'KM/H',
      delta: G.liveDelta === undefined ? null : G.liveDelta, info: `${player.fuel.toFixed(1)} KG`, tyres: player.tT, brakes: player.tB ? [(player.tB[0] + player.tB[1]) / 2, (player.tB[2] + player.tB[3]) / 2] : null, warn: carWarning(), foot: G.lapS || '', limiter: !!G.pitSt && uP >= PIT.uLine && uP < PIT.uOut, tc: player.tcOn, abs: player.absOn });
  }
}
// the most urgent thing the car has to say
function carWarning() {
  const p = player, f = Math.max(...p.flat);
  return p.fuel < 1.2 && G.mode === 'race' ? 'LOW FUEL' : p.tB[0] > 740 || p.tB[2] > 740 ? 'BRAKES HOT' : p.tW > 111 ? 'ENGINE HOT' : p.tG > 135 ? 'GEARBOX HOT' : f > 0.25 ? 'FLAT SPOT' : Math.max(...p.pick) > 0.45 ? 'DIRTY TYRES' : G.cam === 3 && p.damage > 0.15 ? 'DAMAGE ' + Math.round(p.damage * 100) + '%' : '';
}
// A smoothed value following a moving target, solved exactly for the time that passed. (Stepping part of
// the way each frame makes the lag depend on the frame time: every late frame then shifts the picture.)
function glide(cur, from, to, k, dt) {
  if (dt <= 0) return cur; const e = Math.exp(-k * dt), s = (to - from) / (k * dt);
  return to - s + (cur - from + s) * e;
}
const glideV = (c, a, b, k, dt) => c.set(glide(c.x, a.x, b.x, k, dt), glide(c.y, a.y, b.y, k, dt), glide(c.z, a.z, b.z, k, dt));
const camWas = { d: new THREE.Vector3(), l: new THREE.Vector3(), h: 0, z: 0 };
function updateCamera(dt, x, y, h, v, mode, z = 0) {
  setCockpit(mode === 3);
  if (mode === 3) { camInit = false; camera.up.set(0, 1, 0); return cockpitCamera(dt, v); }
  camera.up.set(0, 1, 0);
  const fwd = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
  if (camInit) { camYaw = camWas.h = h; camWas.z = z; }
  let dy = h - camYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); let dh = h - camWas.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); camWas.h = h;
  const ex = (k) => 1 - Math.exp(-k * dt); // frame-rate independent smoothing
  camYaw = glide(camYaw, camYaw + dy - dh, camYaw + dy, mode === 2 ? 30 : 7, dt);
  const cf = new THREE.Vector3(Math.cos(camYaw), 0, -Math.sin(camYaw));
  camZ = camInit ? z : glide(camZ, camWas.z, z, mode === 4 ? 22 : 8, dt); camWas.z = z;
  const base = new THREE.Vector3(x, mode === 2 ? z : camZ, -y);
  let desired, look;
  if (mode === 2) {
    desired = base.clone().addScaledVector(fwd, 0.95).add(new THREE.Vector3(0, 1.08, 0));
    look = desired.clone().addScaledVector(fwd, 20).add(new THREE.Vector3(0, -0.6, 0));
    camPos.copy(desired); camLook.copy(look);
  } else {
    const low = mode === 4, dist = mode === 1 ? 9.5 : low ? 4.9 : 6.4, hgt = mode === 1 ? 3.3 : low ? 1.28 : 2.05;
    desired = base.clone().addScaledVector(cf, -dist - Math.min(1.2, v / 60)).add(new THREE.Vector3(0, hgt, 0));
    look = base.clone().addScaledVector(fwd, low ? 7 : 4).add(new THREE.Vector3(0, low ? 0.85 : 1.0, 0));
    if (camInit) { camPos.copy(desired); camLook.copy(look); camWas.d.copy(desired); camWas.l.copy(look); }
    glideV(camPos, camWas.d, desired, 13.2, dt); glideV(camLook, camWas.l, look, 19.7, dt); camWas.d.copy(desired); camWas.l.copy(look);
  }
  camInit = false;
  camera.position.copy(camPos);
  if (mode !== 2 && player) {
    // chase camera: a soft spring on g-forces (pulls back on throttle, dips under braking, swings out in corners)
    const gx = Math.max(-2.5, Math.min(2.5, player.ax / 9.81)), gy = Math.max(-2.5, Math.min(2.5, player.ay / 9.81));
    // (two filters in a row: a gear change or a stab of brake starts the movement gently, with no jerk)
    camG.fx = (camG.fx || 0) + (gx - (camG.fx || 0)) * ex(7); camG.fy = (camG.fy || 0) + (gy - (camG.fy || 0)) * ex(7);
    camG.x += (camG.fx - camG.x) * ex(7); camG.y += (camG.fy - camG.y) * ex(7);
    const side = new THREE.Vector3(Math.sin(camYaw), 0, Math.cos(camYaw));
    camera.position.addScaledVector(cf, -camG.x * 0.34 * camK()).addScaledVector(side, camG.y * 0.17 * camK());
    camera.position.y += camG.x * 0.09 * camK();
    // dips and crests: the camera sinks in a compression and floats over a crest
    const gz = player.trackI >= 0 && T.kv ? Math.max(-1, Math.min(1.5, v * v * T.kv[player.trackI] / 9.81)) : 0;
    camG.z = (camG.z || 0) + (gz - (camG.z || 0)) * ex(6);
    camera.position.y -= camG.z * 0.16;
    // never below the ground behind the car on a steep climb
    camera.position.y = Math.max(camera.position.y, worldHeight(T, camera.position.x, -camera.position.z) + (mode === 4 ? 0.95 : 1.1));
  }
  if (player) {
    // road texture: kerb ribs and the run-off shake the camera, a faint buzz with speed
    const kerb = player.surfF === 'kerb' || player.surfR === 'kerb', off = player.surfF === 'gravel' || player.surfF === 'grass';
    const amp = camAmp += ((kerb ? 0.014 : 0) + (off ? 0.022 : 0) + Math.min(0.003, v * 0.00005) - camAmp) * ex(14), ampK = amp * (mode === 2 ? 0.4 : 1);
    if (amp > 0 && G.cam !== 'replay') { camT += dt; camera.position.y += ampK * (Math.sin(camT * 47) * 0.7 + Math.sin(camT * 29) * 0.5); camera.position.x += ampK * 0.4 * Math.sin(camT * 37); }
  }
  if (G.shake > 0) { const q = timeAll; camera.position.x += Math.sin(q * 61) * 0.3 * G.shake; camera.position.y += Math.sin(q * 53 + 1) * 0.3 * G.shake; G.shake = Math.max(0, G.shake - dt * 0.8); }
  if (mode !== 2 && player) camera.up.addScaledVector(new THREE.Vector3(Math.sin(camYaw), 0, Math.cos(camYaw)), camG.y * 0.011 * camK()).normalize(); // leans a little in fast corners
  camera.lookAt(camLook);
  const wide = camera.aspect < 1; // (asking the window for its size here would force a page layout every frame)
  const f = (wide ? 78 : 58) + camK() * Math.min(13, v * 0.045 + v * v * 0.0016);
  if (Math.abs(camera.fov - f) > 0.004) { camera.fov = f; camera.updateProjectionMatrix(); }
}

// The picture behind the menu: the leader seen from the checked corner cameras, and from the air in between.
const tvCam = { k: -2, t: 0, look: null, pos: null, fov: 0 };
function attractCamera(dt) {
  camera.up.set(0, 1, 0); if (camera.near !== 0.5) { camera.near = 0.5; camera.updateProjectionMatrix(); }
  const a = ais[0]; if (!a) return;
  const st = tvCam, D = T.dirCams || [], q = a.car._ip || { x: a.x, y: a.y, zV: a.car.z || 0, h: a.car.h }, car = new THREE.Vector3(q.x, q.zV + 0.8, -q.y), e = (k) => 1 - Math.exp(-k * dt);
  const left = (c) => { const n = ((c.to - c.from) % T.L + T.L) % T.L, d = ((a.s - c.from) % T.L + T.L) % T.L; return d < n ? n - d : -1; };
  st.t += dt;
  let k = st.k;
  if (k >= 0 ? left(D[k]) < 0 : k === -2 || st.t > 4) k = D.findIndex((c) => left(c) > 90); // (never a shot too short to look at)
  if (k !== st.k) { st.k = k; st.t = 0; st.look = null; st.pos = null; st.fov = 0; }
  if (!st.look) st.look = car.clone();
  st.look.lerp(car, e(k >= 0 ? 11 : 6));
  let fov = 34;
  if (k >= 0) { const c = D[k].cam; camera.position.set(c.x, c.z, -c.y); fov = Math.max(6, Math.min(50, 2 * Math.atan(5.5 / camera.position.distanceTo(car)) * 180 / Math.PI * 1.7)); }
  else {
    const h = q.h || 0, want = car.clone().add(new THREE.Vector3(-24 * Math.cos(h) + 30 * Math.sin(h), 48, 24 * Math.sin(h) + 30 * Math.cos(h)));
    if (!st.pos) st.pos = want.clone(); st.pos.lerp(want, e(1.6)); camera.position.copy(st.pos);
  }
  st.fov = st.fov ? st.fov + (fov - st.fov) * e(4) : fov;
  camera.lookAt(st.look); if (Math.abs(camera.fov - st.fov) > 0.01) { camera.fov = st.fov; camera.updateProjectionMatrix(); }
}

// ---------- minimap ----------
const mini = $('mini'), mctx = mini.getContext('2d');
let miniBase = null, miniTf = null;
function drawMiniBase() {
  const W = mini.width, H = mini.height;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < T.N; i++) { minX = Math.min(minX, T.x[i]); maxX = Math.max(maxX, T.x[i]); minY = Math.min(minY, T.y[i]); maxY = Math.max(maxY, T.y[i]); }
  const sc = Math.min((W - 24) / (maxX - minX), (H - 24) / (maxY - minY));
  const ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2;
  miniTf = (x, y) => [ox + (x - minX) * sc, H - (oy + (y - minY) * sc)];
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.lineJoin = 'round'; g.lineCap = 'round';
  for (const [w, col] of [[9, 'rgba(0,0,0,.6)'], [5, '#e9ebee']]) {
    g.strokeStyle = col; g.lineWidth = w; g.beginPath();
    for (let i = 0; i <= T.N; i += 3) { const [px, py] = miniTf(T.x[i % T.N], T.y[i % T.N]); i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.closePath(); g.stroke();
  }
  const [sx, sy] = miniTf(T.x[0], T.y[0]); g.fillStyle = '#e10600'; g.fillRect(sx - 6, sy - 2, 12, 4);
  miniBase = c;
}
function drawMini() {
  if (!miniBase) return;
  mctx.clearRect(0, 0, mini.width, mini.height); mctx.drawImage(miniBase, 0, 0);
  if (RC.sc) { const [px, py] = miniTf(RC.sc.ai.x, RC.sc.ai.y); mctx.fillStyle = '#ffb000'; mctx.strokeStyle = '#000'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(px, py, 7, 0, 7); mctx.fill(); mctx.stroke(); }
  for (const a of ais) { if (a.out) continue; const [px, py] = miniTf(a.x, a.y); mctx.fillStyle = a.color; mctx.strokeStyle = '#000'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(px, py, 6, 0, 7); mctx.fill(); mctx.stroke(); }
  if (G.live) for (const o of ON.others.values()) { const [px, py] = miniTf(o.x, o.y); mctx.fillStyle = o.color; mctx.strokeStyle = '#000'; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(px, py, 6, 0, 7); mctx.fill(); mctx.stroke(); }
  if (player) { const [px, py] = miniTf(player.x, player.y); mctx.fillStyle = '#e10600'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 3; mctx.beginPath(); mctx.arc(px, py, 8, 0, 7); mctx.fill(); mctx.stroke(); }
}

// ---------- menu map ----------
// Lettering, dots and line keep the same size on screen whatever the shape of the circuit; a name that would
// run into another one, or out of the picture, goes to the other side of its corner or is left out.
function drawMenuMap() {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < T.N; i++) { minX = Math.min(minX, T.x[i]); maxX = Math.max(maxX, T.x[i]); minY = Math.min(minY, T.y[i]); maxY = Math.max(maxY, T.y[i]); }
  for (const id of ['menuMap', 'menuMap2']) {
    const svg = $(id), W = svg.clientWidth; if (!W) continue;
    const H = id === 'menuMap2' ? svg.clientHeight : Math.max(120, Math.min(W * 1.15, W * (maxY - minY) / (maxX - minX) * 0.7 + 24)); if (H < 40) continue;
    const F = id === 'menuMap2' ? (H < 130 ? 10 : 11) : 12, padX = Math.min(W * 0.2, 72), sc = Math.min((W - 2 * padX) / (maxX - minX), (H - 20) / (maxY - minY));
    const ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2, tf = (x, y) => [ox + (x - minX) * sc, H - oy - (y - minY) * sc];
    let d = ''; const line = [];
    for (let i = 0; i < T.N; i += 4) { const [px, py] = tf(T.x[i], T.y[i]); d += (i ? 'L' : 'M') + px.toFixed(1) + ' ' + py.toFixed(1); line.push([px, py]); }
    d += 'Z';
    const boxes = []; let lab = '';
    for (const [n, s, side0] of TRACK.mapLabels) {
      const i = Math.round(s / T.ds) % T.N, [px, py] = tf(T.x[i], T.y[i]), w = n.length * F * 0.53 + 2; let best = null;
      lab += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.6" fill="#e10600"/>`;
      for (const side of [side0 > 0 ? 1 : -1, side0 > 0 ? -1 : 1]) for (const dy of [0, -F * 0.7, F * 0.7]) {
        const x0 = side > 0 ? px + 6 : px - 6 - w, b = [x0, py + dy - F * 0.55, x0 + w, py + dy + F * 0.55];
        if (b[0] < -4 || b[2] > W + 4 || b[1] < 0 || b[3] > H || boxes.some((o) => b[0] < o[2] + 2 && b[2] > o[0] - 2 && b[1] < o[3] && b[3] > o[1])) continue;
        let on = 0; for (const [x, y] of line) if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) on++;
        const cost = on + (side === (side0 > 0 ? 1 : -1) ? 0 : 1.5) + Math.abs(dy) * 0.1; if (!best || cost < best.cost) best = { cost, b, side, dy };
      }
      if (best && best.cost < 14) { boxes.push(best.b); lab += `<text x="${(px + best.side * 6).toFixed(1)}" y="${(py + best.dy + F * 0.35).toFixed(1)}" text-anchor="${best.side > 0 ? 'start' : 'end'}" style="font-size:${F}px;stroke-width:3px">${n}</text>`; }
    }
    const [sx, sy] = tf(T.x[0], T.y[0]);
    svg.setAttribute('viewBox', `0 0 ${W} ${H.toFixed(0)}`);
    svg.innerHTML = `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="7" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#fff" stroke-width="3.2" stroke-linejoin="round"/><rect x="${(sx - 5).toFixed(1)}" y="${(sy - 1.5).toFixed(1)}" width="10" height="3" fill="#e10600"/>${lab}`;
  }
}

// ---------- HUD ----------
const ledsEl = $('leds');
ledsEl.innerHTML = Array.from({ length: 10 }, () => '<i></i>').join('');
const leds = [...ledsEl.children];
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setClass(el, k, on) { if (el.classList.contains(k) !== on) el.classList.toggle(k, on); }

function cornerName(s) { for (const c of T.corners) if ((s >= c.s0 && s < c.s1) || (s + T.L >= c.s0 && s + T.L < c.s1)) return c.name; return ''; }

function standings() {
  const list = [{ me: true, prog: G.prog, finished: G.finished, finishTime: G.finishTime, name: 'You', ent: E0, dnf: false }];
  for (const a of ais) list.push({ me: false, prog: a.prog, finished: a.finished, finishTime: a.finishTime, name: a.name, ai: a, ent: a.ent, dnf: !!a.retired });
  // finishers by time, then cars still running by distance, then retirements by distance covered
  list.sort((p, q) => (p.finished && q.finished ? p.finishTime - q.finishTime : p.finished ? -1 : q.finished ? 1 : p.dnf !== q.dnf ? (p.dnf ? 1 : -1) : q.prog - p.prog));
  return list;
}

const clockText = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} LEFT`; };
// Automatic throttle: holds the car at the speed the corner ahead allows (less in the wet); it never brakes.
function autoThrottle() {
  if (player.trackI < 0) return 0.6;
  let lim = 1e9; for (let k = 2; k < 8; k++) lim = Math.min(lim, vp[(player.trackI + k) % T.N]);
  lim *= 0.96 * Math.sqrt(Math.max(0.35, Math.min(1, (player.gripK || 1) / 0.95)));
  return Math.max(0, Math.min(1, 0.55 + (lim - player.speed) / 3));
}
function updateHUD() {
  const v = player.speed * (S.units === 'mph' ? 2.23694 : 3.6);
  setText('speed', String(Math.round(v)));
  setText('gear', G.pitSt && G.pitSt.phase === 'service' ? 'N' : player.reverse ? 'R' : (player.speed < 0.5 && player.throttleIn < 0.05 && !G.go ? 'N' : String(player.gear)));
  const r = player.rpm;
  const lit = Math.max(0, Math.min(10, Math.round((r / player.P.redline - 0.706) / 0.027)));
  leds.forEach((el, k) => {
    const on = k < lit; const cls = r > player.P.redline * 0.976 ? 'b' : k < 4 ? 'g' : k < 7 ? 'y' : 'r';
    el.className = on ? cls : '';
  });
  setClass($('brk'), 'slip', player.lock >= 1); setClass($('gas'), 'slip', !!player.spin); setClass($('aLim'), 'hit', G.limits > 0);
  setClass($('aAbs'), 'on', player.absOn); setClass($('aTc'), 'on', player.tcOn);
  // tyres (blue cold, green in the window, yellow/red overheating), fuel, damage
  for (let k = 0; k < 4; k++) {
    const t = player.tT[k] + (player.compound === 'wet' ? 30 : 0); // wets work about 30 °C cooler
    // grip use: a ring that brightens as the tyre nears its limit, orange when sliding, red when locked or spinning
    const u = player.wUse[k], sl = player.wSlide[k];
    const g = player.speed < 3 ? '' : (player.lock >= 1 || (player.spin && k >= 2)) ? ' lk' : sl > 6000 && u > 0.9 ? ' sl' : u > 0.88 ? ' lim' : '';
    const cls = (t < 65 ? 'c' : t < 80 ? 'w' : t < 105 ? 'o' : t < 118 ? 'h' : 'x') + g;
    const el = $('t' + k); if (el.className !== cls) el.className = cls;
  }
  setText('tTemp', Math.round((player.tT[0] + player.tT[1] + player.tT[2] + player.tT[3]) / 4) + '°C');
  setText('fuel', player.fuel.toFixed(1) + ' kg' + (G.mode === 'race' && raceLaps() >= 5 ? ` · ${Math.min(99, player.fuel / G.fuelLap).toFixed(1)} laps` : ''));
  setText('cmp', player.compound === 'wet' ? 'WET' : 'SLICK');
  if ((G.hudWx = (G.hudWx || 0) + 1) % 30 === 1) { const d = G.wx.describe(player.s, world.dark > 0.5), run = HOUR_RUN[S.tod], h = run ? hourNow() : 0; setText('wxs', d.sky + ' · ' + d.track + (run ? ` · ${Math.floor(h)}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}` : '')); }
  if (G.hudWx % 60 === 2 || ($('pitPlan').hidden === false && G.pitSt)) showPlan();
  const pt = pitText(); setText('pitInfo', pt); $('pitInfo').hidden = !pt;
  { const w = G.cam === 3 ? '' : carWarning(); setText('carW', w); }
  setText('dmg', player.damage > 0.02 ? 'DMG ' + Math.round(player.damage * 100) + '%' : '');
  if (G.live && G.mode === 'race') { const st = liveOrder(); setText('pos', `P${st.findIndex((e) => e.me) + 1}/${st.length}`); setText('lap', `${Math.max(1, Math.min(+S.laps, G.lap))}/${S.laps}`); setText('aLim', `TRACK LIMITS ${Math.min(3, G.limits)}/3`); }
  else if (G.mode === 'race') {
    const st = standings(); const p = st.findIndex((e) => e.me) + 1;
    setText('pos', `P${p}/${st.length}`);
    { const n = raceLaps(); setText('lap', timed() && !G.finalLap ? `${Math.max(1, G.lap)}/~${n}` : `${Math.max(1, Math.min(n, G.lap))}/${n}`); }
    setText('aLim', `TRACK LIMITS ${Math.min(3, G.limits)}/3`);
  } else setText('lap', String(Math.max(1, G.lap)));
  const cur = G.lap >= 1 ? G.raceTime - G.lapStart : 0;
  setText('lapTime', G.lap >= 1 ? fmt(cur) : '0:00.000');
  setText('last', fmt(G.lastLap)); setText('best', fmt(G.mode === 'tt' ? (G.bestTT ? G.bestTT.time : null) : G.bestLap));
  // live delta to best
  const del = $('delta');
  if (G.bestTrace && G.lap >= 1 && player.s > 30) {
    const k = player.s / TRACE, i = Math.floor(k), f = k - i;
    const b = G.bestTrace[i] + (G.bestTrace[i + 1] - G.bestTrace[i]) * f;
    if (isFinite(b)) { const dlt = cur - b; G.liveDelta = dlt; setText('delta', (dlt >= 0 ? '+' : '−') + Math.abs(dlt).toFixed(2)); setClass(del, 'good', dlt < 0); setClass(del, 'bad', dlt >= 0); }
  } else { G.liveDelta = null; setText('delta', G.invalid ? 'Lap invalid' : ''); }
  if (G.invalid && !G.bestTrace) { setClass(del, 'bad', true); }
  setText('corner', cornerName(player.s));
  // sector times: purple (fastest of the session, or your all-time best outside races), green (personal best), yellow
  const vw = E0 ? E0.tm.view : [null, null, null];
  for (let k = 0; k < 3; k++) {
    const v = vw[k], el = $('sec' + k), txt = v ? v.t.toFixed(3) : '', cls = v ? v.cls : '';
    if (el.textContent !== txt) el.textContent = txt;
    if (el.className !== cls) el.className = cls;
  }
  // race control: the flag at the player's part of the track, the timing tower
  const fl = G.mode === 'race' ? RC.flag || '' : '';
  if (hudCache.flag !== fl) {
    hudCache.flag = fl; const f = $('flag');
    f.hidden = !fl; f.className = fl;
    f.textContent = ({ yellow: 'YELLOW FLAG', dyellow: 'DOUBLE YELLOW', blue: 'BLUE FLAG · LET THEM BY', sc: 'SAFETY CAR', scin: 'SAFETY CAR IN THIS LAP', green: 'GREEN FLAG' })[fl] || '';
  }
  if (G.mode === 'race') {
    G.towerT -= 1 / 60;
    if (G.towerT <= 0) {
      G.towerT = 0.25;
      const port = window.innerWidth < window.innerHeight;
      RC.tower($('tower'), standings().map((e) => e.ent), { lap: G.lap, laps: raceLaps(), clock: !timed() ? '' : G.finalLap ? 'FINAL LAP' : clockText(G.dur - G.raceTime), maxRows: port ? 5 : window.innerHeight < 430 ? 7 : 12 });
    }
  }
  const m = $('msg');
  if (G.msgT > 0) { if (hudCache.msg !== G.msg + G.msgSub) { hudCache.msg = G.msg + G.msgSub; m.innerHTML = ''; m.append(G.msg); if (G.msgSub) { const sm = document.createElement('small'); sm.textContent = G.msgSub; m.append(sm); } } m.style.opacity = Math.min(1, G.msgT * 2); }
  else if (hudCache.msg !== '') { hudCache.msg = ''; m.textContent = ''; }
}

// ---------- race logic ----------
function playerLapLogic(sOld) {
  const s = player.s;
  // checkpoints
  if (s > 1800 && s < 2100) G.check[0] = true;
  if (s > 3800 && s < 4100) G.check[1] = true;
  const crossedFwd = sOld > T.L - 80 && s < 80, crossedBack = sOld < 80 && s > T.L - 80;
  if (crossedFwd && G.pitSt && G.mode !== 'race') { // practice/qualifying: driving through the pit lane is not a timed lap
    if (G.lap >= 1) { G.lapStart = G.raceTime; G.invalid = false; G.curTrace.fill(NaN); }
    G.check = [false, false]; G.inLap = true;
  } else if (crossedFwd) {
    if (G.lap >= 1 && G.check[0] && G.check[1]) completeLap();
    else if (G.lap === 0) { G.lap = 1; G.lapStart = G.raceTime; G.curTrace.fill(NaN); G.ghostRec = []; G.recT = 0; }
    else if (G.lap >= 1) { G.lapStart = G.raceTime; G.invalid = false; G.curTrace.fill(NaN); G.ghostRec = []; } // missed checkpoints: restart lap timing
    G.check = [false, false];
  } else if (crossedBack && G.lap >= 1) { G.lap--; G.invalid = true; }
  G.prog = (G.lap - 1) * T.L + s;
  if (G.lap === 0) G.prog = s - T.L;
  // trace for live delta
  if (G.lap >= 1) {
    const k = Math.floor(s / TRACE);
    if (isNaN(G.curTrace[k])) G.curTrace[k] = G.raceTime - G.lapStart;
  }
}

function completeLap() {
  const t = G.raceTime - G.lapStart;
  G.lastLap = t;
  G.lastValid = !G.invalid;
  const valid = !G.invalid, calMsg = G.cal ? calDone() : ''; if (valid && !G.coLap && !window.__auto) PF.lap(TRACK.id, t, DAILY_REF.lap); G.coLap = !!G.co;
  if (G.mode === 'tt' && G.daily) {
    const d = G.daily;
    const v = d.kind === 'lap' ? t : d.sector === 2 && G.sec[0] !== null && G.sec[1] !== null ? t - G.sec[0] - G.sec[1] : null;
    if (valid && v !== null) { const nb = dailyResult(v); flash(fmt(t), d.kind === 'lap' ? (nb ? 'Daily best' : 'Lap time') : `Sector 3 ${fmt(v)}${nb ? ' · daily best' : ''}`, 2.5); }
    else flash(fmt(t), valid ? 'Lap time' : 'Lap invalid: track limits', 2.5);
  } else if (G.mode === 'tt') {
    if (valid && (!G.bestTT || t < G.bestTT.time)) {
      G.curTrace[G.curTrace.length - 1] = t;
      G.bestTT = { time: t, car: S.car, trace: Array.from(G.curTrace, (x) => (isNaN(x) ? null : +x.toFixed(3))), ghost: G.ghostRec.map((p) => p.map((n) => +n.toFixed(2))) };
      // fill gaps in trace
      const tr = G.bestTT.trace; for (let i = 1; i < tr.length; i++) if (tr[i] === null) tr[i] = tr[i - 1];
      tr[0] = tr[0] === null ? 0 : tr[0];
      store.set(bestKey(), G.bestTT);
      
      G.bestTrace = Float32Array.from(tr); G.ghostBest = G.bestTT.ghost;
      if (!ghostMesh) {
        ghostMesh = addMesh('#9fd3ff', 1, '#9fd3ff', carById(S.car));
        ghostMesh.mesh.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; const cl = ms.map((m) => { const c = m.clone(); c.transparent = true; c.opacity = 0.28; c.depthWrite = false; return c; }); o.material = cl.length === 1 ? cl[0] : cl; } });
        ghostMesh.blob.visible = false;
      }
      flash(fmt(t), 'New best lap', 3);
    } else flash(fmt(t), valid ? 'Lap time' : 'Lap invalid: track limits', 2.5);
  } else if (G.mode === 'race') {
    if (valid && (G.bestLap === null || t < G.bestLap)) G.bestLap = t;
    flash(fmt(t), valid ? (G.lap + 1 === raceLaps() && (!timed() || G.finalLap) ? 'Final lap' : 'Lap ' + G.lap) : 'Lap time deleted: track limits', 2.5);
  } else { // practice and qualifying
    const pb = valid && (G.bestLap === null || t < G.bestLap);
    if (pb) G.bestLap = t;
    const left = 3 - G.lap;
    flash(fmt(t), !valid ? 'Lap time deleted: track limits' : (pb ? 'Personal best' : 'Lap time') + (G.mode === 'quali' ? (left > 0 ? ` · ${left} timed lap${left > 1 ? 's' : ''} left` : ' · session over') : ''), 2.5);
  }
  if (calMsg) flash('CALIBRATED', calMsg, 5);
  // fuel used per lap (for the fuel to add at a stop); laps with a stop are skipped
  if (G.fuelAtLap !== null && !G.pitSt && player.fuel < G.fuelAtLap) G.fuelLap = 0.5 * G.fuelLap + 0.5 * (G.fuelAtLap - player.fuel);
  G.fuelAtLap = player.fuel;
  G.lap++; G.lapStart = G.raceTime; G.invalid = false;
  G.curTrace.fill(NaN); G.ghostRec = []; G.recT = 0; G.sec = [null, null];
  if (G.mode === 'race' && (G.lap > raceLaps() || G.leadDone)) finishRace();
  if (G.mode === 'quali' && G.lap > 3) { G.state = 'finishing'; G.finishWait = 2.5; G.finished = true; }
}

function finishRace() {
  if (timed() ? !G.swapped : S.pitRule === '1' && lapsSet() >= 3 && G.stops === 0) { G.penalty += timed() ? 60 : 30; G.missedStop = true; }
  G.finished = true; G.finishTime = G.raceTime + G.penalty; G.state = 'finishing'; G.finishWait = 3;
  flash('CHEQUERED FLAG', G.penalty ? `+${G.penalty}s penalty` : '', 3);
  if (!G.live) { const k = standings().findIndex((e) => e.me) + 1; com.finish(G.raceTime, standings().map((e) => e.ent)); eng.reset(); eng.say(k === 1 ? 'That is the win! Brilliant drive' : k <= 3 ? `P${k}, that is a podium. Great job` : `Chequered flag. P${k}. Good work, bring it home`, 2, 'end', 1); }
}

function showResults() {
  G.state = 'results';
  if (G.live) { liveResults(); return; }
  const laps = raceLaps();
  // classification: time penalties included; cars still on their last lap are timed to the line at their pace
  const st = standings();
  for (const e of st) {
    e.down = 0;
    if (e.dnf) { e.total = Infinity; continue; }
    if (e.finished) { e.total = e.finishTime; e.down = Math.max(0, laps - (e.me ? G.lap : e.ai.lap) + 1); continue; }
    const rem = laps * T.L - e.prog, avg = e.ai ? Math.max(25, e.ai.v * 0.9) : 40;
    e.down = Math.floor(rem / T.L);
    e.total = G.raceTime + rem / avg;
  }
  st.sort((p, q) => (p.dnf !== q.dnf ? (p.dnf ? 1 : -1) : p.down !== q.down ? p.down - q.down : p.total - q.total));
  const rows = st.map((e, k) => {
    let gap = '';
    if (e.dnf) gap = 'DNF · ' + (e.ai.retireWhy || 'retired');
    else if (e.down >= 1) gap = `+${e.down} lap${e.down > 1 ? 's' : ''}`;
    else gap = (e.ai && e.ai.penalty ? `<small>${e.ai.penalty} s pen.</small> ` : '') + (k === 0 ? fmt(e.total) : '+' + (e.total - st[0].total).toFixed(3));
    const color = e.me ? S.color : e.ai.color;
    const best = e.me ? G.bestLap : (isFinite(e.ai.bestLap) ? e.ai.bestLap : null);
    return `<tr class="${e.me ? 'me' : ''}"><td>${k + 1}</td><td><span class="dot" style="background:${color}"></span>${e.name}${S.field === 'multi' ? ` <small>${e.ent.cls || 'GT3'} P${st.slice(0, k + 1).filter((q) => (q.ent.cls || '') === (e.ent.cls || '')).length}</small>` : ''}</td><td class="n">${gap}</td><td class="n">${fmt(best)}</td></tr>`;
  }).join('');
  $('resTable').innerHTML = `<thead><tr><th>Pos</th><th>Driver</th><th class="n">Time / gap</th><th class="n">Best lap</th></tr></thead><tbody>${rows}</tbody>`;
  const p = st.findIndex((e) => e.me) + 1; { const pt = {}; st.forEach((e, k) => { pt[e.name] = e.dnf ? 0 : POINTS[k] || 0; }); $('resTeams').innerHTML = teamHtml(G.teams, pt); G.teamP = teamTable(G.teams, pt).findIndex((x) => x.me) + 1; }
  $('resTitle').textContent = p === 1 ? TRACK.win : `FINISHED P${p}`;
  if (G.daily && G.daily.kind === 'race') {
    const me = st.find((e) => e.me), ok = me && !me.dnf;
    if (ok) dailyResult(p);
    const m = ok ? medalFor(G.daily, p) : -1;
    $('resTitle').textContent += m >= 0 ? ` · ${MEDALS[m].toUpperCase()} MEDAL` : ' · NO MEDAL';
  }
  { const me = st[p - 1], ab = myArt(), cls = me.ent.cls || 'GT3'; // the driver's record
    PF.race({ id: TRACK.id, p, n: st.length, grid: G.gridP || st.length, dnf: !!me.dnf, clean: !G.knocks && !G.limits && !G.penalty, fastest: RC.sb && RC.sb.lapBy === E0, laps, minutes: timed() ? minutes() : 0, km: laps * T.L / 1000, wet: G.wx.anyWater, night: world.dark > 0.5, elite: +S.difficulty >= 0.99, bare: S.abs === 'off' && S.tc === '0' && S.stability === 'off', manual: S.gears === 'manual', car: S.car, art: ab.st.length > 0, multi: S.field === 'multi', classP: st.slice(0, p).filter((q) => (q.ent.cls || 'GT3') === cls).length, event: !!G.event }); }
  const rateTxt = rateRace(null); if (G.event) eventDone(p, st);
  if (G.W) { awardRace(st); if (G.W.C) $('resTitle').textContent += G.W.C.done ? ' · FINAL ROUND' : ` · ROUND ${G.W.C.round - 1}`; }
  $('resSub').textContent = `${G.W && G.W.rep ? G.W.rep + ' · ' : ''}${timed() ? lengthText() + ' · ' : ''}${laps} lap${laps > 1 ? 's' : ''} · rival pace ${G.W && G.W.C && G.W.C.car ? TIERS[G.W.C.car.tier][1] : ({ '0.93': 'Club', '0.965': 'Pro', '0.995': 'Elite' })[S.difficulty] || ''}${G.penalty ? ` · ${G.penalty}s penalty included${G.missedStop ? ' (${timed() ? 60 : 30} s for missing the mandatory stop)' : ''}` : ''} · ${rateTxt}`;
  audio.suspend(); eng.reset();
  if (st.length >= 4 && p <= 3 && st.slice(0, 3).every((e) => !e.dnf)) { showOnly('podium'); podium(st.slice(0, 3)); return; }
  showOnly('results');
}

// ---------- championship and race weekends ----------
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
// championships: six rounds at this circuit, a world series of six circuits, or a grand tour of all of them
const TOUR = Object.keys(TRACKS);
let champKind = ['tour', 'career', 'grand'].includes(store.get('champKind', 'home')) ? store.get('champKind', 'home') : 'home';
const champKey = () => champKind === 'career' ? 'career1' : champKind === 'tour' ? 'series1' : champKind === 'grand' ? 'grand1' : 'champ1';
// career: seasons of six circuits at rising levels. A team's contract sets a finishing target for each
// race and a rival to beat; results build reputation, which brings better offers and new paint schemes
const TIERS = [['0.93', 'Club'], ['0.965', 'Pro'], ['0.995', 'Elite']];
const TEAMS = [
  { name: 'Larkspur Racing', col: '#1f5fd6', c2: '#f5c400', liv: 'slash', t: [8, 9, 9] }, { name: 'Copperhill Motorsport', col: '#ff7a00', c2: '#1a1a1a', liv: 'band', t: [7, 8, 8] },
  { name: 'Northgate GT', col: '#0f8a4b', c2: '#f4f4f1', liv: 'twin', t: [5, 6, 6] }, { name: 'Team Halcyon', col: '#f4f4f1', c2: '#1f5fd6', liv: 'split', t: [4, 4, 5] }, { name: 'Vantaro Corse', col: '#d0021b', c2: '#1a1a1a', liv: 'wave', t: [3, 3, 3] },
];
const UNLOCK = { check: [40, 'Chequers'], dazzle: [110, 'Dazzle'], sun: [200, 'Sunburst'] };
const career = () => Object.assign({ season: 1, tier: 0, rep: 0, titles: 0, wins: 0, podiums: 0, cash: 0, up: {}, hist: [] }, store.get('careerMeta', {}));
const offersFor = (m) => { const lvl = Math.min(4, Math.floor((m.rep - m.tier * 60) / 30)); return TEAMS.map((t, k) => ({ t, k })).filter((o) => o.k <= Math.max(1, lvl + 1)).slice(-3); };
function signFor(k) {
  const m = career(), t = TEAMS[k], own = S.difficulty; S.difficulty = TIERS[m.tier][0]; champKind = 'career';
  const c = newChamp(); S.difficulty = own;
  const by = c.roster.slice().sort((a, b) => b.skill - a.skill); // a rival about as quick as the target
  c.car = { team: t.name, target: Math.min(t.t[m.tier], c.roster.length), rival: by[Math.min(by.length - 1, Math.max(0, t.t[m.tier] - 2))].name, tier: m.tier, season: m.season, gain: 0, log: [], mate: '' };
  { const near = by.slice().sort((a, b) => Math.abs(by.indexOf(a) + 2 - c.car.target) - Math.abs(by.indexOf(b) + 2 - c.car.target)).find((r) => r.name !== c.car.rival); c.car.mate = near ? near.name : ''; } // someone about as quick as the team expects you to be
  { const own2 = myArt(), sl = store.get('designs', []) || []; if (own2.st.length && !sl.some((q) => q && JSON.stringify(q.art.st) === JSON.stringify(own2.st))) { const f = [0, 1, 2, 3, 4, 5].find((q) => !sl[q]); sl[f === undefined ? 5 : f] = { c: S.color, c2: S.color2, liv: S.livery, art: own2 }; store.set('designs', sl); } } // your own stickers are kept as a design
  Object.assign(S, { color: t.col, color2: t.c2, livery: t.liv, art: { num: myArt().num, name: t.name, c3: t.c2 } }); saveSettings(); applySettings(); store.set(champKey(), c); startWeekend(true);
}
function careerRace(C, st) { // reputation from this race
  const c = C.car, p = st.findIndex((e) => e.me) + 1, me = st[p - 1], rv = st.findIndex((e) => e.name === c.rival) + 1, m = career(), out = []; let g = 0;
  const add = (n, t) => { g += n; out.push(`${t} ${n > 0 ? '+' : ''}${n}`); };
  if (me.dnf) add(-4, 'Retired'); else if (p <= c.target) add(10, `Target P${c.target} met`); else add(-4, `Target P${c.target} missed`);
  if (!me.dnf && rv && p < rv) add(5, `Beat ${c.rival}`); if (!me.dnf && p === 1) add(10, 'Win'); else if (!me.dnf && p <= 3) add(5, 'Podium'); if (G.W.grid && G.W.grid[0] === 'You') add(3, 'Pole');
  const before = m.rep; m.rep = Math.max(0, m.rep + g); if (!me.dnf && p === 1) m.wins++; if (!me.dnf && p <= 3) m.podiums++;
  for (const [k, [need, label]] of Object.entries(UNLOCK)) if (before < need && m.rep >= need && !(m.got || []).includes(k)) { m.got = (m.got || []).concat(k); out.push(`New paint scheme: ${label}`); }
  // prize money and the sponsor's goal
  const goal = goalFor(c.season, C.round - 1), mate = st.findIndex((e) => e.name === c.mate) + 1, fast = st.map((e) => (e.me ? G.bestLap : e.ai.bestLap) || Infinity).sort((x, y) => x - y);
  const ok = !me.dnf && goal[2]({ knocks: G.knocks, limits: G.limits, grid: G.gridP, p, mate: mate || 99, fastRank: fast.indexOf(G.bestLap || Infinity) + 1 || 99, gap: me.down ? 999 : me.total - st[0].total });
  const pay = (me.dnf ? 0 : PRIZE(p, c.tier)) + (ok ? 20 : 0) + (!me.dnf && p <= c.target ? 10 : 0); m.cash = (m.cash || 0) + pay; out.push(`Earned ${pay} credits`); if (ok) out.push(`Sponsor goal met: ${goal[1]}`);
  c.news = (me.dnf ? `${c.team} go home early from ${TRACK.name}: the car did not finish.` : p === 1 ? `${c.team} win at ${TRACK.name}. ${st[1].name} is second, ${st[1].down ? 'a lap down' : (st[1].total - me.total).toFixed(1) + ' seconds behind'}.` : p <= 3 ? `A podium for ${c.team} at ${TRACK.name}; ${st[0].name} wins.` : p <= c.target ? `P${p} at ${TRACK.name} is what ${c.team} asked for. ${st[0].name} wins.` : `${st[0].name} wins at ${TRACK.name}. ${c.team} hoped for more than P${p}.`) + (rv && !me.dnf ? (p < rv ? ` ${c.rival} finishes behind you.` : ` ${c.rival} beats you this time.`) : '');
  c.gain += g; store.set('careerMeta', m); return out.join(' · ');
}
function careerSeasonEnd(C) { // once, when the last round is done
  const m = career(), c = C.car, st = Object.entries(C.pts).sort((a, b) => b[1] - a[1]), p = st.findIndex(([n]) => n === 'You') + 1;
  c.up = c.tier < 2 && (p <= 3 || c.gain >= 35); if (p === 1) m.titles++; m.season++; if (c.up) m.tier++; { const tt = teamTable(champTeams(C), C.pts), tp = tt.findIndex((x) => x.me) + 1; m.hist = (m.hist || []).concat({ s: c.season, cal: calFor(c.season)[0], team: c.team, lvl: TIERS[c.tier][1], p, pts: C.pts.You || 0, tp }).slice(-30); if (tp === 1) m.cash = (m.cash || 0) + 60; } store.set('careerMeta', m); store.set(champKey(), C);
}
const liveries = () => { const got = career().got || []; return LIVERIES.concat(Object.entries(UNLOCK).filter(([k]) => got.includes(k)).map(([k, [, l]]) => [k, l])); };
const roundsOf = (C) => C && C.tour ? C.tour.length : 6;
const roundTrack = (C) => C && C.tour ? TRACKS[C.tour[C.round - 1]] : null;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// teams in a championship: pairs in the career (you and your team-mate), otherwise as set for races
const champTeams = (C) => { if (!C || !(C.car || S.teams !== '1')) return {}; const nm = C.roster.slice().sort((a, b) => b.skill - a.skill).map((r) => r.name); return teamsOf(['You', ...nm], C.car ? 2 : +S.teams, { name: C.car ? C.car.team : myArt().name || 'Your team', col: S.color }, C.car ? C.car.mate : ''); };
const teamRows = (of, pts) => teamTable(of, pts).map((t, k) => `<tr class="${t.me ? 'me' : ''}"><td>${k + 1}</td><td><span class="dot" style="background:${t.col}"></span>${esc(t.name)} <small>${t.who.map((n) => (n === 'You' ? 'You' : esc(n))).join(', ')}</small></td><td class="n">${t.pts}</td></tr>`).join('');
const teamHtml = (of, pts) => Object.keys(of).length ? `<table class="tmT"><thead><tr><th>Pos</th><th>Team</th><th class="n">Points</th></tr></thead><tbody>${teamRows(of, pts)}</tbody></table>` : '';
function facilities(m) {
  return `<div class="fac"><h3>Team facilities <small>${m.cash || 0} credits</small></h3>${UPG.map(([k, n, what, cost]) => { const lv = (m.up || {})[k] || 0, c = cost[lv]; return `<div class="row2"><div><b>${n} <i class="pips">${'●'.repeat(lv)}${'○'.repeat(3 - lv)}</i></b><span>${what}</span></div><div>${c ? `<button class="btn" data-h="upg" data-t="${k}" ${(m.cash || 0) < c ? 'disabled' : ''}>${c} credits</button>` : '<span>Complete</span>'}</div></div>`; }).join('')}</div>`;
}
function planRound() { // the round's own conditions; your settings come back afterwards
  const C = G.W && G.W.C; if (!C || !C.car) return; const p = roundPlan(C.car.season, C.round), o = { weather: p.weather, tod: p.tod, start: p.start, difficulty: TIERS[C.car.tier][0], teams: '1', rivals: String(C.roster.length) };
  const L = OV.orig && OV.orig.laps ? OV.orig.laps : S.laps; if (p.long && L[0] !== 't') o.laps = String(Math.min(10, +L * 2)); ovOn(o); G.planOn = true;
}
const WXN = { dry: 'dry', overcast: 'overcast', changeable: 'changeable', local: 'showers about', wet: 'rain' };
function loadChamp() {
  const c = store.get(champKey(), null); if (!c || !Array.isArray(c.roster)) return null;
  if (champKind === 'career' && !c.car) return null;
  if (champKind !== 'home' && !(Array.isArray(c.tour) && c.tour.length && c.tour.every((t) => TRACKS[t]))) return null;
  return c;
}
function newChamp() {
  const roster = defaultRoster();
  const pts = { You: 0 }; for (const r of roster) pts[r.name] = 0;
  const c = { round: 1, roster, pts, wins: {}, results: [], done: false };
  if (champKind === 'career') c.tour = calFor(career().season)[1].slice();
  else if (champKind !== 'home') { const k = TOUR.indexOf(TRACK.id), all = TOUR.slice(k).concat(TOUR.slice(0, k)); c.tour = champKind === 'grand' ? all : [0, 2, 4, 6, 8, 9].map((j) => all[j]); } // starts here
  store.set(champKey(), c); return c;
}
function startWeekend(champ) {
  let C = null;
  if (champ) { C = loadChamp(); if (champKind === 'career' && !C) { G.W = { champ: true, offers: true, C: null, roster: [], form: {} }; showHub(); return; } if ((!C || C.done) && champKind !== 'career') C = newChamp(); }
  const roster = C ? C.roster : defaultRoster();
  const form = {}; for (const r of roster) form[r.name] = 1 + 0.003 * gauss(); // how each rival is going this weekend
  G.W = { champ: !!C, C, roster, form, practice: null, quali: null, grid: null, race: null };
  showHub();
}
function champTable(C) {
  const rows = Object.entries(C.pts).sort((a, b) => b[1] - a[1] || (C.wins[b[0]] || 0) - (C.wins[a[0]] || 0));
  const col = (n) => n === 'You' ? S.color : (C.roster.find((r) => r.name === n) || {}).color || '#888';
  return `<thead><tr><th>Pos</th><th>Driver</th><th class="n">Wins</th><th class="n">Points</th></tr></thead><tbody>${rows.map(([n, p], k) => `<tr class="${n === 'You' ? 'me' : ''}"><td>${k + 1}</td><td><span class="dot" style="background:${col(n)}"></span>${esc(n)}</td><td class="n">${C.wins[n] || 0}</td><td class="n">${p}</td></tr>`).join('')}</tbody>`;
}
function qualiTable(list) {
  const pole = list[0].time;
  return `<thead><tr><th>Pos</th><th>Driver</th><th class="n">Time</th><th class="n">Gap</th></tr></thead><tbody>${list.map((e, k) => `<tr class="${e.name === 'You' ? 'me' : ''}"><td>${k + 1}</td><td><span class="dot" style="background:${e.color}"></span>${esc(e.name)}</td><td class="n">${e.time ? fmt(e.time) : 'No time'}</td><td class="n">${k && e.time ? '+' + (e.time - pole).toFixed(3) : ''}</td></tr>`).join('')}</tbody>`;
}
function showHub() {
  const W = G.W; if (!W) return startAttract();
  if (G.state !== 'menu') startAttract();
  $('menu').hidden = true; $('hub').hidden = false;
  const C = W.C, m = career(); $('hubMore').innerHTML = '';
  if (W.offers) {
    $('hubMore').innerHTML = facilities(m);
    $('hubTitle').textContent = `SEASON ${m.season} · ${TIERS[m.tier][1].toUpperCase()}`;
    $('hubSub').textContent = `Choose a team for the ${calFor(m.season)[0]}: ${calFor(m.season)[1].map((t) => TRACKS[t].name).join(', ')}. Reputation ${m.rep}${m.wins ? ` · ${m.wins} win${m.wins > 1 ? 's' : ''}` : ''}${m.titles ? ` · ${m.titles} title${m.titles > 1 ? 's' : ''}` : ''}.`;
    const n = +S.rivals; $('hubSess').innerHTML = offersFor(m).map(({ t, k }) => `<div class="row2"><div><b><i class="dot" style="background:${t.col}"></i>${t.name}</b><span>Expects P${Math.min(t.t[m.tier], n)} or better in every race</span></div><div><button class="btn primary" data-h="sign" data-t="${k}">Sign</button></div></div>`).join('');
    const nx = Object.entries(UNLOCK).find(([k]) => !(m.got || []).includes(k)); $('hubTable').innerHTML = '';
    $('hubFoot').innerHTML = `<span class="hint" style="margin-right:auto">${nx ? `Next paint scheme at ${nx[1][0]} reputation. ` : ''}Better teams call as your reputation grows.</span><button class="btn" data-h="menu">Menu</button>`;
    return;
  }
  if (C && C.done && C.car) {
    const st = Object.entries(C.pts).sort((a, b) => b[1] - a[1]), p = st.findIndex(([n]) => n === 'You') + 1, c = C.car;
    $('hubTitle').textContent = p === 1 ? 'CHAMPION' : `SEASON OVER: P${p}`;
    $('hubSub').textContent = `${c.team} · reputation ${c.gain >= 0 ? '+' : ''}${c.gain} this season, ${m.rep} in all. ${c.up ? `You move up to ${TIERS[m.tier][1]}.` : c.tier < 2 ? 'Finish in the top three, or gain 35 reputation in a season, to move up.' : ''}`;
    $('hubSess').innerHTML = ''; $('hubTable').innerHTML = champTable(C); $('hubMore').innerHTML = (c.news ? `<p class="news">${esc(c.news)}</p>` : '') + teamHtml(champTeams(C), C.pts) + facilities(m); $('hubFoot').innerHTML = `<button class="btn" data-h="menu">Menu</button><button class="btn primary" data-h="offers">Next season</button>`;
    return;
  }
  if (C && C.done) {
    const st = Object.entries(C.pts).sort((a, b) => b[1] - a[1]);
    const p = st.findIndex(([n]) => n === 'You') + 1;
    $('hubTitle').textContent = p === 1 ? 'CHAMPION' : `CHAMPIONSHIP: P${p}`;
    $('hubSub').textContent = C.tour ? `${champKind === 'grand' ? 'Grand tour' : 'World series'}: final standings after ${roundsOf(C)} circuits.` : `Final standings after ${roundsOf(C)} rounds at ${TRACK.name}.`;
    $('hubSess').innerHTML = '';
    $('hubTable').innerHTML = champTable(C);
    $('hubFoot').innerHTML = `<button class="btn" data-h="menu">Menu</button><button class="btn primary" data-h="newchamp">New championship</button>`;
    return;
  }
  const other = C && C.car ? '' : C ? `<button class="btn" data-h="kind">${champKind === 'home' ? 'World series: six circuits' : champKind === 'tour' ? `Grand tour: all ${TOUR.length}` : 'Six rounds here'}</button>` : '', at = roundTrack(C);
  $('hubTitle').textContent = C ? `ROUND ${C.round} OF ${roundsOf(C)}` : 'RACE WEEKEND';
  if (at && at.id !== TRACK.id) { // the next round is somewhere else: the page is rebuilt for that circuit
    $('hubSub').textContent = `${C.car ? `${C.car.team} · target P${C.car.target} · rival ${C.car.rival}` : champKind === 'grand' ? 'Grand tour' : 'World series'} · next: ${at.full}`;
    $('hubSess').innerHTML = `<div class="row2"><div><b>${at.name}</b><span>${at.km} · ${at.turns} turns</span></div><div><button class="btn primary" data-h="travel">Go to ${at.name}</button></div></div>`;
    $('hubTable').innerHTML = champTable(C); $('hubMore').innerHTML = (C.car && C.car.news ? `<p class="news">${esc(C.car.news)}</p>` : '') + teamHtml(champTeams(C), C.pts) + (C.car ? facilities(m) : '');
    $('hubFoot').innerHTML = `${other}<button class="btn" data-h="menu">Menu</button>`;
    return;
  }
  if (C && C.car) planRound();
  $('hubSub').textContent = `${C ? (C.car ? `${C.car.team}: finish P${C.car.target} or better · rival ${C.car.rival}${C.car.mate ? ` · team-mate ${C.car.mate}` : ''}` : C.tour ? (champKind === 'grand' ? 'Grand tour · ' : 'World series · ') + TRACK.name : TRACK.champ) : 'Single weekend'} · ${timed() ? minutes() + '-minute' : lapsSet() + '-lap'} race · ${W.roster.length} rivals${S.pitRule === '1' && !timed() && lapsSet() >= 3 ? ' · one mandatory pit stop' : ''}`;
  if (C && C.car) { const pl = roundPlan(C.car.season, C.round); $('hubSub').textContent += ` · ${WXN[pl.weather]}, ${({ d2n: 'into the night' })[pl.tod] || pl.tod}${pl.long ? ' · the long final' : ''} · Sponsor goal: ${goalFor(C.car.season, C.round)[1]} (+20 credits)`; }
  const q = W.quali, qPos = q ? q.findIndex((e) => e.name === 'You') + 1 : 0;
  const row = (title, status, btns, done) => `<div class="row2${done ? ' done' : ''}"><div><b>${title}</b><span>${status}</span></div><div style="display:flex;gap:8px">${btns}</div></div>`;
  $('hubSess').innerHTML =
    row('Practice', W.practice ? `Best ${fmt(W.practice.best)}` : 'Optional: learn the track and try your setup', `<button class="btn" data-h="practice">${W.practice ? 'Again' : 'Drive'}</button>`, !!W.practice) +
    row('Qualifying', q ? `P${qPos}${q[qPos - 1].time ? ' · ' + fmt(q[qPos - 1].time) : ' · no time'}` : 'Out-lap and three timed laps; the best sets your grid slot', q ? '' : `<button class="btn" data-h="skipq">Skip</button><button class="btn primary" data-h="quali">Drive</button>`, !!q) +
    row('Race', q ? `Start from P${qPos}` : 'After qualifying', `<button class="btn ${q ? 'primary' : ''}" data-h="race" ${q ? '' : 'disabled'}>Start</button>`, false);
  $('hubTable').innerHTML = C ? champTable(C) : (q ? qualiTable(q) : ''); $('hubMore').innerHTML = (C && C.car && C.car.news ? `<p class="news">${esc(C.car.news)}</p>` : '') + (C ? teamHtml(champTeams(C), C.pts) : '') + (C && C.car ? facilities(m) : '');
  $('hubFoot').innerHTML = `<button class="btn" data-h="setup">Car setup</button>${C && !C.car ? '<button class="btn" data-h="single">Single weekend</button>' : ''}${other}<button class="btn" data-h="menu">Menu</button>`;
}
function runQualiSim(playerTime) {
  const W = G.W;
  const list = W.roster.map((r) => ({ name: r.name, color: r.color, time: aiQualiTime(r.skill * W.form[r.name]) * (clubOf(r) ? 1.07 : 1) }));
  list.push({ name: 'You', color: S.color, time: playerTime || null });
  list.sort((a, b) => (a.time && b.time ? a.time - b.time : a.time ? -1 : b.time ? 1 : 0));
  W.quali = list; W.grid = list.map((e) => e.name);
}
function endSession() {
  const W = G.W, mode = G.mode;
  if (mode === 'practice') { if (W && G.bestLap) W.practice = { best: Math.min(G.bestLap, W.practice ? W.practice.best : Infinity) }; else if (W && !W.practice) W.practice = null; audio.suspend(); showHub(); return; }
  if (mode === 'quali' && W) {
    runQualiSim(G.bestLap);
    G.state = 'results';
    const p = W.grid.indexOf('You') + 1;
    $('resTitle').textContent = p === 1 ? 'POLE POSITION' : `QUALIFIED P${p}`;
    $('resSub').textContent = G.bestLap ? `Your best: ${fmt(G.bestLap)}` : 'No valid lap: you start from the back';
    $('resTable').innerHTML = qualiTable(W.quali);
    showOnly('results'); audio.suspend();
  }
}
function awardRace(st) {
  const W = G.W; if (!W) return;
  W.race = st.map((e) => e.name);
  const C = W.C; if (!C) return;
  st.forEach((e, k) => { C.pts[e.name] = (C.pts[e.name] || 0) + (e.dnf ? 0 : POINTS[k] || 0); });
  C.wins[st[0].name] = (C.wins[st[0].name] || 0) + 1;
  C.results.push(W.race);
  C.round++; if (C.round > roundsOf(C)) C.done = true;
  if (C.car) W.rep = careerRace(C, st);
  if (C.car && !st.find((e) => e.me).dnf && st.findIndex((e) => e.me) + 1 <= C.car.target) PF.add('targets'); if (C.done) { const top = Object.entries(C.pts).sort((a, b) => b[1] - a[1])[0][0]; if (top === 'You') PF.add('titles'); if (champKind === 'grand') PF.add('grand'); }
  store.set(champKey(), C); if (C.car && C.done) careerSeasonEnd(C); PF.max('tier', career().tier); PF.check();
}
listen($('hubSess')).addEventListener('click', (e) => hubAction(e));
listen($('hubFoot')).addEventListener('click', (e) => hubAction(e));
function hubAction(e) {
  const b = e.target.closest('button[data-h]'); if (!b || b.disabled) return;
  const h = b.dataset.h, W = G.W;
  if (h === 'menu') { if (G.planOn) { G.planOn = false; ovOff(); }  $('hub').hidden = true; showOnly('menu'); return; }
  if (h === 'setup') { renderSetup(); $('setup').hidden = false; return; }
  if (h === 'kind') { champKind = { home: 'tour', tour: 'grand', grand: 'home' }[champKind] || 'home'; store.set('champKind', champKind); startWeekend(true); return; }
  if (h === 'sign') { signFor(+b.dataset.t); return; }
  if (h === 'upg') { const m = career(), u = UPG.find((x) => x[0] === b.dataset.t), lv = (m.up = m.up || {})[u[0]] || 0, c = u[3][lv]; if (c && (m.cash || 0) >= c) { m.cash -= c; m.up[u[0]] = lv + 1; store.set('careerMeta', m); const y = $('hubMore').closest('.card'), top = y ? y.scrollTop : 0; showHub(); if (y) y.scrollTop = top; } return; }
  if (h === 'offers') { store.set(champKey(), null); startWeekend(true); return; }
  if (h === 'travel') { const t = roundTrack(W.C); store.set('resume', champKind === 'career' ? 'career' : champKind === 'grand' ? 'grand' : 'series'); store.set('track', t.id); restart(t.id); return; }
  if (h === 'newchamp') { store.set(champKey(), null); startWeekend(true); return; }
  if (h === 'single') { startWeekend(false); return; }
  if (h === 'skipq') { runQualiSim(null); showHub(); return; }
  $('hub').hidden = true;
  if (h === 'practice') begin('practice');
  else if (h === 'quali') begin('quali');
  else if (h === 'race') { W.race = null; begin('race'); }
}

// ---------- pit stops ----------
// endurance races: the car changes hands once, between a quarter and three quarters of the way through
const inWindow = () => G.raceTime >= G.dur * 0.25 && G.raceTime <= G.dur * 0.75;
const nextDrv = () => (G.event && G.event.co ? G.next || '' : null);
function planService() {
  const lapsLeft = Math.max(0, raceLaps() - G.lap) + 1; // this lap's remainder and the laps after it
  const need = G.mode === 'race' ? lapsLeft * G.fuelLap + 1.5 : 0;
  const comp = S.pitCompound === 'auto' ? G.wx.bestFor(player.compound) : S.pitCompound;
  return { tyres: S.pitTyres !== '0' || comp !== player.compound, compound: comp, fuel: S.pitFuel === 'finish' ? Math.max(0, Math.round((need - player.fuel) * 10) / 10) : 0, repair: S.pitRepair === 'on' && player.damage > 0.02 ? player.damage : 0, quick: G.quick, seq: timed() && G.mode === 'race', who: G.next, driver: G.event && G.event.co ? G.next !== (G.co ? G.co.name : 'You') : timed() && G.mode === 'race' && !G.swapped && inWindow() };
}
// the stop's work, chosen on the move: shown while a stop is requested
function showPlan() {
  const el = $('pitPlan'), on = G.pitReq && !G.pitSt && G.mode === 'race'; el.hidden = !on; if (!on) return;
  const sv = planService(), t = serviceTime(sv), comp = S.pitCompound === 'auto' ? 'Auto' : S.pitCompound === 'wet' ? 'Wets' : 'Slicks';
  el.innerHTML = `<button data-p="tyres">${S.pitTyres !== '0' ? 'New tyres' : sv.tyres ? 'Tyres needed' : 'Keep tyres'}</button><button data-p="comp">${comp}</button><button data-p="fuel">${S.pitFuel === 'finish' ? `Fuel +${sv.fuel.toFixed(0)}` : 'No fuel'}</button>${G.event && G.event.co ? `<button data-p="drv">Next: ${esc(G.next)}</button>` : ''}<span>${sv.driver ? 'Driver change · ' : ''}${t.toFixed(0)} s</span>`;
}
listen($('pitPlan')).addEventListener('click', (e) => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  if (b.dataset.p === 'drv') { const all = ['You', ...G.event.co]; G.next = all[(all.indexOf(G.next) + 1) % all.length]; showPlan(); return; }
  if (b.dataset.p === 'tyres') S.pitTyres = S.pitTyres === '0' ? '4' : '0';
  else if (b.dataset.p === 'fuel') S.pitFuel = S.pitFuel === '0' ? 'finish' : '0';
  else S.pitCompound = { auto: 'slick', slick: 'wet', wet: 'auto' }[S.pitCompound];
  saveSettings(); showPlan();
});
function togglePit() {
  if (G.pitSt) return;
  G.pitReq = !G.pitReq;
  $('pitBtn').setAttribute('aria-pressed', String(G.pitReq));
  showPlan();
  if (G.mode !== 'race') flash(G.pitReq ? 'BOX, BOX' : 'STAY OUT', G.pitReq ? 'Pit at the end of this lap: ' + TRACK.pitHint : 'Pit stop cancelled', 1.6);
  else if (!G.pitReq) flash('STAY OUT', 'Pit stop cancelled', 1.2);
}
// ---------- events: sharing the car ----------
// the car changes hands at a stop; while a co-driver has it you can watch, call the stops, or let the time run fast
function driverIn(who) {
  const E = G.event, k = E.co.indexOf(who); G.coLap = true; G.autoDrv = null; G.ff = false;
  G.co = k < 0 ? null : { name: who, skill: [0.972, 0.965][k] || 0.965, from: G.raceTime, called: false }; G.next = G.co ? 'You' : E.co[(G.coN = (G.coN || 0) + 1) % E.co.length]; coBar();
  if (G.co) eng.say(`${who} is in the car. Take a break, you can call the next stop whenever you like`, 2, 'co', 1); else { input.clear(); eng.say('It is your car again. Take a lap to find the rhythm', 2, 'co', 1); }
}
function coBar() {
  const on = !!G.co && (G.state === 'race' || G.state === 'finishing'); $('coBar').hidden = !on; document.body.classList.toggle('co', !!G.co); if (!on) return;
  $('coName').textContent = `${G.co.name} is driving`; $('coFF').textContent = G.ff ? 'Normal speed' : 'Fast forward'; $('coFF').setAttribute('aria-pressed', String(!!G.ff));
}
function coTick() { // the pit wall calls the stop when it is due, always in time to give the car back
  const c = G.co; if (c.called || G.pitReq || G.pitSt || G.finished || G.lap < 1) return; let wear = 0; for (const w of player.wear) wear = Math.max(wear, w);
  const left = G.dur - G.raceTime, stint = G.raceTime - c.from, wx = G.wx.bestFor(player.compound) !== player.compound && G.wx.anyWater !== (player.compound === 'wet');
  if (player.fuel < 1.9 * G.fuelLap || wear > 0.6 || player.damage > 0.3 || wx || (stint > G.dur * 0.24 && left > 2 * refLap()) || (left < Math.max(3.2 * refLap(), G.dur * 0.16) && left > 1.6 * refLap())) {
    c.called = true; G.next = 'You'; togglePit(); eng.say(`${c.name} is coming in. Get your helmet on, you are next`, 3, 'cocall', 1, 9);
  }
}
$('coFF').onclick = () => { G.ff = !G.ff; coBar(); };
let evBest = store.get('events1', {});
function renderEvents() {
  $('evList').innerHTML = EVENTS.map((e) => { const r = evBest[e.id], d = TRACKS[e.trk]; return `<div class="row2"><div><b>${e.title}</b><span>${e.hours ? `${e.hours} hours in ${e.len} minutes, shared with ${e.co.join(' and ')}` : `${e.laps} laps, teams of ${e.teams === '3' ? 'three' : 'two'}`} · ${e.rivals} rivals${e.field === 'multi' ? ', two classes' : ''} · ${({ dry: 'dry', overcast: 'cloudy', changeable: 'changeable', local: 'showers about', wet: 'rain' })[e.weather]}</span>${r ? `<span class="evB">Best: ${r}</span>` : ''}</div><div><button class="btn primary" data-ev="${e.id}">${e.trk === TRACK.id ? 'Start' : `Go to ${d.name}`}</button></div></div>`; }).join('');
}
function startEvent(id) {
  const e = EVENTS.find((x) => x.id === id); if (!e) return; if (e.trk !== TRACK.id) { store.set('resume', 'event:' + id); $('events').hidden = true; restart(e.trk); return; }
  $('events').hidden = true; G.W = null; ovOff(); ovOn({ laps: e.hours ? 't' + e.len : e.laps, rivals: String(e.rivals), tod: e.tod, weather: e.weather, field: e.field, teams: e.teams || '1', use: e.hours ? '2' : '1', pitRule: '0', flags: 'on', start: 'rolling', grid: 'middle' }); G.event = e; begin('race');
  flash(e.title.toUpperCase(), e.co ? 'Stop between a quarter and three quarters distance to hand the car over' : 'Every car in your team scores: hold station if a team-mate is quicker', 5);
}
function eventDone(p, st) {
  const e = G.event, me = st.find((x) => x.me); if (me.dnf) return; const cls = me.ent.cls || 'GT3', cp = st.slice(0, st.indexOf(me) + 1).filter((x) => (x.ent.cls || 'GT3') === cls).length;
  const k = e.teams ? G.teamP : cp, txt = e.teams ? `P${k} for the team` : `P${k}${e.field === 'multi' ? ' in class' : ''}`, old = +(/P(\d+)/.exec(evBest[e.id] || '') || [0, 99])[1]; if (k < old) { evBest[e.id] = txt; store.set('events1', evBest); }
  $('resTitle').textContent = e.teams ? (k === 1 ? 'TEAM VICTORY' : `TEAM P${k}`) : k === 1 && p > 1 ? 'CLASS WIN' : $('resTitle').textContent;
}
$('goEvents').onclick = () => { renderEvents(); $('events').hidden = false; $('events').querySelector('.card').scrollTop = 0; }; $('evDone').onclick = () => { $('events').hidden = true; if (store.get('resume', null)) store.set('resume', null); };
$('evList').onclick = (ev) => { const b = ev.target.closest('[data-ev]'); if (b) startEvent(b.dataset.ev); };
function endPit() {
  const t = G.raceTime - G.pitT0;
  if (G.pitSt && G.pitSt.sv && G.pitSt.sv.driver) { G.swapped = true; if (G.event && G.event.co) driverIn(G.pitSt.sv.who); }
  G.pitSt = null; G.pitReq = false; G.stops++; showPlan();
  player.assist.autoShift = G.co ? true : S.gears !== 'manual';
  $('pitBtn').setAttribute('aria-pressed', 'false');
  flash('PIT EXIT', `Time in the pit lane ${t.toFixed(1)} s`, 2);
}
function pitText() {
  const st = G.pitSt;
  if (!st) return G.pitReq ? 'BOX THIS LAP' + (G.mode === 'race' ? ' · ' + TRACK.pitHint.toUpperCase() : '') : '';
  if (st.phase === 'service') {
    const jobs = [st.sv.tyres ? (st.sv.compound === 'wet' ? 'WETS' : 'SLICKS') : '', st.sv.fuel > 0 ? `FUEL +${st.sv.fuel.toFixed(1)} KG` : '', st.sv.repair ? 'REPAIRS' : '', st.sv.driver ? 'DRIVER CHANGE' : ''].filter(Boolean).join(' · ') || 'NO WORK';
    return `${jobs} · ${Math.max(0, st.t).toFixed(1)} s`;
  }
  const u = PIT.uCar(player);
  return u >= PIT.uLine && u < PIT.uOut ? 'PIT LIMITER 60 KM/H' : 'PIT LANE';
}

function checkLimits() {
  const i = player.trackI; if (i < 0) return;
  if (G.pitSt || player.pitSide) { G.offNow = false; return; }
  const edge = player.d >= 0 ? T.wr[i] : T.wl[i];
  const beyond = Math.abs(player.d) - edge;
  const out = beyond > 1.05 && player.speed > 8;
  if (out && !G.offNow && G.lap >= 1) {
    if (G.mode === 'tt') { if (!G.invalid) flash('TRACK LIMITS', 'Lap invalidated', 1.6); G.invalid = true; }
    else {
      G.invalid = true; G.limits++;
      if (G.limits > 3) { G.penalty += 5; flash('+5 SECONDS', 'Track limits penalty', 2); }
      else flash('TRACK LIMITS', `Warning ${G.limits} of 3`, 1.6);
    }
  }
  G.offNow = beyond > 0.9;
}

// ---------- main loop ----------
const STEP = 1 / 240, STEP_AI = 1 / 120;
let accAI = 0, stepN = 0;
let acc = 0, last = performance.now(), timeAll = 0, frameN = 0;
let hintDone = false; const pacer = new Pacer(); let lastCall = 0;
function frame(now) {
  if (dead) return;
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000; pacer.note(now - lastCall); lastCall = now;
  if ((S.fps === '30' || dyn.half) && dt < 0.029) return; // (every second frame of a 60 Hz screen)
  last = now;
  if (needSize) { needSize = false; if (sized !== window.innerWidth + 'x' + window.innerHeight) { resize(); disturbed(); } }
  if (!(dt > 0)) dt = 0;
  if (G.state === 'race' || G.state === 'countdown' || G.state === 'finishing') adaptRes(dt * 1000);
  dt = Math.min(pacer.step(dt * 1000) / 1000, 0.1); // a slow device still runs in real time (up to 10 fps), not in slow motion
  timeAll += dt; frameN++;
  if (PF.queue.length && G.state !== 'race' && $('toast').hidden) { const a = PF.queue.shift(); toast(`ACHIEVEMENT · ${a[2].toUpperCase()}`, 'p'); }
  if (studio && studio.on) { studio.draw(dt); return; }
  if (photo && photo.on) { photo.draw(); return; }
  try {
    tick(dt);
    if (G.ff && G.co && (G.state === 'race' || G.state === 'finishing')) { const t0 = performance.now(), b = dt * 1000 > 28 ? 20 : 12; for (let k = 0; k < 11 && G.ff && G.co && G.state === 'race' && performance.now() - t0 < b; k++) tick(1 / 60); }
  } catch (err) { console.error(err); }
  if (!hintDone && G.state === 'race' && player.speed > 25) { hintDone = true; store.set('steered', store.get('steered', 0) + 1); }
  world.sky.position.copy(camera.position);
  world.cull(camera); { const zoom = Math.tan(camera.fov * Math.PI / 360) / 0.55; for (const m of meshes) if (m.mesh.userData.lod) setCarFar(m.mesh, m.mesh.position.distanceTo(camera.position) * zoom > (m.mesh.userData.lod.on ? 38 : 42)); }
  if (cockpit && cockpit.visible && playerMesh && G.state !== 'replay') drawMirror(cockpit, renderer, scene, playerMesh.mesh.userData.body);
  renderer.render(scene, camera);
  if (S.effects === 'on' && S.quality === 'high' && dyn.post) screenEffects();
}
const carV = new THREE.Vector3(), carO = { x: 0.5, y: 0.3, rx: 0.1, ry: 0.1 };
function screenEffects() {
  if (!post) post = new Post(renderer);
  const driving = (G.state === 'race' || G.state === 'finishing') && player, inside = G.cam === 3 || G.cam === 2;
  let car = null;
  if (driving && !inside) {
    carV.copy(playerMesh.mesh.position); carV.y += 0.6; const d = carV.distanceTo(camera.position); carV.project(camera);
    const s = 1.05 / (d * Math.tan(camera.fov * Math.PI / 360)); carO.x = carV.x * 0.5 + 0.5; carO.y = carV.y * 0.5 + 0.5; carO.ry = s * 0.62; carO.rx = s / camera.aspect * 1.15; car = carO;
  } else if (driving) { carO.x = 0.5; carO.y = 0; carO.rx = 0.9; carO.ry = G.cam === 3 ? 0.62 : 0.3; car = carO; } // (dash and bonnet stay sharp)
  post.draw({ speed: driving ? 0.17 * Math.max(0, Math.min(1, (player.speed - 22) / 55)) : 0, camera, sunDir: world.sunDir, sunI: G.wx && G.wx.rain > 0.05 ? 0 : world.sun.intensity * (world.dark > 0.6 ? 0 : 1), car, focusY: G.cam === 3 ? 0.6 : 0.57 });
}

function tick(dt) {
  // edges
  if (G.state === 'replay') { if (input.take('pause')) exitReplay(); input.take('cam') && $('rpCam').onclick(); replayTick(dt); return; }
  if (input.take('pause')) { if (G.state === 'race' || G.state === 'countdown' || G.state === 'finishing') pauseGame(); else if (G.state === 'paused') resumeGame(); }
  if (input.take('cam')) cycleCam();
  if (G.state === 'menu') {
    accAI += dt; let k = 0;
    const cars = ais.map((a) => a.car);
    while (accAI >= STEP_AI && k < 13) { aeroInteractions(cars, T); for (const a of ais) { savePose(a.car); a.update(STEP_AI, cars, timeAll, true); } resolveContacts(cars); accAI -= STEP_AI; k++; }
    if (k >= 13) accAI = 0;
    for (const a of ais) poseCar(a.mesh, a.car, a.braking, accAI / STEP_AI);
    wxTick(dt, cars);
    for (const a of ais) fx.car(a.car, a.mesh.mesh, dt, 30);
    fx.update(dt, ais[0] ? ais[0].car.z || 0 : 0);
    attractCamera(dt);
    world.rainFx(camera, dt, G.wx.rain, G.wx.wind);
    if (ais[0]) world.followShadow(ais[0].x, ais[0].y, ais[0].car.zV || 0);
    return;
  }
  if (G.state === 'podium') { eng.step(dt); stepPodium(pod, dt, camera); if (pod.userData.t > 14) endPodium(); return; }
  if (G.state === 'paused' || G.state === 'results' || G.state === 'loading') return;

  const allCars = [player];
  for (const a of ais) if (!a.out) allCars.push(a.car);
  if (RC.sc) allCars.push(RC.sc.ai.car);
  let ctl;
  const auto = window.__auto || (G.co ? G.co.skill : 0);
  if (auto && !G.pitSt) { // a co-driver at the wheel, or the test autopilot: the AI driver model driving the player's car
    if (!G.autoDrv || G.autoDrv.car !== player) { G.autoDrv = new AICar(T, vpOf(carById(S.car)), { s: player.s, d: 0, skill: +auto, name: G.co ? G.co.name : 'auto' }); G.autoDrv.car = player; G.autoDrv.prog = 0; }
    const rf = RC.flag || '';
    G.autoDrv.flag.noPass = ['sc', 'scin', 'yellow', 'dyellow'].includes(rf) || (!!RC.restart && E0 && !E0.restartOk);
    G.autoDrv.flag.paceK = rf === 'sc' || rf === 'scin' ? 0.8 : rf === 'dyellow' ? 0.85 : 1;
    ctl = G.autoDrv.drive(dt, allCars);
  } else { input.autoGas = S.autoGas === 'on' ? autoThrottle() : null; ctl = window.__ap ? window.__ap(player, T, vp) : input.read(dt, player.speed); }
  if (G.cal) calTick(dt);
  if (auto && G.pitSt) ctl = { steer: 0, throttle: 0, brake: 0 };
  if (G.co) coTick();
  if (S.gears === 'manual' && !G.co) { const u = input.take('up'), d = input.take('down'); if (u) player.shift(1); if (d) player.shift(-1); }
  else { input.take('up'); input.take('down'); }
  if (input.take('reset') && !G.pitSt) resetCar();
  // pit stops: request with the PIT button (or B); from the pit entry the crew's pit-lane driver takes over
  if (input.take('pit') && (G.mode === 'race' || G.mode === 'practice' || G.mode === 'quali') && G.go && !G.finished) togglePit();
  if (G.pitSt) {
    const pc = pitDrive(player, PIT, T, G.pitSt, dt, allCars);
    if (pitStep(player, PIT, G.pitSt)) ctl = pc; else endPit();
  } else if (G.pitReq && G.go && !G.finished && G.state === 'race') {
    G.pitSt = maybeEnterPit(player, PIT, true, PIT.boxes[5], planService());
    if (G.pitSt) { G.pitT0 = G.raceTime; G.pitManual = !player.assist.autoShift; player.assist.autoShift = true; ctl = pitDrive(player, PIT, T, G.pitSt, dt, allCars); }
  }

  // start lights
  if (G.state === 'countdown' && G.roll) {
    const R = G.roll; R.v = Math.min(27, R.v + 0.5 * dt); R.s += R.v * dt;
    for (const a of [R.pilot, ...ais]) if (a.form) { const g = gridSlot(a.form.k); a.form.s = g.s + (R.s - T.L + ROLL.from); a.form.v = R.v; const i = Math.floor(Math.min(T.L - 1, Math.max(0, a.car.s)) / T.ds); a.form.d = a.form.k % 2 ? Math.min(2.3, T.wr[i] - 1.5) : -Math.min(2.3, T.wl[i] - 1.5); }
    ctl = R.pilot.drive(dt, allCars);
    if (R.s >= T.L - 24) {
      world.setLights(0); G.go = true; G.state = 'race'; G.raceTime = 0; G.roll = null; player.assist.autoShift = !R.manual;
      for (const a of ais) { a.form = null; a.react = 0; } flash('GREEN GREEN GREEN', '', 1.4); eng.say('Green, green, green', 3, 'green', 1, 2);
    }
  } else if (G.state === 'countdown') {
    G.lightsT += dt;
    const n = Math.min(5, Math.floor(G.lightsT / 1.0));
    if (n !== G.lights) { G.lights = n; world.setLights(n); }
    if (n === 5 && !G.lightsOutAt) G.lightsOutAt = G.lightsT + (G.live && G.live.hold ? G.live.hold : 0.4 + Math.random() * 1.4);
    if (G.lightsOutAt && G.lightsT >= G.lightsOutAt) { world.setLights(0); G.go = true; G.state = 'race'; G.raceTime = 0; flash('GO!', '', 1); G.lightsOutAt = 0; }
  }

  // physics
  const inp = { steer: ctl.steer, throttle: ctl.throttle, brake: ctl.brake };
  const held = !G.go && !G.roll;
  const finishedCool = G.state === 'finishing';
  acc += dt;
  let n = 0;
  let wallHit = 0, carHit = 0;
  while (acc >= STEP && n < 26) {
    const sOld = player.s;
    if (held) { player.vx = 0; player.vy = 0; player.r = 0; }
    savePose(player);
    player.step(STEP, held ? { steer: inp.steer, throttle: inp.throttle, brake: 1 } : inp);
    if (held) {
      // revving on the grid: clutch in
      player.rpm += ((1500 + inp.throttle * 6500) - player.rpm) * Math.min(1, STEP * 8);
      player.vx = 0; player.vy = 0; player.r = 0; player.reverse = false; player.stillT = 0;
    }
    wallHit = Math.max(wallHit, player.hit);
    if (G.go && !G.finished) { if (player.hit > 1.2 || player.contact > 0.8) { if (!G.inKnock) G.knocks++; G.inKnock = 0.5; } else if (G.inKnock > 0) G.inKnock -= STEP; if (!held && !G.co) PF.drive(player.speed * STEP, STEP, player.speed * 3.6); }
    if (!held && !finishedCool) {
      const lapBefore = G.lap;
      const r = RC.cross(E0, sOld, player.s, G.raceTime, player.speed, false, G.lap >= 1 && !G.invalid && !G.pitSt);
      if (r && r.k < 2) { G.sec[r.k] = r.t; if (G.daily && G.daily.kind === 'sector' && G.daily.sector === r.k && G.lap >= 1 && !G.invalid) { const nb = dailyResult(r.t); if (nb) flash(fmt(r.t), `Sector ${r.k + 1} · daily best`, 2); } }
      if (r && r.k === 2 && lapBefore === 0) E0.tm.view = [null, null, null]; // the out-lap is not shown
      if (r && r.fastest && G.mode === 'race') toast('FASTEST LAP · YOU ' + fmt(r.lap), 'p');
      playerLapLogic(sOld);
    }
    else if (finishedCool) G.prog = (G.lap - 1) * T.L + player.s;
    if (G.mode === 'tt') player.fuel = 12; // time trial: constant fuel load
    // rivals run at 120 Hz, every other player step
    if ((stepN++ & 1) === 1) {
      aeroInteractions(G.live ? allCars.concat(liveProx()) : allCars, T);
      for (const a of ais) {
        if (a.out) continue;
        savePose(a.car);
        const sPrevA = a.car.s;
        if (a.retired) a.wantPit = false;
        a.update(STEP_AI, allCars, G.roll ? 99 : G.raceTime, G.go || !!G.roll);
        if (G.go) { const r = RC.cross(a.ent, sPrevA, a.car.s, G.raceTime + (n + 1) * STEP, a.car.speed, true, true); if (r && r.k === 2) aiLapDone(a, r); }
        if (G.mode === 'race' && S.flags === 'on' && !a.retired && !a.pitSt && a.car.damage > 0.7) retire(a, 'accident damage');
        if (G.mode === 'race' && !a.finished && (a.lap > raceLaps() || (G.leadDone && a.lap > a.lapSeen))) { a.finished = true; a.finishTime = G.raceTime + (a.penalty || 0); }
        a.lapSeen = a.lap;
        if (G.mode === 'race' && !a.pitSt && !a.wantPit && !a.finished && !a.retired && a.lap >= 1) {
          const lapsLeft = raceLaps() - a.lap, c = a.car, wearM = (c.wear[0] + c.wear[1] + c.wear[2] + c.wear[3]) / 4;
          // tyres for the conditions: each driver waits a while (some gamble longer) before reacting
          const best = G.wx.bestFor(c.compound);
          if (best !== c.compound && !RC.sc) a.wxT += STEP_AI; else a.wxT = 0;
          const severe = c.compound === 'slick' && G.wx.lineWet > 0.32;
          const wxStop = a.wxT > a.gamble && (lapsLeft >= 2 || (lapsLeft >= 1 && severe));
          const swap = timed() && !a.swapped && inWindow() && (G.raceTime > a.pitT || wxStop || wearM > 0.5 || c.damage > 0.25), dry = lapsLeft >= 1 && c.fuel < 1.4 * TRACK.fuelLap * c.useMul;
          if (swap || dry || wxStop || (a.pitLap && a.lap === a.pitLap && !a.stops) || (lapsLeft >= 2 && wearM > 0.55 && (timed() ? a.swapped || G.raceTime < G.dur * 0.2 : !a.stops)) || (lapsLeft >= 1 && c.damage > 0.25 && !a.stops)) {
            if (ais.some((o) => o !== a && o.box === a.box && (o.pitSt || o.wantPit))) continue; // the team's other car is on its way in: next lap
            a.wantPit = true; a.wxT = 0;
            const need = Math.max(0, Math.min(110, (lapsLeft + 1.5) * TRACK.fuelLap * c.useMul + 1.5) - c.fuel);
            a.pitPlan = { tyres: !timed() || best !== c.compound || wearM * (1 + lapsLeft / Math.max(1, a.lap)) > 0.3, compound: best, fuel: need, repair: c.damage > 0.05 ? c.damage : 0, seq: timed(), driver: swap };
            if (swap) a.swapped = true;
          }
        }
      }
      if (RC.sc) { savePose(RC.sc.ai.car); RC.sc.ai.update(STEP_AI, allCars, G.raceTime, true); }
      carHit = Math.max(carHit, resolveContacts(allCars));
    }
    acc -= STEP; n++;
  }
  if (n >= 26) acc = 0;
  player.throttleIn = inp.throttle;
  if (G.go) G.raceTime += dt;
  if (G.mode === 'race' && G.go) {
    if (timed()) {
      if (!G.finalLap && G.raceTime >= G.dur) { G.finalLap = raceLaps(); if (!G.finished) flash('TIME', 'The leader is on the final lap', 2.5); }
      // the pace of the race so far, for the estimated distance and the fuel to take
      const lead = ais.reduce((m, a) => Math.max(m, a.prog), G.prog); if (lead > T.L * 1.5) G.refLap = G.raceTime * T.L / lead;
      if (!G.swapped && !G.finished) {
        if (!G.winWarn && inWindow()) { G.winWarn = 1; flash('PIT WINDOW OPEN', 'One driver change before three quarters distance', 3); }
        else if (G.winWarn === 1 && G.raceTime > G.dur * 0.75 - 2.2 * refLap()) { G.winWarn = 2; flash('WINDOW CLOSING', 'Box this lap or next for the driver change', 3); }
      }
    }
    if (!G.leadDone && (G.finished || ais.some((a) => a.finished))) G.leadDone = true;
  }
  // rubber builds up off the racing line as the race goes on
  if (G.mode === 'race') { const mb = Math.min(1, 0.2 + G.raceTime * player.useMul / 1500); player.marb = mb; for (const a of ais) a.car.marb = mb; }
  // race control: timing loops, incidents, flags, the safety car
  if (G.mode === 'race') {
    const order = standings().map((e) => e.ent);
    RC.update(dt, G.raceTime, { me: E0, order, go: G.go, flagsOn: S.flags === 'on', scOn: S.flags === 'on', lapsLeftLeader: raceLaps() - Math.floor(Math.max(0, order[0].prog()) / T.L), cars: allCars, penalty: (x) => { G.penalty += x; } });
  }
  wxTick(G.go || G.mode !== 'race' ? dt : 0, allCars);
  if (RC.allTimeDirty && G.mode !== 'race') { RC.allTimeDirty = false; store.set('sect1', { sec: RC.allTime.sec.map((x) => (isFinite(x) ? +x.toFixed(3) : null)) }); }

  const hitV = Math.max(wallHit, carHit);
  if (hitV > 0.05 && hitV <= 1.5) audio.rub();
  if (hitV > 1.5) { audio.impact(hitV); audio.rub(); G.shake = Math.min(0.5, hitV * 0.04); try { navigator.vibrate && navigator.vibrate(Math.min(120, hitV * 8)); } catch (_) {} }
  if (!held && !finishedCool && !G.co) checkLimits();

  // ghost recording / playback
  if (G.mode === 'tt' && G.lap >= 1) {
    G.recT += dt;
    while (G.recT >= 0.05) { G.recT -= 0.05; G.ghostRec.push([player.x, player.y, player.h]); }
    if (ghostMesh && G.ghostBest && G.ghostBest.length > 2) {
      const t = (G.raceTime - G.lapStart) / 0.05, i = Math.floor(t), f = t - i;
      if (i + 1 < G.ghostBest.length) {
        const a = G.ghostBest[i], b = G.ghostBest[i + 1];
        let dh = b[2] - a[2]; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        ghostMesh.mesh.visible = true;
        const gx = a[0] + (b[0] - a[0]) * f, gy = a[1] + (b[1] - a[1]) * f, gh = a[2] + dh * f;
        const rp = roadPose(gx, gy, gh, G.ghostHint ?? -1); G.ghostHint = rp.i;
        poseMesh(ghostMesh, gx, gy, gh, rp.z, rp);
      } else ghostMesh.mesh.visible = false;
    }
  } else if (ghostMesh) ghostMesh.mesh.visible = false;

  // wrong way
  const i = player.trackI;
  if (i >= 0 && player.speed > 4 && !player.reverse) {
    const dot = Math.cos(player.h) * T.tx[i] + Math.sin(player.h) * T.ty[i];
    if (dot < -0.4) { if (G.msgT <= 0.1) flash('WRONG WAY', '', 0.5); }
  }

  // visuals
  const aP = Math.min(1, acc / STEP), aA = Math.min(1, ((stepN & 1) + acc / STEP) / 2);
  const pq = poseCar(playerMesh, player, inp.brake > 0.05, aP);
  const recNow = G.go && G.rec.due(G.raceTime), qs = recNow ? [Object.assign(pq, { brake: inp.brake > 0.05 ? 1 : 0, speed: player.speed, rpm: player.rpm, thr: inp.throttle })] : null;
  for (const a of ais) {
    if (a.out) { a.mesh.mesh.visible = false; a.mesh.blob.visible = false; if (qs) qs.push(null); continue; }
    const q = poseCar(a.mesh, a.car, a.braking, aA);
    if (qs) qs.push(Object.assign(q, { brake: a.braking ? 1 : 0, speed: a.car.speed, rpm: a.car.rpm, thr: a.throttle || 0 }));
  }
  if (RC.sc) {
    const m = RC.sc.mesh, q = poseCar(m, RC.sc.ai.car, RC.sc.ai.braking, aA);
    m.mesh.userData.lightBar.mode = RC.sc.phase === 'in' ? 'off' : 'amber'; flashLightBar(m.mesh, G.raceTime);
    if (qs) qs.push(Object.assign(q, { brake: RC.sc.ai.braking ? 1 : 0, speed: RC.sc.ai.car.speed, rpm: RC.sc.ai.car.rpm, thr: RC.sc.ai.throttle || 0 }));
  } else if (qs) qs.push(null);
  if (qs) G.rec.record(G.raceTime, qs);
  // smoke, dust, sparks, rubber marks
  updateCrews();
  fx.car(player, playerMesh.mesh, dt, 0);
  if (player.v > 30 && !$('steerHint').hidden) $('steerHint').hidden = true; // moving: they know by now
  setDiscGlow(playerMesh.mesh, player.tB[0]); for (const o of ais) if (!o.out) setDiscGlow(o.mesh.mesh, o.car.tB[0]);
  for (const a of ais) if (!a.out) fx.car(a.car, a.mesh.mesh, dt, Math.hypot(a.x - player.x, a.y - player.y));
  fx.update(dt, pq.zV);
  fx.setScale(renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)) / 0.62);
  updateCamera(dt, pq.x, pq.y, pq.h, player.speed, G.cam, pq.zV);
  world.followShadow(pq.x, pq.y, pq.zV);
  world.rainFx(camera, dt, rainHere(), G.wx.wind);
  world.setLamps(camera, { x: pq.x, y: pq.y, h: pq.h, z: pq.zV || 0, slope: Math.sin(pq.roadPitchV || 0) });
  updateSound(dt, inp);
  liveTick(dt, inp);
  guideTick();
  world.updateLine(player.s, player.speed);
  if (world.crowdT) world.crowdT.value += dt;
  engTick(dt);
  if (G.msgT > 0) G.msgT -= dt;
  updateHUD();
  if (frameN % 3 === 0) drawMini();
  if (G.state === 'finishing') { G.finishWait -= dt; if (G.finishWait <= 0) (G.mode === 'race' ? showResults() : endSession()); }
}

// the engineer's view of the race
const cornerNear = (s) => { const c = T.corners.find((q) => ((s - q.s0 + 60) % T.L + T.L) % T.L < ((q.s1 - q.s0) % T.L + T.L) % T.L + 90); return c ? c.name : ''; };
function engTick(dt) {
  const live = G.mode === 'race' && G.go && !G.finished;
  if (live && !G.live) {
    const order = standings().map((e) => e.ent), laps = raceLaps(), best = G.wx.bestFor(player.compound), left = laps - G.lap;
    G.boxT = best !== player.compound && left >= 1 ? (G.boxT || 0) + dt : 0;
    com.race(dt, { t: G.raceTime, order, lap: Math.max(1, G.lap), laps, timed: timed(), flag: RC.flag || '', go: G.go, corner: (e) => cornerNear(e.car.s) });
    if (S.radio !== 'off') eng.race(dt, { me: E0, order, player, go: G.go, lap: Math.max(1, G.lap), laps, timed: timed(), flag: RC.flag || '', fuelLaps: G.lap > 1 ? player.fuel / G.fuelLap : null, boxFor: G.boxT > 6 ? best : '', rainSoon: G.wx.rainTarget > G.wx.rain + 0.15 && G.wx.rain < 0.05 });
  }
  const sd = live && !G.pitSt ? eng.sideNow || 0 : 0; $('spotL').hidden = !(sd & 1); $('spotR').hidden = !(sd & 2);
  eng.step(dt);
}
// ---- podium ----
let pod = null;
function podium(top) {
  const cs = top.map((e) => ({ name: e.name, color: e.me ? S.color : e.ai.color, color2: e.me ? S.color2 : '#f2f2ee', me: e.me }));
  pod = makePodium(cs, 'PODIUM', TRACK.full); const s = T.L - 34, sp = sample(T, s), d = (T.wr[sp.i] - T.wl[sp.i]) / 2; const x = sp.x + sp.nx * d, y = sp.y + sp.ny * d;
  pod.position.set(x, worldHeight(T, x, y) - 0.02, -y); pod.rotation.y = sp.hd - Math.PI / 2; pod.visible = true;
  for (const m of meshes) { m.mesh.visible = false; m.blob.visible = false; } for (const c of crews) c.visible = false;
  // the three cars, parked behind the steps
  top.forEach((e, k) => { const m = e.me ? playerMesh : e.ai.mesh, off = [0, -4.2, 4.2][k], q = sample(T, s + 7.5 + (k ? 1.6 : 0)); const px = q.x + q.nx * (d + off), py = q.y + q.ny * (d + off), rp = roadPose(px, py, q.hd + Math.PI, -1); m.mesh.visible = m.blob.visible = true; poseMesh(m, px, py, q.hd + Math.PI, rp.z, { roadPitch: rp.roadPitch, roadRoll: rp.roadRoll, delta: 0.3, pitch: 0, roll: 0, heave: 0, brake: false }); });
  scene.add(pod); setCockpit(false); fx.clear && fx.clear(); $('podTxt').innerHTML = top.map((e, k) => `<span><b>${k + 1}</b> ${e.name}</span>`).join(''); G.state = 'podium'; eng.reset(); com.podium(top); world.setRacingLine(0); world.followShadow(x, y, pod.position.y);
}
function endPodium() {
  if (!pod) return; scene.remove(pod); pod.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); pod = null;
  for (const m of meshes) { m.mesh.visible = true; m.blob.visible = true; } if (ghostMesh) ghostMesh.mesh.visible = false; for (const a of ais) if (a.out) a.mesh.mesh.visible = a.mesh.blob.visible = false; world.setRacingLine(+S.line); camInit = true;
  G.state = 'results'; showOnly('results');
}
listen($('podium')).addEventListener('pointerup', () => { if (pod && pod.userData.t > 0.8) endPodium(); });
function retire(a, why) {
  a.retired = true; a.car.retired = true; a.retireWhy = why; a.wantPit = false;
  toast(`${a.name.toUpperCase()} STOPS · ${why.toUpperCase()}`, 'y');
}
function aiLapDone(a, r) {
  if (G.mode !== 'race') return;
  if (r.fastest) com.fastest(G.raceTime, a.name), toast(`FASTEST LAP · ${a.ent.code} ${fmt(r.lap)}`, 'p');
  // rare mechanical failures (about one car in seven races of three laps)
  if (S.flags === 'on' && !a.retired && !a.pitSt && a.lap >= 1 && a.lap < raceLaps() && Math.random() < Math.min(0.005, 0.03 / raceLaps())) retire(a, 'mechanical failure');
}
function resetCar() {
  if (!player) return;
  const s = player.s; const sp = sample(T, s);
  const prog = G.prog, lap = G.lap;
  player.reset(sp.x + sp.nx * sp.drl, sp.y + sp.ny * sp.drl, sp.hd);
  player.assist = { abs: S.abs === 'on', tc: +S.tc, stability: S.stability === 'on', autoShift: S.gears === 'auto' };
  G.prog = prog; G.lap = lap; camInit = true;
  flash('RESET', '', 1);
}

const CAM_ORDER = [0, 4, 1, 2, 3];
function cycleCam() { G.cam = CAM_ORDER[(CAM_ORDER.indexOf(G.cam) + 1) % CAM_ORDER.length]; S.camera = String(G.cam); saveSettings(); camInit = true; }

function pauseGame() {
  if (!player) return;
  G.prevState = G.state; G.state = 'paused'; showOnly('pause'); input.clear(); audio.suspend(); if (eng.synth) try { eng.synth.cancel(); } catch (_) {}
}
function resumeGame() {
  G.state = G.prevState || 'race'; showOnly('play'); last = performance.now(); acc = 0; audio.resume();
}

// ---------- photo mode ----------
let photo = null, photoBack = '';
function openPhoto(back) {
  if (!photo) photo = new Photo({ renderer, scene, camera, el: $('photo'), sky: world.sky, cull: (c) => { world.cull(c); for (const m of meshes) if (m.mesh.userData.lod) setCarFar(m.mesh, m.mesh.position.distanceTo(c.position) * Math.tan(c.fov * Math.PI / 360) / 0.55 > 42); },
    ground: (x, y) => worldHeight(T, x, y), title: `Curva GT3 · ${TRACK.name}`, shot: () => { PF.add('photos'); PF.check(); }, done: () => { resize(); if (photoBack === 'pause') { setCockpit(G.cam === 3); $('pause').hidden = false; $('hud').hidden = false; } else $('replayUI').hidden = false; } });
  let m = playerMesh; if (back === 'replay') { const rp = G.rp; rp.play = false; updReplayUI(); m = rp.slots[rp.follow].o; }
  photoBack = back; $('pause').hidden = $('hud').hidden = $('replayUI').hidden = true; setCockpit(false); photo.open(m.mesh.position, m.mesh.rotation.y);
}
$('pPhoto').onclick = () => openPhoto('pause'); $('rpPhoto').onclick = () => { if (G.rp) openPhoto('replay'); };
$('phTake').onclick = () => photo.take(); $('phDone').onclick = () => { if (!photo.busy) photo.close(); }; $('phBack').onclick = () => { $('photo').querySelector('.phShot').hidden = true; };

// ---------- the driver's page ----------
let drTab = 'Achievements';
function renderDriver() {
  const L = PF.list(), s = PF.s, got = L.filter((a) => a.got).length; $('drSub').textContent = `${got} of ${L.length} achievements · ${Math.floor(s.km).toLocaleString(langNow())} km driven`;
  $('drTabs').innerHTML = ['Achievements', 'Circuits', 'Seasons', 'Totals'].map((k) => `<button role="tab" data-tab="${k}" aria-selected="${k === drTab}">${k}</button>`).join('');
  let h = '';
  if (drTab === 'Achievements') for (const g of [...new Set(L.map((a) => a.g))]) h += `<h3>${g}</h3><div class="achs">${L.filter((a) => a.g === g).map((a) => `<div class="ach${a.got ? ' got' : ''}"><b>${a.title}</b><span>${a.what}</span>${a.got ? `<small>Done · ${a.got}</small>` : a.n > 1 ? `<small>${a.v.toLocaleString(langNow())} of ${a.n.toLocaleString(langNow())}</small><i style="--v:${a.v / a.n}"></i>` : ''}</div>`).join('')}</div>`;
  if (drTab === 'Circuits') h = `<table class="drT"><thead><tr><th>Circuit</th><th class="n">Best lap</th><th class="n">Reference</th><th class="n">Races</th><th class="n">Wins</th></tr></thead><tbody>${Object.values(TRACKS).map((d) => { const b = store.of(d.id, 'best2'), k = s.trk[d.id] || {}, r = (d.dailyRef || {}).lap; return `<tr><td>${d.name}</td><td class="n">${b && b.time ? fmt(b.time) : '–'}</td><td class="n">${r ? fmt(r) : '–'}${k.ref ? ' ✓' : ''}</td><td class="n">${k.races || 0}</td><td class="n">${k.win || 0}</td></tr>`; }).join('')}</tbody></table><p class="hint">The reference is a very quick lap by the game's own best driver. Beat it in any session to earn the tick.</p>`;
  if (drTab === 'Seasons') { const H = (career().hist || []).slice().reverse(); h = H.length ? `<table class="drT"><thead><tr><th>Season</th><th>Team</th><th class="n">Result</th><th class="n">Points</th><th class="n">Team</th></tr></thead><tbody>${H.map((q) => `<tr><td>${+q.s} · ${esc(String(q.cal))}</td><td>${esc(String(q.team))}<small class="ckb">${esc(String(q.lvl))}</small></td><td class="n">P${+q.p}</td><td class="n">${+q.pts}</td><td class="n">P${+q.tp}</td></tr>`).join('')}</tbody></table>` : '<p>Finish a career season and it is written down here.</p>'; }
  if (drTab === 'Totals') { const mph = S.units === 'mph', hrs = Math.floor(s.time / 3600), min = Math.floor(s.time / 60) % 60; h = `<div class="tot">${[['Distance', Math.floor(s.km * (mph ? 0.62137 : 1)).toLocaleString(langNow()) + (mph ? ' miles' : ' km')], ['Time at the wheel', `${hrs} h ${min} min`], ['Clean laps', s.laps], ['Races', s.races], ['Wins', s.wins], ['Podiums', s.podiums], ['Fastest laps', s.fl], ['Retirements', s.dnf], ['Clean races', s.clean], ['Titles', s.titles], ['Top speed', Math.round(s.vmax * (mph ? 0.62137 : 1)) + (mph ? ' mph' : ' km/h')], ['Pictures', s.photos], ['Skill rating', Math.round(RT.s)], ['Safety rating', Math.round(RT.f)]].map(([a, b]) => `<div><span>${a}</span><b class="disp">${b}</b></div>`).join('')}</div>`; }
  $('drBody').innerHTML = h;
}
$('goDriver').onclick = () => { renderDriver(); $('driver').hidden = false; }; $('drDone').onclick = () => { $('driver').hidden = true; };
$('drTabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { drTab = b.dataset.tab; renderDriver(); $('drBody').parentNode.scrollTop = 0; } };

// ---------- replays ----------
function replaySlots() {
  const list = [{ o: playerMesh, name: 'You', kind: player.P.snd }, ...ais.map((a) => ({ o: a.mesh, name: a.name, kind: a.car.P.snd }))];
  if (!G.scMeshR) { G.scMeshR = addMesh('#eeeeee', 'SC', '#111111'); addLightBar(G.scMeshR.mesh); }
  list.push({ o: G.scMeshR, name: 'Safety car' });
  return list;
}
function startReplay(back, from) {
  const R = G.rec; if (!R || R.n < 10) { flash('NO REPLAY YET', '', 1.5); return; }
  setCockpit(false);
  for (const c of crews) c.visible = false;
  if (ghostMesh) ghostMesh.mesh.visible = false;
  if (RC.sc) { RC.sc.mesh.mesh.visible = false; RC.sc.mesh.blob.visible = false; }
  G.rp = { back, t: Math.max(R.t0, from === undefined ? R.t0 : from), play: true, speed: 1, follow: 0, slots: replaySlots(), st: { mode: 'dir', cam: null, hold: 0 }, q: {} };
  G.state = 'replay'; showOnly('replay'); audio.resume(); eng.reset(); world.setRacingLine(0);
  $('rpSeek').min = R.t0; $('rpSeek').max = R.t1; $('rpSeek').step = 0.05;
  updReplayUI();
}
function exitReplay() {
  const rp = G.rp; if (!rp) return;
  // put every car back where it really is
  if (G.scMeshR) { G.scMeshR.mesh.visible = false; G.scMeshR.blob.visible = false; }
  playerMesh.mesh.visible = true; playerMesh.blob.visible = true; poseCar(playerMesh, player, false, 1);
  for (const a of ais) { a.mesh.mesh.visible = !a.out; a.mesh.blob.visible = !a.out; if (!a.out) poseCar(a.mesh, a.car, false, 1); }
  if (RC.sc) { RC.sc.mesh.mesh.visible = true; RC.sc.mesh.blob.visible = true; }
  G.rp = null; camInit = true; world.setRacingLine(+S.line); audio.suspend(); eng.reset();
  if (rp.back === 'results') { G.state = 'results'; showOnly('results'); }
  else { G.state = 'paused'; showOnly('pause'); }
  updateCamera(0.016, player.x, player.y, player.h, 0, G.cam, player.zV || 0);
}
function replayTick(dt) {
  const rp = G.rp, R = G.rec;
  if (rp.play) { rp.t += dt * rp.speed; if (rp.t >= R.t1) { rp.t = R.t1; rp.play = false; updReplayUI(); } }
  let fq = null;
  rp.slots.forEach((sl, k) => {
    const q = R.sample(rp.t, k, sl.q || (sl.q = {}));
    const o = sl.o;
    if (!q) { o.mesh.visible = false; o.blob.visible = false; return; }
    o.mesh.visible = true; o.blob.visible = true;
    poseMesh(o, q.x, q.y, q.h, q.zV, { roadPitch: q.roadPitchV, roadRoll: q.roadRollV, wheelRot: q.wheelRot, delta: q.delta, pitch: -clampA(q.pitchRelV, 0.06), roll: -clampA(q.rollRelV, 0.07), heave: clampA(q.bz, 0.08), brake: q.brake > 0.5 });
    if (o.mesh.userData.lightBar) flashLightBar(o.mesh, rp.t);
    if (k === rp.follow) fq = q;
  });
  if (!fq) { // the followed car is not on track at this moment: follow the next one that is
    for (let j = 1; j <= rp.slots.length && !fq; j++) { const k = (rp.follow + j) % rp.slots.length; const q = R.sample(rp.t, k, {}); if (q) { rp.follow = k; fq = q; updReplayUI(); } }
    if (!fq) return;
  }
  rp.st.sCar = locate(T, fq.x, fq.y, rp.hint ?? -1).s;
  rp.hint = undefined;
  replayCamera(camera, rp.st, fq, rp.slots[rp.follow].o.mesh, T, TVCAMS, dt); camera.updateMatrixWorld(); replaySound(rp, dt);
  com.replay(rp.said === undefined ? rp.t : rp.said, rp.t, Math.abs(rp.t - (rp.said === undefined ? rp.t : rp.said)) > 1.5 || !rp.play || rp.speed !== 1); rp.said = rp.t; eng.step(dt);
  setText('rpCorner', rp.st.title || '');
  world.followShadow(fq.x, fq.y, fq.zV);
  fx.update(dt * rp.speed, fq.zV);
  world.rainFx(camera, dt, rainHere(fq.x, fq.y), G.wx.wind);
  world.setLamps(camera, { x: fq.x, y: fq.y, h: fq.h, z: fq.zV || 0, slope: Math.sin(fq.roadPitchV || 0) });
  if (world.crowdT) world.crowdT.value += dt;
  $('rpSeek').value = rp.t;
  setText('rpTime', fmt(rp.t));
  setText('rpSpd', Math.round(fq.speed * (S.units === 'mph' ? 2.23694 : 3.6)) + (S.units === 'mph' ? ' mph' : ' km/h'));
}
function updReplayUI() {
  const rp = G.rp; if (!rp) return;
  $('rpPlay').textContent = rp.play ? 'Pause' : 'Play';
  $('rpSpeed').textContent = rp.speed === 1 ? '1×' : rp.speed < 1 ? '¼×' : rp.speed + '×';
  $('rpCam').textContent = CAM_NAMES[rp.st.mode];
  $('rpName').textContent = rp.slots[rp.follow].name;
}
$('rpPlay').onclick = () => { const rp = G.rp; if (!rp) return; if (!rp.play && rp.t >= G.rec.t1 - 0.05) rp.t = G.rec.t0; rp.play = !rp.play; updReplayUI(); };
$('rpBack').onclick = () => { const rp = G.rp; if (rp) { rp.t = Math.max(G.rec.t0, rp.t - 10); rp.st.cam = null; } };
$('rpSpeed').onclick = () => { const rp = G.rp; if (!rp) return; rp.speed = rp.speed === 1 ? 2 : rp.speed === 2 ? 4 : rp.speed === 4 ? 0.25 : 1; updReplayUI(); };
$('rpCam').onclick = () => { const rp = G.rp; if (!rp) return; rp.st.mode = nextMode(rp.st.mode); rp.st.pos = null; rp.st.cam = null; rp.st.look = null; rp.st.fovS = null; rp.st.dk = undefined; updReplayUI(); };
const rpCar = (d) => { const rp = G.rp; if (!rp) return; rp.follow = (rp.follow + d + rp.slots.length) % rp.slots.length; rp.st.cam = null; rp.st.pos = null; rp.st.look = null; updReplayUI(); };
$('rpPrev').onclick = () => rpCar(-1);
$('rpNext').onclick = () => rpCar(1);
$('rpExit').onclick = () => exitReplay();
$('rpSeek').oninput = (e) => { const rp = G.rp; if (rp) { rp.t = +e.target.value; rp.st.cam = null; } };
$('resReplay').onclick = () => startReplay('results');
$('pReplay').onclick = () => startReplay('paused', G.rec ? G.rec.t1 - 60 : 0);

// ---------- daily challenge ----------
// One challenge a day, the same for everyone on that date: the conditions, the task and the medal
// targets all come from the date. Medals and a streak of days with a medal are kept on this device.
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hashStr = (t) => { let h = 2166136261; for (const ch of t) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// reference times on the default setup, Pro-level driving (dry; the wet factor is measured with the AI driver)
const DAILY_REF = TRACK.dailyRef;
const WET_K = { dry: 1, overcast: 1.003, wet: 1.125 };
function dailyFor(key) {
  const seed = hashStr((TRACK.id === 'monza' ? 'monza' : TRACK.id) + '-daily-' + key), R = rng(seed);
  const pick = (arr) => arr[Math.floor(R() * arr.length) % arr.length];
  const kind = pick(['lap', 'sector', 'race', 'lap', 'race', 'sector', 'race']);
  const tod = pick(Object.keys(TOD)); // (night stays out of the challenges)
  const d = { key, seed, kind, tod };
  if (kind === 'race') {
    d.weather = pick(['dry', 'dry', 'overcast', 'changeable', 'drying', 'wet']);
    d.laps = pick(['3', '3', '5']); d.rivals = pick(['9', '11']); d.difficulty = pick(['0.93', '0.965', '0.965', '0.995']);
    d.grid = pick(['back', 'back', 'middle']);
    d.targets = [1, 3, 5]; // finishing position for gold, silver, bronze
    const n = +d.rivals + 1;
    d.title = `Race from ${d.grid === 'back' ? 'the back' : 'mid-field'}`;
    d.text = `${d.laps} laps against ${d.rivals} ${d.difficulty === '0.93' ? 'Club' : d.difficulty === '0.995' ? 'Elite' : 'Pro'} rivals, starting P${d.grid === 'back' ? n : Math.floor(n / 2) + 1}.`;
  } else {
    d.weather = pick(['dry', 'dry', 'dry', 'overcast', 'wet']);
    const k = WET_K[d.weather];
    if (kind === 'lap') { d.base = DAILY_REF.lap * k; d.title = 'Hot lap'; d.text = 'Set the fastest valid lap you can. Unlimited attempts.'; }
    else { d.sector = Math.floor(R() * 3); d.base = DAILY_REF.sec[d.sector] * k; d.title = `Sector ${d.sector + 1} attack`; d.text = `Set your best time through sector ${d.sector + 1} (${TRACK.secNames[d.sector]}). Laps must be valid.`; }
    d.targets = [d.base, d.base * 1.018, d.base * 1.04];
  }
  d.cond = `${TOD[tod].label} · ${WEATHER[d.weather]}`;
  return d;
}
const DAILY = { get rec() { return store.get('daily1', null); }, set rec(v) { store.set('daily1', v); } };
const MEDALS = ['Gold', 'Silver', 'Bronze'];
function medalFor(d, v) { // v: time, or finishing position
  if (v === null || v === undefined) return -1;
  for (let k = 0; k < 3; k++) if (d.kind === 'race' ? v <= d.targets[k] : v <= d.targets[k] + 1e-9) return k;
  return -1;
}
function dailyRecord(d) { const r = DAILY.rec; return r && r.key === d.key ? r : { key: d.key, best: null, medal: -1, tries: 0 }; }
function streak() {
  const st = store.get('dstreak', null); if (!st) return 0;
  const today = dayKey(), y = new Date(); y.setDate(y.getDate() - 1);
  return st.last === today || st.last === dayKey(y) ? st.n : 0;
}
function dailyResult(v) {
  const d = G.daily; if (!d) return;
  const r = dailyRecord(d), better = r.best === null || (d.kind === 'race' ? v < r.best : v < r.best);
  if (!better) return false;
  r.best = v; const m = medalFor(d, v);
  if (m >= 0 && (r.medal < 0 || m < r.medal)) {
    r.medal = m;
    const st = store.get('dstreak', null), today = dayKey(), y = new Date(); y.setDate(y.getDate() - 1);
    if (!st || st.last !== today) store.set('dstreak', { last: today, n: st && st.last === dayKey(y) ? st.n + 1 : 1 });
    if (r.medal === m) { PF.add('medals'); if (m === 0) PF.add('golds'); PF.max('streak', store.get('dstreak', { n: 1 }).n); PF.check(); }
    toast(`DAILY CHALLENGE · ${MEDALS[m].toUpperCase()}`, m === 0 ? 'p' : 'g');
  }
  DAILY.rec = r;
  return true;
}
function renderDaily() {
  const d = dailyFor(dayKey()), r = dailyRecord(d), n = streak();
  const fmtT = (v) => (d.kind === 'race' ? 'P' + v : fmt(v));
  $('dailyDesc').textContent = `${d.title} · ${r.medal >= 0 ? MEDALS[r.medal] : d.cond}`;
  $('dyTitle').textContent = d.title.toUpperCase();
  $('dyDate').textContent = new Date().toLocaleDateString(langNow() === 'en' ? undefined : langNow(), { weekday: 'long', day: 'numeric', month: 'long' });
  $('dyText').textContent = d.text;
  $('dyCond').textContent = d.cond;
  $('dyTargets').innerHTML = MEDALS.map((m, k) => `<span class="md m${k}${r.medal >= 0 && r.medal <= k ? ' got' : ''}"><b>${m}</b> ${d.kind === 'race' ? (d.targets[k] === 1 ? 'Win' : 'Top ' + d.targets[k]) : fmt(d.targets[k])}</span>`).join('');
  $('dyBest').textContent = r.best === null ? 'No result yet today' : `Your best today: ${fmtT(r.best)}${r.medal >= 0 ? ' · ' + MEDALS[r.medal] : ''}`;
  $('dyStreak').textContent = n ? `Medal streak: ${n} day${n > 1 ? 's' : ''}` : 'Win a medal on consecutive days to build a streak.';
  return d;
}
function startDaily() {
  const d = renderDaily();
  G.daily = d; G.W = null;
  OV.orig = {};
  const ov = { tod: d.tod, weather: d.weather };
  if (d.kind === 'race') Object.assign(ov, { laps: d.laps, rivals: d.rivals, difficulty: d.difficulty, grid: d.grid, pitRule: '0', flags: 'on' });
  for (const k in ov) { OV.orig[k] = S[k]; S[k] = ov[k]; }
  const r = dailyRecord(d); r.tries++; DAILY.rec = r;
  $('daily').hidden = true;
  begin(d.kind === 'race' ? 'race' : 'tt');
  flash('DAILY CHALLENGE', d.title + ' · ' + d.cond, 3);
}
function endDaily() {
  if (!G.daily) return;
  G.daily = null;
  if (OV.orig) { Object.assign(S, OV.orig); OV.orig = null; }
  renderDaily();
}

// ---------- guided laps ----------
// Three laps with an instructor: what each corner needs is shown on the way to it, and how it went just
// after. The racing line is full on the first lap, shows only the braking zones on the second, and fades out
// on the third.
const GUIDE = (() => {
  // braking points and apexes from the ideal lap's speed profile
  const list = [], N = T.N, at = (s) => ((Math.round(s / T.ds) % N) + N) % N;
  T.corners.forEach((c) => {
    if (/straight|Rettifilo di|Kemmel/i.test(c.name)) return;
    const len = ((c.s1 - c.s0) % T.L + T.L) % T.L; let v = 1e9, sA = c.s0, km = 0, dir = 0;
    for (let q = 0; q <= len; q += T.ds) { const i = at(c.s0 + q); if (vp[i] < v) { v = vp[i]; sA = c.s0 + q; } km = Math.max(km, Math.abs(T.kr[i])); }
    for (let q = 0; q <= len && !dir; q += T.ds) { const k = T.kr[at(c.s0 + q)]; if (Math.abs(k) > 0.45 * km) dir = Math.sign(k); } // the way it turns first
    // back from the apex to where the speed starts to come down
    let top = v, sB = sA; for (let q = T.ds; q < 800; q += T.ds) { const u = vp[at(sA - q)]; if (u > top) top = u; else if (u < top - 6) break; }
    for (let q = 0; q < 800; q += T.ds) { if (vp[at(sA - q)] >= top - 0.8) { sB = sA - q; break; } }
    list.push({ len, name: c.name, sA: (sA + T.L) % T.L, sB: (sB + T.L) % T.L, v, top, dir: dir > 0 ? 'left' : 'right', flat: top - v < 4, brake: top - v > 9 });
  });
  // a straight can end inside the next corner's braking zone: each apex belongs to the shorter stretch
  return list.filter((a) => !list.some((b) => b !== a && b.len < a.len && Math.abs(((b.sA - a.sA + T.L * 1.5) % T.L) - T.L / 2) < 45)).sort((a, b) => a.sB - b.sB);
})();
const wrapS = (d) => ((d + T.L * 1.5) % T.L) - T.L / 2;
const spd = (v) => S.units === 'mph' ? Math.round(v * 2.23694 / 5) * 5 + ' mph' : Math.round(v * 3.6 / 5) * 5 + ' km/h';
function gearAt(v) { const P = player.P; for (let k = 1; k <= P.gears.length; k++) if (v / P.rWheel * 9.549 * P.gears[k - 1] * P.finalDrive < P.redline * 0.96) return k; return P.gears.length; }
function startGuide() { G.W = null; begin('tt'); G.guide = { score: {}, cur: null, vmin: 1e9, lap: 0 }; G.ghostBest = null; G.bestTrace = null; if (ghostMesh) ghostMesh.mesh.visible = false; flash('GUIDED LAPS', 'Three laps with an instructor. Follow the line and the notes.', 4); }
function endGuide(done) {
  const gd = G.guide; if (!gd) return; G.guide = null; $('coach').hidden = true; world.setRacingLine(+S.line);
  if (!done) return;
  store.set('guided', true); learnLabel(); PF.max('guided', 1); PF.check();
  const bad = Object.entries(gd.score).filter(([, x]) => x > 0.06 || x < -0.04).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2).map(([n]) => n);
  flash('GUIDED LAPS DONE', bad.length ? 'Work on: ' + bad.join(' and ') : 'Tidy work in every corner', 5);
}
function guideTick() {
  const gd = G.guide; if (!gd) return;
  if (G.mode !== 'tt' || G.state !== 'race') return;
  if (G.lap !== gd.lap) { gd.lap = G.lap; if (G.lap > 3) { endGuide(true); return; } if (G.lap === 2) flash('LAP 2', 'Now only the braking zones are marked', 3); if (G.lap === 3) flash('LAP 3', 'The line fades: brake from memory and the boards', 3); }
  const s = player.s, frac = G.lap <= 1 ? 0 : G.lap === 2 ? 0 : s / T.L;
  world.setRacingLine(G.lap <= 1 ? 2 : 1, G.lap >= 3 ? 0.62 * Math.max(0, 1 - frac * 2.2) : 0.62);
  // the corner being judged: slowest speed near its apex
  if (gd.cur) {
    const d = wrapS(s - gd.cur.sA); if (Math.abs(d) < 45) gd.vmin = Math.min(gd.vmin, player.speed);
    if (d > 60) {
      const c = gd.cur, off = player.d > T.wr[player.trackI] + 1 || player.d < -T.wl[player.trackI] - 1 || gd.off, r = gd.vmin / c.v - 1; gd.cur = null;
      if (gd.vmin < 500 && !c.flat) {
        gd.score[c.name] = off ? 0.2 : r;
        gd.say = off ? 'Off the track there: brake a little earlier next time.' : r < -0.14 ? `You can carry more speed: about ${spd(c.v)} at the apex.` : r > 0.05 ? 'Quick, but on the limit: watch the exit.' : 'Good corner.'; gd.sayT = 2.6;
      }
      gd.off = false;
    } else if (player.offT > 0 || Math.abs(player.d) > Math.max(T.wr[player.trackI] || 9, T.wl[player.trackI] || 9) + 1.2) gd.off = true;
  }
  if (!gd.cur) {
    let n = null, nd = 1e9; for (const c of GUIDE) { const d = wrapS(c.sB - s); if (d > -40 && d < nd && d < 420 && wrapS(c.sA - s) > 10) { nd = d; n = c; } }
    if (n) { gd.cur = n; gd.vmin = 1e9; gd.off = false; }
  }
  if (gd.sayT > 0) gd.sayT -= 1 / 60;
  let h = '', cls = '';
  if (gd.cur) {
    const c = gd.cur, dB = wrapS(c.sB - s), dA = wrapS(c.sA - s);
    if (c.brake) {
      if (dB > 0) { h = `<b>${esc(c.name)}</b> ${c.dir} · brake in ${Math.max(0, Math.round(dB / 10) * 10)} m · ${gearAt(c.v)}${['st', 'nd', 'rd'][gearAt(c.v) - 1] || 'th'} gear, ${spd(c.v)}`; }
      else if (dA > 18 && player.speed > c.v * 1.06) { h = `<b>BRAKE</b> down to ${spd(c.v)}`; cls = 'b'; }
      else if (dA > -5) { h = `<b>${esc(c.name)}</b> turn in to the ${c.dir} apex`; cls = 't'; }
      else { h = '<b>THROTTLE</b> squeeze it on as the car straightens'; cls = 'g'; }
    } else h = c.flat ? `<b>${esc(c.name)}</b> ${c.dir} · flat out, one smooth steer` : `<b>${esc(c.name)}</b> ${c.dir} · lift, about ${spd(c.v)}`;
    if (gd.sayT > 0 && dB > 60) { h = esc(gd.say); cls = gd.say[0] === 'G' ? 'g' : ''; }
  } else if (gd.sayT > 0) h = esc(gd.say);
  const el = $('coach'); el.hidden = !h; if (el.dataset.h !== h + cls) { el.dataset.h = h + cls; el.innerHTML = h; el.className = cls; }
}
const learnLabel = () => $('goGuide').classList.toggle('on', !store.get('guided', false) && !G.bestTT);
$('goGuide').onclick = () => startGuide(); learnLabel();

// ---------- online: lap board and live sessions ----------
const ON = new Online(TRACK.id, T.L, DAILY_REF.lap * 0.88);
const escT = (t) => esc(t);
async function postLap(quiet) {
  const b = G.bestTT; if (!b || !b.ghost) { if (!quiet) $('onMsg').textContent = 'Set a time-trial lap first.'; return; }
  try {
    const code = packGhost(b), g = unpackGhost(code), why = lapOk(T, vpOf(carById(b.car || 'v8')), g.ghost, g.time); if (why) { if (!quiet) $('onMsg').textContent = `This lap was not posted: ${why}.`; return; }
    await ON.connect(); if (!ON.db || !ON.uid) { if (!quiet) $('onMsg').textContent = 'The board is not available here.'; return; }
    if (!quiet) $('onMsg').textContent = 'Posting…';
    const better = await ON.post(Math.round(b.time * 1000), b.car || 'v8', code);
    if (quiet) { if (better) toast('LAP POSTED TO THE BOARD', 'g'); } else { $('onMsg').textContent = better ? 'Posted.' : 'Your posted lap is already as fast.'; renderBoard(); }
  } catch (e) { if (!quiet) $('onMsg').textContent = e.message; }
}
let boardN = 0; const CHECKED = new Map();
// ---- ratings, kept here and beside your laps on the board
const RT = Object.assign({ s: 1500, f: 75, n: 0 }, store.get('rating', null));
function rateInfo() { $('onRate').innerHTML = `<div><span>Skill</span><b class="disp">${Math.round(RT.s)}</b><small>${RT.n ? RT.n + ' live race' + (RT.n > 1 ? 's' : '') : 'No live races yet'}</small></div><div><span>Safety</span><b class="disp">${Math.round(RT.f)}</b><small>${safetyName(RT.f)}</small></div>`; }
function rateRace(st) { // after any race: safety; after a live one: skill too
  const km = Math.max(1, (G.lap - 1) * T.L / 1000), s0 = RT.s, f0 = RT.f; RT.f = safetyAfter(RT.f, G.knocks + G.limits * 0.7, km);
  if (st) { const me = st.findIndex((e) => e.me), o = st.filter((e) => !e.me).map((e) => ({ s: e.sk, ahead: st.indexOf(e) < me })); if (o.length) { RT.s = skillAfter(RT.s, RT.n, o); RT.n++; } }
  store.set('rating', { s: Math.round(RT.s), f: +RT.f.toFixed(1), n: RT.n }); if (st && RT.n) ON.rating({ s: Math.round(RT.s), f: Math.round(RT.f), n: RT.n }).catch(() => {});
  const sg = (x) => (x >= 0 ? '+' : '') + Math.round(x); return `Safety ${Math.round(RT.f)} (${sg(RT.f - f0)})` + (st && RT.s !== s0 ? ` · Skill ${Math.round(RT.s)} (${sg(RT.s - s0)})` : '');
}
// ---- scheduled races: the clock says when and where, so everyone sees the same list
const slotLaps = (id) => Math.max(1, Math.min(8, Math.round(480 / (TRACKS[id].dailyRef.lap * 1.05)))), slotOf = (k) => slotRace(k, Object.keys(TRACKS), slotLaps);
const slotNext = (id) => { for (let k = Math.ceil(Date.now() / SLOT); ; k++) { const r = slotOf(k); if (!id || r.id === id) return r; } };
const slotTxt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s / 60) % 60} min` : s >= 120 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function renderSlots() {
  const k0 = Math.ceil(Date.now() / SLOT); $('onSched').innerHTML = [0, 1, 2].map((i) => { const r = slotOf(k0 + i), d = TRACKS[r.id], here = r.id === TRACK.id; return `<div class="row2"><div><b>${new Date(r.at).toLocaleTimeString(langNow() === 'en' ? [] : langNow(), { hour: '2-digit', minute: '2-digit' })} · ${d.name}</b><span>${r.laps} lap${r.laps > 1 ? 's' : ''} · starts in ${slotTxt(r.at - Date.now())}</span></div><div>${here ? `<button class="btn" data-sl="join" ${ON.room ? '' : 'disabled'}>Join</button>` : `<button class="btn" data-sl="${r.id}">Go there</button>`}</div></div>`; }).join('');
}
$('onSched').onclick = (e) => { const b = e.target.closest('[data-sl]'); if (!b) return; if (b.dataset.sl === 'join') { $('onLive').click(); return; } store.set('resume', 'online'); $('online').hidden = true; restart(b.dataset.sl); };
let slotMine = null; // the scheduled race this session is waiting for
function slotTick() { // in open lapping: count down, then the driver with the first id starts it for everyone; the next one steps in if they don't
  if (G.mode !== 'tt') { slotMine = null; return ''; } if (!slotMine) slotMine = slotNext(TRACK.id); const left = slotMine.at - Date.now();
  if (left > 30 * 60000) return ''; if (left > 0) return `RACE IN ${slotTxt(left)}`;
  if (left < -25000) { slotMine = null; flash('NO SCHEDULED RACE', ON.others.size ? 'It could not be started. Start one from the pause menu' : 'Nobody else is here this time', 3.5); return ''; }
  const me = ON.myPeer(), rank = [me, ...ON.others.keys()].sort().indexOf(me); if (ON.others.size && !slotMine.sent && left < -rank * 6000) { slotMine.sent = true; ON.start(slotMine.laps, G.liveBest || null).catch(() => {}); } return 'RACE STARTING';
}
async function renderBoard() {
  const my = ++boardN, el = $('onBoard'); if (!el.dataset.ok) el.textContent = 'Loading…';
  let rows = null, err = '';
  try { await ON.connect(); rows = await ON.board(); } catch (_) { err = 'The lap board could not be reached. Close this and try again in a moment.'; }
  if (my !== boardN) return;
  liveInfo(); rateInfo();
  if (!rows) { el.textContent = err || ''; $('onPost').disabled = true; return; }
  $('onPost').disabled = !ON.uid || ON.canWrite === false || !(G.bestTT && G.bestTT.ghost);
  $('onDel').hidden = !rows.some((r) => r.me);
  const ck = (r) => CHECKED.get(r.id + r.ms), draw = () => {
  rows.sort((a, b) => (ck(a) === 'bad' ? 1 : 0) - (ck(b) === 'bad' ? 1 : 0) || a.ms - b.ms || a.at - b.at);
  const me = rows.findIndex((r) => r.me), list = rows.slice(0, 50).map((r, k) => [r, k]); if (me >= 50) list.push([rows[me], me]);
  el.dataset.ok = '1';
  el.innerHTML = rows.length ? `<table><thead><tr><th>Pos</th><th>Driver</th><th>Car</th><th class="n">Lap</th><th></th></tr></thead><tbody>${list.map(([r, k]) => `<tr class="${r.me ? 'me' : ''}"><td>${ck(r) === 'bad' ? '–' : k + 1}</td><td>${r.me ? 'You' : escT(ON.nameOf(r.id))}${ck(r) === 'ok' ? ' <span class="ckd" title="Checked">✓</span>' : ck(r) === 'bad' ? '<small class="ckb">Does not add up</small>' : ''}${r.sk ? `<small class="ckb">Skill ${r.sk}</small>` : ''}</td><td>${carById(r.car).name}</td><td class="n">${fmt(r.ms / 1000)}</td><td class="n">${r.me || ck(r) === 'bad' ? '' : `<button class="chip" data-gid="${escT(r.id)}">Race ghost</button>`}</td></tr>`).join('')}</tbody></table>` : 'No laps yet at this circuit. Post yours to start the board.';
  }; draw();
  // the quickest laps are checked here, one after another, against their own path and this circuit
  for (const r of rows.slice(0, 12)) {
    if (ck(r)) continue; await new Promise((f) => setTimeout(f, 30)); if (my !== boardN || $('online').hidden) return;
    try { const g = unpackGhost(await ON.ghost(r.id)); CHECKED.set(r.id + r.ms, Math.abs(g.time * 1000 - r.ms) > 2 || lapOk(T, vpOf(carById(r.car)), g.ghost, g.time) ? 'bad' : 'ok'); }
    catch (e) { if (e && e.code) continue; CHECKED.set(r.id + r.ms, 'bad'); }
    if (my === boardN) draw();
  }
}
$('onBoard').onclick = async (e) => {
  const b = e.target.closest('[data-gid]'); if (!b) return; b.disabled = true;
  try { const g = unpackGhost(await ON.ghost(b.dataset.gid)); G.impGhost = g; store.set('ghostImp', g); $('online').hidden = true; begin('tt'); }
  catch (err) { $('onMsg').textContent = err && err.message ? err.message : 'That ghost could not be loaded.'; b.disabled = false; }
};
$('onPost').onclick = () => postLap(false);
$('onDel').onclick = async () => { try { await ON.remove(); $('onMsg').textContent = 'Your lap was removed.'; } catch (_) { $('onMsg').textContent = 'Your lap could not be removed. Try again in a moment.'; } renderBoard(); };
$('onAuto').onchange = (e) => { store.set('onAuto', e.target.checked); };
$('goOnline').onclick = () => { $('online').hidden = false; $('onMsg').textContent = ''; $('onAuto').checked = !!store.get('onAuto', false); $('onTrk').textContent = TRACK.name; liveInfo(); rateInfo(); renderSlots(); renderBoard(); };
$('onDone').onclick = () => { $('online').hidden = true; };
function liveInfo() { $('onLive').disabled = !ON.room; if ($('onSched').firstChild) renderSlots(); $('onLiveTxt').textContent = ON.room ? 'Drive with everyone who has joined at this circuit, set laps, or start a race together. Cars can touch, but only softly, and never someone with a very low safety rating.' : ON.ready ? 'Live sessions need people who are signed in and have this page open; they are not available in this view.' : 'Connecting…'; }
$('onLive').onclick = async () => {
  $('onMsg').textContent = 'Joining…';
  if (!(await ON.join())) { $('onMsg').textContent = 'The live session could not be joined. Try again in a moment.'; return; }
  $('onMsg').textContent = ''; $('online').hidden = true;
  liveSession(null);
};
// one session of a live meeting: r = null is open lapping, otherwise a race { id, laps, slot, n, hold }
function liveSession(r) {
  endDaily(); G.W = null;
  if (!OV.orig) { OV.orig = {}; for (const k of ['laps', 'rivals', 'weather', 'tod', 'pitRule', 'use', 'flags']) OV.orig[k] = S[k]; }
  Object.assign(S, { laps: String(r ? r.laps : 3), rivals: '0', weather: 'dry', tod: 'afternoon', pitRule: '0', use: '1', flags: 'off' });
  for (const o of ON.others.values()) o.mesh = null; // the meshes go with the session's cars
  G.live = r || { id: null }; begin(r ? 'race' : 'tt');
  flash(r ? 'LIVE RACE' : 'LIVE SESSION', r ? `${r.laps} laps · ${r.n} drivers` : 'Your best lap sets your grid place', 2.5);
}
function endLive() {
  if (!G.live) return; G.live = null; ON.leave(); $('liveBoard').hidden = true;
  if (OV.orig) { Object.assign(S, OV.orig); OV.orig = null; }
}
ON.onStart = (r) => { if (G.live && (G.mode !== 'race' || G.state === 'results' || G.finished)) liveSession(r); };
ON.onGone = (o) => { if (o.mesh) { o.mesh.mesh.visible = false; o.mesh.blob.visible = false; } if (G.live) toast(`${ON.nameOf(o.by).toUpperCase()} LEFT`, 'y'); };
ON.onChange = (w) => { if (w === 'lost' && G.live) flash('CONNECTION LOST', 'The live session has ended', 3); };
$('pLive').onclick = async () => { if (!ON.others.size) { flash('NOBODY ELSE HERE YET', 'Ask someone to join at ' + TRACK.name, 2.5); resumeGame(); return; } resumeGame(); try { await ON.start(liveLen(), G.liveBest || null); } catch (_) { flash('RACE NOT STARTED', 'Posting to this session is not allowed, or the connection is down', 3); } };
const LLEN = [3, 5, 10, 15], liveLen = () => { const v = store.get('liveLen', 3); return LLEN.includes(v) ? v : 3; }, lenLabel = () => { $('pLen').textContent = `Race length: ${liveLen()} laps`; $('pLive').textContent = `Start a ${liveLen()}-lap race for everyone`; }; lenLabel();
$('pLen').onclick = () => { store.set('liveLen', LLEN[(LLEN.indexOf(liveLen()) + 1) % LLEN.length]); lenLabel(); };
$('resLive').onclick = () => { audio.resume(); liveSession(null); };
function liveOrder() {
  const L = +S.laps, list = [{ me: true, name: 'You', color: S.color, prog: G.prog, fin: G.finished ? G.finishTime : 0, best: G.mode === 'tt' ? G.liveBest : G.bestLap }];
  for (const o of ON.others.values()) if (G.mode !== 'race' || o.race === G.live.id) list.push({ me: false, name: ON.nameOf(o.by), color: o.color, prog: o.prog, fin: o.fin, best: o.best, sk: o.sk });
  if (G.mode === 'race') list.sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.prog - a.prog));
  else list.sort((a, b) => (a.best || 1e9) - (b.best || 1e9));
  return list;
}
// the other drivers as solid cars. Each phone works out only its own car's half of a contact, softly:
// a late or missing reading, the first seconds of a race and cars that already overlap don't collide
const PROX = new Map();
function liveProx() {
  const out = []; for (const o of ON.others.values()) { const c = PROX.get(o.peer); if (c && c.on) out.push(c); } return out;
}
function liveContacts(dt, racing) {
  const now = performance.now(); let hit = 0;
  for (const o of ON.others.values()) {
    let c = PROX.get(o.peer); if (!c) PROX.set(o.peer, c = { P: player.P, get mass() { return player.mass; }, addDamage() {}, vy: 0, solid: false });
    const gap = Math.hypot(o.x - player.x, o.y - player.y), l = locate(T, o.x, o.y, c.trackI === undefined ? -1 : c.trackI);
    c.trackI = l.i; c.s = l.s; c.d = l.d; c.x = o.x; c.y = o.y; c.h = o.h; c.vx = o.v; c.vy = 0; c.r = o.r; c.pitSide = player.pitSide;
    const fresh = now - o.at < 450, same = !racing || o.race === G.live.id;
    c.on = same && fresh && o.v > 4 && o.sf >= 30 && RT.f >= 30; // (the most careless drivers race as ghosts)
    const may = c.on && G.go && !G.pitSt && player.speed > 4 && !G.finished && (!racing || G.raceTime > 4);
    if (!may) c.solid = false; else if (gap > 5.4) c.solid = true; // solid once seen clear of each other
    if (!c.solid || gap > 6) continue;
    const b = [player.vx, player.vy, player.r, player.x, player.y], dOn = player.damageOn; player.damageOn = false;
    const v = resolveContacts([player, c]); player.damageOn = dOn;
    if (v > 0) {
      const lim = (a, was, m) => was + Math.max(-m, Math.min(m, a - was)); // never more than a firm nudge
      player.vx = lim(player.vx, b[0], 2.5); player.vy = lim(player.vy, b[1], 1.6); player.r = lim(player.r, b[2], 0.35); player.x = lim(player.x, b[3], 0.25); player.y = lim(player.y, b[4], 0.25);
      hit = Math.max(hit, v); if (v > 5 && now - (c.dmgAt || 0) > 700) { c.dmgAt = now; player.addDamage(Math.min(6, v * 0.4)); }
    }
  }
  for (const k of PROX.keys()) if (!ON.others.has(k)) PROX.delete(k);
  if (hit > 1.5) audio.impact(hit); else if (hit > 0.05) audio.rub();
}
let laK = '', laV = '{}', skBefore = 1500; // the paint job travels with the car
const liveArt = () => { const k = artKey(); if (k !== laK) { laK = k; const a = myArt(), q = { l: S.livery, c2: S.color2, a: Object.assign({}, a, { st: a.st.map((s) => Object.assign({}, s, { x: +(+s.x).toFixed(3), y: +(+s.y).toFixed(3), z: +(+s.z).toFixed(3), a: Math.round(s.a) })) }) }; laV = JSON.stringify(q); if (laV.length > 2100) laV = JSON.stringify(Object.assign(q, { a: Object.assign(q.a, { st: [] }) })); } return laV; };
function peerMesh(o) {
  const q = o.art, num = 1 + (o.peer.charCodeAt(0) * 7 + o.peer.charCodeAt(o.peer.length - 1)) % 98; if (!q) return addMesh(o.color, num, '#111', carById(o.car));
  const a = cleanArt(q.a); return addMesh(o.color, a.num, '#111', carById(o.car), { style: LIVERIES.some(([k]) => k === q.l) ? q.l : 'plain', c2: /^#[0-9a-f]{6}$/i.test(q.c2) ? q.c2 : '#f2f2ee', art: a });
}
function liveTick(dt, inp) {
  if (!G.live) return;
  if (G.mode === 'tt' && G.lastLap && G.lastLap !== G.liveLast) { G.liveLast = G.lastLap; if (G.lastValid) G.liveBest = Math.min(G.liveBest || 1e9, G.lastLap); }
  const racing = G.mode === 'race';
  ON.send(dt, { x: player.x, y: player.y, h: player.h, v: player.speed, r: player.r, delta: player.delta || 0, prog: G.prog, acc: player.ax || 0, brake: inp.brake > 0.05, color: S.color, car: S.car, sk: Math.round(RT.s), sf: Math.round(RT.f), art: liveArt(), peers: ON.others.size, best: racing ? G.bestLap : G.liveBest || null, race: racing ? G.live.id : null, fin: racing && G.finished ? G.finishTime : 0, lap: G.lap });
  ON.step(dt); liveContacts(dt, racing);
  for (const o of ON.others.values()) {
    if (!o.mesh || o.meshK !== o.color + o.car + (o.artS || '')) { if (o.mesh) { o.mesh.mesh.visible = o.mesh.blob.visible = false; } o.meshK = o.color + o.car + (o.artS || ''); o.mesh = peerMesh(o); }
    const show = !racing || o.race === G.live.id, px = PROX.get(o.peer), near = !(px && px.solid) && Math.hypot(o.x - player.x, o.y - player.y) < 3.2;
    o.mesh.mesh.visible = show && !near; o.mesh.blob.visible = show && !near; if (!show) continue;
    const rp = roadPose(o.x, o.y, o.h, o.hint); o.hint = rp.i;
    poseMesh(o.mesh, o.x, o.y, o.h, rp.z, { roadPitch: rp.roadPitch, roadRoll: rp.roadRoll, wheelRot: o.wheel, delta: o.delta, brake: o.brake });
  }
  if (frameN % 15 === 0) {
    const el = $('liveBoard'), st = liveOrder(), sl = slotTick(); el.hidden = false;
    el.innerHTML = `<div class="th">${racing ? 'LIVE RACE' : sl ? sl : 'LIVE · ' + st.length + (st.length > 1 ? ' DRIVERS' : ' DRIVER')}</div>` + st.slice(0, 8).map((e, k) => `<div class="tw${e.me ? ' me' : ''}"><b>${k + 1}</b><i style="background:${e.color}"></i><span>${escT(e.name.split(' ')[0].slice(0, 9))}</span><em>${racing ? (e.fin ? 'FIN' : k ? '+' + Math.max(0, st[0].prog - e.prog).toFixed(0) + ' m' : 'Leader') : e.best ? fmt(e.best) : '–'}</em></div>`).join('');
  }
}
function liveResults() {
  { const lo = liveOrder(); PF.race({ id: TRACK.id, p: lo.findIndex((e) => e.me) + 1, n: lo.length, grid: lo.length, clean: !G.knocks && !G.limits, laps: raceLaps(), km: raceLaps() * T.L / 1000, car: S.car, live: lo.length > 1 }); }
  let rated = '', t0 = performance.now(); skBefore = RT.s;
  const draw = () => {
    if (!G.live || G.state !== 'results') return;
    ON.send(1, { x: player.x, y: player.y, h: player.h, v: 0, r: 0, delta: 0, prog: G.prog, color: S.color, car: S.car, sk: Math.round(skBefore), sf: Math.round(RT.f), art: liveArt(), peers: ON.others.size, best: G.bestLap, race: G.live.id, fin: G.finishTime, lap: G.lap });
    const st = liveOrder(), f = st.find((e) => e.fin), p = st.findIndex((e) => e.me) + 1;
    $('resTitle').textContent = p === 1 ? TRACK.win : `FINISHED P${p}`;
    if (!rated && (st.every((e) => e.fin) || performance.now() - t0 > 90000)) rated = rateRace(st); // once everyone is home, or after a minute and a half
    $('resSub').textContent = `Live race · ${S.laps} laps${rated ? ' · ' + rated : ''}${G.penalty ? ` · ${G.penalty} s penalty included` : ''}`;
    $('resTable').innerHTML = `<thead><tr><th>Pos</th><th>Driver</th><th class="n">Time / gap</th><th class="n">Best lap</th></tr></thead><tbody>${st.map((e, k) => `<tr class="${e.me ? 'me' : ''}"><td>${k + 1}</td><td><span class="dot" style="background:${e.color}"></span>${escT(e.name)}</td><td class="n">${!e.fin ? 'On track' : e === f ? fmt(e.fin) : '+' + (e.fin - f.fin).toFixed(3)}</td><td class="n">${fmt(e.best)}</td></tr>`).join('')}</tbody>`;
    setTimeout(draw, 1000);
  };
  draw(); showOnly('results'); audio.suspend();
}

// ---------- ghost codes ----------
// A ghost is the path of a lap (position and heading 10 times a second). The code packs it with
// second-order prediction (what is left is mostly under a decimetre) into variable-length integers,
// plus the lap time and a checksum, in URL-safe base64. Paste a friend's code to race their ghost.
const GHOST_TAG = { monza: 'MZG1', spa: 'SPG1', silverstone: 'SVG1', suzuka: 'SZG1', nurburgring: 'NBG1', imola: 'IMG1', barcelona: 'BCG1', zandvoort: 'ZVG1', bathurst: 'BTG1', lemans: 'LMG1', nordschleife: 'NSG1' }[TRACK.id];
$('ghIn').placeholder = GHOST_TAG + '-…';
function packGhost(b) {
  const out = [];
  const put = (n) => { n = n < 0 ? -2 * n - 1 : 2 * n; while (n >= 128) { out.push((n % 128) | 128); n = Math.floor(n / 128); } out.push(n); };
  const g = b.ghost.filter((_, k) => k % 2 === 0);
  put(1); put(Math.round(b.time * 1000)); put(g.length);
  const q = g.map((p) => [Math.round(p[0] * 10), Math.round(p[1] * 10), Math.round(p[2] * 1000)]);
  for (let k = 0; k < q.length; k++) for (let c = 0; c < 3; c++) {
    const pred = k === 0 ? 0 : k === 1 ? q[0][c] : 2 * q[k - 1][c] - q[k - 2][c];
    put(q[k][c] - pred);
  }
  let sum = 0; for (const x of out) sum = (sum * 31 + x) % 65521;
  put(sum);
  let bin = ''; for (const x of out) bin += String.fromCharCode(x);
  return GHOST_TAG + '-' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unpackGhost(code) {
  const cc = code.replace(/\s+/g, ''), m = new RegExp(GHOST_TAG + '-([A-Za-z0-9_-]+)').exec(cc);
  if (!m) throw new Error(/(MZG1|SPG1|SVG1|SZG1|NBG1|IMG1|BCG1|ZVG1|BTG1|LMG1|NSG1)-/.test(cc) ? 'That ghost was set at another circuit: switch circuits in the menu to race it.' : `That is not a ${TRACK.name} GT3 ghost code.`);
  let bin; try { bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')); } catch (_) { throw new Error('The code is damaged: copy it again.'); }
  const by = Array.from(bin, (ch) => ch.charCodeAt(0));
  let i = 0;
  const get = () => { let n = 0, f = 1, x; do { if (i >= by.length) throw new Error('The code is cut short: copy all of it.'); x = by[i++]; n += (x & 127) * f; f *= 128; } while (x & 128); return n % 2 ? -(n + 1) / 2 : n / 2; };
  const ver = get(); if (ver !== 1) throw new Error(ver > 1 && ver < 9 ? 'This ghost code is from a newer version.' : 'The code is damaged: copy it again.');
  const time = get() / 1000, n = get();
  if (!(time > 60 && time < 900) || n < 200 || n > 9200) throw new Error('The code does not hold a lap.');
  const q = [];
  for (let k = 0; k < n; k++) { const r = []; for (let c = 0; c < 3; c++) { const pred = k === 0 ? 0 : k === 1 ? q[0][c] : 2 * q[k - 1][c] - q[k - 2][c]; r.push(get() + pred); } q.push(r); }
  const end = i; let sum = 0; for (let k = 0; k < end; k++) sum = (sum * 31 + by[k]) % 65521;
  if (get() !== sum) throw new Error('The code is damaged: copy it again.');
  // back to 20 samples a second, and a distance-time trace for the live delta
  const g10 = q.map((p) => [p[0] / 10, p[1] / 10, p[2] / 1000]), ghost = [];
  for (let k = 0; k < g10.length - 1; k++) { const a = g10[k], b = g10[k + 1]; ghost.push(a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]); }
  ghost.push(g10[g10.length - 1]);
  const trace = new Array(Math.ceil(T.L / TRACE) + 2).fill(null);
  let hint = -1, off = 0;
  for (let k = 0; k < ghost.length; k++) {
    const l = locate(T, ghost[k][0], ghost[k][1], hint); hint = l.i;
    if (Math.abs(l.d) > 40) off++;
    const sk = k * 0.05 < 3 && l.s > T.L - 100 ? 0 : l.s, j = Math.floor(sk / TRACE);
    if (trace[j] === null) trace[j] = +(k * 0.05).toFixed(3);
  }
  if (off > ghost.length * 0.05) throw new Error('That ghost does not follow this circuit.');
  for (let k = 1; k < trace.length; k++) if (trace[k] === null) trace[k] = trace[k - 1];
  trace[0] = trace[0] === null ? 0 : trace[0]; trace[trace.length - 1] = time;
  return { time, ghost, trace };
}
G.impGhost = store.get('ghostImp', null); if (G.impGhost && !fitsRoad(G.impGhost.ghost)) G.impGhost = null;
function renderGhost() {
  $('ghMine').textContent = G.bestTT && G.bestTT.ghost ? `Your best lap: ${fmt(G.bestTT.time)}` : 'Set a time-trial lap to get a ghost code.';
  $('ghCopy').disabled = !(G.bestTT && G.bestTT.ghost);
  $('ghActive').textContent = G.impGhost ? `Racing a loaded ghost: ${fmt(G.impGhost.time)}` : 'Time trial races your own best lap.';
  $('ghClear').hidden = !G.impGhost;
}
$('goGhost').onclick = () => { renderGhost(); $('ghOut').hidden = true; $('ghMsg').textContent = ''; $('ghost').hidden = false; };
$('ghDone').onclick = () => { $('ghost').hidden = true; };
$('ghCopy').onclick = () => {
  const code = packGhost(G.bestTT);
  const out = $('ghOut'); out.value = code; out.hidden = false;
  const done = () => { $('ghMsg').textContent = `Copied (${code.length} characters). Paste it in a message to a friend.`; };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, () => { out.select(); $('ghMsg').textContent = 'Select the code above and copy it.'; });
    else { out.select(); $('ghMsg').textContent = 'Select the code above and copy it.'; }
  } catch (_) { out.select(); $('ghMsg').textContent = 'Select the code above and copy it.'; }
};
$('ghLoad').onclick = () => {
  try {
    const g = unpackGhost($('ghIn').value);
    if (!fitsRoad(g.ghost)) throw new Error('That ghost was set on an earlier version of this circuit.');
    G.impGhost = g; store.set('ghostImp', g); $('ghIn').value = '';
    $('ghMsg').textContent = `Loaded a ${fmt(g.time)} lap. Start a time trial to race it.`;
  } catch (e) { $('ghMsg').textContent = e.message; }
  renderGhost();
};
$('ghClear').onclick = () => { G.impGhost = null; store.set('ghostImp', null); $('ghMsg').textContent = 'Back to racing your own best lap.'; renderGhost(); };
$('goDaily').onclick = () => { renderDaily(); $('daily').hidden = false; };
$('dyStart').onclick = () => startDaily();
$('dyClose').onclick = () => { $('daily').hidden = true; };

// ---------- UI wiring ----------
function begin(mode) { audio.start(); goFullscreen(); applySettings(); startSession(mode); } // (full screen first: browsers only allow it right after the tap)
function goFullscreen() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (_) {} // ask the browser not to clear saved progress
  const el = document.documentElement, ask = el.requestFullscreen || el.webkitRequestFullscreen; // (older iPads only know the second name)
  try {
    if (!document.fullscreenElement && !document.webkitFullscreenElement && ask && !standalone() && matchMedia('(pointer:coarse)').matches) {
      Promise.resolve(ask.call(el, { navigationUI: 'hide' })).then(() => { try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (_) {} }).catch(() => {});
    }
  } catch (_) {}
}
$('goRace').onclick = () => { if (!store.get('seen', false) && !store.get('settings', null) && !store.get('guided', false) && !G.bestTT) { openIntro(); return; } G.W = null; begin('race'); };
// first visit: how to steer, how much help, and a coached start
function openIntro() {
  $('introSteer').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === S.steerMode)));
  $('introAid').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === (S.level === 'custom' ? 'novice' : S.level))));
  $('intro').hidden = false;
}
$('introSteer').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.steerMode = b.dataset.v; saveSettings(); applySettings(); openIntro(); };
$('introAid').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.level = b.dataset.v; Object.assign(S, PRESETS[S.level]); saveSettings(); applySettings(); openIntro(); };
const introDone = () => { store.set('seen', true); if (S.level === 'custom') { S.level = 'novice'; Object.assign(S, PRESETS.novice); saveSettings(); applySettings(); } $('intro').hidden = true; };
$('introGuide').onclick = () => { introDone(); startGuide(); };
$('introRace').onclick = () => { introDone(); G.W = null; begin('race'); };
$('introClose').onclick = () => { $('intro').hidden = true; };

$('goCareer').onclick = () => { audio.start(); champKind = 'career'; store.set('champKind', champKind); startWeekend(true); };
$('goChamp').onclick = () => { audio.start(); if (champKind === 'career') { champKind = 'home'; store.set('champKind', champKind); } startWeekend(true); };
$('goTT').onclick = () => { G.W = null; G.guide = null; begin('tt'); };
$('goSettings').onclick = () => { renderSettings(); $('settings').hidden = false; };
let helpTab = '';
function showHelp(t) {
  const ps = [...$('helpScr').querySelectorAll('[data-t]')], all = [...new Set(ps.map((p) => p.dataset.t))], order = [langNow() === 'en' ? '' : 'Short guide', 'This circuit', 'Driving', 'The car', 'Racing', 'Pit stops', 'Weather', 'Career', 'Ghosts', 'Replays', 'Problems', 'Sources'].filter((x) => all.includes(x));
  helpTab = t || (order.includes(helpTab) ? helpTab : order[0]); $('helpTabs').innerHTML = order.map((k) => `<button role="tab" data-tab="${k}" aria-selected="${k === helpTab}">${k}</button>`).join('');
  for (const p of ps) p.hidden = p.dataset.t !== helpTab; $('helpScr').scrollTop = 0; const q = $('helpTabs').querySelector('[aria-selected=true]'); if (q) q.scrollIntoView({ block: 'nearest', inline: 'center' });
}
$('helpTabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) showHelp(b.dataset.tab); };
$('goHelp').onclick = () => { $('help').hidden = false; showHelp(); };
// ---------- moving progress to another browser ----------
const crc = (s) => hashStr(s).toString(36);
function packAll() { const o = {}; for (let k = 0; k < localStorage.length; k++) { const n = localStorage.key(k); if (n.startsWith('monzagt3.')) o[n.slice(9)] = localStorage.getItem(n); } const s = btoa(unescape(encodeURIComponent(JSON.stringify(o)))); return `CGT1-${crc(s)}-${s}`; }
function unpackAll(code) { const m = /CGT1-([0-9a-z]+)-([A-Za-z0-9+/=]+)/.exec(code.replace(/\s+/g, '')); if (!m) throw new Error('That is not a progress code.'); if (crc(m[2]) !== m[1]) throw new Error('The code is incomplete. Copy all of it and try again.'); const o = JSON.parse(decodeURIComponent(escape(atob(m[2])))); for (const k in o) { if (typeof o[k] !== 'string') throw new Error('That is not a progress code.'); JSON.parse(o[k]); } return o; }
let bkData = null;
function openBackup() { $('settings').hidden = true; $('backup').hidden = false; $('bkOut').hidden = true; $('bkIn').value = ''; $('bkMsg').textContent = ''; $('bkYes').hidden = true; bkData = null; }
$('bkDone').onclick = () => { $('backup').hidden = true; $('settings').hidden = false; };
$('bkCopy').onclick = () => { const out = $('bkOut'); out.value = packAll(); out.hidden = false; const by = () => { out.select(); $('bkMsg').textContent = 'Select the code above and copy it.'; }; try { navigator.clipboard.writeText(out.value).then(() => { $('bkMsg').textContent = 'Copied. Paste it somewhere safe.'; }, by); } catch (_) { by(); } };
$('bkLoad').onclick = () => { if (G.state !== 'menu') { $('bkMsg').textContent = 'Go back to the main menu first.'; return; } try { bkData = unpackAll($('bkIn').value); const c = Object.keys(bkData).filter((k) => /best2$/.test(k)).length; $('bkMsg').textContent = `This code has records from ${c} circuit${c === 1 ? '' : 's'}. It replaces everything saved here.`; $('bkYes').hidden = false; } catch (e) { bkData = null; $('bkYes').hidden = true; $('bkMsg').textContent = /JSON|URI|atob/i.test(e.message) ? 'That code is damaged.' : e.message; } };
$('bkYes').onclick = () => { if (!bkData) return; for (let k = localStorage.length - 1; k >= 0; k--) { const n = localStorage.key(k); if (n.startsWith('monzagt3.')) localStorage.removeItem(n); } for (const k in bkData) localStorage.setItem('monzagt3.' + k, bkData[k]); $('backup').hidden = true; let id = TRACK.id; try { id = JSON.parse(bkData.track) || id; } catch (_) {} restart(TRACKS[id] ? id : TRACK.id); };
$('helpDone').onclick = () => { $('help').hidden = true; };
$('setDone').onclick = () => { if (S.quality !== builtQ && G.state === 'menu') { store.set('perf3', null); $('settings').hidden = true; restart(TRACK.id); return; } $('settings').hidden = true; if (G.state === 'paused') $('pause').hidden = false; };
$('pauseBtn').onclick = () => pauseGame();
$('pitBtn').onclick = () => { if ((G.mode === 'race' || G.mode === 'practice' || G.mode === 'quali') && G.go && !G.finished) togglePit(); };
$('camBtn').onclick = () => cycleCam();
$('pResume').onclick = () => resumeGame();
$('pReset').onclick = () => { resetCar(); resumeGame(); };
$('pRestart').onclick = () => { audio.resume(); if (G.guide) { startGuide(); return; } startSession(G.mode); };
$('pSettings').onclick = () => { renderSettings(); $('pause').hidden = true; $('settings').hidden = false; };
$('pQuit').onclick = () => { audio.suspend(); startAttract(); };
$('resMenu').onclick = () => startAttract();
$('resAgain').onclick = () => { audio.resume(); startSession('race'); };
$('resNext').onclick = () => {
  const W = G.W;
  if (W && W.race && !W.C) { G.W = null; startAttract(); return; } // single weekend complete
  if (W && W.C && W.race && !W.C.done) startWeekend(true); else showHub();
};
$('pEnd').onclick = () => { $('pause').hidden = true; G.state = 'race'; if (G.mode === 'quali') { G.finished = true; endSession(); } else endSession(); };
listen($('shUp')).addEventListener('pointerdown', (e) => { e.preventDefault(); if (player) player.shift(1); });
listen($('shDown')).addEventListener('pointerdown', (e) => { e.preventDefault(); if (player) player.shift(-1); });
// touches taken by the phone mid-drive: nobody is steering, so stop the clock (a live race cannot stop for one driver)
input.onCut = () => { disturbed(); if (!G.live && !document.hidden && (G.state === 'race' || G.state === 'countdown')) pauseGame(); };
for (const n of ['pointerdown', 'touchend']) listen(window).addEventListener(n, () => { touched = true; audio.wake(); musicTick(); }, { capture: true, passive: true });
ticker = setInterval(musicTick, 400);
listen(document).addEventListener('visibilitychange', () => audio.hush(document.hidden));
listen(document).addEventListener('visibilitychange', () => { if (document.hidden && (G.state === 'race' || G.state === 'countdown')) pauseGame(); });
listen(document).addEventListener('contextmenu', (e) => e.preventDefault());
if (matchMedia('(pointer:coarse)').matches) $('kbHint').textContent = 'Drag anywhere on the left half to steer. Press a pedal and slide your thumb up for more. Settings has other layouts, automatic throttle and control size. The pause menu has reset and restart.';

// ---------- boot ----------
function boot() {
  drawMenuMap();
  renderDaily();
  resize();
  applySettings();
  startAttract();
  // tilt chosen earlier: pick the readings up again (iOS only gives them after a tap)
  if (S.steerMode === 'tilt') input.enableTilt().then((ok) => {
    if (ok) { if (!S.tiltCal) openTiltCal(); return; }
    listen(window).addEventListener('click', async () => {
      if (await input.enableTilt()) { if (!S.tiltCal) openTiltCal(); }
      else { S.steerMode = 'drag'; saveSettings(); applySettings(); toast('Tilt steering is not available here: using drag'); }
    }, { once: true });
  });
  $('loading').hidden = true;
  window.__booted = true;
  window.__g = { vpOf: (c) => vpOf(carById(c)), packGhost, unpackGhost, com, eng, pauseGame, ON, dyn, frame, GUIDE, input, S, applySettings, calDone, scene, camera, T, renderer, world, G, tick, get player() { return player; }, get ais() { return ais; }, get playerMesh() { return playerMesh; }, get cockpit() { return cockpit; }, audio, fx, RC, get E0() { return E0; }, dailyFor, packGhost, unpackGhost, dayKey,
    TVCAMS, podTest: () => { showOnly('podium'); podium(standings().slice(0, 3)); },
    forceSC: (k = 3) => { const a = ais[k]; retire(a, 'test'); const allC = [player, ...ais.map((x) => x.car)]; RC.deploy(a.ent, { order: standings().map((e) => e.ent), cars: allC }); } };
  { const r = store.get('resume', null); if (r && String(r).startsWith('event:')) { store.set('resume', null); renderEvents(); $('events').hidden = false; const b = $('evList').querySelector(`[data-ev="${String(r).slice(6)}"]`); if (b) b.closest('.row2').scrollIntoView({ block: 'center' }); }
    if (r === 'online') store.set('resume', null);
    if (r === 'series' || r === 'career' || r === 'grand') { store.set('resume', null); champKind = r === 'series' ? 'tour' : r; startWeekend(true); } }
  requestAnimationFrame((t) => { last = t; frame(t); });
}
await setLang(S.lang); // (the chosen language is ready before anything is shown)
boot();

let leaving = false;
function restart(id) {
  if (leaving) return; leaving = true;
  store.set('track', id); try { history.replaceState(null, '', '#' + id); } catch (_) { location.hash = id; }
  $('loading').hidden = false; $('loadTxt').textContent = 'Travelling to ' + TRACKS[id].name + '…'; $('menu').hidden = true;
  setTimeout(() => { // (after the loading screen has been drawn)
    endLive(); audio.suspend(); eng.reset(); dead = true; clearInterval(ticker); clearTimeout(toast.h); life.abort(); window.__booted = false; window.__g = null;
    for (const x of [...onGpu]) { onGpu.delete(x); try { x.dispose(); } catch (_) {} }
    while (scene.children.length) scene.remove(scene.children[0]); scene.environment = null; scene.background = null; if (post && post.dispose) post.dispose(); renderer.setRenderTarget(null); renderer.renderLists.dispose(); renderer.setClearColor(0x101215); renderer.clear();
    start({ renderer, audio, touched }).catch((e) => { console.error(e); location.reload(); });
  }, 60);
}
}
start().catch((e) => { const l = document.getElementById('loadTxt'); if (l && !window.__booted && /^(Loading|Building|Travelling)/.test(l.textContent)) l.textContent = 'Something failed to load: ' + (e.message || 'unknown error'); throw e; });
