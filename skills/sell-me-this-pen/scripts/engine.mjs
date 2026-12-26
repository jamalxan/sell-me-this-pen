// Pure game rules: no file access and no clock, so everything here can be tested.
import { createHash } from 'node:crypto';

export const MAX_TURNS = 10;
export const MAX_TRUST = 10;
export const UNANSWERED_CAP = 7; // trust stops here while the real objection stands
// gain: most trust one message can earn. revealAt: good questions before the buyer
// says the objection unprompted; hard buyers never do, the seller has to name it. minTurns: nobody signs before this message. proof: whether they need something checkable to buy.
export const LEVELS = {
  easy: { gain: 2, revealAt: 3, minTurns: 3, proof: false },
  medium: { gain: 1, revealAt: 4, minTurns: 4, proof: false },
  hard: { gain: 1, revealAt: Infinity, minTurns: 5, proof: true },
};

// Effect of each tag on trust. "close" and "resolve" also depend on the state.
export const TAGS = {
  discovery: 1, followup: 1, relevant: 1, proof: 1, honest: 1, hit: 2, resolve: 3, close: 0,
  pitch: 0, discount: -1, pressure: -2, dodge: -1, unbacked: -1, false: -3, smalltalk: 0,
};

export class GameError extends Error {}

export function parseBuyer(text) {
  const src = text.replace(/\r\n/g, '\n');
  const fm = src.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) throw new GameError('missing frontmatter');
  const meta = {};
  for (const line of fm[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const secrets = src.split(/^## Secrets\s*$/m)[1]?.split(/^### /m).slice(1).map((block) => {
    const get = (key) => block.match(new RegExp(`^- ${key}:\\s*(.+)$`, 'm'))?.[1].trim();
    return {
      id: block.split('\n')[0].trim(),
      objection: get('objection'),
      clues: [get('clue 1'), get('clue 2')],
      resolvedWhen: get('resolved when'),
    };
  }) ?? [];
  const buyer = {
    ...meta, startTrust: Number(meta.start_trust), needsTrust: Number(meta.needs_trust), secrets,
  };
  const problems = [];
  for (const k of ['name', 'role', 'opening']) if (!buyer[k]) problems.push(`"${k}" is missing`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(buyer.id ?? '')) problems.push('"id" must be kebab-case');
  if (!Object.hasOwn(LEVELS, buyer.difficulty ?? '')) problems.push(`"difficulty" must be one of ${Object.keys(LEVELS).join(', ')}`);
  if (!(Number.isInteger(buyer.startTrust) && buyer.startTrust >= 2 && buyer.startTrust <= 5)) problems.push('"start_trust" must be 2 to 5');
  if (!(Number.isInteger(buyer.needsTrust) && buyer.needsTrust >= 6 && buyer.needsTrust <= 9)) problems.push('"needs_trust" must be 6 to 9');
  for (const h of ['## Who you are', '## How you talk']) if (!src.includes(h)) problems.push(`section "${h}" is missing`);
  if (secrets.length < 2) problems.push('at least 2 secrets are needed, or replays give the answer away');
  if (new Set(secrets.map((s) => s.id)).size !== secrets.length) problems.push('secret ids must be unique');
  for (const s of secrets) {
    if (!s.objection || !s.clues[0] || !s.clues[1] || !s.resolvedWhen) {
      problems.push(`secret "${s.id}" needs objection, clue 1, clue 2 and resolved when`);
    }
  }
  if (problems.length) throw new GameError(problems.join('; '));
  return buyer;
}

// The envelope number is a commitment: it is shown before the first message and
// can be recomputed at the end, so the buyer cannot swap the objection mid-game.
export function envelope(secret, nonce) {
  return createHash('sha256').update(`${nonce}:${secret.id}:${secret.objection}`).digest('hex').slice(0, 12);
}

export function newGame({ gameId, buyer, secret, nonce }) {
  return {
    version: 2, gameId, nonce, secret,
    buyer: { id: buyer.id, name: buyer.name, role: buyer.role, difficulty: buyer.difficulty, needsTrust: buyer.needsTrust },
    envelope: envelope(secret, nonce),
    trust: buyer.startTrust, clues: 0, revealed: false, resolved: false, foundByHit: false, proven: false, warned: false,
    verdict: null, reason: null, turns: [], trustLine: [buyer.startTrust],
  };
}

