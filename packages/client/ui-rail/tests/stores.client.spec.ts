// @vitest-environment jsdom
/**
 * Viewing-store specs: expansion toggling, sort key/direction cycling, the
 * hidden toggle, selection, and the creation highlight.
 */
import { describe, expect, it } from 'vitest'
import { createRailStore } from '../src/client/stores.ts'

describe('createRailStore', () => {
  it('starts with name-ascending, hidden off, no selection', () => {
    const { store } = createRailStore().create()
    expect(store.getSnapshot()).toEqual({
      expanded: [], sortKey: 'name', sortDir: 'asc',
      showHidden: false, selected: null, highlighted: null,
    })
  })

  it('each create() is an independent instance (factory is not a singleton)', () => {
    const a = createRailStore().create()
    const b = createRailStore().create()
    a.actions.toggleExpanded('src')
    expect(b.store.getSnapshot().expanded).toEqual([])
  })

  it('toggles expansion additively', () => {
    const { store, actions } = createRailStore().create()
    actions.toggleExpanded('src')
    actions.toggleExpanded('docs')
    expect(store.getSnapshot().expanded).toEqual(['src', 'docs'])
    actions.toggleExpanded('src')
    expect(store.getSnapshot().expanded).toEqual(['docs'])
  })

  it('cycles sort direction when re-selecting the active key', () => {
    const { store, actions } = createRailStore().create()
    actions.setSort('date')
    expect(store.getSnapshot().sortDir).toBe('asc')
    actions.setSort('date')
    expect(store.getSnapshot().sortDir).toBe('desc')
    actions.setSort('date')
    expect(store.getSnapshot().sortDir).toBe('asc')
  })

  it('toggles the hidden flag, selection, and highlight', () => {
    const { store, actions } = createRailStore().create()
    actions.toggleShowHidden()
    expect(store.getSnapshot().showHidden).toBe(true)
    actions.select('src/index.ts')
    expect(store.getSnapshot().selected).toBe('src/index.ts')
    actions.setHighlight('src/new.txt')
    expect(store.getSnapshot().highlighted).toBe('src/new.txt')
    actions.setHighlight(null)
    expect(store.getSnapshot().highlighted).toBeNull()
  })
})
