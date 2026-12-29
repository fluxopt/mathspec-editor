import { globSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

import { spans } from '../src/specHighlight.js'
import { schemaDiagnostics } from '../src/specSchema.js'
import { opened } from './opened.js'

/** Every example that is a spec: `symbols/` holds notation, and `variants/` patches of another file. */
const files = globSync('.mathspec/examples/**/*.yaml').filter((file) => !/\/(symbols|variants)\//.test(file)).sort()

test('the examples are there', () => {
  expect(files.length, 'run `npm run mathspec` first').toBeGreaterThan(50)
})

for (const file of files)
  test(`${file.replace('.mathspec/', '')}, which mathspec loads, is marked nowhere`, () => {
    const text = readFileSync(file, 'utf8')
    expect(schemaDiagnostics(text).map((d) => d.message)).toEqual([])
    const state = opened(text)
    const found = spans(state, 0, state.doc.length)
    expect(found.length, 'nothing in the file is coloured').toBeGreaterThan(0)
    const unknown = found.filter((span) => span.kind === 'unknown').map((span) => `line ${state.doc.lineAt(span.from).number}: ${state.sliceDoc(span.from, span.to)}`)
    expect([...new Set(unknown)]).toEqual([])
  })