export function playTurn(state, tags) {
  if (state.verdict) throw new GameError(`this game is over: ${state.verdict}`);
  if (tags.length < 1 || tags.length > 3) throw new GameError('give one to three tags');
  if (new Set(tags).size !== tags.length) throw new GameError('do not repeat a tag');
  for (const t of tags) if (!Object.hasOwn(TAGS, t)) throw new GameError(`unknown tag "${t}". Tags: ${Object.keys(TAGS).join(', ')}`);

  const s = { ...state, turns: [...state.turns], trustLine: [...state.trustLine] };
  const level = LEVELS[s.buyer.difficulty];
  const has = (t) => tags.includes(t);
  const notes = [];
  if (has('hit') && s.revealed) throw new GameError('the objection is already revealed; use "resolve" or "relevant" instead of "hit"');
  if (has('resolve') && !s.revealed && !has('hit')) throw new GameError('"resolve" only counts once the objection is revealed; retag this message');

  // A bad part is not hidden by good parts: any costly tag cancels the credit and
  // the clue. Lies and pressure also cancel a hit, an answer or a close.
  const costly = tags.some((t) => TAGS[t] < 0);
  const spoiled = has('pressure') || has('false');
  let delta = tags.reduce((sum, t) => sum + (costly ? Math.min(0, TAGS[t]) : TAGS[t]), 0);
  // Pitching before asking anything is the classic mistake, so it costs trust.
  if (has('pitch') && s.clues === 0 && !s.revealed && !has('discovery') && !has('followup')) delta -= 1;
  if (has('resolve') && s.resolved) delta -= 1; // the same answer is not rewarded twice

  if (has('hit') && !spoiled) {
    s.revealed = true; s.foundByHit = true; notes.push('hit');
  } else if (!s.revealed && !costly && (has('discovery') || has('followup'))) {
    s.clues += 1;
    // Only a question about what the buyer said opens them up; a generic one never does.
    if (s.clues >= level.revealAt && has('followup')) { s.revealed = true; notes.push('revealed'); } else notes.push(s.clues <= 2 ? `clue${s.clues}` : 'clue-again');
  }
  if (has('resolve') && !spoiled && !s.resolved) { s.resolved = true; notes.push('resolved'); }
  if (has('proof') && !spoiled) s.proven = true;

  // Answering the real objection may earn up to 3, so a bad start can be repaired.
  delta = Math.max(-3, Math.min(notes.includes('resolved') ? 3 : level.gain, delta));
  const before = s.trust;
  s.trust = Math.max(0, Math.min(s.resolved ? MAX_TRUST : UNANSWERED_CAP, before + delta));

  const ready = s.resolved && (s.proven || !level.proof) && s.trust >= s.buyer.needsTrust && s.turns.length + 1 >= level.minTurns;
  if (has('close') && !spoiled) {
    if (ready) { s.verdict = 'SOLD'; s.reason = 'closed'; } else { s.trust = Math.max(0, s.trust - 1); notes.push('early-close'); }
  }
  // One warning before the buyer leaves, so a single bad message is not the end.
  if (s.trust === 0 && !s.warned) { s.trust = 1; s.warned = true; notes.push('warning'); }
  s.turns.push({ tags, delta: s.trust - before, trust: s.trust, notes });
  s.trustLine.push(s.trust);
  if (!s.verdict && s.trust === 0) { s.verdict = 'NOT SOLD'; s.reason = 'walked-away'; }
  if (!s.verdict && s.turns.length >= MAX_TURNS) {
    s.verdict = 'NOT SOLD'; s.reason = ready ? 'never-asked' : 'out-of-messages';
  }
  return s;
}

export function buyerMay(s) {
  const last = s.turns.at(-1);
  const n = last.notes;
  if (s.verdict === 'SOLD') return 'say yes, in character and briefly.';
  if (s.reason === 'walked-away') return 'end the conversation. Trust is gone. Be brief.';
  if (s.reason === 'never-asked') return 'leave politely. You were ready to buy and nobody asked.';
  if (s.reason === 'out-of-messages') return 'leave. Time is up. Do not say yes.';
  const lines = ['answer what was said, in character.'];
  if (n.includes('clue1')) lines.push('Work the CLUE below in lightly, no stronger than it is written. Give away nothing else.');
  if (n.includes('clue2')) lines.push('Work the CLUE below in, no stronger than it is written. Give away nothing else.');
  if (n.includes('clue-again')) lines.push('Come back to the CLUE below in one short remark. Still do not say the objection.');
  if (n.includes('revealed')) lines.push('Now say the OBJECTION below, in your own words, as something you did not plan to admit.');
  if (n.includes('hit')) lines.push('The seller found the OBJECTION below. Show it by getting more open or more uneasy, and say what exactly worries you. Do not congratulate them.');
  if (n.includes('resolved')) lines.push('The real objection is answered. Show that it lands, without announcing it.');
  if (n.includes('warning')) lines.push('Trust is almost gone. Stand up to leave and make clear that one more message like that ends it.');
  if (n.includes('early-close')) lines.push('Do not agree to the next step yet.');
  if (!s.revealed && !n.some((x) => x.startsWith('clue'))) lines.push('Give away nothing about the sealed objection.');
  if (s.revealed && !s.resolved && !n.includes('hit') && !n.includes('revealed')) lines.push('The real objection still stands. Say which part of it is still open.');
  if (s.resolved && LEVELS[s.buyer.difficulty].proof && !s.proven) lines.push('You still doubt it works as claimed. Ask for something you could check yourself.');
  if (last.delta < 0 && !n.includes('early-close') && !n.includes('warning')) lines.push('Be noticeably cooler than before.');
  if (last.tags.includes('dodge')) lines.push('Notice that your question was not answered.');
  if (last.tags.includes('unbacked') || last.tags.includes('false')) lines.push('Ask where that claim comes from.');
  return lines.join(' ');
}

