import { test } from "node:test";
import assert from "node:assert/strict";
import extension from "./index.js";

function setup() {
  const handlers = {}, renderers = {}, entries = [];
  const ctx = { mode: "tui", sessionManager: { getBranch: () => entries } };
  const pi = {
    on(name, fn) { handlers[name] = fn; },
    appendEntry(customType, data) { entries.push({ type: "custom", id: String(entries.length), customType, data }); },
    registerEntryRenderer(name, fn) { renderers[name] = fn; },
  };
  extension(pi);
  return { handlers, renderers, entries, ctx };
}
const theme = { fg: (_color, text) => text };
const show = (renderers, entry, width = 80) => renderers[entry.customType](entry, {}, theme).render(width);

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
