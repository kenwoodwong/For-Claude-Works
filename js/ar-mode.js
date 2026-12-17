/* AR screens: live camera (lock the card, then track it every frame) and photo (find the card in one picture).
 * Uses ar-tracker.js for the maths and OpenCV.js from a CDN, loaded only when an AR mode is chosen. */
(function (root) {
  'use strict';
  var CV_URL = 'https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js';
  var CARD_ASPECT = 85 / 55; // business-card size, portrait
  var REF_W = 300, PROC_LONG = 960;
  var $ = function (id) { return document.getElementById(id); };
  var AR = root.CardAR;
  var cam = null; // { video, stream, tracker, running, ... }

  // ----- the phone's own orientation (gyro + gravity, fused by the phone) -----
  // The table is level and the card does not move, so: tilt comes from gravity, and quick turns of the phone come from
  // the gyro. The camera only has to say where the card is and which way it points, and that is smoothed in a frame
  // fixed to the room, where it barely changes while the phone shakes.
  var ori = [], oriTest = null, motionOn = false; // ring buffer of { t, a, b, g } (ms, radians)
  function onOri(e) {
    if (e.beta == null || e.gamma == null) return;
    var D = Math.PI / 180, t = e.timeStamp || performance.now();
    ori.push({ t: t, a: (e.alpha || 0) * D, b: e.beta * D, g: e.gamma * D });
    if (ori.length > 90) ori.shift();
  }
  function wrapA(x) { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; }
  // camera -> room rotation (row-major 3x3). Room: z up. Camera: x right, y down, z forward (back camera).
  function rwcFrom(a, b, g) {
    var ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    var Rz = [ca, -sa, 0, sa, ca, 0, 0, 0, 1], Rx = [1, 0, 0, 0, cb, -sb, 0, sb, cb], Ry = [cg, 0, sg, 0, 1, 0, -sg, 0, cg];
    var sc = ((screen.orientation && screen.orientation.angle) || +root.orientation || 0) * Math.PI / 180, cs = Math.cos(sc), ss = Math.sin(sc);
    var S = [cs, ss, 0, -ss, cs, 0, 0, 0, 1], F = [1, 0, 0, 0, -1, 0, 0, 0, -1]; // screen -> phone, camera -> screen
    return mul(mul(mul(Rz, Rx), Ry), mul(S, F));
  }
  function mul(A, B) { var C = []; for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) C.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return C; }
  function rwcAt(t) { // orientation at time t, from the samples on either side
    if (oriTest) return oriTest(t);
    var n = ori.length; if (!n || performance.now() - ori[n - 1].t > 1000) return null;
    var i = n - 1; while (i > 0 && ori[i - 1].t >= t) i--;
    var B = ori[i], A = ori[Math.max(0, i - 1)], u = B.t > A.t ? Math.max(0, Math.min(1, (t - A.t) / (B.t - A.t))) : 1;
    if (t > ori[n - 1].t) { A = B = ori[n - 1]; u = 1; }
    return rwcFrom(A.a + wrapA(B.a - A.a) * u, A.b + wrapA(B.b - A.b) * u, A.g + (B.g - A.g) * u);
  }
  function gravAt(t) { var R = rwcAt(t); return R ? [-R[6], -R[7], -R[8]] : null; } // room "down" in camera coords
  function gravNow() { return gravAt(performance.now()); }
  // call from a tap (iPhone asks once for "motion and orientation"); without it the page uses the camera alone
  function askMotion() {
    if (motionOn || !root.DeviceOrientationEvent) return;
    var on = function () { motionOn = true; root.addEventListener('deviceorientation', onOri); };
    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
      try { DeviceOrientationEvent.requestPermission().then(function (r) { if (r === 'granted') on(); }, function () {}); } catch (e) { /* not allowed here */ }
    } else on();
  }
  function arPose(corners, aspect, t) {
    // OpenCV's IPPE plane solve when the library is in (2-3x steadier than the homography pose), else the homography
    var cv = root.cv && root.cv.Mat && root.cv.SOLVEPNP_IPPE != null ? root.cv : null;
    var p = (cv && AR.poseIPPE(cv, corners, 1, aspect, cam.K)) || AR.poseFromCorners(corners, 1, aspect, cam.K), g = t == null ? gravNow() : gravAt(t);
    return p && g ? AR.levelPose(p, corners, 1, aspect, g, 1) : p;
  }


  // ----- one overlay for every AR step -----
  function panel(text, buttons, opts) {
    opts = opts || {};
    var ov = $('arOv');
    ov.hidden = false; ov.classList.toggle('dim', !!opts.dim);
    $('arGuide').hidden = !opts.guide; $('arPick').hidden = !opts.pick;
    $('arTxt').textContent = text;
    var row = $('arBtns'); row.innerHTML = '';
    (buttons || []).forEach(function (b) {
      var el = document.createElement('button'); el.className = 'btn' + (b.primary ? '' : ' ghost'); el.textContent = b.label;
      el.onclick = b.fn; row.appendChild(el);
    });
    var first = row.querySelector('button'); if (first) first.focus();
  }
  function closePanel() { $('arOv').hidden = true; }

  // ----- OpenCV.js, loaded once -----
  var cvPromise = null;
  function loadCV() {
    // cv is itself a thenable whose then() hands back cv, so resolving a promise with it loops forever.
    // Wrap it in a plain object.
    if (root.cv && root.cv.Mat) return Promise.resolve({ cv: root.cv });
    if (cvPromise) return cvPromise;
    cvPromise = new Promise(function (res, rej) {
      var t0 = Date.now();
      panel('Loading the vision library (about 10 MB)…', [], { dim: true });
      var s = document.createElement('script'); s.src = CV_URL; s.async = true;
      s.onerror = function () { cvPromise = null; rej(new Error('The vision library did not load. Check the connection and try again.')); };
      document.head.appendChild(s);
      var iv = setInterval(function () {
        var secs = Math.round((Date.now() - t0) / 1000);
        if (root.cv && root.cv.Mat) { clearInterval(iv); res({ cv: root.cv }); return; }
        if (secs > 120) { clearInterval(iv); cvPromise = null; rej(new Error('The vision library took too long to load.')); return; }
        $('arTxt').textContent = 'Loading the vision library (about 10 MB)… ' + secs + ' s';
      }, 250);
    });
    return cvPromise;
  }

  function fail(msg, retry, back) {
    panel(msg, [{ label: 'Try again', primary: true, fn: retry }, { label: 'Back', fn: back }], { dim: true });
  }

  // ----- live camera -----
  function cameraAllowedHere() {
    var fp = document.permissionsPolicy || document.featurePolicy;
    try { if (fp && fp.allowsFeature) return fp.allowsFeature('camera'); } catch (e) { /* unknown */ }
    return true;
  }

  function camera(o) {
    var scene = o.scene;
    var back = function () { stop(); closePanel(); o.onCancel && o.onCancel(); };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !cameraAllowedHere()) return noCamera(o, back);
    panel('Opening the camera…', [], { dim: true });
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then(function (stream) {
        var v = document.createElement('video'); v.playsInline = true; v.muted = true; v.setAttribute('playsinline', ''); v.srcObject = stream;
        cam = { video: v, stream: stream, running: false };
        return v.play().then(function () { return new Promise(function (r) { if (v.videoWidth) r(); else v.onloadedmetadata = function () { r(); }; }); });
      })
      .then(function () {
        scene.setAR({ src: cam.video, srcW: cam.video.videoWidth, srcH: cam.video.videoHeight, cardW: 1, cardH: CARD_ASPECT });
        return loadCV();
      })
      .then(function (L) { lockScreen(L.cv, o, back); })
      .catch(function (e) {
        if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'NotFoundError' || e.name === 'NotReadableError')) { stop(); return noCamera(o, back); }
        fail(e && e.message ? e.message : 'Something went wrong while starting AR.', function () { camera(o); }, back);
      });
  }
  function noCamera(o, back) {
    panel('This page can’t open the live camera. Inside Claude, take a photo of your card instead. Live AR works when the same files are opened from an https website.',
      [{ label: 'Use a photo', primary: true, fn: function () { back(); $('photo').click(); } }, { label: 'Back', fn: back }], { dim: true });
  }

  // Live: look for the card by itself (any card-shaped rectangle, seen 3 times in a row), then lock on to it.
  // "Lock card" with the dashed box stays as a manual fallback.
  // Before the card is down: show the mat on the table at a typical phone angle, with Player 1's slot glowing.
  // When the card is found the mat glides onto it and the creatures pop up.
  function ghostCorners() {
    var v = cam.video, K = AR.guessK(v.videoWidth, v.videoHeight), a = -50 * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    var pose = { R: [1, 0, 0, 0, ca, -sa, 0, sa, ca], t: [0, 0.9, 5.2], K: K }, h = CARD_ASPECT / 2;
    return [[-.5, -h], [.5, -h], [.5, h], [-.5, h]].map(function (q) { var p = AR.projectCard(pose, q[0], q[1], 0); return [p[0], p[1]]; });
  }
  function lockScreen(cv, o, back) {
    var g = ghostCorners(); cam.ghost = g; cam.K = AR.guessK(cam.video.videoWidth, cam.video.videoHeight);
    o.scene.setGhost(true); o.scene.setARPose(AR.poseFromCorners(g, 1, CARD_ASPECT, cam.K));
    panel('Lay your card flat in the glowing slot, long side pointing away from you. Your creature pops up as soon as the camera sees it.', [
      { label: 'Lock card in the box', fn: function () { lock(cv, o, back); } },
      { label: 'Back', fn: back }], { guide: true });
    autoScan(cv, o, back);
  }
  function cardLike(q, w, h) {
    if (!AR.quadOk(q, w, h)) return false;
    var d = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    var s1 = (d(q[0], q[1]) + d(q[2], q[3])) / 2, s2 = (d(q[1], q[2]) + d(q[3], q[0])) / 2, r = Math.max(s1, s2) / Math.min(s1, s2);
    var area = 0; for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4]; area += a[0] * b[1] - b[0] * a[1]; }
    return r > 1.1 && r < 2.6 && Math.abs(area) / 2 > w * h * 0.012;
  }
  function autoScan(cv, o, back) {
    var v = cam.video, vw = v.videoWidth, vh = v.videoHeight, k = Math.min(1, 640 / Math.max(vw, vh));
    var pw = Math.round(vw * k), ph = Math.round(vh * k), c = document.createElement('canvas'); c.width = pw; c.height = ph;
    var x = c.getContext('2d', { willReadFrequently: true }), hits = [];
    cam.scanning = true;
    function close(a, b) { var s = Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]); return a.every(function (p, i) { return Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < s * 0.12; }); }
    (function tick() {
      if (!cam || !cam.scanning) return;
      var q = null;
      if (v.readyState >= 2) {
        x.drawImage(v, 0, 0, pw, ph);
        var m = cv.matFromImageData(x.getImageData(0, 0, pw, ph));
        try { q = AR.findCardQuad(cv, m); } catch (e) { q = null; } finally { m.delete(); }
        if (q && !cardLike(q, pw, ph)) q = null;
        if (q && gravNow()) { // still in a hand, or propped up: wait until it lies flat
          var pq = AR.poseFromCorners(q, 1, CARD_ASPECT, AR.guessK(pw, ph)), gg = gravNow();
          if (pq && pq.R[2] * gg[0] + pq.R[5] * gg[1] + pq.R[8] * gg[2] < 0.82) { q = null; hits = []; $('arTxt').textContent = 'Lay the card flat on the table first.'; }
        }
      }
      if (q) { hits = hits.length && close(hits[hits.length - 1], q) ? hits.concat([q]) : [q]; $('arTxt').textContent = 'Card found, hold still…'; }
      else hits = [];
      if (hits.length >= 3) { cam.scanning = false; lockQuad(cv, o, back, q.map(function (p) { return [p[0] / k, p[1] / k]; })); return; }
      cam.scanT = setTimeout(tick, 180);
    })();
  }
  function lockQuad(cv, o, back, corners) { // reference = the card itself, warped flat
    var v = cam.video, vw = v.videoWidth, vh = v.videoHeight, k = Math.min(1, 1280 / Math.max(vw, vh));
    var c = document.createElement('canvas'); c.width = Math.round(vw * k); c.height = Math.round(vh * k);
    var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(v, 0, 0, c.width, c.height);
    var rgba = cv.matFromImageData(x.getImageData(0, 0, c.width, c.height)), gray = new cv.Mat(), ref = new cv.Mat();
    var rh = Math.round(REF_W * CARD_ASPECT);
    var src = cv.matFromArray(4, 1, cv.CV_32FC2, [].concat.apply([], corners.map(function (p) { return [p[0] * k, p[1] * k]; })));
    var dst = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, REF_W, 0, REF_W, rh, 0, rh]), M = cv.getPerspectiveTransform(src, dst);
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY); cv.warpPerspective(gray, ref, M, new cv.Size(REF_W, rh));
    if (!cam.tracker) cam.tracker = AR.createTracker(cv);
    var r = cam.tracker.setReference(ref);
    [rgba, gray, ref, src, dst, M].forEach(function (mm) { mm.delete(); });
    if (!r.ok) { $('arTxt').textContent = 'That card is too plain to follow. Try one with more printing, or brighter light.'; setTimeout(function () { if (cam) autoScan(cv, o, back); }, 1200); return; }
    cam.aspect = CARD_ASPECT; cam.K = AR.guessK(vw, vh);
    closePanel(); o.scene.setGhost(false); startTracking(cv, o.scene, corners, cam.ghost);
    if (!cam.ghost) o.scene.setARPose(arPose(corners, CARD_ASPECT));
    o.onReady();
  }

  function lock(cv, o, back) {
    if (cam) { cam.scanning = false; clearTimeout(cam.scanT); }
    var v = cam.video, vw = v.videoWidth, vh = v.videoHeight;
    var W = innerWidth, H = innerHeight, s = Math.max(W / vw, H / vh), ox = (W - vw * s) / 2, oy = (H - vh * s) / 2;
    var g = $('arGuide').getBoundingClientRect();
    var sx = (g.left - ox) / s, sy = (g.top - oy) / s, sw = g.width / s, sh = g.height / s;
    var rh = Math.round(REF_W * sh / sw), c = document.createElement('canvas'); c.width = REF_W; c.height = rh;
    var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(v, sx, sy, sw, sh, 0, 0, REF_W, rh);
    var img = x.getImageData(0, 0, REF_W, rh), rgba = cv.matFromImageData(img), gray = new cv.Mat();
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
    if (!cam.tracker) cam.tracker = AR.createTracker(cv);
    var r = cam.tracker.setReference(gray); rgba.delete(); gray.delete();
    if (!r.ok) { $('arTxt').textContent = 'Not enough detail to lock on. Try brighter light, or a card with more printing, then tap Lock again.'; autoScan(cv, o, back); return; }
    cam.aspect = rh / REF_W; cam.K = AR.guessK(vw, vh);
    closePanel(); o.scene.setGhost(false); o.scene.setARPose(null); startTracking(cv, o.scene);
    o.onReady();
  }

  function startTracking(cv, scene, first, glideFrom) {
    // Full frame when the card is lost; otherwise only the area around where it was last seen, at higher detail.
    // A small card in a big frame gets few features of its own, so searching near it keeps the fit tight.
    var v = cam.video, vw = v.videoWidth, vh = v.videoHeight, k = Math.min(1, PROC_LONG / Math.max(vw, vh));
    var pw = Math.round(vw * k), ph = Math.round(vh * k);
    var pc = document.createElement('canvas'); pc.width = pw; pc.height = ph;
    var px = pc.getContext('2d', { willReadFrequently: true });
    var rc = document.createElement('canvas'), rx = rc.getContext('2d', { willReadFrequently: true });
    var rgba = new cv.Mat(ph, pw, cv.CV_8UC4), gray = new cv.Mat();
    var prev = first || null, misses = 0, lastEnd = 0;
    cam.running = true; cam.mats = [rgba, gray];
    function roiTrack(q) {
      var xs = q.map(function (p) { return p[0]; }), ys = q.map(function (p) { return p[1]; });
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      var m = 0.6 * Math.max(x1 - x0, y1 - y0);
      x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(vw, x1 + m); y1 = Math.min(vh, y1 + m);
      var bw = x1 - x0, bh = y1 - y0; if (bw < 40 || bh < 40) return null;
      var sc = Math.min(2, 640 / Math.max(bw, bh)), cw = Math.round(bw * sc), ch = Math.round(bh * sc);
      if (rc.width !== cw) rc.width = cw; if (rc.height !== ch) rc.height = ch;
      rx.drawImage(v, x0, y0, bw, bh, 0, 0, cw, ch);
      var m4 = cv.matFromImageData(rx.getImageData(0, 0, cw, ch)), g = new cv.Mat(), r = null;
      try { cv.cvtColor(m4, g, cv.COLOR_RGBA2GRAY); r = cam.tracker.track(g); } catch (e) { r = null; } finally { m4.delete(); g.delete(); }
      return r ? r.corners.map(function (p) { return [x0 + p[0] / sc, y0 + p[1] / sc]; }) : null;
    }
    function fullTrack() { // uses the frame step() already read into gray
      var r = null; try { r = cam.tracker.track(gray); } catch (e) { r = null; }
      return r ? r.corners.map(function (p) { return [p[0] / k, p[1] / k]; }) : null;
    }
    // Between feature matches, follow the card's own texture from frame to frame (optical flow). That is what
    // keeps it steady: matching from scratch every frame wobbles by a few pixels, following points does not.
    // A full match still runs every few frames to stop slow drift, and whenever the flow loses the card.
    var fl = { prevG: null, pts: null, n: 0, since: 0, miss: 0 }, lk = { win: new cv.Size(21, 21), crit: new cv.TermCriteria(cv.TermCriteria_EPS | cv.TermCriteria_COUNT, 20, 0.03) };
    var filt = oneEuro(1.2, 0.015, 1.0), smoothC = null;
    var glide = glideFrom ? { from: glideFrom, t0: 0 } : null; // the mat glides from the slot onto the real card
    // when was the frame being processed taken? requestVideoFrameCallback says (iPhone Safari 15.4+); else a guess
    var frameT = null, vfDelay = 0;
    if (v.requestVideoFrameCallback) {
      var onVF = function (now, md) {
        if (md && md.captureTime != null) { frameT = md.captureTime; vfDelay = 0; }
        else { frameT = md && md.presentationTime != null ? md.presentationTime : now; vfDelay = 35; }
        if (cam && cam.running) v.requestVideoFrameCallback(onVF);
      };
      v.requestVideoFrameCallback(onVF);
    }
    function frameTime() { return frameT != null ? frameT - vfDelay : performance.now() - 60; }
    // the card in the room: which way it points (psi) and where it is from the phone (p, room axes); both stay put
    // while the phone shakes, so they can be smoothed hard without lag. The phone's own turn is added back on drawing.
    var room = null, fPsi = oneEuro(0.5, 1.2, 1.0), fP = oneEuro(3, 6, 1.0);
    // the sensor and the camera are not in step; try a few delays and keep the one under which the card moves least
    var TDS = [0, 20, 40, 60, 80, 110], tdScore = TDS.map(function () { return 0; }), tdPrev = TDS.map(function () { return null; }), td = 40;
    // the camera's zoom (focal length) is not told to web pages: learn it, by finding the zoom under which the card's
    // tilt from the image agrees with gravity. Only while the phone is still and the card is seen at an angle.
    var FS = [], fsc = []; for (var fi = 0; fi <= 10; fi++) { FS.push(0.6 + fi * 0.05); fsc.push(0); }
    var fN = 0, fUp = 0, LONG = Math.max(vw, vh);
    function learnFocal(corners, aspect, ft) {
      var R0 = rwcAt(ft), R1 = rwcAt(ft - 80); if (!R0 || !R1) return;
      if (Math.abs(R0[6] - R1[6]) + Math.abs(R0[7] - R1[7]) + Math.abs(R0[8] - R1[8]) + Math.abs(R0[0] - R1[0]) > 0.02) return;
      var g = [-R0[6], -R0[7], -R0[8]], p0 = AR.poseFromCorners(corners, 1, aspect, cam.K);
      if (!p0 || p0.R[8] > 0.9) return; // nearly head-on: the zoom cannot be told apart
      FS.forEach(function (f, i) {
        var p = AR.poseFromCorners(corners, 1, aspect, { fx: f * LONG, fy: f * LONG, cx: vw / 2, cy: vh / 2 });
        if (p) fsc[i] = fsc[i] * 0.98 + (1 - (p.R[2] * g[0] + p.R[5] * g[1] + p.R[8] * g[2]));
      });
      if (++fN < 90 || fUp) return; // decide once, early, while the phone is still: every change nudges the scene
      var b = 0; fsc.forEach(function (x, i) { if (x < fsc[b]) b = i; });
      var f = FS[b]; if (b > 0 && b < FS.length - 1) { var den = fsc[b - 1] - 2 * fsc[b] + fsc[b + 1]; if (den > 0) f += 0.025 * (fsc[b - 1] - fsc[b + 1]) / den; }
      fUp = 1; if (Math.abs(f * LONG - cam.K.fx) < 0.06 * cam.K.fx) return; // the guess is close enough: keep it
      var fx = f * LONG; cam.K = { fx: fx, fy: fx, cx: cam.K.cx, cy: cam.K.cy }; cam.focal = fx / LONG;
    }
    function roomOf(pose, R) { // camera pose -> { psi, p } in the room
      var x = [R[0] * pose.R[0] + R[1] * pose.R[3] + R[2] * pose.R[6], R[3] * pose.R[0] + R[4] * pose.R[3] + R[5] * pose.R[6]];
      var t = pose.t; return { psi: Math.atan2(x[1], x[0]), p: [R[0] * t[0] + R[1] * t[1] + R[2] * t[2], R[3] * t[0] + R[4] * t[1] + R[5] * t[2], R[6] * t[0] + R[7] * t[1] + R[8] * t[2]] };
    }
    function poseOf(st, R) { // { psi, p } -> camera pose, card lying flat
      var c = Math.cos(st.psi), sn = Math.sin(st.psi), W = [[c, sn, 0], [sn, -c, 0], [0, 0, -1]]; // card X, Y, Z in the room
      var col = W.map(function (w) { return [R[0] * w[0] + R[3] * w[1] + R[6] * w[2], R[1] * w[0] + R[4] * w[1] + R[7] * w[2], R[2] * w[0] + R[5] * w[1] + R[8] * w[2]]; });
      var p = st.p, t = [R[0] * p[0] + R[3] * p[1] + R[6] * p[2], R[1] * p[0] + R[4] * p[1] + R[7] * p[2], R[2] * p[0] + R[5] * p[1] + R[8] * p[2]];
      return { R: [col[0][0], col[1][0], col[2][0], col[0][1], col[1][1], col[2][1], col[0][2], col[1][2], col[2][2]], t: t, K: cam.K, leveled: true };
    }
    function roomUpdate(pose, ft, now) { // one camera measurement into the room filter; false = rejected as a glitch
      var turning = false, R0 = rwcAt(ft), R1 = rwcAt(ft - 60);
      if (R0 && R1) turning = Math.acos(Math.min(1, (R0[0] * R1[0] + R0[4] * R1[4] + R0[8] * R1[8] + R0[1] * R1[1] + R0[3] * R1[3] + R0[2] * R1[2] + R0[6] * R1[6] + R0[5] * R1[5] + R0[7] * R1[7] - 1) / 2)) > 0.02;
      if (turning) TDS.forEach(function (d, i) { // under the right delay, the card stays put while the phone turns
        var Rd = rwcAt(ft - d); if (!Rd) return; var m = roomOf(pose, Rd), q = tdPrev[i];
        if (q) tdScore[i] = tdScore[i] * 0.97 + Math.abs(wrapA(m.psi - q.psi)) * 3 + Math.hypot(m.p[0] - q.p[0], m.p[1] - q.p[1], m.p[2] - q.p[2]) / Math.max(1, Math.hypot(q.p[0], q.p[1], q.p[2]));
        tdPrev[i] = m;
      });
      else tdPrev = TDS.map(function () { return null; });
      var best = 0; tdScore.forEach(function (x, i) { if (x < tdScore[best]) best = i; }); if (tdScore[best] > 0) td = TDS[best];
      var R = rwcAt(ft - td); if (!R) return false;
      var m = roomOf(pose, R);
      if (room) {
        var dpsi = wrapA(m.psi - room.psi), dp = Math.hypot(m.p[0] - room.p[0], m.p[1] - room.p[1], m.p[2] - room.p[2]), L = Math.hypot(room.p[0], room.p[1], room.p[2]);
        if (Math.abs(dpsi) > 0.3 || dp > 0.25 * L) { if (++room.bad < 3) return false; room = null; } // one odd frame: skip it
        else m.psi = room.psi + dpsi; // keep psi continuous
      }
      if (!room) { fPsi.reset(); fP.reset(); }
      var a = fPsi.step([[m.psi, 0]], now / 1000)[0][0], b = fP.step([[m.p[0], m.p[1]], [m.p[2], 0]], now / 1000);
      room = { psi: a, p: [b[0][0], b[0][1], b[1][0]], bad: 0 };
      return true;
    }
    cam.mats.push({ delete: function () { if (fl.prevG) fl.prevG.delete(); if (fl.pts) fl.pts.delete(); } });
    function seed(g, q) { // corners to follow, inside the card only
      if (fl.pts) { fl.pts.delete(); fl.pts = null; }
      var mask = cv.Mat.zeros(g.rows, g.cols, cv.CV_8UC1), poly = cv.matFromArray(4, 1, cv.CV_32SC2, [].concat.apply([], q.map(function (p) { return [Math.round(p[0] * k), Math.round(p[1] * k)]; })));
      var pv = new cv.MatVector(); pv.push_back(poly); cv.fillPoly(mask, pv, new cv.Scalar(255));
      var out = new cv.Mat(); cv.goodFeaturesToTrack(g, out, 150, 0.01, 6, mask, 5);
      mask.delete(); poly.delete(); pv.delete();
      if (out.rows >= 12) { fl.pts = out; fl.n = out.rows; } else { out.delete(); fl.n = 0; }
    }
    function flow(g, q) { // previous corners -> corners now, or null if the card's points were lost
      if (!fl.prevG || !fl.pts || fl.n < 12) return null;
      var nxt = new cv.Mat(), st1 = new cv.Mat(), er1 = new cv.Mat(), back = new cv.Mat(), st2 = new cv.Mat(), er2 = new cv.Mat(), res = null;
      try {
        cv.calcOpticalFlowPyrLK(fl.prevG, g, fl.pts, nxt, st1, er1, lk.win, 3, lk.crit);
        cv.calcOpticalFlowPyrLK(g, fl.prevG, nxt, back, st2, er2, lk.win, 3, lk.crit); // forward-backward check
        var a = [], b = [], P = fl.pts.data32F, N = nxt.data32F, B = back.data32F;
        for (var i = 0; i < fl.n; i++) {
          if (!st1.data[i] || !st2.data[i]) continue;
          if (Math.hypot(B[i * 2] - P[i * 2], B[i * 2 + 1] - P[i * 2 + 1]) > 1.0) continue;
          a.push(P[i * 2], P[i * 2 + 1]); b.push(N[i * 2], N[i * 2 + 1]);
        }
        var good = a.length / 2;
        if (good >= 12) {
          var am = cv.matFromArray(good, 1, cv.CV_32FC2, a), bm = cv.matFromArray(good, 1, cv.CV_32FC2, b), mk = new cv.Mat();
          var Hm = cv.findHomography(am, bm, cv.RANSAC, 2.5, mk), inl = 0, keep = [];
          for (i = 0; i < mk.rows; i++) if (mk.data[i]) { inl++; keep.push(b[i * 2], b[i * 2 + 1]); }
          if (!Hm.empty() && inl >= 10) {
            var H = Array.prototype.slice.call(Hm.data64F);
            res = q.map(function (p) { var r = AR.applyH(H, p[0] * k, p[1] * k); return [r[0] / k, r[1] / k]; });
            fl.pts.delete(); fl.pts = cv.matFromArray(keep.length / 2, 1, cv.CV_32FC2, keep); fl.n = keep.length / 2;
          }
          am.delete(); bm.delete(); mk.delete(); Hm.delete();
        }
      } finally { nxt.delete(); st1.delete(); er1.delete(); back.delete(); st2.delete(); er2.delete(); }
      return res;
    }
    function step(t) {
      if (!cam || !cam.running) return;
      if (t - lastEnd > 25 && v.readyState >= 2) {
        px.drawImage(v, 0, 0, pw, ph);
        rgba.data.set(px.getImageData(0, 0, pw, ph).data);
        cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
        var size = prev ? Math.hypot(prev[1][0] - prev[0][0], prev[1][1] - prev[0][1]) : 0;
        var c = prev ? flow(gray, prev) : null;
        fl.since++;
        if (!c || fl.since >= 8 || fl.n < 40) { // fresh match: to correct drift, or because the flow lost the card
          var m = (prev && roiTrack(prev)) || fullTrack();
          if (m && !prev) m = roiTrack(m) || m; // just found again: look closer around it straight away
          if (m && c) {
            var d = Math.max.apply(null, m.map(function (p, i) { return Math.hypot(p[0] - c[i][0], p[1] - c[i][1]); }));
            // close: pull the flow towards the match; far: the flow drifted, take the match
            var wgt = d < size * 0.04 ? 0.25 : d < size * 0.12 ? 0.6 : 1; c = c.map(function (p, i) { return [p[0] + (m[i][0] - p[0]) * wgt, p[1] + (m[i][1] - p[1]) * wgt]; });
          } else if (m) c = m;
          if (m) { fl.miss = 0; seed(gray, c); fl.since = 0; }
          else if (c) { // the flow still has something, but the card itself was not recognised: try again soon, give up after 3 tries
            if (++fl.miss >= 3) c = null; else fl.since = 4;
          }
        }
        if (fl.prevG) fl.prevG.delete(); fl.prevG = gray.clone();
        var ft = frameTime(), useRoom = !!rwcAt(ft);
        if (c) {
          if (!smoothC) filt.reset();
          smoothC = useRoom ? c : filt.step(c, t / 1000); // with the phone's sensor the smoothing happens in the room instead
          prev = c; misses = 0;
          var out = smoothC;
          if (glide) {
            if (!glide.t0) glide.t0 = t;
            var u = Math.min(1, (t - glide.t0) / 450), e = 1 - Math.pow(1 - u, 3);
            out = smoothC.map(function (p, i) { return [glide.from[i][0] + (p[0] - glide.from[i][0]) * e, glide.from[i][1] + (p[1] - glide.from[i][1]) * e]; });
            if (u >= 1) glide = null;
          }
          var pose = arPose(out, cam.aspect, ft - td);
          if (pose && useRoom) learnFocal(out, cam.aspect, ft - td);
          if (pose && useRoom && !glide) { if (roomUpdate(pose, ft, t) || !room) { /* drawn below */ } }
          else if (pose) { room = null; scene.setARPose(pose); }
        } else if (++misses > 4) { scene.setARPose(null); prev = null; smoothC = null; room = null; if (fl.pts) { fl.pts.delete(); fl.pts = null; } fl.n = 0; }
        var md = document.body.dataset.mode; $('arLost').hidden = scene.arVisible || (md !== 'attack' && md !== 'defend' && md !== 'viewer' && md !== 'intro' && md !== 'result');
        lastEnd = performance.now();
      }
      if (room && misses === 0) { var Rn = rwcAt(frameTime() - td); if (Rn) scene.setARPose(poseOf(room, Rn)); }
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  // One Euro filter on the 8 corner numbers: still hands -> heavy smoothing, fast moves -> little lag
  function oneEuro(minCut, beta, dCut) {
    var x = null, dx = null, tPrev = 0;
    function alpha(cut, dt) { var tau = 1 / (2 * Math.PI * cut); return 1 / (1 + tau / dt); }
    return {
      reset: function () { x = null; },
      step: function (c, t) {
        var v = [].concat.apply([], c);
        if (!x) { x = v.slice(); dx = v.map(function () { return 0; }); tPrev = t; }
        else {
          var dt = Math.max(1 / 120, Math.min(0.25, t - tPrev)); tPrev = t;
          for (var i = 0; i < v.length; i++) {
            var d = (v[i] - x[i]) / dt, ad = alpha(dCut, dt); dx[i] = dx[i] + ad * (d - dx[i]);
            var a = alpha(minCut + beta * Math.abs(dx[i]), dt); x[i] = x[i] + a * (v[i] - x[i]);
          }
        }
        return [[x[0], x[1]], [x[2], x[3]], [x[4], x[5]], [x[6], x[7]]];
      }
    };
  }

  // ----- photo -----
  function photo(file, o) {
    var scene = o.scene, back = function () { closePanel(); o.onCancel && o.onCancel(); };
    var url = URL.createObjectURL(file), img = new Image();
    panel('Reading the photo…', [], { dim: true });
    img.onerror = function () { fail('That file could not be read as a photo.', back, back); };
    img.onload = function () {
      var long = Math.max(img.naturalWidth, img.naturalHeight), k = Math.min(1, 1600 / long);
      var c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      loadCV().then(function (L) {
        var cv = L.cv, m = cv.matFromImageData(x.getImageData(0, 0, c.width, c.height)), q = null;
        try { q = AR.findCardQuad(cv, m); } finally { m.delete(); }
        var go = function (corners) {
          var pose = AR.poseFromCorners(corners, 1, CARD_ASPECT, AR.guessK(c.width, c.height));
          if (!pose) return pickCorners(c, go, back);
          stop(); scene.setAR({ src: c, srcW: c.width, srcH: c.height, cardW: 1, cardH: CARD_ASPECT, fitCard: true });
          scene.setARPose(pose); closePanel(); o.onReady();
        };
        if (q) go(q); else pickCorners(c, go, back);
      }).catch(function (e) { fail(e.message, function () { photo(file, o); }, back); });
    };
    img.src = url;
  }

  // tap the four corners when the card can't be found automatically
  function pickCorners(src, done, back) {
    var cv = $('arPick'), pts = [];
    panel('I couldn’t find the card. Tap its four corners.', [
      { label: 'Undo', fn: function () { pts.pop(); draw(); } }, { label: 'Back', fn: back }], { pick: true, dim: true });
    var dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    var x = cv.getContext('2d'), s = Math.min(W / src.width, (H * 0.78) / src.height), ox = (W - src.width * s) / 2, oy = 12;
    function draw() {
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
      x.drawImage(src, ox, oy, src.width * s, src.height * s);
      x.strokeStyle = '#3de0ff'; x.fillStyle = '#3de0ff'; x.lineWidth = 2;
      x.beginPath(); pts.forEach(function (p, i) { var X = ox + p[0] * s, Y = oy + p[1] * s; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); if (pts.length === 4) x.closePath(); x.stroke();
      pts.forEach(function (p) { x.beginPath(); x.arc(ox + p[0] * s, oy + p[1] * s, 7, 0, Math.PI * 2); x.fill(); });
    }
    cv.onpointerdown = function (e) {
      if (pts.length >= 4) return;
      var r = cv.getBoundingClientRect(), px = (e.clientX - r.left - ox) / s, py = (e.clientY - r.top - oy) / s;
      if (px < 0 || py < 0 || px > src.width || py > src.height) return;
      pts.push([px, py]); draw();
      if (pts.length === 4) setTimeout(function () { var q = AR.orderCorners(pts); if (AR.quadOk(q, src.width, src.height)) done(q); else { pts = []; draw(); $('arTxt').textContent = 'Those corners don’t make a card shape. Tap the four corners again.'; } }, 250);
    };
    draw();
  }

  function stop() {
    if (!cam) return;
    cam.running = false; cam.scanning = false; clearTimeout(cam.scanT);
    if (cam.stream) cam.stream.getTracks().forEach(function (t) { t.stop(); });
    if (cam.tracker) cam.tracker.delete();
    if (cam.mats) cam.mats.forEach(function (m) { m.delete(); });
    cam = null; $('arLost').hidden = true;
  }

  root.CardARMode = { camera: camera, photo: photo, stop: stop, loadCV: loadCV, askMotion: askMotion, setTestOrientation: function (f) { oriTest = f; }, get leveled() { return !!gravNow(); }, get focal() { return cam && cam.focal; }, get live() { return !!(cam && cam.running); } };
})(this);
