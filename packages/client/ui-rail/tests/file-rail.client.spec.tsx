// @vitest-environment jsdom
/**
 * FileRail surface spec: the rail slot is session-maybe scoped, and the
 * renderer skips store injection while no session is current — the surface
 * must degrade to the empty hint instead of crashing on a missing useStore.
 */
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { FileRail, type FileRailProps } from '../src/client/FileRail.tsx'

/** Minimal props exercising only the store-missing branch. */
function missingStoreProps(): FileRailProps {
  return { useStore: undefined, actions: undefined } as unknown as FileRailProps
}

describe('FileRail without a store pair', () => {
  it('renders the empty hint instead of calling useStore', () => {
    const { getByText } = render(<FileRail {...missingStoreProps()} />)
    expect(getByText('打开一个会话后即可浏览文件')).toBeTruthy()
  })
})
