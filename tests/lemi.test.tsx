import { expect, mock, test } from 'claude-code/testing'

// Lemì's row in the band above the prompt.
const BAND = {
  plugin: 'lemi',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 6,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 5 },
    view: {},
  },
} as const

// The panel /lemi opens, docked beside the chat.
const PANEL = {
  plugin: 'lemi',
  component: 'Pane',
  requestId: 'lemi',
  props: {
    title: 'Lemì',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

const END = { answer: 'ok', durationMs: 1200, isAborted: false, turnId: 't1' } as const

test('Lemì follows a turn in the band: thinking, working, done, then ready', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.start', () => ({ turnId: 't1' }))
  on('turn.complete', () => ({ text: 'ok' }))

  const seen: (string | undefined)[] = []
  const look = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const svg = await ui.find({ type: 'Svg' })
    const words = (await ui.find({ type: 'Text' }))?.text
    seen.push(words)
    expect(svg?.props.alt).toBe('Lemì: ' + words)
    await ui.unmount()
    return words
  }
  // standing for the engine beneath the mod: the tool runs, and Lemì is looked at meanwhile
  on('tool.call', async () => {
    await look()
    return { result: 'file1\nfile2' }
  })

  expect(await look()).toBe('Ready')
  await $.turn.start({ text: 'list the files', turnId: 't1' })
  expect(await look()).toBe('Thinking…')
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  expect(seen.at(-1)).toBe('Working: Bash')
  expect(await look()).toBe('Thinking…')
  await $.turn.complete({ ...END, reason: 'answer' })
  expect(await look()).toBe('Done')
  await clock.advance(4100)
  expect(await look()).toBe('Ready')
})

test('a permission request makes Lemì wait for you, in bold', async ($, on) => {
  // beneath the mod no settings hook decides, so the dialog goes to the person
  on('classic.PermissionRequest', () => ({}))
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -r out' } })
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const words = await ui.find({ type: 'Text' })
    expect(words?.text).toContain('Needs your OK: Bash')
    expect(words?.props.bold).toBe(true)
    await ui.unmount()
  }
})

test('a failed tool shows an x for a moment, then thinking again', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.start', () => ({ turnId: 't1' }))
  on('tool.call', () => ({ result: 'exit 1', isError: true }))

  await $.turn.start({ text: 'build it', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'make' })
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('Something failed: Bash')
  await ui.unmount()

  await clock.advance(2600)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('Thinking…')
  await ui.unmount()
})

test('a survey in the band goes first', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>survey</Text>
  })
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, hasSurvey: true }, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('survey')
  await ui.unmount()
})

test("the panel lists Claude's latest tools, newest first", async ($, on) => {
  mock.clock(on, { now: Date.UTC(2026, 11, 1, 9, 30) })
  on('tool.call', (_, e) => (e.tool === 'Read' ? { result: 'text' } : { result: 'no', isError: true }))
  await $.tool.call({ tool: 'Read', file_path: 'C:\\work\\notes.md' })
  await $.tool.call({ tool: 'Bash', command: 'npm   run   build' })

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...PANEL, surface })
    const rows = await ui.findAll({ type: 'Text' })
    const texts = rows.map(r => r.text)
    const bash = texts.findIndex(t => t.includes('✗ Bash: npm run build'))
    const read = texts.findIndex(t => t.includes('✓ Read: notes.md'))
    expect(bash).toBeGreaterThan(-1)
    expect(read).toBeGreaterThan(bash)
    await ui.unmount()
  }
})
