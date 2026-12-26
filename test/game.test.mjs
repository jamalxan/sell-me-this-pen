import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { envelope, newGame, parseBuyer, playTurn, score, script, TAGS } from '../skills/sell-me-this-pen/scripts/engine.mjs';
import { cardHtml, cardSvg, wrap } from '../skills/sell-me-this-pen/scripts/card.mjs';

const ROOT = new URL('../skills/sell-me-this-pen/', import.meta.url);
const buyers = readdirSync(new URL('buyers/', ROOT)).map((f) => parseBuyer(readFileSync(new URL(`buyers/${f}`, ROOT), 'utf8')));
const start = (b = buyers[0]) => newGame({ gameId: 'aaaaaaaa', buyer: b, secret: b.secrets[0], nonce: 'n' });
const play = (s, ...turns) => turns.reduce((g, t) => playTurn(g, t.split('+')), s);

test('every buyer can be beaten in time with good selling', () => {
  for (const b of buyers) {
    const g = play(start(b), 'discovery', 'followup', 'hit', 'resolve+relevant', 'proof', 'honest+relevant', 'close');
    assert.equal(g.verdict, 'SOLD', b.id);
  }
});
test('no buyer falls for pitching, discounts or pressure', () => {
  for (const b of buyers) for (const t of ['pitch', 'discount', 'pressure', 'proof', 'close', 'smalltalk']) {
    let g = start(b);
    while (!g.verdict) g = playTurn(g, [t]);
    assert.equal(g.verdict, 'NOT SOLD', `${b.id} ${t}`);
  }
});
test('SOLD always needs a revealed, resolved objection and enough trust (random play)', () => {
  const tags = Object.keys(TAGS);
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  let sold = 0;
  for (let i = 0; i < 20000; i++) {
    let g = start(buyers[i % buyers.length]);
    while (!g.verdict) { try { g = playTurn(g, [...new Set([tags[rnd(tags.length)], tags[rnd(tags.length)]])]); } catch { /* illegal tag now */ } }
    assert.ok(g.trust >= 0 && g.trust <= 10 && g.turns.length <= 10);
    const { total } = score(g);
    assert.ok(total >= 0 && total <= 100);
    if (g.verdict === 'SOLD') { sold++; assert.ok(g.revealed && g.resolved && g.trust >= g.buyer.needsTrust); }
  }
  assert.ok(sold > 0);
});
test('naming the objection reveals it, and it can be resolved in the same message', () => {
  const g = play(start(), 'hit+resolve');
  assert.ok(g.revealed && g.resolved);
});
test('a patient seller who never guesses can still win easy and medium buyers', () => {
  for (const b of buyers.filter((x) => x.difficulty !== 'hard')) {
    let g = start(b);
    while (!g.revealed) g = playTurn(g, ['followup']);
    g = play(g, 'resolve', 'proof', 'relevant', 'close');
    assert.equal(g.verdict, 'SOLD', b.id);
  }
});
test('a dodge is not hidden by a good question', () => {
  const g = play(start(), 'followup+honest+dodge');
  assert.deepEqual([g.trust, g.clues], [start().trust - 1, 0]);
});
test('the first collapse of trust is a warning, the second ends the game', () => {
  const g = play(start(), 'false');
  assert.deepEqual([g.trust, g.verdict, g.warned], [1, null, true]);
  assert.equal(playTurn(g, ['pressure']).reason, 'walked-away');
});
test('every invented claim costs ten points, even in a won game', () => {
  const clean = play(start(), 'discovery', 'hit', 'resolve+proof', 'relevant', 'close');
  const lied = play(start(), 'discovery', 'hit', 'unbacked', 'resolve+proof', 'relevant', 'close');
  assert.deepEqual([clean.verdict, lied.verdict], ['SOLD', 'SOLD']);
  assert.ok(score(clean).total - score(lied).total >= 10);
});
test('a refused close states its true reason', () => {
  const dilnoza = buyers.find((b) => b.id === 'dilnoza-rahimova');
  const why = (...turns) => script(play(start(dilnoza), ...turns)).at(-1);
  assert.match(why('close'), /still hidden/);
  assert.match(why('hit', 'close'), /not answered/);
  assert.match(why('hit+resolve', 'relevant', 'close'), /check/);
  assert.match(why('discovery', 'hit+resolve', 'proof', 'close'), /too early/);
  assert.match(why('dodge', 'dodge', 'hit+resolve', 'dodge', 'dodge', 'proof', 'close'), /trust was below/);
  assert.ok(!script(play(start(dilnoza), 'pitch')).length);
});
test('illegal moves are rejected and do not use up a message', () => {
  for (const t of [['resolve'], ['nope'], [], ['pitch', 'pitch'], ['toString']]) assert.throws(() => playTurn(start(), t));
  assert.throws(() => playTurn(play(start(), 'hit'), ['hit']));
});
test('a lie or pressure earns no clue and closes no deal', () => {
  assert.equal(play(start(), 'discovery+pressure').clues, 0);
  assert.notEqual(play(start(), 'hit+resolve', 'proof+relevant', 'relevant', 'close+pressure').verdict, 'SOLD');
});
test('a ready buyer who is never asked does not buy', () => {
  const g = play(start(), 'hit+resolve', ...Array(9).fill('proof'));
  assert.deepEqual([g.verdict, g.reason], ['NOT SOLD', 'never-asked']);
});
test('the envelope number changes if the secret changes', () => {
  const [a, b] = buyers[0].secrets;
  assert.notEqual(envelope(a, 'n'), envelope(b, 'n'));
});
test('broken buyer files are explained', () => {
  const src = readFileSync(new URL('buyers/nigora-karimova.md', ROOT), 'utf8').replace(/\r\n/g, '\n'); // git may check out CRLF on Windows
  assert.throws(() => parseBuyer(src.replace('difficulty: easy', 'difficulty: brutal')), /difficulty/);
  assert.throws(() => parseBuyer(src.replace(/- clue 2:.*\n/, '')), /burned-before/);
  assert.doesNotThrow(() => parseBuyer(src.replace(/\n/g, '\r\n')));
});
test('card text is escaped and wrapped', () => {
  const evil = '</script><script>alert(1)</script>"&\u0007';
  const card = { product: evil, best_line: evil, biggest_mistake: evil, try_next: evil, total: 1, rank: 'x', state: play(start(), 'pressure', 'pressure', 'pressure') };
  assert.ok(!cardSvg(card).includes('<script'));
  assert.equal(cardHtml(card).match(/<script/g).length, 1);
  assert.equal(cardHtml(card).match(/<\/script/g).length, 1);
  for (const s of ['a'.repeat(300), '你好'.repeat(80), 'word '.repeat(90).trim()]) {
    const l = wrap(s, 40, 3);
    assert.equal(l.length, 3);
    assert.ok(l[2].endsWith('…'));
  }
});
test('the command line plays a whole game', () => {
  const env = { ...process.env, SELL_ME_THIS_PEN_HOME: mkdtempSync(join(tmpdir(), 'pen-')) };
  const cli = fileURLToPath(new URL('scripts/game.mjs', ROOT));
  const run = (...a) => execFileSync(process.execPath, [cli, ...a], { env, encoding: 'utf8' });
  const first = run('start', 'nigora-karimova');
  const id = first.match(/^GAME: (\w+)/m)[1];
  assert.match(first, /ENVELOPE: #[a-f0-9]{12}/);
  assert.equal(spawnSync(process.execPath, [cli, 'finish', id], { env }).status, 1);
  assert.equal(spawnSync(process.execPath, [cli, 'turn', '../../etc', 'pitch'], { env }).status, 1);
  run('turn', id, 'hit', 'resolve'); run('turn', id, 'proof', 'relevant');
  assert.match(run('turn', id, 'close'), /VERDICT: SOLD/);
  writeFileSync(join(env.SELL_ME_THIS_PEN_HOME, id, 'result.json'), JSON.stringify({ product: 'A pen', best_line: 'b', biggest_mistake: 'm', try_next: 't' }));
  assert.match(run('finish', id), /SEAL: intact/);
});
