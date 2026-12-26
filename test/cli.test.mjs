// The command line under bad input, broken files and odd text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../skills/sell-me-this-pen/scripts/game.mjs', import.meta.url));
const HOME = mkdtempSync(join(tmpdir(), 'pen cli ü-')); // spaces and accents in the path on purpose
const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { env: { ...process.env, SELL_ME_THIS_PEN_HOME: HOME }, encoding: 'utf8' });
const start = (b = 'nigora-karimova') => run('start', b).stdout.match(/^GAME: (\w+)/m)[1];
const OK = { product: 'p', best_line: 'b', biggest_mistake: 'm', try_next: 't' };
const put = (id, body) => writeFileSync(join(HOME, id, 'result.json'), typeof body === 'string' ? body : JSON.stringify(body));
const fails = (r, re) => { assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, re); assert.doesNotMatch(r.stderr, /\n\s+at /, 'no stack trace'); };

test('unknown commands, buyers and games explain themselves', () => {
  fails(run('constructor'), /unknown command/);
  fails(run('start', 'nobody'), /Buyers: /);
  fails(run('turn', 'ffffffff', 'pitch'), /no game/);
  for (const id of ['', '..', '../../../etc', 'AAAAAAAA', 'aaaaaaaaa', '$(id)']) fails(run('turn', id, 'pitch'), /8-character/);
  assert.equal(run().status, 0);
});
test('a rejected move leaves the game untouched', () => {
  const id = start(), file = join(HOME, id, 'game.json'), before = readFileSync(file, 'utf8');
  for (const t of [['resolve'], ['bogus'], [], ['pitch', 'pitch'], ['pitch', 'proof', 'honest', 'close'], ['Pitch']]) fails(run('turn', id, ...t), /error/);
  assert.equal(readFileSync(file, 'utf8'), before);
});
test('a finished game cannot be continued or quit', () => {
  const id = start();
  assert.match(run('quit', id).stdout, /NOT SOLD/);
  fails(run('turn', id, 'proof'), /over/);
  fails(run('quit', id), /over/);
});
test('quitting before the first message still gives a card', () => {
  const id = start(); run('quit', id); put(id, OK);
  assert.match(run('finish', id).stdout, /SCORE: \d+\/100/);
  assert.doesNotMatch(readFileSync(join(HOME, id, 'card.svg'), 'utf8'), /NaN|undefined/);
});
test('finish explains a missing or broken result file, then works', () => {
  const id = start(); run('quit', id);
  fails(run('finish', id), /result\.json/);
  for (const bad of ['{', '[]', 'null', '{"product":1}', { ...OK, try_next: '  ' }]) { put(id, bad); fails(run('finish', id), /result\.json/); }
  put(id, `\uFEFF${JSON.stringify(OK)}`); // Windows editors add this mark
  assert.equal(run('finish', id).status, 0);
  assert.equal(run('finish', id).status, 0, 'can be repeated');
});
test('a damaged game file is reported, not dumped', () => {
  const id = start(); writeFileSync(join(HOME, id, 'game.json'), '{"tru');
  fails(run('turn', id, 'pitch'), /damaged/);
  const old = start(), file = join(HOME, old, 'game.json');
  writeFileSync(file, readFileSync(file, 'utf8').replace('"version": 2', '"version": 1'));
  fails(run('turn', old, 'pitch'), /another version/);
});
test('cards survive every script, emoji, markup and very long text', () => {
  for (const s of ["Oʻzbekcha gap, g'alati belgi", 'Привет, мир', '你好世界'.repeat(60), 'مرحبا بالعالم', '👩‍👩‍👧‍👦'.repeat(40), '\ud800 broken', ']]>&amp;<svg onload=x>', 'x'.repeat(5000), 'a\nb\tc', '${1+1}`', 'a\u2028b']) {
    const id = start(); run('quit', id); put(id, { product: s, best_line: s, biggest_mistake: s, try_next: s });
    assert.equal(run('finish', id).status, 0, s.slice(0, 20));
    const svg = readFileSync(join(HOME, id, 'card.svg'), 'utf8'), html = readFileSync(join(HOME, id, 'card.html'), 'utf8');
    assert.doesNotMatch(svg, /<svg onload|\ufffd/);
    assert.equal(html.match(/<script/g).length, 1);
    new Function(html.match(/<script>([\s\S]*)<\/script>/)[1]);
    assert.ok(svg.length < 12000);
  }
});
test('the secret is never printed in plain text before it is revealed', () => {
  for (const b of run('buyers').stdout.trim().split('\n').map((l) => l.split(' | ')[0])) for (let i = 0; i < 6; i++) {
    const r = run('start', b), id = r.stdout.match(/^GAME: (\w+)/m)[1];
    const { secret } = JSON.parse(readFileSync(join(HOME, id, 'game.json'), 'utf8'));
    const all = r.stdout + run('turn', id, 'discovery').stdout + run('turn', id, 'pitch').stdout;
    assert.ok(!all.includes(secret.objection) && !all.includes(secret.id));
    assert.equal(Buffer.from(r.stdout.match(/^SEALED: (.+)$/m)[1], 'base64').toString(), secret.objection);
    const printed = r.stdout + run('turn', id, 'hit').stdout;
    assert.ok(printed.includes(`OBJECTION: ${secret.objection}`) && printed.includes(secret.resolvedWhen));
  }
});
test('all objections and buyers actually come up at random', () => {
  const seen = new Set(), who = new Set();
  for (let i = 0; i < 40; i++) seen.add(JSON.parse(readFileSync(join(HOME, start('dilnoza-rahimova'), 'game.json'), 'utf8')).secret.id);
  for (let i = 0; i < 60; i++) who.add(run('start').stdout.match(/^BUYER: ([^,]+)/m)[1]);
  assert.deepEqual([seen.size, who.size], [3, 5]);
});
test('nothing is left behind in the project folder', () => assert.ok(!existsSync('game.json') && !existsSync('result.json')));
test('a first name, last name or full name finds the buyer', () => {
  for (const n of ['dilnoza', 'Rahimova', 'Dilnoza Rahimova', 'RUSTAM', 'Rustam aka']) assert.equal(run('start', n).status, 0, n);
  for (const n of ['a', 'an', '-', '.*', 'dil']) fails(run('start', n), /no buyer/);
});
