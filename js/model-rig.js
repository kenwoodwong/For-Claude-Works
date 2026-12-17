/* 3D creature from a rigged .glb (for example Grok's moss_newt_walkcycle.glb).
 * three.js loads the file and draws the real mesh with its own materials and textures (WebGL, one shared
 * renderer). The scene composites that picture into its 2D canvas, so it works in table mode and in AR alike.
 * Clips the file already has are used by name. Battle moves it lacks are added on the bones here
 * (see MOTIONS.md). If WebGL is missing, the model falls back to a coloured point cloud.
 * window.CardModel: load(arrayBuffer, opts) -> Promise<rig>, setLib(THREE, GLTFLoader, RoomEnvironment). */
(function (root) {
  'use strict';
  var V = '0.170.0';
  var THREE_URL = 'https://cdn.jsdelivr.net/npm/three@' + V + '/+esm';
  var JSM = 'https://cdn.jsdelivr.net/npm/three@' + V + '/examples/jsm/';
  var GLTF_URL = JSM + 'loaders/GLTFLoader.js/+esm', ROOM_URL = JSM + 'environments/RoomEnvironment.js/+esm';
  var libP = null;
  function setLib(T, Loader, Room) { libP = Promise.resolve({ T: T, Loader: Loader, Room: Room || null }); }
  function loadLib() {
    if (!libP) libP = Promise.all([import(THREE_URL), import(GLTF_URL), import(ROOM_URL).catch(function () { return null; })])
      .then(function (m) { return { T: m[0], Loader: m[1].GLTFLoader, Room: m[2] && m[2].RoomEnvironment }; })
      .catch(function (e) { libP = null; throw new Error('The 3D library did not load. Check the connection and try again.'); });
    return libP;
  }

  // ---- one WebGL renderer shared by every model (phones allow only a few GL contexts) ----
  var GLR = null, makeGL = null;
  function setRenderer(fn) { makeGL = fn; GLR = null; } // tests: fn(T) -> { r: WebGLRenderer, cv, after() -> image }
  function glr(T, Room) {
    if (GLR !== null) return GLR || null;
    try {
      var G = makeGL ? makeGL(T) : null;
      if (!G) {
        var cv = document.createElement('canvas');
        var r = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: true });
        G = { r: r, cv: cv };
      }
      var R = G.r;
      R.setClearColor(0x000000, 0); R.outputColorSpace = T.SRGBColorSpace;
      R.toneMapping = T.NeutralToneMapping || T.ACESFilmicToneMapping; R.toneMappingExposure = 1.1;
      var sc = new T.Scene();
      if (Room) { try { var pm = new T.PMREMGenerator(R); sc.environment = pm.fromScene(new Room(), 0.04).texture; pm.dispose(); } catch (e) { sc.environment = null; } }
      // lights live in camera space: a soft sky from above and a key light from the upper right, in front
      sc.add(new T.HemisphereLight(0xffffff, 0x3a4250, sc.environment ? 0.7 : 1.6));
      var key = new T.DirectionalLight(0xffffff, 1.7); key.position.set(0.7, 1.3, 0.8); sc.add(key);
      var rim = new T.DirectionalLight(0xbfe9ff, 0.6); rim.position.set(-0.8, 0.6, -1); sc.add(rim);
      G.sc = sc; G.cam = new T.Camera();
      GLR = G;
    } catch (e) { GLR = false; }
    return GLR || null;
  }

  // Battle actions and the clip names that count for each (first match wins). Grok can add clips with these names.
  var CLIP_NAMES = {
    idle: /idle|breath|stand/i, walk: /walk|run|move|step/i,
    pounce: /pounce|jump|leap/i, snap: /snap|bite/i, feint: /feint|fake/i,
    guard: /guard|block|defen[cs]e/i, dodge: /dodge|evade|hop/i, counter: /counter|tail.?(whip|swipe)|spin/i,
    hit: /hit|hurt|damage|flinch/i, ko: /\bko\b|die|death|faint|defeat/i, win: /win|victory|cheer|happy/i
  };
  var ACTIONS = ['idle', 'walk', 'pounce', 'snap', 'feint', 'guard', 'dodge', 'counter', 'hit', 'ko', 'win'];

  function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm3(a) { var l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; }
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function sm(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  // which compression extensions a .glb uses (read from its JSON chunk)
  function glbExtensions(buf) {
    try {
      var dv = new DataView(buf);
      if (dv.getUint32(0, true) !== 0x46546C67) return [];
      var len = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len)));
      return json.extensionsUsed || [];
    } catch (e) { return []; }
  }
  function load(buf, opts) {
    opts = opts || {};
    var ext = glbExtensions(buf), Lib = null;
    return loadLib().then(function (L) {
      Lib = L;
      var loader = new L.Loader(), extra = [];
      if (ext.indexOf('EXT_meshopt_compression') >= 0 && !L.meshopt) extra.push(import(JSM + 'libs/meshopt_decoder.module.js/+esm').then(function (m) { L.meshopt = m.MeshoptDecoder; }));
      if (ext.indexOf('KHR_draco_mesh_compression') >= 0 && !L.draco) extra.push(import(JSM + 'loaders/DRACOLoader.js/+esm').then(function (m) { L.draco = new m.DRACOLoader().setDecoderPath(JSM + 'libs/draco/gltf/'); }));
      return Promise.all(extra).catch(function () { throw new Error('This model is compressed and the decoder did not load. Export it again without Draco or meshopt compression.'); })
        .then(function () { if (L.meshopt) loader.setMeshoptDecoder(L.meshopt); if (L.draco) loader.setDRACOLoader(L.draco); return loader; });
    }).then(function (loader) {
      return new Promise(function (res, rej) {
        loader.parse(buf, '', function (g) { try { res(build(g, Lib.T, opts, Lib)); } catch (e) { rej(e); } },
          function (e) { rej(new Error('This file could not be read as a .glb model.' + (e && e.message ? ' ' + e.message : '') + (ext.indexOf('KHR_draco_mesh_compression') >= 0 ? ' It uses Draco compression; exporting it again without compression should fix this.' : ''))); });
      });
    });
  }

  function mats(o) { return Array.isArray(o.material) ? o.material : [o.material]; }

  function build(gltf, T, opts, Lib) {
    var top = gltf.scene || (gltf.scenes && gltf.scenes[0]);
    if (!top) throw new Error('This file has no scene.');
    top.updateMatrixWorld(true);
    var meshes = [], bones = [], skinnedN = 0, triN = 0, vertN = 0, texN = 0;
    top.traverse(function (o) {
      if (o.isMesh && o.geometry && o.geometry.attributes.position) {
        meshes.push(o); o.frustumCulled = false; if (o.isSkinnedMesh) skinnedN++;
        var g = o.geometry; vertN += g.attributes.position.count; triN += (g.index ? g.index.count : g.attributes.position.count) / 3;
        if (mats(o).some(function (m) { return m && m.map; })) texN++;
      }
      if (o.isBone) bones.push(o);
    });
    if (!meshes.length) throw new Error('This file has no mesh to show.');
    var clips = (gltf.animations || []).filter(function (c) { return c.duration > 0; });

    // ---- which battle action each clip serves ----
    var clipFor = {};
    ACTIONS.forEach(function (a) { var c = clips.filter(function (k) { return CLIP_NAMES[a].test(k.name); })[0]; if (c) clipFor[a] = c; });
    if (!clipFor.walk && clips.length === 1 && !Object.keys(clipFor).length) clipFor.walk = clips[0]; // one unnamed clip: treat as the walk

    // ---- rest pose of every bone, so procedural offsets never pile up ----
    var rest = bones.map(function (b) { return { b: b, q: b.quaternion.clone(), p: b.position.clone(), s: b.scale.clone() }; });
    var mixer = clips.length ? new T.AnimationMixer(top) : null, playing = {}, current = null;
    function actionOf(clip) { if (!playing[clip.uuid]) playing[clip.uuid] = mixer.clipAction(clip); return playing[clip.uuid]; }

    // ---- named bones for procedural moves (found by name, else by position) ----
    var facing = (opts.facing || 0) * Math.PI / 180;
    var F = new T.Vector3(Math.sin(facing), 0, Math.cos(facing)), U = new T.Vector3(0, 1, 0), S = new T.Vector3().crossVectors(U, F);
    var B = findBones(bones, T, S);

    // ---- surface samples (area weighted) and the vertices they need ----
    var nPts = opts.points || 2600, rand = rng(12345);
    var areas = [], tris = [], total = 0, va = new T.Vector3(), vb = new T.Vector3(), vc = new T.Vector3();
    meshes.forEach(function (o, mi) {
      var g = o.geometry, P = g.attributes.position, I = g.index, n = (I ? I.count : P.count) / 3;
      for (var t = 0; t < n; t++) {
        var a = I ? I.getX(t * 3) : t * 3, b = I ? I.getX(t * 3 + 1) : t * 3 + 1, c = I ? I.getX(t * 3 + 2) : t * 3 + 2;
        va.fromBufferAttribute(P, a).applyMatrix4(o.matrixWorld); vb.fromBufferAttribute(P, b).applyMatrix4(o.matrixWorld); vc.fromBufferAttribute(P, c).applyMatrix4(o.matrixWorld);
        var ar = vb.sub(va).cross(vc.sub(va)).length() / 2;
        if (!(ar > 0)) continue;
        total += ar; areas.push(total); tris.push(mi, a, b, c);
      }
    });
    if (!total) throw new Error('The model has no visible surface.');
    var used = {}, usedM = [], usedI = [], samp = new Int32Array(nPts * 3), wts = new Float32Array(nPts * 3), colRGB = new Float32Array(nPts * 3);
    function slot(mi, vi) { var k = mi + ':' + vi; if (used[k] === undefined) { used[k] = usedM.length; usedM.push(mi); usedI.push(vi); } return used[k]; }
    var texCache = [];
    function texData(map) {
      for (var i = 0; i < texCache.length; i++) if (texCache[i].map === map) return texCache[i].d;
      var d = null;
      try {
        var im = map.image, w = im && (im.width || im.videoWidth), h = im && (im.height || im.videoHeight);
        if (w && h && typeof document !== 'undefined') {
          var k = Math.min(1, 256 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
          var x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height); d = { w: c.width, h: c.height, px: x.getImageData(0, 0, c.width, c.height).data };
        }
      } catch (e) { d = null; }
      texCache.push({ map: map, d: d }); return d;
    }
    var tmpC = new T.Color();
    for (var s = 0; s < nPts; s++) {
      var r = rand() * total, lo = 0, hi = areas.length - 1;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (areas[mid] < r) lo = mid + 1; else hi = mid; }
      var mi = tris[lo * 4], ia = tris[lo * 4 + 1], ib = tris[lo * 4 + 2], ic = tris[lo * 4 + 3];
      var u1 = rand(), u2 = rand(); if (u1 + u2 > 1) { u1 = 1 - u1; u2 = 1 - u2; }
      var w0 = 1 - u1 - u2;
      samp[s * 3] = slot(mi, ia); samp[s * 3 + 1] = slot(mi, ib); samp[s * 3 + 2] = slot(mi, ic);
      wts[s * 3] = w0; wts[s * 3 + 1] = u1; wts[s * 3 + 2] = u2;
      // colour: texture at the uv, else vertex colour, else material colour
      var o = meshes[mi], g = o.geometry, mat = mats(o)[0] || {}, col = [0.62, 0.78, 0.55];
      if (mat.color) col = [mat.color.r, mat.color.g, mat.color.b];
      var C0 = g.attributes.color, UV = g.attributes.uv, td = mat.map && UV ? texData(mat.map) : null;
      if (td) {
        var tu = UV.getX(ia) * w0 + UV.getX(ib) * u1 + UV.getX(ic) * u2, tv = UV.getY(ia) * w0 + UV.getY(ib) * u1 + UV.getY(ic) * u2;
        tu -= Math.floor(tu); tv -= Math.floor(tv);
        var px = Math.min(td.w - 1, (tu * td.w) | 0), py = Math.min(td.h - 1, (tv * td.h) | 0), q = (py * td.w + px) * 4;
        tmpC.setRGB(td.px[q] / 255, td.px[q + 1] / 255, td.px[q + 2] / 255, T.SRGBColorSpace); // back to linear, mat.color is linear
        col = [tmpC.r * col[0], tmpC.g * col[1], tmpC.b * col[2]];
      } else if (C0) {
        col = [col[0] * (C0.getX(ia) * w0 + C0.getX(ib) * u1 + C0.getX(ic) * u2), col[1] * (C0.getY(ia) * w0 + C0.getY(ib) * u1 + C0.getY(ic) * u2), col[2] * (C0.getZ(ia) * w0 + C0.getZ(ib) * u1 + C0.getZ(ic) * u2)];
      }
      tmpC.setRGB(col[0], col[1], col[2]); var sr = tmpC.getStyle(T.SRGBColorSpace).match(/[\d.]+/g); // linear -> sRGB 0..255
      colRGB[s * 3] = +sr[0]; colRGB[s * 3 + 1] = +sr[1]; colRGB[s * 3 + 2] = +sr[2];
    }
    // colour buckets for the scene (it fills one path per bucket)
    var cols = [], bucketOf = {}, bsum = [], bidx = new Uint16Array(nPts);
    for (s = 0; s < nPts; s++) {
      var key = (colRGB[s * 3] >> 5) + ',' + (colRGB[s * 3 + 1] >> 5) + ',' + (colRGB[s * 3 + 2] >> 5);
      if (bucketOf[key] === undefined) { bucketOf[key] = bsum.length; bsum.push([0, 0, 0, 0]); }
      var bk = bsum[bucketOf[key]]; bk[0] += colRGB[s * 3]; bk[1] += colRGB[s * 3 + 1]; bk[2] += colRGB[s * 3 + 2]; bk[3]++; bidx[s] = bucketOf[key];
    }
    bsum.forEach(function (b) { cols.push([b[0] / b[3], b[1] / b[3], b[2] / b[3]]); });

    // ---- skinning on the CPU, only for the vertices the samples use ----
    var nU = usedM.length, wp = new Float32Array(nU * 3), v = new T.Vector3();
    function skinAll() {
      top.updateMatrixWorld(true);
      for (var i = 0; i < nU; i++) {
        var o = meshes[usedM[i]]; v.fromBufferAttribute(o.geometry.attributes.position, usedI[i]);
        if (o.isSkinnedMesh) o.applyBoneTransform(usedI[i], v);
        v.applyMatrix4(o.matrixWorld); wp[i * 3] = v.x; wp[i * 3 + 1] = v.y; wp[i * 3 + 2] = v.z;
      }
    }
    // normalise from the rest pose: feet on y = 0, height 1, facing +x (the scene's creature frame)
    skinAll();
    var mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (var i2 = 0; i2 < nU; i2++) for (var k2 = 0; k2 < 3; k2++) { mn[k2] = Math.min(mn[k2], wp[i2 * 3 + k2]); mx[k2] = Math.max(mx[k2], wp[i2 * 3 + k2]); }
    var size = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], H = size[1] || 1, sc = 1 / Math.max(H, Math.max(size[0], size[2]) / 1.4), // long creatures are scaled to fit beside the card
         cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2, fy = mn[1];
    var out = new Float32Array(nPts * 4);
    function toPoints() {
      for (var s = 0; s < nPts; s++) {
        var a = samp[s * 3] * 3, b = samp[s * 3 + 1] * 3, c = samp[s * 3 + 2] * 3, w0 = wts[s * 3], w1 = wts[s * 3 + 1], w2 = wts[s * 3 + 2];
        var X = (wp[a] * w0 + wp[b] * w1 + wp[c] * w2 - cx) * sc, Y = (wp[a + 1] * w0 + wp[b + 1] * w1 + wp[c + 1] * w2 - fy) * sc, Z = (wp[a + 2] * w0 + wp[b + 2] * w1 + wp[c + 2] * w2 - cz) * sc;
        out[s * 4] = X * F.x + Z * F.z;            // forward -> scene +x
        out[s * 4 + 1] = Y;
        out[s * 4 + 2] = -(X * S.x + Z * S.z);     // model left -> scene -z
        out[s * 4 + 3] = bidx[s];
      }
      return out;
    }
    toPoints();
    var restPts = new Float32Array(out);

    // ---- per-frame update: clips first, then procedural bone offsets ----
    var qd = new T.Quaternion(), qp = new T.Quaternion(), qa = new T.Quaternion(), ax = new T.Vector3();
    function rot(bone, axis, ang) { // rotate a bone about a model-space axis, whatever its own local axes are
      if (!bone || !ang) return;
      if (bone.parent) { bone.parent.updateWorldMatrix(true, false); bone.parent.getWorldQuaternion(qp); } else qp.identity();
      qa.setFromAxisAngle(ax.copy(axis), ang);
      qd.copy(qp).invert().multiply(qa).multiply(qp);
      bone.quaternion.premultiply(qd); bone.updateMatrixWorld(true);
    }
    var lastPos = null, walkPhase = 0, actEnv = 0, lastAct = null;
    function pose(m, dt, now) {
      dt = clamp(dt || 0, 0, 0.1);
      rest.forEach(function (r) { r.b.quaternion.copy(r.q); r.b.position.copy(r.p); r.b.scale.copy(r.s); });
      // how fast the creature moves on the table -> walk
      var pos = [m.off[0], m.off[2]], speed = 0;
      if (lastPos && dt > 0) speed = Math.hypot(pos[0] - lastPos[0], pos[1] - lastPos[1]) / dt;
      lastPos = pos;
      var moving = speed > 0.25;
      var act = m.act && (now - m.act.t0 < m.act.dur + 0.25 || m.act.hold) ? m.act : null;
      var name = act ? act.name : (moving ? 'walk' : 'idle'), u = act ? clamp((now - act.t0) / act.dur, 0, 1) : 0;
      // clip from the file, when it has one for this action
      if (mixer) {
        var want = clipFor[name] || (moving && clipFor.walk) || clipFor.idle || null;
        var a = want ? actionOf(want) : null;
        if (a !== current) {
          if (a) { a.reset(); a.setLoop(name === 'idle' || name === 'walk' || want === clipFor.walk ? T.LoopRepeat : T.LoopOnce, Infinity); a.clampWhenFinished = true; a.play(); }
          if (current) { if (a) current.crossFadeTo(a, 0.15, false); else current.fadeOut(0.15); }
          current = a;
        }
        if (current) current.timeScale = want === clipFor.walk && name === 'walk' ? clamp(speed * 0.9, 0.6, 2.2) : 1;
        mixer.update(dt);
      }
      // procedural layer for whatever the file lacks
      walkPhase += speed * dt * 9;
      if (act !== lastAct) { actEnv = 0; lastAct = act; }
      actEnv = Math.min(1, actEnv + dt / 0.12);
      var e = act ? actEnv * (act.hold || u < 1 ? 1 : 1 - clamp((now - act.t0 - act.dur) / 0.25, 0, 1)) : 0;
      var P = { head: 0, headYaw: 0, tailYaw: 0, tailLift: 0, armUp: 0, armFwd: 0, leg: 0 };
      if (!clipFor.idle) { P.headYaw += 0.1 * Math.sin(now * 0.7); P.head += 0.05 * Math.sin(now * 1.3); P.tailYaw += 0.22 * Math.sin(now * 1.6); P.armUp += 0.06 * Math.sin(now * 2.4); }
      if (moving && !clipFor.walk) { var sw = Math.sin(walkPhase); P.leg = 0.45 * sw; P.armFwd += -0.3 * sw; P.tailYaw += 0.3 * sw; }
      if (act && !clipFor[name] && POSE[name]) POSE[name](P, u, e, now - act.t0);
      rot(B.head, S, P.head); rot(B.head, U, P.headYaw);
      B.tail.forEach(function (b, i) { var f = 1 / B.tail.length; rot(b, U, P.tailYaw * f * (1 + i * 0.3)); rot(b, S, P.tailLift * f); });
      rot(B.armL, F, P.armUp); rot(B.armR, F, -P.armUp); rot(B.armL, U, -P.armFwd); rot(B.armR, U, P.armFwd);
      rot(B.legL, S, P.leg); rot(B.legR, S, -P.leg);
    }
    function frame(m, dt, now) { pose(m, dt, now); skinAll(); return toPoints(); } // point-cloud fallback

    // ---- the real mesh: materials, textures and skinning as the file has them ----
    // creature frame (x forward, y up, z = model's right) from the file's world: N = A . scale . move
    var Nm = new T.Matrix4().set(F.x, 0, F.z, 0, 0, 1, 0, 0, -S.x, 0, -S.z, 0, 0, 0, 0, 1)
      .multiply(new T.Matrix4().makeScale(sc, sc, sc)).multiply(new T.Matrix4().makeTranslation(-cx, -fy, -cz));
    var D = new T.Matrix4().makeScale(1, -1, -1), Mv = new T.Matrix4(), wrap = new T.Group(); wrap.matrixAutoUpdate = false;
    var glow = []; // emissive of every material, for the hit flash and the charge tint
    meshes.forEach(function (o) { mats(o).forEach(function (mt) { if (mt && mt.emissive && glow.every(function (g) { return g.m !== mt; })) glow.push({ m: mt, c: mt.emissive.clone() }); }); });
    var flashC = new T.Color(1, 1, 1), tintC = new T.Color(1, 0.12, 0.08), tmpE = new T.Color();
    var glOK = typeof document !== 'undefined' || !!makeGL;
    // view: { M: 16 numbers, row-major, creature frame -> camera (x right, y down, z ahead), K: { fx, fy, cx, cy }, W, H, dpr, flash, tint }
    function render(view) {
      if (!glOK) return null;
      var G = glr(T, Lib && Lib.Room); if (!G) { glOK = false; return null; }
      var w = Math.max(1, Math.round(view.W * view.dpr)), h = Math.max(1, Math.round(view.H * view.dpr));
      if (G.w !== w || G.h !== h) { G.r.setPixelRatio(1); G.r.setSize(w, h, false); G.w = w; G.h = h; }
      var K = view.K, W = view.W, H = view.H, n = 0.01, f = 500;
      G.cam.projectionMatrix.set(2 * K.fx / W, 0, 1 - 2 * K.cx / W, 0, 0, 2 * K.fy / H, 2 * K.cy / H - 1, 0, 0, 0, -(f + n) / (f - n), -2 * f * n / (f - n), 0, 0, -1, 0);
      G.cam.projectionMatrixInverse.copy(G.cam.projectionMatrix).invert();
      Mv.set.apply(Mv, view.M);
      wrap.matrix.copy(D).multiply(Mv).multiply(Nm); wrap.matrixWorldNeedsUpdate = true;
      var fl = view.flash || 0, ti = (view.tint || 0) * 0.6;
      glow.forEach(function (g) { tmpE.copy(g.c).lerp(tintC, ti).lerp(flashC, fl * 0.85); g.m.emissive.copy(tmpE); });
      wrap.add(top); G.sc.add(wrap);
      try { G.r.render(G.sc, G.cam); } catch (e) { glOK = false; }
      G.sc.remove(wrap); wrap.remove(top); top.updateMatrixWorld(true);
      if (!glOK) return null;
      return G.after ? G.after() : G.cv;
    }
    function draw(m, dt, now, view) { pose(m, dt, now); return render(view); }

    function drawSide(c) { // the card picture: the real model, three-quarter view, else points from the side
      if (glOK) {
        rest.forEach(function (r) { r.b.quaternion.copy(r.q); r.b.position.copy(r.p); r.b.scale.copy(r.s); });
        if (mixer) { mixer.stopAllAction(); current = null; }
        top.updateMatrixWorld(true);
        var len = 0; for (var j0 = 0; j0 < nPts; j0++) len = Math.max(len, Math.abs(restPts[j0 * 4]), Math.abs(restPts[j0 * 4 + 2]));
        var eye = [1.5, 1.25, 2.6], tg = [0, 0.42, 0], fw = norm3(sub3(tg, eye)), rt = norm3(cross3(fw, [0, 1, 0])), up = cross3(rt, fw);
        var M = [rt[0], rt[1], rt[2], -dot3(rt, eye), -up[0], -up[1], -up[2], dot3(up, eye), fw[0], fw[1], fw[2], -dot3(fw, eye), 0, 0, 0, 1];
        var fpx = 370 / Math.max(1.05, len * 2.1); // fits a tall model and a long one
        var im = render({ M: M, K: { fx: fpx, fy: fpx, cx: 80, cy: 86 }, W: 160, H: 160, dpr: 2 });
        if (im) { c.drawImage(im, 0, 0, 160, 160); return; }
      }
      var order = []; for (var s = 0; s < nPts; s++) order.push(s);
      order.sort(function (a, b) { return restPts[a * 4 + 2] - restPts[b * 4 + 2]; });
      var x0 = 1e9, x1 = -1e9; for (var j = 0; j < nPts; j++) { x0 = Math.min(x0, restPts[j * 4]); x1 = Math.max(x1, restPts[j * 4]); }
      var k = Math.min(130, 148 / Math.max(0.2, x1 - x0)), xc = (x0 + x1) / 2;
      order.forEach(function (s) {
        var q = cols[restPts[s * 4 + 3]]; c.fillStyle = 'rgb(' + (q[0] | 0) + ',' + (q[1] | 0) + ',' + (q[2] | 0) + ')';
        c.fillRect(80 + (restPts[s * 4] - xc) * k - 1.8, 154 - restPts[s * 4 + 1] * k - 1.8, 3.6, 3.6);
      });
    }

    var report = {
      meshes: meshes.length, skinned: skinnedN, bones: bones.length, triangles: Math.round(triN), vertices: vertN, textures: texN,
      clips: clips.map(function (c) { return { name: c.name || '(unnamed)', seconds: +c.duration.toFixed(2) }; }),
      fromFile: ACTIONS.filter(function (a) { return clipFor[a]; }), added: ACTIONS.filter(function (a) { return !clipFor[a]; }),
      size: size.map(function (x) { return +x.toFixed(3); }),
      boneMap: { head: B.head && B.head.name, tail: B.tail.map(function (b) { return b.name; }), armL: B.armL && B.armL.name, armR: B.armR && B.armR.name, legL: B.legL && B.legL.name, legR: B.legR && B.legR.name },
      points: nPts
    };
    report.render = glOK ? 'mesh' : 'points';
    return { report: report, cols: cols, rest: function () { return restPts; }, frame: frame, draw: draw, pose: pose, render: render,
      get mesh() { return glOK; }, drawSide: drawSide, actions: ACTIONS };
  }

  // Procedural poses in radians. u = progress 0..1 of the action, e = blend weight, t = seconds since it started.
  var POSE = {
    windup: function (P, u, e) { P.head += 0.3 * e; P.tailLift += 0.35 * e; P.armFwd -= 0.4 * e; },
    pounce: function (P, u, e) { P.armFwd += 0.9 * e; P.head += (u < 0.6 ? -0.25 : 0.3) * e; P.tailLift += 0.5 * e; P.leg += 0.4 * e; },
    snap:   function (P, u, e) { P.head += 0.55 * Math.abs(Math.sin(u * Math.PI * 2)) * e; P.armUp -= 0.2 * e; P.tailLift += 0.2 * e; },
    feint:  function (P, u, e) { P.headYaw += 0.4 * e; P.armUp += 0.3 * e; P.tailYaw -= 0.4 * e; },
    guard:  function (P, u, e) { P.armUp += 1.0 * e; P.armFwd += 0.6 * e; P.head += 0.35 * e; P.tailYaw += 0.6 * e; },
    dodge:  function (P, u, e) { P.headYaw -= 0.3 * e; P.tailYaw -= 0.6 * e; P.armUp += 0.5 * e; },
    counter: function (P, u, e) { P.tailYaw += 1.0 * Math.sin(u * Math.PI * 2) * e; P.tailLift += 0.3 * e; P.armUp += 0.3 * e; },
    hit:    function (P, u, e) { var k = Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - u * 0.5); P.head -= 0.5 * k * e; P.armUp += 0.8 * k * e; P.tailLift += 0.4 * k * e; },
    ko:     function (P, u, e) { P.head += 0.6 * e; P.armUp -= 0.3 * e; P.tailLift -= 0.3 * e; },
    win:    function (P, u, e, t) { var hop = Math.abs(Math.sin(t * 6)); P.armUp += 1.1 * hop * e; P.head -= 0.3 * e; P.tailYaw += 0.5 * Math.sin(t * 9) * e; }
  };

  function findBones(bones, T, S) {
    var L = function (n) { var s = n.toLowerCase(); return /left/.test(s) || /(^|[._\-\s])l($|[._\-\s\d])/.test(s) || /[a-z0-9]L\d*$/.test(n); };
    var R = function (n) { var s = n.toLowerCase(); return /right/.test(s) || /(^|[._\-\s])r($|[._\-\s\d])/.test(s) || /[a-z0-9]R\d*$/.test(n); };
    var depth = function (b) { var d = 0; while (b.parent) { d++; b = b.parent; } return d; };
    var pick = function (re, not) { return bones.filter(function (b) { return re.test(b.name) && !(not && not.test(b.name)); }).sort(function (a, b) { return depth(a) - depth(b); }); };
    var wx = function (b) { var p = new T.Vector3(); b.getWorldPosition(p); return p.dot(S); }; // + = model's left
    var head = pick(/head/i, /end|top|tip|mush|cap/i)[0] || pick(/neck/i)[0] || null;
    var tail = pick(/tail/i, /end|tip/i).slice(0, 4);
    var side = function (list) {
      var l = list.filter(function (b) { return L(b.name); })[0], r = list.filter(function (b) { return R(b.name); })[0];
      if ((!l || !r) && list.length >= 2) { var byX = list.slice(0, 4).sort(function (a, b) { return wx(b) - wx(a); }); l = l || byX[0]; r = r || byX[byX.length - 1]; }
      return [l || null, r || null];
    };
    var arms = side(pick(/upper.?arm|shoulder|clavicle|\barm|hand|forelimb|front.?leg/i, /end|tip|finger|twist/i));
    var legs = side(pick(/thigh|upper.?leg|\bleg|hip|hind|foot/i, /end|tip|toe|front|fore|twist/i));
    return { head: head, tail: tail, armL: arms[0], armR: arms[1], legL: legs[0], legR: legs[1] };
  }

  root.CardModel = { load: load, setLib: setLib, setRenderer: setRenderer, ACTIONS: ACTIONS, CLIP_NAMES: CLIP_NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.CardModel;
})(typeof window !== 'undefined' ? window : globalThis);
