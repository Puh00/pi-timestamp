import { test, after } from "node:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import extension from "./index.js";

const root = mkdtempSync(join(tmpdir(), "pi-timestamp-test-"));
const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
process.env.PI_CODING_AGENT_DIR = join(root, "agent");
after(() => {
  if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  rmSync(root, { recursive: true, force: true });
});

function setup() {
  const handlers = {}, renderers = {}, commands = {}, completions = {}, entries = [], notifications = [];
  const ctx = { mode: "tui", hasUI: true, ui: { notify: (message, level) => notifications.push({ message, level }) }, sessionManager: { getBranch: () => entries } };
  const pi = {
    on(name, fn) { handlers[name] = fn; },
    registerCommand(name, command) {
      commands[name] = command.handler;
      completions[name] = command.getArgumentCompletions;
    },
    appendEntry(customType, data) { entries.push({ type: "custom", id: String(entries.length), customType, data }); },
    registerEntryRenderer(name, fn) { renderers[name] = fn; },
  };
  extension(pi);
  return { handlers, renderers, commands, completions, entries, notifications, ctx };
}
const theme = { fg: (_color, text) => text };
const show = (renderers, entry, width = 80) => renderers[entry.customType](entry, {}, theme).render(width);

test("timestamp commands complete only matching options", () => {
  const { completions } = setup();
  for (const [command, options, prefix, expected] of [
    ["timestamp-date", ["on", "off"], "of", "off"],
    ["timestamp-clock", ["12", "24"], "2", "24"],
  ]) {
    const complete = completions[command];
    assert.deepEqual(complete(""), options.map(value => ({ value, label: value })));
    assert.deepEqual(complete(prefix), [{ value: expected, label: expected }]);
    assert.equal(complete("x"), null);
  }
});

test("stamps default to time-only and 24-hour time", () => {
  const previous = process.env.PI_TIMESTAMP_CLOCK;
  try {
    const s = setup();
    const stamp = (hour) => {
      const timestamp = new Date(2026, 2, 8, hour, 4, 9).getTime();
      s.handlers.message_start({ message: { role: "user", timestamp } }, s.ctx);
      return show(s.renderers, s.entries.at(-1))[0];
    };
    delete process.env.PI_TIMESTAMP_CLOCK;
    assert.equal(stamp(0), "user · 00:04:09");
    assert.equal(stamp(17), "user · 17:04:09");
    process.env.PI_TIMESTAMP_CLOCK = "12";
    assert.equal(stamp(0), "user · 12:04:09 AM");
    assert.equal(stamp(12), "user · 12:04:09 PM");
    assert.equal(stamp(17), "user · 05:04:09 PM");
    assert.equal(show(s.renderers, s.entries[0])[0], "user · 00:04:09");
    assert.deepEqual(show(s.renderers, { ...s.entries[0], data: { role: "user", time: "5:04:09 PM" } }), ["user · 5:04:09 PM"]);
  } finally {
    if (previous === undefined) delete process.env.PI_TIMESTAMP_CLOCK;
    else process.env.PI_TIMESTAMP_CLOCK = previous;
  }
});

test("clock command persists across instances, overrides the environment, and leaves replay unchanged", async () => {
  const previous = process.env.PI_TIMESTAMP_CLOCK;
  const path = join(process.env.PI_CODING_AGENT_DIR, "pi-timestamp-clock.txt");
  try {
    process.env.PI_TIMESTAMP_CLOCK = "24";
    const s = setup();
    const stamp = () => {
      s.handlers.message_start({ message: { role: "user", timestamp: new Date(2026, 2, 8, 17, 4, 9).getTime() } }, s.ctx);
      return show(s.renderers, s.entries.at(-1))[0];
    };
    assert.match(stamp(), /17:04:09$/);
    await s.commands["timestamp-clock"]("12", s.ctx);
    assert.equal(readFileSync(path, "utf8"), "12\n");
    assert.match(stamp(), /05:04:09 PM$/);
    const next = setup();
    await next.commands["timestamp-clock"]("", next.ctx);
    assert.match(next.notifications.at(-1).message, /12-hour.*\/timestamp-clock 12\|24/);
    next.handlers.message_start({ message: { role: "assistant", timestamp: new Date(2026, 2, 8, 17, 4, 9).getTime() } }, next.ctx);
    assert.match(show(next.renderers, next.entries[0])[0], /05:04:09 PM$/);
    process.env.PI_TIMESTAMP_CLOCK = "12";
    await next.commands["timestamp-clock"](" 24 ", next.ctx);
    assert.match(stamp(), /17:04:09$/);
    assert.match(show(next.renderers, s.entries[1])[0], /05:04:09 PM$/);
    assert.match(show(next.renderers, s.entries[0])[0], /17:04:09$/);
  } finally {
    rmSync(path, { force: true });
    if (previous === undefined) delete process.env.PI_TIMESTAMP_CLOCK;
    else process.env.PI_TIMESTAMP_CLOCK = previous;
  }
});

