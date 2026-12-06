// NOT OPEN SOURCE. The Lemì character (its name, its look and its animations, as drawn
// here) is © 2026 ZioFester90, all rights reserved: see LICENSE.md.
//
// Lemì in Claude Code: a small row in the band right above the prompt that shows at a
// glance what Claude is doing, with a face for each state:
//
//   ready        the eyes, blinking now and then        nothing is running
//   napping      the eyes shut, a "z" or two rising     nothing has run for ten minutes
//   hello        a wink, the leaf waving                a session starts
//   thinking     six dots going round, slowly          a turn has started, or a model call
//   working      the dots, quickly, and the tool        a tool runs
//   asking       a "!"                                  a permission or a question waits for you
//   party        happy eyes, hopping, sparkles          a push went through, or the tests passed
//   done         a tick, then back to the eyes          the turn has ended
//   failed       an "x", for a moment                   a tool or the turn ended in an error
//   worried      eyes glancing about, brows up          the usage limit just went under 20%
//   compacting   the eyes half closed, breathing        the context is being compacted
//
// The animations live inside the drawing (CSS in the SVG), so it is drawn again only when
// the state changes. At the row's right end, a pixel battery shows how much of the plan's
// usage limit is left, and a ⚙ opens Lemì's settings in place of it: its shell, its sound
// (a chirp when Claude needs you, a jingle when a long turn ends), and when the battery's
// reset time shows (under 20% left, always, or never). The settings are kept across
// sessions. /lemi opens a panel with a bigger Lemì and Claude's latest actions.
import { atom, read, update } from 'claude-code'
import type { CoreEngineInterface, Register } from 'claude-code'

import type { LemiBattery, LemiFace, LemiMood, LemiResetShow, LemiShell, LemiStep } from '../types'

const PANE = 'lemi'
const mood = atom({ plugin: 'lemi', key: 'mood' } as const, { face: 'idle', detail: '', seq: 0 } as LemiMood, {
  shape: 'mood-1',
})
const shell = atom({ plugin: 'lemi', key: 'shell' } as const, 'stellar' as LemiShell)
// whether Lemì plays its sounds: off until the person turns it on
const sound = atom({ plugin: 'lemi', key: 'sound' } as const, false)
// when the battery's reset time shows: under 20% left (`low`), `always`, or `never`
const resetShow = atom({ plugin: 'lemi', key: 'resetShow' } as const, 'low' as LemiResetShow)
// whether the settings show in the band, in place of the battery
const tuning = atom({ plugin: 'lemi', key: 'tuning' } as const, false)
// the tools Claude ran lately, newest last, for the panel
const steps = atom({ plugin: 'lemi', key: 'steps' } as const, [] as LemiStep[], { shape: 'steps-1' })
// the plan's usage limit closest to running out, for the battery; null until a reading
const battery = atom({ plugin: 'lemi', key: 'battery' } as const, null as LemiBattery | null)
// when the turn running began (for the panel and the sound), 0 when none runs
let turnBegan = 0

// The drawing's own part of its 512-unit canvas: the leaf's tip to the bumper's bottom.
const VIEW = { x: 40, y: 20, w: 432, h: 470 }
// In the band, the same with room under the bumper, so that the body (its middle at 289)
// sits at the middle of the picture, 8 units (about a pixel) lower: the words beside it
// and the battery line up with Lemì's body and screen, the leaf rising above them, and
// the body's middle meets the words' own, which the eye reads a little under the row's.
const BAND_VIEW = { ...VIEW, h: 2 * (289 - 8 - VIEW.y) }

// How long Lemì stays ready before it naps, and how long a turn runs before its end
// plays the jingle (a short answer is right under the person's eyes).
const NAP_MS = 10 * 60 * 1000
const LONG_TURN_MS = 60 * 1000

// which change of face is the latest, and whether a turn of the main loop is running
let seq = 0
let inTurn = false

// What Lemì's helpers reach of the engine.
type Kit = Pick<CoreEngineInterface, 'state' | 'store' | 'audio' | 'clock' | 'process' | 'plugin'>

// Shows a face; with `back`, returns after that many milliseconds to the face the
// session is in, unless something else has shown since. Ready for long enough, it naps.
// It never throws: Lemì only watches, and nothing of Claude's may wait on it or fail
// because of it.
async function show($: Kit, face: LemiFace, detail = '', back = 0) {
  const mine = ++seq
  try {
    await update($, mood, (): LemiMood => ({ face, detail, seq: mine }))
    if (face === 'idle') doze($, mine)
    if (back > 0) {
      $.clock.after(back, () => {
        const settle = (m: LemiMood): LemiMood =>
          m.seq === mine ? { face: inTurn ? 'thinking' : 'idle', detail: '', seq: ++seq } : m
        update($, mood, settle)
          .then(m => {
            if (m.face === 'idle' && m.seq !== mine) doze($, m.seq)
          })
          .catch(() => undefined)
      })
    }
  } catch {
    // a face not shown is no harm
  }
}

