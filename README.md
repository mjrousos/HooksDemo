# HooksDemo

A collection of [GitHub Copilot CLI plugins](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/plugins-creating)
that demonstrate how to use [hooks](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/use-hooks)
to extend and constrain Copilot agent behavior.

Each subdirectory under [`plugins/`](./plugins) is a self-contained,
installable plugin packaging one or more hook scripts together with a
`plugin.json` manifest.

## Plugins

| Plugin | Description |
| --- | --- |
| [`plugins/guardrails`](./plugins/guardrails) | Bundle of `preToolUse` hooks: a URL allowlist that denies tool calls fetching disallowed hosts, and an `rm`-confirmation hook that interactively prompts the user (TTY on Unix, MessageBox on Windows) before any `bash`/`shell`/`powershell` deletion command — even in YOLO mode. Includes a [regression test suite](./plugins/guardrails/tests) for both the bash and PowerShell hook scripts. |
| [`plugins/prompt-logger`](./plugins/prompt-logger) | Independent `userPromptSubmitted` hook that appends submitted prompts and session metadata to a JSONL log, separately from harness-added model context. Uses Node.js on Windows, Linux, and macOS. Its [README](./plugins/prompt-logger/README.md) explains the hook payload, log location, and tests. |

More plugins demonstrating other hook triggers (e.g. `sessionStart`,
`postToolUse`, `errorOccurred`) may be added over
time.

## Installing a plugin locally

From the repository root:

```sh
copilot plugin install ./plugins/guardrails
copilot plugin install ./plugins/prompt-logger
copilot plugin list
```

The plugins are independent; install either or both. To try the prompt
logger without installing it, run `copilot --plugin-dir ./plugins/prompt-logger`.
Its default log is `.copilot/user-prompts.jsonl` under the session's working
directory. See its README for a configurable output path.

Re-run `copilot plugin install ./plugins/<name>` whenever you change a
plugin's files — the CLI caches plugin contents and only refreshes on
install.

To uninstall, use the `name` from the plugin's `plugin.json`:

```sh
copilot plugin uninstall guardrails
```

## Repository layout

```
.
├── plugins/              # Installable plugins (one subdirectory per plugin)
│   ├── guardrails/
│   └── prompt-logger/
└── README.md
```

## Further reading

- [About hooks](https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-hooks)
- [Hooks configuration reference](https://docs.github.com/en/copilot/reference/hooks-configuration)
- [CLI plugin reference](https://docs.github.com/en/copilot/reference/cli-plugin-reference)