// What the agent needs for this reply, so it never has to pick from the buyer's file.
export function script(s) {
  const n = s.turns.at(-1).notes;
  return [...cues(s, n), ...(n.includes('early-close') ? [`REFUSED BECAUSE: ${refusal(s)}`] : [])];
}

// The true reason a close was refused, so the final review does not have to guess.
function refusal(s) {
  const level = LEVELS[s.buyer.difficulty];
  if (!s.revealed) return 'the real objection is still hidden. In character: not convinced, and it is not about timing.';
  if (!s.resolved) return 'the real objection is not answered yet.';
  if (level.proof && !s.proven) return 'they have seen nothing they can check.';
  if (s.turns.length < level.minTurns) return 'it is too early in the conversation for this buyer. The ask itself was fine.';
  return `trust was below ${s.buyer.needsTrust}.`;
}

function cues(s, n) {
  if (s.revealed) return s.resolved ? [`OBJECTION: ${s.secret.objection}`] : [`OBJECTION: ${s.secret.objection}`, `RESOLVED WHEN: ${s.secret.resolvedWhen}`];
  if (n.includes('clue1')) return [`CLUE: ${s.secret.clues[0]}`];
  if (n.includes('clue2')) return [`CLUE: ${s.secret.clues[1]}`];
  return n.includes('clue-again') ? [`CLUE: ${s.secret.clues[s.clues % 2]}`] : [];
}

export function statusLine(s) {
  const left = MAX_TURNS - s.turns.length;
  const bar = '█'.repeat(s.trust) + '░'.repeat(MAX_TRUST - s.trust);
  const worry = s.resolved ? 'answered' : s.revealed ? 'found, not answered' : 'hidden';
  return `trust ${bar} ${s.trust}/10, needs ${s.buyer.needsTrust} · real objection: ${worry} · ${left} message${left === 1 ? '' : 's'} left`;
}

export const MAX_POINTS = { discovery: 30, objection: 25, trust: 20, close: 15, speed: 10 };

export function score(s) {
  const found = s.revealed ? (s.foundByHit ? 30 : 15) : Math.min(16, s.clues * 5);
  const parts = {
    discovery: found,
    objection: s.resolved ? 25 : 0,
    trust: s.trust * 2,
    close: s.verdict === 'SOLD' ? 15 : 0,
    speed: s.verdict === 'SOLD' ? Math.min(10, 2 * (MAX_TURNS - s.turns.length)) : 0,
  };
  // Ten points off for every message with an invented product claim, even in a won game.
  parts.invented = -10 * s.turns.filter((t) => t.tags.includes('false') || t.tags.includes('unbacked')).length;
  return { parts, total: Math.max(0, Math.min(100, Object.values(parts).reduce((a, b) => a + b, 0))) };
}

export function rank(total, s) {
  if (s.verdict === 'SOLD') return total >= 95 ? 'Could sell the pen back to the pen factory' : total >= 85 ? 'Closer' : 'Signed, just about';
  if (s.reason === 'quit') return 'Left the pen on the table';
  if (s.resolved) return 'One signature short';
  if (s.revealed) return 'Found the nerve, missed the cure';
  if (s.reason === 'walked-away') return 'Shown the door';
  const asked = s.turns.filter((t) => t.tags.includes('discovery') || t.tags.includes('followup')).length;
  return asked * 2 >= s.turns.length ? 'Good questions, wrong door' : 'Talked more than asked';
}

export const REASONS = {
  closed: 'Asked for the deal and got it',
  'walked-away': 'The buyer walked out',
  'never-asked': 'The buyer was ready. Nobody asked for the deal',
  'out-of-messages': 'Ran out of messages',
  quit: 'The seller left first',
};
