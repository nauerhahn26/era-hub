import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Exercise Settings against the unified device endpoint contract.
function setup(reply, ok = true) {
  const elements = new Map();
  const $ = id => {
    if (!elements.has(id)) elements.set(id, {
      style: {}, value: '', textContent: '',
      classList: { toggle() {} }, setAttribute() {},
    });
    return elements.get(id);
  };
  const requests = [];
  const context = vm.createContext({ $, ENGINE: 'http://device', Number,
    toast() {},
    fetch: async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) });
      return { ok, json: async () => typeof reply === 'function' ? reply(requests.at(-1).body) : reply };
    },
  });
  const html = fs.readFileSync(new URL('../public/settings/index.html', import.meta.url), 'utf8');
  vm.runInContext(html.slice(html.indexOf('let deviceVolumeEnabled ='), html.indexOf('// ---- Pause eye-gaze')), context);
  return { $, context, requests };
}
const echo = body => ({ device: { enabled: body.deviceEnabled, cap: body.deviceCap } });

test('device cap increases above 45, decreases, and saves only to the local engine', async () => {
  const { $, context, requests } = setup(echo);
  context.volcapPaint({ device: { enabled: true, cap: 45 } });
  assert.equal($('deviceVolumeControls').style.display, 'block');
  assert.equal($('deviceVolumeCap').value, 45);
  for (const cap of [65, 25, 100, 0]) {
    $('deviceVolumeCap').valueAsNumber = cap;
    await $('deviceVolumeSave').onclick();
    assert.deepEqual(requests.at(-1), { url: 'http://device/volcap', body: { deviceEnabled: true, deviceCap: cap } });
    assert.match($('deviceVolumeStatus').textContent, new RegExp('On: maximum '+cap+'%'));
  }
});

test('Off persists, adjusting a disabled cap keeps it off, and On reuses the saved cap', async () => {
  const { $, context, requests } = setup(echo);
  context.volcapPaint({ device: { enabled: true, cap: 45 } });
  $('deviceVolumeCap').valueAsNumber = 45;
  await $('deviceVolumeOff').onclick();
  assert.match($('deviceVolumeStatus').textContent, /Off: no speaker limit/);
  $('deviceVolumeCap').valueAsNumber = 75;
  await $('deviceVolumeSave').onclick();
  assert.deepEqual(requests.at(-1).body, { deviceEnabled: false, deviceCap: 75 });
  // Reopen Settings: state comes from the device, never a shared preference.
  context.volcapPaint({ device: { enabled: false, cap: 75 } });
  await $('deviceVolumeOn').onclick();
  assert.deepEqual(requests.at(-1).body, { deviceEnabled: true, deviceCap: 75 });
});

test('invalid percentages and unsuccessful or unconfirmed saves never report success', async () => {
  for (const [reply, ok] of [[{}, false], [{ device: { enabled: true, cap: 45 } }, true]]) {
    const { $, requests } = setup(reply, ok);
    for (const cap of [NaN, -1, 101, 1.5]) {
      $('deviceVolumeCap').valueAsNumber = cap;
      await $('deviceVolumeOn').onclick();
    }
    assert.equal(requests.length, 0);
    $('deviceVolumeCap').valueAsNumber = 25;
    await $('deviceVolumeOn').onclick();
    assert.match($('deviceVolumeStatus').textContent, /Could not save/);
    assert.equal($('deviceVolumeSave').disabled, false);
    assert.equal($('deviceVolumeOff').disabled, false);
  }
});

test('old or unavailable engines cannot offer a misleading control', () => {
  const { $, context } = setup({});
  context.volcapPaint({ installed: true, running: true, cap: 45, integrated: { enabled: false, cap: 55 } });
  assert.equal($('deviceVolumeControls').style.display, 'none');
  assert.match($('deviceVolumeStatus').textContent, /Update or restart/);
  context.volcapPaint(null);
  assert.equal($('deviceVolumeControls').style.display, 'none');
});

// ---- Volume floor (2026-11-28): a per-device minimum beside the cap. She
// speaks only through the device and had silenced it without anyone noticing.
// The engine keeps master volume at or above the minimum (default 6, 0 = off)
// and turns mute off; Settings saves it with the cap through the same button.
const echoMin = body => ({ device: { enabled: body.deviceEnabled, cap: body.deviceCap,
  min: body.deviceMin ?? 6 } });

