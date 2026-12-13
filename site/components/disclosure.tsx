'use client'

import { useId, useState, type ReactNode } from 'react'

export function Disclosure({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [visited, setVisited] = useState(false)

  return (
    <div className="disclosure">
      <button
        type="button"
        className="disclosure-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setVisited(true)
          setOpen(value => !value)
        }}
      >
        {label}
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div id={id} className="disclosure-panel" inert={!open}>
        {/* Defer highlighting until first use. Keep the content for the closing transition. */}
        <div>{visited && children}</div>
      </div>
    </div>
  )
}
