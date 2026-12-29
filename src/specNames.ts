import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { syntaxTree } from '@codemirror/language'
import { type EditorState, StateField, type Text } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'
import { parseDocument } from 'yaml'

/** What a name stands for, by the section of the file that declares it. */
export type Kind = 'set' | 'data' | 'choice' | 'constraint' | 'word'

/** One declared name: what it stands for, the section and dimensions it is declared with, and its description. */
export interface Declared {
  kind: Kind
  section: string
  dims: string[]
  /** The dimension a mapping's values are labels of. */
  to?: string
  /** The dimension an alias has the labels and the mappings of. */
  alias?: string
  description?: string
}

/** mathspec's convention, as its typesetter prints it: data upright, what the solver chooses italic, sets apart. */
const SECTIONS: Record<string, [Kind, string]> = {
  dimensions: ['set', 'dimension'],
  parameters: ['data', 'parameter'],
  variables: ['choice', 'variable'],
  expressions: ['choice', 'expression'],
  constraints: ['constraint', 'constraint'],
  conditions: ['data', 'condition'],
  macros: ['word', 'macro'],
}

/** The keys whose value is an expression or a condition, or the one name an expression could read. */
const MATH = new Set(['expression', 'where', 'holds', 'when', 'condition', 'otherwise', 'lower', 'upper', 'template', 'by', 'activity', 'adds_to', 'variable', 'values'])

/** The sections whose entry may be its expression or condition alone, without a key of its own. */
const SHORT = new Set(['assumptions', 'conditions', 'expressions'])

/** The keys whose value names dimensions. */
const SETS = new Set(['dims', 'over', 'along', 'dim', 'alias'])

/** The language's own words: its operators, and what a condition adds. Case does not matter. */
export const WORDS = new Set(['sum', 'at', 'sum_back', 'shift', 'dual', 'count', 'position', 'and', 'or', 'not', 'true', 'false'])

/** The operators and words a completion offers, in the spelling the language documents. */
const BUILTINS = ['sum', 'at', 'sum_back', 'shift', 'dual', 'count', 'position', 'AND', 'OR', 'NOT']

/** What the value of a key is, by the key and the key of the block it stands in: math, dimensions, or neither. */
export function roleOf(key: string, parent: string | null): 'math' | 'dimensions' | null {
  if (parent === 'missing') return key === 'by' ? 'math' : null
  if (SETS.has(key)) return 'dimensions'
  return MATH.has(key) || (parent !== null && SHORT.has(parent)) || parent === 'links' ? 'math' : null
}

/** The key of *pair* as the file writes it, and the key of the pair whose block it stands in. */
export function keysOf(state: EditorState, pair: SyntaxNode): { key: string | null; parent: string | null } {
  const text = (node: SyntaxNode | null | undefined) => (node ? state.sliceDoc(node.from, node.to) : null)
  const outer = pair.parent?.parent
  return { key: text(pair.getChild('Key')), parent: outer?.name === 'Pair' ? text(outer.getChild('Key')) : null }
}

/** The keys that lead to *node* from the top of the file, its own last where it is a pair or stands in one. */
export function pathOf(state: EditorState, node: SyntaxNode): string[] {
  const path: string[] = []
  for (let up: SyntaxNode | null = node; up; up = up.parent) {
    const key = up.name === 'Pair' ? keysOf(state, up).key : null
    if (key !== null) path.unshift(key)
  }
  return path
}

/**
 * Where *pos* stands in the innermost braces around it: the keys that lead to them, and the key whose value is being
 * written, `null` where a key is. `null` outside braces, and in a list or a quoted text inside them.
 */
