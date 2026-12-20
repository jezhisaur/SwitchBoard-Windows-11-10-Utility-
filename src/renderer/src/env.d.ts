import type * as React from 'react'
import type { SwitchboardApi } from '../../shared/types'

declare global {
  namespace JSX {
    type Element = React.JSX.Element
    interface IntrinsicElements extends React.JSX.IntrinsicElements {}
    interface ElementChildrenAttribute extends React.JSX.ElementChildrenAttribute {}
  }

  interface Window {
    api: SwitchboardApi
  }
}

export {}