test("date preference persists independently of clock and leaves replay unchanged", async () => {
  const previous = process.env.PI_TIMESTAMP_CLOCK;
  const dir = process.env.PI_CODING_AGENT_DIR;
  const datePath = join(dir, "pi-timestamp-date.txt");
  const clockPath = join(dir, "pi-timestamp-clock.txt");
  try {
    delete process.env.PI_TIMESTAMP_CLOCK;
    const s = setup();
    const stamp = (instance) => {
      instance.handlers.message_start({ message: { role: "user", timestamp: new Date(2026, 2, 8, 17, 4, 9).getTime() } }, instance.ctx);
      return show(instance.renderers, instance.entries.at(-1))[0];
    };
    await s.commands["timestamp-date"]("", s.ctx);
    assert.match(s.notifications.at(-1).message, /date: off.*\/timestamp-date on\|off/);
    assert.equal(stamp(s), "user · 17:04:09");
    await s.commands["timestamp-date"]("on", s.ctx);
    assert.equal(readFileSync(datePath, "utf8"), "on\n");
    assert.equal(stamp(s), "user · 2026-03-08 17:04:09");
    await s.commands["timestamp-clock"]("12", s.ctx);
    assert.equal(stamp(s), "user · 2026-03-08 05:04:09 PM");
    const next = setup();
    await next.commands["timestamp-date"]("", next.ctx);
    assert.match(next.notifications.at(-1).message, /date: on/);
    assert.equal(stamp(next), "user · 2026-03-08 05:04:09 PM");
    await next.commands["timestamp-date"]("off", next.ctx);
    assert.equal(stamp(next), "user · 05:04:09 PM");
    assert.equal(readFileSync(clockPath, "utf8"), "12\n");
    assert.equal(show(next.renderers, s.entries[0])[0], "user · 17:04:09");
    assert.equal(show(next.renderers, s.entries[2])[0], "user · 2026-03-08 05:04:09 PM");
  } finally {
    rmSync(datePath, { recursive: true, force: true });
    rmSync(clockPath, { recursive: true, force: true });
    if (previous === undefined) delete process.env.PI_TIMESTAMP_CLOCK;
    else process.env.PI_TIMESTAMP_CLOCK = previous;
  }
});

test("date command rejects invalid input and handles invalid files and save errors", async () => {
  const path = join(process.env.PI_CODING_AGENT_DIR, "pi-timestamp-date.txt");
  try {
    mkdirSync(process.env.PI_CODING_AGENT_DIR, { recursive: true });
    writeFileSync(path, "invalid\n");
    const s = setup();
    await s.commands["timestamp-date"]("", s.ctx);
    assert.match(s.notifications.at(-1).message, /date: off/);
    await s.commands["timestamp-date"]("on extra", s.ctx);
    assert.equal(s.notifications.at(-1).level, "warning");
    assert.equal(readFileSync(path, "utf8"), "invalid\n");
    rmSync(path);
    mkdirSync(path);
    await s.commands["timestamp-date"]("on", s.ctx);
    assert.equal(s.notifications.at(-1).level, "error");
    await s.commands["timestamp-date"]("", s.ctx);
    assert.match(s.notifications.at(-1).message, /date: off/);
  } finally {
    rmSync(path, { recursive: true, force: true });
  }
});

