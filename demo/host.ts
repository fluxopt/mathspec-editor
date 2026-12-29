import { oneDark } from '@codemirror/theme-one-dark'
import { basicSetup, EditorView } from 'codemirror'

import { mathspec } from '../src/index.js'
import '../src/style.css'
import text from '../.mathspec/examples/connection.yaml?raw'

/** The language alone, in an editor that has its own set-up and a dark theme on a page that says nothing of dark. */
new EditorView({ doc: text, extensions: [basicSetup, oneDark, mathspec], parent: document.body })
