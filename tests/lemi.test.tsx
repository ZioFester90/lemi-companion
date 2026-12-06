import type { On } from 'claude-code'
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

// ---- 0.4.0: the settings, the sounds and Lemì's moods ---------------------------------

const START = { cwd: 'C:/work', surface: 'desktop', isInteractive: true } as const

// A session starting, with what the engine beneath answers its start with.
function starting(on: On) {
  on('session.start', () => ({ cwd: 'C:/work' }))
  on('command.register', () => ({ value: { command: 'lemi' } }))
}

// The clips Lemì asks to play, as the engine beneath it receives them: the engine's own
// player, or on Windows the PowerShell that plays them.
function ears(on: On) {
  const heard: string[] = []
  on('audio.play', (_, e) => {
    if (e.clip.asset) heard.push(e.clip.asset)
    return { value: undefined }
  })
  on('process.run', (_, e) => {
    const clip = e.argv.join(' ').match(/SoundPlayer '.*[\\/]sounds[\\/](\w+\.wav)'/)
    if (e.argv[0] === 'powershell.exe' && clip) heard.push('sounds/' + clip[1])
    return { value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return heard
}

test('the ⚙ shows the settings in place of the battery; they switch and are kept', async ($, on) => {
  // the store beneath, in memory, to see what Lemì keeps
  const kept = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: kept.get(e.key) }))
  on('store.set', (_, e) => {
    kept.set(e.key, e.value)
    return { value: undefined }
  })
  const clock = mock.clock(on)
  const heard = ears(on)
  on('session.measure', () => ({ changed: ['rateLimits'] }))
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 45 }]))

  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).toContain('55%')
  expect(await ui.find({ key: 'shell' })).toBeUndefined()
  await ui.press({ key: 'settings' })
  await ui.unmount()

  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).not.toContain('55%')
  expect((await ui.find({ key: 'shell' }))?.props.label).toBe('Shell: Stellar')
  expect((await ui.find({ key: 'sound' }))?.props.label).toBe('Sound: Off')
  await ui.press({ key: 'shell' })
  await ui.press({ key: 'sound' })
  await clock.settle()
  await ui.unmount()

  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ key: 'shell' }))?.props.label).toBe('Shell: Classic')
  expect((await ui.find({ key: 'sound' }))?.props.label).toBe('Sound: On')
  expect((await ui.find({ type: 'Svg' }))?.props.source).toContain('#F6CE53')
  // turned on, the sound plays once, so the person hears it
  expect(heard).toEqual(['sounds/ask.wav'])
  // kept for the next sessions
  expect(kept.get('shell')).toBe('classic')
  expect(kept.get('sound')).toBe(true)
  // the ⚙ again: the battery is back
  await ui.press({ key: 'settings' })
  await ui.unmount()
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text)).toContain('55%')
  await ui.unmount()
})

test('a new session takes the settings kept, and says hi', async ($, on) => {
  mock.store(on, { shell: 'classic', sound: true })
  const clock = mock.clock(on)
  starting(on)
  await $.session.start(START)
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const svg = await ui.find({ type: 'Svg' })
  expect(svg?.props.alt).toBe('Lemì: Hi!')
  expect(svg?.props.source).toContain('#F6CE53')
  await ui.unmount()
  await clock.advance(2600)
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Svg' }))?.props.alt).toBe('Lemì: Ready')
  await ui.unmount()
})

test('with nothing happening for ten minutes, Lemì naps, and wakes for the next turn', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.start', () => ({ turnId: 't1' }))
  on('turn.complete', () => ({ text: 'ok' }))
  const words = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const text = (await ui.find({ type: 'Text' }))?.text
    await ui.unmount()
    return text
  }
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await $.turn.complete({ ...END, reason: 'answer' })
  await clock.advance(4100)
  expect(await words()).toBe('Ready')
  await clock.advance(9 * 60 * 1000)
  expect(await words()).toBe('Ready')
  await clock.advance(60 * 1000)
  expect(await words()).toBe('Ready (napping)')
  await $.turn.start({ text: 'again', turnId: 't2' })
  expect(await words()).toBe('Thinking…')
})

