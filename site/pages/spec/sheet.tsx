'use client'

import { SpecSheet } from '../../components/spec-sheet'

import '../../styles/globals.css'
import '../../styles/spec.css'

// The test sheet on its own, for screenshots and validation/sheet.mjs
export default function Page() {
  return (
    <main className="spec-bare">
      <title>Spec test sheet — Vaso</title>
      <meta name="robots" content="noindex" />
      <SpecSheet />
    </main>
  )
}
