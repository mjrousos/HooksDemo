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
