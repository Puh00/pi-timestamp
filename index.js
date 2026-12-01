const STAMP = "pi-chat-timing.stamp";
const DURATION = "pi-chat-timing.duration";

function clock(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleTimeString() : undefined;
}

function line(text, theme) {
  return {
    render(width) { return width > 0 && text ? [theme.fg("dim", text.slice(0, width))] : []; },
    invalidate() {},
  };
}

export default function (pi) {
  let start;

  pi.on("session_tree", () => { start = undefined; });
  pi.on("agent_start", () => { start ??= performance.now(); });
  pi.on("message_start", (event, ctx) => {
    if (ctx.mode !== "tui" || !["user", "assistant"].includes(event.message.role)) return;
    const time = clock(event.message.timestamp);
    if (time) pi.appendEntry(STAMP, { role: event.message.role, time });
  });
  pi.on("agent_settled", (event, ctx) => {
    if (start === undefined) return;
    const seconds = Math.max(0, performance.now() - start) / 1000;
    start = undefined;
    if (ctx.mode === "tui") pi.appendEntry(DURATION, { seconds, aborted: event.aborted });
  });

  pi.registerEntryRenderer(STAMP, (entry, _options, theme) => {
    const { role, time } = entry.data ?? {};
    if ((role !== "user" && role !== "assistant") || typeof time !== "string" ||
        time.length > 40 || !/^[\p{L}\p{N}: .\u00a0\u202f]+$/u.test(time)) return line("", theme);
    return line(`${role === "assistant" ? "agent" : role} · ${time}`, theme);
  });
  pi.registerEntryRenderer(DURATION, (entry, _options, theme) => {
    const { seconds, aborted } = entry.data ?? {};
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0 ||
        seconds > 1e9 || typeof aborted !== "boolean") return line("", theme);
    return line(`${aborted ? "Interrupted" : "Finished"} · ${seconds.toFixed(1)}s`, theme);
  });
}