test('minimum is painted from the engine and saved with the cap by the same button', async () => {
  const { $, context, requests } = setup(echoMin);
  context.volcapPaint({ device: { enabled: true, cap: 45, min: 6 } });
  assert.equal($('deviceVolumeMin').value, 6);
  assert.equal($('deviceVolumeMin').disabled, false);
  assert.match($('deviceVolumeStatus').textContent, /On: maximum 45%, minimum 6%/);
  assert.equal($('deviceVolumeMinStatus').textContent, '');
  $('deviceVolumeCap').valueAsNumber = 45;
  for (const min of [10, 0, 100, 6]) {
    $('deviceVolumeMin').valueAsNumber = min;
    await $('deviceVolumeSave').onclick();
    assert.deepEqual(requests.at(-1), { url: 'http://device/volcap',
      body: { deviceEnabled: true, deviceCap: 45, deviceMin: min } });
  }
  $('deviceVolumeMin').valueAsNumber = 0;
  await $('deviceVolumeOff').onclick();
  assert.deepEqual(requests.at(-1).body, { deviceEnabled: false, deviceCap: 45, deviceMin: 0 });
  assert.match($('deviceVolumeStatus').textContent, /Off: no speaker limit\. Saved cap: 45%\. No minimum\./);
  context.volcapPaint({ device: { enabled: false, cap: 45, min: 6 } });
  assert.match($('deviceVolumeStatus').textContent, /Off: no speaker limit\. Saved cap: 45%\. Minimum 6%\./);
});

test('the minimum is checked before anything is sent and must be confirmed by the engine', async () => {
  const { $, context, requests } = setup({ device: { enabled: true, cap: 45, min: 6 } });
  context.volcapPaint({ device: { enabled: true, cap: 45, min: 6 } });
  $('deviceVolumeCap').valueAsNumber = 45;
  for (const min of [NaN, -1, 101, 2.5]) {
    $('deviceVolumeMin').valueAsNumber = min;
    await $('deviceVolumeSave').onclick();
  }
  assert.equal(requests.length, 0);
  assert.match($('deviceVolumeStatus').textContent, /whole percentage from 0 to 100/);
  $('deviceVolumeMin').valueAsNumber = 12;      // the engine answers with the old 6
  await $('deviceVolumeSave').onclick();
  assert.equal(requests.length, 1);
  assert.match($('deviceVolumeStatus').textContent, /Could not save/);
  assert.equal($('deviceVolumeMin').disabled, false);
});

test('a cap below the minimum is said plainly: the cap wins', () => {
  const { $, context } = setup({});
  context.volcapPaint({ device: { enabled: true, cap: 4, min: 6 } });
  assert.match($('deviceVolumeMinStatus').textContent, /cap is below the minimum.*stays at 4%/);
  context.volcapPaint({ device: { enabled: false, cap: 4, min: 6 } });
  assert.equal($('deviceVolumeMinStatus').textContent, '');
});

test('an engine without a minimum shows the control disabled and saves only the cap', async () => {
  const { $, context, requests } = setup(echo);
  context.volcapPaint({ device: { enabled: true, cap: 45 } });
  assert.equal($('deviceVolumeControls').style.display, 'block');
  assert.equal($('deviceVolumeMin').disabled, true);
  assert.match($('deviceVolumeMinStatus').textContent, /Update or restart ERAgaze on this device to set a minimum volume/);
  $('deviceVolumeCap').valueAsNumber = 50;
  $('deviceVolumeMin').valueAsNumber = 6;
  await $('deviceVolumeSave').onclick();
  assert.deepEqual(requests.at(-1).body, { deviceEnabled: true, deviceCap: 50 });
  assert.match($('deviceVolumeStatus').textContent, /On: maximum 50%\. Saved only on this device\./);
  assert.equal($('deviceVolumeMin').disabled, true, 'a save never re-enables an unsupported minimum');
});

// The Settings card and the engine it talks to ship together (the hub carries
// ERAgaze.cs as source). No C# compiler runs on the Linux gate, so this pins
// the engine side of the contract in the source the payload would ship:
// era-gaze/tests/volume-cap-regression.ps1 exercises it on Windows.
test('the shipped engine source carries the floor contract Settings relies on', () => {
  const hub = new URL('..', import.meta.url).pathname;
  const root = process.env.ERA_GAZE_SRC || `${hub}/../era-gaze${process.env.ERA_WT_SUFFIX || ''}`;
  const src = fs.readFileSync(`${root}/device/ERAgaze.cs`, 'utf8');
  assert.match(src, /public static int VolMinLevel = 6;/, 'default floor 6');
  assert.match(src, /VolMinLevel = Math\.Max\(0, Math\.Min\(100, I\(d, "VolMinLevel", VolMinLevel\)\)\)/, 'a missing key keeps 6');
  assert.match(src, /\\"VolMinLevel\\": 6,/, 'first-run template carries 6');
  assert.match(src, /Cfg\.VolCapEnabled \|\| Cfg\.VolMinLevel > 0/, 'the worker runs for the floor alone');
  assert.match(src, /"deviceMin"/, 'unified POST reads deviceMin');
  assert.match(src, /",\\"min\\":" \+ Cfg\.VolMinLevel/, 'reply carries device.min');
  assert.match(src, /SetMute\(false, ref VolCapEngine\.OurContext\)/, 'the floor unmutes with the self-write guard');
  assert.match(src, /\\"version\\":\\"2\.8\\"/, 'engine version 2.8');
});
