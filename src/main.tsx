import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'

/* If anything throws while rendering, show a way back instead of a blank page. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="processing">
        <div className="proc-card">
          <h2 style={{ margin: '0 0 6px', letterSpacing: '-0.03em', fontWeight: 600 }}>Something went wrong reading this plan.</h2>
          <p style={{ margin: '0 0 16px', color: 'var(--ink-3)' }}>Your saved reviews are safe. Go back and try the file again, or try a PDF exported from your CAD software.</p>
          <button className="btn btn-primary" onClick={() => location.reload()}>
            Back to The Golden Permit
          </button>
        </div>
      </div>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boundary>
      <App />
    </Boundary>
  </StrictMode>,
)