// Ready since the face numbered `since`: after a while with nothing new, Lemì naps.
function doze($: Kit, since: number) {
  $.clock.after(NAP_MS, () => {
    const nap = (m: LemiMood): LemiMood =>
      m.seq === since && m.face === 'idle' ? { face: 'sleeping', detail: '', seq: ++seq } : m
    update($, mood, nap).catch(() => undefined)
  })
}

// One of Lemì's sounds, when the person has turned them on; never waited on.
async function chirp($: Kit, clip: 'ask' | 'done') {
  const on = await read($, sound).catch(() => false)
  if (on) play($, clip)
}

// Plays one of Lemì's clips, never waited on: a sound not played is no harm. The engine
// plays a plugin's clip itself where the system gives it a player (macOS); Windows gives
// it none, so there Windows' own SoundPlayer plays it, through a hidden PowerShell.
function play($: Kit, clip: 'ask' | 'done') {
  const root = $.plugin.root
  if (/^(?:[A-Za-z]:[\\/]|\\\\)/.test(root)) {
    const file = (root.replace(/[\\/]+$/, '') + '\\sounds\\' + clip + '.wav').replace(/\//g, '\\').replace(/'/g, "''")
    $.process
      .run(
        ['powershell.exe', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', `(New-Object System.Media.SoundPlayer '${file}').PlaySync()`],
        { timeoutMs: 10000 },
      )
      .catch(() => undefined)
  } else {
    $.audio.play({ asset: 'sounds/' + clip + '.wav' }).catch(() => undefined)
  }
}

// The settings, from the buttons in the band or /lemi: each change kept for the next
// sessions too.
async function switchShell($: Kit): Promise<LemiShell> {
  const now = await update($, shell, v => (v === 'stellar' ? 'classic' : 'stellar'))
  await $.store.set('shell', now).catch(() => undefined)
  return now
}

async function switchSound($: Kit): Promise<boolean> {
  const now = await update($, sound, v => !v)
  await $.store.set('sound', now).catch(() => undefined)
  // turned on: the chirp, so the person hears what they will hear
  if (now) play($, 'ask')
  return now
}

// The reset time's rule, in turn: under 20% left, always, never.
const RESET_SHOWS: readonly LemiResetShow[] = ['low', 'always', 'never']

async function switchResetShow($: Kit): Promise<LemiResetShow> {
  const now = await update($, resetShow, v => RESET_SHOWS[(RESET_SHOWS.indexOf(v) + 1) % RESET_SHOWS.length] ?? 'low')
  await $.store.set('resetShow', now).catch(() => undefined)
  return now
}

async function switchTuning($: Kit) {
  await update($, tuning, v => !v).catch(() => undefined)
}

// The settings as an earlier session kept them.
async function recall($: Kit) {
  const kept = await $.store.get('shell').catch(() => undefined)
  if (kept === 'stellar' || kept === 'classic') await update($, shell, () => kept).catch(() => undefined)
  const loud = await $.store.get('sound').catch(() => undefined)
  if (typeof loud === 'boolean') await update($, sound, () => loud).catch(() => undefined)
  const when = await $.store.get('resetShow').catch(() => undefined)
  const rule = RESET_SHOWS.find(r => r === when)
  if (rule) await update($, resetShow, () => rule).catch(() => undefined)
}

// The reset time's rule as the settings' button and /lemi words it.
function resetShowLabel(rule: LemiResetShow): string {
  return rule === 'always' ? 'Always' : rule === 'never' ? 'Off' : 'Under 20%'
}

type Limit = { kind: string; percentUsed: number; resetsAt?: string }

// The battery from the plan's usage limits: the window closest to running out, as what
// is left of it. When that just went under a fifth, Lemì looks worried for a moment.
// Never throws; with no reading it leaves the battery as it is.
async function refuel($: Kit, limits: readonly Limit[]) {
  if (limits.length === 0) return
  const worst = limits.reduce((a, b) => (b.percentUsed > a.percentUsed ? b : a))
  const next: LemiBattery = { kind: worst.kind, left: Math.max(0, Math.min(100, 100 - worst.percentUsed)) }
  const before = await read($, battery).catch(() => null)
  const kept = 'resets.' + worst.kind
  if (worst.resetsAt) {
    next.resetsAt = worst.resetsAt
    if (before?.resetsAt !== worst.resetsAt) await $.store.set(kept, worst.resetsAt).catch(() => undefined)
  } else {
    // A reading can come without its reset time, as at the limit, where it matters most:
    // the last one known for that window, from this session or an earlier one, while it
    // is still ahead.
    const known = before?.kind === worst.kind && before.resetsAt ? before.resetsAt : await $.store.get(kept).catch(() => undefined)
    const now = await $.clock.now().catch(() => 0)
    if (typeof known === 'string' && Date.parse(known) > now) next.resetsAt = known
  }
  await update($, battery, () => next).catch(() => undefined)
  if (before && before.left >= 20 && next.left < 20) {
    const now = await read($, mood).catch(() => null)
    if (now?.face !== 'asking') await show($, 'worried', '', 4000)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'lemi',
      description: "Open Lemì's panel; '/lemi settings' shows its settings, '/lemi shell', '/lemi sound' and '/lemi reset' switch them",
    })
    // Lemì lives in the band now: the panel an earlier version opened by itself goes
    await $.ui.close({ id: PANE }).catch(() => undefined)
    await recall($)
    await update($, tuning, () => false).catch(() => undefined)
    // the limits as the session knows them (none before its first answer, on a new one)
    const usage = await $.session.usage().catch(() => null)
    if (usage) await refuel($, usage.rateLimits)
    await show($, 'hello', '', 2500)
    return next(e)
  })

  // After each turn, and when a limit moves a whole point: the battery follows.
  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await refuel($, e.rateLimits)
    return next(e)
  })

  on('command.run', { command: 'lemi' }, async ($, e) => {
    const what = e.args.trim()
    if (what === 'shell') return { text: "Lemì's shell: " + (await switchShell($)) + '.' }
    if (what === 'sound') return { text: "Lemì's sound: " + ((await switchSound($)) ? 'on' : 'off') + '.' }
    if (what === 'reset') return { text: "The battery's reset time: " + resetShowLabel(await switchResetShow($)).toLowerCase() + '.' }
    if (what === 'settings') {
      await update($, tuning, () => true)
      return { text: "Lemì's settings are in the band, at its right end." }
    }
    const opened = await $.ui.open({ id: PANE, title: 'Lemì' })
    return { text: opened.isPlaced ? "Lemì's panel is open." : "Lemì's panel opens when there is room (" + opened.reason + ').' }
  })

  // A turn of the main loop starts, and each model call of it: thinking.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      inTurn = true
      turnBegan = await $.clock.now().catch(() => 0)
      await show($, 'thinking')
    }
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined) {
      const now = await read($, mood).catch(() => null)
      if (now && now.face !== 'asking' && now.face !== 'working' && now.face !== 'party') await show($, 'thinking')
    }
    return yield* next(e)
  })

  // A question or a plan waiting for the person's answer.
  on('tool.call', async ($, e, next) => {
    if (e.tool === 'AskUserQuestion' || e.tool === 'ExitPlanMode') {
      await show($, 'asking', e.tool === 'AskUserQuestion' ? 'a question for you' : 'a plan to approve')
      await chirp($, 'ask')
      const done = await next(e)
      await show($, inTurn ? 'thinking' : 'idle')
      return done
    }
    return next(e)
  })

  // A permission dialog about to be shown to the person.
  on('classic.PermissionRequest', async ($, e, next) => {
    await show($, 'asking', e.tool_name)
    await chirp($, 'ask')
    return next(e)
  })

  // A tool runs (allowed, by rule, mode or person): working, then a moment of "x" if it
  // failed, or of joy if it pushed or the tests passed.
  on('tool.run', async ($, e, next) => {
    await show($, 'working', e.tool)
    const ran = await next(e)
    const failed = ran.deny !== undefined || ran.isError === true
    const input = e as unknown as Record<string, unknown>
    const joy = failed ? null : cheer(e.tool, input)
    if (failed) await show($, 'error', e.tool, 2500)
    else if (joy) await show($, 'party', joy, 3500)
    else if (inTurn) await show($, 'thinking')
    const at = await $.clock.now().catch(() => 0)
    const step: LemiStep = { at, text: brief(e.tool, input), failed }
    await update($, steps, list => [...list, step].slice(-12)).catch(() => undefined)
    return ran
  })

  on('session.compact', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    await show($, 'compacting')
    const done = await next(e)
    await show($, inTurn ? 'thinking' : 'idle')
    return done
  })

  // The end of a turn of the main loop: a tick (or an "x"), then the eyes again; after a
  // long turn, the jingle.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      const now = await $.clock.now().catch(() => 0)
      const long = turnBegan > 0 && now - turnBegan >= LONG_TURN_MS
      inTurn = false
      turnBegan = 0
      if (e.reason === 'answer') {
        await show($, 'done', '', 4000)
        if (long) await chirp($, 'done')
      } else if (e.reason === 'aborted') await show($, 'idle')
      else await show($, 'error', e.reason, 4000)
    }
    return next(e)
  })

  // Lemì's row in the band above the prompt: a small Lemì and a few words beside it.
  // A survey there goes first.
  // At its right end, the battery (how much of the plan's usage limit is left) and the ⚙
  // that shows the settings in its place.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const now = await read($, mood)
    const words = say(now)
    const fuel = await read($, battery)
    const rule = await read($, resetShow)
    if (e.surface === 'terminal') {
      const { Text } = $.ui.resolve(e)
      const tank = fuel ? ' · ' + Math.round(fuel.left) + '% left (' + batteryNote(fuel, rule) + ')' : ''
      return <Text dimColor={now.face !== 'asking'} bold={now.face === 'asking'}>Lemì · {words}{tank}</Text>
    }
    const { Box, Button, Text, Svg } = $.ui.resolve(e)
    const skin = await read($, shell)
    const open = await read($, tuning)
    const loud = await read($, sound)
    const resets = fuel ? resetTime(fuel, rule) : null
    // The ⚙ ends the row right over the prompt's microphone, as Lemì sits over its +: the
    // row runs to the band's edge, where the button's own margin brings the ⚙ in line
    // with the microphone. It keeps the gap the settings' buttons keep between themselves,
    // so the box the pointer lights around it never touches what comes before.
    return (
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" width="100%">
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Svg source={drawing(now.face, skin, BAND_VIEW)} alt={'Lemì: ' + words} width={46} height={56} />
          <Text dimColor={now.face !== 'asking'} bold={now.face === 'asking'}>{words}</Text>
        </Box>
        <Box flexDirection="row" alignItems="center" gap={1}>
          {open && (
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Button key="shell" label={'Shell: ' + (skin === 'stellar' ? 'Stellar' : 'Classic')} onPress={() => switchShell($)} />
              <Button key="sound" label={'Sound: ' + (loud ? 'On' : 'Off')} onPress={() => switchSound($)} />
              <Button key="reset" label={'Reset time: ' + resetShowLabel(rule)} onPress={() => switchResetShow($)} />
            </Box>
          )}
          {!open && fuel && (
            <Box flexDirection="row" alignItems="center" gap={1}>
              <Svg
                source={batteryDrawing(fuel.left)}
                alt={Math.round(fuel.left) + '% of the ' + windowName(fuel.kind) + ' usage limit left'}
                width={44}
                height={22}
              />
              <Text bold>{Math.round(fuel.left)}%</Text>
              <Text dimColor>{windowLabel(fuel.kind)}</Text>
              {resets && (
                <Box flexDirection="row" alignItems="center">
                  <Svg source={resetDrawing()} alt="resets" width={20} height={15} />
                  <Text dimColor>{resets}</Text>
                </Box>
              )}
            </Box>
          )}
          <Button key="settings" plain dimColor={!open} label="⚙" onPress={() => switchTuning($)} />
        </Box>
      </Box>
    )
  })

  // The panel /lemi opens: a bigger Lemì, how long the turn has run, the latest tools.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const now = await read($, mood)
    const words = say(now)
    const list = await read($, steps)
    const since = turnBegan > 0 ? Math.round(((await $.clock.now()) - turnBegan) / 1000) : 0
    const room = Math.max(1, (e.props.scroll.bodyRows || 12) - 4)
    const rows = list.slice(-room).reverse()
    const { Box, Text } = $.ui.resolve(e)
    const details = (
      <Box flexDirection="column">
        {since > 0 && <Text dimColor>This turn: {since < 60 ? since + ' s' : Math.floor(since / 60) + ' min ' + (since % 60) + ' s'}</Text>}
        {rows.length === 0 && <Text dimColor>No tools run yet.</Text>}
        {rows.map(step => (
          <Text dimColor={!step.failed}>
            {clockTime(step.at)} {step.failed ? '✗' : '✓'} {step.text}
          </Text>
        ))}
      </Box>
    )
    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          <Text bold>Lemì · {words}</Text>
          {details}
        </Box>
      )
    }
    const { Svg } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" alignItems="center" gap={1}>
        <Svg source={drawing(now.face, await read($, shell))} alt={'Lemì: ' + words} width={140} height={152} />
        <Text bold={now.face === 'asking'}>{words}</Text>
        {details}
      </Box>
    )
  })
}

