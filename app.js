/* Feinor — app logic
   Everything runs in the browser. The video never leaves the device:
   it is read through a local object URL, sampled on a canvas, and dropped when you start over. */
'use strict';

/* ------------------------------------------------------------------ data */

const STYLES = [
  { id:'channel', name:'ستايل القناة', desc:'أسود وأحمر غامق وكريمي وذهبي', sw:['#0B0A0A','#7A1220','#F3E7D3','#D8B451'] },
  { id:'cinematic', name:'سينمائي', desc:'تباين عالي وظلال وحركة بطيئة', sw:['#0E1013','#2B3A47','#C9C2B4','#8FA3B0'] },
  { id:'doc', name:'وثائقي', desc:'واقعي وألوان طبيعية ولقطات أطول', sw:['#2A2622','#6B5B4A','#D9CFC0','#9AA38B'] },
  { id:'reels', name:'ريلز سريع', desc:'قطع كل 1-2 ث وتكست على الشاشة', sw:['#111111','#FF3B30','#FFFFFF','#FFD60A'] },
  { id:'calm', name:'هادئ', desc:'إيقاع بطيء ومساحات فاضية', sw:['#141A18','#3E5C50','#E8E4DC','#B7C4B1'] },
  { id:'commercial', name:'تجاري', desc:'نضيف ومشرق والمنتج في النص', sw:['#F5F2EC','#E4572E','#111111','#2E86AB'] }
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
const SETUP_KEY = 'feinor.setup.v1';
const CAT_AR = {
  transition:'انتقالات', riser:'تصاعد', impact:'ضربات', ambience:'أجواء',
  crowd:'جمهور', tension:'توتر', dark:'أجواء غامقة', clean:'نضيف وهادي',
  weather:'طقس', move:'حركة'
};
const FRAMINGS = ['واسعة','متوسطة','قريبة','تفصيلية'];

/* ------------------------------------------------------------------ helpers */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pad2 = n => String(n).padStart(2, '0');
const tc = s => pad2(Math.floor(s / 60)) + ':' + pad2(Math.floor(s % 60));
const durTxt = s => (s < 10 ? s.toFixed(1) : String(Math.round(s))) + ' ث';
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' ميجا' : Math.round(b / 1024) + ' كيلو';
const byId = (arr, id) => arr.find(x => x.id === id) || arr[0];

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function triggerDownload(href, filename) {
  const a = document.createElement('a');
  a.href = href; a.download = filename; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
}

/* Download a remote file through a blob so the phone saves it instead of opening a tab. */
async function downloadRemote(url, filename) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('http ' + res.status);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    triggerDownload(objUrl, filename);
    setTimeout(() => URL.revokeObjectURL(objUrl), 8000);
    toast('اتحمّل: ' + filename);
  } catch (err) {
    window.open(url, '_blank', 'noopener');
    toast('فتح الملف في تاب جديد، احفظه من هناك');
  }
}

/* ------------------------------------------------------------------ setup */

const DEFAULT_SETUP = { style: 'channel', audience: 'general', length: 'r30', tone: 'hype' };

function loadSetup() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETUP_KEY) || 'null');
    if (raw && raw.style) return Object.assign({}, DEFAULT_SETUP, raw);
  } catch (e) { /* ignore */ }
  return Object.assign({}, DEFAULT_SETUP);
}
function saveSetup() {
  try { localStorage.setItem(SETUP_KEY, JSON.stringify(state.setup)); } catch (e) { /* ignore */ }
}

/* ------------------------------------------------------------------ state */

const state = {
  file: null,
  fileUrl: null,
  duration: 0,
  setup: loadSetup(),
  scenes: [],
  busy: false,
  installEvent: null
};

/* ------------------------------------------------------------------ setup UI */

function chipHtml(item, key) {
  const on = state.setup[key] === item.id;
  const sw = item.sw ? `<span class="sw">${item.sw.map(c => `<i style="background:${c}"></i>`).join('')}</span>` : '';
  const desc = item.desc ? `<small>${item.desc}</small>` : '';
  return `<button class="chip" type="button" data-key="${key}" data-id="${item.id}" aria-pressed="${on}">${sw}<span>${item.name}${desc}</span></button>`;
}