export function inBraces(state: EditorState, pos: number): { path: string[]; key: string | null } | null {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1)
  while (node && !['FlowMapping', 'FlowSequence', 'QuotedLiteral'].includes(node.name)) node = node.parent
  if (node?.name !== 'FlowMapping') return null
  const before = state.sliceDoc(node.from, pos)
  const value = /([\w-]+):\s[^{}[\],]*$/.exec(before)
  if (!value && !/[{,]\s*[\w-]*$/.test(before)) return null
  return { path: pathOf(state, node), key: value && value[1] }
}

/** The names a file declares, and apart from them the mappings of each dimension, which an expression reads as `dimension[mapping]`. */
export interface Names {
  declared: Map<string, Declared>
  mappings: Map<string, Map<string, Declared>>
}

/** What *name* stands for in an expression, inside the brackets of *dimension* where it is written there. */
export function lookUp({ declared, mappings }: Names, name: string, dimension?: string): Declared | undefined {
  const inside = dimension === undefined ? undefined : mappings.get(declared.get(dimension)?.alias ?? dimension)?.get(name)
  return inside ?? declared.get(name) ?? [...mappings.values()].find((held) => held.has(name))?.get(name)
}

/** Every name *text* declares; `given:` declares as its sections do. `null` while the YAML does not parse. */
function namesIn(text: string): Names | null {
  const names: Names = { declared: new Map(), mappings: new Map() }
  const document = parseDocument(text)
  if (document.errors.length) return null
  const add = (sections: unknown) => {
    for (const [name, [kind, section]] of Object.entries(SECTIONS))
      for (const [key, body] of entries(entries(sections).find(([found]) => found === name)?.[1])) names.declared.set(key, declaration(kind, section, body))
  }
  const spec = Object.fromEntries(entries(document.toJS()))
  add(spec)
  add(spec.given)
  for (const [dimension, held] of entries(spec.mappings))
    names.mappings.set(dimension, new Map(entries(held).map(([key, body]) => [key, declaration('data', `mapping of ${dimension}`, body)])))
  return names
}

const entries = (block: unknown): [string, unknown][] => (block && typeof block === 'object' ? Object.entries(block) : [])

function declaration(kind: Kind, section: string, body: unknown): Declared {
  const { dims, dim, alias, description } = Object.fromEntries(entries(body))
  return {
    kind,
    section,
    dims: Array.isArray(dims) ? dims.map(String) : [],
    to: typeof dim === 'string' ? dim : undefined,
    alias: typeof alias === 'string' ? alias : undefined,
    description: typeof description === 'string' ? description : undefined,
  }
}

/** The file's names, rebuilt on each edit; while a half-typed line keeps the YAML from parsing, the last ones stand. */
export const names = StateField.define<Names>({
  create: (state) => namesIn(state.doc.toString()) ?? { declared: new Map(), mappings: new Map() },
  update: (held, tr) => (tr.docChanged ? (namesIn(tr.state.doc.toString()) ?? held) : held),
})

/** One line on a declaration: what it is, what it is over, and what the file says of it. */
export function describe(entry: Declared): string {
  const over = entry.to ? ` to ${entry.to}` : entry.dims.length ? ` over ${entry.dims.join(' × ')}` : ''
  return `${entry.section}${over}${entry.description ? ` — ${entry.description}` : ''}`
}

const TYPES: Record<Kind, string> = { set: 'type', data: 'constant', choice: 'variable', constraint: 'property', word: 'function' }

const option = ([name, entry]: [string, Declared]): Completion => ({ label: name, type: TYPES[entry.kind], detail: entry.section, info: describe(entry) })

/**
 * The key that owns the block list line *lineNumber* is an item of, and every item of that list: the nearest line
 * above that is not an item, if it opens a key and nothing else.
 */
function listOwner(doc: Text, lineNumber: number): { key: string; items: string[] } | null {
  const items: string[] = []
  const item = (n: number) => /^\s*-\s*([\w-]*)\s*$/.exec(doc.line(n).text)?.[1]
  let n = lineNumber - 1
  for (; n >= 1 && item(n) !== undefined; n--) items.push(item(n)!)
  const owner = n >= 1 ? /^\s*(?:-\s+)?([\w-]+):\s*$/.exec(doc.line(n).text) : null
  if (!owner) return null
  for (let below = lineNumber + 1; below <= doc.lines && item(below) !== undefined; below++) items.push(item(below)!)
  return { key: owner[1], items }
}

