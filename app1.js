/* Feinor — part 1: data, storage, intake, video + audio analysis.
   Everything runs in the browser. The video never leaves the device. */
'use strict';

/* ------------------------------------------------------------------ data */

const STYLES = [
  { id:'channel', name:'ستايل القناة', desc:'أسود وأحمر وذهبي', sw:['#0B0A0A','#7A1220','#F3E7D3','#D8B451'] },
  { id:'cinematic', name:'سينمائي', desc:'تباين عالي وحركة بطيئة', sw:['#0E1013','#2B3A47','#C9C2B4','#8FA3B0'] },
  { id:'doc', name:'وثائقي', desc:'واقعي ولقطات أطول', sw:['#2A2622','#6B5B4A','#D9CFC0','#9AA38B'] },
  { id:'reels', name:'ريلز سريع', desc:'قطع كل 1-2 ث', sw:['#111111','#FF3B30','#FFFFFF','#FFD60A'] },
  { id:'calm', name:'هادئ', desc:'إيقاع بطيء ومساحات', sw:['#141A18','#3E5C50','#E8E4DC','#B7C4B1'] },
  { id:'commercial', name:'تجاري', desc:'مشرق والمنتج في النص', sw:['#F5F2EC','#E4572E','#111111','#2E86AB'] }
];
const AUDIENCES = [
  { id:'youth', name:'شباب' }, { id:'family', name:'عيلة' },
  { id:'editors', name:'مونتيرين' }, { id:'clients', name:'عملاء وشركات' },
  { id:'general', name:'جمهور عام' }
];
const LENGTHS = [
  { id:'r15', name:'ريلز 15-30 ث' }, { id:'r30', name:'30-60 ث' },
  { id:'m3', name:'1-3 دقائق' }, { id:'m10', name:'3-10 دقائق' }
];
const TONES = [
  { id:'serious', name:'جادة' }, { id:'hype', name:'متحمسة' },
  { id:'sad', name:'حزينة' }, { id:'mystery', name:'غامضة' },
  { id:'fun', name:'مرحة' }, { id:'sacred', name:'سكينة' }
];
const TONE_CATS = {
  serious:['tension','impact','riser'],
  hype:['impact','riser','transition'],
  sad:['clean','dark','ambience'],
  mystery:['tension','dark','glitch'],
  fun:['clean','crowd','transition'],
  sacred:['clean','ambience','riser']
};
const CAT_AR = {
  transition:'انتقالات', riser:'تصاعد', impact:'ضربات', ambience:'أجواء',
  crowd:'جمهور', tension:'توتر', dark:'أجواء غامقة', clean:'نضيف وهادي',
  weather:'طقس', move:'حركة'
};
const FRAMINGS = ['واسعة','متوسطة','قريبة','تفصيلية'];
const SETUP_KEY = 'feinor.setup.v1';
const DB_NAME = 'feinor-db', DB_STORE = 'projects';

/* ------------------------------------------------------------------ helpers */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad2 = n => String(n).padStart(2, '0');
const tc = s => pad2(Math.floor(Math.max(0, s) / 60)) + ':' + pad2(Math.floor(Math.max(0, s) % 60));
const tcMs = s => tc(s) + '.' + String(Math.floor((s % 1) * 10));
const tcFrames = (s, fps) => {
  const f = Math.round((s - Math.floor(s)) * fps) % fps;
  return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor(s / 60) % 60) + ':' + pad2(Math.floor(s) % 60) + ':' + pad2(f);
};
const durTxt = s => (s < 10 ? s.toFixed(1) : String(Math.round(s))) + ' ث';
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' ميجا' : Math.round(b / 1024) + ' كيلو';
const byId = (arr, id) => arr.find(x => x.id === id) || arr[0];
const dbTxt = v => (v <= -60 ? 'ساكت' : v.toFixed(0) + ' dB');
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