// A tool call in a few words: the tool, and the command or the file's name.
function brief(tool: string, input: Record<string, unknown>): string {
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  const file = text(input['file_path']) || text(input['path']) || text(input['notebook_path'])
  const what = text(input['command']) || (file ? file.split(/[\\/]/).pop() ?? '' : '') || text(input['pattern']) || text(input['description'])
  const short = what.replace(/\s+/g, ' ').trim()
  return short ? tool + ': ' + (short.length > 48 ? short.slice(0, 47) + '…' : short) : tool
}

// A push (not a stash's) and the common test runners, as a shell command starts them.
const PUSH = /\bgit\b(?![^|;&\n]*\bstash\b)[^|;&\n]*\spush\b/
const TESTS =
  /(?:^|[\s;&|(])(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?test|(?:npx\s+|bunx\s+)?(?:pytest|vitest|jest|phpunit|rspec|ctest)|(?:cargo|go|dotnet|mix|deno|swift|flutter)\s+test|python3?\s+-m\s+(?:pytest|unittest)|node\s+--test|Invoke-Pester)(?=\s|$|[;&|)])|\bplugin\s+test\b/

// What a shell command that went through is worth a little joy for: a push, or tests
// that passed; null for anything else.
function cheer(tool: string, input: Record<string, unknown>): string | null {
  if (tool !== 'Bash' && tool !== 'PowerShell') return null
  const command = typeof input['command'] === 'string' ? input['command'] : ''
  if (PUSH.test(command)) return 'Pushed!'
  if (TESTS.test(command)) return 'Tests passed!'
  return null
}