test('a push or passing tests make Lemì happy; a failed one or a mere read does not', async ($, on) => {
  const clock = mock.clock(on)
  on('turn.start', () => ({ turnId: 't1' }))
  on('tool.call', (_, e) =>
    'command' in e && typeof e.command === 'string' && e.command.includes('fail') ? { result: 'exit 1', isError: true } : { result: 'ok' },
  )
  const words = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const text = (await ui.find({ type: 'Text' }))?.text
    await ui.unmount()
    return text
  }
  await $.turn.start({ text: 'ship it', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'git -C repo push -q origin main' })
  expect(await words()).toBe('Pushed!')
  await clock.advance(3600)
  expect(await words()).toBe('Thinking…')
  await $.tool.call({ tool: 'PowerShell', command: 'npm test' })
  expect(await words()).toBe('Tests passed!')
  await $.tool.call({ tool: 'Bash', command: 'pytest -q && echo fail' })
  expect(await words()).toBe('Something failed: Bash')
  await clock.advance(2600)
  await $.tool.call({ tool: 'Bash', command: 'cat tests/jest.config.js' })
  expect(await words()).toBe('Thinking…')
  await $.tool.call({ tool: 'Bash', command: 'git stash push -m wip' })
  expect(await words()).toBe('Thinking…')
})

test('Lemì looks worried for a moment when the limit goes under a fifth, once', async ($, on) => {
  const clock = mock.clock(on)
  on('session.measure', () => ({ changed: ['rateLimits'] }))
  const words = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const text = (await ui.find({ type: 'Text' }))?.text
    await ui.unmount()
    return text
  }
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 78 }]))
  expect(await words()).toBe('Ready')
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 81 }]))
  expect(await words()).toBe('Usage running low')
  await clock.advance(4100)
  expect(await words()).toBe('Ready')
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 85 }]))
  expect(await words()).toBe('Ready')
})

test('with the sound on: a chirp when Claude needs you, a jingle after a long turn only', async ($, on) => {
  mock.store(on, { sound: true })
  const clock = mock.clock(on)
  const heard = ears(on)
  starting(on)
  on('turn.start', () => ({ turnId: 't1' }))
  on('turn.complete', () => ({ text: 'ok' }))
  on('classic.PermissionRequest', () => ({}))
  await $.session.start(START)
  await $.turn.start({ text: 'quick', turnId: 't1' })
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -r out' } })
  await clock.advance(5000)
  await $.turn.complete({ ...END, reason: 'answer' })
  await clock.settle()
  expect(heard).toEqual(['sounds/ask.wav'])
  await $.turn.start({ text: 'long', turnId: 't2' })
  await clock.advance(90 * 1000)
  await $.turn.complete({ ...END, reason: 'answer', turnId: 't2' })
  await clock.settle()
  expect(heard).toEqual(['sounds/ask.wav', 'sounds/done.wav'])
})

test('with the sound off, as it starts, Lemì plays nothing', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on)
  const heard = ears(on)
  on('classic.PermissionRequest', () => ({}))
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'rm -r out' } })
  await clock.settle()
  expect(heard).toEqual([])
})

test('at the limit, a reading with no reset time keeps the last one known', async ($, on) => {
  mock.store(on)
  mock.clock(on, { now: Date.UTC(2026, 11, 6, 2, 0) })
  on('session.measure', () => ({ changed: ['rateLimits'] }))
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 90, resetsAt: '2026-12-06T11:00:00Z' }]))
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 100 }]))
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  expect(texts).toContain('0%')
  expect(texts.some(t => /^Sun \d\d:\d\d$/.test(t))).toBe(true)
  // empty: no column lit, the tip red
  const tank = (await ui.findAll({ type: 'Svg' })).find(s => String(s.props.alt).includes('usage limit'))
  expect(tank?.props.alt).toBe('0% of the week usage limit left')
  expect(tank?.props.source).toContain('fill="#D92B2B"')
  await ui.unmount()
})

