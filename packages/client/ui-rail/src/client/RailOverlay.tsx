/**
 * The rail's shell-overlay entry: renders the hover tooltip (flip-safe,
 * pointer-following), the right-click context menu, and the input/confirm
 * dialogs (new file/folder, rename, delete confirmation, error reports) above
 * every column, outside the rail's own overflow clipping. A blank-area menu
 * (target path '') offers creation and path copy only — destructive or rename
 * actions require a concrete row. The menu closes on an outside mousedown or
 * an Escape keypress.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import {
  type RailDialog, type RailMenu, type RailMenuAction, type RailOverlayInjected, type RailTooltip,
} from './slots.ts'
import css from './FileRail.module.css'

/** Full overlay props: runtime share + injected face (hooks bound to use<Name>). */
export type RailOverlayProps =
  PropsRuntime<'shell.overlay'>
  & InjectFace<RailOverlayInjected>

/** Tooltip geometry: gap from the anchor, viewport edge margin. */
const TOOLTIP_GAP = 10
const TOOLTIP_EDGE = 8

/** Menu items for a file target. */
const FILE_ITEMS: readonly { action: RailMenuAction; label: string }[] = [
  { action: 'rename', label: '重命名' },
  { action: 'copy', label: '复制' },
  { action: 'cut', label: '剪切' },
  { action: 'delete', label: '删除' },
]

/** Menu items for a directory row target (creation happens inside it). */
const DIR_ITEMS: readonly { action: RailMenuAction; label: string }[] = [
  { action: 'newFile', label: '新建文件' },
  { action: 'newFolder', label: '新建文件夹' },
  ...FILE_ITEMS,
]

/** Menu items for the blank-area (root) menu: creation only, never destructive. */
const BLANK_ITEMS: readonly { action: RailMenuAction; label: string }[] = [
  { action: 'newFile', label: '新建文件' },
  { action: 'newFolder', label: '新建文件夹' },
]

/** Menu items shown for every target. */
const COMMON_ITEMS: readonly { action: RailMenuAction; label: string }[] = [
  { action: 'refresh', label: '刷新' },
  { action: 'copyRelativePath', label: '复制相对路径' },
  { action: 'copyAbsolutePath', label: '复制绝对路径' },
]

/**
 * Place a measured tooltip near the anchor: to the right and below the
 * pointer by default; when the right space is insufficient the tooltip flips
 * to the pointer's left (never clamped against the viewport edge), and the
 * same flip applies vertically. Both sides too small falls back to clamping
 * inside the edge margin.
 * @param anchor - the anchor rect (viewport coords).
 * @param size - the tooltip's own measured size.
 * @param viewport - the viewport size.
 * @returns the resolved left/top.
 */
function placeTooltip(
  anchor: RailTooltip['anchor'],
  size: { width: number; height: number },
  viewport: { width: number; height: number },
): { left: number; top: number } {
  const rightSpace = viewport.width - TOOLTIP_EDGE - anchor.left
  const leftSpace = anchor.left - TOOLTIP_EDGE
  let left = anchor.left + TOOLTIP_GAP
  if (rightSpace < size.width) {
    if (leftSpace >= size.width) {
      left = anchor.left - TOOLTIP_GAP - size.width
    } else {
      left = Math.max(TOOLTIP_EDGE, Math.min(viewport.width - TOOLTIP_EDGE - size.width, anchor.left))
    }
  }
  const belowSpace = viewport.height - TOOLTIP_EDGE - anchor.bottom
  let top = anchor.bottom + TOOLTIP_GAP
  if (belowSpace < size.height) {
    top = anchor.top - TOOLTIP_GAP - size.height
  }
  if (top < TOOLTIP_EDGE) top = TOOLTIP_EDGE
  return { left, top }
}

/** The tooltip card: measures itself, then resolves the flip-safe position. */
function TooltipCard({ tooltip }: { tooltip: RailTooltip }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState({ left: TOOLTIP_EDGE, top: TOOLTIP_EDGE })
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return
    setPos(placeTooltip(
      tooltip.anchor,
      { width: el.offsetWidth, height: el.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    ))
  }, [tooltip])
  return (
    <div
      ref={ref}
      className={css.tooltip}
      style={{ left: pos.left, top: pos.top }}
      role="tooltip"
    >
      {tooltip.text}
    </div>
  )
}