// The limit's window in a word: the weekly one, the five-hour one, or another.
function windowName(kind: string): string {
  return kind === 'seven_day' ? 'week' : kind === 'five_hour' ? '5h' : 'limit'
}

// The same as a label beside the battery, capitalized like the band's other words.
function windowLabel(kind: string): string {
  return kind === 'seven_day' ? 'Week' : kind === 'five_hour' ? '5h' : 'Limit'
}

// When the limit starts over ("Sun 12:00"), shown beside the battery as the person chose:
// once little is left (under 20%, the default), always, or never; null when it doesn't
// show, or there's no time to show.
function resetTime(fuel: LemiBattery, rule: LemiResetShow): string | null {
  if (rule === 'never' || (rule === 'low' && fuel.left >= 20) || !fuel.resetsAt) return null
  const at = new Date(fuel.resetsAt)
  if (isNaN(at.getTime())) return null
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][at.getDay()]
  return day + ' ' + clockTime(at.getTime())
}

// The words beside the battery, for the terminal: the window, and when it starts over.
function batteryNote(fuel: LemiBattery, rule: LemiResetShow): string {
  const resets = resetTime(fuel, rule)
  return windowName(fuel.kind) + (resets ? ', resets ' + resets : '')
}

function clockTime(ms: number): string {
  if (!ms) return '--:--'
  const d = new Date(ms)
  const two = (v: number) => (v < 10 ? '0' : '') + v
  return two(d.getHours()) + ':' + two(d.getMinutes())
}

