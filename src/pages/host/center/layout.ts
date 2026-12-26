import { BYE, type BracketState, type MatchDef } from '../../../engine';

// Sizes at 100% zoom.
export const CARD_W = 172;
export const CARD_H = 60;
export const TAG_H = 18;
const PITCH = CARD_H + TAG_H + 10;
const GAP_X = 32;
const COL = CARD_W + GAP_X;
const HEAD = 34;
const SECTION_GAP = 26;

export interface Placed {
  def: MatchDef;
  x: number;
  y: number;
}

/** Nobody will ever play it (both sides empty), or the grand final's second game isn't needed. */
export const hidden = (state: BracketState, d: MatchDef) => {
  const m = state.matches[d.id];
  return !m.active || (m.players[0] === BYE && m.players[1] === BYE);
};

/** Where every game sits: Winners on top, Second chance under it, the grand final to the right (as in the Racsy app). */
export function layoutBracket(state: BracketState) {
  const s = state.structure;
  const at = new Map<string, Placed>();
  const wTop = s.format === 'single' ? 0 : HEAD;
  const wH = (s.size / 2) * PITCH;
  for (const d of s.matches.filter((x) => x.bracket === 'W')) {
    const cy = wTop + TAG_H + (d.index - 0.5) * 2 ** (d.round - 1) * PITCH;
    at.set(d.id, { def: d, x: (d.round - 1) * COL, y: cy - CARD_H / 2 });
  }
  const lTop = wTop + TAG_H + wH + SECTION_GAP;
  const lH = (s.size / 4) * PITCH;
  for (const d of s.matches.filter((x) => x.bracket === 'L')) {
    const count = s.matches.filter((x) => x.bracket === 'L' && x.round === d.round).length;
    const cy = lTop + HEAD + TAG_H + (d.index - 0.5) * (lH / count);
    at.set(d.id, { def: d, x: (d.round - 1) * COL, y: cy - CARD_H / 2 });
  }
  let cols = Math.max(s.winnersRounds, s.losersRounds);
  if (s.format === 'double') {
    const wf = at.get(`W${s.winnersRounds}-1`)!;
    const lf = at.get(`L${s.losersRounds}-1`)!;
    const y = (wf.y + lf.y) / 2;
    at.set('GF1', { def: s.byId.GF1, x: cols * COL, y });
    cols += 1;
    if (state.matches.GF2.active) {
      at.set('GF2', { def: s.byId.GF2, x: cols * COL, y });
      cols += 1;
    }
  }
  return {
    at,
    width: cols * COL - GAP_X,
    height: s.losersRounds ? lTop + HEAD + TAG_H + lH : wTop + TAG_H + wH,
    lTop: s.losersRounds ? lTop : null,
  };
}

/** The lines from each game to the one its winner plays next. */
export function connectors(state: BracketState, at: Map<string, Placed>) {
  const out: string[] = [];
  for (const to of at.values()) {
    if (hidden(state, to.def)) continue;
    if (to.def.id === 'GF2') {
      const from = at.get('GF1')!;
      out.push(`M${from.x + CARD_W} ${from.y + CARD_H / 2} H${to.x}`);
      continue;
    }
    to.def.sources.forEach((src, i) => {
      if (src.kind !== 'winner') return;
      const from = at.get(src.match);
      if (!from || hidden(state, from.def)) return;
      const y1 = from.y + CARD_H / 2;
      const y2 = to.y + (to.def.bracket === 'GF' ? CARD_H * (i === 0 ? 0.3 : 0.7) : CARD_H / 2);
      out.push(`M${from.x + CARD_W} ${y1} H${to.x - GAP_X / 2} V${y2} H${to.x}`);
    });
  }
  return out;
}
