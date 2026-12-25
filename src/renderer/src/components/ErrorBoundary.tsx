import React from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

interface ErrorBoundaryProps {
  children: React.ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string | null
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = {
      hasError: false,
      errorMessage: null
    }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Kesalahan render tidak terduga'
    }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Astrolabe UI render error:', error, info.componentStack)
  }

  private handleReload = () => {
    window.location.reload()
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: null })
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div className="relative min-h-screen w-full bg-canvas text-ink-primary flex items-center justify-center p-6 overflow-hidden">
        <div className="canvas-dots" />

        <div
          role="alert"
          className="relative z-10 w-full max-w-[460px] rounded-2xl bg-floating border border-hairline p-6 shadow-[0_14px_36px_rgba(0,0,0,0.45)] flex flex-col gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-danger/10 border border-danger/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-danger" />
            </div>
            <div>
              <h1 className="font-display text-[22px] leading-snug font-normal text-ink-primary">
                Terjadi gangguan pada tampilan
              </h1>
              <p className="text-[12.5px] text-ink-muted mt-0.5">
                Data lokal SQLite tetap aman. Muat ulang tampilan untuk melanjutkan.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-xl bg-composer-inner border border-composer-border px-3.5 py-2.5 text-[12px] text-ink-secondary break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleReset}
              className="px-3.5 py-2 rounded-lg bg-[#362F28] hover:bg-[#433A32] border border-hairline text-[12.5px] font-medium text-ink-primary transition-colors"
            >
              Coba pulihkan
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brass hover:bg-brass-hover text-[#141210] text-[12.5px] font-medium transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Muat ulang tampilan</span>
            </button>
          </div>
        </div>
      </div>
    )
  }
}
