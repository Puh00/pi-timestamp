# pi-timestamp

[![npm version](https://img.shields.io/npm/v/%40puh00%2Fpi-timestamp)](https://www.npmjs.com/package/@puh00/pi-timestamp)

A Pi 1.6.1 extension that shows local-time timestamps in the interactive transcript and an elapsed time when an agent run settles. It does not change the footer, prompts, model context, or network requests.

![Pi transcript showing user and agent timestamps and a finished duration](https://raw.githubusercontent.com/Puh00/pi-timestamp/main/docs/screenshot.png)

## Install

Install from npm with `pi install npm:@puh00/pi-timestamp`, or from GitHub with `pi install git:github.com/Puh00/pi-timestamp`.

From this checkout, try `pi -e "$PWD"` without installing it. Run the tests with `npm test`.

## Timing and limits

User and assistant messages get a transcript-only timestamp row at message start. New rows default to time only in 24-hour format, for example `agent · 17:04:09`. Use `/timestamp-clock 12` for `agent · 05:04:09 PM`, or `/timestamp-clock 24` to switch back. Use `/timestamp-date on` to add the local date, for example `agent · 2026-03-08 17:04:09` with a 24-hour clock. `/timestamp-date off` removes the date. Type a space after either command to see its options. Start typing an option to narrow the suggestions. Running either command without arguments reports its current setting.

The commands save their choices independently in the extension-owned plain text files `~/.pi/agent/pi-timestamp-clock.txt` and `~/.pi/agent/pi-timestamp-date.txt`. When set, `PI_CODING_AGENT_DIR` replaces `~/.pi/agent` for both files. A valid saved clock choice takes precedence over `PI_TIMESTAMP_CLOCK=12`; otherwise the default is 24-hour time. The date defaults to off. Invalid or unreadable files fall back to the environment or default. A failed save reports an error and does not change the active choice. Changes apply to new rows, not recorded rows. Replay preserves the recorded format. The extension does not backfill timestamps for messages recorded before it was active. Timestamp rows are separate from message content, including for image-only and tool-only messages.

Elapsed time uses a monotonic clock from the first `agent_start` until `agent_settled`, including tool execution, retries and queued continuations. It does not include work before `agent_start`. Queued steering and follow-up messages within the same busy period share one duration, not a separate duration per prompt. An interrupted run is labeled `Interrupted`; elapsed time ends when Pi settles, not necessarily when Escape was pressed. An abrupt process exit or reload before settlement leaves no duration. Sessions created without the extension have no recorded duration.

The extension stores transcript-only custom entries for timestamp rows and completed durations. They do not enter model context. The rows remain visible on replay when Pi retains those entries in the displayed branch. Timestamps and durations are displayed only in the interactive TUI, not RPC, JSON, print mode or HTML exports. Other extensions can affect event order and rendering.
