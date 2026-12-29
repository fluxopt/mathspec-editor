import { CompletionContext } from '@codemirror/autocomplete'
import { ensureSyntaxTree } from '@codemirror/language'
import { expect, test } from '@playwright/test'

import { spans } from '../src/specHighlight.js'
import { completeNames } from '../src/specNames.js'
import { completeFromSchema, schemaDiagnostics } from '../src/specSchema.js'
import { opened } from './opened.js'

/** Declarations every case below builds on; a case adds sections this lacks, since a repeated key is no YAML. */
const HEAD = `dimensions:
  hour: { dtype: int, ordered: true }
  bus: {}
  gen: {}
  other_gen: { alias: gen }
mappings:
  gen:
    at_bus: { dim: bus, description: where it stands }
    hour: { dim: hour }
parameters:
  load: { dims: [hour, bus], description: demand }
  share: { dims: [gen], missing: { by: "gen[at_bus]", fill: { a: 1 }, otherwise: absent } }
variables:
  p: { dims: [hour, gen], bounds: { lower: 0, upper: null } }
conditions:
  early: position(hour) < 3
macros:
  double: { args: [x], template: 2 * x + stray }
constraints:
  balance: { dims: [hour, bus], expression: "sum(p, over=gen, by=gen[at_bus]) == load" }
`

test('the declarations are a file mathspec reads', () => expect(schemaDiagnostics(HEAD)).toEqual([]))

/** What each source offers at the `|` in *text*, typed below the declarations above, whose names stand while it is half a line. */
function offered(text: string, explicit: boolean): string[] {
  const typed = opened(HEAD).update({ changes: { from: HEAD.length, insert: text.replace('|', '') } }).state
  ensureSyntaxTree(typed, typed.doc.length, 20_000)
  const context = new CompletionContext(typed, HEAD.length + text.indexOf('|'), explicit)
  return [completeNames, completeFromSchema].flatMap((source) => source(context)?.options.map((option) => option.label) ?? [])
}

const DIMENSIONS = ['hour', 'bus', 'gen', 'other_gen']
for (const { id, text, has = [], not = [] } of [
  { id: 'an expression offers names and operators', text: 'objective:\n  expression: p|', has: ['p', 'load', 'early', 'double', 'sum', 'position'], not: ['inf', 'at_bus'] },
  { id: 'an entry in braces', text: 'expressions:\n  total: { dims: [], expression: lo| }', has: ['load', 'sum'] },
  { id: 'an entry that is its expression alone', text: 'expressions:\n  total: su|', has: ['sum', 'load'] },
  { id: 'a condition in a block', text: 'assumptions:\n  a:\n    holds: >-\n      load > 0\n      AND ea|', has: ['early', 'AND'] },
  { id: 'a word alone on a line of a block', text: 'assumptions:\n  a:\n    holds: >-\n      ea|', has: ['early'] },
  { id: 'a key gets keys and no names', text: 'expressions:\n  total:\n    ex|', has: ['expression', 'cases', 'adds_to'], not: ['load', 'sum'] },
  { id: 'a key in braces gets no names', text: 'expressions:\n  total: { expression|: p }', not: ['load', 'sum'] },
  { id: 'brackets offer the mappings of their dimension', text: 'objective:\n  expression: at(load, by=gen[a|', has: ['at_bus'], not: ['load', 'sum'] },
  { id: 'an alias has the mappings of its dimension', text: 'objective:\n  expression: at(load, by=other_gen[a|', has: ['at_bus'], not: ['load'] },
  { id: 'over= offers dimensions', text: 'objective:\n  expression: sum(p, over=|', has: DIMENSIONS, not: ['load', 'sum'] },
  { id: 'a second dimension in over=', text: 'objective:\n  expression: sum(p, over=[hour, g|', has: ['gen'], not: ['load', 'sum'] },
  { id: 'dims leaves out what it lists', text: 'expressions:\n  q: { dims: [hour, |', has: ['bus', 'gen'], not: ['hour', 'load', 'expression'] },
  { id: 'dims as a block list', text: 'expressions:\n  q:\n    dims:\n      - hour\n      - |', has: ['bus', 'gen'], not: ['hour', 'load'] },
  { id: 'keys in empty braces', text: 'expressions:\n  q: { | }', has: ['dims', 'expression', 'adds_to'], not: ['load', 'sum'] },
  { id: 'a key half typed in braces', text: 'expressions:\n  q: { dims: [hour], ex| }', has: ['expression'], not: ['load', 'sum'] },
  { id: 'a key in braces that do not close yet', text: 'expressions:\n  q: { dims: [hour], |', has: ['expression'], not: ['load', 'sum'] },
  { id: 'a key in braces over two lines', text: 'expressions:\n  q: { dims: [hour],\n    ex| }', has: ['expression'], not: ['load', 'sum'] },
  { id: 'a key in braces inside braces', text: 'given:\n  variables: { q: { | } }', has: ['dims', 'domain'], not: ['variables', 'load'] },
  { id: 'a value the schema lists, in braces', text: 'given:\n  variables:\n    q: { domain: | }', has: ['continuous', 'integer', 'binary'], not: ['dims', 'load'] },
  { id: 'an expression not begun, in braces', text: 'expressions:\n  q: { expression: | }', has: ['load', 'sum'], not: ['dims'] },
  { id: 'a quoted expression in braces', text: 'expressions:\n  q: { expression: "sum(p, lo|" }', has: ['load'], not: ['dims'] },
  { id: 'nothing after a value in braces', text: 'expressions:\n  q: { dims: [hour] | }', not: ['expression', 'load'] },
  { id: 'a value the schema lists', text: 'given:\n  variables:\n    q:\n      domain: |', has: ['continuous', 'integer', 'binary'], not: ['load'] },
])
  test(`completion: ${id}`, () => {
    const labels = offered(text, true)
    for (const label of has) expect(labels).toContain(label)
    for (const label of not) expect(labels).not.toContain(label)
  })

