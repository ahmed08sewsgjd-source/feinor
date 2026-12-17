/* Feinor — part 2: the editing plan (rules a working editor would use), hook, exports, orchestration. */
'use strict';

/* ------------------------------------------------------------------ sound picks */

function pickSounds(scene, index, total) {
  const wanted = [];
  if (index === 0) wanted.push('riser', 'transition');
  if (index === total - 1) wanted.push('impact', 'clean');
  if (scene.speed > 3) wanted.push('transition', 'impact');
  else if (scene.moveKind === 'static') wanted.push('ambience');
  if (scene.brightness < 80) wanted.push('dark', 'tension');
  if (scene.brightness > 150) wanted.push('clean');
  wanted.push(...(TONE_CATS[state.setup.tone] || ['transition']));

  let seed = ((index + 1) * 2654435761) % 2147483647;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  const scored = SFX_LIBRARY.map(s => {
    const i = wanted.indexOf(s.cat);
    return { s, score: (i >= 0 ? (wanted.length - i) * 3 : 0) + rnd() };
  }).sort((a, b) => b.score - a.score);

  const out = [], cats = new Set();
  for (const it of scored) { if (out.length >= 3) break; if (cats.has(it.s.cat)) continue; out.push(it.s); cats.add(it.s.cat); }
  for (const it of scored) { if (out.length >= 3) break; if (!out.includes(it.s)) out.push(it.s); }
  return out;
}

function nearestBeat(beats, t, window) {
  let best = null, bd = 1e9;
  (beats || []).forEach(b => { const d = Math.abs(b - t); if (d < bd) { bd = d; best = b; } });
  if (best === null || bd > (window || 0.45)) return null;
  return { time: best, diff: best - t };
}

/* ------------------------------------------------------------------ per-shot plan */

const TEXT_IDEAS = {
  hype: ['استنى الآخر', 'شوف ده', '٣ ثواني بس'],
  serious: ['الحقيقة أبسط من كده', 'الرقم بيقول حاجة تانية'],
  sad: ['ما كانش سهل', 'فاضل حاجة واحدة'],
  mystery: ['مش كل حاجة ظاهرة', 'في حاجة ناقصة'],
  fun: ['وبعدين؟', 'مش معقول'],
  sacred: ['اسمع بس', 'سكينة']
};
const CTA = {
  youth: 'تابع لو عايز الجزء اللي بعده',
  family: 'ابعت الفيديو للي يحب يشوفه',
  editors: 'احفظ الفيديو للمرة الجاية',
  clients: 'كلمنا النهاردة',
  general: 'شارك الفيديو لو عجبك'
};
const TIPS = [
  'لو اللقطة بتقول حاجة، سيبها تتنفس ثانية زيادة قبل القطع.',
  'القصّة اللي مش على النبضة بتحس إنها غلط حتى لو الفريم صح.',
  'خفّف الصوت ٣ dB تحت النص عشان الكلام يبان.',
  'الفريم الأول والأخير في اللقطة أهم من اللي في النص.',
  'لما تحط نص، خليه يظهر بعد القصّة بـ٦ فريمات مش معاها.',
  'الحركة في الكادر أحسن من الزوم على الفاضي.'
];

