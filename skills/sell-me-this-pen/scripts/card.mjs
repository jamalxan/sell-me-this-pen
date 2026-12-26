// The result card: a carbon-copy order form. The seller's trust is the pen stroke.
import { REASONS, MAX_TRUST, MAX_TURNS } from './engine.mjs';

const PAPER = '#f6df5e', INK = '#17267d', RED = '#c4122f', RULE = '#cdb431';
const MONO = `'Courier New', Courier, 'Liberation Mono', monospace`;
const HEAVY = `'Arial Black', 'Archivo Black', 'Helvetica Neue', Arial, sans-serif`;

export const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Wide characters (CJK, emoji) take two columns in a monospace face.
const width = (s) => [...s].reduce((n, c) => n + (/[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]|\p{Extended_Pictographic}/u.test(c) ? 2 : 1), 0);

function clip(s, cols) {
  if (width(s) <= cols) return s;
  let r = '';
  for (const c of s) { if (width(r + c) > cols - 1) break; r += c; }
  return `${r.trimEnd()}…`;
}
export function wrap(s, cols, max) {
  const lines = ['']; 
  const words = s.split(' ').flatMap((w) => {
    if (width(w) <= cols) return [w];
    const parts = ['']; // break words longer than a line (URLs, CJK)
    for (const c of w) { if (width(parts.at(-1) + c) > cols) parts.push(''); parts[parts.length - 1] += c; }
    return parts;
  });
  for (const w of words) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${w}` : w;
    if (width(next) <= cols) lines[lines.length - 1] = next; else lines.push(w);
  }
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  kept[max - 1] = clip(`${kept[max - 1]} ${lines[max]}`, cols);
  return kept[max - 1].endsWith('…') ? kept : [...kept.slice(0, -1), clip(`${kept[max - 1]}……`, cols)];
}

const text = (x, y, s, size, o = {}) => `<text x="${x}" y="${y}" font-family="${o.font ?? MONO}" font-size="${size}" font-weight="${o.weight ?? 700}" fill="${o.fill ?? INK}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.spacing ? ` letter-spacing="${o.spacing}"` : ''}${o.halo ? ` stroke="${PAPER}" stroke-width="6" paint-order="stroke"` : ''}>${esc(s)}</text>`;

export function cardSvg({ product, best_line, biggest_mistake, total, rank, state }) {
  const sold = state.verdict === 'SOLD';
  const X0 = 620, X1 = 1096, Y0 = 392, Y1 = 226;
  const pts = state.trustLine.map((t, i) => [X0 + (i / MAX_TURNS) * (X1 - X0), Y0 - (t / MAX_TRUST) * (Y0 - Y1)]);
  let d = `M${pts[0].map((n) => n.toFixed(1))}`;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], mx = ((ax + bx) / 2).toFixed(1);
    d += ` C${mx},${ay.toFixed(1)} ${mx},${by.toFixed(1)} ${bx.toFixed(1)},${by.toFixed(1)}`;
  }
  const [ex, ey] = pts.at(-1);
  const needY = Y0 - (state.buyer.needsTrust / MAX_TRUST) * (Y0 - Y1);
  const field = (y, label, value, max = 1) => [
    text(56, y, label, 15, { spacing: 1 }),
    ...wrap(value, 28, max).map((l, i) => text(56, y + 32 + i * 30, l, 26)),
  ].join('');
  const stampW = sold ? 300 : 460;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" role="img" aria-label="${esc(`${state.verdict}, ${total} out of 100, selling ${product} to ${state.buyer.name}`)}">
