/* AR maths for the card battle: find the real card in a camera frame and turn it into a camera pose.
 * - createTracker(cv): ORB features + homography against a reference picture of the card (live camera).
 * - findCardQuad(cv, mat): largest four-cornered shape in a still photo (photo mode, no reference needed).
 * - poseFromCorners(corners, cardW, cardH, K): card corners in the image -> rotation R and translation t.
 * Needs OpenCV.js only for the first two. No DOM, so it also runs in Node for tests.
 * Card frame: X right along the card, Y down the card (toward the player), Z into the table. */
(function (root) {
  'use strict';

  // ---------- small linear algebra ----------
  function solve(A, b) { // Gaussian elimination, A n×n, returns x or null
    var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      var tmp = M[c]; M[c] = M[p]; M[p] = tmp;
      for (r = 0; r < n; r++) if (r !== c) { var f = M[r][c] / M[c][c]; for (var k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map(function (r, i) { return r[n] / r[i]; });
  }
  // homography from 4 point pairs (src -> dst), row-major 3×3 with h33 = 1
  function homography4(src, dst) {
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var x = src[i][0], y = src[i][1], u = dst[i][0], v = dst[i][1];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    }
    var h = solve(A, b); if (!h) return null;
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }
  function applyH(H, x, y) { var w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; }
  function nrm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  // K = {fx, fy, cx, cy}. A phone camera's focal length is close to 0.78 × the long side in pixels.
  function guessK(w, h) { var f = 0.78 * Math.max(w, h); return { fx: f, fy: f, cx: w / 2, cy: h / 2 }; }

  // corners TL, TR, BR, BL in image pixels; card centred on the origin, cardW × cardH in world units
  function poseFromCorners(corners, cardW, cardH, K) {
    var hw = cardW / 2, hh = cardH / 2;
    var H = homography4([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], corners); if (!H) return null;
    var col = function (j) { return [(H[j] - K.cx * H[6 + j]) / K.fx, (H[3 + j] - K.cy * H[6 + j]) / K.fy, H[6 + j]]; };
    var b1 = col(0), b2 = col(1), b3 = col(2);
    var lam = 2 / (Math.hypot(b1[0], b1[1], b1[2]) + Math.hypot(b2[0], b2[1], b2[2]));
    if (b3[2] * lam < 0) lam = -lam; // card must be in front of the camera
    var a = nrm(b1), b = nrm(b2), c = nrm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]), e = nrm([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
    var r1 = nrm([c[0] + e[0], c[1] + e[1], c[2] + e[2]]), r2 = nrm([c[0] - e[0], c[1] - e[1], c[2] - e[2]]), r3 = cross(r1, r2);
    return { R: [r1[0], r2[0], r3[0], r1[1], r2[1], r3[1], r1[2], r2[2], r3[2]], t: [b3[0] * lam, b3[1] * lam, b3[2] * lam], K: K };
  }
  // The table is level, so the phone's gravity sensor knows the card's tilt better than four corners do.
  // g: unit "down" vector in camera coords (x right, y down, z forward). w: how much to trust it (0..1).
  // Keeps the card's turn on the table from the image, swaps in the sensor's tilt, then refits the position to the corners.
  function levelPose(pose, corners, cardW, cardH, g, w) {
    if (!pose || !g) return pose;
    var R = pose.R, K = pose.K, r1 = [R[0], R[3], R[6]], r3v = [R[2], R[5], R[8]];
    if (r3v[0] * g[0] + r3v[1] * g[1] + r3v[2] * g[2] < 0.5) return pose; // image and sensor disagree by > 60 deg: leave it
    var r3 = nrm([r3v[0] + (g[0] - r3v[0]) * w, r3v[1] + (g[1] - r3v[1]) * w, r3v[2] + (g[2] - r3v[2]) * w]);
    var d = r1[0] * r3[0] + r1[1] * r3[1] + r1[2] * r3[2];
    r1 = nrm([r1[0] - d * r3[0], r1[1] - d * r3[1], r1[2] - d * r3[2]]);
    var r1p = cross(r3, r1), hw = cardW / 2, hh = cardH / 2, X = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    // for a turn th of the card on the table: rotation, best position, and how far the corners land from the image (px^2)
    function fit(th) {
      var c = Math.cos(th), sn = Math.sin(th), a = [r1[0] * c + r1p[0] * sn, r1[1] * c + r1p[1] * sn, r1[2] * c + r1p[2] * sn], b2 = cross(r3, a);
      var Rn = [a[0], b2[0], r3[0], a[1], b2[1], r3[1], a[2], b2[2], r3[2]], A = [0, 0, 0, 0, 0, 0, 0, 0, 0], B = [0, 0, 0], P = [];
      function add(row, rhs) { for (var i = 0; i < 3; i++) { B[i] += row[i] * rhs; for (var j = 0; j < 3; j++) A[i * 3 + j] += row[i] * row[j]; } }
      for (var k = 0; k < 4; k++) {
        var px = Rn[0] * X[k][0] + Rn[1] * X[k][1], py = Rn[3] * X[k][0] + Rn[4] * X[k][1], pz = Rn[6] * X[k][0] + Rn[7] * X[k][1];
        var xn = (corners[k][0] - K.cx) / K.fx, yn = (corners[k][1] - K.cy) / K.fy; P.push([px, py, pz]);
        add([1, 0, -xn], xn * pz - px); add([0, 1, -yn], yn * pz - py);
      }
      var t = solve3(A, B); if (!t || !(t[2] > 0)) return null;
      var e = 0; for (k = 0; k < 4; k++) { var z = P[k][2] + t[2]; if (!(z > 0)) return null; e += Math.pow(K.fx * (P[k][0] + t[0]) / z + K.cx - corners[k][0], 2) + Math.pow(K.fy * (P[k][1] + t[1]) / z + K.cy - corners[k][1], 2); }
      return { R: Rn, t: t, e: e };
    }
    var best = fit(0), step = 0.04; if (!best) return pose; var th = 0;
    for (var it = 0; it < 14; it++) { // golden-ish line search on the turn
      var l = fit(th - step), r = fit(th + step);
      if (l && l.e < best.e) { best = l; th -= step; } else if (r && r.e < best.e) { best = r; th += step; } else step *= 0.5;
    }
    return { R: best.R, t: best.t, K: K, leveled: true };
  }
  function solve3(A, b) {
    var a = A, det = a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6]);
    if (Math.abs(det) < 1e-12) return null;
    var inv = [a[4] * a[8] - a[5] * a[7], a[2] * a[7] - a[1] * a[8], a[1] * a[5] - a[2] * a[4],
               a[5] * a[6] - a[3] * a[8], a[0] * a[8] - a[2] * a[6], a[2] * a[3] - a[0] * a[5],
               a[3] * a[7] - a[4] * a[6], a[1] * a[6] - a[0] * a[7], a[0] * a[4] - a[1] * a[3]];
    return [0, 1, 2].map(function (i) { return (inv[i * 3] * b[0] + inv[i * 3 + 1] * b[1] + inv[i * 3 + 2] * b[2]) / det; });
  }
  // the same pose by OpenCV's IPPE (Collins & Bartoli 2014): an exact plane-pose solve, less sensitive to corner noise
  function poseIPPE(cv, corners, cardW, cardH, K) {
    var hw = cardW / 2, hh = cardH / 2, op = null, ip = null, cm = null, dc = null, rv = null, tv = null, Rm = null;
    try {
      op = cv.matFromArray(4, 1, cv.CV_64FC3, [-hw, -hh, 0, hw, -hh, 0, hw, hh, 0, -hw, hh, 0]);
      ip = cv.matFromArray(4, 1, cv.CV_64FC2, [].concat.apply([], corners));
      cm = cv.matFromArray(3, 3, cv.CV_64F, [K.fx, 0, K.cx, 0, K.fy, K.cy, 0, 0, 1]); dc = cv.Mat.zeros(4, 1, cv.CV_64F);
      rv = new cv.Mat(); tv = new cv.Mat(); Rm = new cv.Mat();
      if (!cv.solvePnP(op, ip, cm, dc, rv, tv, false, cv.SOLVEPNP_IPPE)) return null;
      cv.Rodrigues(rv, Rm); var R = Array.prototype.slice.call(Rm.data64F), t = Array.prototype.slice.call(tv.data64F);
      return t[2] > 0 ? { R: R, t: t, K: K } : null;
    } catch (e) { return null; }
    finally { [op, ip, cm, dc, rv, tv, Rm].forEach(function (m) { if (m) m.delete(); }); }
  }
  // card-frame point -> [u, v, depth]
  function projectCard(pose, X, Y, Z) {
    var R = pose.R, t = pose.t, K = pose.K;
    var x = R[0] * X + R[1] * Y + R[2] * Z + t[0], y = R[3] * X + R[4] * Y + R[5] * Z + t[1], z = R[6] * X + R[7] * Y + R[8] * Z + t[2];
    return [K.fx * x / z + K.cx, K.fy * y / z + K.cy, z];
  }

  // order 4 points as TL, TR, BR, BL for a card held upright (short edges top and bottom)
  function orderCorners(pts) {
    var cx = 0, cy = 0; pts.forEach(function (p) { cx += p[0] / 4; cy += p[1] / 4; });
    var s = pts.slice().sort(function (a, b) { return Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx); });
    // s is clockwise on screen starting from the upper-left-ish corner; rotate so s[0]->s[1] is a short edge on top
    var len = function (i) { var a = s[i], b = s[(i + 1) % 4]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    var start = (len(0) + len(2) <= len(1) + len(3)) ? 0 : 1;
    var q = [s[start], s[(start + 1) % 4], s[(start + 2) % 4], s[(start + 3) % 4]];
    var topY = (q[0][1] + q[1][1]) / 2, botY = (q[2][1] + q[3][1]) / 2;
    if (topY > botY) q = [q[2], q[3], q[0], q[1]]; // the top edge is the one farther up the image
    return q;
  }
  function quadOk(q, w, h) {
    var area = 0; for (var i = 0; i < 4; i++) { var a = q[i], b = q[(i + 1) % 4]; area += a[0] * b[1] - b[0] * a[1]; }
    area = Math.abs(area) / 2;
    if (area < w * h * 0.004 || area > w * h * 0.95) return false;
    for (i = 0; i < 4; i++) { // convex, no near-zero angles
      var p = q[i], n1 = q[(i + 1) % 4], n2 = q[(i + 2) % 4];
      var z = (n1[0] - p[0]) * (n2[1] - n1[1]) - (n1[1] - p[1]) * (n2[0] - n1[0]);
      if (i === 0) var sign = Math.sign(z); else if (Math.sign(z) !== sign) return false;
    }
    return true;
  }

  // ---------- live camera: ORB + homography ----------
  function createTracker(cv, opts) {
    opts = opts || {};
    var orb = new cv.ORB(opts.features || 900), matcher = new cv.BFMatcher(cv.NORM_HAMMING, false);
    var refKp = null, refDesc = null, refW = 0, refH = 0, ready = false;
    var none = new cv.Mat();
    function setReference(gray) {
      if (refKp) { refKp.delete(); refDesc.delete(); }
      refKp = new cv.KeyPointVector(); refDesc = new cv.Mat();
      orb.detectAndCompute(gray, none, refKp, refDesc);
      refW = gray.cols; refH = gray.rows; ready = refKp.size() >= 25;
      return { features: refKp.size(), ok: ready };
    }
    function track(gray) {
      if (!ready) return null;
      var kp = new cv.KeyPointVector(), desc = new cv.Mat(), mm = new cv.DMatchVectorVector();
      var out = null, srcM = null, dstM = null, Hm = null, mask = null;
      try {
        orb.detectAndCompute(gray, none, kp, desc);
        if (kp.size() < 12 || desc.rows < 2) return null;
        matcher.knnMatch(refDesc, desc, mm, 2);
        var src = [], dst = [];
        for (var i = 0; i < mm.size(); i++) {
          var m = mm.get(i); if (m.size() < 2) continue;
          var a = m.get(0), b = m.get(1);
          if (a.distance < 0.78 * b.distance) {
            var p = refKp.get(a.queryIdx).pt, q = kp.get(a.trainIdx).pt;
            src.push(p.x, p.y); dst.push(q.x, q.y);
          }
        }
        var good = src.length / 2; if (good < 12) return null;
        srcM = cv.matFromArray(good, 1, cv.CV_32FC2, src); dstM = cv.matFromArray(good, 1, cv.CV_32FC2, dst); mask = new cv.Mat();
        Hm = cv.findHomography(srcM, dstM, cv.RANSAC, 5, mask);
        if (Hm.empty()) return null;
        var inl = 0; for (i = 0; i < mask.rows; i++) inl += mask.data[i] ? 1 : 0;
        if (inl < 10) return null;
        var H = Array.prototype.slice.call(Hm.data64F);
        var c = [[0, 0], [refW, 0], [refW, refH], [0, refH]].map(function (pt) { return applyH(H, pt[0], pt[1]); });
        if (!quadOk(c, gray.cols, gray.rows)) return null;
        out = { corners: c, inliers: inl, matches: good };
      } finally {
        kp.delete(); desc.delete(); mm.delete();
        if (srcM) srcM.delete(); if (dstM) dstM.delete(); if (Hm) Hm.delete(); if (mask) mask.delete();
      }
      return out;
    }
    return { setReference: setReference, track: track, get ready() { return ready; },
      delete: function () { orb.delete(); matcher.delete(); none.delete(); if (refKp) { refKp.delete(); refDesc.delete(); } } };
  }

  // ---------- still photo: biggest card-like quadrilateral ----------
  function findCardQuad(cv, rgba) {
    // edges -> joined blobs -> convex hull -> four corners. The hull step keeps a dark card on a dark table:
    // its outline breaks up there, but the printing inside fills the blob, and the hull is still the card.
    var long = Math.max(rgba.cols, rgba.rows), s = Math.min(1, 640 / long);
    var small = new cv.Mat(), gray = new cv.Mat(), best = null;
    try {
      cv.resize(rgba, small, new cv.Size(Math.round(rgba.cols * s), Math.round(rgba.rows * s)), 0, 0, cv.INTER_AREA);
      cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY);
      cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
      var tries = [[40, 120, 5], [40, 120, 9], [20, 60, 7]];
      for (var t = 0; t < tries.length && !best; t++) best = quadPass(cv, gray, tries[t]);
      if (best) { best = orderCorners(best); var rf = refineQuad(cv, gray, best, 0.15); if (rf) { best = rf; rf = refineQuad(cv, gray, best, 0.05); if (rf) best = rf; } best = best.map(function (p) { return [p[0] / s, p[1] / s]; }); }
    } finally { small.delete(); gray.delete(); }
    return best;
  }
  function quadPass(cv, gray, opt) {
    var edges = new cv.Mat(), contours = new cv.MatVector(), hier = new cv.Mat(), best = null, bestArea = 0;
    var full = gray.cols * gray.rows;
    try {
      cv.Canny(gray, edges, opt[0], opt[1]);
      var k = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(opt[2], opt[2]));
      cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, k); cv.dilate(edges, edges, k); k.delete();
      cv.findContours(edges, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      for (var i = 0; i < contours.size(); i++) {
        var cnt = contours.get(i), hull = new cv.Mat();
        cv.convexHull(cnt, hull, false, true);
        var area = cv.contourArea(hull);
        if (area > bestArea && area > full * 0.01 && area < full * 0.9) {
          var peri = cv.arcLength(hull, true);
          for (var e = 0.02; e <= 0.06; e += 0.02) {
            var approx = new cv.Mat(); cv.approxPolyDP(hull, approx, e * peri, true);
            if (approx.rows === 4 && cv.contourArea(approx) > area * 0.85) {
              var pts = []; for (var j = 0; j < 4; j++) pts.push([approx.data32S[j * 2], approx.data32S[j * 2 + 1]]);
              best = pts; bestArea = area; approx.delete(); break;
            }
            approx.delete();
          }
        }
        hull.delete(); cnt.delete();
      }
    } finally { edges.delete(); contours.delete(); hier.delete(); }
    return best;
  }

  // Snap each side of a rough quad to the strongest edge near it, then rebuild the corners from the four lines.
  function refineQuad(cv, gray, q, rad) {
    rad = rad || 0.15;
    var gx = new cv.Mat(), gy = new cv.Mat(), W = gray.cols, H = gray.rows, lines = [];
    try {
      cv.Sobel(gray, gx, cv.CV_32F, 1, 0, 3); cv.Sobel(gray, gy, cv.CV_32F, 0, 1, 3);
      var X = gx.data32F, Y = gy.data32F, ctr = [0, 0];
      q.forEach(function (p) { ctr[0] += p[0] / 4; ctr[1] += p[1] / 4; });
      for (var e = 0; e < 4; e++) {
        var a = q[e], b = q[(e + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
        if (L < 8) return null;
        var nx = -dy / L, ny = dx / L, r = Math.max(3, Math.round(L * rad)), pts = [];
        var mx = (a[0] + b[0]) / 2 - ctr[0], my = (a[1] + b[1]) / 2 - ctr[1];
        if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; } // normal points out of the card
        for (var i = 0; i < 40; i++) {
          var f = 0.08 + 0.84 * i / 39, cx = a[0] + dx * f, cy = a[1] + dy * f, gs = [], maxG = 0;
          for (var o = r; o >= -r; o--) { // outermost first: the card's own edge is the last change before the table
            var x = Math.round(cx + nx * o), y = Math.round(cy + ny * o), g = 0;
            if (x >= 1 && y >= 1 && x < W - 1 && y < H - 1) g = Math.abs(X[y * W + x] * nx + Y[y * W + x] * ny);
            gs.push([g, x, y]); if (g > maxG) maxG = g;
          }
          if (maxG <= 30) continue;
          for (var j = 1; j < gs.length - 1; j++) { // first strong local peak from outside
            if (gs[j][0] >= maxG * 0.45 && gs[j][0] >= gs[j - 1][0] && gs[j][0] >= gs[j + 1][0]) { pts.push([gs[j][1], gs[j][2]]); break; }
          }
        }
        if (pts.length < 10) return null;
        var ln = fitLine(pts); if (!ln) return null;
        var res = pts.map(function (p) { return Math.abs((p[0] - ln.x) * ln.nx + (p[1] - ln.y) * ln.ny); }), srt = res.slice().sort(function (u, v) { return u - v; });
        var cut = Math.max(1.5, srt[Math.floor(srt.length / 2)] * 2.5);
        ln = fitLine(pts.filter(function (p, k) { return res[k] <= cut; })); if (!ln) return null;
        lines.push(ln);
      }
    } finally { gx.delete(); gy.delete(); }
    var out = [];
    for (var c = 0; c < 4; c++) {
      var l1 = lines[(c + 3) % 4], l2 = lines[c]; // corner c sits between side c-1 and side c
      var det = l1.nx * l2.ny - l1.ny * l2.nx; if (Math.abs(det) < 1e-3) return null;
      var c1 = l1.nx * l1.x + l1.ny * l1.y, c2 = l2.nx * l2.x + l2.ny * l2.y;
      var p = [(c1 * l2.ny - l1.ny * c2) / det, (l1.nx * c2 - c1 * l2.nx) / det];
      if (Math.hypot(p[0] - q[c][0], p[1] - q[c][1]) > 0.3 * Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) + 8) return null;
      out.push(p);
    }
    return quadOk(out, W, H) ? out : null;
  }
  function fitLine(pts) {
    if (pts.length < 6) return null;
    var mx = 0, my = 0; pts.forEach(function (p) { mx += p[0]; my += p[1]; }); mx /= pts.length; my /= pts.length;
    var sxx = 0, syy = 0, sxy = 0; pts.forEach(function (p) { var u = p[0] - mx, v = p[1] - my; sxx += u * u; syy += v * v; sxy += u * v; });
    var th = 0.5 * Math.atan2(2 * sxy, sxx - syy); // direction of the line
    return { x: mx, y: my, nx: -Math.sin(th), ny: Math.cos(th) };
  }

  var api = { createTracker: createTracker, findCardQuad: findCardQuad, poseFromCorners: poseFromCorners, levelPose: levelPose, poseIPPE: poseIPPE, projectCard: projectCard,
    guessK: guessK, orderCorners: orderCorners, quadOk: quadOk, homography4: homography4, applyH: applyH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CardAR = api;
})(this);