function renderSetup() {
  $('#chips-style').innerHTML = STYLES.map(i => chipHtml(i, 'style')).join('');
  $('#chips-audience').innerHTML = AUDIENCES.map(i => chipHtml(i, 'audience')).join('');
  $('#chips-length').innerHTML = LENGTHS.map(i => chipHtml(i, 'length')).join('');
  $('#chips-tone').innerHTML = TONES.map(i => chipHtml(i, 'tone')).join('');
}

function bindChips() {
  $('#setupSection').addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    state.setup[chip.dataset.key] = chip.dataset.id;
    saveSetup();
    $$(`.chip[data-key="${chip.dataset.key}"]`).forEach(c => c.setAttribute('aria-pressed', c === chip));
    const s = byId(STYLES, state.setup.style);
    document.documentElement.style.setProperty('--accent-style', s.sw[3]);
  });
}

/* ------------------------------------------------------------------ intake */

function bindIntake() {
  const input = $('#fileInput');
  const drop = $('#drop');

  drop.addEventListener('click', () => input.click());
  input.addEventListener('change', () => { if (input.files && input.files[0]) takeFile(input.files[0]); });

  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => {
    e.preventDefault(); drop.classList.add('hot');
  }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => {
    e.preventDefault(); drop.classList.remove('hot');
  }));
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
  state.scenes = [];

  const meta = $('#fileMeta');
  meta.hidden = false;
  meta.innerHTML = `<div><div class="fm-name">${escapeHtml(file.name)}</div>
      <div class="fm-sub">${fmtSize(file.size)} · بيتقرأ من الموبايل بس</div></div>
      <span class="badge">جاهز</span>`;

  $('#scenesSection').hidden = true;
  $('#setupSection').hidden = false;
  $('#startBtn').disabled = false;
  $('#setupSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ------------------------------------------------------------------ analysis */

const AN_W = 64, AN_H = 36;

function seekTo(video, t) {
  return new Promise(resolve => {
    if (Math.abs(video.currentTime - t) < 0.005 && video.readyState >= 2) { resolve(); return; }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      requestAnimationFrame(() => resolve());
    };
    video.addEventListener('seeked', finish, { once: true });
    setTimeout(finish, 6000);
    try { video.currentTime = t; } catch (e) { finish(); }
  });
}

function grayFrom(imgData) {
  const px = imgData.data;
  const g = new Uint8Array(AN_W * AN_H);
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
  let best = { dx: 0, dy: 0, cost: Infinity };
  let raw = 0, rawN = 0;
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
      if (dx === 0 && dy === 0) { raw = cost; rawN = 1; }
      if (cost < best.cost) best = { dx, dy, cost };
    }
  }
  return { shift: best, raw: rawN ? raw : 0 };
}

function paletteFrom(imgData) {
  const px = imgData.data;
  const bins = new Map();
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
  for (let y = 0; y < AN_H - 1; y += 2) {
    for (let x = 0; x < AN_W - 1; x += 2) {
      const i = y * AN_W + x;
      sum += Math.abs(g[i + 1] - g[i]) + Math.abs(g[i + AN_W] - g[i]);
      n++;
    }
  }
  return sum / n;
}

function centerVsBorder(g) {
  let c = 0, cn = 0, b = 0, bn = 0;
  for (let y = 1; y < AN_H - 1; y += 2) {
    for (let x = 1; x < AN_W - 1; x += 2) {
      const i = y * AN_W + x;
      const v = Math.abs(g[i + 1] - g[i]) + Math.abs(g[i + AN_W] - g[i]);
      const inCenter = x > AN_W * 0.3 && x < AN_W * 0.7 && y > AN_H * 0.25 && y < AN_H * 0.75;
      if (inCenter) { c += v; cn++; } else { b += v; bn++; }
    }
  }
  return (c / Math.max(1, cn)) / (b / Math.max(1, bn) + 0.5);
}