function toast(msg, ms) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms || 2800);
}
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function triggerDownload(href, filename) {
  const a = document.createElement('a');
  a.href = href; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}
function downloadBlob(blob, filename) {
  const u = URL.createObjectURL(blob);
  triggerDownload(u, filename);
  setTimeout(() => URL.revokeObjectURL(u), 8000);
}
async function downloadRemote(url, filename) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('http ' + res.status);
    downloadBlob(await res.blob(), filename);
    return true;
  } catch (e) {
    window.open(url, '_blank', 'noopener');
    return false;
  }
}

/* ------------------------------------------------------------------ state */

const DEFAULT_SETUP = { style:'channel', audience:'general', length:'r30', tone:'hype' };

function loadSetup() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETUP_KEY) || 'null');
    if (raw && raw.style) return Object.assign({}, DEFAULT_SETUP, raw);
  } catch (e) {}
  return Object.assign({}, DEFAULT_SETUP);
}
function saveSetup() { try { localStorage.setItem(SETUP_KEY, JSON.stringify(state.setup)); } catch (e) {} }

const state = {
  file: null, fileUrl: null, duration: 0,
  setup: loadSetup(),
  project: null,
  projects: [],
  busy: false,
  installEvent: null,
  audioEl: null, audioBtn: null
};

/* ------------------------------------------------------------------ storage (IndexedDB) */

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('no idb')); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbPut(project) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(project);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}
async function dbAll() {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const r = tx.objectStore(DB_STORE).getAll();
      r.onsuccess = () => resolve(r.result || []);
      r.onerror = () => reject(r.error);
    });
  } catch (e) { return []; }
}
async function dbDel(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

/* ------------------------------------------------------------------ intake */

function bindIntake() {
  const input = $('#fileInput');
  const drop = $('#drop');
  input.addEventListener('change', () => { if (input.files && input.files[0]) takeFile(input.files[0]); });
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('hot'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('hot'); }));
  drop.addEventListener('drop', e => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) takeFile(f);
  });
}

async function takeFile(file) {
  if (state.busy) { toast('استنى التحليل يخلص الأول'); return; }
  const okType = /^video\//.test(file.type) || /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(file.name);
  if (!okType) { toast('ده مش فيديو — اختار ملف فيديو'); return; }

  if (state.fileUrl) URL.revokeObjectURL(state.fileUrl);
  state.file = file;
  state.project = null;

  const meta = $('#fileMeta');
  meta.hidden = false;
  meta.innerHTML = `<div><div class="fm-name">${escapeHtml(file.name)}</div>
      <div class="fm-sub">${fmtSize(file.size)} · بيتقرأ من الموبايل بس</div></div>
      <span class="badge">جاهز</span>`;

  if (!$('#projectName').value.trim()) {
    $('#projectName').value = file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60);
  }
  $('#scenesSection').hidden = true;
  $('#projectsSection').hidden = true;
  $('#setupSection').hidden = false;
  $('#startBtn').disabled = false;
  $('#setupSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ------------------------------------------------------------------ video analysis */

const AN_W = 64, AN_H = 36;

function seekTo(video, t) {
  return new Promise(resolve => {
    if (Math.abs(video.currentTime - t) < 0.005 && video.readyState >= 2) { resolve(); return; }
    let done = false;
    const finish = () => { if (done) return; done = true; requestAnimationFrame(() => resolve()); };
    video.addEventListener('seeked', finish, { once: true });
    setTimeout(finish, 6000);
    try { video.currentTime = t; } catch (e) { finish(); }
  });
}

function grayFrom(imgData) {
  const px = imgData.data, g = new Uint8Array(AN_W * AN_H);
  let lum = 0, sat = 0, rSum = 0, bSum = 0;
  for (let p = 0, q = 0; p < g.length; p++, q += 4) {
    const r = px[q], gr = px[q + 1], b = px[q + 2];
    const L = (r * 0.299 + gr * 0.587 + b * 0.114) | 0;
    g[p] = L; lum += L;
    const mx = Math.max(r, gr, b), mn = Math.min(r, gr, b);
    sat += mx ? (mx - mn) / mx : 0;
    rSum += r; bSum += b;
  }
  const n = g.length;
  return { g, brightness: lum / n, sat: sat / n, warmth: (rSum - bSum) / n / 255 };
}

function bestShift(a, b, R) {
  let best = { dx: 0, dy: 0, cost: Infinity }, raw = 0;
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      let sum = 0, n = 0;
      const y0 = Math.max(0, -dy), y1 = AN_H - Math.max(0, dy);
      const x0 = Math.max(0, -dx), x1 = AN_W - Math.max(0, dx);
      for (let y = y0; y < y1; y += 2) {
        const row = y * AN_W, rowB = (y + dy) * AN_W + dx;
        for (let x = x0; x < x1; x += 2) {
          const d = a[row + x] - b[rowB + x];
          sum += d < 0 ? -d : d; n++;
        }
      }
      const cost = sum / n;
      if (dx === 0 && dy === 0) raw = cost;
      if (cost < best.cost) best = { dx, dy, cost };
    }
  }
  return { shift: best, raw };
}

