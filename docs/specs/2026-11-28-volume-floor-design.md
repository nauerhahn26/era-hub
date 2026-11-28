# Volume floor — design (2026-11-28)

She speaks only through the device, and she has silenced it without anyone
noticing ("no one knows she's saying something"). The maintainer is taking the
Mute button off her communication board and wants "a volume minimum ... part of
our settings, which I think should be set at 6 ... something we test and
publish and release ... shouldn't be specific to [one device]".

Amends the per-device speaker limit (`docs/plans/2026-10-18-volume-control-release.md`,
dev-flow "Per-device speaker limit") and the 8/14 ruling the engine's volume
code was written under ("muting / going quieter is always allowed"): with a
floor in force, quieter stops at the floor and mute is turned back off.

## What already exists

The gaze engine (era-gaze `device/ERAgaze.cs`) owns the per-device cap:
`VolCapWorker` binds the default render endpoint, listens to the CoreAudio
change callback and polls every 3 s, re-attaches when the default endpoint
changes, and ignores its own writes through `VolCapEngine.OurContext`.
`VolCapEngine.Apply()` reconciles the worker with `Cfg` at startup, on every
config hot-reload and after a `/volcap` POST. Settings talks to the engine
directly (no hub route): `GET /volcap` → `device:{enabled,cap}`, `POST /volcap
{deviceEnabled, deviceCap}`. The hub ships the engine as source and recompiles
it on the device when the source hash changes, so an engine change reaches
every device with the hub update.

## The floor

1. **Setting.** `VolMinLevel` in `ERAgaze.json`: whole percent 0–100, default
   **6**, 0 = off. A config with no such key behaves as 6, so every device has
   the floor after the update without anyone opening Settings. The first-run
   template writes `"VolMinLevel": 6`.
2. **Independent of the cap's On/Off.** The worker runs while the cap is on
   *or* the floor is above 0 (`VolCapEngine.Wanted()`); with the cap off and
   the floor 0 it releases the endpoint as before.
3. **Enforcement** (`VolFloor.Decide`, pure): below the floor → raised to the
   floor, never higher; muted with a floor in force → unmuted. Between floor and
   cap nothing is touched. The same two triggers as the cap (change callback +
   3 s poll), the same self-write context, the same endpoint re-attach. The
   0.004 slack the cap always had applies on both sides, so rounding noise at a
   target is left alone.
4. **The cap wins.** With the cap on and below the floor, the floor in force is
   the cap (`VolFloor.Effective = min(floor, cap)`); a disabled cap never lowers
   the floor. A cap of 0 leaves no floor, and so no unmute.

## The contract

`POST /volcap` (unified body; older fields `on`, `integratedEnabled`,
`integratedCap` unchanged):

```
{"deviceEnabled": true, "deviceCap": 45, "deviceMin": 6}
```

`deviceMin` is optional; present it must be a JSON integer 0–100, anything else
(−1, 101, 1.5, "6", null, true) is a 400, as `deviceCap` always was. A POST
without it leaves the saved floor unchanged, so an older Settings page keeps
working. `deviceMin` alone (without `deviceEnabled` + `deviceCap`) is a 400.

Reply (GET and POST), additive only:

```
{"installed":false,"running":false,"cap":null,
 "device":{"enabled":true,"cap":45,"min":6},
 "integrated":{"enabled":true,"cap":45,"current":31}}
```

`min` is the saved floor, not the floor in force. Engine version 2.8.

## Settings

The device volume card becomes "Volume cap and minimum for this device": a
"Minimum speaker volume (%)" input under the cap (default shown 6), one hint
line (keeps the device from being turned all the way down, so her voice is
always heard; also turns mute off; 0 = no minimum; works with the cap on or
off), saved by the same Save / On / Off buttons and checked against the
engine's reply before success is said. The status line says the minimum
("On: maximum 45%, minimum 6%." / "Off: no speaker limit. Saved cap: 45%.
Minimum 6%."); a cap below the minimum is said plainly ("the speaker stays at
4%"). An engine whose reply has no `min` predates the floor: the input is shown
disabled with "Update or restart ERAgaze on this device to set a minimum
volume.", and saves carry the cap alone. Search finds it under mute, quiet,
silent, minimum, floor.

## Not in this design

A shared (Drive) floor, a floor per app, a hub-side route, any change to the
Music volume cap, removing the Mute button from her board (the maintainer does
that in the board editor), the legacy `volcap.exe` watchdog.