function classifyScene(acc) {
  const brightness = acc.bright / acc.n;
  const sat = acc.sat / acc.n;
  const warmth = acc.warmth / acc.n;
  const detail = acc.detail / acc.n;
  const cvb = acc.cvb / acc.n;
  const dur = acc.end - acc.start;

  let framing = 'متوسطة';
  if (cvb > 1.9 && detail > 13) framing = 'قريبة';
  else if (detail < 9) framing = 'واسعة';
  else if (detail > 24) framing = 'تفصيلية';

  let sx = 0, sy = 0, path = 0;
  acc.moves.forEach(m => { sx += m.dx; sy += m.dy; path += Math.hypot(m.dx, m.dy); });
  const mag = Math.hypot(sx, sy);
  let consistency = path > 0.001 ? mag / path : 0;
  let speed = dur > 0 ? mag / dur : 0; // analysis px per second
  let move = 'ثابتة', moveKind = 'static';
  if (detail < 3) { speed = 0; consistency = 1; }
  if (speed > 1.1) {
    if (consistency > 0.5) {
      if (Math.abs(sx) >= Math.abs(sy)) { move = sx > 0 ? 'بان لليمين' : 'بان للشمال'; moveKind = 'pan'; }
      else { move = sy > 0 ? 'تيلت لفوق' : 'تيلت لتحت'; moveKind = 'tilt'; }
    } else { move = 'محمولة باليد'; moveKind = 'handheld'; }
  }

  const light = brightness < 70 ? 'خفيفة/ليلية' : brightness < 140 ? 'متوسطة' : 'ساطعة';
  const color = warmth > 0.05 ? 'دافئة' : warmth < -0.05 ? 'باردة' : 'متوازنة';

  return { framing, move, moveKind, speed, consistency, brightness, sat, warmth, detail, light, color, dur };
}

function describe(s) {
  const bits = [`إضاءة ${s.light}`, `ألوان ${s.color}`];
  if (s.detail > 26) bits.push('تفاصيل كتير في الكادر');
  else if (s.detail < 8) bits.push('كادر فاضي ومساحات');
  if (s.speed > 3) bits.push('حركة سريعة');
  return bits.join(' · ');
}

function pickSounds(scene, index, total) {
  const wanted = [];
  if (index === 0) wanted.push('riser', 'transition');
  if (index === total - 1) wanted.push('impact', 'clean');
  if (scene.speed > 3) wanted.push('transition', 'impact');
  else if (scene.moveKind === 'static') wanted.push('ambience');
  if (scene.brightness < 80) wanted.push('dark', 'tension');
  if (scene.brightness > 150) wanted.push('clean');
  wanted.push(...(TONE_CATS[state.setup.tone] || ['transition']));

  // seeded jitter so a re-render picks the same sounds
  let seed = (index + 1) * 2654435761 % 2147483647;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const scored = SFX_LIBRARY.map(s => {
    const i = wanted.indexOf(s.cat);
    const base = i >= 0 ? (wanted.length - i) * 3 : 0;
    return { s, score: base + rnd() };
  }).sort((a, b) => b.score - a.score);

  const out = [], cats = new Set();
  for (const it of scored) {
    if (out.length >= 3) break;
    if (cats.has(it.s.cat)) continue;
    out.push(it.s); cats.add(it.s.cat);
  }
  for (const it of scored) {
    if (out.length >= 3) break;
    if (!out.includes(it.s)) out.push(it.s);
  }
  return out;
}

function keywordsFor(scene) {
  const k = [];
  k.push(scene.brightness < 80 ? 'night' : scene.brightness > 150 ? 'daylight' : 'moody');
  k.push(scene.warmth > 0.05 ? 'warm' : scene.warmth < -0.05 ? 'cold' : 'neutral');
  k.push(scene.framing === 'واسعة' ? 'landscape' : scene.framing === 'قريبة' ? 'portrait' : 'street');
  return k.join(' ');
}