function paletteFrom(imgData) {
  const px = imgData.data, bins = new Map();
  for (let q = 0; q < px.length; q += 4) {
    const key = ((px[q] >> 5) << 6) | ((px[q + 1] >> 5) << 3) | (px[q + 2] >> 5);
    const cur = bins.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    cur.n++; cur.r += px[q]; cur.g += px[q + 1]; cur.b += px[q + 2];
    bins.set(key, cur);
  }
  return Array.from(bins.values()).sort((a, b) => b.n - a.n).slice(0, 4).map(c => {
    const hex = v => clamp(Math.round(v / c.n), 0, 255).toString(16).padStart(2, '0');
    return '#' + hex(c.r) + hex(c.g) + hex(c.b);
  });
}

function detailScore(g) {
  let sum = 0, n = 0;
  for (let y = 0; y < AN_H - 1; y += 2) for (let x = 0; x < AN_W - 1; x += 2) {
    const i = y * AN_W + x;
    sum += Math.abs(g[i + 1] - g[i]) + Math.abs(g[i + AN_W] - g[i]); n++;
  }
  return sum / n;
}

function centerVsBorder(g) {
  let c = 0, cn = 0, b = 0, bn = 0;
  for (let y = 1; y < AN_H - 1; y += 2) for (let x = 1; x < AN_W - 1; x += 2) {
    const i = y * AN_W + x;
    const v = Math.abs(g[i + 1] - g[i]) + Math.abs(g[i + AN_W] - g[i]);
    const inC = x > AN_W * 0.3 && x < AN_W * 0.7 && y > AN_H * 0.25 && y < AN_H * 0.75;
    if (inC) { c += v; cn++; } else { b += v; bn++; }
  }
  return (c / Math.max(1, cn)) / (b / Math.max(1, bn) + 0.5);
}