function say(m: LemiMood): string {
  switch (m.face) {
    case 'thinking':
      return 'Thinking…'
    case 'working':
      return m.detail ? 'Working: ' + m.detail : 'Working…'
    case 'asking':
      return m.detail.indexOf(' ') > 0 ? 'Waiting for you: ' + m.detail : 'Needs your OK: ' + m.detail
    case 'done':
      return 'Done'
    case 'error':
      return m.detail ? 'Something failed: ' + m.detail : 'Something failed'
    case 'compacting':
      return 'Tidying up the context…'
    case 'party':
      return m.detail || 'Yay!'
    case 'worried':
      return 'Usage running low'
    case 'hello':
      return 'Hi!'
    case 'sleeping':
      return 'Ready (napping)'
    default:
      return 'Ready'
  }
}

// ---- The drawing ----------------------------------------------------------------------

const n = (v: number) => (Math.round(v * 100) / 100).toString()

// One LED of Lemì's 560 x 400 pixel grid, fitted to its display, with its glow.
function led(x: number, y: number): string {
  const left = 116 + (110 + 20 * x) * 0.5
  const top = 185 + (72 + 20 * y) * (211 / 400)
  return (
    `<rect x="${n(left - 2.5)}" y="${n(top - 2.5)}" width="13.5" height="14" rx="3" fill="#FF8400" opacity=".16"/>` +
    `<rect x="${n(left)}" y="${n(top)}" width="8.5" height="9" rx="1.3" fill="#FFC515"/>`
  )
}

// A four-pointed star; `kind` names its animation (`st` twinkles, `pop` pops).
function sparkle(cx: number, cy: number, r: number, delay: number, kind = 'st', fill = '#FFD04A'): string {
  const c = r * 0.24
  const d =
    `M${n(cx)},${n(cy - r)} C${n(cx + c)},${n(cy - c)} ${n(cx + c)},${n(cy - c)} ${n(cx + r)},${n(cy)} ` +
    `C${n(cx + c)},${n(cy + c)} ${n(cx + c)},${n(cy + c)} ${n(cx)},${n(cy + r)} ` +
    `C${n(cx - c)},${n(cy + c)} ${n(cx - c)},${n(cy + c)} ${n(cx - r)},${n(cy)} ` +
    `C${n(cx - c)},${n(cy - c)} ${n(cx - c)},${n(cy - c)} ${n(cx)},${n(cy - r)}Z`
  return `<path class="${kind}" style="animation-delay:-${delay}s" fill="${fill}" d="${d}"/>`
}

