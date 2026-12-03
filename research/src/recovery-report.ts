import type { Snapshot } from './dataset.ts';
import type { RecoverySplit, RecoveryStudy, RecoveryWindow } from './recovery.ts';

export function renderRecovery(snapshot: Snapshot, study: RecoveryStudy, searchId: string): string {
  const lines: string[] = [];
  lines.push(`${snapshot.symbol} dip, then +3% or down to -20% from the high`);
  lines.push(`${snapshot.bars[0].date} to ${snapshot.bars[snapshot.bars.length - 1].date}    ${snapshot.priceBasis}    sha256 ${snapshot.contentHash.slice(0, 16)}`);
  lines.push(`search ${searchId}`);
  lines.push('');
  lines.push('Rule');
  if (snapshot.priceBasis === 'split-adjusted') {
    lines.push('  Highs and closes are split-adjusted. A split does not count as a drop. Dividends stay in the price.');
  }
  lines.push('  Entries are the same days as the ±3% study: the first close at least X% below the high,');
  lines.push('  and the next entry of that same rule waits until the old ±3% path has finished.');
  lines.push('  Ranges: 21 sessions, 252 sessions, and the all-time high. Depths: 5, 8, 11, 14, 17, and 20%.');
  lines.push('  From that close, a bounce is a later high 3% above the close.');
  lines.push('  A floor is a later low 20% below the same high the dip was measured from.');
  lines.push('  At an 8% dip, the bounce is about a return to 5% below the high. The floor is 20% below it.');
  lines.push('  There is no session cap. The race runs until one side prints or the tape ends.');
  lines.push('  A 20% entry is already at the floor, so that row is not a race.');
  lines.push('  The factor is bounce count divided by floor count, among paths with a winner.');
  lines.push('  Distance is the factor a driftless path would have from how far each barrier sits.');
  lines.push('  Separate paths drop a new entry that starts while an earlier race is still open.');
  lines.push('  A cell is distinct only on those separate paths, with at least 20 winners, and only when');
  lines.push('  the separate-path band excludes the distance share. The grid has 15 such races.');
  lines.push('');
  for (const rangeId of ['1-month', '12-month', 'all-time']) {
    const cells = study.cells.filter((cell) => cell.rangeId === rangeId);
    lines.push('─'.repeat(88));
    lines.push(cells[0]?.rangeLabel ?? rangeId);
    lines.push(header());
    for (const cell of cells) lines.push(row(cell.level, cell.discovery));
    lines.push('');
    lines.push(`  Holdout from ${study.holdoutStart}`);
    lines.push(header());
    for (const cell of cells) lines.push(row(cell.level, cell.holdout));
    lines.push('');
  }
  return lines.join('\n');
}

function header(): string {
  return '  depth   bounce   floor   open   factor   distance   separate          sep band';
}

function row(level: number, window: RecoveryWindow): string {
  const depth = `${Math.round(level * 100)}%`.padStart(5);
  if (window.already > 0 && window.decisive === 0 && window.censored === 0 && window.tie === 0) {
    return `  ${depth}   already at the floor on all ${window.already} entries`;
  }
  const bounce = String(window.up).padStart(6);
  const floor = String(window.down).padStart(5);
  const open = String(window.censored).padStart(6);
  const factor = factorText(window).padStart(8);
  const distance = factorText(window, true).padStart(8);
  const separate = `${factorText(window.separate)} of ${window.separate.decisive}`.padStart(16);
  const band =
    window.separate.wilsonLow == null || window.separate.wilsonHigh == null
      ? 'n/a'
      : `${(window.separate.wilsonLow * 100).toFixed(0)}–${(window.separate.wilsonHigh * 100).toFixed(0)}%`;
  const mark = window.distinct ? '  distinct' : '';
  const half = window.halfAgrees == null ? '' : window.halfAgrees ? '  halves agree' : '  halves differ';
  const already = window.already > 0 ? `  ${window.already} already at floor` : '';
  return `  ${depth}   ${bounce}   ${floor}   ${open}   ${factor}   ${distance}   ${separate}   ${band}${mark}${half}${already}`;
}

function factorText(split: RecoverySplit, distance = false): string {
  const value = distance ? split.nullFactor : split.factor;
  if (value == null) return split.down === 0 && split.up > 0 && !distance ? 'all bounce' : 'n/a';
  return `${value.toFixed(1)}×`;
}
