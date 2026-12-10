const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const pluginRoot = path.resolve(__dirname, '..');
const script = path.join(pluginRoot, 'scripts', 'log-prompt.cjs');

function setup(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-logger test '));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const cwd = path.join(directory, 'project with spaces');
  fs.mkdirSync(cwd);
  const payload = {
    sessionId: 'demo-session',
    timestamp: 1704614600000,
    cwd,
    prompt: 'Explain this project.',
  };
  const logFile = path.join(cwd, '.copilot', 'user-prompts.jsonl');
  const env = { ...process.env };
  delete env.COPILOT_PROMPT_LOG_FILE;
  return { directory, cwd, payload, logFile, env };
}

function invoke(context, payload = context.payload, extraEnv = {}) {
  const result = spawnSync(process.execPath, [script], {
    cwd: context.directory,
    env: { ...context.env, ...extraEnv },
    input: typeof payload === 'string' ? payload : JSON.stringify(payload),
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.ifError(result.error);
  return result;
}

function readRecords(logFile) {
  return fs.readFileSync(logFile, 'utf8').trimEnd().split('\n').map(JSON.parse);
}

test('preserves prompt text and metadata, excludes other fields, and appends JSONL', (t) => {
  const context = setup(t);
  const prompt = '  "quoted" \\path\r\nsecond line\t\u00e9 \u{1f680} $(echo not-executed)\n';
  const first = {
    ...context.payload,
    prompt,
    additionalContext: 'harness context',
    systemPrompt: 'not a submitted prompt',
  };
  const result = invoke(context, first);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');

  const second = { ...context.payload, timestamp: '2026-12-10T15:00:00Z', prompt: '' };
  const appended = invoke(context, second);
  assert.equal(appended.status, 0, appended.stderr);
  assert.deepEqual(readRecords(context.logFile), [
    { event: 'userPromptSubmitted', ...context.payload, prompt },
    { event: 'userPromptSubmitted', ...second },
  ]);
  assert.equal(fs.readFileSync(context.logFile, 'utf8').split('\n').length, 3);
  assert.equal(fs.existsSync(path.join(context.directory, '.copilot')), false);
});

test('uses an absolute override and creates its parent directory', (t) => {
  const context = setup(t);
  const logFile = path.join(context.directory, 'custom logs', 'prompts.jsonl');
  const result = invoke(context, context.payload, { COPILOT_PROMPT_LOG_FILE: logFile });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readRecords(logFile), [{ event: 'userPromptSubmitted', ...context.payload }]);
  assert.equal(fs.existsSync(context.logFile), false);
});

test('rejects invalid input without logging or echoing prompt content', (t) => {
  const context = setup(t);
  const invalid = [
    '',
    '{"prompt":"private text",',
    null,
    [],
    { ...context.payload, prompt: 123 },
    { ...context.payload, prompt: undefined },
    { ...context.payload, sessionId: '' },
    { ...context.payload, timestamp: undefined },
    { ...context.payload, timestamp: {} },
    { ...context.payload, cwd: 'relative' },
  ];
  for (const payload of invalid) {
    const result = invoke(context, payload);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /prompt-logger: Expected/);
    assert.equal(result.stderr.includes('private text'), false);
  }
  assert.equal(fs.existsSync(context.logFile), false);
});

test('reports invalid output paths and write failures', (t) => {
  const context = setup(t);
  for (const logFile of ['relative.jsonl', context.directory]) {
    const result = invoke(context, context.payload, { COPILOT_PROMPT_LOG_FILE: logFile });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /prompt-logger:/);
  }
  assert.equal(fs.existsSync(context.logFile), false);
});

test('registered hook runs outside the plugin directory with spaces in the plugin path', (t) => {
  const context = setup(t);
  const installed = path.join(context.directory, 'installed plugin');
  fs.cpSync(pluginRoot, installed, { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(installed, 'plugin.json'), 'utf8'));
  const hooks = JSON.parse(fs.readFileSync(path.join(installed, manifest.hooks), 'utf8'));
  const [hook] = hooks.hooks.userPromptSubmitted;
  const windows = process.platform === 'win32';
  const command = windows ? hook.powershell : hook.bash;
  const executable = windows ? 'powershell.exe' : 'bash';
  const args = windows
    ? ['-NoProfile', '-NonInteractive', '-Command', command]
    : ['-c', command];
  const options = {
    cwd: context.cwd,
    env: { ...context.env, COPILOT_PLUGIN_ROOT: installed },
    input: JSON.stringify(context.payload),
    encoding: 'utf8',
    timeout: 10000,
  };

  const result = spawnSync(executable, args, options);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.deepEqual(readRecords(context.logFile), [{ event: 'userPromptSubmitted', ...context.payload }]);

  const failed = spawnSync(executable, args, { ...options, input: 'invalid JSON' });
  assert.ifError(failed.error);
  assert.equal(failed.status, 1, failed.stderr);
  assert.match(failed.stderr, /prompt-logger:/);
});
