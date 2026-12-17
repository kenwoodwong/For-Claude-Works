/* Fake "cards on the table" AR scene: perspective table, two cards, point-cloud creatures.
 * Visual only. It never decides damage: app.js passes it the engine's result object.
 * AR: setAR() puts a camera frame or photo behind the scene, and setARPose() gives the real card's pose
 * (from ar-tracker.js). World units: the real card is 1 unit wide, centred on the origin, y up from the table. */
(function (root) {
  'use strict';
  var TAU = Math.PI * 2;
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function back(t) { var c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  function elastic(t) { return t === 0 || t === 1 ? t : Math.pow(2, -9 * t) * Math.sin((t * 10 - .75) * TAU / 3) + 1; }
  function mul3(a, b) { var r = []; for (var i = 0; i < 3; i++) { r.push([]); for (var j = 0; j < 3; j++) r[i].push(a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j]); } return r; }
  function hexA(hex, a) { var n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }

  var CAMS = {
    title:  { pos: [0, 2.3, 4.8],    tgt: [0, 0.35, -0.1] },
    attack: { pos: [-0.4, 1.9, 4.2], tgt: [0.1, 0.4, -0.35] },
    defend: { pos: [0.4, 2.1, 4.5], tgt: [0.05, 0.45, -0.45] },
    result: { pos: [0, 2.6, 5.4],    tgt: [0, 0.35, -0.1] }
  };
  var SLOT_TABLE = { p1: [-0.52, 0, 0.7], p2: [0.56, 0, -0.85] };
  // AR layouts around the real card (1 unit wide): beside it, both on it, or past its two short ends
  var AR_LAYOUTS = {
    // the whole duel on the table: P1 pops out of the real card, P2 on a hologram card across a holo play mat
    field:  { p1: [0, 0, 0], p2: [0, 0, -2.6], size: 0.72, card: 1.14, realP1: true, mat: true },
    beside: { p1: [-0.95, 0, 0.35], p2: [0.95, 0, -0.35], size: 0.7, card: 0.75 },
    on:     { p1: [-0.2, 0, 0.42],  p2: [0.2, 0, -0.42],  size: 0.5, card: 0 },
    ends:   { p1: [-0.3, 0, 1.3],   p2: [0.3, 0, -1.3],   size: 0.7, card: 0.75 }
  };
  var SLOT = SLOT_TABLE, SIZE = 0.95, CARD_SCALE = 1, FIELD = false, REAL_P1 = false;
  var CARD_W = 0.44, CARD_D = 0.6;

  function makeCardTexture(def, image) {
    var cv = document.createElement('canvas'); cv.width = 300; cv.height = 420;
    var c = cv.getContext('2d');
    c.fillStyle = '#10151d'; c.beginPath(); c.roundRect(0, 0, 300, 420, 22); c.fill();
    c.strokeStyle = def.color; c.lineWidth = 6; c.beginPath(); c.roundRect(8, 8, 284, 404, 16); c.stroke();
    var g = c.createRadialGradient(150, 190, 10, 150, 190, 150);
    g.addColorStop(0, hexA(def.color, .55)); g.addColorStop(1, '#0d1219');
    c.fillStyle = g; c.beginPath(); c.roundRect(28, 70, 244, 236, 10); c.fill();
    c.drawImage(image, 50, 80, 200, 200);
    c.fillStyle = '#f2f5f8'; c.font = '700 34px "Chakra Petch",sans-serif'; c.fillText(def.name, 30, 52);
    c.fillStyle = def.color; c.beginPath(); c.roundRect(196, 324, 76, 30, 15); c.fill();
    c.fillStyle = '#0d1219'; c.font = '700 18px "Chakra Petch",sans-serif'; c.textAlign = 'center'; c.fillText(def.tag.toUpperCase(), 234, 345);
    c.textAlign = 'left'; c.fillStyle = '#9fb0c2'; c.font = '600 20px "Chakra Petch",sans-serif'; c.fillText(def.type, 30, 344);
    c.fillStyle = '#f2f5f8'; c.font = '700 30px "Chakra Petch",sans-serif'; c.fillText('HP 100', 30, 386);
    return cv;
  }

  function Scene(canvas) {
    var ctx = canvas.getContext('2d'), W = 0, H = 0, dpr = 1, F = 1, CX = 0, CY = 0;
    var camPos = CAMS.title.pos.slice(), camTgt = CAMS.title.tgt.slice(), mode = 'title', cam = 'title', attackerSide = null;
    var basis = {}, bg = null, tweens = [], sparks = [], texts = [], shake = 0, now = 0, ghost = false;
    var mons = {}, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var ar = null; // { src, srcW, srcH, cardW, cardH, fitCard, pose, vis, view:{s,ox,oy} }
    var opt = { glow: true, hpTags: false, segBar: false, arLayout: 'field', ko: 'topple' }, hp = { p1: 100, p2: 100 }, maxHp = 100;
    var viewer = null; // { def, turn }: one creature standing on the real card, no battle around it
    var pop = { want: null, t0: 0, mat: 1 }, info = ''; // AR entrance: the mat draws in, then each creature pops out of its card
    function applyLayout() {
      FIELD = REAL_P1 = false;
      if (viewer) { SLOT = { p1: [0, 0, 0.05], p2: [0, 0, 0] }; SIZE = 0.62; CARD_SCALE = 0; return; }
      if (ar) { var L = AR_LAYOUTS[opt.arLayout] || AR_LAYOUTS.field; SLOT = { p1: L.p1, p2: L.p2 }; SIZE = L.size; CARD_SCALE = L.card; FIELD = !!L.mat; REAL_P1 = !!L.realP1; }
      else { SLOT = SLOT_TABLE; SIZE = 0.95; CARD_SCALE = 1; }
      ['p1', 'p2'].forEach(function (sd) { if (mons[sd]) mons[sd] = makeMon(sd, mons[sd].def); });
    }

    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      F = Math.min(W * 1.7, H * 0.95); CX = W / 2; CY = H * 0.34;
    }
    var ro = new ResizeObserver(resize); ro.observe(canvas); resize();

    function setBasis() {
      var f = norm(sub(camTgt, camPos)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
      basis = { f: f, r: r, u: u };
    }
    function project(p) {
      if (ar && ar.pose) { // world (x, y up, z toward player) -> card frame (X, Y down the card, Z into table)
        var q = root.CardAR.projectCard(ar.pose, p[0], p[2], -p[1]), v = ar.view;
        return [q[0] * v.s + v.ox, q[1] * v.s + v.oy, q[2]];
      }
      var d = sub(p, camPos), Z = dot(d, basis.f);
      return [CX + F * dot(d, basis.r) / Z, CY - F * dot(d, basis.u) / Z, Z];
    }

    function makeMon(side, def) {
      var built = root.buildCreaturePoints(def, 2);
      var base = SLOT[side], other = SLOT[side === 'p1' ? 'p2' : 'p1'];
      var to = norm([other[0] - base[0], 0, other[2] - base[2]]);
      // a 3D model squares up to the other creature; a flat picture creature turns most of the way, so it never goes edge-on to the camera
      var face = def.model ? to : norm([lerp(side === 'p1' ? 1 : -1, to[0], .4), 0, lerp(0, to[2], .4)]);
      var seeds = new Float32Array(built.pts.length);
      for (var i = 0; i < seeds.length; i++) seeds[i] = Math.random() * 2 - 1;
      return { side: side, def: def, pts: built.pts, cols: built.cols, seeds: seeds,
        tex: makeCardTexture(def, built.image || root.buildCreaturePoints(def, 4).image), base: base, to: to, face: face,
        off: [0, 0, 0], grow: 1, beam: 0, sx: 1, sy: 1, yaw: 0, pitch: 0, roll: 0, act: null, flash: 0, tint: 0, scatter: 0, alpha: 1, fall: 0,
        shield: 0, shieldBroken: 0, charge: 0, ready: 0 };
    }

    function tween(dur, fn) {
      if (reduced) dur = Math.min(dur, 0.12);
      return new Promise(function (res) { tweens.push({ t0: now, dur: dur, fn: fn, res: res }); });
    }
    function wait(s) { return tween(s, function () {}); }

    // ----- drawing -----
    function arView() { // how source pixels map to the screen
      var sw = ar.srcW, sh = ar.srcH, s = Math.max(W / sw, H / sh), v = { s: s, ox: (W - sw * s) / 2, oy: (H - sh * s) / 2 };
      if (ar.fitCard && ar.pose && FIELD && !viewer) { // still photo, whole duel: zoom so the mat and the panel fill the space above the sheets
        var ph = 1.55 * SIZE + 1.03, pz = SLOT.p2[2] - 1.05, zf = SLOT.p2[2] - 1.15, zn = SLOT.p1[2] + 1.15;
        var pts = [[-2.05, 0, zf], [2.05, 0, zf], [2.05, 0, zn], [-2.05, 0, zn], [-1.55, ph, pz], [1.55, ph, pz]].map(function (p) { return root.CardAR.projectCard(ar.pose, p[0], p[2], -p[1]); });
        if (pts.every(function (p) { return p[2] > 0; })) {
          var xs = pts.map(function (p) { return p[0]; }), ys = pts.map(function (p) { return p[1]; });
          var bx0 = Math.min.apply(null, xs), bx1 = Math.max.apply(null, xs), by0 = Math.min.apply(null, ys), by1 = Math.max.apply(null, ys);
          var room = [W * 0.96, H * 0.58];
          s = Math.max(s, Math.min(room[0] / (bx1 - bx0), room[1] / (by1 - by0), s * 3));
          var fx = W / 2 - (bx0 + bx1) / 2 * s, fy = H * 0.04 - by0 * s;
          return { s: s, ox: Math.min(0, Math.max(W - sw * s, fx)), oy: Math.min(0, Math.max(H - sh * s, fy)) };
        }
      }
      if (ar.fitCard && ar.pose) { // still photo: zoom so the card sits in the upper middle, clear of the sheets
        var a = root.CardAR.projectCard(ar.pose, -0.5, 0, 0), b = root.CardAR.projectCard(ar.pose, 0.5, 0, 0), c = root.CardAR.projectCard(ar.pose, 0, 0, 0);
        var big = viewer ? [0.5, 4, 0.3] : [0.22, 3, 0.4]; // viewer: the card (and the model on it) fills more of the screen
        var cw = Math.hypot(b[0] - a[0], b[1] - a[1]); s = Math.max(s, Math.min(W * big[0] / cw, s * big[1]));
        var ox = W / 2 - c[0] * s, oy = H * big[2] - c[1] * s; // card in the upper middle, but never past the photo's edges
        v = { s: s, ox: Math.min(0, Math.max(W - sw * s, ox)), oy: Math.min(0, Math.max(H - sh * s, oy)) };
      }
      return v;
    }
    function drawAR() {
      ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, W, H);
      var v = ar.view;
      if (ar.src && ar.srcW) { try { ctx.drawImage(ar.src, v.ox, v.oy, ar.srcW * v.s, ar.srcH * v.s); } catch (e) { /* frame not ready */ } }
      if (!ar.pose || ar.vis <= 0 || ghost) return;
      var hw = ar.cardW / 2, hh = ar.cardH / 2;
      var q = [[-hw, 0, -hh], [hw, 0, -hh], [hw, 0, hh], [-hw, 0, hh]].map(project);
      ctx.save(); ctx.globalAlpha = ar.vis; ctx.strokeStyle = 'rgba(61,224,255,.9)'; ctx.lineWidth = 2.5; ctx.shadowColor = '#3de0ff'; ctx.shadowBlur = 14;
      ctx.beginPath(); q.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.stroke();
      ctx.fillStyle = 'rgba(61,224,255,.08)'; ctx.fill(); ctx.restore();
    }
    function drawBackground() {
      if (ar) return drawAR();
      if (bg) {
        var s = Math.max(W / bg.width, H / bg.height), w = bg.width * s, h = bg.height * s;
        ctx.drawImage(bg, (W - w) / 2, (H - h) / 2, w, h);
        ctx.fillStyle = 'rgba(5,8,12,.35)'; ctx.fillRect(0, 0, W, H);
        return;
      }
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0a0e14'); g.addColorStop(1, '#141b24');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      var c = [[-2.4, 0, -3.4], [2.4, 0, -3.4], [2.4, 0, 4.2], [-2.4, 0, 4.2]].map(project);
      var tg = ctx.createLinearGradient(0, c[0][1], 0, H);
      tg.addColorStop(0, '#2a1a12'); tg.addColorStop(1, '#5a3722');
      ctx.fillStyle = tg; ctx.beginPath(); c.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 1;
      for (var x = -2.4; x <= 2.41; x += 0.4) { var a = project([x, 0, -3.4]), b = project([x, 0, 4.2]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
      var v = ctx.createRadialGradient(W / 2, H * .45, H * .2, W / 2, H * .45, H * .8);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.6)');
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    }

    function tri(img, s, d) { // affine-map texture triangle s -> screen triangle d
      ctx.save(); ctx.beginPath(); ctx.moveTo(d[0][0], d[0][1]); ctx.lineTo(d[1][0], d[1][1]); ctx.lineTo(d[2][0], d[2][1]); ctx.closePath(); ctx.clip();
      var x0 = s[0][0], y0 = s[0][1], x1 = s[1][0], y1 = s[1][1], x2 = s[2][0], y2 = s[2][1];
      var den = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      var a = ((d[1][0] - d[0][0]) * (y2 - y0) - (d[2][0] - d[0][0]) * (y1 - y0)) / den;
      var b = ((d[2][0] - d[0][0]) * (x1 - x0) - (d[1][0] - d[0][0]) * (x2 - x0)) / den;
      var c2 = ((d[1][1] - d[0][1]) * (y2 - y0) - (d[2][1] - d[0][1]) * (y1 - y0)) / den;
      var dd = ((d[2][1] - d[0][1]) * (x1 - x0) - (d[1][1] - d[0][1]) * (x2 - x0)) / den;
      ctx.transform(a, c2, b, dd, d[0][0] - a * x0 - b * y0, d[0][1] - c2 * x0 - dd * y0);
      ctx.drawImage(img, 0, 0); ctx.restore();
    }

    function drawCard(m, active) {
      if (!CARD_SCALE || (REAL_P1 && m.side === 'p1')) return;
      var b = m.base, flip = m.side === 'p2', cw = CARD_W * CARD_SCALE, cd = CARD_D * CARD_SCALE;
      var q = [[b[0] - cw, 0, b[2] - cd], [b[0] + cw, 0, b[2] - cd], [b[0] + cw, 0, b[2] + cd], [b[0] - cw, 0, b[2] + cd]].map(project);
      var glow = active ? '#ff8a3d' : 'rgba(255,138,61,.45)';
      ctx.save(); ctx.shadowColor = '#ff7a2f'; ctx.shadowBlur = active ? 22 : 8; ctx.strokeStyle = glow; ctx.lineWidth = active ? 3 : 1.6;
      ctx.beginPath(); q.forEach(function (p, i) { i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.stroke(); ctx.restore();
      var s = flip ? [[300, 420], [0, 420], [0, 0], [300, 0]] : [[0, 0], [300, 0], [300, 420], [0, 420]];
      tri(m.tex, [s[0], s[1], s[2]], [q[0], q[1], q[2]]); tri(m.tex, [s[0], s[2], s[3]], [q[0], q[2], q[3]]);
    }

    // ----- AR duel field: holo play mat, light beams for the pop-up, floating score panel -----
    function poly(pts) { ctx.beginPath(); pts.forEach(function (q, i) { i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); }
    function drawMat(k) {
      if (k <= 0) return;
      var z0 = SLOT.p2[2] - 1.15, z1 = SLOT.p1[2] + 1.15, x0 = -2.05, x1 = 2.05, a = Math.min(1, k * 1.4);
      var reveal = Math.min(1, k * 1.2); // the mat unrolls from the real card outwards
      var zz0 = lerp(0, z0, reveal), zz1 = lerp(0, z1, reveal);
      ctx.save(); ctx.globalAlpha *= a;
      ctx.shadowColor = '#3de0ff'; ctx.shadowBlur = 10;
      poly([[x0, 0, zz0], [x1, 0, zz0], [x1, 0, zz1], [x0, 0, zz1]].map(project)); ctx.closePath();
      ctx.fillStyle = 'rgba(30,140,200,.10)'; ctx.fill(); ctx.strokeStyle = 'rgba(120,230,255,.75)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.shadowBlur = 0;
      var mid = (SLOT.p1[2] + SLOT.p2[2]) / 2;
      if (reveal > .5) { var q = [[x0, 0, mid], [x1, 0, mid]].map(project); ctx.strokeStyle = 'rgba(120,230,255,.45)'; ctx.lineWidth = 1.5; ctx.setLineDash([6, 6]); poly(q); ctx.stroke(); ctx.setLineDash([]); }
      // three zones per side, corner brackets like a duel mat; the middle zone holds the creature
      ['p1', 'p2'].forEach(function (sd) {
        var zc = SLOT[sd][2]; if (Math.abs(zc) > Math.max(Math.abs(zz0), Math.abs(zz1)) + .2 && zc !== 0) return;
        var col = sd === 'p1' ? '255,154,92' : '120,230,255';
        [-1.35, 0, 1.35].forEach(function (xc) {
          var hw = .56, hd = .82, l = .2;
          ctx.strokeStyle = 'rgba(' + col + ',' + (xc ? .55 : .95) + ')'; ctx.lineWidth = xc ? 1.6 : 2.4;
          [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
            var px = xc + c[0] * hw, pz = zc + c[1] * hd;
            poly([[px - c[0] * l, 0, pz], [px, 0, pz], [px, 0, pz - c[1] * l]].map(project)); ctx.stroke();
          });
        });
      });
      ctx.restore();
    }
    // waiting for the card: the mat is already on the table, Player 1's slot glows where the card goes
    function drawGhost() {
      ctx.globalAlpha = 0.55 + 0.1 * Math.sin(now * 2); drawMat(1); ctx.globalAlpha = 1;
      if (mons.p2) drawCard(mons.p2, false);
      var hw = 0.5, hh = 85 / 110, z = SLOT.p1[2], pulse = 0.5 + 0.5 * Math.sin(now * 4);
      var q = [[-hw, 0, z - hh], [hw, 0, z - hh], [hw, 0, z + hh], [-hw, 0, z + hh]].map(project);
      if (q.some(function (p) { return !(p[2] > 0); })) return;
      ctx.save(); ctx.shadowColor = '#ff9a5c'; ctx.shadowBlur = 10 + 14 * pulse;
      poly(q); ctx.closePath(); ctx.fillStyle = 'rgba(255,154,92,' + (0.10 + 0.16 * pulse) + ')'; ctx.fill();
      ctx.setLineDash([10, 8]); ctx.lineDashOffset = -now * 30; ctx.strokeStyle = 'rgba(255,170,110,.95)'; ctx.lineWidth = 3; ctx.stroke(); ctx.setLineDash([]);
      ctx.shadowBlur = 0;
      var c = project([0, 0, z + hh + 0.35]);
      ctx.font = '700 15px "Chakra Petch",sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd2b0';
      ctx.fillText('PLACE YOUR CARD HERE', c[0], c[1] + 6);
      ctx.restore();
    }
    function drawBeam(m) { // light column out of the card while the creature pops up
      if (m.beam <= 0) return;
      var b = project([m.base[0], 0, m.base[2]]), t = project([m.base[0], 1.7 * SIZE, m.base[2]]), e = project([m.base[0] + .5 * SIZE, 0, m.base[2]]);
      if (!(b[2] > 0 && t[2] > 0)) return;
      var w = Math.abs(e[0] - b[0]) || 20, g = ctx.createLinearGradient(b[0], b[1], t[0], t[1]);
      g.addColorStop(0, hexA(m.def.glow || '#c8ff9e', .75 * m.beam)); g.addColorStop(1, hexA(m.def.glow || '#c8ff9e', 0));
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(b[0] - w, b[1]); ctx.lineTo(t[0] - w * .35, t[1]); ctx.lineTo(t[0] + w * .35, t[1]); ctx.lineTo(b[0] + w, b[1]); ctx.closePath(); ctx.fill();
      ctx.restore();
      ring(m, m.def.glow || '#c8ff9e', .25 + (1 - m.beam) * .45, m.beam);
    }
    var panelCv = null;
    function drawPanel() { // floating hologram score panel behind the far side of the mat
      if (!panelCv) panelCv = document.createElement('canvas');
      var c = panelCv; c.width = 440; c.height = 150; var x = c.getContext('2d');
      x.clearRect(0, 0, 440, 150);
      x.fillStyle = 'rgba(8,30,44,.72)'; x.strokeStyle = 'rgba(120,230,255,.95)'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(20, 4); x.lineTo(436, 4); x.lineTo(436, 126); x.lineTo(420, 146); x.lineTo(4, 146); x.lineTo(4, 24); x.closePath(); x.fill(); x.stroke();
      x.beginPath(); x.moveTo(220, 18); x.lineTo(220, 100); x.strokeStyle = 'rgba(120,230,255,.5)'; x.lineWidth = 2; x.stroke();
      ['p1', 'p2'].forEach(function (sd, i) {
        var m = mons[sd]; if (!m) return; var cx = i ? 330 : 110, v = hp[sd];
        x.textAlign = 'center'; x.fillStyle = '#9fe9ff'; x.font = '700 15px "Chakra Petch",sans-serif'; x.fillText((i ? 'P2 · ' : 'P1 · ') + m.def.name, cx, 30);
        x.fillStyle = v <= 30 ? '#ff6b7a' : '#f2fbff'; x.font = '800 40px "Chakra Petch",sans-serif'; x.fillText(String(v), cx, 74);
        x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(cx - 80, 86, 160, 7);
        x.fillStyle = v <= 30 ? '#ff4d5e' : '#4ade80'; x.fillRect(cx - 80, 86, 160 * Math.max(0, v) / maxHp, 7);
      });
      x.textAlign = 'center'; x.fillStyle = '#9fe9ff'; x.font = '700 15px "Chakra Petch",sans-serif'; x.fillText(info, 220, 128);
      var cz = SLOT.p2[2] - 1.05, y = 1.55 * SIZE + .5, w = 1.55, h = .53; // stands behind the far card, above its creature
      var q = [[-w, y + h, cz], [w, y + h, cz], [w, y - h, cz], [-w, y - h, cz]].map(project);
      if (q.some(function (p) { return !(p[2] > 0); })) return;
      ctx.save(); ctx.globalAlpha *= 0.92 * Math.min(1, pop.mat);
      tri(c, [[0, 0], [440, 0], [440, 150]], [q[0], q[1], q[2]]); tri(c, [[0, 0], [440, 150], [0, 150]], [q[0], q[2], q[3]]);
      ctx.restore();
    }

    function ring(m, col, r, a) {
      var p = [m.base[0], 0.005, m.base[2]], pts = []; r *= SIZE / 0.95;
      for (var i = 0; i < 28; i++) { var t = i / 28 * TAU; pts.push(project([p[0] + Math.cos(t) * r, 0.005, p[2] + Math.sin(t) * r * .8])); }
      ctx.beginPath(); pts.forEach(function (q, i) { i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath();
      ctx.fillStyle = hexA(col, a * .25); ctx.fill(); ctx.strokeStyle = hexA(col, a); ctx.lineWidth = 2; ctx.stroke();
    }

    // creature frame -> camera (x right, y down, z ahead), row-major 4x4, and the camera's pixel intrinsics
    function meshView(m) {
      var pc = Math.cos(m.pitch), psn = Math.sin(m.pitch), rc = Math.cos(m.roll), rsn = Math.sin(m.roll);
      var yaw = m.yaw + (viewer ? 0 : Math.sin(now * 0.9 + (m.side === 'p2' ? 2 : 0)) * 0.05);
      var c = Math.cos(yaw), s = Math.sin(yaw), fx = m.face[0] * c - m.face[2] * s, fz = m.face[0] * s + m.face[2] * c;
      var breathe = 1 + Math.sin(now * 2.4 + (m.side === 'p2' ? 1 : 0)) * 0.025, sy = m.sy * breathe * (m.fall ? Math.max(0.15, 1 - m.fall * 0.75) : 1);
      var B = [[fx, 0, -fz], [0, 1, 0], [fz, 0, fx]];                         // creature axes in the world
      var RP = mul3([[1, 0, 0], [0, rc, -rsn], [0, rsn, rc]], [[pc, psn, 0], [-psn, pc, 0], [0, 0, 1]]); // roll after pitch, pivot at the feet
      var G = SIZE * m.grow, L = mul3(B, RP); L = L.map(function (r) { return [r[0] * m.sx * G, r[1] * sy * G, r[2] * G]; });
      var t = [m.base[0] + m.off[0], m.off[1], m.base[2] + m.off[2]], V, tv, K;
      if (ar && ar.pose) { // world -> card (x, z, -y) -> camera
        var R = ar.pose.R, Q = [[1, 0, 0], [0, 0, 1], [0, -1, 0]], v = ar.view, k = ar.pose.K;
        V = mul3([[R[0], R[1], R[2]], [R[3], R[4], R[5]], [R[6], R[7], R[8]]], Q); tv = ar.pose.t;
        K = { fx: k.fx * v.s, fy: k.fy * v.s, cx: k.cx * v.s + v.ox, cy: k.cy * v.s + v.oy };
      } else {
        var b = basis; V = [b.r, [-b.u[0], -b.u[1], -b.u[2]], b.f]; tv = V.map(function (r) { return -dot(r, camPos); });
        K = { fx: F, fy: F, cx: CX, cy: CY };
      }
      var A = mul3(V, L), at = [dot(V[0], t) + tv[0], dot(V[1], t) + tv[1], dot(V[2], t) + tv[2]];
      return { M: [A[0][0], A[0][1], A[0][2], at[0], A[1][0], A[1][1], A[1][2], at[1], A[2][0], A[2][1], A[2][2], at[2], 0, 0, 0, 1],
        K: K, W: W, H: H, dpr: Math.min(dpr, 1.5), flash: m.flash, tint: m.tint };
    }
    function footShadow(m) { // soft contact shadow, fainter as the creature leaves the table
      var x = m.base[0] + m.off[0], z = m.base[2] + m.off[2], r = 0.42 * SIZE * m.grow, lift = Math.max(0, m.off[1]) / SIZE;
      var c = project([x, 0, z]), a = project([x + r, 0, z]), b = project([x, 0, z + r * 0.8]);
      if (!(c[2] > 0 && a[2] > 0 && b[2] > 0)) return;
      ctx.save(); ctx.transform(a[0] - c[0], a[1] - c[1], b[0] - c[0], b[1] - c[1], c[0], c[1]);
      var g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1), k = 0.45 * m.alpha * Math.max(0, 1 - lift * 1.5);
      g.addColorStop(0, 'rgba(0,0,0,' + k + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill(); ctx.restore();
    }

    function drawMon(m) {
      var p = m.pts, rig = m.def.model;
      if (m.grow < 0.01) return;
      if (rig && rig.mesh && rig.draw) { // the real mesh, drawn by WebGL and laid into this canvas
        var dt = m.lastT ? now - m.lastT : 0; m.lastT = now;
        footShadow(m);
        var im = rig.draw(m, dt, now, meshView(m));
        if (im) { ctx.save(); ctx.globalAlpha *= m.alpha; ctx.drawImage(im, 0, 0, W, H); ctx.restore(); return; }
        m.lastT = 0;
      }
      if (rig) { p = m.def.model.frame(m, m.lastT ? now - m.lastT : 0, now); m.lastT = now; } // skinned 3D model, posed for this frame
      var n = p.length, buckets = m.cols.map(function () { return []; });
      var pc = Math.cos(m.pitch), psn = Math.sin(m.pitch), rc = Math.cos(m.roll), rsn = Math.sin(m.roll), turn = m.pitch || m.roll;
      var yaw = m.yaw + Math.sin(now * 0.9 + (m.side === 'p2' ? 2 : 0)) * 0.05;
      var c = Math.cos(yaw), s = Math.sin(yaw), fx = m.face[0] * c - m.face[2] * s, fz = m.face[0] * s + m.face[2] * c;
      var sxv = -fz, szv = fx, breathe = 1 + Math.sin(now * 2.4 + (m.side === 'p2' ? 1 : 0)) * 0.025;
      var bx = m.base[0] + m.off[0], by = m.off[1], bz = m.base[2] + m.off[2], sc = m.scatter, fall = m.fall, GS = SIZE * m.grow;
      for (var i = 0, k = 0; i < n; i += 4, k += 3) {
        var lx = p[i] * m.sx, ly = p[i + 1] * m.sy * breathe, lz = p[i + 2];
        if (sc) { lx += m.seeds[k] * sc * .5; ly += m.seeds[k + 1] * sc * .5; lz += m.seeds[k + 2] * sc * .5; }
        if (fall) { ly = Math.max(0, ly - fall * (1.2 + m.seeds[k] * .4)); lx += m.seeds[k + 1] * fall * .6; lz += m.seeds[k + 2] * fall * .6; }
        if (turn) { var x0 = lx, y0 = ly; lx = x0 * pc + y0 * psn; ly = -x0 * psn + y0 * pc; y0 = ly; var z0 = lz; lz = z0 * rc + y0 * rsn; ly = -z0 * rsn + y0 * rc; } // lean forward, roll sideways (pivot at the feet)
        var q = project([bx + (lx * fx + lz * sxv) * GS, by + ly * GS, bz + (lx * fz + lz * szv) * GS]);
        buckets[p[i + 3]].push(q);
      }
      var a = m.alpha, ps;
      ctx.globalCompositeOperation = opt.glow ? 'lighter' : 'source-over';
      var al = opt.glow ? 0.55 : 0.9;
      for (var b = 0; b < buckets.length; b++) {
        var bk = buckets[b]; if (!bk.length) continue;
        var col = m.cols[b], r = col[0], g = col[1], bl = col[2];
        r = lerp(lerp(r, 255, m.tint * .6), 255, m.flash); g = lerp(lerp(g, 60, m.tint * .6), 255, m.flash); bl = lerp(lerp(bl, 60, m.tint * .6), 255, m.flash);
        ctx.fillStyle = 'rgba(' + (r | 0) + ',' + (g | 0) + ',' + (bl | 0) + ',' + (al * a) + ')';
        ctx.beginPath();
        for (var j = 0; j < bk.length; j++) { ps = Math.max(1.1, 0.016 * F / bk[j][2]); ctx.rect(bk[j][0] - ps / 2, bk[j][1] - ps / 2, ps, ps); }
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    function rival(m) { // the other creature, or a spot in front when it stands alone on the card
      var o = mons[m.side === 'p1' ? 'p2' : 'p1'];
      return o || { base: [m.base[0] + m.face[0] * 0.75, 0, m.base[2] + m.face[2] * 0.75] };
    }
    function drawShield(m) {
      if (m.shield <= 0) return;
      var o = rival(m).base;
      var dir = norm([o[0] - m.base[0], 0, o[2] - m.base[2]]);
      var k = SIZE / 0.95, cpos = project([m.base[0] + m.off[0] + dir[0] * .42 * k, .45 * k, m.base[2] + m.off[2] + dir[2] * .42 * k]);
      var r = 0.5 * k * F / cpos[2], a = m.shield;
      if (!(r > 4) || r > 2000) return;
      ctx.save(); ctx.translate(cpos[0], cpos[1]); ctx.scale(.62, 1);
      ctx.beginPath(); for (var i = 0; i < 6; i++) { var t = i / 6 * TAU + TAU / 12; ctx.lineTo(Math.cos(t) * r, Math.sin(t) * r); } ctx.closePath();
      ctx.fillStyle = 'rgba(61,224,255,' + (0.18 * a) + ')'; ctx.fill();
      ctx.strokeStyle = 'rgba(140,240,255,' + a + ')'; ctx.lineWidth = 3; ctx.shadowColor = '#3de0ff'; ctx.shadowBlur = 16; ctx.stroke();
      ctx.lineWidth = 1; ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(140,240,255,' + (0.4 * a) + ')';
      for (var y = -r * .6; y <= r * .6; y += r * .3) { ctx.beginPath(); ctx.moveTo(-r * .7, y); ctx.lineTo(r * .7, y); ctx.stroke(); }
      ctx.restore();
    }

    function drawTag(m) { // floating HP plate above a creature
      var p = project([m.base[0], 1.45 * SIZE, m.base[2]]), v = hp[m.side], w = 124, h = 36;
      var x = Math.max(6, Math.min(W - w - 6, p[0] - w / 2)), y = Math.max(96, p[1] - h); // stay on screen, below the top buttons
      if (!(p[2] > 0)) return;
      ctx.save(); ctx.globalAlpha = ar ? ar.vis : 1;
      ctx.fillStyle = 'rgba(8,16,24,.82)'; ctx.strokeStyle = m.def.color; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#eef3f8'; ctx.font = '700 12px "Chakra Petch",sans-serif'; ctx.textAlign = 'left';
      ctx.fillText((m.side === 'p1' ? 'P1 · ' : 'P2 · ') + m.def.name, x + 8, y + 15);
      ctx.textAlign = 'right'; ctx.font = '700 15px "Chakra Petch",sans-serif'; ctx.fillText(String(v), x + w - 8, y + 15);
      ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(x + 8, y + 23, w - 16, 6);
      ctx.fillStyle = v <= 30 ? '#ff4d5e' : '#4ade80';
      var fw = (w - 16) * Math.max(0, v) / maxHp;
      if (opt.segBar) { var seg = (w - 16) / 10; for (var i = 0; i * seg < fw; i++) ctx.fillRect(x + 8 + i * seg, y + 23, Math.min(seg - 1.5, fw - i * seg), 6); }
      else ctx.fillRect(x + 8, y + 23, fw, 6);
      ctx.restore();
    }
    function headPos(m, h) { return project([m.base[0] + m.off[0], (h || 1.15) * SIZE, m.base[2] + m.off[2]]); }

    function burst(m, col, n, speed) {
      var p = headPos(m, .55);
      for (var i = 0; i < n; i++) { var t = Math.random() * TAU, v = (0.4 + Math.random()) * speed; sparks.push({ x: p[0], y: p[1], vx: Math.cos(t) * v, vy: Math.sin(t) * v - speed * .3, life: 1, col: col }); }
    }
    function floatText(m, text, col, big, dy) {
      var p = headPos(m, 1.25); texts.push({ x: p[0], y: p[1] + (dy || 0), text: text, col: col, size: big ? 34 : 22, life: 1 });
    }

    function frame(t) {
      var dt = Math.min(0.05, (t / 1000) - now || 0); now = t / 1000;
      var cv = CAMS[cam], k = 1 - Math.pow(0.02, dt);
      for (var i = 0; i < 3; i++) { camPos[i] = lerp(camPos[i], cv.pos[i], k); camTgt[i] = lerp(camTgt[i], cv.tgt[i], k); }
      setBasis();
      if (ar) {
        ar.vis = ar.pose && !ar.lost ? Math.min(1, ar.vis + dt * 4) : Math.max(0, ar.vis - dt * 1.5);
        if (ar.pose) { ar.view = arView(); F = ar.pose.K.fx * ar.view.s; }
      } else F = Math.min(W * 1.7, H * 0.95);
      for (i = tweens.length - 1; i >= 0; i--) {
        var tw = tweens[i], u = Math.min(1, (now - tw.t0) / tw.dur);
        tw.fn(u); if (u >= 1) { tweens.splice(i, 1); tw.res(); }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var sh = shake > 0 ? shake : 0; shake = Math.max(0, shake - dt * 30);
      ctx.translate((Math.random() - .5) * sh, (Math.random() - .5) * sh);
      drawBackground();
      var hideWorld = ar && (!ar.pose || ar.vis <= 0);
      if (ghost && ar && ar.pose) { drawGhost(); requestAnimationFrame(frame); return; }
      if (pop.want && ar && ar.vis > 0.5 && !pop.t0) pop.t0 = now; // the card has been found: start the entrance
      if (pop.t0) runPop(now - pop.t0);
      ['p1', 'p2'].forEach(function (sd) { var m = mons[sd]; if (m && m.swapT) swapPop(m, now - m.swapT); });
      ctx.globalAlpha = ar ? ar.vis : 1;
      if (FIELD && !hideWorld) drawMat(pop.mat);
      var order = ['p2', 'p1'];
      if (hideWorld) order = [];
      order.forEach(function (sd) { var m = mons[sd]; if (m) drawCard(m, (mode === 'attack' || mode === 'defend') && sd === attackerSide); });
      order.forEach(function (sd) {
        var m = mons[sd]; if (!m || viewer) return;
        ring(m, m.def.color, .3, .55 * m.alpha);
        if (m.ready) ring(m, '#ff8a3d', .34 + .04 * Math.sin(now * 6), m.ready);
        if (m.charge) ring(m, '#ff4d5e', .36 + .05 * Math.sin(now * 9), m.charge);
      });
      // draw the creature closer to the camera last
      var depth = function (m) { return project([m.base[0] + m.off[0], 0.4, m.base[2] + m.off[2]])[2]; };
      var list = order.map(function (sd) { return mons[sd]; }).filter(Boolean)
        .sort(function (a, b) { return depth(b) - depth(a); });
      if (FIELD && !hideWorld && pop.mat >= 1 && (mode === 'attack' || mode === 'defend' || mode === 'result')) { drawPanel(); ctx.globalAlpha = 1; }
      list.forEach(function (m) { if (m.charge) m.tint = 0.35 + 0.25 * Math.sin(now * 8); drawBeam(m); drawMon(m); drawShield(m); });
      ctx.globalAlpha = 1;
      if (opt.hpTags && !FIELD && !hideWorld && (mode === 'attack' || mode === 'defend' || mode === 'result')) list.forEach(drawTag);
      ctx.globalCompositeOperation = 'lighter';
      for (i = sparks.length - 1; i >= 0; i--) {
        var s = sparks[i]; s.x += s.vx * dt * 60; s.y += s.vy * dt * 60; s.vy += 0.25; s.life -= dt * 1.6;
        if (s.life <= 0) { sparks.splice(i, 1); continue; }
        ctx.strokeStyle = hexA(s.col, s.life); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 2, s.y - s.vy * 2); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.textAlign = 'center';
      for (i = texts.length - 1; i >= 0; i--) {
        var x = texts[i]; x.life -= dt * .55; x.y -= dt * 28;
        if (x.life <= 0) { texts.splice(i, 1); continue; }
        ctx.globalAlpha = Math.min(1, x.life * 2.5); ctx.font = '800 ' + x.size + 'px "Chakra Petch","PingFang HK","Noto Sans HK",sans-serif';
        ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(5,8,12,.85)'; ctx.strokeText(x.text, x.x, x.y); ctx.fillStyle = x.col; ctx.fillText(x.text, x.x, x.y);
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);

    // entrance timeline (seconds since the card was found)
    function runPop(t) {
      var P = [mons.p1, mons.p2], start = pop.skipMat ? [0.25, 0.9] : [0.55, 1.25];
      pop.mat = pop.skipMat ? 1 : Math.min(1, t / 0.7);
      P.forEach(function (m, i) {
        if (!m) return; var u = (t - start[i]) / 0.65;
        m.beam = u < -0.4 ? 0 : u < 0 ? (u + 0.4) / 0.4 : Math.max(0, 1 - u * 0.8);
        m.grow = u <= 0 ? 0 : u >= 1 ? 1 : Math.max(0, back(u));
        if (u > 0 && u < 0.08 && !m.popped) { m.popped = true; burst(m, m.def.glow || '#c8ff9e', 26, 5); shake = Math.max(shake, 5); }
      });
      if (t > 2.4) { pop.t0 = 0; pop.mat = 1; P.forEach(function (m) { if (m) { m.grow = 1; m.beam = 0; } }); var w = pop.want; pop.want = null; w(); }
    }
    // one creature changed mid-duel: the old one is already gone, the new one rises out of its card
    function swapPop(m, t) {
      var u = t / 0.65;
      m.beam = u < 0 ? 0 : Math.max(0, 1 - u * 0.8);
      m.grow = u <= 0 ? 0 : u >= 1 ? 1 : Math.max(0, back(u));
      if (!m.popped) { m.popped = true; burst(m, m.def.glow || '#c8ff9e', 22, 4); }
      if (u >= 1.3) { m.swapT = 0; m.grow = 1; m.beam = 0; }
    }
    function swapCreature(side, def) {
      var old = mons[side]; if (!old || !def) return;
      var m = makeMon(side, def);
      ['ready', 'charge'].forEach(function (k) { if (old[k]) m[k] = old[k]; });
      if (old.hp !== undefined) m.hp = old.hp;
      m.grow = 0; m.beam = 0; m.popped = false; m.swapT = now + 0.05;
      if (reduced) { m.swapT = 0; m.grow = 1; }
      mons[side] = m;
    }
    // AR only: hide everything until the card is found, then play the entrance. Resolves when it is done.
    function popIn() {
      if (!ar || reduced) return Promise.resolve();
      ['p1', 'p2'].forEach(function (sd) { var m = mons[sd]; if (m) { m.grow = 0; m.beam = 0; m.popped = false; } });
      pop.skipMat = !!ar.matShown; ar.matShown = false; // the slots were already showing: no unroll, creatures come sooner
      pop.mat = pop.skipMat ? 1 : 0; pop.t0 = 0;
      return new Promise(function (res) { pop.want = res; });
    }

    // ----- motions -----
    function act(m, name, dur, hold) { m.act = { name: name, t0: now, dur: dur, hold: !!hold }; } // tells a 3D model which pose or clip to use
    function lunge(m, target, frac, arc, dur, lean) {
      var dx = (target.base[0] - m.base[0]) * frac, dz = (target.base[2] - m.base[2]) * frac;
      arc *= SIZE / 0.95; lean = lean === undefined ? .22 : lean;
      return tween(dur, function (u) { var e = ease(u); m.off = [dx * e, Math.sin(Math.PI * Math.min(1, u * 1.1)) * arc, dz * e]; m.sx = 1 + 0.35 * Math.sin(Math.PI * u); m.sy = 1 - 0.18 * Math.sin(Math.PI * u); m.pitch = lean * Math.sin(Math.PI * u); });
    }
    function windup(m, depth, dur) { act(m, 'windup', dur + .05); return tween(dur, function (u) { var e = Math.sin(Math.PI * u * .5); m.sy = 1 - depth * e; m.sx = 1 + depth * .8 * e; m.flash = .25 * e; }); }
    function home(m, dur) {
      var o = m.off.slice(), sx = m.sx, sy = m.sy, pi = m.pitch, ro = m.roll; m.act = null; // walking back: a model plays its walk
      return tween(dur, function (u) { var e = elastic(u), f = ease(Math.min(1, u * 2)); m.off = [o[0] * (1 - e), o[1] * (1 - Math.min(1, u * 3)), o[2] * (1 - e)]; m.sx = lerp(sx, 1, e); m.sy = lerp(sy, 1, e); m.pitch = pi * (1 - f); m.roll = ro * (1 - f); m.flash = Math.max(0, m.flash - .05); });
    }
    function hitReact(m, from, power) {
      var dir = norm([m.base[0] - from.base[0], 0, m.base[2] - from.base[2]]), push = (0.12 + power * 0.006) * SIZE / 0.95;
      shake = Math.min(18, 4 + power * .35); burst(m, '#ffd166', 18 + power, 5);
      if (navigator.vibrate) try { navigator.vibrate(40 + power * 2); } catch (e) {}
      act(m, 'hit', .55); var sc = m.def.model ? .35 : 1; // a solid model flinches; a hologram also breaks up
      return tween(0.55, function (u) {
        var e = Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - u);
        m.flash = 1 - u; m.scatter = sc * (0.35 * (1 - back(u)) + 0.3 * (1 - u) * (1 - u));
        m.off = [dir[0] * push * e, 0, dir[2] * push * e]; m.sy = 1 - 0.2 * e; m.sx = 1 + 0.1 * e; m.pitch = -0.3 * e;
      }).then(function () { m.scatter = 0; m.flash = 0; m.off = [0, 0, 0]; m.sx = m.sy = 1; m.pitch = 0; m.act = null; });
    }
    function shieldOn(m) { act(m, 'guard', .3, true); return tween(0.2, function (u) { m.shield = u; m.sy = 1 - .08 * u; }); }
    function shieldOff(m, broken) {
      m.act = null; m.sy = 1;
      if (broken) { burst(m, '#8cf0ff', 30, 6); m.shield = 0; return Promise.resolve(); }
      return tween(0.35, function (u) { m.shield = 1 - u; });
    }
    function sidestep(m, from) {
      var dir = norm([m.base[0] - from.base[0], 0, m.base[2] - from.base[2]]), sk = .55 * SIZE / 0.95, side = [-dir[2] * sk, 0, dir[0] * sk];
      act(m, 'dodge', .4);
      return tween(0.32, function (u) { var e = back(u); m.off = [side[0] * e, Math.sin(Math.PI * u) * .25, side[2] * e]; m.scatter = .08 * Math.sin(Math.PI * u); m.roll = .4 * Math.sin(Math.PI * u); });
    }
    function spin(m, dur) { act(m, 'counter', dur + .15); return tween(dur, function (u) { m.yaw = TAU * ease(u); }).then(function () { m.yaw = 0; }); } // tail whip
    function ko(side) {
      var m = mons[side]; if (!m) return Promise.resolve();
      burst(m, m.def.glow, 40, 5); shake = 14;
      if (opt.ko === 'dissolve') return tween(1.4, function (u) { m.fall = u * 1.1; m.alpha = 1 - u * .85; m.scatter = u * .4; });
      act(m, 'ko', .8, true); // topple onto its side and dim
      return tween(1.1, function (u) { var e = u < .25 ? Math.sin(u / .25 * Math.PI) * .12 : back(Math.min(1, (u - .25) / .55)); m.roll = u < .25 ? e : 1.45 * Math.min(1, e); m.pitch = .15 * Math.min(1, u * 2); m.alpha = 1 - .55 * Math.max(0, (u - .5) / .5); });
    }
    function win(side) {
      var m = mons[side]; if (!m) return Promise.resolve();
      act(m, 'win', 1.3);
      return tween(1.3, function (u) { var h = Math.abs(Math.sin(u * Math.PI * 2)); m.off = [0, h * .28 * SIZE, 0]; m.sy = 1 + .08 * h; m.sx = 1 - .05 * h; }).then(function () { m.off = [0, 0, 0]; m.sx = m.sy = 1; m.act = null; });
    }
    // one action on its own, for the move lab
    async function demo(side, name) {
      var m = mons[side]; if (!m) return; var o = rival(m);
      reset(); var mv = MOVES[name];
      if (mv) { await windup(m, mv.wind[1], mv.wind[0]); if (name === 'feint') { await lunge(m, o, .22, .05, .16); await wait(.12); } act(m, name, mv.dur + .15); await lunge(m, o, mv.frac, mv.arc, mv.dur, mv.lean); await wait(.15); await home(m, .6); }
      else if (name === 'walk') { await tween(1.2, function (u) { m.off = [(o.base[0] - m.base[0]) * .35 * ease(u), 0, (o.base[2] - m.base[2]) * .35 * ease(u)]; }); await home(m, 1.1); }
      else if (name === 'guard') { await shieldOn(m); await wait(1); await shieldOff(m, false); }
      else if (name === 'dodge') { await sidestep(m, o); await home(m, .5); }
      else if (name === 'counter') { await windup(m, .12, .3); await Promise.all([lunge(m, o, .45, .1, .4), spin(m, .4)]); await home(m, .55); }
      else if (name === 'hit') { await hitReact(m, o, 22); }
      else if (name === 'ko') { await ko(side); await wait(.8); reset(); }
      else if (name === 'win') { await win(side); }
      else await wait(1.5); // idle
    }
    function reset() { ['p1', 'p2'].forEach(function (s) { var m = mons[s]; if (!m) return; m.off = [0, 0, 0]; m.sx = m.sy = 1; m.yaw = m.pitch = m.roll = 0; m.act = null; m.flash = m.tint = m.scatter = m.fall = m.shield = 0; m.alpha = 1; }); }

    var MOVES = { // attack choreography per move id
      pounce: { wind: [.28, .45], frac: .62, arc: .45, dur: .36, lean: .35 },
      snap:   { wind: [.12, .2],  frac: .58, arc: .08, dur: .2, lean: .3 },
      feint:  { wind: [.18, .25], frac: .5,  arc: .15, dur: .26, lean: .15 }
    };

    // r = result object from CardBattle (attacker, defender, attack, outcome, damage, reflect)
    async function exchange(r, names) {
      var A = mons[r.attacker], D = mons[r.defender], mv = MOVES[r.attack] || MOVES.snap;
      A.ready = 0; A.charge = 0; A.tint = 0;
      var guarding = r.defence === 'guard';
      if (guarding) shieldOn(D);
      if (r.defence === 'counter') windup(D, .12, .3);
      await windup(A, mv.wind[1], mv.wind[0]);
      if (r.attack === 'feint') { A.yaw = .45; await lunge(A, D, .22, .05, .16); await wait(.12); A.yaw = 0; }
      act(A, r.attack, mv.dur + .15);
      if (r.outcome === 'dodged') { sidestep(D, A); await lunge(A, D, .8, mv.arc, mv.dur, mv.lean); floatText(D, names.dodged, '#8cf0ff', true); await home(A, .6); await home(D, .5); return; }
      if (r.outcome === 'countered') {
        await lunge(A, D, .32, .05, .18);
        await Promise.all([lunge(D, A, .45, .1, .2), spin(D, .2)]); hitReact(A, D, r.reflect);
        floatText(D, names.countered, '#8cf0ff', true); floatText(A, '-' + r.reflect, '#ff4d5e', true, 34);
        await Promise.all([home(D, .55), wait(.55)]); await home(A, .5); return;
      }
      await lunge(A, D, mv.frac, mv.arc, mv.dur, mv.lean);
      if (guarding) await shieldOff(D, r.outcome === 'guardBroken');
      if (r.outcome === 'guarded') { burst(D, '#8cf0ff', 14, 4); shake = 4; floatText(D, names.guarded + ' -' + r.damage, '#8cf0ff', true); }
      else { hitReact(D, A, r.damage); floatText(D, '-' + r.damage, r.outcome === 'guardBroken' ? '#ff8a3d' : '#ff4d5e', true); if (names[r.outcome]) floatText(D, names[r.outcome], '#ffd166', false, 34); }
      await home(A, .6); await wait(.25);
    }

    return {
      CAMS: CAMS,
      setCreatures: function (pDef, cDef) { viewer = null; pop.want = null; pop.t0 = 0; pop.mat = 1; applyLayout(); mons = { p1: makeMon('p1', pDef), p2: makeMon('p2', cDef) }; },
      // one creature standing on the real card (AR), facing the player at an angle so its shape reads
      setViewer: function (def) {
        viewer = { def: def }; applyLayout(); mode = 'viewer'; attackerSide = null;
        var m = makeMon('p1', def); m.face = norm([0.5, 0, 0.87]); mons = { p1: m };
      },
      turnViewer: function (deg) { var m = mons.p1; if (!viewer || !m) return; var a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); m.face = [m.face[0] * c - m.face[2] * s, 0, m.face[0] * s + m.face[2] * c]; },
      get viewing() { return !!viewer; },
      debug: { meshView: function (side) { var m = mons[side]; return m ? meshView(m) : null; }, project: function (p) { return project(p); }, mon: function (side) { return mons[side]; }, get size() { return SIZE; } },
      AR_LAYOUTS: AR_LAYOUTS,
      // m: title | attack | defend | result; atk: side whose attack it is
      setMode: function (m, atk) {
        cam = m === 'attack' || m === 'defend' ? (atk === 'p2' ? 'defend' : 'attack') : m;
        mode = m; attackerSide = atk || null;
        ['p1', 'p2'].forEach(function (sd) { var mm = mons[sd]; if (!mm) return;
          mm.ready = m === 'attack' && sd === atk ? .9 : 0;
          mm.charge = m === 'defend' && sd === atk ? .9 : 0; if (!mm.charge) mm.tint = 0; });
      },
      setBackground: function (img) { bg = img; },
      // opts: { src: video or image, srcW, srcH, cardW, cardH, fitCard }  (null = back to the table)
      setAR: function (opts) {
        ghost = false;
        ar = opts ? { src: opts.src, srcW: opts.srcW, srcH: opts.srcH, cardW: opts.cardW || 1, cardH: opts.cardH || 85 / 55,
          fitCard: !!opts.fitCard, pose: null, lost: true, vis: 0, view: { s: 1, ox: 0, oy: 0 } } : null;
        applyLayout();
      },
      // options: { glow, hpTags, arLayout: beside | on | ends }
      setOptions: function (o) { var relayout = o.arLayout && o.arLayout !== opt.arLayout; for (var k in o) opt[k] = o[k]; if (relayout) applyLayout(); },
      setHP: function (v, max) { hp = { p1: v.p1, p2: v.p2 }; if (max) maxHp = max; },
      setGhost: function (on) { ghost = !!on; if (ar && on) ar.matShown = true; },
      get ghost() { return ghost; },
      setARPose: function (pose) { if (!ar) return; if (pose) { ar.pose = pose; ar.lost = false; } else ar.lost = true; }, // null = card lost: fade out at the last pose
      get arVisible() { return !!(ar && ar.pose && !ar.lost); },
      get arPose() { return ar ? ar.pose : null; },
      exchange: exchange,
      ko: ko, win: win, demo: demo, reset: reset, popIn: popIn, swapCreature: swapCreature,
      setInfo: function (t) { info = t || ''; },
      get field() { return FIELD; },
      get inAR() { return !!ar; },
      cardTexture: function (def) { return makeCardTexture(def, root.buildCreaturePoints(def, 4).image); }
    };
  }
  root.CardScene = Scene;
})(this);
