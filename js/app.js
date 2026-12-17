/* Glue: screens, buttons and the hot-seat turn order (two players, one phone).
   Rules come from battle-engine.js, visuals from scene.js. */
{
  const CB = window.CardBattle, CFG = CB.BATTLE_CONFIG, C = window.CREATURES;
  const $ = (id) => document.getElementById(id);
  const scene = window.CardScene($('scene'));
  const NAMES = { dodged: 'Dodged!', countered: 'Countered!', guarded: 'Blocked', guardBroken: 'Guard broken!', counterFailed: 'Counter failed' };
  const PLAYER = { p1: 'Player 1', p2: 'Player 2' }, SHORT = { p1: 'P1', p2: 'P2' };
  const st = { pick: { p1: 0, p2: 1 }, battle: null, busy: false, timer: 0 };
  const UI = window.CardUI;
  const ICONS = { // simple line icons for the "Big icons" button style
    pounce: '<path d="M5 19c3-8 7-12 14-14M9 20c2-5 5-8 10-10M5 14c2-4 4-6 7-8"/>',
    snap: '<path d="M3 9l3 4 3-4 3 4 3-4 3 4 3-4M3 15l3 4 3-4 3 4 3-4 3 4 3-4"/>',
    feint: '<path d="M4 12h3M10 12h3M16 12h4M17 8l4 4-4 4"/>',
    guard: '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/>',
    dodge: '<path d="M4 17c4 0 6-10 12-10M13 4l4 3-4 3M4 21h16"/>',
    counter: '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>'
  };
  const icon = (k) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;

  // ----- tiny sound, starts on first tap -----
  let ac = null;
  function blip(freq, dur, type, vol) {
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'square'; o.frequency.setValueAtTime(freq, ac.currentTime);
      o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * .4), ac.currentTime + dur);
      g.gain.setValueAtTime(vol || .08, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + dur);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
    } catch (e) { /* sound is optional */ }
  }

  // ----- title: each player picks a different card -----
  function renderPicks() {
    ['p1', 'p2'].forEach((side, n) => {
      const row = $('picks' + (n + 1));
      row.innerHTML = `<span>${PLAYER[side]}</span>` + C.map((d, i) =>
        `<button class="pick" data-side="${side}" data-i="${i}" aria-label="${PLAYER[side]}: ${d.name}"><img alt="" src="${scene.cardTexture(d).toDataURL()}"></button>`).join('');
    });
  }
  function syncPicks() {
    document.querySelectorAll('.pick').forEach((b) => {
      const side = b.dataset.side, i = +b.dataset.i, rival = side === 'p1' ? 'p2' : 'p1';
      b.setAttribute('aria-pressed', String(st.pick[side] === i));
      b.disabled = st.pick[rival] === i;
    });
    scene.setCreatures(C[st.pick.p1], C[st.pick.p2]);
  }
  function choose(side, i) {
    const rival = side === 'p1' ? 'p2' : 'p1';
    if (st.pick[rival] === i) return;
    st.pick[side] = i; syncPicks();
  }
  $('title').addEventListener('click', (e) => { const b = e.target.closest('.pick'); if (b && !b.disabled) { blip(660, .08); choose(b.dataset.side, +b.dataset.i); } });
  // AR: photo of the card (works inside Claude) or live camera (needs a page that may use the camera)
  const ARM = window.CardARMode;
  $('photo').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    blip(660, .08); $('title').hidden = true; ARM.photo(f, { scene, onReady: start, onCancel: toTitle });
  });
  $('arCamBtn').onclick = () => { ARM.askMotion(); blip(660, .08); $('title').hidden = true; arFlow = true; syncModelBtn(); ARM.camera({ scene, onReady: start, onCancel: toTitle }); };

  // rules sheet, built from the config so it always matches the engine
  function renderRules() {
    const A = Object.keys(CFG.attacks), D = Object.keys(CFG.defences);
    const cell = (a, d) => { const m = CFG.table[a][d], dmg = Math.round(CFG.attacks[a].power * m);
      if (m === 0) return d === 'counter' ? `<span class="good">0, hits back ${CFG.counterDamage}</span>` : '<span class="good">0</span>';
      return m > 1 ? `<span class="bad">${dmg}</span>` : m < 1 ? `<span class="good">${dmg}</span>` : String(dmg); };
    $('rulesTable').innerHTML = `<thead><tr><th>Attack \\ Defence</th>${D.map((d) => `<th>${CFG.defences[d].name}</th>`).join('')}</tr></thead><tbody>` +
      A.map((a) => `<tr><td>${CFG.attacks[a].name} ${CFG.attacks[a].power}</td>${D.map((d) => `<td>${cell(a, d)}</td>`).join('')}</tr>`).join('') + '</tbody>';
  }
  $('rulesBtn').onclick = () => { $('rules').hidden = false; $('rulesClose').focus(); };
  $('rulesClose').onclick = () => { $('rules').hidden = true; };

  // ----- buttons for both screens -----
  $('atkMoves').innerHTML = Object.entries(CFG.attacks).map(([k, a]) => `<button class="mv" data-k="${k}">${icon(k)}<b>${a.name}</b><span class="pw">Power ${a.power}</span><small>${a.hint}</small></button>`).join('');
  $('defMoves').innerHTML = Object.entries(CFG.defences).map(([k, d]) => `<button class="mv" data-k="${k}">${icon(k)}<b>${d.name}</b><small>${d.hint}</small></button>`).join('');
  $('atkMoves').addEventListener('click', (e) => { const b = e.target.closest('.mv'); if (b) onAttack(b.dataset.k); });
  $('defMoves').addEventListener('click', (e) => { const b = e.target.closest('.mv'); if (b) onDefend(b.dataset.k); });
  function lock(on) { document.querySelectorAll('.mv').forEach((b) => { b.disabled = on; }); }

  // ----- HUD -----
  function hud(hp) {
    const s = st.battle.state; hp = hp || s.hp;
    $('roundTxt').textContent = `Round ${s.round} / ${CFG.rounds}`;
    [1, 2, 3].forEach((n) => $('p' + n).classList.toggle('on', n <= s.round));
    $('meHp').textContent = hp.p1; $('cpuHp').textContent = hp.p2;
    $('meBar').style.width = (hp.p1 / CFG.maxHp * 100) + '%'; $('cpuBar').style.width = (hp.p2 / CFG.maxHp * 100) + '%';
    $('meBar').classList.toggle('low', hp.p1 <= 30); $('cpuBar').classList.toggle('low', hp.p2 <= 30);
    scene.setHP(hp, CFG.maxHp);
    const ph = s.phase === 'defend' ? `${PLAYER[CB.other(s.attacker)]} defends` : s.phase === 'over' ? 'Battle over' : `${PLAYER[s.attacker]} attacks`;
    scene.setInfo(`ROUND ${s.round} / ${CFG.rounds} · ${ph.toUpperCase()}`);
  }
  function banner(txt, sub) {
    const b = $('banner'); $('banTxt').textContent = txt; $('banSub').textContent = sub;
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }
  function reveal(r, timedOut) {
    const el = $('reveal');
    el.innerHTML = `<em>${SHORT[r.attacker]}</em><b>${CFG.attacks[r.attack].name}</b><em>vs</em><em>${SHORT[r.defender]}${timedOut ? ' (time up)' : ''}</em><b>${CFG.defences[r.defence].name}</b>`;
    el.classList.add('show');
  }
  const sheets = (which) => { $('atkSheet').classList.toggle('up', which === 'attack'); $('defSheet').classList.toggle('up', which === 'defend'); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ----- flow -----
  function start() {
    st.battle = CB.createBattle(CFG);
    scene.setCreatures(C[st.pick.p1], C[st.pick.p2]); scene.reset();
    $('meName').textContent = 'P1 · ' + C[st.pick.p1].name; $('cpuName').textContent = C[st.pick.p2].name + ' · P2';
    $('title').hidden = true; $('result').hidden = true; $('curtain').hidden = true; $('hud').hidden = false; $('uiBtn').hidden = false;
    hud(); syncModelBtn();
    // AR: nothing shows until the card is found; then the mat unrolls and both creatures pop out of their cards
    if (scene.inAR) { document.body.dataset.mode = 'intro'; scene.setMode('title'); }
    scene.popIn().then(next);
  }
  function next() {
    const s = st.battle.state;
    $('reveal').classList.remove('show');
    if (s.phase === 'over') return finish();
    showAttack(s);
  }
  // 1. attacker picks in secret
  function showAttack(s) {
    const atk = s.attacker, def = CB.other(atk);
    document.body.dataset.mode = 'attack'; scene.setMode('attack', atk); hud();
    banner(`${PLAYER[atk]} attacks`, `ROUND ${s.round} · ATTACK`); blip(520, .15, 'sawtooth', .05);
    $('atkH').textContent = `${PLAYER[atk]}: pick an attack`;
    $('atkSub').textContent = `${PLAYER[def]}, look away. Your pick stays hidden.`;
    sheets('attack'); lock(false); st.busy = false; applySwap(); syncModelBtn();
  }
  function onAttack(k) {
    if (st.busy || st.battle.state.phase !== 'attack') return; st.busy = true; blip(700, .06);
    const atk = st.battle.state.attacker, def = CB.other(atk);
    st.battle.chooseAttack(k);
    lock(true); sheets(null);
    // 2. cover the screen until the defender holds the phone
    $('curH').textContent = `Pass the phone to ${PLAYER[def]}`;
    $('curP').textContent = `${PLAYER[atk]}, your attack is locked in. ${PLAYER[def]}, tap when you have the phone.`;
    const hold = UI.get('curtain') === 'hold';
    $('curBtn').innerHTML = `<i></i><span>${hold ? `${PLAYER[def]}: hold to reveal` : `I'm ${PLAYER[def]}, ready`}</span>`;
    if (UI.get('curtain') === 'card') $('curImg').src = scene.cardTexture(C[st.pick[def]]).toDataURL();
    $('curtain').hidden = false; $('curBtn').focus();
  }
  function curtainDone() { if ($('curtain').hidden) return; $('curtain').hidden = true; blip(440, .08); showDefend(st.battle.state); }
  { // plain/card: tap; hold: keep pressed for 0.8 s
    const b = $('curBtn'); let ht = 0;
    const cancel = () => { clearTimeout(ht); b.classList.remove('holding'); };
    b.addEventListener('click', () => { if (UI.get('curtain') !== 'hold') curtainDone(); });
    b.addEventListener('pointerdown', () => { if (UI.get('curtain') !== 'hold') return; b.classList.add('holding'); ht = setTimeout(() => { cancel(); curtainDone(); }, 800); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, cancel));
    b.addEventListener('keydown', (e) => { if (UI.get('curtain') === 'hold' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); curtainDone(); } });
  }
  // 3. defender guesses against the clock
  function showDefend(s) {
    const atk = s.attacker, def = CB.other(atk);
    document.body.dataset.mode = 'defend'; scene.setMode('defend', atk); hud();
    banner(`${PLAYER[def]} defends`, `ROUND ${s.round} · DEFEND`); blip(300, .2, 'sawtooth', .05);
    $('defH').textContent = `${PLAYER[def]}: pick a defence`;
    $('tell').textContent = `${PLAYER[atk]}'s ${C[st.pick[atk]].name} is about to strike. Guess the move.`;
    const secs = UI.get('timer') === 'off' ? 0 : +UI.get('timer') || CFG.defendSeconds;
    const t = $('timer'); t.classList.remove('run'); void t.offsetWidth;
    clearTimeout(st.timer);
    if (secs) { t.querySelector('i').style.animationDuration = secs + 's'; t.classList.add('run'); st.timer = setTimeout(() => onDefend(null), secs * 1000); }
    sheets('defend'); lock(false); st.busy = false; applySwap();
  }
  function onDefend(k) {
    if (st.busy || st.battle.state.phase !== 'defend') return; st.busy = true; clearTimeout(st.timer); $('timer').classList.remove('run');
    const r = st.battle.chooseDefence(k);
    reveal(r, !k);
    play(r);
  }
  // 4. both players watch the exchange
  async function play(r) {
    lock(true); sheets(null);
    await scene.exchange(r, NAMES);
    blip(r.damage ? 140 : 900, .18, r.damage ? 'square' : 'triangle', .07);
    hud(r.hp);
    if (r.winner && st.battle.state.endReason === 'ko') {
      if (r.hp.p1 <= 0) await scene.ko('p1');
      if (r.hp.p2 <= 0) await scene.ko('p2');
    }
    await sleep(350); next();
  }
  function finish() {
    const s = st.battle.state; sheets(null); document.body.dataset.mode = 'result'; scene.setMode('result'); st.busy = false; applySwap(); syncModelBtn();
    $('resTitle').textContent = s.winner === 'draw' || !s.winner ? 'Draw' : `${PLAYER[s.winner]} wins!`;
    $('resWhy').textContent = (s.endReason === 'ko' ? 'KO! ' : `After ${CFG.rounds} rounds, `) + `HP ${s.hp.p1} vs ${s.hp.p2}`;
    const word = { dodged: 'dodged', countered: 'countered', guarded: 'blocked', guardBroken: 'guard broken', counterFailed: 'counter failed', hit: 'hit' };
    $('resLog').innerHTML = s.log.map((l) => {
      const txt = `${SHORT[l.attacker]} ${CFG.attacks[l.attack].name}, ${SHORT[l.defender]} ${CFG.defences[l.defence].name}: ${word[l.outcome]}`;
      const n = l.reflect ? `${SHORT[l.attacker]} -${l.reflect}` : l.damage ? `${SHORT[l.defender]} -${l.damage}` : 'No damage';
      return `<tr><td>R${l.round}</td><td>${txt}</td><td class="n">${n}</td></tr>`;
    }).join('');
    $('result').hidden = false; $('againBtn').focus();
    if (s.winner === 'p1' || s.winner === 'p2') scene.win(s.winner);
    blip(s.winner && s.winner !== 'draw' ? 880 : 440, .5, 'triangle', .08);
  }
  $('startBtn').onclick = () => { blip(880, .1); ARM.stop(); scene.setAR(null); start(); };
  $('againBtn').onclick = () => start();
  function toTitle() {
    ARM.stop(); scene.setAR(null); syncPicks(); $('lab').hidden = true; lab.ar = false;
    $('result').hidden = true; $('hud').hidden = true; $('uiBtn').hidden = true; arFlow = false; syncModelBtn(); toast(''); document.body.dataset.mode = 'title'; scene.setMode('title'); scene.reset(); $('title').hidden = false;
  }
  $('swapBtn').onclick = toTitle;

  // ----- 3D model (.glb): load it, keep it on this phone, preview its moves -----
  const CM = window.CardModel;
  const model = { buf: null, name: '', rig: null, idx: -1, facing: 0, busy: false };
  try { model.facing = +localStorage.getItem('cardbattle-model-facing') || 0; } catch (e) { /* storage off */ }
  const store = { // IndexedDB, so a 10 MB model survives a reload
    db: null,
    open() { return this.db || (this.db = new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error('no storage')); const r = indexedDB.open('cardbattle', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); },
    async run(mode, fn) { try { const db = await this.open(); return await new Promise((res) => { const t = db.transaction('files', mode), q = fn(t.objectStore('files')); t.oncomplete = () => res(q && q.result); t.onerror = () => res(null); }); } catch (e) { return null; } },
    put(k, v) { return this.run('readwrite', (o) => o.put(v, k)); }, get(k) { return this.run('readonly', (o) => o.get(k)); }, del(k) { return this.run('readwrite', (o) => o.delete(k)); }
  };
  const note = (t) => { $('modelNote').textContent = t || ''; $('modelNote').hidden = !t; };
  const nice = (file) => /newt/i.test(file) ? 'Moss Newt' : (file.replace(/\.glb$/i, '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 14) || '3D model');
  async function useModel(buf, file, quiet) {
    model.busy = true; note('Loading the 3D model (the 3D library is about 1 MB the first time)…');
    try {
      const rig = await CM.load(buf.slice(0), { points: 2600, facing: model.facing });
      const def = window.creatureFromModel(rig, nice(file));
      model.buf = buf; model.name = file; model.rig = rig;
      if (model.idx < 0) { model.idx = C.length; C.push(def); } else C[model.idx] = def;
      renderPicks(); if (!quiet) syncPicks();
      const r = rig.report;
      note(`${def.name} loaded: ${r.triangles.toLocaleString('en')} triangles, ${r.bones} bones. Moves from the file: ${r.fromFile.join(', ') || 'none'}. Its card is the last one in each row.`);
      return true;
    } catch (e) { note(e && e.message ? e.message : 'The model could not be loaded.'); return false; }
    finally { model.busy = false; }
  }
  $('glbFile2').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f || model.busy) return;
    if (inDuel()) swapInDuel(f); else loadBeforeDuel(f);
  });
  $('glbFile').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f || model.busy) return;
    if (inDuel()) return swapInDuel(f);
    if (!/\.glb$/i.test(f.name)) { note('Pick a .glb file (binary glTF).'); return; }
    const buf = await f.arrayBuffer();
    if (await useModel(buf, f.name)) {
      store.put('model', { buf, name: f.name });
      if (st.pick.p2 !== model.idx) choose('p1', model.idx);
      if (lab.ar && scene.arPose) openViewer(); else openLab();
    }
  });

  // ----- mid-duel: load another .glb and the creature on the card changes, the duel carries on -----
  const inDuel = () => !!st.battle && !$('hud').hidden;
  const toast = (t, ms) => { const el = $('toast'); el.textContent = t; el.hidden = !t; clearTimeout(toast.t); if (t && ms) toast.t = setTimeout(() => { el.hidden = true; }, ms); };
  let pendingSwap = null;
  async function swapInDuel(f) {
    if (!/\.glb$/i.test(f.name)) { toast('Pick a .glb file (binary glTF).', 2500); return; }
    toast('Loading ' + f.name + '…');
    const buf = await f.arrayBuffer();
    if (!(await useModel(buf, f.name, true))) { toast($('modelNote').textContent || 'The model could not be loaded.', 4000); return; }
    store.put('model', { buf, name: f.name });
    const side = st.pick.p2 === model.idx ? 'p2' : 'p1';
    st.pick[side] = model.idx; if (st.pick[side === 'p1' ? 'p2' : 'p1'] === model.idx) st.pick[side === 'p1' ? 'p2' : 'p1'] = side === 'p1' ? 1 : 0;
    pendingSwap = side;
    toast(C[model.idx].name + ' is in. ' + PLAYER[side] + "'s creature changes now; HP and round stay the same.", 3500);
    applySwap(); syncModelBtn();
  }
  function applySwap() { // never in the middle of an attack: the moves hold on to the creature that started them
    if (!pendingSwap || st.busy || document.body.dataset.mode === 'intro') return;
    const side = pendingSwap; pendingSwap = null;
    scene.swapCreature(side, C[st.pick[side]]);
    $('meName').textContent = 'P1 · ' + C[st.pick.p1].name; $('cpuName').textContent = C[st.pick.p2].name + ' · P2';
    hud();
  }
  // before the card lands (camera AR, still looking for the card): the new model is the one that pops up
  async function loadBeforeDuel(f) {
    if (!/\.glb$/i.test(f.name)) { toast('Pick a .glb file (binary glTF).', 2500); return; }
    toast('Loading ' + f.name + '…');
    const buf = await f.arrayBuffer();
    if (!(await useModel(buf, f.name, true))) { toast($('modelNote').textContent || 'The model could not be loaded.', 4000); return; }
    store.put('model', { buf, name: f.name });
    st.pick.p1 = model.idx; if (st.pick.p2 === model.idx) st.pick.p2 = model.idx === 0 ? 1 : 0;
    toast(C[model.idx].name + ' will pop up on your card.', 3000); syncModelBtn();
  }
  // turn a .glb creature 90° if its file faces the wrong way, so the two creatures face each other
  $('duelTurn').onclick = async () => {
    if (!model.buf || model.busy) return;
    const side = st.pick.p1 === model.idx ? 'p1' : st.pick.p2 === model.idx ? 'p2' : null; if (!side) return;
    model.facing = (model.facing + 90) % 360; try { localStorage.setItem('cardbattle-model-facing', model.facing); } catch (e) {}
    toast('Turning ' + C[model.idx].name + '…');
    if (!(await useModel(model.buf, model.name, true))) { toast($('modelNote').textContent || 'The model could not be loaded.', 4000); return; }
    if (inDuel()) { pendingSwap = side; applySwap(); }
    toast('Turned 90°. Tap again until it faces the other creature.', 3000);
  };
  let arFlow = false;
  const syncModelBtn = () => {
    const on = inDuel() || arFlow;
    $('duelTools').hidden = !on;
    $('duelTurn').hidden = !(on && model.idx >= 0 && (st.pick.p1 === model.idx || st.pick.p2 === model.idx));
  };

  const LAB = [['idle', 'Idle'], ['walk', 'Walk'], ['pounce', 'Pounce'], ['snap', 'Snap'], ['feint', 'Feint'], ['guard', 'Guard'], ['dodge', 'Dodge'], ['counter', 'Counter'], ['hit', 'Hit'], ['ko', 'KO'], ['win', 'Win']];
  const lab = { side: 'p1', busy: false, ar: false };
  // AR: the card is found, so the 3D model stands on it and plays its moves there (no battle)
  function openViewer() {
    lab.ar = true; lab.side = 'p1';
    const def = model.idx >= 0 ? C[model.idx] : C[st.pick.p1];
    scene.reset(); scene.setViewer(def); document.body.dataset.mode = 'viewer';
    $('title').hidden = true; $('hud').hidden = true; $('result').hidden = true;
    fillLab(def, `${def.name} is standing on your card. Tap a move to play it there.`);
  }
  function fillLab(def, intro) {
    const rig = model.rig, r = rig && rig.report, onModel = rig && def === C[model.idx];
    $('labH').textContent = lab.ar ? 'On your card' : 'Move lab';
    $('labInfo').textContent = (intro ? intro + ' ' : '') + (onModel
      ? `${r.triangles.toLocaleString('en')} triangles, ${r.bones} bones, clips in the file: ${r.clips.map((c) => `${c.name} (${c.seconds} s)`).join(', ') || 'none'}. Outlined moves come from the file; the rest are added by the game on the bones.`
      : lab.ar ? 'No 3D model loaded yet, so this is a demo creature. Load a .glb to see your model here.'
      : `No 3D model loaded yet, so the moves play on ${def.name}. Load a .glb from the title screen to see it here.`);
    $('labMoves').innerHTML = LAB.map(([k, n]) => {
      const from = onModel && r.fromFile.includes(k);
      return `<button type="button" data-k="${k}" class="${from ? 'file' : ''}" aria-pressed="false">${n}${onModel ? `<small>${from ? 'from file' : 'added'}</small>` : ''}</button>`;
    }).join('');
    $('labTurn').textContent = lab.ar ? 'Turn 45°' : 'Turn model 90°';
    $('labTurn').disabled = !lab.ar && !rig; $('labRemove').hidden = lab.ar; $('labRemove').disabled = !rig;
    $('labLoad').hidden = !lab.ar; $('labNow').textContent = '';
    $('lab').hidden = false; $('labClose').focus();
  }
  function openLab() {
    lab.ar = false; ARM.stop(); scene.setAR(null); $('title').hidden = true;
    if (model.idx >= 0 && st.pick.p1 !== model.idx && st.pick.p2 !== model.idx) choose('p1', model.idx);
    syncPicks(); scene.reset(); scene.setMode('title'); document.body.dataset.mode = 'lab';
    lab.side = model.idx >= 0 && st.pick.p2 === model.idx ? 'p2' : 'p1';
    const def = C[st.pick[lab.side]];
    fillLab(def, model.rig && def === C[model.idx] ? `${def.name}:` : '');
  }
  $('labOpen').onclick = () => { blip(660, .08); openLab(); };
  $('labMoves').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b || lab.busy) return;
    lab.busy = true; b.setAttribute('aria-pressed', 'true'); $('labNow').textContent = 'Playing: ' + b.firstChild.textContent;
    try { await scene.demo(lab.side, b.dataset.k); } finally { b.setAttribute('aria-pressed', 'false'); lab.busy = false; $('labNow').textContent = ''; }
  });
  $('labTurn').onclick = async () => {
    if (lab.ar) { scene.turnViewer(45); return; }
    if (!model.buf || model.busy) return;
    model.facing = (model.facing + 90) % 360; try { localStorage.setItem('cardbattle-model-facing', model.facing); } catch (e) {}
    if (await useModel(model.buf, model.name)) openLab();
  };
  $('labRemove').onclick = () => {
    if (model.idx < 0) return;
    C.splice(model.idx, 1); model.idx = -1; model.rig = null; model.buf = null; store.del('model'); note('');
    st.pick = { p1: 0, p2: 1 }; renderPicks(); syncPicks(); openLab();
  };
  $('labClose').onclick = () => { $('lab').hidden = true; lab.ar = false; toTitle(); };

  // ----- boot -----
  function boot(saved) {
    const ok = (i) => Number.isInteger(i) && C[i];
    const p = saved && saved.pick;
    if (p && ok(p.p1) && ok(p.p2) && p.p1 !== p.p2) st.pick = { p1: p.p1, p2: p.p2 };
    renderPicks(); renderRules(); syncPicks();
    UI.boot();
    UI.onChange((p) => {
      scene.setOptions({ glow: p.look === 'glow', hpTags: p.hud === 'float', segBar: p.bar === 'segments', arLayout: p.arLayout, ko: p.ko });
    });
    store.get('model').then((m) => { if (m && m.buf) useModel(m.buf, m.name || 'model.glb'); });
    $('uiOpen').onclick = () => UI.open(); $('uiBtn').onclick = () => UI.open();
    window.claude?.hot?.snapshot?.(() => ({ pick: st.pick }));
    window.CardDemo = { st, start, scene, model, useModel, openLab, openViewer }; // handy for testing
  }
  window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
}
