import { ensureSyntaxTree } from '@codemirror/language'
import { yaml } from '@codemirror/lang-yaml'
import { EditorState } from '@codemirror/state'

import { names } from '../src/specNames.js'

/** The state of an editor that holds *doc*, parsed to its end. */
export function opened(doc: string): EditorState {
  const state = EditorState.create({ doc, extensions: [yaml(), names] })
  if (!ensureSyntaxTree(state, state.doc.length, 20_000)) throw new Error('the YAML tree is incomplete')
  return state
}
