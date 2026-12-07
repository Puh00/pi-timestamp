import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const STAMP = "pi-chat-timing.stamp";
const DURATION = "pi-chat-timing.duration";

const clockOptions = ["12", "24"];
const dateOptions = ["on", "off"];

function complete(options, prefix) {
  const matches = options.filter(value => value.startsWith(prefix));
  return matches.length ? matches.map(value => ({ value, label: value })) : null;
}

function preferencePath(name) {
  let dir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  if (dir === "~") dir = homedir();
  else if (dir.startsWith("~/") || (process.platform === "win32" && dir.startsWith("~\\"))) dir = join(homedir(), dir.slice(2));
  else if (dir.startsWith("file://")) dir = fileURLToPath(dir);
  return join(dir, `pi-timestamp-${name}.txt`);
}

function readPreference(name, values, fallback) {
  try {
    const saved = readFileSync(preferencePath(name), "utf8").trim();
    if (values.includes(saved)) return saved;
  } catch {}
  return fallback;
}

function effectiveClock() {
  return readPreference("clock", clockOptions, process.env.PI_TIMESTAMP_CLOCK === "12" ? "12" : "24");
}

function effectiveDate() {
  return readPreference("date", dateOptions, "off");
}

function savePreference(name, value) {
  const path = preferencePath(name);
  const temp = `${path}.${randomUUID()}.tmp`;
  mkdirSync(dirname(path), { recursive: true });
  try {
    writeFileSync(temp, `${value}\n`, { flag: "wx", mode: 0o600 });
    renameSync(temp, path);
  } finally {
    try { unlinkSync(temp); } catch {}
  }
}

function clock(value, format, showDate) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return;
  const pad = (n) => String(n).padStart(2, "0");
  const day = `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const hour = date.getHours();
  const twelveHour = format === "12";
  const time = `${pad(twelveHour ? hour % 12 || 12 : hour)}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return `${showDate ? `${day} ` : ""}${time}${twelveHour ? (hour < 12 ? " AM" : " PM") : ""}`;
}

function line(text, theme) {
  return {
    render(width) { return width > 0 && text ? [theme.fg("dim", text.slice(0, width))] : []; },
    invalidate() {},
  };
}

export default function (pi) {
  let start;

  pi.registerCommand("timestamp-clock", {
    description: "Show or set the timestamp clock (12 or 24)",
    getArgumentCompletions: prefix => complete(clockOptions, prefix),
    handler: async (args, ctx) => {
      const value = args.trim();
      const notify = (message, level) => { if (ctx.hasUI) ctx.ui.notify(message, level); };
      if (!value) {
        notify(`Timestamp clock: ${effectiveClock()}-hour. Usage: /timestamp-clock 12|24`, "info");
      } else if (!clockOptions.includes(value)) {
        notify("Usage: /timestamp-clock 12|24", "warning");
      } else {
        try {
          savePreference("clock", value);
          notify(`Timestamp clock set to ${value}-hour.`, "info");
        } catch (error) {
          notify(`Could not save timestamp clock: ${error.message}`, "error");
        }
      }
    },
  });

  pi.registerCommand("timestamp-date", {
    description: "Show or set the timestamp date (on or off)",
    getArgumentCompletions: prefix => complete(dateOptions, prefix),
    handler: async (args, ctx) => {
      const value = args.trim();
      const notify = (message, level) => { if (ctx.hasUI) ctx.ui.notify(message, level); };
      if (!value) {
        notify(`Timestamp date: ${effectiveDate()}. Usage: /timestamp-date on|off`, "info");
      } else if (!dateOptions.includes(value)) {
        notify("Usage: /timestamp-date on|off", "warning");
      } else {
        try {
          savePreference("date", value);
          notify(`Timestamp date set to ${value}.`, "info");
        } catch (error) {
          notify(`Could not save timestamp date: ${error.message}`, "error");
        }
      }
    },
  });

  pi.on("session_tree", () => { start = undefined; });
  pi.on("agent_start", () => { start ??= performance.now(); });
  pi.on("message_start", (event, ctx) => {
    if (ctx.mode !== "tui" || !["user", "assistant"].includes(event.message.role)) return;
    const time = clock(event.message.timestamp, effectiveClock(), effectiveDate() === "on");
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
        time.length > 40 || !/^[\p{L}\p{N}: .\u00a0\u202f-]+$/u.test(time)) return line("", theme);
    return line(`${role === "assistant" ? "agent" : role} · ${time}`, theme);
  });
  pi.registerEntryRenderer(DURATION, (entry, _options, theme) => {
    const { seconds, aborted } = entry.data ?? {};
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0 ||
        seconds > 1e9 || typeof aborted !== "boolean") return line("", theme);
    return line(`${aborted ? "Interrupted" : "Finished"} · ${seconds.toFixed(1)}s`, theme);
  });
}