function classifyScene(acc) {
  const brightness = acc.bright / acc.n, sat = acc.sat / acc.n, warmth = acc.warmth / acc.n;
  const detail = acc.detail / acc.n, cvb = acc.cvb / acc.n, dur = acc.end - acc.start;

  let framing = 'متوسطة';
  if (cvb > 1.9 && detail > 13) framing = 'قريبة';
  else if (detail < 9) framing = 'واسعة';
  else if (detail > 24) framing = 'تفصيلية';

  let sx = 0, sy = 0, path = 0;
  acc.moves.forEach(m => { sx += m.dx; sy += m.dy; path += Math.hypot(m.dx, m.dy); });
  const mag = Math.hypot(sx, sy);
  let consistency = path > 0.001 ? mag / path : 0;
  let speed = dur > 0 ? mag / dur : 0;
  let move = 'ثابتة', moveKind = 'static';
  if (detail < 3) { speed = 0; consistency = 1; }
  if (speed > 1.1) {
    if (consistency > 0.5) {
      if (Math.abs(sx) >= Math.abs(sy)) { move = sx > 0 ? 'بان لليمين' : 'بان للشمال'; moveKind = 'pan'; }
      else { move = sy > 0 ? 'تيلت لفوق' : 'تيلت لتحت'; moveKind = 'tilt'; }
    } else { move = 'محمولة باليد'; moveKind = 'handheld'; }
  }
  const motionEnergy = acc.rawN ? acc.rawSum / acc.rawN : 0;
  if (moveKind === 'static' && motionEnergy > 5) { move = 'ثابتة وحركة في الكادر'; moveKind = 'subject'; }
  const light = brightness < 70 ? 'خفيفة/ليلية' : brightness < 140 ? 'متوسطة' : 'ساطعة';
  const color = warmth > 0.05 ? 'دافئة' : warmth < -0.05 ? 'باردة' : 'متوازنة';
  return { framing, move, moveKind, speed, consistency, motionEnergy, brightness, sat, warmth, detail, light, color, dur };
}

