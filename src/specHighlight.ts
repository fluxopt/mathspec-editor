import { syntaxTree } from '@codemirror/language'
import { type EditorState, Prec } from '@codemirror/state'
import { Decoration, type DecorationSet, type EditorView, type Tooltip, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'

import { type Declared, describe, keysOf, type Kind, lookUp, type Names, names, roleOf, WORDS } from './specNames.js'

const TOKEN = /([A-Za-z_]\w*)(\s*=(?!=))?|(\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+)|('[^']*'|"[^"]*")|(==|!=|<=|>=|\*\*|[<>+\-*/=])/g

/** A stretch of the file with a colour of its own, and the declaration behind it where it is a name. */
export interface Span {
  from: number
  to: number
  kind: Kind | 'operator' | 'literal' | 'prose' | 'unknown'
  declared?: Declared
}

/** An unquoted scalar, which `@lezer/yaml` names by its type from 1.1 on, such as `NullLiteral`, and `Literal` before. */
const PLAIN = /^(Bool|Int|Float|Null)?Literal$/

/** The value of *pair*: its last child, where that is not the key or the colon. */
const valueOf = (pair: SyntaxNode) => (pair.lastChild && !['Key', ':'].includes(pair.lastChild.name) ? pair.lastChild : null)

/** The text of the scalar *node* and where it starts: inside its quotes, or under the header of a block. `null` for a list or a mapping. */
function textOf(state: EditorState, node: SyntaxNode): [string, number] | null {
  if (PLAIN.test(node.name)) return [state.sliceDoc(node.from, node.to), node.from]
  if (node.name === 'QuotedLiteral') return [state.sliceDoc(node.from + 1, node.to - 1), node.from + 1]
  const content = node.name === 'BlockLiteral' ? node.getChild('BlockLiteralContent') : null
  return content && [state.sliceDoc(content.from, content.to), content.from]
}

/** The scalars *value* holds: itself, or the items of a list. */
const scalars = (value: SyntaxNode) => [value, ...value.getChildren('Item').flatMap((item) => item.firstChild ?? [])]

/** The spans of one expression or condition at *from*. In a macro's *template* a name declared nowhere is an argument, so it is no span. */
function mathSpans(text: string, from: number, table: Names, template: boolean): Span[] {
  const out: Span[] = []
  for (const found of text.matchAll(TOKEN)) {
    const [all, name, keyword, number, quoted, operator] = found
    const at = from + found.index
    if (number || quoted) out.push({ from: at, to: at + all.length, kind: 'literal' })
    else if (operator) out.push({ from: at, to: at + all.length, kind: 'operator' })
    else if (keyword || WORDS.has(name.toLowerCase())) out.push({ from: at, to: at + name.length, kind: 'word' })
    else {
      const declared = lookUp(table, name, /(\w+)\[[\w\s,]*$/.exec(text.slice(0, found.index))?.[1])
      if (declared || !template) out.push({ from: at, to: at + name.length, kind: declared?.kind ?? 'unknown', declared })
    }
  }
  return out
}

/** What the file's own language colours between *from* and *to*, beyond what YAML's grammar can tell. */
export function spans(state: EditorState, from: number, to: number): Span[] {
  const table = state.field(names)
  const out: Span[] = []
  syntaxTree(state).iterate({
    from,
    to,
    enter: ({ name, node: pair }) => {
      const value = name === 'Pair' ? valueOf(pair) : null
      const { key, parent } = keysOf(state, pair)
      if (!value || !key) return
      if (PLAIN.test(value.name) && /^(-?\d+\.?\d*([eE][-+]?\d+)?|true|false|null|~)$/i.test(state.sliceDoc(value.from, value.to)))
        return void out.push({ from: value.from, to: value.to, kind: 'literal' })
      if (key === 'description') return void out.push({ from: value.from, to: value.to, kind: 'prose' })
      const role = roleOf(key, parent)
      if (!role) return
      for (const [text, start] of scalars(value).map((node) => textOf(state, node)).filter((found) => found !== null)) {
        if (role === 'math') out.push(...mathSpans(text, start, table, key === 'template'))
        else {
          const declared = table.declared.get(text)
          out.push({ from: start, to: start + text.length, kind: declared?.kind === 'set' ? 'set' : 'unknown', declared })
        }
      }
    },
  })
  return out.filter((span) => span.to > span.from)
}

const mark = (kind: Span['kind']) =>
  Decoration.mark({ class: `cm-ms-${kind}`, attributes: kind === 'unknown' ? { title: 'declared nowhere in this file' } : undefined })

const build = (view: EditorView): DecorationSet =>
  Decoration.set(
    view.visibleRanges.flatMap(({ from, to }) => spans(view.state, from, to).map((span) => mark(span.kind).range(span.from, span.to))),
    true,
  )

/**
 * Colour a spec by meaning, beyond what YAML's grammar can tell: names in an expression or condition by the section
 * that declares them, dimension lists, descriptions as prose, and plain numbers, booleans and nulls as literals. A
 * name the file declares nowhere is underlined, outside a macro's template, whose own arguments are names too. The
 * names come from the editor's own table, `names`, which completion and hover read too. It goes before every theme, which
 * would otherwise colour a quoted expression as one string.
 */
export const specHighlight = [
  names,
  Prec.highest(
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet
        constructor(view: EditorView) {
          this.decorations = build(view)
        }
        update(update: ViewUpdate) {
          if (update.docChanged || update.viewportChanged || syntaxTree(update.state) !== syntaxTree(update.startState))
            this.decorations = build(update.view)
        }
      },
      { decorations: (plugin) => plugin.decorations },
    ),
  ),
]

/** The declaration of the name under the cursor, where it sits in an expression, a condition or a list of dimensions. */
export function hoverName(view: EditorView, pos: number): Tooltip | null {
  const span = spans(view.state, pos, pos).find((s) => s.declared && s.from <= pos && pos <= s.to)
  if (!span?.declared) return null
  const text = `${view.state.sliceDoc(span.from, span.to)}: ${describe(span.declared)}`
  return {
    pos: span.from,
    end: span.to,
    above: true,
    create: () => {
      const dom = document.createElement('div')
      dom.className = 'cm-schema-hover'
      dom.textContent = text
      return { dom }
    },
  }
}
