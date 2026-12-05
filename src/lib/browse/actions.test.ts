import { describe, expect, it } from 'vitest'

import type { ChatMessage, ChatPart, PermissionRequest } from '../chat/state'
import { browseRequest, isSubmitLike, snapshotElements, targetText } from './actions'

const TAB = '271113965'

/** The application form of the browse trial, before and after "Next" (opencode 2.4.2, browse 0.3.1). */
const FORM = [
  '- heading "Apply: QA Engineer at Acme" [level=1]',
  '  - p "Full name"',
  '  - textbox "Full name" [ref=e1]',
  '  - p "CV (PDF)"',
  '  - button "CV (PDF)" [ref=e3]',
  '  - button "Next" [ref=e4]',
].join('\n')
const LAST_STEP = [
  '- heading "Apply: QA Engineer at Acme" [level=1]',
  '  - checkbox "I agree to the privacy policy" [ref=e5 unchecked]',
  '  - button "Submit application" [ref=e6]',
].join('\n')

let calls = 0
function call(name: string, input: unknown, output?: string): ChatPart {
  return { type: 'tool', id: `call_${++calls}`, name, state: 'completed', input, output }
}

function chat(...parts: ChatPart[]): ChatMessage[] {
  return [{ id: 'msg_1', role: 'assistant', parts }]
}

const opened = call(
  'browse_navigate',
  { url: 'http://127.0.0.1:47123/apply' },
  JSON.stringify({ url: 'http://127.0.0.1:47123/apply', navigated: true, tab: Number(TAB) }),
)

function ask(action: string, input: unknown): PermissionRequest {
  return { id: 'per_1', action, resources: ['*'], input }
}

describe('snapshotElements', () => {
  it('reads the role, the name and the ref of each element', () => {
    const elements = snapshotElements(
      `${LAST_STEP}\n  - textbox [ref=e7]\n  - link "Say \\"hi\\"" [ref=e8]:`,
    )
    expect(elements.get('e5')).toEqual({ role: 'checkbox', name: 'I agree to the privacy policy' })
    expect(elements.get('e7')).toEqual({ role: 'textbox', name: '' })
    expect(elements.get('e8')).toEqual({ role: 'link', name: 'Say "hi"' })
    expect(elements.has('e1')).toBe(false)
  })

  it('reads only the added lines of a diff', () => {
    const elements = snapshotElements(
      '-  - button "Next" [ref=e4]\n+  - button "Send" [ref=e6]',
      true,
    )
    expect([...elements.keys()]).toEqual(['e6'])
  })
})

describe('isSubmitLike', () => {
  it.each([
    'Submit application',
    'Apply now',
    'Send',
    'Postulez maintenant',
    'Envoyer ma candidature',
    'Valider',
    'Jetzt bewerben',
    'Bestätigen',
    'Abschließen',
    'Enviar solicitud',
  ])('recognizes "%s"', (label) => {
    expect(isSubmitLike(label)).toBe(true)
  })

  it.each([
    'Next',
    'Suivant',
    'Continue',
    'Weiter',
    'Applications',
    'Upload CV',
    'I agree to the privacy policy',
  ])('lets "%s" through', (label) => {
    expect(isSubmitLike(label)).toBe(false)
  })
})

