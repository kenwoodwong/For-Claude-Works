/* Card battle engine: pure rules, no DOM, no drawing.
 * Port target: the v4.4 AR viewer can load this file unchanged and drive its own
 * point-cloud animations from the result objects (outcome / damage / reflect).
 *
 * Every rule lives in BATTLE_CONFIG. "owner" = decided by the owner, "suggested" = placeholder default.
 */
(function (root) {
  'use strict';

  var BATTLE_CONFIG = {
    rounds: 3,                    // owner: three rounds
    screens: ['attack', 'defend'],// owner: an attack screen and a defence screen
    players: 'hotseat',           // owner: two players take turns on one phone
    language: 'en',               // owner: whole game in English
    firstAttacker: 'p1',          // suggested: Player 1 attacks first in every round
    maxHp: 100,                   // suggested: same HP for every creature
    defendSeconds: 8,             // suggested: no choice in time = Guard
    counterDamage: 15,            // suggested: damage a successful Counter sends back
    tieRule: 'draw',              // suggested: equal HP after round 3 = draw
    attacks: {                    // suggested
      pounce: { name: 'Pounce', power: 30, hint: 'Hits hardest. Dodge avoids it.' },
      snap:   { name: 'Snap',   power: 22, hint: 'Quick. Only Guard stops most of it.' },
      feint:  { name: 'Feint',  power: 16, hint: 'Breaks Guard. Counter beats it.' }
    },
    defences: {                   // suggested
      guard:   { name: 'Guard',   hint: 'Shrinks Snap, halves Pounce. Feint breaks it.' },
      dodge:   { name: 'Dodge',   hint: 'Avoids Pounce completely.' },
      counter: { name: 'Counter', hint: 'Beats Feint and hits back. Weak to Pounce.' }
    },
    // damage multiplier: attack x defence (suggested)
    table: {
      pounce: { guard: 0.5,  dodge: 0, counter: 1.5 },
      snap:   { guard: 0.25, dodge: 1, counter: 1 },
      feint:  { guard: 1.5,  dodge: 1, counter: 0 }
    },
    // kept for a later 1-player mode (not used in hot-seat)
    cpu: {
      attackWeights:  { pounce: 0.4, snap: 0.35, feint: 0.25 },
      defenceWeights: { guard: 0.45, dodge: 0.3, counter: 0.25 }
    }
  };

  function pickWeighted(weights, rng) {
    var keys = Object.keys(weights), total = 0, i;
    rng = rng || Math.random;
    for (i = 0; i < keys.length; i++) total += weights[keys[i]];
    var r = rng() * total;
    for (i = 0; i < keys.length; i++) { r -= weights[keys[i]]; if (r <= 0) return keys[i]; }
    return keys[keys.length - 1];
  }

  // outcome names the visuals can switch on
  function outcomeOf(defence, mult) {
    if (defence === 'dodge' && mult === 0) return 'dodged';
    if (defence === 'counter' && mult === 0) return 'countered';
    if (defence === 'counter') return 'counterFailed';
    if (defence === 'guard' && mult > 1) return 'guardBroken';
    if (defence === 'guard') return 'guarded';
    return 'hit';
  }

  function other(side) { return side === 'p1' ? 'p2' : 'p1'; }

  function createBattle(config) {
    var cfg = config || BATTLE_CONFIG;
    var s = {
      round: 1,
      attacker: cfg.firstAttacker,   // whose attack this turn is
      phase: 'attack',               // attack -> defend -> (resolve) -> attack ... -> over
      hp: { p1: cfg.maxHp, p2: cfg.maxHp },
      log: [],
      winner: null,                  // 'p1' | 'p2' | 'draw'
      endReason: null                // 'ko' | 'rounds'
    };
    var secretAttack = null;

    function advance() {
      if (s.hp.p1 <= 0 || s.hp.p2 <= 0) {
        s.phase = 'over'; s.endReason = 'ko';
        s.winner = s.hp.p1 <= 0 && s.hp.p2 <= 0 ? 'draw' : (s.hp.p1 <= 0 ? 'p2' : 'p1');
        return;
      }
      if (s.attacker !== cfg.firstAttacker) { // both have attacked: round over
        if (s.round >= cfg.rounds) {
          s.phase = 'over'; s.endReason = 'rounds';
          s.winner = s.hp.p1 === s.hp.p2 ? cfg.tieRule : (s.hp.p1 > s.hp.p2 ? 'p1' : 'p2');
          return;
        }
        s.round++;
      }
      s.attacker = other(s.attacker);
      s.phase = 'attack';
    }

    return {
      config: cfg,
      get state() { return JSON.parse(JSON.stringify(s)); },
      // attacker locks in a move (kept secret until the defender answers)
      chooseAttack: function (attack) {
        if (s.phase !== 'attack') throw new Error('not attack phase');
        if (!cfg.attacks[attack]) throw new Error('unknown attack');
        secretAttack = attack; s.phase = 'defend';
      },
      // defender answers (null = ran out of time = guard); returns the result
      chooseDefence: function (defence) {
        if (s.phase !== 'defend') throw new Error('not defend phase');
        defence = defence || 'guard';
        var attacker = s.attacker, defender = other(attacker), attack = secretAttack;
        var mult = cfg.table[attack][defence];
        var damage = Math.round(cfg.attacks[attack].power * mult);
        var outcome = outcomeOf(defence, mult);
        var reflect = outcome === 'countered' ? cfg.counterDamage : 0;
        s.hp[defender] = Math.max(0, s.hp[defender] - damage);
        s.hp[attacker] = Math.max(0, s.hp[attacker] - reflect);
        secretAttack = null;
        var r = { round: s.round, attacker: attacker, defender: defender, attack: attack, defence: defence,
          mult: mult, damage: damage, reflect: reflect, outcome: outcome,
          hp: { p1: s.hp.p1, p2: s.hp.p2 } };
        s.log.push(r);
        advance();
        r.winner = s.winner;
        return r;
      }
    };
  }

  var api = { BATTLE_CONFIG: BATTLE_CONFIG, createBattle: createBattle, pickWeighted: pickWeighted, other: other };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CardBattle = api;
})(this);
