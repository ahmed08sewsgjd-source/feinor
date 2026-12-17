/* Feinor — part 3: screens, scene cards, projects, exports, boot. */
'use strict';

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
  });
}

/* ------------------------------------------------------------------ summary */

function renderSummary(p) {
  const style = byId(STYLES, p.setup.style), aud = byId(AUDIENCES, p.setup.audience);
  const len = byId(LENGTHS, p.setup.length), tone = byId(TONES, p.setup.tone);
  const st = p.stats;
  const pills = [
    `<span class="pill">الدقة <b>${p.width}×${p.height}</b></span>`,
    `<span class="pill">النسبة <b>${p.aspect}</b></span>`,
    `<span class="pill">${st.audioOk ? `متوسط الصوت <b>${dbTxt(st.meanDb)}</b>` : 'الصوت <b>مش متاح</b>'}</span>`,
    `<span class="pill">سكتات <b>${st.silenceCount}</b>${st.silenceSaved ? ` (توفر <b>${st.silenceSaved} ث</b>)` : ''}</span>`,
    `<span class="pill">فريمات محللة <b>${st.samples}</b></span>`
  ].join('');

  $('#summary').innerHTML = `
    <div class="top">
      <div>
        <h2>${escapeHtml(p.name)}</h2>
        <p class="sub">${p.scenes.length} لقطة · ${durTxt(p.duration)} · ${st.cuts} قصّة</p>
      </div>
      <button class="ghost small" id="newProjectBtn" type="button">مشروع جديد</button>
    </div>
    <div class="stats">
      <div class="stat"><b>${p.scenes.length}</b><span>لقطة</span></div>
      <div class="stat"><b>${st.bpm || '—'}</b><span>نبضة/دقيقة</span></div>
      <div class="stat"><b>${st.cuts}</b><span>قصّة مكتشفة</span></div>
      <div class="stat"><b>${st.brightness}</b><span>متوسط الإضاءة</span></div>
      <div class="stat"><b>${st.motion}</b><span>مؤشر الحركة</span></div>
      <div class="stat"><b>${p.beats.times.length}</b><span>نبضة متكتشة</span></div>
    </div>
    <div class="meta-row">${pills}</div>
    <div class="setup-line">الستايل: <b>${style.name}</b> · الجمهور: <b>${aud.name}</b> · الطول: <b>${len.name}</b> · النبرة: <b>${tone.name}</b></div>`;
}

/* ------------------------------------------------------------------ hook */

function renderHook(p) {
  if (!p.hook || !p.hook.length) { $('#hookSection').innerHTML = ''; return; }
  $('#hookSection').innerHTML = `
    <div class="hook">
      <div class="card" style="padding:16px 16px 6px">
        <h2>هوك أول ٣ ثواني</h2>
        <p class="sub">٣ اختيارات مبنية على الفريمات الحقيقية اللي في الفيديو، مش على كلام عام.</p>
      </div>
      ${p.hook.map((h, i) => `
        <div class="hook-card">
          <div class="hk-top"><span class="hk-no">${i + 1}</span><div><h3>${h.title}</h3><div class="why">${h.why}</div></div></div>
          <div class="hook-frames">${h.frames.map(f => `<img src="${f}" alt="فريم">`).join('')}</div>
          <div class="recipe">${h.recipe}</div>
        </div>`).join('')}
    </div>`;
}

/* ------------------------------------------------------------------ beats + silences */