function planScene(scene, index, total, ctx) {
  const { beats, setup, duration } = ctx;
  const out = {};
  const isFirst = index === 0, isLast = index === total - 1;

  /* --- edit instructions --- */
  const ins = [];
  if ((scene.moveKind === 'static' || scene.moveKind === 'subject') && scene.dur >= 2.4) {
    ins.push(`اللقطة ثابتة ${durTxt(scene.dur)}: اقطعها على 2 ث أو حط زوم بطيء بدل ما تسيبها ساكتة.`);
  } else if (scene.speed > 3 || scene.motionEnergy > 9) {
    ins.push('فيها حركة سريعة: اقطع في نص الحركة، وسيب ٦-٨ فريمات بعدها قبل اللقطة اللي بعدها.');
  } else if (scene.moveKind === 'pan' || scene.moveKind === 'tilt') {
    ins.push(`فيها ${scene.move}: خلي القصّة تبدأ مع الحركة وتخلص قبل ما الحركة تقف.`);
  } else {
    ins.push(`لقطة ${durTxt(scene.dur)}: قصّها على 1.5-2 ث لو الإيقاع سريع، أو سيبها كاملة لو بتحكي حاجة.`);
  }
  if (scene.brightness < 70) ins.push('المشهد غامق: ارفع الظلال (Lift) ١٠-١٥% عشان التفاصيل تبان على شاشة الموبايل.');
  if (scene.brightness > 190) ins.push('المشهد فاتح أوي: نزّل الهايلايت ١٠% عشان مش يحرق.');
  if (scene.framing === 'واسعة') ins.push('كادر واسع: استخدمه كـ establish، وقرّب في اللقطة اللي بعده.');
  if (scene.framing === 'قريبة') ins.push('كادر قريب: مناسب للكلام أو الانفعال، متحطش نص كبير فوق الوش.');
  if (isFirst) ins.push('أول لقطة: خليها أقصر من ١.٥ ث، وهي أول حاجة بيشوفها الناس.');
  if (isLast) ins.push('آخر لقطة: سيب مساحة للنص أو اللوجو، ومتقطعش على الصوت.');
  out.instructions = ins.slice(0, 4);

  /* --- on-screen text --- */
  const idea = isLast ? CTA[setup.audience] || CTA.general
    : isFirst ? (TEXT_IDEAS[setup.tone] || TEXT_IDEAS.hype)[0]
    : (TEXT_IDEAS[setup.tone] || TEXT_IDEAS.hype)[(index % 3)];
  out.text = {
    text: idea,
    style: isLast ? 'وسط الشاشة · حجم ٨% من العرض · ذهبي على خلفية سودة شفافة'
      : isFirst ? 'وسط فوق · حجم ٩% · خط عريض · ظهور بـscale من ٩٠% لـ١٠٠%'
      : 'أسفل · حجم ٦.٥% · كريمي · بدون حركة',
    timing: {
      in: +(scene.start + Math.min(0.35, scene.dur * 0.2)).toFixed(2),
      out: +(Math.max(scene.start + 0.8, scene.end - 0.25)).toFixed(2)
    }
  };

  /* --- visual effects --- */
  const vfx = [];
  if (isFirst) vfx.push({ name: 'فلاش أبيض قصير', from: +scene.start.toFixed(2), to: +(scene.start + 0.08).toFixed(2), strength: 'خفيف' });
  if (scene.speed > 3 || scene.motionEnergy > 9) vfx.push({ name: 'سبيد رامب 100→70%', from: +(scene.start + scene.dur * 0.2).toFixed(2), to: +(scene.end - 0.1).toFixed(2), strength: 'متوسط' });
  if ((scene.moveKind === 'static' || scene.moveKind === 'subject') && scene.dur >= 2.4) vfx.push({ name: 'زوم بطيء 100→106%', from: +scene.start.toFixed(2), to: +scene.end.toFixed(2), strength: 'خفيف' });
  if (scene.brightness < 70) vfx.push({ name: 'رفع ظلال +12', from: +scene.start.toFixed(2), to: +scene.end.toFixed(2), strength: 'خفيف' });
  if (scene.moveKind === 'handheld') vfx.push({ name: 'ستابلايز + كروب 5%', from: +scene.start.toFixed(2), to: +scene.end.toFixed(2), strength: 'متوسط' });
  const nb = nearestBeat(beats, scene.end, 0.3);
  if (nb && !isLast) vfx.push({ name: 'شيك/إمباكت على النبضة', from: +nb.time.toFixed(2), to: +(nb.time + 0.15).toFixed(2), strength: 'حسب الستايل' });
  out.vfx = vfx.slice(0, 4);

  /* --- sound effects with timing + volume --- */
  const picks = pickSounds(scene, index, total);
  out.sounds = picks.map((s, k) => {
    let at = scene.start, vol = -18, role = 'تحت اللقطة';
    if (s.cat === 'riser') { at = Math.max(0, scene.end - Math.min(1.5, scene.dur)); vol = -10; role = 'تصعيد قبل القصّة'; }
    else if (s.cat === 'impact' || s.cat === 'transition') { at = scene.start; vol = -9; role = 'على القصّة'; }
    else if (s.cat === 'ambience' || s.cat === 'crowd' || s.cat === 'weather') { at = scene.start; vol = -24; role = 'أرضية صوت'; }
    else if (s.cat === 'clean') { at = +(scene.end - 0.2).toFixed(2); vol = -16; role = 'نهاية اللقطة'; }
    else { at = +(scene.start + scene.dur / 2).toFixed(2); vol = -14; role = 'وسط اللقطة'; }
    return { id: s.id, ar: s.ar, cat: s.cat, url: s.url, dur: s.dur, kb: s.kb, at: +Math.max(0, at).toFixed(2), vol, role };
  });

  /* --- music --- */
  const inBeat = beats && beats.length ? (beats.find(b => b >= scene.start - 0.05) || scene.start) : scene.start;
  const outBeat = beats && beats.length ? ([...beats].reverse().find(b => b <= scene.end + 0.05) || scene.end) : scene.end;
  out.music = {
    in: +Math.max(0, inBeat).toFixed(2),
    out: +Math.min(duration, outBeat).toFixed(2),
    note: isFirst ? 'الموسيقى تدخل مع أول فريم، من غير fade in طويل.' : isLast ? 'اطلع من الموسيقى قبل آخر فريم بنص ثانية.' : 'سيب الموسيقى شغالة، بس نزّلها ٣ dB تحت أي كلام.'
  };

  /* --- pro tip --- */
  out.tip = TIPS[(index * 3 + Math.round(scene.brightness)) % TIPS.length];

  /* --- audio level for this shot --- */
  out.audio = ctx.audioScene ? ctx.audioScene[index] : null;

  return out;
}

