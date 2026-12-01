# pi-chat-timing

A Pi 1.6.1 extension that shows local-time timestamps in the interactive transcript and an elapsed time when an agent run settles. It does not change the footer, prompts, model context, or network requests.

Install after reviewing the package:

```sh
pi install npm:@puh00/pi-chat-timing
```

For a local checkout, try `pi -e ./` without installing it. Run the tests with `npm test`.

## Timing and limits

Live user and assistant messages get a transcript-only timestamp row at message start. On replay, the extension hides those rows and uses Pi's stored entry timestamp in the message instead. Messages from older sessions also get replay timestamps when Pi supplies entry metadata. These timestamps can differ slightly from live timestamps: Pi records the entry after the message finishes. Images without text, tool-only assistant messages, hidden thinking and other non-chat entries may not have a replay timestamp. Each separate assistant text block can receive a timestamp on replay.

Elapsed time uses a monotonic clock from the first `agent_start` until `agent_settled`, including tool execution, retries and queued continuations. It does not include work before `agent_start`. Queued steering and follow-up messages within the same busy period share one duration, not a separate duration per prompt. An interrupted run is labeled `Interrupted`; elapsed time ends when Pi settles, not necessarily when Escape was pressed. An abrupt process exit or reload before settlement leaves no duration. Sessions created without the extension have no recorded duration.

The extension stores transcript-only custom entries for live timestamp rows and completed durations. They do not enter model context. Timestamp rows are hidden on normal replay, tree navigation and compaction; durations remain visible. Timestamps and durations are displayed only in the interactive TUI, not RPC, JSON, print mode or HTML exports. Other extensions can affect event order and rendering.