async function analyseVideo(onProgress) {
  const file = state.file;
  const url = URL.createObjectURL(file);
  state.fileUrl = url;

  const v = document.createElement('video');
  v.src = url; v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('playsinline', '');
  await new Promise((res, rej) => {
    v.onloadedmetadata = () => res();
    v.onerror = () => rej(new Error('مقدرتش أقرأ الفيديو ده'));
    setTimeout(() => { if (v.readyState >= 1) res(); }, 8000);
  });
  if (!isFinite(v.duration) || v.duration <= 0) throw new Error('مدة الفيديو غير معروفة');

  const duration = v.duration;
  state.duration = duration;
  const vw = v.videoWidth || 1280, vh = v.videoHeight || 720;

  let step = duration > 420 ? 2.5 : duration > 240 ? 1.5 : duration > 120 ? 1 : duration > 60 ? 0.6 : 0.4;
  const maxSamples = 900;
  if (duration / step > maxSamples) step = duration / maxSamples;

  const total = Math.max(2, Math.ceil(duration / step));
  const anC = makeCanvas(AN_W, AN_H);
  const anX = anC.getContext('2d', { willReadFrequently: true });
  const thW = 200, thH = Math.max(1, Math.round(thW * vh / vw));
  const thC = makeCanvas(thW, thH);
  const thX = thC.getContext('2d');

  const samples = [];
  let prevGray = null;
  const scenes = [];
  let acc = null;
  const MAX_SCENE = 3.2;

  const openScene = (t, fromCut) => {
    acc = { start: t, end: t, n: 0, bright: 0, sat: 0, warmth: 0, detail: 0, cvb: 0, moves: [], samples: [], fromCut: !!fromCut };
  };
  openScene(0, false);

  for (let i = 0; i < total; i++) {
    const t = Math.min(duration - 0.05, i * step);
    await seekTo(v, t);

    anX.drawImage(v, 0, 0, AN_W, AN_H);
    const img = anX.getImageData(0, 0, AN_W, AN_H);
    const m = grayFrom(img);
    thX.drawImage(v, 0, 0, thW, thH);
    const thumb = thC.toDataURL('image/jpeg', 0.55);
    samples.push({ t, thumb, bright: m.brightness, sat: m.sat, gray: m.g });

    let cut = false, raw = 0, resid = 0;
    if (prevGray) {
      const r = bestShift(prevGray, m.g, 4);
      raw = r.raw; resid = r.shift.cost;
      let dx = r.shift.dx, dy = r.shift.dy;
      if (resid > raw * 0.92) { dx = 0; dy = 0; }
      cut = (raw > 26 && resid > 17) || resid > 34;
      if (!cut) { acc.moves.push({ dx, dy }); acc.rawSum = (acc.rawSum || 0) + raw; acc.rawN = (acc.rawN || 0) + 1; }
    }
    if (prevGray && cut && (!acc.fromCut || (t - acc.start) > 0.7)) {
      acc.end = t; scenes.push(finalizeScene(acc, samples)); openScene(t, true);
    }

    acc.n++;
    acc.bright += m.brightness; acc.sat += m.sat; acc.warmth += m.warmth;
    acc.detail += detailScore(m.g); acc.cvb += centerVsBorder(m.g);
    acc.samples.push(t);

    if (t - acc.start >= MAX_SCENE) {
      acc.end = Math.min(duration, t + step);
      scenes.push(finalizeScene(acc, samples));
      openScene(acc.end, false);
    }
    prevGray = m.g;
    onProgress(0.72 * (i + 1) / total, `بستخرج الفريمات · ${tc(t)} من ${tc(duration)}`);
  }
  if (acc && acc.n > 0) { acc.end = duration; scenes.push(finalizeScene(acc, samples)); }

  const merged = [];
  scenes.forEach(s => {
    const prev = merged[merged.length - 1];
    if (prev && s.dur < 0.9) {
      prev.end = s.end; prev.dur = prev.end - prev.start;
      prev.seconds = prev.seconds.concat(s.seconds).slice(0, 14);
      return;
    }
    merged.push(s);
  });
  scenes.length = 0;
  merged.forEach(s => scenes.push(s));

  const heroC = makeCanvas(480, Math.max(1, Math.round(480 * vh / vw)));
  const heroX = heroC.getContext('2d');
  const palC = makeCanvas(48, 27);
  const palX = palC.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    await seekTo(v, Math.min(duration - 0.05, s.start + (s.end - s.start) / 2));
    heroX.drawImage(v, 0, 0, heroC.width, heroC.height);
    s.frame = heroC.toDataURL('image/jpeg', 0.72);
    palX.drawImage(v, 0, 0, 48, 27);
    s.palette = paletteFrom(palX.getImageData(0, 0, 48, 27));
    onProgress(0.72 + 0.16 * (i + 1) / scenes.length, `فريم اللقطة ${i + 1} من ${scenes.length}`);
  }

  const aspect = vw / vh;
  const aspectLabel = Math.abs(aspect - 16 / 9) < 0.06 ? '16:9'
    : Math.abs(aspect - 9 / 16) < 0.06 ? '9:16'
    : Math.abs(aspect - 4 / 5) < 0.05 ? '4:5'
    : Math.abs(aspect - 1) < 0.05 ? '1:1'
    : aspect > 1 ? 'أفقي ' + aspect.toFixed(2) : 'رأسي ' + aspect.toFixed(2);

  try { v.removeAttribute('src'); v.load(); } catch (e) {}

  return {
    scenes, samples, duration, width: vw, height: vh, aspectLabel,
    step, sampleCount: samples.length,
    brightness: samples.reduce((a, s) => a + s.bright, 0) / Math.max(1, samples.length)
  };
}

function finalizeScene(acc, samples) {
  const info = classifyScene(acc);
  const inScene = samples.filter(s => s.t >= acc.start - 0.001 && s.t < acc.end + 0.001);
  const perSecond = [];
  let lastSec = -1;
  inScene.forEach(s => {
    const sec = Math.floor(s.t);
    if (sec !== lastSec && perSecond.length < 14) { perSecond.push({ t: s.t, thumb: s.thumb }); lastSec = sec; }
  });
  return Object.assign({ start: acc.start, end: acc.end, frame: null, seconds: perSecond }, info);
}

/* ------------------------------------------------------------------ audio analysis */