/* ------------------------------------------------------------------ hook builder */

function hookOptions(samples, scenes, duration) {
  if (!samples.length) return [];
  const scored = samples.map((s, i) => {
    const prev = samples[i - 1];
    const motion = prev ? Math.abs(s.bright - prev.bright) + 6 * (s.sat - (prev.sat || 0)) : 0;
    return { s, score: s.sat * 120 + Math.abs(s.bright - 128) * 0.25 + Math.abs(motion) * 2 };
  }).sort((a, b) => b.score - a.score);

  const opts = [];
  const top = scored[0];
  if (top) {
    opts.push({
      title: 'أقوى فريم في الفيديو',
      why: `أعلى تشبّع لون وتباين عند ${tc(top.s.t)} — العين بتتعلّق بيه أسرع من أي لقطة تانية.`,
      frames: [top.s.thumb],
      recipe: `افتح بيه كأول فريم، حط <b>${(TEXT_IDEAS[state.setup.tone] || TEXT_IDEAS.hype)[0]}</b> بحجم كبير، واقطع بعد <b>0.8 ث</b> على أول نبضة.`
    });
  }

  // fastest 1 second (3 consecutive samples by motion of brightness)
  let bestWin = null, bestScore = -1;
  for (let i = 0; i + 2 < samples.length; i++) {
    let sc = 0;
    for (let k = i; k < i + 3; k++) sc += Math.abs(samples[k].bright - samples[k - 1 >= 0 ? k - 1 : 0].bright);
    if (sc > bestScore) { bestScore = sc; bestWin = i; }
  }
  if (bestWin !== null && samples[bestWin + 2]) {
    const frames = [samples[bestWin].thumb, samples[bestWin + 1].thumb, samples[bestWin + 2].thumb];
    opts.push({
      title: 'أسرع ٣ ثواني',
      why: `أكبر تغيّر في الصورة عند ${tc(samples[bestWin].t)} — أحسن حتة تعمل بيها مونتاج سريع في الأول.`,
      frames,
      recipe: '٣ قطع في أول ثانية: كل فريم <b>٨-١٢ فريم</b>، وكل قصّة على نبضة، والنص يظهر مع القطع التالت.'
    });
  }

  // light contrast pair
  const sorted = [...samples].sort((a, b) => a.bright - b.bright);
  const dark = sorted[0], light = sorted[sorted.length - 1];
  if (dark && light && Math.abs(light.bright - dark.bright) > 40) {
    opts.push({
      title: 'تباين الضوء',
      why: `فرق كبير بين أغمق فريم عند ${tc(dark.t)} وأنور فريم عند ${tc(light.t)} — يبقى عندك فلاش طبيعي.`,
      frames: [dark.thumb, light.thumb],
      recipe: 'افتح بالغامق <b>٦ فريم</b>، فلاش قصير للأبيض <b>٢ فريم</b>، وبعدها اللقطة الفاتحة على النبضة.'
    });
  }

  // fallback: first frames
  if (opts.length < 3 && scenes.length) {
    const f = scenes.slice(0, 3).map(s => s.seconds[0] && s.seconds[0].thumb).filter(Boolean);
    if (f.length) {
      opts.push({
        title: 'أول ٣ لقطات بالترتيب',
        why: 'مفيش تباين كفاية في الفيديو، فالأضمن تفتح بالترتيب الطبيعي وتكسر الإيقاع بالنص.',
        frames: f,
        recipe: 'سيب أول لقطة <b>1 ث</b>، اقطع على النبضة، وحط النص في التانية.'
      });
    }
  }
  return opts.slice(0, 3);
}

