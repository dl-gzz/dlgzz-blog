(() => {
  const model = workbuddyFirstTaskModel;
  const cfgLib = workbuddyFirstTaskConfig;
  const node = (id) => document.getElementById(id);

  const coursewareId = 'workbuddy-first-task';
  const MODE_LABELS = {
    ask: '💬 仅问答 Ask',
    plan: '🗺 计划 Plan',
    default: '⚡ 默认模式',
  };
  let config = cfgLib.normalizeConfig(
    window.__COURSEWARE_INLINE_CONFIG__ || cfgLib.defaultConfig()
  );
  let isPreview = false;
  let state = model.initialState('task-bar');
  let completionReported = false;
  let drawerOpen = false;
  let rightTab = 'artifact';
  let openPopover = null; // 'plus' | 'workspace' | 'perm' | null

  // Only the trusted board handles credentials; this lesson never receives a key.
  let liveMode = false;
  let hostAvailable = false;
  let hasPersonalKey = false;
  let hostSignedIn = false;
  let generation = 0;
  let aiLoading = false;
  let aiError = '';
  let chatTurns = []; // [{ role: 'user' | 'assistant', content, modelTag? }]
  let recentTitles = [];
  let liveArtifact = null;
  let liveWorkspaceFiles = null;

  const AUTHENTIC_SUGGESTIONS = [
    'AI 该加速还是放缓，双方在争什么',
    '盯住指数触及阈值时提醒我',
    '做一张常用 Excel 公式速查表',
  ];

  const isEmbedded = window.parent !== window;
  const hostOrigin = /^https?:$/.test(location.protocol) &&
    location.pathname === '/courseware/workbuddy-first-task/index.html'
    ? location.origin : null;
  const pendingExports = new Map();
  const pendingAi = new Map();

  function requestHostAiStatus() {
    if (isEmbedded && hostOrigin) {
      window.parent.postMessage({type: 'courseware:ai-status-request', coursewareId}, hostOrigin);
    }
  }

  // Synthesized subtle UI click / success chime
  let audioCtx = null;
  function playTone(kind) {
    if (!config.soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const tone = (f, delay, dur, vol = 0.07) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + delay);
        gain.gain.setValueAtTime(vol, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur);
      };
      if (kind === 'step') {
        tone(523, 0, 0.1, 0.08);
        tone(659, 0.05, 0.12, 0.07);
      } else if (kind === 'win') {
        [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.08, 0.22, 0.09));
      } else if (kind === 'warn') {
        tone(300, 0, 0.12, 0.06);
      }
    } catch {
      // Ignore autoplay restrictions.
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function clearConversation() {
    generation++;
    aiLoading = false;
    aiError = '';
    chatTurns = [];
    liveArtifact = null;
    liveWorkspaceFiles = null;
  }

  function closePopovers() {
    openPopover = null;
    node('plus-popover').hidden = true;
    node('workspace-popover').hidden = true;
    node('perm-popover').hidden = true;
    node('btn-plus-menu').setAttribute('aria-expanded', 'false');
    node('btn-workspace-menu').setAttribute('aria-expanded', 'false');
    node('btn-perm-menu').setAttribute('aria-expanded', 'false');
  }

  function togglePopover(name) {
    const next = openPopover === name ? null : name;
    closePopovers();
    if (!next) return;
    openPopover = next;
    if (next === 'plus') {
      node('plus-popover').hidden = false;
      node('btn-plus-menu').setAttribute('aria-expanded', 'true');
    } else if (next === 'workspace') {
      node('workspace-popover').hidden = false;
      node('btn-workspace-menu').setAttribute('aria-expanded', 'true');
    } else if (next === 'perm') {
      node('perm-popover').hidden = false;
      node('btn-perm-menu').setAttribute('aria-expanded', 'true');
    }
  }

  function renderApiPill() {
    const pill = node('btn-api-config');
    const label = node('wb-model-label');
    pill.classList.toggle('is-live', liveMode);
    label.textContent = liveMode ? 'DeepSeek · 真实 AI' : '离线练习';
  }

  function buildOfflineDemoReply(promptText) {
    const modePrefix =
      state.mode === 'ask'
        ? `【仅问答 Ask · 工作空间：${state.workspace}】\n只回答思路，不会修改你的本地文件。\n\n`
        : state.mode === 'plan'
          ? `【计划 Plan · 工作空间：${state.workspace}】\n我先为你列出分步执行计划，你确认后再动手：\n1. 梳理「${promptText.slice(0, 24)}」的原始素材与边界；\n2. 生成初稿结构并标注待确认信息；\n3. 输出最终结果供你人工验收。\n\n请回复“确认”或补充修改意见。`
          : `【默认模式 · 工作空间：${state.workspace} · ${state.permission === 'full' ? '允许完全访问' : '默认安全沙箱'}】\n`;

    if (state.mode === 'plan') return '【离线练习 · 示例回复】\n' + modePrefix;
    return `${modePrefix}已收到你的派工单：「${promptText}」。\n\n💡 当前处于离线演示模式；这条回复未调用模型。在白板中选择「启用 DeepSeek」可切换为在线对话。`;
  }

  function renderSimulator() {
    renderApiPill();

    // Active mode badge beside +
    const badge = node('active-mode-badge');
    if (state.mode !== 'default' || state.modeVisited) {
      badge.hidden = false;
      badge.textContent = MODE_LABELS[state.mode] || MODE_LABELS.default;
    } else {
      badge.hidden = true;
    }

    // Popover active item highlights
    document.querySelectorAll('#plus-popover [data-mode]').forEach((el) => {
      el.classList.toggle('is-selected', el.dataset.mode === state.mode);
    });
    document.querySelectorAll('#perm-popover [data-perm]').forEach((el) => {
      el.classList.toggle('is-selected', el.dataset.perm === state.permission);
    });

    // Workspace popover & label
    node('workspace-label').textContent = state.workspace;
    node('perm-label').textContent =
      state.permission === 'full' ? '允许完全访问' : '默认权限';

    node('workspace-popover').innerHTML = `
      <div class="wb-pop-head">工作空间是 AI 的办公桌</div>
      ${config.workspaces
        .map(
          (w) =>
            `<button type="button" class="wb-pop-item${w === state.workspace ? ' is-selected' : ''}" data-workspace="${escapeHtml(w)}"><strong>📁 ${escapeHtml(w)}</strong></button>`
        )
        .join('')}
    `;

    // Recent titles
    const recentList = node('wb-recent-list');
    if (recentTitles.length) {
      recentList.innerHTML = recentTitles
        .slice(0, 5)
        .map((t) => `<div class="wb-recent-item">${escapeHtml(t)}</div>`)
        .join('');
    } else {
      recentList.innerHTML =
        '<span class="wb-recent-empty">每个对话都是独立任务，互不串台</span>';
    }

    node('sim-body').classList.toggle('has-drawer', drawerOpen);

    // Move composer between Hero and Docked bottom
    const composerWrap = node('wb-composer-wrap');
    const heroEl = node('wb-hero');
    const feedEl = node('chat-feed');
    const dockSlot = node('wb-dock-slot');
    const threadTitle = node('wb-thread-title');
    const hasConversation = chatTurns.length > 0 || aiLoading || Boolean(aiError);

    if (hasConversation) {
      heroEl.hidden = true;
      feedEl.hidden = false;
      dockSlot.hidden = false;
      composerWrap.classList.add('is-docked');
      if (composerWrap.parentElement !== dockSlot) {
        dockSlot.appendChild(composerWrap);
      }
      const firstUser = chatTurns.find((t) => t.role === 'user');
      threadTitle.textContent = firstUser
        ? `${state.workspace} · ${firstUser.content.slice(0, 18)}${firstUser.content.length > 18 ? '…' : ''}`
        : state.workspace;

      const turnsHtml = chatTurns
        .map((turn) => {
          if (turn.role === 'user') {
            return `<div class="bubble user">${escapeHtml(turn.content)}</div>`;
          }
          return `
            <div class="bubble bot">
              <div class="bot-head">
                <span>WorkBuddy</span>
                <span class="bot-badge">${escapeHtml(turn.modelTag || state.selectedModelLabel)}</span>
              </div>
              <div style="white-space:pre-wrap">${escapeHtml(turn.content)}</div>
            </div>
          `;
        })
        .join('');

      const loadingHtml = aiLoading
        ? `<div class="bubble bot"><div class="ai-thinking"><span class="ai-spinner"></span>正在调用 DeepSeek 生成回答…</div></div>`
        : '';

      const errorHtml = aiError
        ? `<div class="ai-error-box">
            <div>⚠️ ${escapeHtml(aiError)}</div>
            <div class="ai-error-actions">
              <button type="button" id="btn-retry-key">🔑 检查 API Key</button>
            </div>
          </div>`
        : '';

      feedEl.innerHTML = `${turnsHtml}${loadingHtml}${errorHtml}`;
      node('btn-retry-key')?.addEventListener('click', openApiModal);
      feedEl.scrollTop = feedEl.scrollHeight;
    } else {
      heroEl.hidden = false;
      feedEl.hidden = true;
      dockSlot.hidden = true;
      composerWrap.classList.remove('is-docked');
      const suggestEl = node('wb-suggestions');
      if (composerWrap.parentElement !== heroEl) {
        heroEl.insertBefore(composerWrap, suggestEl);
      }
      threadTitle.textContent = '';

      suggestEl.innerHTML = AUTHENTIC_SUGGESTIONS.map(
        (text) =>
          `<button type="button" class="wb-suggest-pill" data-suggest="${escapeHtml(text)}">${escapeHtml(text)} ↗</button>`
      ).join('');
    }

    const input = node('task-input');
    input.disabled = aiLoading;
    input.placeholder = hasConversation
      ? liveMode
        ? `继续向 DeepSeek 追问…（Enter 发送）`
        : '继续追问，或点左上角「新建任务」开启互不串台的新对话…'
      : '今天帮你做些什么? @ 添加上下文，/调用技能与指令';
    node('btn-send').disabled = aiLoading;

    // Optional Right Drawer
    const tabArtifact = node('tab-artifact');
    const tabWorkspace = node('tab-workspace');
    tabArtifact.classList.toggle('is-active', rightTab === 'artifact');
    tabWorkspace.classList.toggle('is-active', rightTab === 'workspace');
    tabArtifact.setAttribute('aria-selected', String(rightTab === 'artifact'));
    tabWorkspace.setAttribute('aria-selected', String(rightTab === 'workspace'));

    const rBody = node('result-body');
    if (!liveArtifact) {
      rBody.innerHTML = '<p class="result-empty">发送对话后，整理记录会显示在这里。</p>';
    } else if (rightTab === 'artifact') {
      rBody.innerHTML = `
        <div class="artifact-card">
          <strong>📄 ${escapeHtml(liveArtifact.name)}</strong>
          <small>工作空间：${escapeHtml(state.workspace)} · ${escapeHtml(liveArtifact.size)}</small>
        </div>
        <div class="artifact-preview">${escapeHtml(liveArtifact.preview)}</div>
      `;
    } else {
      rBody.innerHTML = (liveWorkspaceFiles || [])
        .map(
          (f) => `<div class="ws-file"><code>${escapeHtml(f.name)}</code><small>${escapeHtml(f.desc)}</small></div>`
        )
        .join('');
    }
  }

  function renderGuide() {
    node('course-title').textContent = config.title;
    node('course-subtitle').textContent = config.subtitle;
    node('preview-pill').hidden = !isPreview;
    node('progress-text').textContent = state.completed
      ? '🏆 已掌握 5 / 5'
      : `进度 ${state.currentStep} / 5`;
    node('badge-pass').hidden = !state.completed;

    node('step-list').innerHTML = model.STEPS.map((step) => {
      const done = state.completed || step.id < state.currentStep;
      const current = !state.completed && step.id === state.currentStep;
      const icon = done ? '✅' : current ? '👉' : '○';
      return `<li class="step-item${done ? ' is-done' : ''}${current ? ' is-current' : ''}"><span>${icon}</span><span>${step.title}</span></li>`;
    }).join('');

    const activeStep = model.STEPS[state.currentStep - 1] || model.STEPS[0];
    node('focus-title').textContent = state.completed
      ? '🎉 已掌握「新建任务栏」整套派工流程！'
      : activeStep.title;
    node('focus-desc').textContent = state.completed
      ? '记住文章里的顺序：先选模式与空间，留好默认权限刹车，一个任务一个对话，继续自由提问试试吧！'
      : activeStep.guide;

    const conceptBox = node('concept-box');
    if (state.conceptMode === 'modes') {
      conceptBox.hidden = false;
      conceptBox.innerHTML =
        '<strong>🧭 模式三档（三种放手程度）</strong><br>先<strong>仅问答 Ask</strong>（只问不改文件）→ 再<strong>计划 Plan</strong>（先看路线再确认）→ 最后<strong>默认模式</strong>直接推进。';
    } else if (state.conceptMode === 'safety') {
      conceptBox.hidden = false;
      conceptBox.innerHTML =
        '<strong>🛡 工作空间 + 权限</strong><br>工作空间是 AI 的办公桌（周报/发票/素材分开建）；<strong>默认权限</strong>是安全刹车，任务越重要权限越要保守。';
    } else if (state.conceptMode === 'checklist') {
      conceptBox.hidden = false;
      conceptBox.innerHTML =
        '<strong>📋 新版派工单检查顺序</strong><br>1.输入目标 → 2.@上下文 → 3.模式 → 4.模型 → 5.工作空间 → 6.技能/连接器 → 7.权限。';
    } else {
      conceptBox.hidden = true;
    }

    document.querySelectorAll('.is-guide-target').forEach((el) => el.classList.remove('is-guide-target'));
    if (!state.completed && activeStep.highlight) {
      node(activeStep.highlight)?.classList.add('is-guide-target');
    }

    document.querySelectorAll('button[data-jump]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.jump) === state.currentStep));
    });
    document.querySelectorAll('button[data-concept]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.concept === state.conceptMode));
    });

    const soundBtn = node('toggle-sound');
    soundBtn.textContent = config.soundEnabled ? '🔊' : '🔇';
    soundBtn.setAttribute('aria-pressed', String(config.soundEnabled));
  }

  function render() {
    renderSimulator();
    renderGuide();
  }

  function commitState(next) {
    const justCompleted = !state.completed && next.completed;
    state = next;
    // Jumping between guide steps or restoring the configuration is not a new practice.
    if (justCompleted && !completionReported && isEmbedded && hostOrigin) {
      completionReported = true;
      window.parent.postMessage({
        type: 'courseware:sensor', coursewareId,
        event: 'courseware_complete', detail: 'demo_completed',
      }, hostOrigin);
    }
    return justCompleted;
  }

  function update(next, sound) {
    if (next === state) return;
    commitState(next);
    if (sound) playTone(sound);
    render();
  }

  function updateModelDialog() {
    const online = isEmbedded && hostOrigin && hostAvailable;
    node('api-inherited-tip').textContent = online
      ? !hostSignedIn ? '请先登录白板后使用在线对话。'
        : hasPersonalKey ? '将使用白板 AI 助手配置的个人 Key；课件不会读取或保存它。'
          : '将使用付费会员的平台额度。要用个人额度，请在白板底部 AI 助手 → API Key 中设置；默认不记住。'
      : '在正式白板中打开并登录可使用真实对话。本页可以完成全部离线练习。';
    node('btn-api-save').disabled = !online || !hostSignedIn;
    node('btn-open-board').hidden = Boolean(online);
    node('btn-api-save').setAttribute('aria-pressed', String(liveMode));
  }

  function openApiModal() {
    closePopovers();
    updateModelDialog();
    node('api-modal').hidden = false;
    requestHostAiStatus();
  }

  function callRealCoursewareAi(prompt, history) {
    if (!hostAvailable || !isEmbedded || !hostOrigin) {
      return Promise.reject(new Error('请在正式白板里打开课件后使用在线对话。'));
    }
    return new Promise((resolve, reject) => {
      const requestId = 'ai_' + Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
      const timer = setTimeout(() => {
        pendingAi.delete(requestId);
        reject(new Error('白板响应超时，请稍后重试'));
      }, 65000);
      pendingAi.set(requestId, {resolve, reject, timer});
      window.parent.postMessage({
        type: 'courseware:ai-request', coursewareId, requestId,
        prompt, history, mode: state.mode, workspace: state.workspace,
        permission: state.permission,
      }, hostOrigin);
    });
  }

  async function handleSend() {
    closePopovers();
    const input = node('task-input');
    const val = input.value.trim().slice(0, 1200);
    if (aiLoading) return;
    if (!val) {
      input.focus();
      playTone('warn');
      return;
    }
    const isFollowUp = chatTurns.length > 0;

    input.value = '';
    if (!isFollowUp) {
      const title = `${state.workspace} · ${val.slice(0, 10)}${val.length > 10 ? '…' : ''}`;
      recentTitles = [title, ...recentTitles.filter((t) => t !== title)].slice(0, 6);
    }

    const history = chatTurns.filter(t => t.online).slice(-8).map(({role, content}) => ({role, content: content.trim().slice(0, 1200)}));
    const turnGeneration = generation;
    chatTurns = [...chatTurns, { role: 'user', content: val, online: liveMode }];

    if (!liveMode) {
      const justCompleted = commitState(model.sendMessage(model.setDraftPrompt(state, val), val));
      const reply = buildOfflineDemoReply(val);
      chatTurns = [
        ...chatTurns,
        {
          role: 'assistant',
          content: reply,
          modelTag: `${state.selectedModelLabel} · ${MODE_LABELS[state.mode]}`,
        },
      ];
      liveArtifact = {
        name: `${state.workspace}-对话记录.md`,
        size: '8 KB',
        preview: reply,
      };
      liveWorkspaceFiles = [{ name: 'task-prompt.txt', desc: '原始派工单内容' }];
      playTone(justCompleted ? 'win' : 'step');
      render();
      input.focus();
      return;
    }

    // Real calls require the trusted board and an explicit opt-in.
    aiError = '';
    aiLoading = true;
    playTone('step');
    render();

    try {
      const reply = await callRealCoursewareAi(val, history);
      if (turnGeneration !== generation) return;
      const justCompleted = commitState(model.sendMessage(model.setDraftPrompt(state, val), val));
      chatTurns = [
        ...chatTurns,
        {
          role: 'assistant',
          content: reply,
          online: true,
          modelTag: `DeepSeek · ${MODE_LABELS[state.mode]}`,
        },
      ];
      liveArtifact = { name: 'WorkBuddy-对话整理.md', size: Math.max(1, Math.ceil(new Blob([reply]).size / 1024)) + ' KB', preview: reply };
      liveWorkspaceFiles = [{name:'reply-output.md', desc:'本次在线回复的练习记录'}];
      aiLoading = false;
      playTone(justCompleted ? 'win' : 'step');
      render();
      input.focus();
    } catch (err) {
      if (turnGeneration !== generation) return;
      aiLoading = false;
      aiError = err instanceof Error ? err.message : '调用失败，请检查白板 AI 设置';
      playTone('warn');
      render();
    }
  }

  // Event bindings
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.wb-popover-anchor')) closePopovers();
  });

  node('btn-plus-menu').addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover('plus');
  });
  node('plus-popover').addEventListener('click', (e) => {
    const item = e.target.closest('button[data-mode]');
    if (!item) return;
    closePopovers();
    update(model.selectMode(state, item.dataset.mode), 'step');
  });

  node('btn-workspace-menu').addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover('workspace');
  });
  node('workspace-popover').addEventListener('click', (e) => {
    const item = e.target.closest('button[data-workspace]');
    if (!item) return;
    closePopovers();
    update(model.selectWorkspace(state, item.dataset.workspace), 'step');
  });

  node('btn-perm-menu').addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover('perm');
  });
  node('perm-popover').addEventListener('click', (e) => {
    const item = e.target.closest('button[data-perm]');
    if (!item) return;
    closePopovers();
    update(model.selectPermission(state, item.dataset.perm), 'step');
  });

  node('btn-new-task').addEventListener('click', () => {
    closePopovers();
    const prevCompleted = state.completed;
    clearConversation();
    node('task-input').value = '';
    const next = model.startNewChat(state);
    update(next, !prevCompleted && next.completed ? 'win' : 'step');
    node('task-input').focus();
  });

  node('btn-toggle-drawer').addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    renderSimulator();
  });
  node('tab-artifact').addEventListener('click', () => {
    rightTab = 'artifact';
    renderSimulator();
  });
  node('tab-workspace').addEventListener('click', () => {
    rightTab = 'workspace';
    renderSimulator();
  });

  node('btn-api-config').addEventListener('click', openApiModal);

  node('btn-api-save').addEventListener('click', () => {
    if (!hostAvailable || !hostSignedIn || !isEmbedded || !hostOrigin) return;
    liveMode = true;
    state = model.selectModel(state, 'DeepSeek · 真实 AI');
    node('api-modal').hidden = true;
    playTone('step');
    render();
    node('task-input').focus();
  });

  node('btn-api-demo').addEventListener('click', () => {
    liveMode = false;
    state = model.selectModel(state, '离线练习');
    node('api-modal').hidden = true;
    playTone('step');
    render();
    node('task-input').focus();
  });

  node('wb-category-row').addEventListener('click', (e) => {
    const pill = e.target.closest('button[data-cat]');
    if (!pill) return;
    document.querySelectorAll('.wb-cat-pill').forEach((p) => p.classList.remove('is-selected'));
    pill.classList.add('is-selected');
  });

  node('wb-suggestions').addEventListener('click', (e) => {
    const pill = e.target.closest('button[data-suggest]');
    if (!pill) return;
    const text = pill.dataset.suggest || '';
    const input = node('task-input');
    input.value = text;
    state = model.setDraftPrompt(state, text);
    input.focus();
  });

  node('task-input').addEventListener('input', (e) => {
    state = model.setDraftPrompt(state, e.target.value);
  });

  node('task-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !node('btn-send').disabled) {
      e.preventDefault();
      handleSend();
    }
  });

  node('btn-send').addEventListener('click', handleSend);

  document.querySelectorAll('button[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closePopovers();
      const stepId = Number(btn.dataset.jump);
      clearConversation();
      node('task-input').value = '';
      update(model.jumpToStep(state, stepId));
    });
  });

  document.querySelectorAll('button[data-concept]').forEach((btn) => {
    btn.addEventListener('click', () => update(model.setConceptMode(state, btn.dataset.concept)));
  });

  node('reset').addEventListener('click', () => {
    completionReported = false;
    closePopovers();
    clearConversation();
    recentTitles = [];
    drawerOpen = false;
    node('task-input').value = '';
    update(model.initialState('task-bar'), 'step');
  });

  node('toggle-sound').addEventListener('click', () => {
    config = { ...config, soundEnabled: !config.soundEnabled };
    renderGuide();
  });

  // Export & Whiteboard Host Relay
  function safeFilename(base, ext) {
    const cleaned = String(base || 'WorkBuddy新建任务栏')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 48);
    return `${cleaned || 'WorkBuddy新建任务栏'}.${ext}`;
  }

  function triggerDirectDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function requestHostExport(format, filename, extraPayload) {
    const status = node('export-status');
    const requestId = `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    status.textContent = '正在请求白板打包并下载，请稍候…';
    status.hidden = false;
    const timer = setTimeout(() => {
      if (!pendingExports.has(requestId)) return;
      pendingExports.delete(requestId);
      status.textContent = '当前嵌入环境未响应下载请求，请单独打开课件页下载，或复制规格包。';
    }, 5000);
    pendingExports.set(requestId, { timer, status });
    window.parent.postMessage(
      {
        type: 'courseware:export-request',
        requestId,
        coursewareId,
        format,
        filename,
        config,
        ...extraPayload,
      },
      hostOrigin
    );
  }

  node('open-export').addEventListener('click', () => {
    closePopovers();
    node('export-status').hidden = true;
    node('export-modal').hidden = false;
  });
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      node(btn.dataset.close).hidden = true;
    });
  });

  node('download-html-btn').addEventListener('click', async () => {
    const filename = safeFilename(config.title, 'html');
    if (isEmbedded && hostOrigin) {
      requestHostExport('html', filename, {});
      return;
    }
    const status = node('export-status');
    try {
      const [templateHtml, css, configJs, modelJs, lessonJs] = await Promise.all([
        fetch('index.html').then((r) => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        }),
        fetch('lesson.css').then((r) => r.text()),
        fetch('config.js').then((r) => r.text()),
        fetch('model.js').then((r) => r.text()),
        fetch('lesson.js').then((r) => r.text()),
      ]);
      const html = cfgLib.buildStandaloneHtml(
        templateHtml,
        { css, configJs, modelJs, lessonJs },
        config
      );
      triggerDirectDownload(filename, html, 'text/html;charset=utf-8');
      status.textContent = `已生成并下载离线单文件：${filename}！`;
      status.hidden = false;
    } catch {
      status.textContent = '当前环境无法读取本地脚本，请通过白板或 http://localhost 打开后再下载。';
      status.hidden = false;
    }
  });

  node('copy-agent-md-btn').addEventListener('click', async () => {
    const md = cfgLib.buildAgentPromptPack(config);
    const status = node('export-status');
    try {
      await navigator.clipboard.writeText(md);
      status.textContent = '已复制规格包，可交给你自己的智能体继续备课。';
    } catch {
      status.textContent = '当前环境限制剪贴板写入，请点击右侧「下载 .md 规格包」。';
    }
    status.hidden = false;
  });

  node('download-agent-md-btn').addEventListener('click', () => {
    const md = cfgLib.buildAgentPromptPack(config);
    const filename = safeFilename(`${config.title}-智能体规格包`, 'md');
    if (isEmbedded && hostOrigin) {
      requestHostExport('markdown', filename, { markdown: md });
      return;
    }
    triggerDirectDownload(filename, md, 'text/markdown;charset=utf-8');
    const status = node('export-status');
    status.textContent = `已下载跨智能体规格包：${filename}。`;
    status.hidden = false;
  });

  window.addEventListener('message', (event) => {
    if (!isEmbedded || !hostOrigin || event.source !== window.parent || event.origin !== hostOrigin) return;
    const payload = event.data;
    if (!payload || typeof payload !== 'object') return;

    if (payload.type === 'courseware:ai-status') {
      hostAvailable = true;
      hasPersonalKey = payload.hasKey === true;
      hostSignedIn = payload.signedIn === true;
      if (!hostSignedIn) liveMode = false;
      updateModelDialog();
      renderApiPill();
      return;
    }

    if (payload.type === 'courseware:ai-result' && typeof payload.requestId === 'string') {
      const entry = pendingAi.get(payload.requestId);
      if (!entry) return;
      clearTimeout(entry.timer);
      pendingAi.delete(payload.requestId);
      const reply = payload.message ?? payload.result?.reply;
      if (payload.ok === true && typeof reply === 'string' && reply.trim()) {
        entry.resolve(reply.slice(0, 24000));
      } else {
        entry.reject(new Error(typeof payload.error === 'string' ? payload.error.slice(0, 300) : 'DeepSeek 没有返回可用结果。'));
      }
      return;
    }

    if (payload.type === 'courseware:export-result' && typeof payload.requestId === 'string') {
      const entry = pendingExports.get(payload.requestId);
      if (!entry) return;
      clearTimeout(entry.timer);
      pendingExports.delete(payload.requestId);
      entry.status.textContent = payload.ok
        ? payload.message || '下载已完成！'
        : `下载失败：${payload.error || '请稍后重试'}`;
      entry.status.hidden = false;
      return;
    }

    if (payload.type === 'courseware:preview-config' && payload.config) {
      config = cfgLib.normalizeConfig(payload.config, config);
      isPreview = true;
      state = model.initialState('task-bar');
      node('task-input').value = '';
      clearConversation();
      render();
    } else if (payload.type === 'courseware:restore-default') {
      config = cfgLib.defaultConfig();
      isPreview = false;
      state = model.initialState('task-bar');
      node('task-input').value = '';
      clearConversation();
      render();
    }
  });

  requestHostAiStatus();
  render();
})();
