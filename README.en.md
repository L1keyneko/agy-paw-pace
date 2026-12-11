# Paw Pace

<p align="center">
  <img src="assets/logo.svg" alt="Paw Pace">
</p>

<p align="center">
  <a href = "README.md">简体中文</a> | <b>English</b>
</p>

A zero-invasive **quota pacing progress bar** and pixel cat plugin for **Google Antigravity 2.0**—keep your workflow on pace with Gemini Kitty chasing an automatic paw pace marker~

![Weekly / 5h Quota Switch Preview](assets/screenshots/overview1.webp)

[Quick Start](#quick-start) | [Download](https://github.com/L1keyneko/agy-paw-pace/releases)

## About the Project (Feel Free to Skip)

<details>
<summary>But I'll be happy if you have a look.</summary>

> I paid for this subscription quota myself—letting it expire unused is completely unacceptable!

With "粒粒皆辛苦" as a traditional Chinese virtue (which means "waste not, want not"), and being a lifelong advocate of clearing my plate—combined with bursts of coding passion that strike at completely random hours—I always believed pay-as-you-go API billing was the only sensible path.

Then Black Friday made an offer I simply couldn't refuse. You know me: I've *always* been a loyal believer in subscriptions. Pay-as-you-go? Never heard of it.

Soon, however, the shadow of unused quota loomed over me once again. Blessed with a natural talent for terrible pacing, I constantly swung between pinching every token and flooding the tap—either sitting around waiting for the weekend by Day 3, or staring at 90% weekly quota and 99% of a 5-hour window left with a single hour remaining in the week.

So I built this plugin. It marks exactly where an "honor-student Gemini user" would be right now with surgical precision—and shows the gap between you and expected cost with tsundere honesty.

> An honor-student Gemini user finishes their entire weekly quota on the very last second, burning tokens at a perfectly steady rate every single minute.

Unlike ruthless overlords, I thoughtfully added **Sleep Hours**—even the honor student doesn't work while asleep. Yeah, perhaps.

And just like hardcore workaholics, I also thoughtfully added an **Overtime** trigger to skip the current sleep window and recalculate both the ideal pace and your own—how can you fall asleep at your age?

> Wait—true workaholics don't even have "overtime", so you can also just turn Sleep Hours off completely.

The only remaining problem is that these markers don't actually increase my usage—I still can't perfectly consume every token I paid for.

Even scarier: they don't actually decrease my usage either.

</details>

## Features

### Quota & Time & Pixel Pet

Turns your chat input box into a racetrack! Gemini Kitty runs along your actual quota position, giving you a live glance at where you stand.

Above the input box sits a **dual-tone quota bar** that visually separates your ideal pace from your actual remaining quota. The smaller the gap segment, the closer you are to finishing your quota right as the week resets!

Below the input box sits a **remaining time bar** with configurable low-time alerts and color shifts so you never lose track of a reset window.

- **Compact Mode**: Stays sleek and unobtrusive as a thin progress stroke when idle.
- **Expanded Mode**: `Hover` over Gemini Kitty to expand details—showing the current track title (`Weekly` / `5h Quota`), percentage, and live status pill.
- **Track Switching**: `Double-click the pet` to switch between the Weekly and 5h quota tracks. Kitty sprints to the new position and updates the pace marker.
- **Time Bar**: Displays remaining reset time below the chat box; supports switching tracks independently or syncing with the quota bar.

### ※ Pace Marker & Dual-Tone Track

The honor student's pace marker! The pixel paw marks where you should be to finish your weekly quota right on time—stay near it to avoid both wasting quota and running dry too early.

The dual-tone bar also highlights the difference between paced usage and actual usage—often even more eye-catching than the paw itself.

When you burn faster than the pace, the delta segment turns into a dashed warning strip to signal you might run out before reset. When you have surplus quota, it lights up to remind you there's plenty left to use before it goes to waste~

- **Dynamic Pace Conversion**: Because Antigravity has no fixed ratio between the 5h window and weekly quota, Paw Pace calibrates the ratio dynamically.
  - **Independent Mode**: Treats the 5h window as a standalone block, placing the paw marker strictly against the 5h capacity.
  - **Smart Mode** (it's just smart—non-devs can safely ignore the math): When remaining 5h windows before the weekly reset are more than enough to exhaust your weekly quota (meaning weekly quota is the bottleneck), the 5h track scales its paw marker against your remaining weekly budget.

> You can switch between Smart and Independent mode in Settings. Smart mode automatically falls back to Independent mode when its conditions aren't met, or you can keep Independent mode on and double-click the pet whenever you want to check your weekly pace.

### Status Pill

See your status at a glance!

Displayed next to the title in Expanded Mode, the status pill updates dynamically based on quota, pace, sleep, overtime, and check-in state.

- Can be set to **Full**, **Compact** (key states only), or **Off** in Settings.

### Sleep Hours

Now you can sleep (what am I even saying)!

During configured sleep hours, Kitty goes on strike and stops pacing, and sleep time is excluded from pace calculations so your waking work rhythm stays accurate.

- Sleep hours are customizable (including overnight ranges) and can be turned off completely.
- Because sleep hours are excluded, if you only have 1 hour left before bedtime—even if a 5h window just started—pacing is calculated against that 1 hour to remind you to use your budget before bed.

### Overtime

Now you can force yourself to work during sleep hours too (are you even human?)!

`4 rapid clicks on the sleeping pet` unlocks Overtime mode and re-evaluates pacing so your marker stays useful through the night.

- Overtime can only be triggered when Sleep Hours are enabled.
- Activating Overtime deducts sleep time for the current cycle, refreshes quota, and recalculates pace.
- You can end Overtime early in Settings to refund remaining sleep time and recalculate pace.
- Everything automatically returns to normal on the next sleep cycle.

**Overtime Deduction Modes** (configurable in Settings):
- **From Start**: Counts overtime starting from the moment you unlock it (e.g., if you slept 1h before getting up, that 1h still counts as sleep).
- **Full Night**: Treats the entire current sleep block as overtime, folding pre-overtime sleep back into awake hours.

### Reset Check-In

Clock in when your quota resets—a gentle reminder of how long you've been grinding!

When a quota reset happens while Antigravity is open, Paw Pace prompts a check-in: `drag` Kitty to the paw marker to resume pacing.

- Triggered on any online quota reset and can be completed on either track.
- While waiting for check-in, the paw marker stays parked and Kitty gets ready to start the new shift.

### Peak Hours

Maybe humans don't actually work every single waking hour…

Configure **Peak Hours** and assign a custom share of your quota to those windows for much more realistic pacing!

For example, allocate 90% of your quota to `18:00–20:00` every day: the pace marker speeds up during those two hours to reserve a generous budget for your prime coding session, while coasting gently through the other 10% during off-peak hours~

All in the name of wasting zero tokens before reset!

- **Weekly Schedule**: Define multiple rule groups with per-day weekday toggles and time ranges.
- **Quota Share**: Freely adjust what percentage of your quota goes to Peak Hours (up to 100%).
- **Sleep Compatibility**: Peak Hours coexist with Sleep Hours and take precedence when they overlap.
  - Keeping Sleep Hours on reminds you that regular sleep matters.
  - Letting Peak Hours override Sleep Hours acknowledges that some things are worth staying up for.

### Native Settings

Now you can customize colors—and switch languages (`简体中文` / `English`) on the fly!

Mounts a dedicated `Paw Pace` section directly inside Antigravity's native Settings (honestly, more plugins should do this), letting you toggle the plugin, tweak appearance, switch languages, or even load a custom pet sprite!

> Please don't customize a cat named "Dog".

You can also open the **sidecar settings pane** from the `Plugins` menu in the top-right corner to tweak settings while previewing changes live.

> I built the full native settings prototype first, only to realize the sidebar settings pane feels even better. Welp, it's already built.

Auto-update can also be toggled on or off right from Settings.

### Security & Architecture Highlights

- **Zero-Invasive Architecture**:
  - Never modifies host `resources/app.asar`, never reads or writes the host's live SQLite database or `config.json`.
  - The local HTTP control plane binds strictly to `127.0.0.1` with `Host`, `Origin`, and random auth token verification.
  - CDP injection uses only the minimal required domain allowlist (`Page.*` / `Runtime.*` / `Target.*`).
- **Dual-Mode Updater**:
  - Supports both Git mode (`pull --ff-only`) and GitHub Releases mode (enforced SHA-256 verification), strictly preserving user data in `data/`.

## Requirements & Platform Support

- **Runtime**: `Node.js >= 22.0.0`, `Google Antigravity 2.0`
- **Zero Dependencies**: Pure standard Node.js + native browser scripts—no `npm install` needed.
- **Platforms**:
  - **Windows**: Full support (including `.lnk` shortcut `--remote-debugging-port=0` guard and restore).
  - **Linux**: Theoretically supported including `.desktop` shortcut guard (untested).
  - **macOS**: Theoretically supported, but automatic shortcut patching is not implemented yet—launch Antigravity manually with `--remote-debugging-port=0`.

## Quick Start

### Option 1: Install via npm (Recommended)

```powershell
npx agy-paw-pace@latest
```

Restart Antigravity to see the pacing bar and Gemini Kitty above the chat box, and find `Paw Pace` in native Settings or the top-right `Plugins` menu.

> You can rerun `npx agy-paw-pace@latest` anytime to upgrade, or rely on the built-in auto-updater. Persistent config and calibration data are stored in `~/.agy-paw-pace` and preserved across upgrades.

### Option 2: GitHub Releases Archive

1. Download the latest `agy-paw-pace-vX.Y.Z.zip` from [GitHub Releases](https://github.com/L1keyneko/agy-paw-pace/releases).
2. Extract it, open a terminal in the folder, and run deployment + shortcut guard:

```powershell
# 1. Deploy plugin to ~/.gemini/config/plugins/agy-paw-pace/
node scripts/setup.mjs --install

# 2. Add --remote-debugging-port=0 to Antigravity shortcuts (loopback debug port for UI injection)
node scripts/setup.mjs --guard-shortcuts
```

3. Restart Antigravity. You'll see the pacing bar and Gemini Kitty above the chat box, and `Paw Pace` inside native Settings or the top-right `Plugins` menu.

### Option 3: Clone from Git

```powershell
git clone https://github.com/L1keyneko/agy-paw-pace.git
cd agy-paw-pace

# 1. Deploy/sync plugin to ~/.gemini/config/plugins/agy-paw-pace/
npm run deploy

# 2. Dry-run and apply --remote-debugging-port=0 shortcut guard
node scripts/setup.mjs --guard-shortcuts --dry-run
node scripts/setup.mjs --guard-shortcuts

# 3. Offline contract check / live read-only diagnostics (Language Server, quota parser, CDP, shortcuts)
npm run doctor
npm run doctor:live
```

### Uninstall & Restore

You can uninstall directly from the `Paw Pace` panel in Antigravity's native Settings, or via CLI:

```powershell
# Restore shortcuts and uninstall plugin via npx (preserves ~/.agy-paw-pace by default)
npx agy-paw-pace@latest uninstall

# Remove user data as well
npx agy-paw-pace@latest uninstall --purge-data
```

From a local clone or extracted archive:

```powershell
# Restore shortcuts (remove --remote-debugging-port=0)
node scripts/setup.mjs --restore-shortcuts

# Uninstall plugin code (preserves user config & calibration by default)
node scripts/setup.mjs --uninstall

# Remove user data as well
node scripts/setup.mjs --uninstall --purge-data
```

> Uninstalling from the Settings UI performs a full cleanup and does not retain user data.

### Local Development & Testing

```powershell
# 1. Run full unit & E2E test suite
npm test

# 2. Build standalone single-file interactive preview page (written to OS temp directory)
npm run preview:build
```

## Project Structure

```text
agy-paw-pace/
├── plugin.json                 # Antigravity native plugin manifest
├── package.json
├── assets/logo.svg             # Logo
├── sidecars/paw-pace/          # Sidecar manifest & entry point (main.mjs)
├── src/
│   ├── engine/                 # Pure ECMAScript pacing & calibration engine
│   ├── quota/                  # Language Server RPC collector & 60s cooldown guard
│   ├── cdp/                    # DevToolsActivePort discovery, allowlisted CDP injector & bundler
│   ├── daemon/                 # Loopback HTTP control plane & daemon orchestration
│   ├── shared/                 # Constants, safe FS utilities & i18n dictionaries
│   ├── store/                  # Isolated data/ persistence
│   └── updater/                # Shortcut CDP flag guard & GitHub updater
├── renderer/                   # Injected frontend UI, pet sprite & settings panel
├── scripts/                    # Installer (setup.mjs) & diagnostics (doctor.mjs)
├── dev/                        # Local interactive preview builder (build-preview.mjs)
└── tests/                      # Unit tests and E2E coexistence tests
```

## Customization Guide

### Custom 7×4 Pixel Pet Sprite Sheet

When providing a custom PNG/WebP path or URL under Settings → **Pet & Marker → Custom Pet Sprite**, the image is sliced evenly into **7 rows × 4 columns**. From top to bottom, the 7 rows map to:

1. `idle` (resting / compact)
2. `running` (overspending / sprinting)
3. `slacking` (surplus / chilling)
4. `transition` (double-click / check-in run)
5. `strike` (sleep strike)
6. `overtime` (overtime run)
7. `checkin_drag` (check-in drag)

If the external sprite fails to load, it automatically falls back to the built-in pixel Gemini Kitty.

## License

Open-sourced under the [MIT License](LICENSE).

Current art assets are not final.