async function analyse(onProgress) {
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

  const samples = [];   // { t, thumb }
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
    samples.push({ t, thumb });

    let cut = false, raw = 0, resid = 0;
    if (prevGray) {
      const r = bestShift(prevGray, m.g, 4);
      raw = r.raw; resid = r.shift.cost;
      let dx = r.shift.dx, dy = r.shift.dy;
      // if aligning the two frames did not really help, the shift is noise, not motion
      if (resid > raw * 0.92) { dx = 0; dy = 0; }
      cut = (raw > 26 && resid > 17) || resid > 34;
      if (!cut) acc.moves.push({ dx, dy });
    }

    // a real cut starts a new shot, unless the shot is brand new anyway
    if (prevGray && cut && (!acc.fromCut || (t - acc.start) > 0.7)) {
      acc.end = t;
      scenes.push(finalizeScene(acc, samples));
      openScene(t, true);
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
    onProgress((i + 1) / total, t, duration);
  }
  if (acc && acc.n > 0) {
    acc.end = duration;
    scenes.push(finalizeScene(acc, samples));
  }

  // a sub-second sliver between a split and a cut is not a shot: fold it into the shot before it
  const merged = [];
  scenes.forEach(s => {
    const prev = merged[merged.length - 1];
    if (prev && s.dur < 0.9) {
      prev.end = s.end;
      prev.dur = prev.end - prev.start;
      prev.seconds = prev.seconds.concat(s.seconds).slice(0, 14);
      return;
    }
    merged.push(s);
  });
  scenes.length = 0;
  merged.forEach(s => scenes.push(s));

  // hero frame per scene: one crisp seek at the middle of each shot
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
    onProgress(1, s.end, duration, `فريم اللقطة ${i + 1} من ${scenes.length}`);
  }

  // sound picks + links, once, so re-renders stay stable
  scenes.forEach((s, i) => {
    s.index = i;
    s.sounds = pickSounds(s, i, scenes.length);
    s.keywords = keywordsFor(s);
  });

  state.sampleCount = samples.length;
  state.cutDebug = { total, step };
  try { v.removeAttribute('src'); v.load(); } catch (e) { /* ignore */ }

  return scenes;
}

function finalizeScene(acc, samples) {
  const info = classifyScene(acc);
  const inScene = samples.filter(s => s.t >= acc.start - 0.001 && s.t < acc.end + 0.001);
  const perSecond = [];
  let lastSec = -1;
  inScene.forEach(s => {
    const sec = Math.floor(s.t);
    if (sec !== lastSec && perSecond.length < 14) { perSecond.push(s); lastSec = sec; }
  });
  return Object.assign({ start: acc.start, end: acc.end, frame: null, seconds: perSecond }, info);
}

/* ------------------------------------------------------------------ render */

function renderScenes() {
  const scenes = state.scenes;
  const totalDur = scenes.reduce((a, s) => a + s.dur, 0);
  const style = byId(STYLES, state.setup.style);
  const aud = byId(AUDIENCES, state.setup.audience);
  const len = byId(LENGTHS, state.setup.length);
  const tone = byId(TONES, state.setup.tone);

  $('#summary').innerHTML = `
    <div class="top">
      <div>
        <h2>المشهد اتفكّك</h2>
        <p class="sub">${scenes.length} لقطة من فيديو ${durTxt(state.duration)}</p>
      </div>
      <button class="ghost small" id="restartBtn">فيديو تاني</button>
    </div>
    <div class="stats">
      <div class="stat"><b>${scenes.length}</b>لقطة</div>
      <div class="stat"><b>${durTxt(totalDur)}</b>إجمالي</div>
      <div class="stat"><b>${(scenes.length / Math.max(1, totalDur) * 60).toFixed(0)}</b>لقطة/دقيقة</div>
      <div class="stat"><b>${state.sampleCount}</b>فريم اتحلل</div>
    </div>
    <div class="setup-line">الستايل: <b>${style.name}</b> · الجمهور: <b>${aud.name}</b> · الطول: <b>${len.name}</b> · النبرة: <b>${tone.name}</b></div>
    <div class="tools">
      <button class="mini gold" id="csvBtn">تنزيل shot list (CSV)</button>
      <button class="mini" id="framesBtn">تنزيل كل الفريمات</button>
      <button class="mini" id="editSetupBtn">تغيير الإعداد</button>
    </div>`;

  $('#timeline').innerHTML = scenes.map((s, i) => `
    <button class="tl-item" data-jump="${i}" aria-label="لقطة ${i + 1}">
      <img src="${s.frame}" alt="لقطة ${i + 1}">
      <span>${tc(s.start)}</span>
    </button>`).join('');

  $('#sceneList').innerHTML = scenes.map(sceneHtml).join('');
  $('#scenesSection').hidden = false;
}