test('a new session at the limit takes the reset time an earlier one kept, while it is ahead', async ($, on) => {
  mock.store(on, { 'resets.seven_day': '2026-12-06T11:00:00Z' })
  const clock = mock.clock(on, { now: Date.UTC(2026, 11, 6, 2, 0) })
  on('session.measure', () => ({ changed: ['rateLimits'] }))
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 100 }]))
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text).some(t => /^Sun \d\d:\d\d$/.test(t))).toBe(true)
  await ui.unmount()
  // once that time has passed, it is no longer shown
  await clock.set(Date.UTC(2026, 11, 6, 12, 0))
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 99 }]))
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Text' })).map(t => t.text).some(t => /\d\d:\d\d$/.test(t))).toBe(false)
  await ui.unmount()
})

// ---- 0.5.0: when the reset time shows ---------------------------------------------------

test('the reset time shows under 20% at first; the ⚙ sets it to always or off, and it is kept', async ($, on) => {
  const kept = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: kept.get(e.key) }))
  on('store.set', (_, e) => {
    kept.set(e.key, e.value)
    return { value: undefined }
  })
  on('session.measure', () => ({ changed: ['rateLimits'] }))
  const timeShown = async (surface: 'desktop' | 'terminal' = 'desktop') => {
    const ui = await $.ui.mount({ ...BAND, surface })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    const mark = (await ui.findAll({ type: 'Svg' })).some(s => s.props.alt === 'resets')
    await ui.unmount()
    return surface === 'desktop' ? texts.some(t => /^Sun \d\d:\d\d$/.test(t)) && mark : texts.join(' ').includes(', resets Sun ')
  }
  const pressReset = async () => {
    let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'settings' })
    await ui.unmount()
    ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    await ui.press({ key: 'reset' })
    await ui.unmount()
    ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const label = (await ui.find({ key: 'reset' }))?.props.label
    await ui.press({ key: 'settings' })
    await ui.unmount()
    return label
  }

  // 55% left: under 20% only, so no time yet
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 45, resetsAt: '2026-12-06T11:00:00Z' }]))
  expect(await timeShown()).toBe(false)
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'settings' })
  await ui.unmount()
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ key: 'reset' }))?.props.label).toBe('Reset time: Under 20%')
  await ui.press({ key: 'settings' })
  await ui.unmount()

  // always: the time shows at 55% too, in the band and on a terminal
  expect(await pressReset()).toBe('Reset time: Always')
  expect(kept.get('resetShow')).toBe('always')
  expect(await timeShown()).toBe(true)
  expect(await timeShown('terminal')).toBe(true)

  // off: not even at 12%
  expect(await pressReset()).toBe('Reset time: Off')
  expect(kept.get('resetShow')).toBe('never')
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 88, resetsAt: '2026-12-06T11:00:00Z' }]))
  expect(await timeShown()).toBe(false)
  expect(await timeShown('terminal')).toBe(false)

  // and round again: under 20%, so at 12% it shows
  expect(await pressReset()).toBe('Reset time: Under 20%')
  expect(kept.get('resetShow')).toBe('low')
  expect(await timeShown()).toBe(true)
})

test('a new session takes the reset time setting kept', async ($, on) => {
  mock.store(on, { resetShow: 'never' })
  mock.clock(on)
  starting(on)
  on('session.measure', () => ({ changed: ['rateLimits'] }))
  await $.session.start(START)
  await $.session.measure(MEASURE([{ kind: 'seven_day', percentUsed: 95, resetsAt: '2026-12-06T11:00:00Z' }]))
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  expect(texts).toContain('5%')
  expect(texts.some(t => /\d\d:\d\d$/.test(t))).toBe(false)
  await ui.unmount()
})
