const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');
const os = require('os');
const multer = require('multer');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = process.env.PORT || 3000;
const HOST = process.env.MINIESCAPE_HOST || '0.0.0.0';
const DATA_FILE = path.join(__dirname, 'data', 'game-state.json');
const UPLOADS_DIR = path.join(__dirname, 'public', 'uploads');

// Ensure directories exist
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Multer storage for uploaded reward images
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const cleanName = path.basename(file.originalname, ext).replace(/[^a-zA-Z0-9_-]/g, '_');
    cb(null, `clue_${Date.now()}_${cleanName}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Seules les images sont autorisées'));
    }
  }
});

// Middleware
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Default Game State
const defaultState = {
  gameTitle: "ESCAPE MISSION",
  initialDurationMinutes: 60,
  timeRemaining: 3600, // in seconds
  isRunning: false,
  penaltyMinutes: 2, // penalty for wrong code in minutes
  sequentialOrder: false, // enforce code order or not
  digitCount: 4, // default digit length for display (4, or 0 for dynamic)
  isFinished: false,
  isVictory: false,
  codes: [
    {
      id: "code_1",
      name: "Cryptex de l'Entrée",
      code: "1984",
      isVoiceOnly: false,
      rewardType: "both",
      rewardText: "Bravo ! Vous avez ouvert le cryptex. La clé en laiton déverrouille le tiroir du bureau.",
      rewardImage: "",
      isSolved: false,
      solvedAt: null
    },
    {
      id: "code_2",
      name: "Mot de passe Ordinateur",
      code: "4207",
      isVoiceOnly: false,
      rewardType: "text",
      rewardText: "Accès accordé au terminal. Le dossier secret indique : 'La voix ouvre ce que la clé ignore'.",
      rewardImage: "",
      isSolved: false,
      solvedAt: null
    },
    {
      id: "code_3",
      name: "Enigme Vocale Mystique",
      code: "eureka",
      isVoiceOnly: true,
      rewardType: "both",
      rewardText: "La reconnaissance vocale a capté votre mot de passe secret ! Le passage dérobé est ouvert.",
      rewardImage: "",
      isSolved: false,
      solvedAt: null
    }
  ],
  attempts: [],
  logs: []
};

// State storage
let gameState = loadGameState();

function loadGameState() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf8');
      const loaded = JSON.parse(raw);
      const state = { ...defaultState, ...loaded };
      if (!state.attempts) state.attempts = [];
      if (Array.isArray(state.codes)) {
        state.codes.forEach(c => {
          if (!c.voiceMode) {
            c.voiceMode = c.isVoiceOnly ? 'voice_only' : 'none';
          }
        });
      }
      return state;
    }
  } catch (err) {
    console.error('Erreur chargement game-state:', err);
  }
  return JSON.parse(JSON.stringify(defaultState));
}

function saveGameState() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(gameState, null, 2), 'utf8');
  } catch (err) {
    console.error('Erreur sauvegarde game-state:', err);
  }
}

function addLog(type, message) {
  const logEntry = {
    id: Date.now() + '_' + Math.random().toString(36).substr(2, 4),
    timestamp: new Date().toLocaleTimeString('fr-FR'),
    type, // 'info', 'success', 'warning', 'danger'
    message
  };
  gameState.logs.unshift(logEntry);
  if (gameState.logs.length > 100) gameState.logs.pop();
  saveGameState();
  broadcast({ type: 'NEW_LOG', log: logEntry });
}

function addAttempt(attempt) {
  if (!gameState.attempts) gameState.attempts = [];
  const entry = {
    id: Date.now() + '_' + Math.random().toString(36).substr(2, 4),
    timestamp: new Date().toLocaleTimeString('fr-FR'),
    ...attempt
  };
  gameState.attempts.unshift(entry);
  if (gameState.attempts.length > 60) gameState.attempts.pop();
  saveGameState();
  broadcastState();
}

// Timer Tick Engine
let timerInterval = null;

function startTimer() {
  if (gameState.isRunning) return;
  if (gameState.timeRemaining <= 0 || gameState.isFinished) return;

  gameState.isRunning = true;
  addLog('info', 'Chronomètre démarré');
  saveGameState();
  broadcastState();

  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (gameState.isRunning && gameState.timeRemaining > 0) {
      gameState.timeRemaining -= 1;
      
      // Auto save every 10 seconds
      if (gameState.timeRemaining % 10 === 0) saveGameState();

      if (gameState.timeRemaining <= 0) {
        gameState.timeRemaining = 0;
        gameState.isRunning = false;
        gameState.isFinished = true;
        gameState.isVictory = false;
        clearInterval(timerInterval);
        timerInterval = null;
        addLog('danger', 'Temps écoulé ! Échec de la mission.');
        saveGameState();
        broadcast({ type: 'GAME_OVER' });
      }

      broadcast({
        type: 'TIMER_TICK',
        timeRemaining: gameState.timeRemaining,
        isRunning: gameState.isRunning
      });
    }
  }, 1000);
}

function pauseTimer() {
  if (!gameState.isRunning) return;
  gameState.isRunning = false;
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  addLog('warning', 'Chronomètre mis en pause');
  saveGameState();
  broadcastState();
}

function resetTimer(newMinutes = null) {
  pauseTimer();
  if (newMinutes !== null && !isNaN(newMinutes)) {
    gameState.initialDurationMinutes = Number(newMinutes);
  }
  gameState.timeRemaining = gameState.initialDurationMinutes * 60;
  gameState.isFinished = false;
  gameState.isVictory = false;
  addLog('info', `Chronomètre réinitialisé à ${gameState.initialDurationMinutes} minutes`);
  saveGameState();
  broadcastState();
}

function adjustTime(secondsToAdd) {
  gameState.timeRemaining = Math.max(0, gameState.timeRemaining + secondsToAdd);
  const minutes = Math.round(secondsToAdd / 60);
  const sign = minutes > 0 ? `+${minutes}` : `${minutes}`;
  addLog('info', `Temps ajusté de ${sign} minute(s)`);
  if (gameState.timeRemaining === 0 && gameState.isRunning) {
    gameState.isRunning = false;
    gameState.isFinished = true;
    gameState.isVictory = false;
    if (timerInterval) clearInterval(timerInterval);
    addLog('danger', 'Temps écoulé après ajustement.');
    broadcast({ type: 'GAME_OVER' });
  }
  saveGameState();
  broadcastState();
}

// Check Victory
function checkVictoryCondition() {
  const allCodes = gameState.codes;
  if (allCodes.length === 0) return false;
  const allSolved = allCodes.every(c => c.isSolved);
  if (allSolved && !gameState.isVictory) {
    gameState.isFinished = true;
    gameState.isVictory = true;
    gameState.isRunning = false;
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    addLog('success', 'Tous les codes ont été résolus ! Victoire des joueurs !');
    saveGameState();
    broadcast({ type: 'VICTORY' });
    return true;
  }
  return false;
}

// Normalize strings for matching
function normalizeString(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/Ǧ|ğ|ĝ|ġ/gi, 'e') // fix Windows CP850/CP1252 artifact for 'ê' (eurǦka -> eureka)
    .replace(/[\u00C0-\u00C5\u00E0-\u00E5]/g, 'a')
    .replace(/[\u00C8-\u00CB\u00E8-\u00EB]/g, 'e')
    .replace(/[\u00CC-\u00CF\u00EC-\u00EF]/g, 'i')
    .replace(/[\u00D2-\u00D6\u00F2-\u00F6]/g, 'o')
    .replace(/[\u00D9-\u00DC\u00F9-\u00FC]/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove all accents
    .replace(/[^a-z0-9]/g, ''); // keep only alphanum
}

// Convert common French number words to digits for voice recognition matching
const frenchNumberMap = {
  'zero': '0', 'zéro': '0', 'un': '1', 'une': '1', 'deux': '2', 'trois': '3', 'quatre': '4',
  'cinq': '5', 'six': '6', 'sept': '7', 'huit': '8', 'neuf': '9', 'dix': '10',
  'onze': '11', 'douze': '12', 'treize': '13', 'quatorze': '14', 'quinze': '15',
  'seize': '16', 'dix-sept': '17', 'dix-huit': '18', 'dix-neuf': '19',
  'vingt': '20', 'trente': '30', 'quarante': '40', 'cinquante': '50',
  'soixante': '60', 'cent': '100', 'mille': '1000'
};

function normalizeVoiceTranscript(transcript) {
  let cleaned = String(transcript || '').toLowerCase().trim();
  // Replace spelled numbers
  for (const [word, digit] of Object.entries(frenchNumberMap)) {
    const regex = new RegExp(`\\b${word}\\b`, 'g');
    cleaned = cleaned.replace(regex, digit);
  }
  return normalizeString(cleaned);
}

// Process Code Submission
function handleCodeSubmission(submittedCode, ws) {
  const cleanSubmitted = normalizeString(submittedCode);
  if (!cleanSubmitted) return;

  // 1. Check if the submitted code matches any VOICE-ONLY code
  // CRITICAL REQUIREMENT: "Option d'un code qui ne fonctionnera qu'a la voie, taper un code ne fera rien, et aucunes indications de l'utilisateur"
  const voiceOnlyMatch = gameState.codes.find(c => {
    const isVoiceOnly = (c.voiceMode === 'voice_only' || (c.isVoiceOnly && c.voiceMode !== 'both'));
    return isVoiceOnly && normalizeString(c.code) === cleanSubmitted;
  });

  if (voiceOnlyMatch) {
    // Taper le code ne fait RIEN, et aucune indication à l'utilisateur !
    ws.send(JSON.stringify({
      type: 'CODE_SILENT_IGNORED'
    }));
    addLog('warning', `[Discret] Code vocal "${voiceOnlyMatch.name}" tapé au clavier : ignoré silencieusement.`);
    return;
  }

  // 2. Check if it matches an already solved code
  const alreadySolved = gameState.codes.find(c => {
    const isVoiceOnly = (c.voiceMode === 'voice_only' || (c.isVoiceOnly && c.voiceMode !== 'both'));
    return !isVoiceOnly && normalizeString(c.code) === cleanSubmitted && c.isSolved;
  });

  if (alreadySolved) {
    addAttempt({
      code: submittedCode,
      success: true,
      isRepeat: true,
      statusText: 'Déjà résolu',
      name: alreadySolved.name,
      rewardType: alreadySolved.rewardType,
      rewardText: alreadySolved.rewardText,
      rewardImage: alreadySolved.rewardImage
    });
    ws.send(JSON.stringify({
      type: 'CODE_ALREADY_SOLVED',
      codeData: alreadySolved
    }));
    addLog('info', `Code déjà résolu retapé : "${alreadySolved.name}"`);
    return;
  }

  // 3. Find matching unsolved standard code
  const matchedIndex = gameState.codes.findIndex(c => {
    const isVoiceOnly = (c.voiceMode === 'voice_only' || (c.isVoiceOnly && c.voiceMode !== 'both'));
    return !isVoiceOnly && normalizeString(c.code) === cleanSubmitted && !c.isSolved;
  });

  if (matchedIndex !== -1) {
    const matchedCode = gameState.codes[matchedIndex];

    // Check sequential order requirement
    if (gameState.sequentialOrder) {
      const nextRequiredIndex = gameState.codes.findIndex(c => !c.isSolved);
      if (nextRequiredIndex !== -1 && nextRequiredIndex !== matchedIndex) {
        addAttempt({
          code: submittedCode,
          success: false,
          statusText: `Ordre incorrect (-${gameState.penaltyMinutes} min)`,
          penaltyMinutes: gameState.penaltyMinutes
        });
        applyPenalty(`Ordre incorrect : "${submittedCode}" (attendu : ${gameState.codes[nextRequiredIndex].name})`, ws);
        return;
      }
    }

    // Code is valid! Mark as solved
    matchedCode.isSolved = true;
    matchedCode.solvedAt = new Date().toLocaleTimeString('fr-FR');
    addLog('success', `Code valide : "${matchedCode.name}" (${matchedCode.code}) déverrouillé !`);
    
    addAttempt({
      code: submittedCode,
      success: true,
      statusText: 'Code validé',
      name: matchedCode.name,
      rewardType: matchedCode.rewardType,
      rewardText: matchedCode.rewardText,
      rewardImage: matchedCode.rewardImage
    });

    const isVictorious = checkVictoryCondition();
    saveGameState();

    broadcast({
      type: 'CODE_SUCCESS',
      codeData: matchedCode,
      allSolved: isVictorious
    });
    return;
  }

  // 4. Code is wrong!
  addAttempt({
    code: submittedCode,
    success: false,
    statusText: `Code erroné (-${gameState.penaltyMinutes} min)`,
    penaltyMinutes: gameState.penaltyMinutes
  });
  applyPenalty(`Code erroné saisi : "${submittedCode}"`, ws);
}

// Process Spoken Voice Submission
function handleVoiceSubmission(transcript, ws) {
  if (!transcript || !transcript.trim()) return;
  const cleanTranscript = transcript.trim();
  const normSpoken = normalizeVoiceTranscript(cleanTranscript);
  const rawSpokenNorm = normalizeString(cleanTranscript);
  if (!normSpoken && !rawSpokenNorm) return;

  // Broadcast to Admin live monitor so Game Master sees what was detected!
  broadcast({
    type: 'VOICE_HEARD',
    transcript: cleanTranscript
  });
  addLog('info', `🎤 [Voix entendue] "${cleanTranscript}"`);

  // ONLY match codes that have voice explicitly enabled (voiceMode === 'voice_only' || voiceMode === 'both')
  // Codes with voiceMode === 'none' (default) are NEVER validated by voice!
  const matchedCode = gameState.codes.find(c => {
    if (c.isSolved) return false;

    // Check if voice is allowed on this code
    const allowsVoice = (c.voiceMode === 'voice_only' || c.voiceMode === 'both' || c.isVoiceOnly === true);
    if (!allowsVoice) return false;

    const normTarget = normalizeString(c.code);
    if (!normTarget) return false;

    // STRICT MATCHING RULES:
    // 1) Exact match of target code (e.g. spoken 'eureka' === target 'eureka')
    // 2) OR spoken phrase contains full target code (e.g. 'le mot est eureka' contains 'eureka')
    // CRITICAL: NEVER allow normTarget.includes(normSpoken), which caused saying '1' to match '1984'!
    const isExact = (normSpoken === normTarget || rawSpokenNorm === normTarget);
    const spokenContainsFullTarget = (normTarget.length >= 3 && (normSpoken.includes(normTarget) || rawSpokenNorm.includes(normTarget)));

    return isExact || spokenContainsFullTarget;
  });

  if (matchedCode) {
    const matchedIndex = gameState.codes.findIndex(c => c.id === matchedCode.id);
    
    // Check sequential order if active
    if (gameState.sequentialOrder) {
      const nextRequiredIndex = gameState.codes.findIndex(c => !c.isSolved);
      if (nextRequiredIndex !== -1 && nextRequiredIndex !== matchedIndex) {
        addLog('info', `[Voix] Code vocal "${matchedCode.name}" entendu mais hors séquence.`);
        return;
      }
    }

    matchedCode.isSolved = true;
    matchedCode.solvedAt = new Date().toLocaleTimeString('fr-FR');
    addLog('success', `Reconnaissance vocale réussie ! "${matchedCode.name}" (${matchedCode.code}) déverrouillé !`);

    addAttempt({
      code: '🎤 ' + (matchedCode.code || 'Code vocal'),
      isVoice: true,
      success: true,
      statusText: 'Reconnaissance vocale réussie',
      name: matchedCode.name,
      rewardType: matchedCode.rewardType,
      rewardText: matchedCode.rewardText,
      rewardImage: matchedCode.rewardImage
    });

    const isVictorious = checkVictoryCondition();
    saveGameState();

    broadcast({
      type: 'CODE_SUCCESS',
      codeData: matchedCode,
      viaVoice: true,
      allSolved: isVictorious
    });
  }
}

// Penalty Helper
function applyPenalty(reason, ws) {
  const penaltySec = (gameState.penaltyMinutes || 0) * 60;
  if (penaltySec > 0) {
    gameState.timeRemaining = Math.max(0, gameState.timeRemaining - penaltySec);
    addLog('danger', `${reason} -> Pénalité de -${gameState.penaltyMinutes} minute(s) !`);
  } else {
    addLog('warning', `${reason} -> Erreur (sans pénalité configurée).`);
  }

  if (gameState.timeRemaining === 0 && gameState.isRunning) {
    gameState.isRunning = false;
    gameState.isFinished = true;
    gameState.isVictory = false;
    if (timerInterval) clearInterval(timerInterval);
    addLog('danger', 'Temps écoulé après pénalité ! Échec de la mission.');
    broadcast({ type: 'GAME_OVER' });
  }

  saveGameState();

  // Send penalty feedback to client
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: 'CODE_WRONG',
      penaltySeconds: penaltySec,
      penaltyMinutes: gameState.penaltyMinutes,
      timeRemaining: gameState.timeRemaining
    }));
  }

  broadcastState();
}

// Broadcast to all clients
function broadcast(data) {
  const payload = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

function broadcastState() {
  broadcast({
    type: 'STATE_UPDATE',
    state: gameState
  });
}

// WebSocket Connection Handler
wss.on('connection', (ws) => {
  // Send initial full state immediately
  ws.send(JSON.stringify({
    type: 'STATE_UPDATE',
    state: gameState
  }));

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      handleWebSocketMessage(data, ws);
    } catch (e) {
      console.error('Invalid WS message:', e);
    }
  });
});

function handleWebSocketMessage(data, ws) {
  switch (data.type) {
    case 'SUBMIT_CODE':
      handleCodeSubmission(data.code, ws);
      break;

    case 'SUBMIT_VOICE':
      handleVoiceSubmission(data.transcript, ws);
      break;

    case 'START_TIMER':
      startTimer();
      break;

    case 'PAUSE_TIMER':
      pauseTimer();
      break;

    case 'RESET_TIMER':
      resetTimer(data.minutes);
      break;

    case 'ADJUST_TIME':
      adjustTime(Number(data.seconds) || 0);
      break;

    case 'UPDATE_SETTINGS':
      if (data.settings) {
        if (data.settings.gameTitle !== undefined) gameState.gameTitle = String(data.settings.gameTitle).trim();
        if (data.settings.penaltyMinutes !== undefined) gameState.penaltyMinutes = Math.max(0, Number(data.settings.penaltyMinutes));
        if (data.settings.sequentialOrder !== undefined) gameState.sequentialOrder = Boolean(data.settings.sequentialOrder);
        if (data.settings.digitCount !== undefined) gameState.digitCount = Number(data.settings.digitCount);
        if (data.settings.initialDurationMinutes !== undefined) {
          gameState.initialDurationMinutes = Math.max(1, Number(data.settings.initialDurationMinutes));
        }
        addLog('info', 'Paramètres de la partie mis à jour');
        saveGameState();
        broadcastState();
      }
      break;

    case 'ADD_CODE':
      if (data.codeItem) {
        const voiceMode = data.codeItem.voiceMode || (data.codeItem.isVoiceOnly ? 'voice_only' : 'none');
        const newCode = {
          id: 'code_' + Date.now(),
          name: data.codeItem.name || 'Nouveau Code',
          code: String(data.codeItem.code || '').trim(),
          voiceMode: voiceMode,
          isVoiceOnly: (voiceMode === 'voice_only'),
          rewardType: data.codeItem.rewardType || 'text',
          rewardText: data.codeItem.rewardText || '',
          rewardImage: data.codeItem.rewardImage || '',
          isSolved: false,
          solvedAt: null
        };
        gameState.codes.push(newCode);
        addLog('info', `Code ajouté : "${newCode.name}" (${voiceMode === 'voice_only' ? 'VOCAL' : (voiceMode === 'both' ? 'CLAVIER & VOIX' : newCode.code)})`);
        saveGameState();
        startNativeVoiceListener();
        broadcastState();
      }
      break;

    case 'UPDATE_CODE':
      if (data.codeItem && data.codeItem.id) {
        const idx = gameState.codes.findIndex(c => c.id === data.codeItem.id);
        if (idx !== -1) {
          const voiceMode = data.codeItem.voiceMode !== undefined 
            ? data.codeItem.voiceMode 
            : (data.codeItem.isVoiceOnly !== undefined ? (data.codeItem.isVoiceOnly ? 'voice_only' : 'none') : (gameState.codes[idx].voiceMode || 'none'));
          gameState.codes[idx] = {
            ...gameState.codes[idx],
            name: data.codeItem.name || gameState.codes[idx].name,
            code: String(data.codeItem.code !== undefined ? data.codeItem.code : gameState.codes[idx].code).trim(),
            voiceMode: voiceMode,
            isVoiceOnly: (voiceMode === 'voice_only'),
            rewardType: data.codeItem.rewardType || gameState.codes[idx].rewardType,
            rewardText: data.codeItem.rewardText !== undefined ? data.codeItem.rewardText : gameState.codes[idx].rewardText,
            rewardImage: data.codeItem.rewardImage !== undefined ? data.codeItem.rewardImage : gameState.codes[idx].rewardImage
          };
          addLog('info', `Code modifié : "${gameState.codes[idx].name}"`);
          saveGameState();
          startNativeVoiceListener();
          broadcastState();
        }
      }
      break;

    case 'DELETE_CODE':
      if (data.id) {
        const deleted = gameState.codes.find(c => c.id === data.id);
        gameState.codes = gameState.codes.filter(c => c.id !== data.id);
        addLog('warning', `Code supprimé : "${deleted ? deleted.name : data.id}"`);
        checkVictoryCondition();
        saveGameState();
        startNativeVoiceListener();
        broadcastState();
      }
      break;

    case 'REORDER_CODES':
      if (Array.isArray(data.codes)) {
        gameState.codes = data.codes;
        addLog('info', 'Ordre des codes réorganisé');
        saveGameState();
        broadcastState();
      }
      break;

    case 'MANUAL_SOLVE':
      if (data.id) {
        const codeToSolve = gameState.codes.find(c => c.id === data.id);
        if (codeToSolve && !codeToSolve.isSolved) {
          codeToSolve.isSolved = true;
          codeToSolve.solvedAt = new Date().toLocaleTimeString('fr-FR');
          addLog('success', `[MJ Manuel] Code validé à distance : "${codeToSolve.name}"`);
          addAttempt({
            code: '🔓 ' + (codeToSolve.code || 'Débloqué'),
            success: true,
            statusText: 'Validé par le Maître du Jeu',
            name: codeToSolve.name,
            rewardType: codeToSolve.rewardType,
            rewardText: codeToSolve.rewardText,
            rewardImage: codeToSolve.rewardImage
          });
          const isVictorious = checkVictoryCondition();
          saveGameState();
          broadcast({
            type: 'CODE_SUCCESS',
            codeData: codeToSolve,
            manualSolve: true,
            allSolved: isVictorious
          });
        }
      }
      break;

    case 'MANUAL_UNSOLVE':
      if (data.id) {
        const codeToUnsolve = gameState.codes.find(c => c.id === data.id);
        if (codeToUnsolve && codeToUnsolve.isSolved) {
          codeToUnsolve.isSolved = false;
          codeToUnsolve.solvedAt = null;
          gameState.isFinished = false;
          gameState.isVictory = false;
          addLog('warning', `[MJ Manuel] Code réinitialisé : "${codeToUnsolve.name}"`);
          saveGameState();
          broadcastState();
        }
      }
      break;

    case 'RESET_GAME':
      pauseTimer();
      gameState.timeRemaining = gameState.initialDurationMinutes * 60;
      gameState.isFinished = false;
      gameState.isVictory = false;
      gameState.codes.forEach(c => {
        c.isSolved = false;
        c.solvedAt = null;
      });
      gameState.attempts = [];
      gameState.logs = [];
      addLog('warning', 'Partie entièrement réinitialisée');
      saveGameState();
      broadcastState();
      break;

    default:
      break;
  }
}

// REST API Endpoints
app.get('/api/state', (req, res) => {
  res.json(gameState);
});

// Image Upload Endpoint
app.post('/api/upload', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Aucun fichier fourni' });
  }
  const imageUrl = `/uploads/${req.file.filename}`;
  res.json({ success: true, url: imageUrl });
});

// Network IP Endpoint for multi-device setup
app.get('/api/network', (req, res) => {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push({ name, ip: iface.address });
      }
    }
  }
  res.json({
    port: PORT,
    ips,
    localUrl: `http://localhost:${PORT}`,
    adminUrl: `http://localhost:${PORT}/admin.html`
  });
});

