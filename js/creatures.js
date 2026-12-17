/* Original demo creatures. Each draws a side view facing right on a 160x160 canvas,
 * feet on y = 154. These stand in for creatures that v4.4 generates from a scanned card.
 * Animals stay animals: four legs, wings, shell; nothing is drawn standing like a person. */
(function (root) {
  'use strict';
  function ell(c, x, y, rx, ry, col, rot) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2); c.fill(); }
  function poly(c, pts, col) { c.fillStyle = col; c.beginPath(); c.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); c.fill(); }
  function leg(c, x, y0, y1, w, col) { c.fillStyle = col; c.beginPath(); c.roundRect(x - w / 2, y0, w, y1 - y0, w / 2); c.fill(); }
  function shade(c) { // light from upper left
    c.globalCompositeOperation = 'source-atop';
    var g = c.createLinearGradient(20, 10, 140, 160);
    g.addColorStop(0, 'rgba(255,255,255,.28)'); g.addColorStop(.55, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
    c.fillStyle = g; c.fillRect(0, 0, 160, 160); c.globalCompositeOperation = 'source-over';
  }

  var CREATURES = [
    { id: 'mossfox', name: 'Mossfox', type: 'Stone fox', tag: 'Moss', color: '#7fd18b', glow: '#b6ff9e',
      draw: function (c) {
        poly(c, [38, 114, 14, 82, 10, 58, 28, 70, 44, 94, 56, 110], '#5fa86a');      // tail
        ell(c, 22, 66, 12, 9, '#a9e98f', -0.6);                                     // tail tip moss
        leg(c, 50, 116, 154, 10, '#7d8784'); leg(c, 62, 118, 154, 10, '#8f9996');   // hind legs
        leg(c, 100, 118, 154, 10, '#7d8784'); leg(c, 112, 116, 154, 10, '#8f9996'); // fore legs
        ell(c, 80, 110, 42, 21, '#98a29f');                                         // body
        ell(c, 113, 96, 15, 19, '#a7b0ad', 0.5);                                    // chest
        ell(c, 76, 94, 26, 7, '#7fd18b');                                           // moss on back
        ell(c, 128, 80, 16, 13, '#b0b9b6');                                         // head
        poly(c, [136, 74, 158, 86, 138, 90], '#b0b9b6');                            // snout
        poly(c, [117, 72, 120, 50, 130, 68], '#8f9996'); poly(c, [128, 68, 137, 48, 141, 72], '#a7b0ad'); // ears
        ell(c, 134, 77, 2.6, 2.6, '#ffd166');                                       // eye
      } },
    { id: 'stormowl', name: 'Stormowl', type: 'Storm owl', tag: 'Storm', color: '#7aa2ff', glow: '#ffe066',
      draw: function (c) {
        poly(c, [44, 120, 22, 140, 30, 142, 52, 132], '#2c3f86');                   // tail feathers
        ell(c, 78, 100, 36, 46, '#3b5bdb');                                         // body
        ell(c, 92, 108, 20, 32, '#9db4ff');                                         // belly
        ell(c, 86, 54, 30, 26, '#4263eb');                                          // head
        poly(c, [64, 34, 66, 14, 78, 32], '#2c3f86'); poly(c, [96, 32, 106, 14, 108, 36], '#2c3f86'); // tufts
        ell(c, 66, 104, 18, 36, '#24398a', 0.15);                                   // wing
        poly(c, [58, 82, 72, 96, 62, 100, 76, 120, 60, 106, 68, 102], '#ffe066');   // lightning mark
        ell(c, 96, 52, 9, 9, '#fff3bf'); ell(c, 98, 52, 4, 4, '#1b1b1b');           // eye
        ell(c, 76, 52, 7, 8, '#fff3bf'); ell(c, 77, 52, 3, 3, '#1b1b1b');
        poly(c, [108, 58, 120, 64, 106, 70], '#ffb703');                            // beak
        leg(c, 72, 140, 154, 6, '#ffb703'); leg(c, 92, 140, 154, 6, '#ffb703');     // feet
        poly(c, [62, 154, 100, 154, 98, 150, 64, 150], '#ffb703');
      } },
    { id: 'embershell', name: 'Embershell', type: 'Lava turtle', tag: 'Ember', color: '#ff8a4c', glow: '#ffb070',
      draw: function (c) {
        leg(c, 40, 124, 154, 13, '#6b4a3a'); leg(c, 58, 128, 154, 13, '#7d5a48');   // hind legs
        leg(c, 104, 128, 154, 13, '#6b4a3a'); leg(c, 120, 124, 154, 13, '#7d5a48'); // fore legs
        ell(c, 138, 112, 13, 10, '#7d5a48', -0.3);                                  // neck
        ell(c, 148, 104, 15, 12, '#8a6552');                                        // head
        ell(c, 154, 101, 2.6, 2.6, '#ffd166');                                      // eye
        c.fillStyle = '#3d2b2b'; c.beginPath(); c.moveTo(22, 128);
        c.bezierCurveTo(24, 62, 126, 50, 136, 128); c.closePath(); c.fill();        // shell dome
        poly(c, [20, 126, 138, 126, 134, 136, 24, 136], '#5c3d33');                 // shell rim
        c.strokeStyle = '#ff7b29'; c.lineWidth = 3.4; c.lineCap = 'round';           // lava cracks
        c.beginPath(); c.moveTo(48, 120); c.lineTo(56, 96); c.lineTo(74, 84); c.lineTo(92, 92); c.lineTo(104, 116);
        c.moveTo(56, 96); c.lineTo(44, 86); c.moveTo(74, 84); c.lineTo(76, 66); c.moveTo(92, 92); c.lineTo(114, 86); c.stroke();
      } }
  ];

  // sample a creature into points: [x, y, z, colourBucket] with height normalised to 1, feet at y = 0
  function buildPoints(def, step) {
    step = step || 2;
    if (def.model && step <= 2) return { pts: def.model.rest(), cols: def.model.cols, image: null, model: def.model };
    var S = 160, cv = document.createElement('canvas'); cv.width = cv.height = S;
    var c = cv.getContext('2d'); def.draw(c); shade(c);
    var d = c.getImageData(0, 0, S, S).data, on = new Uint8Array(S * S), x, y, top = S;
    for (y = 0; y < S; y++) for (x = 0; x < S; x++) if (d[(y * S + x) * 4 + 3] > 120) { on[y * S + x] = 1; if (y < top) top = y; }
    var H = 154 - top, pts = [], cols = [], key = {};
    function run(x, y, dx, dy) { var n = 0; while (x >= 0 && y >= 0 && x < S && y < S && on[y * S + x]) { n++; x += dx; y += dy; } return n; }
    for (y = 0; y < S; y += step) for (x = 0; x < S; x += step) {
      if (!on[y * S + x]) continue;
      var e = Math.min(run(x, y, 1, 0), run(x, y, -1, 0), run(x, y, 0, 1), run(x, y, 0, -1));
      var i = (y * S + x) * 4, r = d[i] >> 4, g = d[i + 1] >> 4, b = d[i + 2] >> 4; // quantise colour
      var k = r + ',' + g + ',' + b;
      if (key[k] === undefined) { key[k] = cols.length; cols.push([d[i], d[i + 1], d[i + 2]]); }
      var px = (x - 80) / H, py = (154 - y) / H, z = Math.min(e, 22) * 0.85 / H;
      var jit = function () { return (Math.random() - .5) * step / H; };
      if (e < 3) pts.push(px + jit(), py + jit(), 0, key[k]);
      else { pts.push(px + jit(), py + jit(), z, key[k]); pts.push(px + jit(), py + jit(), -z, key[k]); }
    }
    return { pts: new Float32Array(pts), cols: cols, image: cv };
  }

  // a creature made from a loaded 3D model (model-rig.js); its card picture is the model seen from the side
  function fromModel(rig, name) {
    return { id: 'model', name: name || 'Moss Newt', type: '3D model', tag: 'Moss', color: '#9be37a', glow: '#c8ff9e', draw: rig.drawSide, model: rig };
  }

  root.CREATURES = CREATURES;
  root.creatureFromModel = fromModel;
  root.buildCreaturePoints = buildPoints;
})(this);
