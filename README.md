# Lemì: a little companion for Claude Code

<p align="center"><img src=".claude-plugin/icon.png" width="160" alt="Lemì"></p>

**Lemì sits right above your prompt in Claude Code and shows at a glance what Claude is
doing.** You can tell whether Claude is thinking or working, needs your OK, or has
finished, without reading anything. It's quiet when nothing happens and easy to notice
when Claude needs you.

| | Face | When |
| --- | --- | --- |
| <img src="assets/faces/idle.svg" width="56"> | Pixel eyes, blinking now and then | **Ready**: nothing is running |
| <img src="assets/faces/thinking.svg" width="56"> | Six dots going round, slowly | **Thinking…**: a turn has started |
| <img src="assets/faces/working.svg" width="56"> | The dots, quickly, with the tool's name | **Working**: a tool runs, e.g. `Working: Bash` |
| <img src="assets/faces/asking.svg" width="56"> | A pulsing "!", with the words in bold | **Waiting for you**: a permission, a question or a plan |
| <img src="assets/faces/done.svg" width="56"> | A tick, then back to the eyes | **Done**: the turn has ended |
| <img src="assets/faces/error.svg" width="56"> | An "x", for a moment | **Something failed** |
| <img src="assets/faces/compacting.svg" width="56"> | Eyes half closed, breathing | **Tidying up the context** |

And a few moods, each for a moment, so Lemì feels alive without asking for attention:

| | Face | When |
| --- | --- | --- |
| <img src="assets/faces/hello.svg" width="56"> | A wink, the leaf waving | **Hi!**: a session starts |
| <img src="assets/faces/party.svg" width="56"> | Happy eyes hopping, sparkles | **Pushed!** or **Tests passed!**: a `git push` or a test run went through |
| <img src="assets/faces/worried.svg" width="56"> | Brows up, eyes glancing about | **Usage running low**: the usage limit just went under 20% |
| <img src="assets/faces/sleeping.svg" width="56"> | Eyes shut, a "z" or two rising | **Ready (napping)**: nothing has run for ten minutes |

### The battery

At the right end of Lemì's row, a battery shows **how much of your plan's usage limit
is left**. It's the same figure as the ring next to the model's name, always in view
without hovering.

<p align="center"><img src="assets/battery-levels.svg" width="640" alt="The battery at 100, 85, 65, 50, 35, 15 and 5 percent"></p>

- It shows the window closest to running out: the weekly one (`Week`), or the
  five-hour one (`5h`) when that's nearer.
- One column of pixels per tenth left. The color goes step by step from green, through
  Lemì's amber at half, to red.
- Under 20%, the time it starts over shows beside it, after a little pixel reset mark
  (↻ Sun 12:00). Nothing blinks. The settings can show it always, or never.
- It updates after each of Claude's answers. On a new session it shows up after the
  first answer, once Claude Code has a reading. It shows only on a Claude subscription,
  which has these limits.

### Settings

The **⚙** at the right end of the row, right above the microphone, shows Lemì's settings
in place of the battery; press it again to bring the battery back. Your choices are kept
for every session.

- **Shell**: the starry shell (`Stellar`) or the classic yellow one (`Classic`).
- **Sound**: off at first. When on, Lemì plays a little 8-bit chirp when Claude needs you
  (a permission, a question or a plan), and a short jingle when a turn of a minute or
  more ends. Turning it on plays the chirp once, so you hear it.
- **Reset time**: when the time the limit starts over shows beside the battery: under
  20% left (`Under 20%`, at first), `Always`, or never (`Off`).

The Claude app has notification sounds of its own, which play while it's in the
background. To hear only Lemì's, set the app's notification sound to None (Settings →
Notifications) and keep its banners.

### Commands

- **`/lemi`** opens a panel with a bigger Lemì, how long the current turn has run, and
  the tools Claude ran lately, newest first.
- **`/lemi settings`** shows the settings in the band, as the ⚙ does.
- **`/lemi shell`**, **`/lemi sound`** and **`/lemi reset`** switch them from the prompt.

Lemì only watches: it never changes, slows down or blocks anything Claude does. Its
animations live inside its drawing, so it's redrawn only when the state changes. It
plays its sounds only once you turn them on. Claude Code plays them itself on macOS; on
Windows, where it has no player of its own, Lemì asks Windows' own sound player to play
them, through a hidden PowerShell.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install lemi --marketplace ZioFester90/lemi-companion
```

Answer `y` to add the marketplace, then pick a scope (Enter for your user, so Lemì shows
in every session).

From a shell:

```
claude plugin install lemi --marketplace ZioFester90/lemi-companion
```

In the Claude desktop app, where `/plugin` does not run: click **+** next to the prompt
box, then **Plugins**, **Add marketplace** with `ZioFester90/lemi-companion`, then **Add
plugin**.

## Where it shows

- **Claude desktop app (Code tab):** Lemì and a few words, in the band above the prompt,
  with the battery and the ⚙. The `/lemi` panel docks beside the chat.
- **Terminal, VS Code:** a short line of words (`Lemì · Thinking…`); the settings are
  the `/lemi` commands there.

## License

Free to install and use, but **not open source**: the Lemì character (its name, look,
expressions and animations) and this plugin's code are © 2026 ZioFester90, all rights
reserved. You may use Lemì as it is. You may not reuse its design, its name or its code
elsewhere. See [LICENSE.md](LICENSE.md).

Lemì is the little companion who signs our projects. This is an independent plugin, not
made by, affiliated with or endorsed by Anthropic.
