import { useState } from 'react'
import { createRoot } from 'react-dom/client'

import { SpecEditor } from '../src/SpecEditor.js'
import '../src/style.css'

const files = import.meta.glob<string>('../.mathspec/examples/**/*.yaml', { query: '?raw', import: 'default', eager: true })
const examples = Object.fromEntries(Object.entries(files).map(([path, text]) => [path.replace('../.mathspec/examples/', ''), text]))

/** Any of mathspec's examples in the editor, with a refusal typed by hand to see where it lands. */
function Demo() {
  const [name, setName] = useState('connection.yaml')
  const [text, setText] = useState(examples[name])
  const [refused, setRefused] = useState('')
  return (
    <>
      <p>
        <label>
          Example{' '}
          <select value={name} onChange={(e) => (setName(e.target.value), setText(examples[e.target.value]))}>
            {Object.keys(examples).map((example) => (
              <option key={example}>{example}</option>
            ))}
          </select>
        </label>{' '}
        <label>
          Refusal <input value={refused} onChange={(e) => setRefused(e.target.value)} size={50} placeholder="Constraint 'balance': …" />
        </label>
      </p>
      <SpecEditor value={text} onChange={setText} refused={refused || null} />
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Demo />)
