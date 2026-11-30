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

- **`/lemi`** opens a panel with a bigger Lemì, how long the current turn has run, and
  the tools Claude ran lately, newest first.
- **`/lemi shell`** switches between the starry shell and the classic yellow one.

Lemì only watches: it never changes, slows down or blocks anything Claude does. Its
animations live inside its drawing, so it's redrawn only when the state changes.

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

- **Claude desktop app (Code tab):** Lemì and a few words, in the band above the prompt.
  The `/lemi` panel docks beside the chat.
- **Terminal, VS Code:** a short line of words (`Lemì · Thinking…`).

## License

Free to install and use, but **not open source**: the Lemì character (its name, look,
expressions and animations) and this plugin's code are © 2026 ZioFester90, all rights
reserved. You may use Lemì as it is. You may not reuse its design, its name or its code
elsewhere. See [LICENSE.md](LICENSE.md).

Lemì is the little companion who signs our projects. This is an independent plugin, not
made by, affiliated with or endorsed by Anthropic.
