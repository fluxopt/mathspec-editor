import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { yaml, yamlLanguage } from '@codemirror/lang-yaml'
import { bracketMatching, foldGutter, foldKeymap, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language'
import { type Diagnostic, forceLinting, lintGutter, linter } from '@codemirror/lint'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { EditorState, type Extension, StateEffect, StateField } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, hoverTooltip, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { parseDocument } from 'yaml'

import { hoverName, specHighlight } from './specHighlight.js'
import { completeNames } from './specNames.js'
import { completeFromSchema, hoverFromSchema, rangeAt, schemaDiagnostics } from './specSchema.js'

/** Colours from the variables of `style.css`, so the editor follows light and dark mode with the page. */
const theme = EditorView.theme({
  '&': { color: 'var(--mathspec-ink)', backgroundColor: 'var(--mathspec-page)', fontSize: '0.82rem', border: '1px solid var(--mathspec-rule)', borderRadius: '6px' },
  '&.cm-focused': { outline: '2px solid var(--mathspec-accent)', outlineOffset: '-1px' },
  '.cm-scroller': { fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace", lineHeight: '1.5', maxHeight: '70vh' },
  '.cm-content': { caretColor: 'var(--mathspec-ink)', padding: '0.5rem 0' },
  '.cm-gutters': { backgroundColor: 'var(--mathspec-surface)', color: 'var(--mathspec-muted)', borderRight: '1px solid var(--mathspec-rule)' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--mathspec-accent) 6%, transparent)' },
  '.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--mathspec-accent) 12%, transparent)', color: 'var(--mathspec-ink)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in srgb, var(--mathspec-accent) 22%, transparent) !important',
  },
  '.cm-tooltip': { backgroundColor: 'var(--mathspec-surface)', color: 'var(--mathspec-ink)', border: '1px solid var(--mathspec-rule)', borderRadius: '6px', maxWidth: '36rem' },
  '.cm-tooltip-lint': { padding: '0.4rem 0.6rem', fontSize: '0.8rem', lineHeight: '1.45' },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--mathspec-accent)', color: '#fff' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--mathspec-surface)', border: '1px solid var(--mathspec-rule)', color: 'var(--mathspec-muted)' },
})

/** What YAML's own grammar can tell apart; `specHighlight` colours the values by what they mean. */
const highlight = HighlightStyle.define([
  { tag: [tags.propertyName, tags.definition(tags.propertyName)], color: 'var(--mathspec-ink)', fontWeight: '600' },
  { tag: [tags.comment, tags.lineComment], color: 'var(--mathspec-prose)', fontStyle: 'italic' },
  { tag: [tags.punctuation, tags.separator, tags.squareBracket, tags.brace, tags.meta], color: 'var(--mathspec-word)' },
])

const setRefusal = StateEffect.define<string | null>()

/** The refusal as a diagnostic on the line it names; an edit clears it, since it was about the text before. */
const refusal = StateField.define<Diagnostic[]>({
  create: () => [],
  update(held, tr) {
    for (const effect of tr.effects) if (effect.is(setRefusal)) return effect.value === null ? [] : located(tr.state.doc.toString(), effect.value)
    return tr.docChanged ? [] : held
  },
})

/**
 * Where in *text* a refusal points: the node at the dotted path it opens with, such as `dimensions.hour.dtype`, or
 * for one that names a declaration, such as `Constraint 'balance': …`, that declaration's `expression:` where it has
 * one and its key where it does not. A refusal that names no place in the file gives no diagnostic.
 */
function located(text: string, message: string): Diagnostic[] {
  const body = message.replace(/^[\w.]+(?:Error|Exception): /, '')
  const dotted = /^([A-Za-z_][\w]*(?:\.[\w-]+)+):/.exec(body)?.[1].split('.')
  const named = /\b(constraint|expression|variable|parameter|dimension|condition|assumption|macro|piecewise|sos) '([^']+)'/i.exec(body)
  const section = named?.[1].toLowerCase()
  const path = dotted ?? (named ? [section === 'piecewise' || section === 'sos' ? section : `${section}s`, named[2], 'expression'] : null)
  if (!path) return []
  const range = rangeAt(parseDocument(text), path)
  return range ? [{ from: range[0], to: range[1], severity: 'error', message: body }] : []
}

/** Mark *refused*, the message mathspec or a solver refused the file with, on the line it names and scroll there; `null` clears it. */
export function showRefusal(view: EditorView, refused: string | null): void {
  view.dispatch({ effects: setRefusal.of(refused) })
  const [marked] = view.state.field(refusal)
  if (marked) view.dispatch({ effects: EditorView.scrollIntoView(marked.from, { y: 'center' }) })
  forceLinting(view)
}

/**
 * mathspec's language for an editor with a look of its own: YAML, with each name an expression uses coloured by what the
 * file declares it as, mathspec's own schema completing keys, explaining them on hover and marking what it refuses as you
 * type, and the names the file declares completed and explained. Completion shows where the editor has `autocompletion()`.
 * The colours come from `mathspec-editor/style.css`, the dark ones under a theme that CodeMirror knows as dark.
 */
export const mathspec: Extension = [
  yaml(),
  yamlLanguage.data.of({ autocomplete: completeFromSchema }),
  yamlLanguage.data.of({ autocomplete: completeNames }),
  refusal,
  linter((v) => [...schemaDiagnostics(v.state.doc.toString()), ...v.state.field(refusal)], {
    delay: 300,
    needsRefresh: (update) => update.transactions.some((tr) => tr.effects.some((e) => e.is(setRefusal))),
  }),
  hoverTooltip((v, pos, side) => hoverFromSchema(v.state, pos, side)),
  hoverTooltip(hoverName),
  specHighlight,
  EditorView.baseTheme({ '&dark': { colorScheme: 'dark' } }),
]

/** A whole editor for a mathspec file: the `mathspec` language, with line numbers, folding, search, keys and a theme that follows the page. */
export const mathspecEditor: Extension = [
  lineNumbers(),
  highlightActiveLineGutter(),
  foldGutter(),
  lintGutter(),
  history(),
  drawSelection(),
  indentOnInput(),
  bracketMatching(),
  closeBrackets(),
  autocompletion(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  EditorState.tabSize.of(2),
  keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap, indentWithTab]),
  mathspec,
  syntaxHighlighting(highlight),
  theme,
]