function sceneHtml(s) {
  const i = s.index;
  const id = 'sc' + i;
  const framingOpts = FRAMINGS.map(f => `<option value="${f}"${f === s.framing ? ' selected' : ''}>${f}</option>`).join('');
  const moves = ['ثابتة','بان لليمين','بان للشمال','تيلت لفوق','تيلت لتحت','محمولة باليد','زوم'];
  const moveOpts = moves.map(m => `<option value="${m}"${m === s.move ? ' selected' : ''}>${m}</option>`).join('');

  const perSecond = s.seconds.map(f =>
    `<img src="${f.thumb}" alt="ثانية ${Math.floor(f.t)}" title="${tc(f.t)}">`
  ).join('');

  const sounds = s.sounds.map(snd => `
    <div class="sfx">
      <button class="play" data-play="${snd.id}" aria-label="تشغيل">▶</button>
      <div class="meta">
        <div class="nm">${snd.ar}</div>
        <div class="src">${snd.dur} ث · ${snd.kb} كيلو · Mixkit</div>
      </div>
      <button class="dl" data-dl-sfx="${snd.id}">تحميل</button>
    </div>`).join('');

  return `
  <article class="scene" id="${id}">
    <div class="scene-head">
      <span class="scene-no">${i + 1}</span>
      <span class="scene-time">${tc(s.start)} → ${tc(s.end)}</span>
      <span class="scene-dur">${durTxt(s.dur)}</span>
    </div>
    <div class="scene-body">
      <div class="frame-wrap">
        <img src="${s.frame}" alt="فريم اللقطة ${i + 1}">
        <span class="tc">${tc(s.start)}</span>
      </div>
      <div>
        <div class="shot-line"><em>${s.framing}</em> · ${s.move} · ${durTxt(s.dur)}</div>
        <div class="desc">${describe(s)}</div>
        <div class="pal">${s.palette ? s.palette.map(c => `<i style="background:${c}" title="${c}"></i>`).join('') : ''}</div>
      </div>
    </div>
    ${perSecond ? `<div class="att"><h4>ثانية بثانية</h4><div class="row scroll">${perSecond}</div></div>` : ''}
    <div class="att">
      <h4>عدّل اللقطة</h4>
      <div class="row">
        <select class="mini" data-edit="framing" data-scene="${i}">${framingOpts}</select>
        <select class="mini" data-edit="move" data-scene="${i}">${moveOpts}</select>
      </div>
    </div>
    <div class="att">
      <h4>الصور</h4>
      <div class="row">
        <button class="mini gold" data-dl-frame="${i}">تحميل الفريم</button>
        <button class="mini" data-dl-palette="${i}">لوحة الألوان</button>
        <a class="mini" href="https://unsplash.com/s/photos/${encodeURIComponent(s.keywords)}" target="_blank" rel="noopener">صور مرجعية ↗</a>
      </div>
    </div>
    <div class="att">
      <h4>مؤثرات صوتية</h4>
      ${sounds}
    </div>
    <div class="att">
      <h4>لينكات</h4>
      <div class="row">
        <a class="mini" href="https://mixkit.co/free-sound-effects/${s.sounds[0].cat}/" target="_blank" rel="noopener">أصوات ${CAT_AR[s.sounds[0].cat] || s.sounds[0].cat} ↗</a>
        <a class="mini" href="https://www.pexels.com/search/videos/${encodeURIComponent(s.keywords)}/" target="_blank" rel="noopener">ب-رول ↗</a>
        <a class="mini" href="https://coverr.co/s?q=${encodeURIComponent(s.keywords)}" target="_blank" rel="noopener">Coverr ↗</a>
      </div>
    </div>
  </article>`;
}