test("invalid arguments, invalid files, and save errors do not change the effective clock", async () => {
  const previous = process.env.PI_TIMESTAMP_CLOCK;
  const dir = process.env.PI_CODING_AGENT_DIR;
  const path = join(dir, "pi-timestamp-clock.txt");
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, "nonsense\n");
    process.env.PI_TIMESTAMP_CLOCK = "12";
    const s = setup();
    await s.commands["timestamp-clock"]("", s.ctx);
    assert.match(s.notifications.at(-1).message, /12-hour/);
    await s.commands["timestamp-clock"]("12 extra", s.ctx);
    assert.equal(s.notifications.at(-1).level, "warning");
    assert.equal(readFileSync(path, "utf8"), "nonsense\n");
    process.env.PI_TIMESTAMP_CLOCK = "bad";
    await s.commands["timestamp-clock"]("", s.ctx);
    assert.match(s.notifications.at(-1).message, /24-hour/);
    rmSync(path);
    mkdirSync(path);
    await s.commands["timestamp-clock"]("12", s.ctx);
    assert.equal(s.notifications.at(-1).level, "error");
    await s.commands["timestamp-clock"]("", s.ctx);
    assert.match(s.notifications.at(-1).message, /24-hour/);
  } finally {
    rmSync(path, { recursive: true, force: true });
    if (previous === undefined) delete process.env.PI_TIMESTAMP_CLOCK;
    else process.env.PI_TIMESTAMP_CLOCK = previous;
  }
});

test("duplicate live messages get independent stamps preserved on replay", () => {
  const s = setup();
  for (const role of ["user", "user", "assistant"]) {
    s.handlers.message_start({ message: { role, timestamp: 1000, content: "same" } }, s.ctx);
  }
  assert.equal(s.entries.length, 3);
  assert.match(show(s.renderers, s.entries[0])[0], /^user · /);
  assert.match(show(s.renderers, s.entries[2])[0], /^agent · /);
  const live = show(s.renderers, s.entries[0]);
  const replay = setup();
  assert.deepEqual(show(replay.renderers, s.entries[0]), live);
});

test("malformed imported entries do not emit terminal control sequences or throw", () => {
  const s = setup();
  const stamp = "pi-chat-timing.stamp", duration = "pi-chat-timing.duration";
  for (const data of [undefined, {}, { role: "user", time: "12:34\u001b[31m" }, { role: "user\n", time: "12:34" }, { role: "user", time: "x".repeat(41) }]) {
    assert.deepEqual(show(s.renderers, { customType: stamp, data }), []);
  }
  for (const data of [undefined, {}, { seconds: Infinity, aborted: false }, { seconds: -1, aborted: false }, { seconds: 1, aborted: "yes" }]) {
    assert.deepEqual(show(s.renderers, { customType: duration, data }), []);
  }
});

test("run duration spans repeated agent starts and tools, and abort is marked", async () => {
  const s = setup();
  s.handlers.agent_start();
  await new Promise((resolve) => setTimeout(resolve, 20));
  s.handlers.message_start({ message: { role: "toolResult", timestamp: Date.now() } }, s.ctx);
  s.handlers.agent_start();
  s.handlers.agent_settled({ aborted: true }, s.ctx);
  assert.equal(s.entries.length, 1);
  assert.ok(s.entries[0].data.seconds >= 0.015);
  assert.match(show(s.renderers, s.entries[0])[0], /^Interrupted/);
  assert.equal(show(s.renderers, s.entries[0], 4)[0], "Inte");
  s.handlers.agent_settled({ aborted: false }, s.ctx);
  assert.equal(s.entries.length, 1);
});

test("non-TUI and branch changes do not leave stale timing", () => {
  const s = setup();
  s.ctx.mode = "rpc";
  s.handlers.message_start({ message: { role: "user", timestamp: 1 } }, s.ctx);
  s.handlers.agent_start();
  s.handlers.agent_settled({ aborted: false }, s.ctx);
  assert.equal(s.entries.length, 0);
  s.ctx.mode = "tui";
  s.handlers.agent_start();
  s.handlers.session_tree({}, s.ctx);
  s.handlers.agent_settled({ aborted: false }, s.ctx);
  assert.equal(s.entries.length, 0);
});