// The six dots going round, one lit at a time, a round every `period` seconds.
function ring(period: number): string {
  const points: [number, number][] = [[7, 1], [11, 3], [11, 7], [7, 9], [3, 7], [3, 3]]
  return points
    .map(([x, y], i) => {
      const delay = (((6 - i) % 6) * period) / 6
      return (
        `<g class="dot" style="animation-duration:${period}s;animation-delay:-${n(delay)}s">` +
        led(x, y) + led(x + 1, y) + led(x, y + 1) + led(x + 1, y + 1) + '</g>'
      )
    })
    .join('')
}

// LEDs at the given points of the grid.
const leds = (points: readonly (readonly [number, number])[]) => points.map(([x, y]) => led(x, y)).join('')

// A happy closed eye, "^", two LEDs thick, its tip at column `x`.
const happy = (x: number) =>
  leds([[x, 4], [x, 5], [x - 1, 5], [x + 1, 5], [x - 1, 6], [x + 1, 6], [x - 2, 6], [x + 2, 6], [x - 2, 7], [x + 2, 7]])

// A pixel "z", four LEDs a side, from column `x` and row `y`.
const zee = (x: number, y: number) =>
  leds([[x, y], [x + 1, y], [x + 2, y], [x + 3, y], [x + 2, y + 1], [x + 1, y + 2], [x, y + 3], [x + 1, y + 3], [x + 2, y + 3], [x + 3, y + 3]])

function screen(face: LemiFace): string {
  const eyes = (cls: string, y = 290) =>
    `<g class="eyes ${cls}"><use href="#eye" x="200" y="${y}"/><use href="#eye" x="312" y="${y}"/></g>`
  switch (face) {
    case 'thinking':
      return ring(1.8)
    case 'working':
      return ring(0.96)
    case 'asking': {
      let s = ''
      for (let y = 1; y < 7; y++) s += led(7, y) + led(8, y)
      return `<g class="pulse fast">${s}${led(7, 9)}${led(8, 9)}</g>`
    }
    case 'done': {
      const tick: [number, number][] = [[3, 6], [4, 7], [5, 8], [6, 9], [7, 8], [8, 7], [9, 6], [10, 5], [11, 4], [12, 3]]
      return `<g class="pulse">${tick.map(([x, y]) => led(x, y) + led(x, y - 1)).join('')}</g>`
    }
    case 'error': {
      let s = ''
      for (let k = 0; k < 8; k++) s += led(4 + k, 2 + k) + led(11 - k, 2 + k)
      return `<g class="pulse">${s}</g>`
    }
    case 'compacting':
      return eyes('squint')
    case 'sleeping':
      return (
        eyes('shut', 300) +
        `<g class="zz">${zee(16, 3)}</g>` +
        `<g class="zz" style="animation-delay:-1.6s">${zee(16, 3)}</g>`
      )
    case 'party':
      return (
        `<g class="hop">${happy(3)}${happy(14)}</g>` +
        sparkle(150, 214, 13, 0, 'pop', '#FFC515') +
        sparkle(364, 220, 11, 0.45, 'pop', '#FFC515') +
        sparkle(142, 372, 10, 0.25, 'pop', '#FFC515') +
        sparkle(370, 370, 13, 0.7, 'pop', '#FFC515') +
        sparkle(256, 372, 8, 0.9, 'pop', '#FFC515')
      )
    case 'worried':
      // the brows go up where they meet, and move with the eyes
      return (
        '<g class="glance">' +
        leds([[1, 3], [2, 3], [3, 2], [4, 2], [16, 3], [15, 3], [14, 2], [13, 2]]) +
        '<use href="#eye" x="200" y="302"/><use href="#eye" x="312" y="302"/></g>'
      )
    case 'hello':
      return `<use href="#eye" x="200" y="290"/>${happy(14)}`
    default:
      return eyes('blink')
  }
}

// The battery's color for each tenth left, from red (the last tenth) through Lemì's own
// amber at half to green when (nearly) full. Index 0 is for an empty battery.
const FUEL = ['#D92B2B', '#FF3B3B', '#FF5F2E', '#FF8124', '#FFA31A', '#FFC515', '#DCD83A', '#B9DE45', '#95E055', '#6EE06A', '#4ADE80']