/* ------------------------------------------------------------------ scene interactions */

let audioEl = null, audioBtn = null;

function bindScenes() {
  $('#scenesSection').addEventListener('click', async e => {
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      const card = document.getElementById('sc' + jump.dataset.jump);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const play = e.target.closest('[data-play]');
    if (play) {
      const snd = SFX_LIBRARY.find(s => s.id === play.dataset.play);
      if (!audioEl) { audioEl = new Audio(); audioEl.preload = 'none'; }
      if (audioBtn === play && !audioEl.paused) {
        audioEl.pause(); play.classList.remove('playing'); play.textContent = '▶'; audioBtn = null; return;
      }
      if (audioBtn) { audioBtn.classList.remove('playing'); audioBtn.textContent = '▶'; }
      audioBtn = play;
      audioEl.src = snd.url;
      audioEl.play().then(() => { play.classList.add('playing'); play.textContent = '❚❚'; })
        .catch(() => toast('الصوت مش راضي يشغّل هنا، جرّب تحمّله'));
      audioEl.onended = () => { play.classList.remove('playing'); play.textContent = '▶'; };
      return;
    }
    const dlSfx = e.target.closest('[data-dl-sfx]');
    if (dlSfx) {
      const snd = SFX_LIBRARY.find(s => s.id === dlSfx.dataset.dlSfx);
      await downloadRemote(snd.url, `feinor-sfx-${snd.cat}-${snd.id}.mp3`);
      return;
    }
    const dlFrame = e.target.closest('[data-dl-frame]');
    if (dlFrame) {
      const s = state.scenes[+dlFrame.dataset.dlFrame];
      triggerDownload(s.frame, `feinor-shot-${String(s.index + 1).padStart(2, '0')}.jpg`);
      toast('اتحمّل الفريم');
      return;
    }
    const dlPal = e.target.closest('[data-dl-palette]');
    if (dlPal) {
      const s = state.scenes[+dlPal.dataset.dlPalette];
      downloadPalette(s);
      return;
    }
    if (e.target.id === 'restartBtn') { resetAll(); return; }
    if (e.target.id === 'editSetupBtn') {
      $('#setupSection').hidden = false;
      $('#setupSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (e.target.id === 'csvBtn') { exportCsv(); return; }
    if (e.target.id === 'framesBtn') { downloadAllFrames(); return; }
  });

  $('#scenesSection').addEventListener('change', e => {
    const sel = e.target.closest('[data-edit]');
    if (!sel) return;
    const s = state.scenes[+sel.dataset.scene];
    s[sel.dataset.edit] = sel.value;
    const card = document.getElementById('sc' + s.index);
    const line = card.querySelector('.shot-line');
    line.innerHTML = `<em>${s.framing}</em> · ${s.move} · ${durTxt(s.dur)}`;
    toast('اتحدّثت اللقطة ' + (s.index + 1));
  });
}

function downloadPalette(s) {
  const c = makeCanvas(640, 220);
  const x = c.getContext('2d');
  const cols = (s.palette && s.palette.length ? s.palette : ['#000000']);
  const w = 640 / cols.length;
  cols.forEach((col, i) => {
    x.fillStyle = col; x.fillRect(i * w, 0, w, 160);
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(i * w, 160, w, 60);
    x.fillStyle = '#F3E7D3'; x.font = 'bold 22px sans-serif'; x.textAlign = 'center';
    x.fillText(col.toUpperCase(), i * w + w / 2, 198);
  });
  c.toBlob(b => {
    const u = URL.createObjectURL(b);
    triggerDownload(u, `feinor-palette-${String(s.index + 1).padStart(2, '0')}.png`);
    setTimeout(() => URL.revokeObjectURL(u), 8000);
    toast('اتحمّلت لوحة الألوان');
  }, 'image/png');
}

async function downloadAllFrames() {
  for (const s of state.scenes) {
    triggerDownload(s.frame, `feinor-shot-${String(s.index + 1).padStart(2, '0')}.jpg`);
    await new Promise(r => setTimeout(r, 220));
  }
  toast('نزّل الفريمات — لو المتصفح سأل، اسمح بالتنزيلات المتعددة');
}

function exportCsv() {
  const head = ['رقم', 'من', 'إلى', 'المدة (ث)', 'الإطار', 'حركة الكاميرا', 'الإضاءة', 'الألوان', 'الوصف', 'أصوات مقترحة', 'ألوان اللقطة'];
  const rows = state.scenes.map(s => [
    s.index + 1, tc(s.start), tc(s.end), s.dur.toFixed(1), s.framing, s.move, s.light, s.color,
    describe(s), s.sounds.map(x => x.ar).join(' / '), (s.palette || []).join(' ')
  ]);
  const csv = '\ufeff' + [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const u = URL.createObjectURL(blob);
  triggerDownload(u, 'feinor-shot-list.csv');
  setTimeout(() => URL.revokeObjectURL(u), 8000);
  toast('اتحمّل ملف الـ shot list');
}

function resetAll() {
  if (state.fileUrl) URL.revokeObjectURL(state.fileUrl);
  state.file = null; state.fileUrl = null; state.scenes = []; state.duration = 0;
  $('#fileInput').value = '';
  $('#fileMeta').hidden = true;
  $('#scenesSection').hidden = true;
  $('#setupSection').hidden = true;
  $('#progressSection').hidden = true;
  $('#drop').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ------------------------------------------------------------------ run */

function bindRun() {
  $('#startBtn').addEventListener('click', async () => {
    if (!state.file || state.busy) return;
    state.busy = true;
    $('#startBtn').disabled = true;
    const prog = $('#progressSection');
    prog.hidden = false;
    prog.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const bar = $('#progBar'), txt = $('#progText'), title = $('#progTitle');
    title.textContent = 'بفكّك المشهد…';
    bar.style.width = '0%';
    txt.textContent = 'بقرأ الفيديو من الموبايل';

    try {
      const scenes = await analyse((p, t, dur, note) => {
        bar.style.width = Math.round(p * 100) + '%';
        txt.textContent = note || `بستخرج الفريمات · ${tc(t)} من ${tc(dur)}`;
      });
      state.scenes = scenes;
      renderScenes();
      prog.hidden = true;
      $('#scenesSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast('خلصنا — ' + scenes.length + ' لقطة');
    } catch (err) {
      prog.hidden = true;
      toast(err && err.message ? err.message : 'حصلت مشكلة في التحليل');
    } finally {
      state.busy = false;
      $('#startBtn').disabled = false;
    }
  });
}

/* ------------------------------------------------------------------ install / PWA */

function bindInstall() {
  const btn = $('#installBtn');
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    state.installEvent = e;
    btn.hidden = false;
  });
  btn.addEventListener('click', async () => {
    if (state.installEvent) {
      state.installEvent.prompt();
      const choice = await state.installEvent.userChoice;
      if (choice && choice.outcome === 'accepted') btn.hidden = true;
      state.installEvent = null;
    } else {
      $('#sheet').hidden = false;
    }
  });
  $('#sheetClose').addEventListener('click', () => { $('#sheet').hidden = true; });
  $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') $('#sheet').hidden = true; });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => { /* offline shell is optional */ });
    });
  }
}

/* ------------------------------------------------------------------ boot */

function boot() {
  renderSetup();
  bindChips();
  bindIntake();
  bindRun();
  bindScenes();
  bindInstall();
  const s = byId(STYLES, state.setup.style);
  document.documentElement.style.setProperty('--accent-style', s.sw[3]);
  window.__feinor = { state, analyse };
}

document.addEventListener('DOMContentLoaded', boot);
