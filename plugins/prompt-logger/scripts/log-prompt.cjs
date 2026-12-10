const fs = require('node:fs');
const path = require('node:path');

function logPrompt() {
  const input = fs.readFileSync(0, 'utf8');
  let payload;
  try {
    payload = JSON.parse(input);
  } catch {
    // JSON parser errors can quote the submitted prompt; do not echo it to stderr.
    throw new Error('Expected a JSON hook payload on stdin.');
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)
      || typeof payload.prompt !== 'string'
      || typeof payload.sessionId !== 'string' || !payload.sessionId.trim()
      || typeof payload.cwd !== 'string' || !path.isAbsolute(payload.cwd)
      || !((typeof payload.timestamp === 'number' && Number.isFinite(payload.timestamp))
        || (typeof payload.timestamp === 'string' && payload.timestamp.trim()))) {
    throw new Error('Expected prompt, sessionId, timestamp, and an absolute cwd in the hook payload.');
  }

  const logFile = process.env.COPILOT_PROMPT_LOG_FILE
    || path.join(payload.cwd, '.copilot', 'user-prompts.jsonl');
  if (!path.isAbsolute(logFile)) {
    throw new Error('COPILOT_PROMPT_LOG_FILE must be an absolute file path.');
  }

  const record = {
    event: 'userPromptSubmitted',
    sessionId: payload.sessionId,
    timestamp: payload.timestamp,
    cwd: payload.cwd,
    prompt: payload.prompt,
  };

  fs.mkdirSync(path.dirname(logFile), { recursive: true, mode: 0o700 });
  fs.appendFileSync(logFile, `${JSON.stringify(record)}\n`, {
    encoding: 'utf8',
    mode: 0o600,
  });
}

try {
  logPrompt();
} catch (error) {
  console.error(`prompt-logger: ${error.message}`);
  process.exitCode = 1;
}