// The battery: a grey rim like Lemì's own around a dark face, and ten columns of four
// pixels like its eyes', one column lit for each tenth left, all in that tenth's color.
// Still: no blinking, however little is left.
function batteryDrawing(left: number): string {
  const lit = Math.max(0, Math.min(10, Math.ceil(left / 10)))
  const color = FUEL[lit] ?? '#D92B2B'
  let pixels = ''
  for (let column = 0; column < 10; column++) {
    for (let row = 0; row < 4; row++) {
      const fill = column < lit ? color : '#26292D'
      pixels += `<rect x="${n(13 + column * 8.9)}" y="${n(14 + row * 8.2)}" width="7.2" height="7.2" rx="1.3" fill="${fill}"/>`
    }
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 60">' +
    '<defs><linearGradient id="brim" x2=".8" y2="1"><stop stop-color="#86878A"/><stop offset=".5" stop-color="#5D5F63"/><stop offset="1" stop-color="#4E5054"/></linearGradient></defs>' +
    '<rect x="2" y="4" width="104" height="52" rx="12" fill="url(#brim)"/>' +
    '<rect x="7" y="9" width="94" height="42" rx="8" fill="#111315"/>' +
    `<rect x="107" y="20" width="9" height="20" rx="3" fill="${lit === 0 ? '#D92B2B' : '#5D5F63'}"/>` +
    pixels +
    '</svg>'
  )
}

// The "starts over" mark beside the reset time: a clockwise arrow round a circle, in the
// battery's rounded pixels, the grey of the words beside it: ZioFester90's own layout, a
// circle open at the top right where a full triangle makes the arrow's head. A little
// room on its right keeps it off the time.
const RESET = ['..XXX.X', '.X...XX', 'X...XXX', 'X......', 'X.....X', '.X...X.', '..XXX..']

function resetDrawing(): string {
  let pixels = ''
  RESET.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === 'X') pixels += `<rect x="${n(x * 8.2)}" y="${n(y * 8.2)}" width="7.2" height="7.2" rx="1.3" fill="#B4B8C2"/>`
    }),
  )
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 78 58.4">${pixels}</svg>`
}