/** The input/confirm dialog card. */
function RailDialogCard({
  dialog, submit, cancel,
}: {
  dialog: RailDialog
  submit: (value: string) => void
  cancel: () => void
}) {
  const [value, setValue] = useState(dialog.initial ?? '')
  const inputRef = useRef<HTMLInputElement | null>(null)
  useEffect(() => { inputRef.current?.focus() }, [])

  const confirm = (): void => {
    if (dialog.kind === 'input') {
      if (value.trim() === '') return
      submit(value.trim())
    } else {
      submit(dialog.initial ?? '')
    }
  }

  const destructive = dialog.kind === 'confirm' && dialog.confirmLabel === '删除'

  return (
    <div
      className={css.dialogBackdrop}
      onMouseDown={(event) => { if (event.target === event.currentTarget) cancel() }}
    >
      <div className={css.dialog} role="dialog" aria-label={dialog.title}>
        <div className={css.dialogTitle}>{dialog.title}</div>
        {dialog.kind === 'input' ? (
          <input
            ref={inputRef}
            className={css.dialogInput}
            value={value}
            onChange={(event) => { setValue(event.target.value) }}
            onKeyDown={(event) => { if (event.key === 'Enter') confirm() }}
            placeholder="名称"
          />
        ) : (
          <div className={css.dialogText}>{dialog.initial}</div>
        )}
        <div className={css.dialogButtons}>
          <button type="button" className={css.dialogButton} onClick={() => { cancel() }}>取消</button>
          <button
            type="button"
            className={destructive ? css.dialogButtonDanger : css.dialogButtonPrimary}
            onClick={confirm}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * The overlay surface: a tooltip card while a hover fact is live, a menu
 * card while a right-click fact is live, a dialog card while one is pending.
 * Rendering nothing when all are null keeps the click-through layer empty
 * between interactions.
 * @param props - shared facts and the menu/dialog callbacks.
 * @returns the overlay fragment.
 */
export function RailOverlay(props: RailOverlayProps) {
  const { useTooltip, useMenu, useClipboard, useDialog, menuAction, setMenu, setDialog } = props
  const tooltip = useTooltip(s => s)
  const menu = useMenu(s => s)
  const clipboard = useClipboard(s => s)
  const dialog = useDialog(s => s)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (menu === null) return
    const close = (event: MouseEvent): void => {
      if (menuRef.current !== null && !menuRef.current.contains(event.target as Node)) {
        setMenu(null)
      }
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setMenu(null)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [menu, setMenu])

  const runAction = (action: RailMenuAction, target: RailMenu): void => {
    menuAction(action, target)
  }

  const items = menu === null
    ? []
    : menu.path === '' ? BLANK_ITEMS
      : menu.type === 'directory' ? DIR_ITEMS
        : FILE_ITEMS
  const pasteLabel = clipboard === null ? '粘贴' : `粘贴 ${clipboard.path}`

  return (
    <>
      {/* A live menu suppresses the tooltip entirely (belt-and-braces beside
          the setMenu-side clear: the menu may outlive the hover). */}
      {tooltip !== null && menu === null && (
        <TooltipCard tooltip={tooltip} />
      )}
      {menu !== null && (
        <div
          ref={menuRef}
          className={css.menu}
          style={{ left: menu.x, top: menu.y }}
          role="menu"
        >
          {items.map(item => (
            <button
              key={item.action}
              type="button"
              role="menuitem"
              onClick={() => { runAction(item.action, menu) }}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            onClick={() => { runAction('paste', menu) }}
            disabled={clipboard === null}
          >
            {pasteLabel}
          </button>
          <div className={css.menuDivider} />
          {COMMON_ITEMS.map(item => (
            <button
              key={item.action}
              type="button"
              role="menuitem"
              onClick={() => { runAction(item.action, menu) }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {dialog !== null && (
        <RailDialogCard
          dialog={dialog}
          submit={(value) => {
            setDialog(null)
            dialog.onOk(value)
          }}
          cancel={() => { setDialog(null) }}
        />
      )}
    </>
  )
}
