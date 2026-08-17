// @vitest-environment jsdom
/**
 * FileIcon kind-resolution specs: extension → kind mapping drives the row
 * glyph, so the visible distinction between file types is pinned here.
 */
import { describe, expect, it } from 'vitest'
import { fileKind } from '../src/client/FileIcon.tsx'

describe('fileKind', () => {
  it('maps common extensions to their kinds', () => {
    expect(fileKind('photo.png')).toBe('image')
    expect(fileKind('app.tsx')).toBe('code')
    expect(fileKind('main.go')).toBe('script')
    expect(fileKind('README.md')).toBe('markdown')
    expect(fileKind('config.yml')).toBe('config')
    expect(fileKind('bundle.zip')).toBe('archive')
    expect(fileKind('data.sql')).toBe('database')
  })

  it('handles uppercase names case-insensitively', () => {
    expect(fileKind('README.MD')).toBe('markdown')
    expect(fileKind('Photo.JPG')).toBe('image')
  })

  it('falls back to the generic file kind', () => {
    expect(fileKind('noext')).toBe('file')
    expect(fileKind('archive.tar.gz')).toBe('archive')
    expect(fileKind('weird.xyz')).toBe('file')
    expect(fileKind('.hidden')).toBe('file')
  })
})
