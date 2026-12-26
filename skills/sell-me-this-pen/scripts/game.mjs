#!/usr/bin/env node
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameError, MAX_POINTS, REASONS, TAGS, buyerMay, envelope, newGame, parseBuyer, playTurn, rank, score, script, statusLine } from './engine.mjs';
import { cardHtml, cardSvg } from './card.mjs';

const BUYERS = join(dirname(fileURLToPath(import.meta.url)), '..', 'buyers');
const HOME = process.env.SELL_ME_THIS_PEN_HOME || join(homedir(), '.sell-me-this-pen');

const out = (...lines) => console.log(lines.join('\n'));

function loadBuyers() {
  return readdirSync(BUYERS).filter((f) => f.endsWith('.md')).sort().map((f) => {
    const path = join(BUYERS, f);
    try {
      const buyer = parseBuyer(readFileSync(path, 'utf8'));
      if (`${buyer.id}.md` !== f) throw new GameError(`"id" must match the file name (${f})`);
      return { ...buyer, path };
    } catch (e) { throw new GameError(`${f}: ${e.message}`); }
  });
}

// "dilnoza", "Rahimova" and "Dilnoza Rahimova" all work, as long as one buyer fits.
function byName(all, input) {
  const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
  const hits = all.filter((b) => [b.id, norm(b.name)].some((n) => `-${n}-`.includes(`-${norm(input)}-`)));
  return hits.length === 1 ? hits[0] : undefined;
}

function dirOf(id) {
  if (!/^[a-f0-9]{8}$/.test(id ?? '')) throw new GameError('give the 8-character game id printed by "start"');
  return join(HOME, id);
}
function load(id) {
  const file = join(dirOf(id), 'game.json');
  if (!existsSync(file)) throw new GameError(`no game ${id} in ${HOME}`);
  let state;
  try {
    state = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(state?.turns)) throw new Error('unexpected contents');
  } catch (e) { throw new GameError(`${file} is damaged (${e.message}). Start a new game.`); }
  if (state.version !== 2) throw new GameError(`game ${id} was started with another version of the rules. Start a new game.`);
  return state;
}
function save(state) {
  const file = join(dirOf(state.gameId), 'game.json');
  writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2), { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}
const verdictLines = (s) => [`VERDICT: ${s.verdict} (${REASONS[s.reason]})`, `RESULT DIR: ${dirOf(s.gameId)}`];

const commands = {
  buyers() {
    out(...loadBuyers().map((b) => `${b.id} | ${b.name} | ${b.role} | ${b.difficulty}`));
  },
  start(id) {
    const all = loadBuyers();
    const buyer = !id || id === 'random' ? all[randomInt(all.length)] : all.find((b) => b.id === id) ?? byName(all, id);
    if (!buyer) throw new GameError(`no buyer "${id}". Buyers: ${all.map((b) => b.id).join(', ')}`);
    const secret = buyer.secrets[randomInt(buyer.secrets.length)];
    const state = newGame({ gameId: randomBytes(4).toString('hex'), buyer, secret, nonce: randomBytes(8).toString('hex') });
    mkdirSync(dirOf(state.gameId), { recursive: true });
    save(state);
    const sealed = Buffer.from(secret.objection).toString('base64');
    out(`GAME: ${state.gameId}`, `BUYER: ${buyer.name}, ${buyer.role} (${buyer.difficulty})`, `BUYER FILE: ${buyer.path}`,
      `ENVELOPE: #${state.envelope}`, `SEALED: ${sealed}`, `OPENING: ${buyer.opening}`, `STATUS: ${statusLine(state)}`);
  },
  turn(id, ...tags) {
    const state = playTurn(load(id), tags);
    save(state);
    out(`REVEALED: ${state.revealed ? 'yes' : 'no'}`, `BUYER MAY: ${buyerMay(state)}`, ...script(state), `STATUS: ${statusLine(state)}`);
    if (state.verdict) out(...verdictLines(state));
  },
  quit(id) {
    const state = load(id);
    if (state.verdict) throw new GameError(`this game is over: ${state.verdict}`);
    Object.assign(state, { verdict: 'NOT SOLD', reason: 'quit' });
    save(state);
    out(...verdictLines(state));
  },
  finish(id) {
    const state = load(id);
    if (!state.verdict) throw new GameError('the game is still running');
    const dir = dirOf(id);
    let raw;
    try { raw = JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8').replace(/^\uFEFF/, '')); } catch (e) {
      throw new GameError(`cannot read ${join(dir, 'result.json')}: ${e.message}`);
    }
    const text = {};
    for (const k of ['product', 'best_line', 'biggest_mistake', 'try_next']) {
      if (typeof raw?.[k] !== 'string' || !raw[k].trim()) throw new GameError(`result.json needs a text value for "${k}"`);
      text[k] = raw[k].replace(/\p{Surrogate}/gu, '').replace(/\s+/g, ' ').trim();
    }
    const { total, parts } = score(state);
    const card = { ...text, total, rank: rank(total, state), state };
    writeFileSync(join(dir, 'card.svg'), cardSvg(card));
    writeFileSync(join(dir, 'card.html'), cardHtml(card));
    const ok = envelope(state.secret, state.nonce) === state.envelope;
    out(`VERDICT: ${state.verdict} (${REASONS[state.reason]})`, `SCORE: ${total}/100, "${card.rank}"`,
      `POINTS: ${Object.entries(parts).map(([k, v]) => (k in MAX_POINTS ? `${k} ${v}/${MAX_POINTS[k]}` : `${k} claims ${v}`)).join(', ')}`,
      `ENVELOPE #${state.envelope}: ${state.secret.objection}`,
      `SEAL: ${ok ? 'intact' : 'BROKEN'} (sha256 of "${state.nonce}:${state.secret.id}:<objection>")`,
      `TURNS: ${state.turns.map((t, i) => `${i + 1}.${t.tags.join('+')}(${t.delta >= 0 ? '+' : ''}${t.delta})`).join(' ')}`,
      `CARD: ${join(dir, 'card.html')}`);
  },
  lint() {
    const all = loadBuyers();
    out(`${all.length} buyers, ${all.reduce((n, b) => n + b.secrets.length, 0)} secrets, all valid`);
  },
  help() {
    out('game.mjs buyers | start <buyer|random> | turn <game> <tag...> | quit <game> | finish <game> | lint', `tags: ${Object.keys(TAGS).join(', ')}`);
  },
};

const [cmd = 'help', ...args] = process.argv.slice(2);
try {
  if (!Object.hasOwn(commands, cmd)) throw new GameError(`unknown command "${cmd}"`);
  commands[cmd](...args);
} catch (e) {
  if (!(e instanceof GameError)) throw e;
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
