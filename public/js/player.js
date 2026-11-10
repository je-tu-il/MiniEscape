// Player Screen Controller
(function() {
  let ws = null;
  let currentState = null;
  let enteredCode = "";
  let timerInterval = null;
  let localTimeRemaining = 0;
  let recognition = null;
  let isListening = false;
  let micStream = null;

  // DOM Elements
  const elTimer = document.getElementById('timer-display');
  const elTimerBox = document.getElementById('timer-container');
  const elGameTitle = document.getElementById('game-title');
  const elCodeDisplay = document.getElementById('code-display');
  const elKeypad = document.getElementById('keypad');
  const elPenaltyNotice = document.getElementById('penalty-notice');
  const elRewardModal = document.getElementById('reward-modal');
  const elRewardTitle = document.getElementById('reward-title');
  const elRewardText = document.getElementById('reward-text');
  const elRewardImage = document.getElementById('reward-image');
  const elRewardCloseBtn = document.getElementById('reward-close-btn');

  // History Drawer & Modal Elements
  const elHistoryBtn = document.getElementById('history-btn');
  const elHistoryCount = document.getElementById('history-count');
  const elHistoryModal = document.getElementById('history-modal');
  const elHistoryList = document.getElementById('history-list');
  const elHistoryCloseBtn = document.getElementById('history-close-btn');

  const elVictoryModal = document.getElementById('victory-modal');
  const elGameOverModal = document.getElementById('gameover-modal');
  const elAudioToggle = document.getElementById('audio-toggle');

  // Format seconds to HH:MM:SS or MM:SS
  function formatTime(seconds) {
    if (seconds < 0) seconds = 0;
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;

    const pad = (n) => String(n).padStart(2, '0');
    if (hrs > 0) {
      return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
  }

  // Update timer display & alert styling
  function updateTimerUI() {
    elTimer.textContent = formatTime(localTimeRemaining);

    // Styling based on time remaining
    elTimerBox.classList.remove('warning', 'critical', 'pulse');
    if (localTimeRemaining <= 60 && localTimeRemaining > 0) {
      elTimerBox.classList.add('critical', 'pulse');
      if (localTimeRemaining <= 30 && localTimeRemaining % 2 === 0) {
        window.soundFX.playWarningTick();
      }
    } else if (localTimeRemaining <= 300 && localTimeRemaining > 0) {
      elTimerBox.classList.add('warning');
    }
  }

  // Local timer ticker
  function startLocalTicker() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      if (currentState && currentState.isRunning && localTimeRemaining > 0) {
        localTimeRemaining -= 1;
        updateTimerUI();
      }
    }, 1000);
  }

  // Update Code Display Slots
  function updateCodeDisplayUI() {
    const expectedDigits = (currentState && currentState.digitCount > 0) ? currentState.digitCount : 4;
    elCodeDisplay.innerHTML = '';

    for (let i = 0; i < expectedDigits; i++) {
      const slot = document.createElement('div');
      slot.className = 'code-slot';
      if (i < enteredCode.length) {
        slot.textContent = enteredCode[i];
        slot.classList.add('filled');
      } else {
        slot.textContent = '•';
      }
      if (i === enteredCode.length) {
        slot.classList.add('active');
      }
      elCodeDisplay.appendChild(slot);
    }
  }

  // Keypad Actions
  function handleKeyPress(char) {
    ensureVoiceListening();
    window.soundFX.init();
    const maxDigits = (currentState && currentState.digitCount > 0) ? currentState.digitCount : 8;

    if (enteredCode.length < maxDigits) {
      enteredCode += char;
      window.soundFX.playClick();
      updateCodeDisplayUI();
    }
  }

  function handleBackspace() {
    ensureVoiceListening();
    window.soundFX.init();
    if (enteredCode.length > 0) {
      enteredCode = enteredCode.slice(0, -1);
      window.soundFX.playClick();
      updateCodeDisplayUI();
    }
  }

  function handleClear() {
    ensureVoiceListening();
    window.soundFX.init();
    enteredCode = "";
    updateCodeDisplayUI();
  }

  function handleValidate() {
    ensureVoiceListening();
    window.soundFX.init();
    if (!enteredCode.trim()) return;

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'SUBMIT_CODE',
        code: enteredCode
      }));
    }
  }

  // Show Penalty Notice
  function showPenaltyNotice(minutes) {
    elPenaltyNotice.textContent = `-${minutes} MIN`;
    elPenaltyNotice.classList.add('show');
    elTimerBox.classList.add('shake', 'error-flash');
    window.soundFX.playPenalty();

    setTimeout(() => {
      elPenaltyNotice.classList.remove('show');
      elTimerBox.classList.remove('shake', 'error-flash');
    }, 2000);
  }

  // Show Reward Modal
  function showRewardModal(codeData, isVoice = false) {
    window.soundFX.playSuccess();
    elRewardTitle.textContent = isVoice ? `🎤 ${codeData.name}` : codeData.name;

    // Reward Text
    if (codeData.rewardType === 'text' || codeData.rewardType === 'both') {
      elRewardText.textContent = codeData.rewardText || "Code déverrouillé !";
      elRewardText.style.display = 'block';
    } else {
      elRewardText.style.display = 'none';
    }

    // Reward Image
    if ((codeData.rewardType === 'image' || codeData.rewardType === 'both') && codeData.rewardImage) {
      elRewardImage.src = codeData.rewardImage;
      elRewardImage.style.display = 'block';
    } else {
      elRewardImage.style.display = 'none';
    }

    elRewardModal.classList.add('open');
  }

  // Update History Drawer (Historique des codes tapés et leurs résultats)
  function updateHistoryUI() {
    const attempts = (currentState && currentState.attempts) ? currentState.attempts : [];
    elHistoryCount.textContent = attempts.length;

    elHistoryList.innerHTML = '';
    if (attempts.length === 0) {
      elHistoryList.innerHTML = '<p class="empty-history">Aucun code saisi pour le moment.</p>';
      return;
    }

    attempts.forEach(item => {
      const card = document.createElement('div');
      card.className = `attempt-card ${item.success ? 'attempt-success' : 'attempt-failure'}`;

      let mediaHtml = '';
      if (item.success && (item.rewardType === 'image' || item.rewardType === 'both') && item.rewardImage) {
        mediaHtml = `<img src="${item.rewardImage}" alt="${item.name || ''}" class="attempt-thumb" onclick="window.open('${item.rewardImage}', '_blank')" />`;
      }

      let textHtml = '';
      if (item.success && (item.rewardType === 'text' || item.rewardType === 'both') && item.rewardText) {
        textHtml = `<p class="attempt-reward-text">${escapeHtml(item.rewardText)}</p>`;
      }

      card.innerHTML = `
        <div class="attempt-header">
          <div class="attempt-left">
            <span class="attempt-badge ${item.success ? 'badge-success' : 'badge-danger'}">
              ${item.success ? '✓ VALIDÉ' : '✗ ERREUR'}
            </span>
            <code class="attempt-code-val">${escapeHtml(item.code)}</code>
            ${item.name ? `<strong class="attempt-name-text">${escapeHtml(item.name)}</strong>` : ''}
          </div>
          <div class="attempt-right">
            <span class="attempt-status-tag">${escapeHtml(item.statusText || '')}</span>
            <span class="attempt-time">${item.timestamp || ''}</span>
          </div>
        </div>
        ${textHtml}
        ${mediaHtml}
      `;
      elHistoryList.appendChild(card);
    });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Setup Microphone & Continuous Audio Listening
  function requestMicrophoneAccess() {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true })
        .then(stream => {
          console.log("Accès microphone accordé avec succès !");
          micStream = stream;
          initSpeechRecognition();
        })
        .catch(err => {
          console.warn("getUserMedia non autorisé ou erreur:", err);
          initSpeechRecognition();
        });
    } else {
      initSpeechRecognition();
    }
  }

  // Robust Speech Recognition (Web Speech API)
  function initSpeechRecognition() {
    if (recognition) return;

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      console.warn("Web Speech API non supportée sur ce navigateur. (Recommandé : Google Chrome ou Microsoft Edge)");
      return;
    }

    try {
      recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true; // Instant live transcription without delay
      recognition.lang = 'fr-FR';
      recognition.maxAlternatives = 3;

      let restartTimeout = null;
      function scheduleRestart(delay = 200) {
        if (restartTimeout) clearTimeout(restartTimeout);
        restartTimeout = setTimeout(() => {
          if (!isListening) {
            try {
              recognition.start();
            } catch (e) {}
          }
        }, delay);
      }

      recognition.onstart = () => {
        isListening = true;
        console.log("🎤 Reconnaissance vocale : En écoute active...");
      };

      recognition.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const transcript = event.results[i][0].transcript;
          if (transcript && transcript.trim()) {
            const cleanText = transcript.trim();
            console.log("🎤 Voix captée :", cleanText);

            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: 'SUBMIT_VOICE',
                transcript: cleanText,
                isFinal: event.results[i].isFinal
              }));
            }
          }
        }
      };

      recognition.onerror = (event) => {
        console.warn("Speech recognition error:", event.error);
        if (event.error !== 'not-allowed') {
          scheduleRestart(800);
        }
      };

      recognition.onend = () => {
        isListening = false;
        // Keep listening continuously at all times!
        scheduleRestart(200);
      };

      try {
        recognition.start();
      } catch (e) {}

    } catch (e) {
      console.error("Erreur init speech recognition:", e);
    }
  }

  function ensureVoiceListening() {
    if (!isListening && recognition) {
      try {
        recognition.start();
      } catch (e) {}
    }
  }

  // WebSocket Connection
  function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      // Connected silently
    };

    ws.onclose = () => {
      setTimeout(connectWebSocket, 2000); // Auto reconnect
    };

    ws.onerror = (err) => {
      console.error('WebSocket error:', err);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleMessage(msg);
      } catch (err) {
        console.error('Invalid message from server:', err);
      }
    };
  }

  // Handle incoming messages
  function handleMessage(msg) {
    switch (msg.type) {
      case 'STATE_UPDATE':
        currentState = msg.state;
        localTimeRemaining = currentState.timeRemaining;
        
        // Update escape room title at the top
        if (currentState.gameTitle) {
          elGameTitle.textContent = currentState.gameTitle;
        }

        updateTimerUI();
        updateCodeDisplayUI();
        updateHistoryUI();

        // Modals state
        if (currentState.isVictory) {
          elVictoryModal.classList.add('open');
        } else {
          elVictoryModal.classList.remove('open');
        }

        if (currentState.isFinished && !currentState.isVictory) {
          elGameOverModal.classList.add('open');
        } else {
          elGameOverModal.classList.remove('open');
        }

        ensureVoiceListening();
        break;

      case 'TIMER_TICK':
        localTimeRemaining = msg.timeRemaining;
        if (currentState) currentState.isRunning = msg.isRunning;
        updateTimerUI();
        break;

      case 'CODE_SILENT_IGNORED':
        // CRITICAL REQUIREMENT:
        // "Option d'un code qui ne fonctionnera qu'a la voie, taper un code ne fera rien, et aucunes indications de l'utilisateur"
        // Clear input silently without any feedback, error, sound or history log
        enteredCode = "";
        updateCodeDisplayUI();
        break;

      case 'CODE_ALREADY_SOLVED':
        // Code already found, show reward again without penalty
        showRewardModal(msg.codeData);
        enteredCode = "";
        updateCodeDisplayUI();
        break;

      case 'CODE_WRONG':
        // Show penalty deduction animation and buzz
        enteredCode = "";
        updateCodeDisplayUI();
        showPenaltyNotice(msg.penaltyMinutes);
        if (msg.timeRemaining !== undefined) {
          localTimeRemaining = msg.timeRemaining;
          updateTimerUI();
        }
        break;

      case 'CODE_SUCCESS':
        enteredCode = "";
        updateCodeDisplayUI();
        showRewardModal(msg.codeData, msg.viaVoice);
        break;

      case 'VICTORY':
        elRewardModal.classList.remove('open');
        elVictoryModal.classList.add('open');
        window.soundFX.playVictory();
        break;

      case 'GAME_OVER':
        elRewardModal.classList.remove('open');
        elGameOverModal.classList.add('open');
        window.soundFX.playPenalty();
        break;

      default:
        break;
    }
  }

  // Keypad Event Listeners
  if (elKeypad) {
    elKeypad.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;

      const val = btn.dataset.val;
      const action = btn.dataset.action;

      if (val !== undefined) {
        handleKeyPress(val);
      } else if (action === 'backspace') {
        handleBackspace();
      } else if (action === 'clear') {
        handleClear();
      } else if (action === 'validate') {
        handleValidate();
      }
    });
  }

  // Physical Keyboard Support
  window.addEventListener('keydown', (e) => {
    ensureVoiceListening();
    if (e.key === 'Escape') {
      elRewardModal.classList.remove('open');
      elHistoryModal.classList.remove('open');
      return;
    }

    if (/^[0-9]$/.test(e.key)) {
      handleKeyPress(e.key);
    } else if (e.key === 'Backspace') {
      handleBackspace();
    } else if (e.key === 'Enter') {
      handleValidate();
    } else if (e.key === 'Delete') {
      handleClear();
    }
  });

  // Modal Controls
  elRewardCloseBtn.addEventListener('click', () => {
    elRewardModal.classList.remove('open');
  });

  elHistoryBtn.addEventListener('click', () => {
    updateHistoryUI();
    elHistoryModal.classList.add('open');
  });

  elHistoryCloseBtn.addEventListener('click', () => {
    elHistoryModal.classList.remove('open');
  });

  // Audio Toggle
  elAudioToggle.addEventListener('click', () => {
    const isNowEnabled = window.soundFX.toggle();
    elAudioToggle.textContent = isNowEnabled ? '🔊 Son Actif' : '🔇 Muet';
    elAudioToggle.classList.toggle('muted', !isNowEnabled);
  });

  // Request mic access immediately at the beginning
  requestMicrophoneAccess();

  // Retry/confirm mic & speech recognition on first user click or keypress
  const triggerUserGesture = () => {
    window.soundFX.init();
    requestMicrophoneAccess();
    ensureVoiceListening();
    document.removeEventListener('click', triggerUserGesture);
    document.removeEventListener('keydown', triggerUserGesture);
    document.removeEventListener('touchstart', triggerUserGesture);
  };
  document.addEventListener('click', triggerUserGesture);
  document.addEventListener('keydown', triggerUserGesture);
  document.addEventListener('touchstart', triggerUserGesture);

  // Init everything
  connectWebSocket();
  startLocalTicker();
  updateCodeDisplayUI();
})();
