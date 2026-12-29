import { Compartment, EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { useEffect, useRef } from 'react'

import { mathspecEditor, showRefusal } from './index.js'

/**
 * The model's YAML in the `mathspecEditor`, under it a legend of the colours. *refused* is the message mathspec or a
 * solver refused the file with, marked on the line it names and scrolled into view, until the text changes.
 */
export function SpecEditor({
  value,
  onChange,
  readOnly = false,
  refused = null,
}: {
  value: string
  onChange: (value: string) => void
  readOnly?: boolean
  refused?: string | null
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const editable = useRef(new Compartment())
  const changed = useRef(onChange)
  changed.current = onChange

  useEffect(() => {
    view.current = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          mathspecEditor,
          editable.current.of(EditorState.readOnly.of(readOnly)),
          EditorView.contentAttributes.of({ 'aria-label': 'The model, in YAML' }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) changed.current(update.state.doc.toString())
          }),
        ],
      }),
    })
    return () => view.current?.destroy()
  }, []) // made once: the effects below keep it in step with the props

  useEffect(() => {
    const v = view.current!
    if (v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])

  useEffect(() => {
    view.current!.dispatch({ effects: editable.current.reconfigure(EditorState.readOnly.of(readOnly)) })
  }, [readOnly])

  useEffect(() => showRefusal(view.current!, refused), [refused])

  return (
    <div className="spec-editor-wrap">
      <div ref={host} className="spec-editor" />
      <p className="spec-legend" aria-label="What the colours mean">
        <span className="cm-ms-choice">variable</span>
        <span className="cm-ms-data">parameter</span>
        <span className="cm-ms-set">dimension</span>
        <span className="cm-ms-constraint">constraint</span>
        <span className="cm-ms-word" title="a built-in of the language">
          sum()
        </span>
        <span className="cm-ms-literal" title="a number">
          42
        </span>
        <span className="cm-ms-unknown">undeclared</span>
      </p>
    </div>
  )
}
