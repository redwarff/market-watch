import type { CellWindow, DrawdownStudy, Split } from './barrier.ts';
import type { Snapshot } from './dataset.ts';

export function renderDrawdown(snapshot: Snapshot, study: DrawdownStudy, searchId: string): string {
  const lines: string[] = [];
  lines.push(`${snapshot.symbol} drawdown paths`);
  lines.push(`${snapshot.bars[0].date} to ${snapshot.bars[snapshot.bars.length - 1].date}    ${snapshot.priceBasis}    sha256 ${snapshot.contentHash.slice(0, 16)}`);
  lines.push(`search ${searchId}`);
  lines.push('');
  lines.push('Rule');
  if (snapshot.priceBasis === 'split-adjusted') {
    lines.push('  Highs and closes are split-adjusted. A split does not count as a drop. Dividends stay in the price.');
  }
  lines.push('  The close is at least X% below the highest high of the range, and it was not that far below yesterday.');
  lines.push('  Ranges: 21 sessions (about a month), 252 sessions (about a year), and the all-time high.');
  lines.push('  Depths: 5%, then 8%, 11%, 14%, 17%, and 20%.');
  lines.push('  From that close, a bounce is the high reaching +3%. A further drop is the low reaching -3%.');
  lines.push('  If one session spans both levels, the tape cannot say which came first, so it is a tie and leaves the split.');
  lines.push('  A path that is still unfinished after 252 sessions is unresolved. A path cut off by the end of the tape is censored.');
  lines.push('  The next dip of the same rule waits until the previous path has finished.');
  lines.push('');
  lines.push('Usual day');
  lines.push(`  Discovery, non-overlapping paths from a year into the tape through ${study.discoveryEnd}: ${share(study.baselineDiscovery)}`);
  lines.push(`  Holdout, from ${study.holdoutStart}: ${share(study.baselineHoldout)}`);
  lines.push('  This is the split with no drawdown rule at all. A dip is only interesting when its split differs from this.');
  lines.push('');
  lines.push(`The grid is one family of ${study.familyTrials} rules, written down before the run.`);
  lines.push('A cell is marked distinct when at least 20 paths have a winner and the uncertainty band around');
  lines.push('its bounce share does not contain the usual-day share. Small samples stay unmarked.');
  lines.push('');
  for (const rangeId of ['1-month', '12-month', 'all-time']) {
    const cells = study.cells.filter((cell) => cell.rangeId === rangeId);
    lines.push('─'.repeat(72));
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
  return '  depth   paths   bounce   drop   tie   open   bounce share    vs usual    band';
}

function row(level: number, window: CellWindow): string {
  const depth = `${Math.round(level * 100)}%`.padStart(5);
  const bounce = String(window.up).padStart(6);
  const drop = String(window.down).padStart(6);
  const tie = String(window.tie).padStart(5);
  const open = String(window.open + window.censored).padStart(6);
  const shareText = window.upShare == null ? '    n/a' : `${(window.upShare * 100).toFixed(0)}%`.padStart(7);
  const gap = window.upShareGap == null ? 'n/a' : `${window.upShareGap > 0 ? '+' : ''}${(window.upShareGap * 100).toFixed(0)} pp`;
  const band =
    window.wilsonLow == null || window.wilsonHigh == null
      ? 'n/a'
      : `${(window.wilsonLow * 100).toFixed(0)}–${(window.wilsonHigh * 100).toFixed(0)}%`;
  const mark = window.distinct ? '  distinct' : '';
  const half = window.halfAgrees == null ? '' : window.halfAgrees ? '  halves agree' : '  halves differ';
  return `  ${depth}   ${String(window.decisive).padStart(5)}   ${bounce}   ${drop}   ${tie}   ${open}   ${shareText}    ${gap.padStart(7)}    ${band}${mark}${half}`;
}

function share(split: Split): string {
  if (split.upShare == null) return 'no finished paths';
  return `${(split.upShare * 100).toFixed(0)}% bounce first, ${split.up} up / ${split.down} down, ${split.decisive} decisive paths, median ${split.medianSessions ?? 'n/a'} sessions`;
}
