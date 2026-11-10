// Admin Dashboard Controller
(function() {
  let ws = null;
  let currentState = null;
  let localTimerInterval = null;
  let localRemaining = 0;

  // DOM Elements
  const elConnBadge = document.getElementById('conn-badge');
  const elAdminTimer = document.getElementById('admin-timer');
  const elAdminTimerStatus = document.getElementById('admin-timer-status');
  const elBtnTimerToggle = document.getElementById('btn-timer-toggle');
  const elBtnTimerReset = document.getElementById('btn-timer-reset');
  const elInitialDuration = document.getElementById('initial-duration');
  const elBtnApplyDuration = document.getElementById('btn-apply-duration');
  const elBtnResetGame = document.getElementById('btn-reset-game');

  const elSettingsForm = document.getElementById('settings-form');
  const elGameTitleInput = document.getElementById('game-title-input');
  const elPenaltyInput = document.getElementById('penalty-input');
  const elSequentialToggle = document.getElementById('sequential-toggle');
  const elDigitsCountSelect = document.getElementById('digits-count-select');

  const elCodesCount = document.getElementById('codes-count');
  const elCodesListContainer = document.getElementById('codes-list-container');
  const elBtnOpenAddCode = document.getElementById('btn-open-add-code');

  const elCodeModal = document.getElementById('code-modal');
  const elCodeModalTitle = document.getElementById('code-modal-title');
  const elBtnCloseCodeModal = document.getElementById('btn-close-code-modal');
  const elBtnCancelCode = document.getElementById('btn-cancel-code');
  const elCodeForm = document.getElementById('code-form');
  const elEditCodeId = document.getElementById('edit-code-id');
  const elCodeName = document.getElementById('code-name');
  const elCodeVal = document.getElementById('code-val');
  const elCodeVoiceOnly = document.getElementById('code-voice-only');
  const elRewardTextInput = document.getElementById('reward-text-input');
  const elRewardTextGroup = document.getElementById('reward-text-group');
  const elRewardImageGroup = document.getElementById('reward-image-group');
  const elRewardImageFile = document.getElementById('reward-image-file');
  const elRewardImageUrl = document.getElementById('reward-image-url');
  const elImagePreview = document.getElementById('image-preview');
  const elImagePlaceholder = document.getElementById('image-placeholder');
  const elBtnRemoveImage = document.getElementById('btn-remove-image');

  const elAdminLogsList = document.getElementById('admin-logs-list');
  const elBtnClearLogs = document.getElementById('btn-clear-logs');
  const elNetworkIpDisplay = document.getElementById('network-ip-display');
  const elBtnCopyIp = document.getElementById('btn-copy-ip');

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

  function updateTimerDisplay() {
    elAdminTimer.textContent = formatTime(localRemaining);
    if (currentState && currentState.isRunning) {
      elAdminTimerStatus.textContent = "EN COURS";
      elAdminTimerStatus.className = "timer-state active";
      elBtnTimerToggle.textContent = "⏸ METTRE EN PAUSE";
      elBtnTimerToggle.className = "btn btn-warn btn-lg";
    } else {
      elAdminTimerStatus.textContent = (currentState && currentState.isFinished) ? (currentState.isVictory ? "VICTOIRE" : "ÉCHEC") : "EN PAUSE";
      elAdminTimerStatus.className = "timer-state";
      elBtnTimerToggle.textContent = "▶ DÉMARRER";
      elBtnTimerToggle.className = "btn btn-primary btn-lg";
    }
  }

  function startLocalTimer() {
    if (localTimerInterval) clearInterval(localTimerInterval);
    localTimerInterval = setInterval(() => {
      if (currentState && currentState.isRunning && localRemaining > 0) {
        localRemaining -= 1;
        updateTimerDisplay();
      }
    }, 1000);
  }

  // WebSocket Connection
  function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;

    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      elConnBadge.textContent = "En ligne";
      elConnBadge.className = "badge-status connected";
    };

    ws.onclose = () => {
      elConnBadge.textContent = "Hors ligne";
      elConnBadge.className = "badge-status disconnected";
      setTimeout(connectWebSocket, 2000);
    };

    ws.onerror = (err) => {
      console.error('WS Error:', err);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleMessage(msg);
      } catch (err) {
        console.error('Erreur JSON:', err);
      }
    };
  }

  function sendWS(data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }

  function handleMessage(msg) {
    switch (msg.type) {
      case 'STATE_UPDATE':
        currentState = msg.state;
        localRemaining = currentState.timeRemaining;
        renderState();
        break;

      case 'TIMER_TICK':
        localRemaining = msg.timeRemaining;
        if (currentState) currentState.isRunning = msg.isRunning;
        updateTimerDisplay();
        break;

      case 'NEW_LOG':
        if (currentState && currentState.logs) {
          currentState.logs.unshift(msg.log);
        }
        renderLogs();
        break;

      case 'VOICE_HEARD':
        const elMicText = document.getElementById('mic-last-transcript');
        if (elMicText) {
          elMicText.textContent = `"${msg.transcript}"`;
          elMicText.classList.add('heard-active');
          setTimeout(() => elMicText.classList.remove('heard-active'), 2500);
        }
        const elVoiceLastDisplay = document.getElementById('voice-last-heard-display');
        if (elVoiceLastDisplay) {
          elVoiceLastDisplay.textContent = `"${msg.transcript}"`;
          elVoiceLastDisplay.classList.add('heard-active');
          setTimeout(() => elVoiceLastDisplay.classList.remove('heard-active'), 2500);
        }
        break;

      case 'VOICE_STATUS':
        const elWindowsStatus = document.getElementById('windows-mic-status');
        if (elWindowsStatus) {
          elWindowsStatus.textContent = msg.status;
          elWindowsStatus.className = msg.status.includes('Actif') ? 'badge badge-green' : 'badge badge-yellow';
        }
        break;

      default:
        break;
    }
  }

  // Render Whole State
  function renderState() {
    if (!currentState) return;

    // Timer
    updateTimerDisplay();
    elInitialDuration.value = currentState.initialDurationMinutes || 60;

    // Settings
    elGameTitleInput.value = currentState.gameTitle || "ESCAPE ROOM";
    elPenaltyInput.value = currentState.penaltyMinutes !== undefined ? currentState.penaltyMinutes : 2;
    elSequentialToggle.checked = Boolean(currentState.sequentialOrder);
    elDigitsCountSelect.value = currentState.digitCount || 4;

    // Codes
    renderCodesList();

    // Logs
    renderLogs();
  }

  // Render Codes List
  function renderCodesList() {
    const codes = currentState.codes || [];
    elCodesCount.textContent = codes.length;

    elCodesListContainer.innerHTML = '';
    if (codes.length === 0) {
      elCodesListContainer.innerHTML = '<div class="empty-state">Aucun code configuré. Cliquez sur "+ Ajouter un Code".</div>';
      return;
    }

    codes.forEach((code, index) => {
      const card = document.createElement('div');
      card.className = `code-row-card ${code.isSolved ? 'solved' : ''}`;

      // Badges
      let voiceBadge = `<span class="badge badge-blue">⌨️ CLAVIER SEUL</span>`;
      if (code.voiceMode === 'voice_only' || (code.isVoiceOnly && code.voiceMode !== 'both')) {
        voiceBadge = `<span class="badge badge-purple" title="Inactif au clavier, validation vocale uniquement">🎙️ VOCAL SEUL</span>`;
      } else if (code.voiceMode === 'both') {
        voiceBadge = `<span class="badge badge-purple" title="Validation au clavier ou à la voix">⌨️+🎙️ CLAVIER & VOIX</span>`;
      }

      let rewardBadge = `<span class="badge badge-gray">📝 TEXTE</span>`;
      if (code.rewardType === 'image') rewardBadge = `<span class="badge badge-gray">🖼️ IMAGE</span>`;
      if (code.rewardType === 'both') rewardBadge = `<span class="badge badge-gray">📝+🖼️ TEXTE & IMAGE</span>`;

      const solvedBadge = code.isSolved
        ? `<span class="badge badge-green">🔓 RÉSOLU (${code.solvedAt || 'OK'})</span>`
        : `<span class="badge badge-yellow">🔒 NON RÉSOLU</span>`;

      // Order position
      const isFirst = index === 0;
      const isLast = index === codes.length - 1;

      card.innerHTML = `
        <div class="code-row-main">
          <div class="code-row-order">#${index + 1}</div>
          <div class="code-row-info">
            <div class="code-title-row">
              <strong class="code-name-text">${escapeHtml(code.name)}</strong>
              <div class="badge-row">
                ${voiceBadge}
                ${rewardBadge}
                ${solvedBadge}
              </div>
            </div>
            <div class="code-details-preview">
              <span class="detail-label">Code attendu :</span>
              <code class="code-val-preview">${escapeHtml(code.code)}</code>
              ${code.rewardText ? `<span class="detail-text-snippet">"${escapeHtml(code.rewardText.substring(0, 60))}${code.rewardText.length > 60 ? '...' : ''}"</span>` : ''}
              ${code.rewardImage ? `<span class="detail-img-icon" title="Image configurée">🖼️ Image</span>` : ''}
            </div>
          </div>
        </div>

        <div class="code-row-actions">
          <div class="order-arrows">
            <button class="btn-arrow" ${isFirst ? 'disabled' : ''} data-action="move-up" data-index="${index}" title="Monter">▲</button>
            <button class="btn-arrow" ${isLast ? 'disabled' : ''} data-action="move-down" data-index="${index}" title="Descendre">▼</button>
          </div>

          ${code.isSolved 
            ? `<button class="btn btn-xs btn-outline" data-action="unsolve" data-id="${code.id}" title="Remettre à l'état non résolu">🔒 Annuler</button>`
            : `<button class="btn btn-xs btn-success" data-action="solve" data-id="${code.id}" title="Débloquer manuellement pour les joueurs">🔓 Débloquer</button>`
          }

          ${((code.voiceMode === 'voice_only' || code.voiceMode === 'both' || code.isVoiceOnly) && !code.isSolved)
            ? `<button class="btn btn-xs btn-purple" data-action="trigger-voice" data-code="${escapeHtml(code.code)}" title="Simuler la détection vocale de ce code">🎙️ Simuler Voix</button>`
            : ''
          }

          <button class="btn btn-xs btn-secondary" data-action="edit" data-id="${code.id}">✏ Éditer</button>
          <button class="btn btn-xs btn-danger" data-action="delete" data-id="${code.id}">🗑</button>
        </div>
      `;

      elCodesListContainer.appendChild(card);
    });
  }

  // Render Event Logs
  function renderLogs() {
    const logs = (currentState && currentState.logs) ? currentState.logs : [];
    elAdminLogsList.innerHTML = '';

    if (logs.length === 0) {
      elAdminLogsList.innerHTML = '<div class="empty-logs">Aucun événement récent.</div>';
      return;
    }

    logs.forEach(log => {
      const row = document.createElement('div');
      row.className = `log-item log-${log.type || 'info'}`;
      row.innerHTML = `
        <span class="log-time">${log.timestamp || ''}</span>
        <span class="log-msg">${escapeHtml(log.message)}</span>
      `;
      elAdminLogsList.appendChild(row);
    });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Code Form / Modal Management
  function openCodeModal(codeToEdit = null) {
    elCodeForm.reset();
    elRewardImageFile.value = '';
    elImagePreview.src = '';
    elImagePreview.style.display = 'none';
    elImagePlaceholder.style.display = 'block';
    elBtnRemoveImage.style.display = 'none';

    if (codeToEdit) {
      elCodeModalTitle.textContent = "Modifier le Code";
      elEditCodeId.value = codeToEdit.id;
      elCodeName.value = codeToEdit.name;
      elCodeVal.value = codeToEdit.code;
      
      const voiceMode = codeToEdit.voiceMode || (codeToEdit.isVoiceOnly ? 'voice_only' : 'none');
      const voiceRadio = elCodeForm.querySelector(`input[name="codeVoiceMode"][value="${voiceMode}"]`);
      if (voiceRadio) voiceRadio.checked = true;
      
      const radio = elCodeForm.querySelector(`input[name="rewardType"][value="${codeToEdit.rewardType}"]`);
      if (radio) radio.checked = true;

      elRewardTextInput.value = codeToEdit.rewardText || '';
      elRewardImageUrl.value = codeToEdit.rewardImage || '';

      if (codeToEdit.rewardImage) {
        elImagePreview.src = codeToEdit.rewardImage;
        elImagePreview.style.display = 'block';
        elImagePlaceholder.style.display = 'none';
        elBtnRemoveImage.style.display = 'inline-block';
      }
    } else {
      elCodeModalTitle.textContent = "Ajouter un Nouveau Code";
      elEditCodeId.value = '';
      const defaultVoiceRadio = elCodeForm.querySelector('input[name="codeVoiceMode"][value="none"]');
      if (defaultVoiceRadio) defaultVoiceRadio.checked = true;
      const defaultRadio = elCodeForm.querySelector('input[name="rewardType"][value="text"]');
      if (defaultRadio) defaultRadio.checked = true;
      elRewardImageUrl.value = '';
    }

    updateRewardFormVisibility();
    elCodeModal.classList.add('open');
  }

  function closeCodeModal() {
    elCodeModal.classList.remove('open');
  }

  function updateRewardFormVisibility() {
    const selectedType = elCodeForm.querySelector('input[name="rewardType"]:checked')?.value || 'text';
    if (selectedType === 'text') {
      elRewardTextGroup.style.display = 'block';
      elRewardImageGroup.style.display = 'none';
    } else if (selectedType === 'image') {
      elRewardTextGroup.style.display = 'none';
      elRewardImageGroup.style.display = 'block';
    } else {
      // both
      elRewardTextGroup.style.display = 'block';
      elRewardImageGroup.style.display = 'block';
    }
  }

  // Image Upload Handler
  elRewardImageFile.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Direct preview via FileReader
    const reader = new FileReader();
    reader.onload = (re) => {
      elImagePreview.src = re.target.result;
      elImagePreview.style.display = 'block';
      elImagePlaceholder.style.display = 'none';
      elBtnRemoveImage.style.display = 'inline-block';
    };
    reader.readAsDataURL(file);

    // Upload to server
    const formData = new FormData();
    formData.append('image', file);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success && data.url) {
        elRewardImageUrl.value = data.url;
      }
    } catch (err) {
      console.error('Upload failed:', err);
      alert('Erreur lors du téléversement de l\'image.');
    }
  });

  elBtnRemoveImage.addEventListener('click', () => {
    elRewardImageFile.value = '';
    elRewardImageUrl.value = '';
    elImagePreview.src = '';
    elImagePreview.style.display = 'none';
    elImagePlaceholder.style.display = 'block';
    elBtnRemoveImage.style.display = 'none';
  });

  // Radio type change listener
  elCodeForm.querySelectorAll('input[name="rewardType"]').forEach(r => {
    r.addEventListener('change', updateRewardFormVisibility);
  });

  // Code Form Submit
  elCodeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = elEditCodeId.value;
    const name = elCodeName.value.trim();
    const code = elCodeVal.value.trim();
    const voiceMode = elCodeForm.querySelector('input[name="codeVoiceMode"]:checked')?.value || 'none';
    const isVoiceOnly = (voiceMode === 'voice_only');
    const rewardType = elCodeForm.querySelector('input[name="rewardType"]:checked')?.value || 'text';
    const rewardText = elRewardTextInput.value.trim();
    const rewardImage = elRewardImageUrl.value.trim();

    if (!name || !code) {
      alert("Veuillez renseigner le nom et le code.");
      return;
    }

    if (id) {
      // Update existing
      sendWS({
        type: 'UPDATE_CODE',
        codeItem: {
          id,
          name,
          code,
          voiceMode,
          isVoiceOnly,
          rewardType,
          rewardText,
          rewardImage
        }
      });
    } else {
      // Add new
      sendWS({
        type: 'ADD_CODE',
        codeItem: {
          name,
          code,
          voiceMode,
          isVoiceOnly,
          rewardType,
          rewardText,
          rewardImage
        }
      });
    }

    closeCodeModal();
  });

  // Codes List Action Delegate
  elCodesListContainer.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const index = parseInt(btn.dataset.index, 10);

    if (action === 'edit') {
      const codeToEdit = currentState.codes.find(c => c.id === id);
      if (codeToEdit) openCodeModal(codeToEdit);
    } else if (action === 'delete') {
      if (confirm('Voulez-vous vraiment supprimer ce code ?')) {
        sendWS({ type: 'DELETE_CODE', id });
      }
    } else if (action === 'solve') {
      sendWS({ type: 'MANUAL_SOLVE', id });
    } else if (action === 'unsolve') {
      sendWS({ type: 'MANUAL_UNSOLVE', id });
    } else if (action === 'trigger-voice') {
      const codeVal = btn.dataset.code;
      if (codeVal) {
        sendWS({ type: 'SUBMIT_VOICE', transcript: codeVal });
      }
    } else if (action === 'move-up' && !isNaN(index) && index > 0) {
      const newCodes = [...currentState.codes];
      const temp = newCodes[index];
      newCodes[index] = newCodes[index - 1];
      newCodes[index - 1] = temp;
      sendWS({ type: 'REORDER_CODES', codes: newCodes });
    } else if (action === 'move-down' && !isNaN(index) && index < currentState.codes.length - 1) {
      const newCodes = [...currentState.codes];
      const temp = newCodes[index];
      newCodes[index] = newCodes[index + 1];
      newCodes[index + 1] = temp;
      sendWS({ type: 'REORDER_CODES', codes: newCodes });
    }
  });

  // Timer Controls
  elBtnTimerToggle.addEventListener('click', () => {
    if (currentState && currentState.isRunning) {
      sendWS({ type: 'PAUSE_TIMER' });
    } else {
      sendWS({ type: 'START_TIMER' });
    }
  });

  elBtnTimerReset.addEventListener('click', () => {
    if (confirm('Réinitialiser le chronomètre à la durée configurée ?')) {
      sendWS({ type: 'RESET_TIMER' });
    }
  });

  elBtnApplyDuration.addEventListener('click', () => {
    const minutes = Number(elInitialDuration.value);
    if (minutes > 0) {
      sendWS({ type: 'RESET_TIMER', minutes });
    }
  });

  // Quick Time Adjust (+1m, +5m, -1m, -5m)
  document.querySelectorAll('[data-adjust]').forEach(btn => {
    btn.addEventListener('click', () => {
      const seconds = Number(btn.dataset.adjust);
      sendWS({ type: 'ADJUST_TIME', seconds });
    });
  });

  // Quick Title Apply
  const elBtnSaveTitle = document.getElementById('btn-save-title');
  if (elBtnSaveTitle) {
    elBtnSaveTitle.addEventListener('click', () => {
      const gameTitle = elGameTitleInput.value.trim();
      if (!gameTitle) return;
      sendWS({
        type: 'UPDATE_SETTINGS',
        settings: { gameTitle }
      });
      elBtnSaveTitle.textContent = '✓ Appliqué';
      setTimeout(() => { elBtnSaveTitle.textContent = 'Appliquer'; }, 1500);
    });
  }

  elGameTitleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (elBtnSaveTitle) elBtnSaveTitle.click();
    }
  });

  // Settings Form Submit
  elSettingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const gameTitle = elGameTitleInput.value.trim();
    const penaltyMinutes = Number(elPenaltyInput.value);
    const sequentialOrder = elSequentialToggle.checked;
    const digitCount = Number(elDigitsCountSelect.value);

    sendWS({
      type: 'UPDATE_SETTINGS',
      settings: {
        gameTitle,
        penaltyMinutes,
        sequentialOrder,
        digitCount
      }
    });
    alert('Paramètres enregistrés avec succès !');
  });

  // Reset Entire Game
  elBtnResetGame.addEventListener('click', () => {
    if (confirm('Êtes-vous sûr de vouloir réinitialiser entièrement la partie (temps, énigmes, logs) ?')) {
      sendWS({ type: 'RESET_GAME' });
    }
  });

  // Modal open/close listeners
  elBtnOpenAddCode.addEventListener('click', () => openCodeModal(null));
  elBtnCloseCodeModal.addEventListener('click', closeCodeModal);
  elBtnCancelCode.addEventListener('click', closeCodeModal);

  // Clear Logs
  elBtnClearLogs.addEventListener('click', () => {
    if (currentState) {
      currentState.logs = [];
      renderLogs();
    }
  });

  // Network IP display
  async function loadNetworkInfo() {
    try {
      const res = await fetch('/api/network');
      const data = await res.json();
      if (data.ips && data.ips.length > 0) {
        const primaryIp = data.ips[0].ip;
        const playerUrl = `http://${primaryIp}:${data.port}`;
        elNetworkIpDisplay.textContent = playerUrl;
      } else {
        elNetworkIpDisplay.textContent = `http://localhost:${data.port || 3000}`;
      }
    } catch (e) {
      elNetworkIpDisplay.textContent = window.location.origin;
    }
  }

  elBtnCopyIp.addEventListener('click', () => {
    const text = elNetworkIpDisplay.textContent;
    navigator.clipboard.writeText(text).then(() => {
      elBtnCopyIp.textContent = 'Copié !';
      setTimeout(() => { elBtnCopyIp.textContent = 'Copier'; }, 2000);
    });
  });

  // Interactive Mic Tester on Admin
  const elBtnTestMic = document.getElementById('btn-test-mic');
  const elMicVuContainer = document.getElementById('mic-vu-container');
  const elVuFill = document.getElementById('vu-meter-fill');
  const elVuText = document.getElementById('vu-meter-text');
  let testAudioCtx = null;
  let testAnalyser = null;
  let testAnimId = null;

  if (elBtnTestMic) {
    elBtnTestMic.addEventListener('click', async () => {
      if (elMicVuContainer.style.display === 'block') {
        elMicVuContainer.style.display = 'none';
        elBtnTestMic.textContent = '🔊 Tester mon Micro';
        if (testAnimId) cancelAnimationFrame(testAnimId);
        return;
      }

      elMicVuContainer.style.display = 'block';
      elBtnTestMic.textContent = '⏹ Arrêter le Test';

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        testAudioCtx = new AudioCtx();
        const source = testAudioCtx.createMediaStreamSource(stream);
        testAnalyser = testAudioCtx.createAnalyser();
        testAnalyser.fftSize = 256;
        source.connect(testAnalyser);

        const dataArray = new Uint8Array(testAnalyser.frequencyBinCount);

        function updateVU() {
          testAnalyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          const pct = Math.min(100, Math.round((avg / 50) * 100));

          if (elVuFill) elVuFill.style.width = pct + '%';
          if (elVuText) {
            if (pct > 8) {
              elVuText.textContent = `🟢 Signal audio capté ! (Niveau sonore: ${pct}%) - Parlez maintenant`;
              elVuText.style.color = 'var(--accent-green)';
            } else {
              elVuText.textContent = 'En attente de son... (Parlez dans votre micro pour tester)';
              elVuText.style.color = 'var(--text-muted)';
            }
          }
          testAnimId = requestAnimationFrame(updateVU);
        }
        updateVU();

        // Also test browser SpeechRecognition on admin
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRec) {
          try {
            const adminRec = new SpeechRec();
            adminRec.lang = 'fr-FR';
            adminRec.interimResults = true;
            adminRec.onresult = (e) => {
              const text = e.results[e.results.length - 1][0].transcript;
              if (text && elVuText) {
                elVuText.textContent = `🎤 Mot détecté par le navigateur : "${text}"`;
                // Send to server
                sendWS({ type: 'SUBMIT_VOICE', transcript: text });
              }
            };
            adminRec.start();
          } catch (e) {}
        }
      } catch (err) {
        if (elVuText) {
          elVuText.textContent = `❌ Erreur micro : ${err.message}. Vérifiez que votre micro est bien branché et autorisé.`;
          elVuText.style.color = 'var(--accent-red)';
        }
      }
    });
  }

  // Init
  connectWebSocket();
  startLocalTimer();
  loadNetworkInfo();
})();