/* ------------------------------------------------------------------ build the whole project */

function buildProject(video, audio, name) {
  const setup = state.setup;
  const scenes = video.scenes;
  const beats = audio && audio.ok ? audio.beats.times : [];
  const ctx = {
    beats, setup, duration: video.duration,
    audioScene: audio && audio.ok ? audio.sceneDb : null
  };

  scenes.forEach((s, i) => {
    s.index = i;
    s.keywords = [s.brightness < 80 ? 'night' : s.brightness > 150 ? 'daylight' : 'moody',
      s.warmth > 0.05 ? 'warm' : s.warmth < -0.05 ? 'cold' : 'neutral',
      s.framing === 'واسعة' ? 'landscape' : s.framing === 'قريبة' ? 'portrait' : 'street'].join(' ');
    Object.assign(s, planScene(s, i, scenes.length, ctx));
    if (audio && audio.ok) {
      const nb = nearestBeat(beats, s.start, 0.35);
      s.beatAligned = nb ? +nb.diff.toFixed(2) : null;
    }
  });

  const cutSuggestions = [];
  scenes.forEach((s, i) => {
    if (i === 0) return;
    const nb = nearestBeat(beats, s.start, 0.45);
    if (nb && Math.abs(nb.diff) > 0.06) {
      cutSuggestions.push({
        scene: i, from: +s.start.toFixed(2), to: +nb.time.toFixed(2),
        diff: +nb.diff.toFixed(2), kind: 'shift',
        text: `قصّة اللقطة ${i + 1} متأخرة ${Math.abs(nb.diff).toFixed(2)} ث عن النبضة — حرّكها لـ ${tcMs(nb.time)}.`
      });
    }
  });
  scenes.forEach((s, i) => {
    const inside = beats.filter(b => b > s.start + 0.6 && b < s.end - 0.4);
    if (inside.length && s.dur > 2.2) {
      cutSuggestions.push({
        scene: i, from: +s.start.toFixed(2), to: +inside[0].toFixed(2), diff: 0, kind: 'split',
        text: `اللقطة ${i + 1} طويلة (${durTxt(s.dur)}) — اقطعها على النبضة عند ${tcMs(inside[0])} وتبقى لقطتين.`
      });
    }
  });

  const deadAir = (audio && audio.ok ? audio.silences : []).map(x => ({
    start: +x.start.toFixed(2), end: +x.end.toFixed(2), dur: +x.dur.toFixed(2)
  }));
  const savedBySilence = deadAir.filter(x => x.dur >= 0.5).reduce((a, b) => a + b.dur, 0);

  return {
    id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: (name || 'مشروع بدون اسم').slice(0, 60),
    createdAt: Date.now(),
    videoName: state.file ? state.file.name : '',
    videoSize: state.file ? state.file.size : 0,
    duration: video.duration, width: video.width, height: video.height, aspect: video.aspectLabel,
    setup: Object.assign({}, setup),
    stats: {
      brightness: +video.brightness.toFixed(0),
      motion: +(scenes.reduce((a, s) => a + (s.motionEnergy || 0), 0) / Math.max(1, scenes.length)).toFixed(1),
      cuts: Math.max(0, scenes.length - 1),
      samples: video.sampleCount,
      audioOk: !!(audio && audio.ok),
      meanDb: audio && audio.ok ? +audio.meanDb.toFixed(1) : null,
      peakDb: audio && audio.ok ? +audio.peakDb.toFixed(1) : null,
      silenceCount: deadAir.length,
      silenceSaved: +savedBySilence.toFixed(1),
      bpm: audio && audio.ok ? audio.beats.bpm : 0,
      beatConfidence: audio && audio.ok ? audio.beats.confidence : 0
    },
    beats: { bpm: audio && audio.ok ? audio.beats.bpm : 0, times: beats, confidence: audio && audio.ok ? audio.beats.confidence : 0 },
    silences: deadAir,
    cutSuggestions,
    hook: hookOptions(video.samples, scenes, video.duration),
    scenes
  };
}

