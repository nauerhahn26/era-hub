# Volume floor — plan (2026-11-28)

Design: [specs/2026-11-28-volume-floor-design.md](../specs/2026-11-28-volume-floor-design.md).
Worktrees: `era-hub--wt-volume-floor` + `era-gaze--wt-volume-floor`
(`ERA_WT_SUFFIX=--wt-volume-floor`), branch `feat/volume-floor`.

## Tasks (test first, each)

- [x] T1 era-gaze tests: `tests/VolumeCapRegression.cs` gains the floor —
      `VolFloor.Effective` / `VolFloor.Decide` tables (below-floor raise, unmute,
      untouched middle, cap wins, floor with the cap Off, 0 = off, zero cap),
      `VolCapEngine.Wanted()`, missing key = 6, template = 6, clamp 0..100,
      `deviceMin` validation (−1, 101, 1.5, "6", null, true → rejected; absent →
      unchanged), minimum saved + read back in a fresh process, an old-style save
      leaves the floor alone, and a live CoreAudio leg (raise 2 % muted → 6 %
      unmuted, a later drop, unmute alone, 30 % untouched, cap 4 below floor 6,
      floor 0 inert; level and mute restored) that runs when the session has a
      speaker. `volume-cap-regression.ps1` gains `-RequireSpeaker`. Red against
      the 2.7 source (no `VolFloor`, no 4-argument overloads).
- [x] T2 era-hub tests: `tests/device-volume.test.mjs` (paint, save with
      `deviceMin`, validation before sending, unconfirmed minimum, cap-below-floor
      line, older engine → disabled field and cap-only saves, the shipped engine
      source's contract), `tests/settings-ui.test.mjs` (two browser cases),
      `tests/settings-navigation.test.mjs` (search "mute" → the minimum). Red 5/9.
- [x] T3 engine v2.8: `Cfg.VolMinLevel` (6), `LoadFile` + template, `VolFloor`,
      worker `Enforce` (poll reads mute; callback passes `bMuted`; `SetMute(false)`
      under `OurContext`), `Apply()` on `Wanted()`, `/volcap` `deviceMin` and
      `device.min`, header + README.
- [x] T4 Settings: "Minimum speaker volume (%)" input + hint, status line,
      cap-below-floor line, older-engine message, search entry, CSS width.
- [x] T5 Docs: this plan, the design, dev-flow "Per-device speaker limit".
- [x] T6 Verify: hub focused suites green (device-volume 9/9, settings-ui,
      settings-navigation). Engine compiled with a scratch Mono toolchain (no
      Windows csc here): the regression builds against 2.8 and fails to build
      against 2.7; its pure parts (defaults, decisions, request validation),
      persistence and the status reply pass under Mono; the real `/volcap`
      endpoint on a scratch port answers GET, POST with/without `deviceMin`
      and 400 for every bad `deviceMin` and for `deviceMin` alone.
- [x] T7 Full gate with `ERA_WT_SUFFIX`, detached + `gate-wait.sh`: 211 passed, 0 failed.
- [ ] T8 (overseer) Windows regression on the QA VM or a device's own csc,
      ideally with `-RequireSpeaker`; land era-gaze then era-hub; release.

## Retrospective

- The cap's worker already had everything the floor needed (both triggers,
  re-attach, the self-write context); the change was a pure decision function
  and a second condition for running. Keeping that decision pure made it
  testable on Linux under Mono, which no earlier engine change had.
- Mono from conda-forge, unpacked under the session scratch, compiles the real
  engine with WinForms and the JSON serializer, and runs `HttpListener`: the
  `/volcap` contract was exercised for real on this host. CoreAudio is the one
  thing it cannot stand in for; that leg stays Windows-only.
- `cd … && setsid nohup bash tools/era-gate.sh … & echo $!` backgrounds the
  whole `&&` chain, so `$!` is a wrapper subshell and `gate-wait.sh` says "not
  an era-gate"; run `cd` as its own statement (or read the child with
  `pgrep -P`) before recording the pid.
- Full gate: 211 passed, 0 failed (run 2026-11-28T19-56-24Z, hub tree bc8e529).
- Open: the live CoreAudio leg has not run anywhere yet (T8).
