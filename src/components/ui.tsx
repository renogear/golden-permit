import { sealPath } from '../lib/cloud'

const LOGO_SEAL = sealPath(16, 16, 11.2, 3.3)
const SMALL_SEAL = sealPath(8, 8, 5.6, 1.7)

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d={LOGO_SEAL} fill="#E9B824" />
      <circle cx="16" cy="16" r="6.4" fill="none" stroke="#14130F" strokeWidth="1.7" />
    </svg>
  )
}

export function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <button className="brand" onClick={onClick} aria-label="The Golden Permit, home">
      <Logo size={30} />
      <span className="brand-name">
        <span className="serif">The</span>Golden Permit
      </span>
    </button>
  )
}

export function SealIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d={SMALL_SEAL} fill="#E9B824" />
      <path d="M5.4 8.2l1.8 1.8 3.4-3.6" fill="none" stroke="#14130F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

const I = (d: string) =>
  function Icon() {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={d} />
      </svg>
    )
  }

export const UploadIcon = I('M12 16V4m0 0l-4.5 4.5M12 4l4.5 4.5M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3')
export const ArrowLeft = I('M19 12H5m0 0l6 6m-6-6l6-6')
export const PlusIcon = I('M12 5v14M5 12h14')
export const MinusIcon = I('M5 12h14')
export const FitIcon = I('M4 9V5a1 1 0 011-1h4M15 4h4a1 1 0 011 1v4M20 15v4a1 1 0 01-1 1h-4M9 20H5a1 1 0 01-1-1v-4')
export const PrintIcon = I('M7 9V4h10v5M7 17H5a1 1 0 01-1-1v-5a2 2 0 012-2h12a2 2 0 012 2v5a1 1 0 01-1 1h-2M7 14h10v6H7z')
export const PlayIcon = I('M8 5.5v13l11-6.5z')