describe('browseRequest', () => {
  it('names the element a click acts on from the snapshot of its tab', () => {
    const messages = chat(opened, call('browse_snapshot', { tab: TAB }, FORM))
    expect(browseRequest(ask('browse_click', { tab: TAB, ref: 'e4' }), messages)).toEqual({
      action: {
        tool: 'click',
        target: { kind: 'element', ref: 'e4', element: { role: 'button', name: 'Next' } },
        double: false,
      },
      input: { tab: TAB, ref: 'e4' },
      tab: TAB,
      url: 'http://127.0.0.1:47123/apply',
      reasons: [],
    })
  })

  it('always confirms a click on a submit-like button', () => {
    const messages = chat(
      opened,
      call('browse_snapshot', { tab: TAB }, FORM),
      call('browse_snapshot', { tab: TAB }, LAST_STEP),
    )
    expect(browseRequest(ask('browse_click', { tab: TAB, ref: 'e6' }), messages)?.reasons).toEqual([
      'submit',
    ])
  })

  it('finds a ref in an older snapshot of the same page', () => {
    const messages = chat(
      opened,
      call('browse_snapshot', { tab: TAB }, FORM),
      call('browse_snapshot', { tab: TAB, find: 'agree' }, LAST_STEP),
    )
    const request = browseRequest(ask('browse_click', { tab: TAB, ref: 'e4' }), messages)
    expect(request?.action).toMatchObject({ target: { element: { name: 'Next' } } })
  })

  it('does not trust the refs of a page the tab left, nor those of another tab', () => {
    const clicked = call(
      'browse_click',
      { tab: TAB, ref: 'e4' },
      JSON.stringify({
        clicked: 'button "Next" (e4)',
        navigated: true,
        url: 'http://127.0.0.1:47123/done',
      }),
    )
    const left = chat(opened, call('browse_snapshot', { tab: TAB }, FORM), clicked)
    const other = chat(call('browse_snapshot', { tab: '12' }, FORM))
    for (const messages of [left, other]) {
      const request = browseRequest(ask('browse_click', { tab: TAB, ref: 'e4' }), messages)
      expect(request?.action).toMatchObject({
        target: { kind: 'element', ref: 'e4', element: undefined },
      })
      expect(request?.reasons).toEqual(['unresolved'])
    }
  })

  it('confirms an action on a selector or a point', () => {
    const messages = chat(opened)
    expect(
      browseRequest(ask('browse_click', { tab: TAB, selector: 'text=Go' }), messages)?.reasons,
    ).toEqual(['unresolved'])
    expect(
      browseRequest(ask('browse_click', { tab: TAB, x: 10, y: 20 }), messages)?.reasons,
    ).toEqual(['unresolved'])
  })

  it('takes the input from the tool call when the request has none', () => {
    const asking: ChatPart = {
      type: 'tool',
      id: 'call_ask',
      name: 'browse_click',
      state: 'running',
      input: { tab: TAB, ref: 'e4' },
    }
    const messages = chat(opened, call('browse_snapshot', { tab: TAB }, FORM), asking)
    const request = browseRequest(
      { id: 'per_1', action: 'browse_click', resources: ['*'], callID: 'call_ask' },
      messages,
    )
    expect(request?.action).toMatchObject({ target: { element: { name: 'Next' } } })
  })

  it('confirms Enter, an upload, a dialog and an unknown tool', () => {
    const messages = chat(opened, call('browse_snapshot', { tab: TAB }, FORM))
    const reasons = (action: string, input: unknown) =>
      browseRequest(ask(action, input), messages)?.reasons
    expect(reasons('browse_press', { tab: TAB, key: 'Tab' })).toEqual([])
    expect(reasons('browse_press', { tab: TAB, key: ['Tab', 'Control+Enter'] })).toEqual(['enter'])
    expect(reasons('browse_upload', { tab: TAB, ref: 'e3', files: 'C:/cv.pdf' })).toEqual([
      'upload',
    ])
    expect(reasons('browse_dialog', { tab: TAB, action: 'accept' })).toEqual(['dialog'])
    expect(reasons('browse_eval', { tab: TAB })).toEqual(['unknown'])
  })

  it('lists the files of an upload, by path or by name', () => {
    const request = browseRequest(
      ask('browse_upload', {
        tab: TAB,
        ref: 'e3',
        files: ['C:/cv.pdf', { name: 'letter.pdf', data: 'JVBER' }],
      }),
      chat(opened, call('browse_snapshot', { tab: TAB }, FORM)),
    )
    expect(request?.action).toMatchObject({
      files: ['C:/cv.pdf', 'letter.pdf'],
      target: { element: { name: 'CV (PDF)' } },
    })
  })

  it('leaves other tools to the generic card', () => {
    expect(browseRequest(ask('webfetch', {}), [])).toBeUndefined()
  })
})

describe('targetText', () => {
  it('names a target the way browse does', () => {
    expect(
      targetText({ kind: 'element', ref: 'e4', element: { role: 'button', name: 'Next' } }),
    ).toBe('button "Next" (e4)')
    expect(targetText({ kind: 'element', ref: 'e4' })).toBe('e4')
    expect(targetText({ kind: 'point', x: 10, y: 20 })).toBe('10, 20')
    expect(targetText({ kind: 'none' })).toBeUndefined()
  })
})