function renderBeats(p) {
  const el = $('#beatSection');
  if (!p.stats.audioOk) {
    el.innerHTML = `<h2>النبضات والسكتات</h2><p class="sub">مقدرتش أفك صوت الفيديو ده (صيغة مش مدعومة في المتصفح، أو ملف كبير أوي). التحليل البصري شغال عادي.</p>`;
    return;
  }
  const total = p.duration || 1;
  const beatMarks = p.beats.times.map(b => `<i class="${b % 1 < 0.02 ? 'strong' : ''}" style="inset-inline-start:${(b / total * 100).toFixed(2)}%"></i>`).join('');
  const cutMarks = p.scenes.slice(1).map(s => `<i class="cutline" style="inset-inline-start:${(s.start / total * 100).toFixed(2)}%"></i>`).join('');
  const conf = Math.round((p.beats.confidence || 0) * 100);
  const sug = p.cutSuggestions.length
    ? p.cutSuggestions.map(c => `<div class="sil"><span class="t">${tc(c.from)}</span><span>${c.text}</span></div>`).join('')
    : `<p class="sub">كل القصّات قريبة من النبضة، مفيش اقتراحات.</p>`;
  const sil = p.silences.length
    ? p.silences.map(s => `<div class="sil"><span class="t">${tc(s.start)} → ${tc(s.end)}</span><span>سكتة ${s.dur.toFixed(1)} ث</span><span class="save">لو قصتها توفر ${s.dur.toFixed(1)} ث</span></div>`).join('')
    : `<p class="sub">مفيش سكتات أطول من نص ثانية.</p>`;

  el.innerHTML = `
    <h2>النبضات والسكتات</h2>
    <p class="sub">${p.beats.bpm ? `${p.beats.bpm} نبضة/دقيقة · ثقة ${conf}%` : 'مفيش إيقاع واضح في الصوت'} · ${p.silences.length} سكتة</p>
    <div class="beat-strip">${beatMarks}${cutMarks}</div>
    <div class="beat-legend">
      <span><i style="background:var(--gold)"></i>نبضة</span>
      <span><i style="background:var(--red-2)"></i>قصّة</span>
    </div>
    <h3 style="margin-top:16px;font-size:14px;color:var(--gold-2)">قصّات مقترحة على النبضة</h3>
    <div style="margin-top:8px">${sug}</div>
    <h3 style="margin-top:16px;font-size:14px;color:var(--gold-2)">سكتات وأجزاء ميتة</h3>
    <div style="margin-top:8px">${sil}</div>`;
}

/* ------------------------------------------------------------------ scene cards */

function sceneHtml(s, p) {
  const i = s.index;
  const framingOpts = FRAMINGS.map(f => `<option value="${f}"${f === s.framing ? ' selected' : ''}>${f}</option>`).join('');
  const moves = ['ثابتة','بان لليمين','بان للشمال','تيلت لفوق','تيلت لتحت','محمولة باليد','زوم'];
  const moveOpts = moves.map(m => `<option value="${m}"${m === s.move ? ' selected' : ''}>${m}</option>`).join('');
  const perSecond = s.seconds.map(f => `<img src="${f.thumb}" alt="ثانية ${Math.floor(f.t)}" title="${tc(f.t)}">`).join('');

  const sounds = s.sounds.map(snd => `
    <div class="sfx">
      <button class="play" data-play="${snd.id}" aria-label="تشغيل">▶</button>
      <div class="meta">
        <div class="nm">${snd.ar}</div>
        <div class="src">${snd.role} · ${tc(snd.at)} · ${snd.vol} dB · ${snd.dur} ث</div>
      </div>
      <button class="dl" data-dl-sfx="${snd.id}" data-at="${snd.at}">تحميل</button>
    </div>`).join('');

  const vfx = s.vfx.length
    ? s.vfx.map(v => `<li>${v.name} · <span class="t">${tcMs(v.from)} → ${tcMs(v.to)}</span> · <span class="v">${v.strength}</span></li>`).join('')
    : '<li>مفيش مؤثر بصري محتاج يتضاف هنا.</li>';

  return `
  <article class="scene" id="sc${i}">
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
        <div class="desc">إضاءة ${s.light} · ألوان ${s.color}${s.audio ? ` · صوت ${dbTxt(s.audio.mean)}` : ''}${s.beatAligned !== null && s.beatAligned !== undefined ? ` · على النبضة` : ''}</div>
        <div class="pal">${(s.palette || []).map(c => `<i style="background:${c}" title="${c}"></i>`).join('')}</div>
      </div>
    </div>

    ${perSecond ? `<div class="att"><h4>ثانية بثانية</h4><div class="row scroll">${perSecond}</div></div>` : ''}

    <div class="att">
      <div class="plan">
        <div class="plan-row"><div class="plan-key">المونتاج</div><div class="plan-val"><ul>${s.instructions.map(x => `<li>${x}</li>`).join('')}</ul></div></div>
        <div class="plan-row"><div class="plan-key">النص</div><div class="plan-val">«${s.text.text}»<br><span class="v">${s.text.style}</span><br>يظهر <span class="t">${tcMs(s.text.timing.in)}</span> ويختفي <span class="t">${tcMs(s.text.timing.out)}</span></div></div>
        <div class="plan-row"><div class="plan-key">بصري</div><div class="plan-val"><ul>${vfx}</ul></div></div>
        <div class="plan-row"><div class="plan-key">الموسيقى</div><div class="plan-val"><span class="t">${tcMs(s.music.in)} → ${tcMs(s.music.out)}</span><br><span class="v">${s.music.note}</span></div></div>
        <div class="plan-row tip"><div class="plan-key">نصيحة</div><div class="plan-val">${s.tip}</div></div>
      </div>
    </div>

    <div class="att no-print">
      <h4>عدّل اللقطة</h4>
      <div class="row">
        <select class="mini" data-edit="framing" data-scene="${i}">${framingOpts}</select>
        <select class="mini" data-edit="move" data-scene="${i}">${moveOpts}</select>
      </div>
    </div>

    <div class="att no-print">
      <h4>الصور</h4>
      <div class="row">
        <button class="mini gold" data-dl-frame="${i}">تحميل الفريم</button>
        <button class="mini" data-dl-palette="${i}">لوحة الألوان</button>
        <a class="mini" href="https://unsplash.com/s/photos/${encodeURIComponent(s.keywords)}" target="_blank" rel="noopener">صور مرجعية ↗</a>
      </div>
    </div>

    <div class="att">
      <h4>مؤثرات صوتية بالتوقيت</h4>
      ${sounds}
    </div>

    <div class="att no-print">
      <h4>لينكات</h4>
      <div class="row">
        <a class="mini" href="https://mixkit.co/free-sound-effects/${s.sounds[0].cat}/" target="_blank" rel="noopener">أصوات ${CAT_AR[s.sounds[0].cat] || s.sounds[0].cat} ↗</a>
        <a class="mini" href="https://www.pexels.com/search/videos/${encodeURIComponent(s.keywords)}/" target="_blank" rel="noopener">ب-رول ↗</a>
        <a class="mini" href="https://coverr.co/s?q=${encodeURIComponent(s.keywords)}" target="_blank" rel="noopener">Coverr ↗</a>
      </div>
    </div>
  </article>`;
}