<rect width="1200" height="630" fill="${PAPER}"/>
<g fill="${INK}">${Array.from({ length: 19 }, (_, i) => `<circle cx="1170" cy="${27 + i * 32}" r="6" opacity=".18"/>`).join('')}</g>
<path d="M1144 0V630" stroke="${INK}" stroke-width="2" stroke-dasharray="3 8" opacity=".5"/>
${text(54, 82, 'SELL ME THIS PEN', 44, { font: HEAVY, weight: 900 })}
${text(1112, 78, `No. ${state.envelope}`, 22, { fill: RED, anchor: 'end' })}
<path d="M56 106H1112" stroke="${INK}" stroke-width="4"/>
${field(146, 'GOODS', product)}
<path d="M56 196H560" stroke="${RULE}" stroke-width="2"/>
${field(226, 'BUYER', state.buyer.name)}
${wrap(state.buyer.role, 46, 2).map((l, i) => text(56, 284 + i * 22, l, 17, { weight: 400 })).join('')}
<path d="M56 322H560" stroke="${RULE}" stroke-width="2"/>
${field(352, 'THE REAL OBJECTION', '')}
${wrap(state.secret.objection, 42, 3).map((l, i) => text(56, 380 + i * 24, l, 19)).join('')}
${text(620, 146, 'TRUST', 15, { spacing: 1 })}
${text(1112, 424, `${state.turns.length} OF ${MAX_TURNS} MESSAGES`, 15, { anchor: 'end', spacing: 1 })}
<g stroke="${RULE}" stroke-width="2">${[0, 0.25, 0.5, 0.75, 1].map((f) => `<path d="M${X0} ${Y0 - f * (Y0 - Y1)}H1112"/>`).join('')}</g>
<path d="M${X0} ${needY}H1112" stroke="${RED}" stroke-width="2" stroke-dasharray="8 6"/>
${text(1112, needY - 8, 'ready to buy', 15, { fill: RED, anchor: 'end', halo: true })}
<path d="${d}" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
<g transform="translate(${ex.toFixed(1)} ${ey.toFixed(1)}) rotate(38)"><path d="M0 0L-8 -22H8Z" fill="${INK}"/><rect x="-10" y="-66" width="20" height="44" fill="${INK}"/><rect x="-10" y="-74" width="20" height="5" fill="${RED}"/><rect x="-10" y="-96" width="20" height="19" rx="4" fill="${INK}"/></g>
<path d="M56 452H1112" stroke="${INK}" stroke-width="4"/>
${text(56, 482, sold ? 'BEST LINE' : 'WHAT LOST IT', 15, { spacing: 1 })}
${wrap(sold ? `“${best_line.replace(/^["“”']+|["“”']+$/g, '')}”` : biggest_mistake, 42, 3).map((l, i) => text(56, 512 + i * 27, l, 21)).join('')}
${text(56, 606, REASONS[state.reason], 16, { weight: 400 })}
<g transform="translate(${1104 - stampW / 2} 527) rotate(-4)"><rect x="${-stampW / 2}" y="-40" width="${stampW}" height="80" fill="none" stroke="${sold ? INK : RED}" stroke-width="8"/>${text(0, 23, state.verdict, 64, { font: HEAVY, weight: 900, fill: sold ? INK : RED, anchor: 'middle' })}</g>
${text(1112, 606, `${total}/100  ${rank}`, 18, { anchor: 'end' })}
</svg>`;
}

export function cardHtml(card) {
  const svg = cardSvg(card);
  const { state, total, try_next, biggest_mistake } = card;
  const share = `${state.verdict}: ${total}/100 selling ${card.product} to ${state.buyer.name}. #sellmethispen`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(state.verdict)} | Sell Me This Pen</title>
<style>
body{margin:0;background:#17267d;color:#fff;font:700 18px/1.5 ${MONO};padding:clamp(16px,4vw,56px)}
main{max-width:1000px;margin:auto}svg{width:100%;height:auto;display:block}
.actions{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}
button{font:inherit;padding:12px 20px;border:3px solid #f6df5e;background:#f6df5e;color:#17267d;cursor:pointer}
button+button{background:none;color:#f6df5e}button:focus-visible{outline:3px solid #fff;outline-offset:3px}
dt{color:#f6df5e;margin-top:16px}dd{margin:0;max-width:64ch;overflow-wrap:anywhere}
</style></head><body><main>
${svg}
<div class="actions"><button id="png">Save PNG</button><button id="copy">Copy caption</button></div>
<dl><dt>What cost you the most</dt><dd>${esc(biggest_mistake)}</dd><dt>Try this next time</dt><dd>${esc(try_next)}</dd></dl>
</main><script>
const caption=${JSON.stringify(share).replace(/</g, '\\u003c')};
document.getElementById('png').onclick=()=>{
  const img=new Image(),url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(document.querySelector('svg'))],{type:'image/svg+xml'}));
  img.onload=()=>{const c=document.createElement('canvas');c.width=2400;c.height=1260;c.getContext('2d').drawImage(img,0,0,2400,1260);
    URL.revokeObjectURL(url);const a=document.createElement('a');a.download='sell-me-this-pen.png';a.href=c.toDataURL('image/png');a.click()};
  img.src=url};
document.getElementById('copy').onclick=async(e)=>{
  try{await navigator.clipboard.writeText(caption);e.target.textContent='Copied'}
  catch{const r=document.createElement('textarea');r.value=caption;document.body.append(r);r.select();e.target.textContent=document.execCommand('copy')?'Copied':'Copy failed';r.remove()}};
</script></body></html>`;
}
