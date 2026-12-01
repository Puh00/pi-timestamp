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
  let replayed = new Set();
  let start;

  function rememberReplay(_event, ctx) {
    replayed = new Set(ctx.sessionManager.getBranch()
      .filter((entry) => entry.type === "custom" && entry.customType === STAMP)
      .map((entry) => entry.id));
  }

  pi.on("session_start", rememberReplay);
  pi.on("session_tree", (event, ctx) => { start = undefined; rememberReplay(event, ctx); });
  pi.on("session_compact", rememberReplay);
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
    if (replayed.has(entry.id)) return line("", theme);
    return line(`${entry.data.role} · ${entry.data.time}`, theme);
  });
  pi.registerEntryRenderer(DURATION, (entry, _options, theme) =>
    line(`${entry.data.aborted ? "Interrupted" : "Finished"} · ${entry.data.seconds.toFixed(1)}s`, theme));

  pi.registerMarkdownTransformer((markdown, context) => {
    if (!context.messageId || !context.timestamp) return markdown;
    const time = clock(context.timestamp);
    return time ? `*${context.messageType} · ${time}*\n\n${markdown}` : markdown;
  }, { messageTypes: ["user", "assistant"] });
}
