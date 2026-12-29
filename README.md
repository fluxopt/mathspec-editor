# mathspec-editor

A code editor for [mathspec](https://github.com/energy-models/mathspec) models,
built on [CodeMirror](https://codemirror.net). It reads the YAML as you type:

- **Colours.** Each name in an expression has the colour of what the file
  declares it as: a variable, a parameter, a dimension or a constraint. A name
  the file declares nowhere is underlined.
- **Completion.** It offers the keys and values that mathspec's schema allows,
  the names the file declares, the mappings of a dimension inside
  `dimension[…]`, and the operators of the language.
- **Hover.** A key shows what the schema says about it. A name shows its
  declaration.
- **Checks.** YAML that does not parse and keys the schema refuses are marked as
  you type. A refusal from mathspec or a solver is marked on the line it names.

It runs in the browser and needs no Python and no server. It does not run
mathspec, so a file it leaves unmarked can still be refused at load, such as one
whose expression has a dimension that the `dims:` of its constraint leaves out.

## Which mathspec

The editor follows one version of the language, the tag under `"mathspec"` in
[`package.json`](package.json), now `v0.5.0a2`. A file written for an older
version is marked where the language has changed, such as at `relations:`.

## Use it

It is not on npm yet. Install it from GitHub, which builds it:

```bash
npm install github:fluxopt/mathspec-editor
```

In React, the editor with a legend of its colours under it:

```tsx
import { SpecEditor } from 'mathspec-editor/react'
import 'mathspec-editor/style.css'

<SpecEditor value={text} onChange={setText} refused={message} />
```

`readOnly` and `refused` are optional. `refused` is the text of the error that
mathspec or a solver gave for the file.

Without React, the same editor as a CodeMirror extension:

```ts
import { EditorView } from '@codemirror/view'
import { mathspecEditor, showRefusal } from 'mathspec-editor'
import 'mathspec-editor/style.css'

const view = new EditorView({ doc: text, extensions: [mathspecEditor], parent })
showRefusal(view, "Constraint 'balance': …")
```

In a CodeMirror editor that has a set-up and a theme of its own, the language
alone:

```ts
import { basicSetup, EditorView } from 'codemirror'
import { mathspec } from 'mathspec-editor'
import 'mathspec-editor/style.css'

new EditorView({ doc: text, extensions: [basicSetup, yourTheme, mathspec], parent })
```

`mathspec` colours the names, completes, explains and checks. Line numbers,
folding, shortcuts, fonts and the look of the rest stay yours. Completion needs
CodeMirror's `autocompletion()`, which `basicSetup` includes.

The colours are the variables at the top of [`src/style.css`](src/style.css). Set
one on your own `:root` to change it. They follow the `color-scheme` of the page,
and are the dark ones under a theme that CodeMirror knows as dark.

It is no extension for VS Code, whose editor is not CodeMirror.

## What it does not do

- A file whose YAML does not parse when it is opened has no names yet, so every
  name is underlined until it parses.

## Work on it

Requires Node 22.

```bash
npm ci
npm run mathspec   # the schema and the examples of the mathspec tag
npm run dev        # any of the examples in the editor; /host.html is the language in another editor
npm test
```

The tests open every example that mathspec ships and check that nothing in it is
marked, so a construct the editor does not know shows up as a failure. To follow
a newer mathspec, change the tag, run `npm run mathspec` and then the tests.

The editor began in [specsolve-app](https://github.com/fluxopt/specsolve-app),
and its first commits come from there. `src/mathspec.schema.json` is mathspec's
own, under its MIT licence.
