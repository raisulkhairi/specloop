import { SHAPES, type ShapeKind } from '../../shared/shapeKinds'

type Props = { kind: ShapeKind; color: string; width: number; height: number; selected?: boolean; className?: string; strokeWidth?: number }

/** Gambar shape flowchart sebagai SVG berukuran piksel (dipakai node, preview sidebar & thumbnail). */
export function ShapeSvg({ kind, color, width, height, selected, className, strokeWidth = 2 }: Props) {
  const def = SHAPES[kind] ?? SHAPES.process
  const w = Math.max(width, 8), h = Math.max(height, 8)
  const fill = kind === 'annotation' ? 'transparent' : `${color}1f`
  return (
    <svg className={className} width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ overflow: 'visible' }}>
      {def.paths(w, h).map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={p.fill ? fill : 'none'}
          stroke={color}
          strokeWidth={selected ? strokeWidth + 1 : strokeWidth}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={p.dashed ? '5 4' : undefined}
        />
      ))}
    </svg>
  )
}
