# prompt-logger plugin for GitHub Copilot CLI

A standalone demo of a [`userPromptSubmitted` hook][hooks-docs] that
records submitted user prompts separately from harness-added model context.
It is independent of the `guardrails` plugin; either or both can be loaded.

[hooks-docs]: https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/use-hooks

## Requirements and installation

Node.js 18 or later must be available as `node` on PATH. This plugin uses
only Node's built-in modules; no package installation is needed. Having
Copilot CLI installed does not necessarily mean a separate `node`
executable is available.

From the repository root, try the plugin for one session:

```powershell
copilot --plugin-dir .\plugins\prompt-logger
```

Or install a cached copy:

```powershell
copilot plugin install .\plugins\prompt-logger
copilot plugin list
```

On Linux/macOS, use `./plugins/prompt-logger` instead. Reinstall after
editing an installed copy. Direct local installs are supported by the
current CLI but deprecated in favor of marketplace installs; `--plugin-dir`
is the development option.

Use `/env` to confirm that the hook is loaded. To remove an installed copy:

```powershell
copilot plugin uninstall prompt-logger
```

## What the hook captures

When a user submits a prompt, Copilot invokes the hook with a JSON object
on standard input, for example:

```json
{
  "sessionId": "demo-session",
  "timestamp": 1704614600000,
  "cwd": "C:\\src\\my-project",
  "prompt": "Explain this project.\nFocus on the entry point."
}
```

`hooks.json` registers only `userPromptSubmitted`. Its Bash and PowerShell
commands invoke the same `scripts/log-prompt.cjs` script. They locate the
script using `COPILOT_PLUGIN_ROOT`, supplied by Copilot, rather than assuming
that the hook runs inside the plugin installation directory.

The script validates the payload and appends one UTF-8 JSON object per line:

```json
{"event":"userPromptSubmitted","sessionId":"demo-session","timestamp":1704614600000,"cwd":"C:\\src\\my-project","prompt":"Explain this project.\nFocus on the entry point."}
```

The `prompt` string is preserved without trimming or rewriting. JSON escaping
keeps multiline prompts on a single physical log line; parsing the JSON
restores the original string. The session ID, original timestamp, and
working directory help correlate submissions with other session records.
Other payload fields are deliberately not copied.

This records **the prompt supplied by the submission hook**, not a keyboard
event stream and not the entire LLM request. It does not collect the system
prompt, assembled conversation history, model responses, or tool executions.
Text the user includes in their prompt is still logged, regardless of what
that text describes.

This plugin does not register `userPromptTransformed`, which runs after a
prompt has been transformed into its model-facing form. It also does not
enable OpenTelemetry or require content-capture environment variables.
Use model-input telemetry separately when you want to compare submitted
requests with the context sent to the model.

On success the script writes nothing to stdout and exits zero: it does not
return `additionalContext` or otherwise change the prompt. Invalid input
and filesystem failures produce a diagnostic on stderr and a nonzero exit
code, not a successful-looking empty log entry. This is a logging demo,
not an enforcement hook that guarantees a prompt cannot proceed if logging
fails.

## Comparing the hook log with OpenTelemetry (OTel)

The hook log answers **"What request did the user submit?"** Model-input
content captured by OTel answers **"What input did the model receive?"**
Those are different boundaries: the harness can add context to a submitted
request before sending it to the model.

| What is recorded | This plugin | OTel |
| --- | --- | --- |
| Submitted prompt | The `prompt` supplied to `userPromptSubmitted`, preserved as received. | Model-input capture can contain the submitted text together with harness-added context. |
| Harness-added context | Not collected separately or reconstructed by this plugin. | With content capture enabled, model-facing input can include system instructions and contextual reminders. |
| Metadata | Submission `sessionId`, `timestamp`, and `cwd`, plus the event name. | Traces and metrics include model names, token counts, durations, costs, and errors. |
| Responses and tool activity | Not collected. | Available according to the enabled content-capture classes; metadata is exported without content capture. |
| Output | Local JSONL file; no OTel configuration required. | Configured OTel exporter; prompt content is off by default. |