// Start Native Windows Voice Listener (Offline .NET Speech Engine)
const { spawn } = require('child_process');

let nativeVoiceProcess = null;
let nativeVoiceStatus = "En attente...";

function startNativeVoiceListener() {
  if (process.platform !== 'win32') return;
  if (nativeVoiceProcess) {
    try { nativeVoiceProcess.kill(); } catch (e) {}
    nativeVoiceProcess = null;
  }

  const scriptPath = path.join(__dirname, 'voice-listener.ps1');
  if (!fs.existsSync(scriptPath)) return;

  const voiceWords = gameState.codes
    .filter(c => (c.voiceMode === 'voice_only' || c.voiceMode === 'both' || c.isVoiceOnly === true))
    .map(c => c.code)
    .filter(Boolean)
    .join(',');

  try {
    nativeVoiceProcess = spawn('powershell.exe', [
      '-NoProfile',
      '-ExecutionPolicy', 'Bypass',
      '-File', scriptPath,
      '-Words', voiceWords || 'eureka'
    ], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    nativeVoiceProcess.stdout.on('data', (data) => {
      const lines = data.toString().split(/\r?\n/);
      for (const line of lines) {
        if (!line.trim()) continue;
        if (line.startsWith('VOICE_DETECTED:')) {
          const detectedText = line.replace('VOICE_DETECTED:', '').trim();
          console.log(`[Micro PC Windows] Voix détectée : "${detectedText}"`);
          handleVoiceSubmission(detectedText);
        } else if (line.startsWith('VOICE_ENGINE_READY:')) {
          nativeVoiceStatus = "Actif (Micro PC connecté)";
          console.log(`[Micro PC Windows] ${line}`);
          addLog('info', '🎙️ Moteur vocal Windows connecté et en écoute (hors ligne, haute fidélité).');
          broadcast({ type: 'VOICE_STATUS', status: nativeVoiceStatus });
        } else if (line.startsWith('VOICE_ENGINE_ERROR:')) {
          nativeVoiceStatus = "Erreur micro: " + line.replace('VOICE_ENGINE_ERROR:', '');
          console.warn(`[Micro PC Windows] ${line}`);
          broadcast({ type: 'VOICE_STATUS', status: nativeVoiceStatus });
        }
      }
    });

    nativeVoiceProcess.on('exit', () => {
      nativeVoiceProcess = null;
    });
  } catch (err) {
    console.warn('Erreur lancement nativeVoiceProcess:', err);
  }
}

// Clean up child process on exit
process.on('exit', () => {
  if (nativeVoiceProcess) {
    try { nativeVoiceProcess.kill(); } catch (e) {}
  }
});

// Start Server
server.listen(PORT, HOST, () => {
  const port = server.address().port;
  console.log(`===============================================`);
  console.log(` MiniEscape Server démarré avec succès !`);
  console.log(` Écran Joueur : http://localhost:${port}`);
  console.log(` Écran Admin  : http://localhost:${port}/admin.html`);
  console.log(`===============================================`);
  startNativeVoiceListener();
});