function drawing(face: LemiFace, kind: LemiShell, view = VIEW): string {
  const stellar = kind === 'stellar'
  const bumper = stellar ? ['#3B4BA6', '#27317E', '#151B4C'] : ['#F6CE53', '#E9B932', '#CB971F']
  const shade = stellar ? ['#0B0F2E', '.5'] : ['#B9871F', '.34']
  const shine = stellar ? ['#8E9CFF', '.5'] : ['#FFE481', '.52']
  const mode = face === 'working' || face === 'thinking' ? 'busy' : face === 'party' || face === 'hello' ? 'cheer' : ''
  const eyeRows = [-29.3, -20.7, -12.1, -3.5, 5.1, 13.7, 22.3]
    .map(r => [-12.1, -3.7, 4.7].map(c => `<rect x="${c}" y="${r}" width="7.4" height="7.6" rx="1.35"/>`).join(''))
    .join('')
  const stars = stellar
    ? sparkle(134, 149, 19, 0) + sparkle(379, 141, 15, 1.7) + sparkle(331, 168, 9, 3.1) + sparkle(184, 131, 7.5, 4.4) +
      sparkle(236, 160, 6, 2.3) + sparkle(287, 133, 7, 3.9) + sparkle(110, 444, 8, 0.8) + sparkle(402, 444, 8, 2.9)
    : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.x} ${view.y} ${view.w} ${view.h}" class="${mode}">` +
    '<style>' +
    '.blink,.squint,.shut,.glance,.leaf,.st,.pop,.zz{transform-box:fill-box}' +
    '.blink{transform-origin:50% 50%;animation:blink 5s ease-in-out infinite}' +
    '@keyframes blink{0%,92%,97%,100%{transform:scaleY(1)}94%,95%{transform:scaleY(.17)}}' +
    '.squint{transform-origin:50% 50%;animation:breathe 3.2s ease-in-out infinite}' +
    '@keyframes breathe{0%,100%{transform:scaleY(.22)}50%{transform:scaleY(.42)}}' +
    '.shut{transform-origin:50% 50%;animation:shut 4.4s ease-in-out infinite}' +
    '@keyframes shut{0%,100%{transform:scaleY(.1)}50%{transform:scaleY(.15)}}' +
    '.zz{opacity:0;transform-origin:50% 50%;animation:zz 3.2s ease-out infinite}' +
    '@keyframes zz{0%{opacity:0;transform:translate(0,0) scale(.45)}20%{opacity:1}75%{opacity:.85}100%{opacity:0;transform:translate(12px,-46px) scale(.95)}}' +
    '.hop{animation:hop .7s ease-in-out infinite}' +
    '@keyframes hop{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}' +
    '.pop{transform-origin:50% 50%;animation:pop 1.1s ease-in-out infinite}' +
    '@keyframes pop{0%,100%{opacity:0;transform:scale(.2)}45%{opacity:1;transform:scale(1)}70%{opacity:.9;transform:scale(.85)}}' +
    '.glance{animation:glance 2.6s ease-in-out infinite}' +
    '@keyframes glance{0%,18%,100%{transform:translateX(-6px)}50%,68%{transform:translateX(6px)}}' +
    '.leaf{transform-origin:4% 95%;animation:sway 5s ease-in-out infinite}' +
    '.busy .leaf{animation:sway2 2.6s ease-in-out infinite}' +
    '.cheer .leaf{animation:wave .55s ease-in-out infinite}' +
    '@keyframes sway{0%,100%{transform:rotate(-1.4deg)}50%{transform:rotate(1.4deg)}}' +
    '@keyframes sway2{0%,100%{transform:rotate(-2.3deg)}50%{transform:rotate(2.3deg)}}' +
    '@keyframes wave{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(6deg)}}' +
    '.dot{animation:ring 1s steps(1,end) infinite}' +
    '@keyframes ring{0%{opacity:1}16.667%{opacity:.2}100%{opacity:.2}}' +
    '.pulse{animation:pulse 1.1s steps(1,end) infinite}.pulse.fast{animation-duration:.8s}' +
    '@keyframes pulse{0%{opacity:1}50%{opacity:.7}100%{opacity:.7}}' +
    '.st{transform-origin:50% 50%;animation:tw 4.8s ease-in-out infinite}' +
    '@keyframes tw{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.6;transform:scale(.8)}}' +
    '@media (prefers-reduced-motion:reduce){*{animation:none!important}.zz{opacity:1}.pop{opacity:1}}' +
    '</style>' +
    '<defs>' +
    `<linearGradient id="bump" x2=".75" y2="1"><stop stop-color="${bumper[0]}"/><stop offset=".58" stop-color="${bumper[1]}"/><stop offset="1" stop-color="${bumper[2]}"/></linearGradient>` +
    '<linearGradient id="rim" x2=".8" y2="1"><stop stop-color="#86878A"/><stop offset=".5" stop-color="#5D5F63"/><stop offset="1" stop-color="#4E5054"/></linearGradient>' +
    '<linearGradient id="leaf" x1=".3" y1="0" x2=".65" y2="1"><stop stop-color="#9BAE4C"/><stop offset=".57" stop-color="#769537"/><stop offset="1" stop-color="#55732E"/></linearGradient>' +
    `<g id="eye"><rect x="-12.1" y="-29.3" width="24.2" height="59.2" rx="2.4" fill="#B68120"/><g fill="#FFD04A">${eyeRows}</g></g>` +
    '</defs>' +
    '<rect x="63" y="96" width="386" height="386" rx="43" fill="url(#bump)"/>' +
    `<rect x="64" y="97" width="384" height="384" rx="42" fill="none" stroke="${shade[0]}" stroke-opacity="${shade[1]}" stroke-width="2"/>` +
    `<rect x="68" y="101" width="376" height="376" rx="39" fill="none" stroke="${shine[0]}" stroke-opacity="${shine[1]}" stroke-width="1.7"/>` +
    '<rect x="75" y="108" width="362" height="362" rx="33" fill="url(#rim)"/>' +
    '<rect x="82" y="115" width="348" height="348" rx="28" fill="#111315"/>' +
    '<rect x="83.1" y="116.1" width="345.8" height="345.8" rx="27" fill="none" stroke="#090A0B" stroke-width="2.2"/>' +
    '<rect x="116" y="185" width="280" height="211" rx="1.8" fill="#202326" stroke="#292C2F" stroke-width="1.2"/>' +
    '<circle cx="256" cy="430" r="12.4" fill="#111315" stroke="#727478" stroke-width="2.4"/>' +
    '<circle cx="256" cy="430" r="7.6" fill="#363A3C"/><circle cx="256" cy="430" r="4.6" fill="#0C0F11"/>' +
    '<circle cx="254.5" cy="428.2" r="1.2" fill="#85878A" opacity=".66"/>' +
    '<circle cx="162.1" cy="425.8" r="3.3" fill="#1A1D20" stroke="#5E6164"/><circle cx="300.1" cy="430" r="2.9" fill="#55585B"/>' +
    '<circle cx="316.2" cy="430" r="2.9" fill="#414548"/><circle cx="349.9" cy="425.8" r="3.3" fill="#1A1D20" stroke="#5E6164"/>' +
    stars +
    '<g class="leaf">' +
    '<path d="M256 96 C256 84 258 73 271 63" fill="none" stroke="#64833A" stroke-width="9" stroke-linecap="round"/>' +
    '<path d="M269 66 C276 37 311 22 356 30 C341 57 314 78 270 69 Z" fill="url(#leaf)" stroke="#55752E"/>' +
    '<path d="M271 68 C303 55 333 47 356 30 C341 57 314 78 270 69 Z" fill="#526D2E" opacity=".25"/>' +
    '<path d="M270 67 C301 55 331 46 353 32" fill="none" stroke="#B0C16A" stroke-width="1.55" stroke-linecap="round"/>' +
    '</g>' +
    screen(face) +
    '</svg>'
  )
}
