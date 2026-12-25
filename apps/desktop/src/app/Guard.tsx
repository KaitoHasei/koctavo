import { Component, type ReactNode } from 'react'

interface GuardProps {
  readonly fallback: string
  readonly children: ReactNode
}

export class Guard extends Component<GuardProps, { hasFailed: boolean }> {
  override state = { hasFailed: false }

  static getDerivedStateFromError() {
    return { hasFailed: true }
  }

  override render() {
    if (!this.state.hasFailed) return this.props.children
    return (
      <p role="alert" className="text-destructive m-auto max-w-md p-10">
        {this.props.fallback}
      </p>
    )
  }
}