/** The dimensions the file declares, but those in *present*, from *from*. */
function dimensionsFrom({ declared }: Names, present: string[], from: number): CompletionResult | null {
  const options = [...declared].filter(([name, entry]) => entry.kind === 'set' && !present.includes(name)).map(option)
  return options.length ? { from, options, validFor: /^[\w-]*$/ } : null
}

/**
 * What the value at *pos* is, by the tree, which knows what a line alone cannot say: the key that braces, or text in a
 * block, belong to. `null` where a key is being typed.
 */
function roleAt(state: EditorState, pos: number): 'math' | 'dimensions' | null {
  const braces = inBraces(state, pos)
  if (braces) return braces.key === null ? null : roleOf(braces.key, braces.path.at(-1) ?? null)
  const line = state.doc.lineAt(pos)
  const alone = /^\s*[\w-]*$/.test(line.text.slice(0, pos - line.from))
  let inBlock = false
  for (let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1); node; node = node.parent) {
    if (node.name === 'FlowMapping') return null
    if (node.name === 'BlockLiteral') inBlock = true
    if (node.name !== 'Pair') continue
    const { key, parent } = keysOf(state, node)
    return key === null || (alone && !inBlock) ? null : roleOf(key, parent)
  }
  return null
}

/**
 * Names the file declares, where a name goes: under `dims:`, `over:` or `along:` the dimensions not yet listed there,
 * after `over=` or `along=` the dimensions, inside `dimension[…]` the mappings, and in an expression or condition every
 * declared name and the language's own words.
 */
export function completeNames(context: CompletionContext): CompletionResult | null {
  const table = context.state.field(names, false)
  if (!table) return null
  const line = context.state.doc.lineAt(context.pos)
  const before = line.text.slice(0, context.pos - line.from)

  const item = /^\s*-\s*([\w-]*)$/.exec(before)
  const owner = item && listOwner(context.state.doc, line.number)
  if (item && owner) return roleOf(owner.key, null) === 'dimensions' ? dimensionsFrom(table, owner.items, context.pos - item[1].length) : null
  const listed = /([\w-]+):\s*\[([^\]]*)$/.exec(before)
  if (listed && roleOf(listed[1], null) === 'dimensions') {
    const written = listed[2].split(',').map((s) => s.trim())
    const prefix = written.pop() ?? ''
    return dimensionsFrom(table, written, context.pos - prefix.length)
  }
  const word = context.matchBefore(/[A-Za-z_]\w*/)
  const from = word?.from ?? context.pos
  const opened = /^\s*(?:-\s+)?([\w-]+):\s+(?![{[>|])/.exec(before)
  const role = (opened && roleOf(opened[1], null)) ?? roleAt(context.state, context.pos)
  if (!role || (!word && !context.explicit)) return null
  if (role === 'dimensions') return dimensionsFrom(table, [], from)
  const written = before.slice(0, from - line.from)
  if (/\b(over|along)\s*=\s*\[?(\s*\w+\s*,)*\s*$/.test(written)) return dimensionsFrom(table, [], from)
  const dimension = /(\w+)\[[\w\s,]*$/.exec(written)?.[1]
  if (dimension) {
    const held = table.mappings.get(table.declared.get(dimension)?.alias ?? dimension)
    return held ? { from, options: [...held].map(option), validFor: /^\w*$/ } : null
  }
  const words: Completion[] = BUILTINS.map((label) => ({ label, type: 'keyword', detail: 'mathspec' }))
  return { from, options: [...[...table.declared].map(option), ...words], validFor: /^\w*$/ }
}
