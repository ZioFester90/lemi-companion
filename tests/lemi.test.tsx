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

// The plan's usage limits as the engine measures them after a turn.
const MEASURE = (limits: { kind: string; percentUsed: number; resetsAt?: string }[]) =>
  ({ context: { window: 1000000 }, rateLimits: limits, changed: ['rateLimits' as const] })

test('the battery shows what is left of the limit closest to running out', async ($, on) => {
  on('session.measure', () => ({ changed: ['rateLimits'] }))
  await $.session.measure(
    MEASURE([
      { kind: 'five_hour', percentUsed: 30 },
      { kind: 'seven_day', percentUsed: 88, resetsAt: '2026-12-06T11:00:00Z' },
    ]),
  )
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  expect(texts).toContain('12%')
  expect(texts).toContain('Week')
  // the reset time beside its pixel mark, no word 'resets' on the desktop
  expect(texts.some(t => /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d\d:\d\d$/.test(t))).toBe(true)
  expect(texts.some(t => t.includes('resets'))).toBe(false)
  expect((await ui.findAll({ type: 'Svg' })).some(s => s.props.alt === 'resets')).toBe(true)
  const tank = (await ui.findAll({ type: 'Svg' })).find(s => String(s.props.alt).includes('usage limit'))
  expect(tank?.props.alt).toBe('12% of the week usage limit left')
  // two tenths left: two columns lit, in the second tenth's red-orange, and nothing moves
  expect(tank?.props.source).toContain('#FF5F2E')
  expect(tank?.props.source).not.toContain('animation')
  await ui.unmount()
})

test('the five-hour window shows when it is the closer one', async ($, on) => {
  on('session.measure', () => ({ changed: ['rateLimits'] }))
  await $.session.measure(
    MEASURE([
      { kind: 'five_hour', percentUsed: 95.4, resetsAt: '2026-12-05T18:00:00Z' },
      { kind: 'seven_day', percentUsed: 88 },
    ]),
  )
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text).join(' | ')
    expect(texts).toContain(surface === 'desktop' ? '5%' : '5% left (5h, resets ')
    await ui.unmount()
  }
})

test('the color goes from green when full, through amber at half, to red', async ($, on) => {
  on('session.measure', () => ({ changed: ['rateLimits'] }))
  const colorAt = async (used: number) => {
    await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: used }]))
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const tank = (await ui.findAll({ type: 'Svg' })).find(s => String(s.props.alt).includes('usage limit'))
    const words = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    await ui.unmount()
    return { source: tank?.props.source ?? '', words }
  }
  const full = await colorAt(0)
  expect(full.source).toContain('#4ADE80')
  expect(full.words).toContain('100%')
  expect(full.words).toContain('Week')
  // plenty left: no reset time, no mark
  expect(full.words.some(t => /\d\d:\d\d$/.test(t))).toBe(false)
  expect((await colorAt(50)).source).toContain('#FFC515')
  expect((await colorAt(96)).source).toContain('#FF3B3B')
})

test('with no reading yet there is no battery', async ($, on) => {
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  expect(texts.some(t => t.endsWith('%'))).toBe(false)
  expect((await ui.findAll({ type: 'Svg' })).length).toBe(1)
  await ui.unmount()
})
