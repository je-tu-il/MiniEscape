const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { restoreGameState, readGameState, writeGameState } = require('../state-storage');

const defaults = { initialDurationMinutes: 60, timeRemaining: 3600, codes: [], attempts: [], logs: [] };

test('reopens a running game paused with its saved progress and legacy voice settings', () => {
  const persisted = { isRunning: true, timeRemaining: 381, codes: [
    { id: 'word', code: 'phrase', isVoiceOnly: true, isSolved: true },
  ] };
  const state = restoreGameState(defaults, persisted);
  assert.equal(state.isRunning, false);
  assert.equal(state.timeRemaining, 381);
  assert.equal(state.codes[0].isSolved, true);
  assert.equal(state.codes[0].voiceMode, 'voice_only');
  assert.equal(persisted.codes[0].voiceMode, undefined);
});

test('malformed persisted data cannot leave an invalid timer or crash code handling', () => {
  const state = restoreGameState(defaults, { timeRemaining: 'damaged', initialDurationMinutes: -1, codes: [null], attempts: {} });
  assert.equal(state.timeRemaining, 3600);
  assert.deepEqual(state.codes, []);
  assert.deepEqual(state.attempts, []);
});

test('actual save updates the previous snapshot without leaving a temporary file', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'miniescape-storage-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'state.json');
  writeGameState(file, defaults);
  writeGameState(file, { ...defaults, timeRemaining: 420 });
  assert.equal(readGameState(file, defaults).timeRemaining, 420);
  assert.deepEqual(fs.readdirSync(folder), ['state.json']);
});
