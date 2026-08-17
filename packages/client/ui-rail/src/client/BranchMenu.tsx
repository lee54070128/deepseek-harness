/**
 * The git branch switcher in the rail footer: a native select over the Host
 * branch list plus the current-branch readout. Checkout is a user gesture, so
 * the select is disabled while one is in flight; errors surface inline.
 */
import { useEffect, useState } from 'react'
import type {
  RailBranchResult, RailCheckoutResult,
} from '@deepseek-ai/dsh-ide-rail-host/types'
import css from './FileRail.module.css'

/** Props for the branch switcher (internal to this package). */
export interface BranchMenuProps {
  /** Current session id, undefined before one is selected. */
  sessionId: string | undefined
  /** Host branch-list verb. */
  loadBranches: (sessionId: string | undefined) => Promise<RailBranchResult>
  /** Host checkout verb. */
  checkout: (ref: string, sessionId: string | undefined) => Promise<RailCheckoutResult>
}

/**
 * The branch dropdown.
 * @param props - session hint and the two Host verbs.
 * @returns the footer branch control.
 */
export function BranchMenu({ sessionId, loadBranches, checkout }: BranchMenuProps) {
  const [result, setResult] = useState<RailBranchResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setResult(null)
    setError(null)
    void loadBranches(sessionId).then((res) => {
      if (!cancelled) setResult(res)
    })
    return () => { cancelled = true }
  }, [sessionId, loadBranches])

  if (result === null || !result.isGit) return null

  const runCheckout = async (ref: string): Promise<void> => {
    if (ref === '' || ref === result.current || busy) return
    setBusy(true)
    setError(null)
    const res: RailCheckoutResult = await checkout(ref, sessionId)
    setBusy(false)
    if (!res.ok) {
      setError(res.error ?? 'checkout failed')
      return
    }
    setResult({ ...result, current: ref })
  }

  return (
    <div className={css.branchBar}>
      <label className={css.branchLabel}>分支</label>
      <select
        className={css.branchSelect}
        value={result.current}
        disabled={busy || result.branches.length === 0}
        onChange={(event) => { void runCheckout(event.target.value) }}
      >
        {result.branches.map(branch => <option key={branch} value={branch}>{branch}</option>)}
      </select>
      {error !== null && <span className={css.branchError} title={error}>!</span>}
    </div>
  )
}
