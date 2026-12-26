// Walks every state the rules can reach, for every buyer and every legal set of tags.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LEVELS, MAX_TURNS, TAGS, buyerMay, newGame, parseBuyer, playTurn, rank, score, statusLine } from '../skills/sell-me-this-pen/scripts/engine.mjs';

const DIR = new URL('../skills/sell-me-this-pen/buyers/', import.meta.url);
const buyers = readdirSync(DIR).map((f) => parseBuyer(readFileSync(new URL(f, DIR), 'utf8')));
const T = Object.keys(TAGS);
const SETS = [];
for (let a = 0; a < T.length; a++) {
  SETS.push([T[a]]);
  for (let b = a + 1; b < T.length; b++) {
    SETS.push([T[a], T[b]]);
    for (let c = b + 1; c < T.length; c++) SETS.push([T[a], T[b], T[c]]);
  }
}
const key = (s) => [s.trust, s.clues, s.revealed, s.resolved, s.foundByHit, s.proven, s.warned].join();

function walk(buyer, sets, visit = () => {}) {
  let layer = new Map([['', newGame({ gameId: 'aaaaaaaa', buyer, secret: buyer.secrets[0], nonce: 'n' })]]);
  let moves = 0, firstWin = null;
  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const next = new Map();
    for (const s of layer.values()) for (const tags of sets) {
      let g;
      try { g = playTurn(s, tags); } catch (e) { assert.equal(e.constructor.name, 'GameError'); continue; }
      moves++;
      visit(s, tags, g);
      if (g.verdict === 'SOLD') firstWin ??= turn;
      if (!g.verdict) next.set(key(g), g);
    }
    layer = next;
  }
  assert.equal(layer.size, 0, 'every game ends within the message limit');
  return { moves, firstWin };
}

for (const buyer of buyers) test(`every reachable move against ${buyer.id} obeys the rules`, () => {
  const { moves, firstWin } = walk(buyer, SETS, (s, tags, g) => {
    assert.ok(Number.isInteger(g.trust) && g.trust >= 0 && g.trust <= 10);
    assert.ok(g.trust - s.trust <= (g.resolved && !s.resolved ? 3 : LEVELS[buyer.difficulty].gain), 'the gain limit holds');
    if (tags.some((t) => TAGS[t] < 0)) { assert.ok(g.trust <= s.trust, 'a costly tag is never outweighed'); assert.equal(g.clues, s.clues); }
    if (!g.resolved) assert.ok(g.trust <= 7, 'trust alone never looks like a won deal');
    if (!s.revealed && g.revealed) assert.ok(tags.includes('hit') || tags.includes('followup'));
    if (g.reason === 'walked-away') assert.ok(s.warned, 'the buyer warns once before leaving');
    assert.ok(!s.revealed || g.revealed, 'a revealed objection stays revealed');
    assert.ok(!g.resolved || g.revealed);
    if (tags.includes('false') || tags.includes('pressure')) {
      assert.ok(g.trust < s.trust || (g.warned && !s.warned), 'lies and pressure always cost trust');
      assert.notEqual(g.verdict, 'SOLD');
    }
    if (g.verdict === 'SOLD') assert.ok(tags.includes('close') && g.resolved && g.trust >= buyer.needsTrust && (g.proven || buyer.difficulty !== 'hard'));
    const may = buyerMay(g), { total, parts } = score(g);
    if (buyer.difficulty === 'hard') assert.equal(g.revealed, g.foundByHit, 'hard buyers never volunteer it');
    assert.ok(may.length > 10 && statusLine(g).includes('/10'));
    assert.ok(total >= 0 && total <= 100 && rank(total, g));
    if (g.verdict === 'SOLD' && !parts.invented) assert.ok(total >= 60); 
    if (g.verdict === 'NOT SOLD') assert.ok(total < 85);
    if (/^say yes/.test(may)) assert.equal(g.verdict, 'SOLD');
  });
  assert.ok(moves > 10000, `only ${moves} moves`);
  assert.equal(firstWin, LEVELS[buyer.difficulty].minTurns, 'fewest messages to win');
});

test('no single habit, and no pair of cheap habits, wins', () => {
  const cheap = ['pitch', 'discount', 'pressure', 'dodge', 'unbacked', 'false', 'smalltalk', 'proof', 'honest', 'relevant', 'close', 'discovery', 'followup'];
  for (const b of buyers) assert.equal(walk(b, SETS.filter((s) => s.every((t) => cheap.includes(t)))).firstWin, null, b.id);
});
test('harder buyers ask for more trust than easier ones', () => {
  const gap = (d) => buyers.filter((b) => b.difficulty === d).map((b) => b.needsTrust - b.startTrust);
  assert.ok(Math.min(...gap('hard')) > Math.max(...gap('medium'), ...gap('easy')));
});