function renderScenes(p) {
  $('#timeline').innerHTML = p.scenes.map((s, i) => `
    <button class="tl-item" data-jump="${i}" aria-label="لقطة ${i + 1}">
      <img src="${s.frame}" alt="لقطة ${i + 1}"><span>${tc(s.start)}</span>
    </button>`).join('');
  $('#sceneList').innerHTML = p.scenes.map(s => sceneHtml(s, p)).join('');
}

function renderExport(p) {
  $('#exportBar').innerHTML = `
    <h2>تصدير الخطة</h2>
    <p class="sub">ملف PDF للطباعة أو المشاركة، CSV، ماركرات لأي برنامج مونتاج، وتحميل كل الملحقات.</p>
    <div class="grid">
      <button class="mini gold" id="pdfBtn">PDF / طباعة</button>
      <button class="mini gold" id="csvBtn">الخطة CSV</button>
      <button class="mini" id="markersBtn">ماركرات Premiere</button>
      <button class="mini" id="tcBtn">توقيتات للنسخ</button>
      <button class="mini" id="framesBtn">كل الفريمات</button>
      <button class="mini" id="soundsBtn">كل الأصوات</button>
    </div>
    <div class="fps">
      <span>معدل الفريمات للماركرات</span>
      <select class="mini" id="fpsSel">
        <option value="25" selected>25</option><option value="24">24</option><option value="30">30</option><option value="60">60</option>
      </select>
    </div>`;
}

