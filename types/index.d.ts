// What Lemì shows: one face per state of the session.
export type LemiFace = 'idle' | 'thinking' | 'working' | 'asking' | 'done' | 'error' | 'compacting'

export type LemiShell = 'stellar' | 'classic'

// The face now, a word on why (a tool's name, say), and a count that tells one change
// from the next, so a timer set for one face doesn't undo a later one.
export type LemiMood = { face: LemiFace; detail: string; seq: number }

// One tool Claude ran, for the panel: when, in a few words, and whether it failed.
export type LemiStep = { at: number; text: string; failed: boolean }

// The battery: the plan's usage limit closest to running out, as what is left of it
// (0 to 100), which window it is (five_hour, seven_day, ...) and when it starts over.
export type LemiBattery = { kind: string; left: number; resetsAt?: string }

declare module 'claude-code' {
  interface PluginState {
    lemi: { mood: Shaped<LemiMood>; shell: LemiShell; steps: Shaped<LemiStep[]>; battery: LemiBattery | null }
  }
}
