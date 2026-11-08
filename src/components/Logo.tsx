import { Workflow } from 'lucide-react'
export const Logo = ({ size = 34 }: { size?: number }) => (
  <div className="grad glow grid place-items-center rounded-[10px] text-white" style={{ width: size, height: size }}>
    <Workflow size={size * 0.55} />
  </div>
)