function renderProject(p) {
  state.project = p;
  renderSummary(p);
  renderHook(p);
  renderBeats(p);
  renderScenes(p);
  renderExport(p);
  $('#heroSection').hidden = true;
  $('#setupSection').hidden = true;
  $('#progressSection').hidden = true;
  $('#projectsSection').hidden = true;
  $('#scenesSection').hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ------------------------------------------------------------------ scene interactions */

function bindScenes() {
  const root = document.body;

  root.addEventListener('click', async e => {
    const jump = e.target.closest('[data-jump]');
    if (jump) { const c = document.getElementById('sc' + jump.dataset.jump); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }

    const play = e.target.closest('[data-play]');
    if (play) {
      const p = state.project; let snd = null;
      p.scenes.some(s => { snd = s.sounds.find(x => x.id === play.dataset.play); return !!snd; });
      if (!snd) return;
      if (!state.audioEl) { state.audioEl = new Audio(); state.audioEl.preload = 'none'; }
      if (state.audioBtn === play && !state.audioEl.paused) {
        state.audioEl.pause(); play.classList.remove('playing'); play.textContent = '▶'; state.audioBtn = null; return;
      }
      if (state.audioBtn) { state.audioBtn.classList.remove('playing'); state.audioBtn.textContent = '▶'; }
      state.audioBtn = play;
      state.audioEl.src = snd.url;
      state.audioEl.play().then(() => { play.classList.add('playing'); play.textContent = '❚❚'; })
        .catch(() => toast('الصوت مش راضي يشغّل هنا، جرّب تحمّله'));
      state.audioEl.onended = () => { play.classList.remove('playing'); play.textContent = '▶'; };
      return;
    }

    const dlSfx = e.target.closest('[data-dl-sfx]');
    if (dlSfx) {
      const p = state.project; let snd = null;
      p.scenes.some(s => { snd = s.sounds.find(x => x.id === dlSfx.dataset.dlSfx); return !!snd; });
      if (snd) await downloadRemote(snd.url, `${projectNameSlug(p)}_${tc(snd.at).replace(':', '-')}_sfx-${snd.cat}-${snd.id}.mp3`);
      return;
    }

    const dlFrame = e.target.closest('[data-dl-frame]');
    if (dlFrame) {
      const s = state.project.scenes[+dlFrame.dataset.dlFrame];
      triggerDownload(s.frame, `${projectNameSlug(state.project)}_shot-${pad2(s.index + 1)}_${tc(s.start).replace(':', '-')}.jpg`);
      toast('اتحمّل الفريم');
      return;
    }
    const dlPal = e.target.closest('[data-dl-palette]');
    if (dlPal) { downloadPalette(state.project.scenes[+dlPal.dataset.dlPalette]); return; }

    switch (e.target.id) {
      case 'newProjectBtn': resetAll(); return;
      case 'pdfBtn': window.print(); return;
      case 'csvBtn': downloadBlob(new Blob([projectCsv(state.project)], { type: 'text/csv;charset=utf-8' }), projectNameSlug(state.project) + '-plan.csv'); toast('اتحمّلت الخطة CSV'); return;
      case 'markersBtn': {
        const fps = +(($('#fpsSel') || {}).value || 25);
        downloadBlob(new Blob([markersCsv(state.project, fps)], { type: 'text/csv;charset=utf-8' }), projectNameSlug(state.project) + '-markers.csv');
        toast('ماركرات جاهزة للاستيراد'); return;
      }
      case 'tcBtn': {
        const fps = +(($('#fpsSel') || {}).value || 25);
        downloadBlob(new Blob([timecodeTxt(state.project, fps)], { type: 'text/plain;charset=utf-8' }), projectNameSlug(state.project) + '-timecodes.txt');
        toast('ملف التوقيتات اتحمّل'); return;
      }
      case 'framesBtn': downloadAllFrames(state.project); return;
      case 'soundsBtn': downloadAllSounds(state.project); return;
      case 'projectsBtn': showProjects(); return;
      case 'closeProjects': $('#projectsSection').hidden = true; if (state.project) $('#scenesSection').hidden = false; else $('#heroSection').hidden = false; return;
    }

    const openProj = e.target.closest('[data-open]');
    if (openProj) { const p = state.projects.find(x => x.id === openProj.dataset.open); if (p) renderProject(p); return; }
    const delProj = e.target.closest('[data-del]');
    if (delProj) {
      const id = delProj.dataset.del;
      await dbDel(id);
      state.projects = state.projects.filter(x => x.id !== id);
      renderProjectsList();
      toast('اتمسح');
      return;
    }
  });

  document.body.addEventListener('change', e => {
    const sel = e.target.closest('[data-edit]');
    if (!sel) return;
    const s = state.project.scenes[+sel.dataset.scene];
    s[sel.dataset.edit] = sel.value;
    const card = document.getElementById('sc' + s.index);
    card.querySelector('.shot-line').innerHTML = `<em>${s.framing}</em> · ${s.move} · ${durTxt(s.dur)}`;
    dbPut(state.project).catch(() => {});
    toast('اتحدّثت اللقطة ' + (s.index + 1));
  });
}

function downloadPalette(s) {
  const c = makeCanvas(640, 220), x = c.getContext('2d');
  const cols = (s.palette && s.palette.length ? s.palette : ['#000000']);
  const w = 640 / cols.length;
  cols.forEach((col, i) => {
    x.fillStyle = col; x.fillRect(i * w, 0, w, 160);
    x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(i * w, 160, w, 60);
    x.fillStyle = '#F3E7D3'; x.font = 'bold 22px sans-serif'; x.textAlign = 'center';
    x.fillText(col.toUpperCase(), i * w + w / 2, 198);
  });
  c.toBlob(b => { downloadBlob(b, `${projectNameSlug(state.project)}_palette-${pad2(s.index + 1)}.png`); toast('اتحمّلت لوحة الألوان'); }, 'image/png');
}

/* ------------------------------------------------------------------ projects */

function renderProjectsList() {
  const list = $('#projectList');
  if (!state.projects.length) {
    list.innerHTML = `<div class="card"><p class="sub">مفيش مشاريع محفوظة لسه. اعمل أول مشروع من فوق.</p></div>`;
    return;
  }
  list.innerHTML = state.projects
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(p => `
      <div class="proj-card">
        <img class="proj-thumb" src="${(p.scenes[0] || {}).frame || ''}" alt="">
        <div class="proj-meta">
          <b>${escapeHtml(p.name)}</b>
          <span>${durTxt(p.duration)} · ${p.scenes.length} لقطة · ${new Date(p.createdAt).toLocaleDateString('ar-EG')}</span>
        </div>
        <div class="proj-actions">
          <button class="mini gold" data-open="${p.id}">افتح</button>
          <button class="mini" data-del="${p.id}">امسح</button>
        </div>
      </div>`).join('');
}

async function showProjects() {
  state.projects = await dbAll();
  renderProjectsList();
  $('#heroSection').hidden = true;
  $('#scenesSection').hidden = true;
  $('#projectsSection').hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ------------------------------------------------------------------ run + reset */

function bindRun() {
  $('#startBtn').addEventListener('click', async () => {
    if (!state.file || state.busy) return;
    state.busy = true;
    $('#startBtn').disabled = true;
    const prog = $('#progressSection');
    prog.hidden = false;
    prog.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const bar = $('#progBar'), txt = $('#progText');
    $('#progTitle').textContent = 'بحلّل المشهد…';
    bar.style.width = '0%';
    txt.textContent = 'بقرأ الفيديو من الموبايل';

    try {
      const project = await analyseAll((p, note) => {
        bar.style.width = Math.round(clamp(p, 0, 1) * 100) + '%';
        if (note) txt.textContent = note;
      });
      renderProject(project);
      toast(`خلصنا — ${project.scenes.length} لقطة وخطة كاملة`, 3500);
    } catch (err) {
      prog.hidden = true;
      toast((err && err.message) || 'حصلت مشكلة في التحليل', 4000);
    } finally {
      state.busy = false;
      $('#startBtn').disabled = false;
    }
  });
}

function resetAll() {
  if (state.fileUrl) URL.revokeObjectURL(state.fileUrl);
  state.file = null; state.fileUrl = null; state.project = null; state.duration = 0;
  $('#fileInput').value = '';
  $('#fileMeta').hidden = true;
  $('#scenesSection').hidden = true;
  $('#setupSection').hidden = true;
  $('#progressSection').hidden = true;
  $('#projectsSection').hidden = true;
  $('#heroSection').hidden = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ------------------------------------------------------------------ install */

function bindInstall() {
  const btn = $('#installBtn');
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); state.installEvent = e; });
  btn.addEventListener('click', async () => {
    if (state.installEvent) {
      state.installEvent.prompt();
      const choice = await state.installEvent.userChoice;
      state.installEvent = null;
      if (choice && choice.outcome === 'accepted') toast('اتثبّت على الشاشة');
    } else { $('#sheet').hidden = false; }
  });
  $('#sheetClose').addEventListener('click', () => { $('#sheet').hidden = true; });
  $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') $('#sheet').hidden = true; });
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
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
  window.__feinor = { state, analyseAll };
}

document.addEventListener('DOMContentLoaded', boot);
