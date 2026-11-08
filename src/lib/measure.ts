import type { Measure } from './svgExport'

let measureCtx: CanvasRenderingContext2D | null = null
/** Ukur teks dengan font yang sama dengan kanvas (Inter / JetBrains Mono dari document.fonts). */
export const canvasMeasure: Measure = (text, size, weight, mono) => {
  measureCtx ??= document.createElement('canvas').getContext('2d')
  if (!measureCtx) return text.length * size * 0.56
  measureCtx.font = `${weight} ${size}px ${mono ? '"JetBrains Mono", monospace' : 'Inter, sans-serif'}`
  return measureCtx.measureText(text).width
}
