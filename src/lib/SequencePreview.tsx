/** Small sequence diagram icon for the sidebar tile. */
export function SequencePreview({ cols }: { cols: number }) {
  const w = 58, gap = w / cols
  const xs = Array.from({ length: cols }, (_, i) => gap * (i + 0.5))
  return (
    <svg width={w} height={36} viewBox={`0 0 ${w} 36`}>
      {xs.map((x) => (
        <g key={x}>
          <rect x={x - gap * 0.38} y={1} width={gap * 0.76} height={8} rx={2} fill="#171b26" stroke="#a78bfa" strokeWidth={1.2} />
          <line x1={x} x2={x} y1={9} y2={35} stroke="#4a5164" strokeDasharray="2 2" />
        </g>
      ))}
      <line x1={xs[0]} x2={xs[1] - 2} y1={16} y2={16} stroke="#9aa3b8" strokeWidth={1.3} />
      <path d={`M${xs[1] - 4} 13.5L${xs[1]} 16L${xs[1] - 4} 18.5Z`} fill="#9aa3b8" />
      <line x1={xs.at(-1)!} x2={xs[0] + 2} y1={27} y2={27} stroke="#9aa3b8" strokeWidth={1.3} strokeDasharray="3 2" />
      <path d={`M${xs[0] + 4} 24.5L${xs[0]} 27L${xs[0] + 4} 29.5`} fill="none" stroke="#9aa3b8" strokeWidth={1.2} />
    </svg>
  )
}