test('completion: braces offer keys once one is begun or asked for', () => {
  expect(offered('expressions:\n  q: { |', false), 'nothing is typed and nothing asked').toEqual([])
  expect(offered('expressions:\n  q: { e|', false)).toContain('expression')
})

/** The kind of every *word* that has one in the declarations above and *text*. */
function kinds(text: string, word: string): string[] {
  const state = opened(HEAD + text)
  return spans(state, 0, state.doc.length).flatMap((span) => (state.sliceDoc(span.from, span.to) === word ? [span.kind] : []))
}

for (const { id, text = '', word, are } of [
  { id: 'a mapping in brackets is data', word: 'at_bus', are: ['data', 'data'] },
  { id: 'a mapping named by over= is data', text: 'objective: { expression: "sum(p, over=at_bus, by=gen[at_bus])" }\n', word: 'at_bus', are: ['data', 'data', 'data', 'data'] },
  { id: 'a name under given: is declared', text: 'given: { parameters: { price: { dims: [] } } }\nobjective: { expression: price * sum(p) }\n', word: 'price', are: ['data'] },
  { id: 'a mapping named as a dimension is data in the brackets of an alias', text: 'objective: { expression: "sum(p, over=hour, by=other_gen[hour])" }\n', word: 'hour', are: ['set', 'set', 'set', 'set', 'set', 'set', 'data'] },
  { id: 'a dimension is a set in dims, over= and before brackets', word: 'gen', are: ['set', 'set', 'set', 'set', 'set', 'set'] },
  { id: 'a condition is data', text: 'expressions:\n  e: { cases: { a: { when: early, expression: 1 } }, otherwise: 0 }\n', word: 'early', are: ['data'] },
  { id: 'a name declared nowhere is marked', text: 'objective: { expression: sum(nope) }\n', word: 'nope', are: ['unknown'] },
  { id: 'a name declared nowhere is marked in a block', text: 'objective:\n  expression: >-\n    sum(p)\n    + nope\n', word: 'nope', are: ['unknown'] },
  { id: 'inf is no word of the language', text: 'objective: { expression: p + inf }\n', word: 'inf', are: ['unknown'] },
  { id: 'an argument of a macro is not marked', word: 'stray', are: [] },
  { id: 'an open bound is a literal', word: 'null', are: ['literal'] },
  { id: 'a number that is a value is a literal', text: 'version: 0.25\n', word: '0.25', are: ['literal'] },
  { id: 'what a missing row reads as is no name', word: 'absent', are: [] },
  { id: 'the links of a curve are expressions', text: 'piecewise:\n  c: { along: hour, links: { x: [p, load], y: [nope, load] } }\n', word: 'nope', are: ['unknown'] },
])
  test(`colour: ${id}`, () => expect(kinds(text, word)).toEqual(are))

for (const { id, text, message } of [
  { id: 'a key mathspec does not read', text: 'constraints:\n  c: { dims: [], expression: p == 1, foo: 1 }', message: 'constraints.c: foo is not a key mathspec reads here' },
  { id: 'a section of an older mathspec', text: 'relations: {}', message: 'the file: relations is not a key mathspec reads here' },
  { id: 'a value outside the list', text: 'dimensions:\n  d: { dtype: float }', message: 'dimensions.d.dtype: must be one of int, str, datetime' },
])
  test(`check: ${id}`, () => expect(schemaDiagnostics(text).map((d) => d.message)).toContain(message))