async function analyseAudio(file, duration, scenes, onProgress) {
  onProgress(0.88, 'بفكّ الصوت من الفيديو…');
  let buf = null, ctx = null;
  try {
    const ab = await file.arrayBuffer();
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    buf = await ctx.decodeAudioData(ab);
  } catch (e) {
    if (ctx) { try { ctx.close(); } catch (e2) {} }
    return { ok: false, reason: 'decode' };
  }
  const sr = buf.sampleRate;
  const hop = Math.max(1, Math.round(sr * 0.02)); // 20ms frames
  const nFrames = Math.floor(buf.length / hop);
  const mono = new Float32Array(nFrames);
  const chans = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c));

  const db = new Float32Array(nFrames);
  for (let i = 0; i < nFrames; i++) {
    let sum = 0;
    const off = i * hop;
    for (let j = 0; j < hop; j += 2) {
      let v = 0;
      for (let c = 0; c < chans.length; c++) v += chans[c][off + j] || 0;
      v /= chans.length;
      sum += v * v;
    }
    mono[i] = Math.sqrt(sum / (hop / 2));
    db[i] = 20 * Math.log10(mono[i] + 1e-7);
  }
  try { ctx.close(); } catch (e) {}

  const sorted = Array.from(db).sort((a, b) => a - b);
  const pct = p => sorted[clamp(Math.floor(sorted.length * p), 0, sorted.length - 1)];
  const median = pct(0.5);
  const meanDb = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  const peakDb = sorted[sorted.length - 1];

  // silence / dead air
  const thr = clamp(pct(0.2) + 6, -62, -26);
  const silences = [];
  let runStart = -1;
  for (let i = 0; i < nFrames; i++) {
    const quiet = db[i] < thr;
    if (quiet && runStart < 0) runStart = i;
    if ((!quiet || i === nFrames - 1) && runStart >= 0) {
      const s = runStart * hop / sr, e = i * hop / sr;
      if (e - s >= 0.45) silences.push({ start: s, end: Math.min(e, duration), dur: e - s });
      runStart = -1;
    }
  }

  // beats: onset envelope + autocorrelation
  const onset = new Float32Array(nFrames);
  for (let i = 1; i < nFrames; i++) onset[i] = Math.max(0, db[i] - db[i - 1]);
  for (let i = 0; i < nFrames; i++) mono[i] = onset[i];

  const fps = sr / hop; // frames per second (50)
  let bestLag = 0, bestScore = 0, scores = [];
  for (let bpm = 60; bpm <= 190; bpm += 0.5) {
    const lag = Math.round(fps * 60 / bpm);
    if (lag < 8 || lag > nFrames / 3) continue;
    let s = 0;
    for (let i = lag; i < nFrames; i++) s += onset[i] * onset[i - lag];
    scores.push({ bpm, lag, s });
    if (s > bestScore) { bestScore = s; bestLag = lag; }
  }
  let bpm = 0, confidence = 0, beats = [];
  if (bestLag && bestScore > 0) {
    bpm = fps * 60 / bestLag;
    const avg = scores.reduce((a, b) => a + b.s, 0) / scores.length;
    confidence = avg > 0 ? clamp((bestScore / avg - 1) / 2, 0, 1) : 0;
    let phase = 0, phaseScore = -1;
    for (let o = 0; o < bestLag; o++) {
      let s = 0;
      for (let i = o; i < nFrames; i += bestLag) s += onset[i];
      if (s > phaseScore) { phaseScore = s; phase = o; }
    }
    for (let i = phase; i < nFrames; i += bestLag) {
      const t = i * hop / sr;
      if (t <= duration) beats.push(+t.toFixed(3));
    }
  }

  // loudness per scene
  const sceneDb = scenes.map(s => {
    let sum = 0, n = 0, pk = -99;
    for (let i = Math.floor(s.start * fps); i < Math.min(nFrames, Math.floor(s.end * fps)); i++) {
      sum += db[i]; n++; if (db[i] > pk) pk = db[i];
    }
    return { mean: n ? sum / n : -99, peak: pk };
  });

  return {
    ok: true, meanDb, peakDb, medianDb: median, threshold: thr,
    silences, beats: { bpm: Math.round(bpm), times: beats, confidence: +confidence.toFixed(2) },
    sceneDb, fps
  };
}
