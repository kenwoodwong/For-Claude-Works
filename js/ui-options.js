/* UI options: every look-and-feel choice in the demo, each with 2 or 3 variants that switch live.
 * CSS variants hang off body[data-ui-*]; the rest are read by app.js and scene.js through CardUI.get(). */
(function (root) {
  'use strict';
  var GROUPS = [
    { id: 'theme', name: 'Colour theme', opts: [['night', 'Night holo'], ['neon', 'Neon arcade'], ['light', 'Clean light']] },
    { id: 'hud', name: 'HP display', opts: [['bars', 'Bars on top'], ['numbers', 'Big numbers'], ['float', 'Over creatures']] },
    { id: 'bar', name: 'HP bar style', opts: [['smooth', 'Smooth'], ['segments', 'Segments']] },
    { id: 'moves', name: 'Move buttons', opts: [['cards', 'Cards + hints'], ['icons', 'Big icons'], ['rows', 'List rows']] },
    { id: 'sheet', name: 'Attack / defence panel', opts: [['full', 'Full'], ['compact', 'Compact']] },
    { id: 'banner', name: 'Turn banner', opts: [['big', 'Big'], ['small', 'Small pill'], ['off', 'Off']] },
    { id: 'curtain', name: 'Pass-the-phone screen', opts: [['plain', 'Plain'], ['card', 'Show card'], ['hold', 'Hold to reveal']] },
    { id: 'timer', name: 'Defence timer', opts: [['8', '8 s'], ['5', '5 s'], ['off', 'No timer']] },
    { id: 'look', name: 'Creature look', opts: [['glow', 'Glow'], ['solid', 'Solid']] },
    { id: 'ko', name: 'Knockout', opts: [['topple', 'Topple over'], ['dissolve', 'Dissolve into points']] }
  ];
  // Ken's picks so far become the defaults; any group not listed uses its first option.
  var KEN_PICKS = { theme: 'night', hud: 'float', bar: 'smooth', moves: 'rows', sheet: 'compact' };
  function def(g) { return KEN_PICKS[g.id] || g.opts[0][0]; }
  var KEY = 'cardbattle-ui-v2', picks = {}, listeners = [];
  GROUPS.forEach(function (g) { picks[g.id] = def(g); });
  try { var saved = JSON.parse(localStorage.getItem(KEY) || '{}'); GROUPS.forEach(function (g) { if (g.opts.some(function (o) { return o[0] === saved[g.id]; })) picks[g.id] = saved[g.id]; }); } catch (e) { /* storage off */ }

  function apply() {
    GROUPS.forEach(function (g) { document.body.setAttribute('data-ui-' + g.id, picks[g.id]); });
    listeners.forEach(function (fn) { fn(picks); });
  }
  function set(id, val) {
    picks[id] = val; try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch (e) { /* storage off */ }
    apply(); render();
  }
  function label(id) { var g = GROUPS.filter(function (x) { return x.id === id; })[0]; return g.opts.filter(function (o) { return o[0] === picks[id]; })[0][1]; }
  function summary() { return 'UI picks: ' + GROUPS.map(function (g) { return g.name + ' = ' + label(g.id); }).join('; '); }

  function render() {
    var box = document.getElementById('uiGroups'); if (!box) return;
    box.innerHTML = GROUPS.map(function (g) {
      return '<fieldset><legend>' + g.name + '</legend><div class="seg" role="radiogroup" aria-label="' + g.name + '">' +
        g.opts.map(function (o) { return '<button type="button" role="radio" data-g="' + g.id + '" data-v="' + o[0] + '" aria-checked="' + (picks[g.id] === o[0]) + '">' + o[1] + '</button>'; }).join('') +
        '</div></fieldset>';
    }).join('');
  }
  function open() { render(); document.getElementById('uiMsg').textContent = ''; document.getElementById('uiPanel').hidden = false; document.getElementById('uiDone').focus(); }
  function close() { document.getElementById('uiPanel').hidden = true; }

  function boot() {
    document.getElementById('uiGroups').addEventListener('click', function (e) { var b = e.target.closest('button[data-g]'); if (b) set(b.dataset.g, b.dataset.v); });
    document.getElementById('uiDone').onclick = close;
    document.getElementById('uiReset').onclick = function () { GROUPS.forEach(function (g) { picks[g.id] = def(g); }); set('theme', picks.theme); };
    document.getElementById('uiCopy').onclick = function () {
      var t = summary(), msg = document.getElementById('uiMsg');
      var show = function () { msg.textContent = t; msg.classList.add('sel'); };
      try { navigator.clipboard.writeText(t).then(function () { msg.textContent = 'Copied. Paste it to me in the chat, or just tell me your picks.'; msg.classList.remove('sel'); }, show); } catch (e) { show(); }
    };
    apply();
  }

  root.CardUI = { GROUPS: GROUPS, get: function (id) { return picks[id]; }, set: set, onChange: function (fn) { listeners.push(fn); fn(picks); }, open: open, close: close, summary: summary, boot: boot };
})(this);
