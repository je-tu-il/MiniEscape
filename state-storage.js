const fs = require('node:fs');

function restoreGameState(defaults, persisted) {
  const saved = persisted && typeof persisted === 'object' && !Array.isArray(persisted) ? persisted : {};
  const state = { ...structuredClone(defaults), ...saved };
  const validDuration = Number.isFinite(state.initialDurationMinutes) && state.initialDurationMinutes > 0;
  if (!validDuration) state.initialDurationMinutes = defaults.initialDurationMinutes;
  state.timeRemaining = Number.isFinite(state.timeRemaining) ?
    Math.max(0, Math.floor(state.timeRemaining)) : state.initialDurationMinutes * 60;
  state.isRunning = false;

  const codes = Array.isArray(state.codes) && state.codes.every(code =>
    code && typeof code.id === 'string' && typeof code.code === 'string'
  ) ? state.codes : defaults.codes;
  state.codes = codes.map(code => ({
    ...code,
    voiceMode: code.voiceMode || (code.isVoiceOnly ? 'voice_only' : 'none'),
  }));
  if (!Array.isArray(state.attempts)) state.attempts = [];
  if (!Array.isArray(state.logs)) state.logs = [];
  return state;
}

function readGameState(file, defaults) {
  try {
    return restoreGameState(defaults, JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Erreur chargement game-state:', error);
    return restoreGameState(defaults);
  }
}

function writeGameState(file, state) {
  const temporary = file + '.tmp-' + process.pid;
  try {
    fs.writeFileSync(temporary, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.rmSync(temporary);
  }
}

module.exports = { restoreGameState, readGameState, writeGameState };
