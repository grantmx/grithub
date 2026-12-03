/**
 * The GRIT Hub circuit-tree mark (from public/brand/grithub-logo-horz.svg),
 * drawn in the brand colour as decoration for Home's hero (design.md §14,
 * 2026-12-03). Hidden from assistive technology.
 */
const LINES: [number, number, number, number][] = [
  [89.9, 79, 90.2, 168],
  [114.2, 164.9, 114.2, 116.6],
  [134.1, 97.6, 113.5, 118.2],
  [103, 167.5, 103, 99.7],
  [120.2, 83.4, 102.4, 101.3],
  [119.4, 58.3, 119.4, 85.3],
  [72, 162.7, 72, 124],
  [72, 88, 72, 108.1],
  [58.6, 75.6, 72.8, 89.8],
  [49.6, 153.6, 49.6, 104.1],
  [133.1, 159, 133.1, 132.5],
];

const DOTS: [number, number][] = [
  [139.4, 92.3],
  [119.4, 49.8],
  [133.1, 124.6],
  [89.8, 71.9],
  [72, 116.6],
  [54.1, 71.2],
  [49.6, 98],
];

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="12 7 166 166"
      fill="none"
      stroke="currentColor"
      strokeWidth={5}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx={94.8} cy={89.5} r={78.5} />
      {LINES.map(([x1, y1, x2, y2]) => (
        <line key={`${x1}-${y1}`} x1={x1} y1={y1} x2={x2} y2={y2} />
      ))}
      {DOTS.map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={8.6} />
      ))}
    </svg>
  );
}
