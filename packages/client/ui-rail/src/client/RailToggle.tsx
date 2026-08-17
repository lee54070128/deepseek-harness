/**
 * The rail-open toggle in the conversation header utilities: the rail column
 * has no other open affordance (ui-layout owns the geometry, not an entry
 * point). This button is the rail's own entry.
 */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import css from './FileRail.module.css'

/** Injected face: the layout panel toggle. */
export interface RailToggleInjected {
  /** Toggle the file-explorer rail column. */
  toggle: () => void
}

/** Full props: header utilities owner/session share + the injected toggle. */
export type RailToggleProps =
  PropsRuntime<'conversation.session.header.utilities'>
  & RailToggleInjected

/**
 * The header utility button that opens/closes the rail.
 * @param props - injected toggle callback.
 * @returns the button.
 */
export function RailToggle({ toggle }: RailToggleProps) {
  return (
    <button
      type="button"
      className={css.railToggle}
      onClick={() => { toggle() }}
      title="文件资源管理器"
      aria-label="文件资源管理器"
    >
      <svg className={css.railToggleIcon} viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M2 3.5h12M2 8h12M2 12.5h12"
          fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"
        />
      </svg>
    </button>
  )
}