### Example: the same request at two boundaries

For this submitted request, the hook log's `prompt` field would contain:

```json
{
  "prompt": "Besides settings OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT to true, is anything else needed to capture Copilot requests in telemetry?"
}
```

Only the `prompt` field is shown above; the actual log entry also includes
the event name and submission metadata.

Here is the supplied OTel model-input content example, with its literal
`\n` escapes retained (this is a content excerpt, not a complete OTel record):

```text
<current_datetime>2026-12-10T09:42:14.675-05:00</current_datetime>\n\n<tools_changed_notice>\nThe model has been switched from gpt-6-luna to gpt-6.2-sol.\n</tools_changed_notice>\n\nBesides settings OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT to true, is anything else needed to capture Copilot requests in telemetry?\n\n<system_reminder>\n<lsp_servers>\nLSP language servers tracked this session (used by the `lsp` code-intelligence tool):\n- lsp-typescript (server: typescript) — ready\n- lsp-csharp (server: csharp) — ready\n\nEach server's id above is also a `read_agent` agent id. Call `read_agent` with that id (e.g. `read_agent lsp-typescript`, optionally with `wait: true`) to read the server's log — startup progress, forwarded server messages, and any errors. If an `lsp` tool operation fails, returns empty results, or is slow, check the corresponding server here first: a server that is still initializing or has `failed` status explains the failure, and its log usually contains the underlying cause.\n</lsp_servers>\n</system_reminder>
```

In this example, the question is the user-submitted text. The
`current_datetime`, `tools_changed_notice`, and `system_reminder` blocks
are harness-added context, not additional user requests. The datetime
block is also distinct from the hook event's `timestamp` metadata.
These blocks illustrate context added around a request; they are not the
entire system prompt, and their presence and format can vary.

Keep the hook's submission record alongside model-input telemetry when you
need both views. Do not recover the user request by stripping XML-like tags
from OTel content: the wrapper format can change, and a user can intentionally
submit text containing those same tags. This plugin does not filter such text;
it records whatever the submission hook supplies as `prompt`.

## Log location

By default, the log is `.copilot/user-prompts.jsonl` **under the `cwd` in the
hook payload**, not in the cached plugin. Parent directories are created
automatically, and successive submissions append to the file.

To select another location, set an absolute filename before starting Copilot:

```powershell
$env:COPILOT_PROMPT_LOG_FILE = Join-Path $env:TEMP 'copilot-prompts.jsonl'
copilot --plugin-dir .\plugins\prompt-logger
```

On Linux/macOS:

```bash
export COPILOT_PROMPT_LOG_FILE="$HOME/copilot-prompts.jsonl"
copilot --plugin-dir ./plugins/prompt-logger
```

Inspect the default log from the session's working directory:

```powershell
Get-Content .\.copilot\user-prompts.jsonl |
    ForEach-Object { $_ | ConvertFrom-Json } |
    Select-Object timestamp, sessionId, prompt
```

Prompts may contain sensitive text. This is a plaintext, append-only demo
with no redaction, rotation, or retention policy; delete the log when it is
no longer needed. Newly created directories/files request owner-only
permissions on Unix; Windows uses inherited filesystem permissions.
This repository ignores the default log filename. If using the plugin in
another repository, add `.copilot/user-prompts.jsonl` to that repository's
ignore rules, or use an override outside the checkout.

## Tests

From the repository root:

```powershell
node --test .\plugins\prompt-logger\tests\log-prompt.test.cjs
```

On Linux/macOS:

```bash
node --test ./plugins/prompt-logger/tests/log-prompt.test.cjs
```

The suite uses temporary directories and covers prompt fidelity (including
Unicode, whitespace, and multiline text), append behavior, field selection,
custom paths, invalid input, write failures, and the platform's registered
hook command running from outside a plugin directory with spaces in its path.
