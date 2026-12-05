import '../lib/brief'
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

/* The wordmark: the seal mark, then "Golden Permit" bold with a gold tittle on the i */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`} aria-label="Golden Permit" role="img">
      <svg className="wm-mark" viewBox="0 0 32 32" aria-hidden="true">
        <path d={LOGO_SEAL} fill="#E9B824" />
        <circle cx="16" cy="16" r="6.4" fill="none" stroke="#14130F" strokeWidth="1.7" />
      </svg>
      <span className="wm-name" aria-hidden="true">
        Golden Perm<span className="wm-i">ı<i /></span>t
      </span>
    </span>
  )
}

export function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <button className="brand" onClick={onClick} aria-label="Golden Permit, home">
      <Wordmark />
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
export const GridIcon = I('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z')
export const ListIcon = I('M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01')
export const CheckUserIcon = I('M15 19c0-2.2-2.7-4-6-4s-6 1.8-6 4M9 12a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM15.5 11l2 2 4-4')
export const UsersIcon = I('M17 19c0-2.2-2.7-4-6-4s-6 1.8-6 4M11 12a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM17 5.5a3.5 3.5 0 010 6.5M21 19c0-1.6-1.3-3-3.2-3.6')
export const GearIcon = I('M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 01-2.1 1.2L14.7 21h-4l-.3-2a7 7 0 01-2.1-1.2l-1.9.7-2-3.4 1.6-1.2a7 7 0 010-2.4L4.4 9.3l2-3.4 1.9.7a7 7 0 012.1-1.2L10.7 3h4l.3 2a7 7 0 012.1 1.2l1.9-.7 2 3.4-1.6 1.2a7 7 0 010 2.4z')
export const SearchIcon = I('M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-5-5')
export const MenuIcon = I('M4 7h16M4 12h16M4 17h16')
// A sheet with a fold: the plan drawing
export const PlanIcon = I('M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h5')

/* Permitting authority: a search over every U.S. permit office, rendered by public/brief.js */
export function AuthorityField({ value, onPick }: { value: string; onPick: (v: string) => void }) {
  return (
    <span
      className="gp-auth"
      ref={(el) => {
        if (el) window.__gpAuthInput?.(el, value, onPick)
      }}
    />
  )
}