/* ------------------------------------------------------------------ exports */

function projectCsv(project) {
  const head = ['رقم','من','إلى','المدة (ث)','الإطار','حركة الكاميرا','الإضاءة','الألوان','مستوى الصوت dB','تعليمات المونتاج','النص على الشاشة','توقيت النص','مؤثرات بصرية','مؤثرات صوتية','الموسيقى','نصيحة'];
  const rows = project.scenes.map(s => [
    s.index + 1, tc(s.start), tc(s.end), s.dur.toFixed(1), s.framing, s.move, s.light, s.color,
    s.audio ? s.audio.mean.toFixed(0) : '',
    s.instructions.join(' | '),
    s.text.text + ' — ' + s.text.style,
    `${tc(s.text.timing.in)} → ${tc(s.text.timing.out)}`,
    s.vfx.map(v => `${v.name} (${tc(v.from)}-${tc(v.to)}, ${v.strength})`).join(' | '),
    s.sounds.map(x => `${x.ar} @ ${tc(x.at)} · ${x.vol} dB`).join(' | '),
    `${tc(s.music.in)} → ${tc(s.music.out)}`,
    s.tip
  ]);
  return '\ufeff' + [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

function markersCsv(project, fps) {
  const head = ['Marker Name', 'Description', 'In', 'Out', 'Duration', 'Marker Type'];
  const rows = project.scenes.map(s => {
    const desc = `${s.framing} · ${s.move} · ${s.instructions[0] || ''}`.slice(0, 200);
    return [`Shot ${s.index + 1}`, desc, tcFrames(s.start, fps), tcFrames(s.end, fps), tcFrames(Math.max(0, s.dur), fps), 'Comment'];
  });
  return [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

function timecodeTxt(project, fps) {
  const lines = project.scenes.map(s =>
    `${tcFrames(s.start, fps)}  لقطة ${s.index + 1} · ${s.framing} · ${s.move} · ${durTxt(s.dur)}`);
  const cuts = project.cutSuggestions.map(c => `اقتراح: ${c.text}`);
  return ['# Feinor — ' + project.name, `# ${project.duration.toFixed(1)} ث · ${fps} fps`, ...lines, '', ...cuts].join('\n');
}

function projectNameSlug(project) {
  return (project.name || 'feinor').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 30) || 'feinor';
}

async function downloadAllFrames(project) {
  const slug = projectNameSlug(project);
  let n = 0;
  for (const s of project.scenes) {
    triggerDownload(s.frame, `${slug}_shot-${pad2(s.index + 1)}_${tc(s.start).replace(':', '-')}.jpg`);
    n++;
    await new Promise(r => setTimeout(r, 260));
  }
  toast(`نزّل ${n} فريم — لو المتصفح سأل، اسمح بالتنزيلات المتعددة`, 4000);
}

async function downloadAllSounds(project) {
  const slug = projectNameSlug(project);
  const seen = new Set();
  let n = 0, failed = 0;
  for (const s of project.scenes) {
    for (const snd of s.sounds) {
      const key = snd.id + '_' + s.index;
      if (seen.has(key)) continue;
      seen.add(key);
      const ok = await downloadRemote(snd.url, `${slug}_shot-${pad2(s.index + 1)}_${tc(s.start).replace(':', '-')}_sfx-${snd.cat}-${snd.id}.mp3`);
      if (!ok) failed++;
      n++;
      await new Promise(r => setTimeout(r, 260));
    }
  }
  toast(failed ? `نزّل ${n - failed} صوت، ${failed} فتحوا في تاب جديد` : `نزّل ${n} مؤثر صوتي`, 4000);
}

/* ------------------------------------------------------------------ orchestration */

async function analyseAll(onProgress) {
  const video = await analyseVideo(onProgress);
  const audio = await analyseAudio(state.file, video.duration, video.scenes, onProgress);
  onProgress(0.94, 'بكتب خطة المونتاج…');
  const name = ($('#projectName').value || '').trim() || (state.file ? state.file.name : 'مشروع');
  const project = buildProject(video, audio, name);
  state.project = project;
  try { await dbPut(project); } catch (e) { toast('المشروع اتحسب بس مش اتحفظ — مساحة المتصفح ممكن تكون مليانة', 4000); }
  onProgress(1, 'خلصنا');
  return project;
}
