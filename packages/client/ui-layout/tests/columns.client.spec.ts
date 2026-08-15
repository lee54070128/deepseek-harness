import { describe, expect, it } from 'vitest'
import {
  CENTER_MIN, clampWidth, computeColumns,
  DETAILS_DEFAULT, DETAILS_MIN, RAIL_DEFAULT, RAIL_MIN,
  SIDEBAR_COLLAPSED, SIDEBAR_DEFAULT, SIDEBAR_MIN,
} from '@deepseek-ai/dsh-client-ui-layout/src/client/columns.ts'

// Numeric preference form (0 = closed); helpers keep the scenario names readable.
const open = (width: number) => width
const closed = (_width: number) => 0

describe('clampWidth', () => {
  it('clamps into the range and rounds', () => {
    expect(clampWidth(250.4, 240, 420)).toBe(250)
    expect(clampWidth(100, 240, 420)).toBe(240)
    expect(clampWidth(9999, 240, 420)).toBe(420)
  })
})

describe('computeColumns', () => {
  it('step 1: everything fits at preferred widths (rail closed by default)', () => {
    const cols = computeColumns(1920, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), closed(RAIL_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: 1920 - 280 - 360, details: 360, rail: 0 })
  })

  it('step 1: rail open fits too, center absorbs the rest', () => {
    const cols = computeColumns(1920, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(RAIL_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: 1920 - 280 - 360 - 300, details: 360, rail: 300 })
  })

  it('closed sidebar keeps its compact rail while closed details/rail contribute zero width', () => {
    expect(computeColumns(1920, closed(300), closed(360), closed(RAIL_DEFAULT)))
      .toEqual({ sidebar: SIDEBAR_COLLAPSED, center: 1920 - SIDEBAR_COLLAPSED, details: 0, rail: 0 })
  })

  it('preferences beyond the clamp range are clamped before solving', () => {
    const cols = computeColumns(1920, open(9999), open(1), open(1))
    expect(cols.sidebar).toBe(420)
    expect(cols.details).toBe(300)
    expect(cols.rail).toBe(RAIL_MIN)
    expect(computeColumns(1920, open(1), open(DETAILS_DEFAULT), closed(RAIL_DEFAULT)).sidebar).toBe(SIDEBAR_MIN)
  })

  it('step 2: rail shrinks first, center pinned at min', () => {
    // 280 + 360 + 300 + 640 = 1580 > 1540; rail concedes to 1540-280-360-640 = 260 (>= RAIL_MIN).
    const cols = computeColumns(1540, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(RAIL_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: CENTER_MIN, details: 360, rail: 260 })
  })

  it('step 2 boundary: rail exactly at RAIL_MIN (step 1 fits)', () => {
    const vp = 280 + 360 + RAIL_MIN + CENTER_MIN
    expect(computeColumns(vp, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(RAIL_DEFAULT)))
      .toEqual({ sidebar: 280, center: CENTER_MIN, details: 360, rail: RAIL_MIN })
    // One px less: rail cannot shrink below RAIL_MIN, so it closes; details
    // keeps its full preference because it now fits.
    const one = computeColumns(vp - 1, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(RAIL_DEFAULT))
    expect(one).toEqual({ sidebar: 280, center: vp - 1 - 280 - 360, details: 360, rail: 0 })
  })

  it('step 3: rail closes before details shrinks (outer/optional column concedes first)', () => {
    // 280 + 360 + RAIL_MIN + 640 > 1480 but 280 + 360 + 640 <= 1480: rail auto-closes,
    // details keeps its full preference.
    const cols = computeColumns(1480, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(RAIL_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: 1480 - 280 - 360, details: 360, rail: 0 })
  })

  it('step 3 fallback: details shrinks after rail is closed', () => {
    // 280 + 360 + 640 = 1280 > 1250 and rail is open; rail closes, then details concedes to 330.
    const cols = computeColumns(1250, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(RAIL_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: CENTER_MIN, details: 330, rail: 0 })
  })

  it('step 3 fallback: details shrinks toward min when rail already closed', () => {
    const cols = computeColumns(1250, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), closed(RAIL_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: CENTER_MIN, details: 330, rail: 0 })
  })

  it('boundary: exactly at the step-1/step-2 seam (rail closed)', () => {
    const cols = computeColumns(300 + 360 + CENTER_MIN, open(300), open(360), closed(RAIL_DEFAULT))
    expect(cols).toEqual({ sidebar: 300, center: CENTER_MIN, details: 360, rail: 0 })
    const one = computeColumns(300 + 360 + CENTER_MIN - 1, open(300), open(360), closed(RAIL_DEFAULT))
    expect(one).toEqual({ sidebar: 300, center: CENTER_MIN, details: 359, rail: 0 })
  })

  it('step 4: details auto-closes when its min still starves center — sidebar holds its preference', () => {
    // 280 + 300 + 640 = 1220 > 1210 → details 0; sidebar untouched: center = 1210-280 = 930.
    const cols = computeColumns(1210, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), closed(RAIL_DEFAULT))
    expect(cols).toEqual({ sidebar: 280, center: 930, details: 0, rail: 0 })
  })

  it('the sidebar never concedes: center absorbs the deficit below CENTER_MIN', () => {
    // 700 < 280+640: sidebar keeps 280, center takes 420 < CENTER_MIN.
    const cols = computeColumns(700, open(SIDEBAR_DEFAULT), closed(DETAILS_DEFAULT), closed(RAIL_DEFAULT))
    expect(cols).toEqual({ sidebar: SIDEBAR_DEFAULT, center: 420, details: 0, rail: 0 })
  })

  it('sidebar-closed narrow window: details concedes then auto-closes (rail open)', () => {
    const fits = computeColumns(SIDEBAR_COLLAPSED + DETAILS_MIN + CENTER_MIN, closed(300), open(DETAILS_DEFAULT), closed(RAIL_DEFAULT))
    expect(fits).toEqual({ sidebar: SIDEBAR_COLLAPSED, center: CENTER_MIN, details: DETAILS_MIN, rail: 0 })
    const starved = computeColumns(
      SIDEBAR_COLLAPSED + DETAILS_MIN + CENTER_MIN - 1,
      closed(300),
      open(DETAILS_DEFAULT),
      closed(RAIL_DEFAULT),
    )
    expect(starved).toEqual({
      sidebar: SIDEBAR_COLLAPSED,
      center: DETAILS_MIN + CENTER_MIN - 1,
      details: 0,
      rail: 0,
    })
  })

  it('tiny viewport: details and rail close, sidebar holds, center takes the remainder', () => {
    const cols = computeColumns(400, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(RAIL_DEFAULT))
    expect(cols.details).toBe(0)
    expect(cols.rail).toBe(0)
    expect(cols.sidebar).toBe(SIDEBAR_DEFAULT)
    expect(cols.center).toBe(Math.max(0, 400 - SIDEBAR_DEFAULT))
  })

  it('recovery is pure: re-widening restores preferred widths untouched', () => {
    const squeezed = computeColumns(1100, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(RAIL_DEFAULT))
    expect(squeezed.details).toBe(0)
    expect(squeezed.rail).toBe(0)
    const restored = computeColumns(1920, open(SIDEBAR_DEFAULT), open(DETAILS_DEFAULT), open(RAIL_DEFAULT))
    expect(restored.details).toBe(DETAILS_DEFAULT)
    expect(restored.rail).toBe(RAIL_DEFAULT)
    expect(restored.sidebar).toBe(SIDEBAR_DEFAULT)
  })
})

describe('computeColumns — degenerate viewports', () => {
  it('sidebar closed and viewport below CENTER_MIN: details/rail auto-close, center takes the rest', () => {
    // Reaches step 4's auto-close with the compact rail sidebar.
    expect(computeColumns(500, closed(300), open(DETAILS_DEFAULT), open(RAIL_DEFAULT)))
      .toEqual({ sidebar: SIDEBAR_COLLAPSED, center: 500 - SIDEBAR_COLLAPSED, details: 0, rail: 0 })
  })
})
