(() => {
  const model = workbuddyAutomationModel;
  const cfgLib = workbuddyAutomationConfig;
  const node = (id) => document.getElementById(id);

  let config = cfgLib.normalizeConfig(
    window.__COURSEWARE_INLINE_CONFIG__ || cfgLib.defaultConfig()
  );
  let isPreview = false;
  let state = model.initialState();
  let completionReported = false;
  let runningTaskId = null;
  let learnerTracker = { wrongQuizCount: 0, riskyGuardrailCount: 0 };

  function emitSensor(event, detail) {
    if (!isEmbedded) return;
    try {
      window.parent.postMessage(
        {
          type: 'courseware:sensor',
          coursewareId: config.id || 'workbuddy-automation',
          event,
          detail,
        },
        '*'
      );
    } catch {
      // Ignore.
    }
  }

  // Optional real DeepSeek BYOK check from whiteboard host
  let hostAiAvailable = false;
  let hostAiProvider = 'deepseek';
  const isEmbedded = (() => {
    try {
      return window.parent && window.parent !== window;
    } catch {
      return true;
    }
  })();
  const pendingExports = new Map();
  const pendingAi = new Map();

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
        tone(280, 0, 0.14, 0.07);
      }
    } catch {
      // Ignore autoplay restrictions.
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function callHostDeepSeekTrial(task) {
    return new Promise((resolve, reject) => {
      const requestId = `auto_ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const timer = setTimeout(() => {
        if (!pendingAi.has(requestId)) return;
        pendingAi.delete(requestId);
        reject(new Error('timeout'));
      }, 40000);
      pendingAi.set(requestId, { resolve, reject, timer });
      window.parent.postMessage(
        {
          type: 'courseware:ai-request',
          requestId,
          coursewareId: config.id || 'workbuddy-automation',
          prompt: `请作为 WorkBuddy 定时任务执行器，按以下工作说明书生成一次试跑输出（末尾附上简短变更日志）：\n任务名：${task.name}\n工作空间：${task.workspace}\n安全约束：${task.safeCopyOnly ? '仅生成副本，绝不覆盖原文件' : '允许改写'}\n工作说明书：${task.prompt}`,
          mode: 'default',
          workspace: task.workspace,
          permission: task.safeCopyOnly ? 'sandbox' : 'full',
          provider: hostAiProvider,
        },
        '*'
      );
    });
  }

  async function runTrial(taskId) {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return;
    if (!state.pcOnline) {
      playTone('warn');
      alert('当前模拟电脑处于「休眠」状态，请先点左下角恢复电脑在线后再手动试跑！');
      return;
    }

    if (isEmbedded && hostAiAvailable) {
      runningTaskId = taskId;
      renderSimulator();
      try {
        const res = await callHostDeepSeekTrial(task);
        runningTaskId = null;
        update(
          model.recordTrialRun(
            state,
            taskId,
            res.result?.reply || task.sampleOutput,
            `${res.providerLabel || 'DeepSeek'} 真实试跑`
          ),
          'step'
        );
        return;
      } catch {
        runningTaskId = null;
      }
    }

    update(model.recordTrialRun(state, taskId, task.sampleOutput, '内置排班演练引擎'), 'step');
  }

  function renderGuardMeter() {
    const promptVal = node('f-prompt').value;
    const safeCopy = node('f-safe').checked;
    const schedule = node('f-schedule').value;
    const g = model.evaluatePromptGuardrails(promptVal, safeCopy, schedule);
    const box = node('guard-meter');
    box.classList.toggle('is-warn', g.warnings.length > 0);
    if (g.warnings.length === 0) {
      box.innerHTML = `<strong>✅ 工作说明书体检满分（${g.score}/${g.maxScore}）：目标清晰、格式明确、安全护栏已开启！</strong>`;
    } else {
      box.innerHTML = `<strong>⚠️ 说明书体检（${g.score}/${g.maxScore}）</strong><div>${g.warnings
        .map((w) => `• ${escapeHtml(w)}`)
        .join('<br>')}</div>`;
    }
  }

  function renderSimulator() {
    // PC power toggle
    const powerBtn = node('btn-pc-power');
    powerBtn.classList.toggle('is-online', state.pcOnline);
    powerBtn.classList.toggle('is-offline', !state.pcOnline);
    node('pc-power-label').textContent = state.pcOnline
      ? '💻 电脑在线 · 运行中'
      : '💤 电脑休眠 / 离线';
    node('pc-power-hint').textContent = state.pcOnline
      ? '客户端在线，到点会自动触发任务'
      : '客户端未运行，到点将错过触发！';

    node('ai-mode-badge').textContent = hostAiAvailable
      ? 'DeepSeek 真实试跑已就绪'
      : '离线演练引擎';

    node('clock-display').textContent = `🕒 ${state.clockLabel}`;
    node('btn-fast-forward').disabled = state.tasks.length === 0;
    node('task-count').textContent = String(state.tasks.length);
    node('log-count').textContent = String(state.logs.length);

    const isSched = state.activeView === 'schedule';
    node('tab-schedule').classList.toggle('is-active', isSched);
    node('tab-logs').classList.toggle('is-active', !isSched);
    node('view-schedule').hidden = !isSched;
    node('view-logs').hidden = isSched;

    // Render tasks
    const taskList = node('task-list');
    if (state.tasks.length === 0) {
      taskList.innerHTML = `
        <div class="empty-state">
          <h3>排班表还是空的</h3>
          <p>自动化就是“给数字员工排班”。点击右上角「＋ 添加定时任务」，把一份重复性工作写成清晰的工作说明书吧！</p>
        </div>
      `;
    } else {
      taskList.innerHTML = state.tasks
        .map((t, idx) => {
          const isRunning = runningTaskId === t.id;
          return `
            <article class="task-card">
              <div class="task-head">
                <div class="task-title-row">
                  <strong>${escapeHtml(t.name)}</strong>
                  <span class="pill is-blue">🕒 ${escapeHtml(model.SCHEDULE_LABELS[t.schedule] || t.schedule)}</span>
                  <span class="pill">📁 ${escapeHtml(t.workspace)}</span>
                  ${t.pushMiniProgram ? '<span class="pill is-green">📱 推送小程序</span>' : ''}
                  ${t.safeCopyOnly ? '<span class="pill is-green">🛡 仅写副本</span>' : '<span class="pill is-warn">⚠️ 允许改写原文件</span>'}
                </div>
                <span class="pill">${t.enabled ? '已启用' : '已暂停'} · 已跑 ${t.runCount} 次</span>
              </div>
              <div class="task-prompt">${escapeHtml(t.prompt)}</div>
              <div class="task-actions">
                <span style="font-size:12px;color:#6b7280">${t.trialVerified ? '✅ 已通过手动试跑验收' : '⏳ 建议先点「手动试跑」验收一次'}</span>
                <div class="task-btn-row">
                  <button type="button" ${idx === 0 ? 'id="btn-trial-first"' : ''} data-trial="${escapeHtml(t.id)}" class="primary-btn" ${isRunning ? 'disabled' : ''}>
                    ${isRunning ? '⏳ DeepSeek 试跑中…' : '▶ 手动试跑'}
                  </button>
                  <button type="button" data-toggle="${escapeHtml(t.id)}">${t.enabled ? '暂停' : '启用'}</button>
                </div>
              </div>
            </article>
          `;
        })
        .join('');
    }

    // Render logs
    const logList = node('log-list');
    if (state.logs.length === 0) {
      logList.innerHTML = `
        <div class="empty-state">
          <h3>暂无执行记录</h3>
          <p>试跑一次任务，或点击「⏩ 快进到触发点」，执行结果与小程序推送会实时显示在这里。</p>
        </div>
      `;
    } else {
      logList.innerHTML = state.logs
        .map((l) => {
          const cardCls =
            l.status === 'missed_offline'
              ? ' is-missed'
              : l.status === 'warn'
                ? ' is-warn'
                : '';
          const statusBadge =
            l.status === 'missed_offline'
              ? '<span class="pill is-warn">⏸ 客户端离线 · 错过触发</span>'
              : l.triggerType === 'manual_trial'
                ? `<span class="pill is-blue">▶ 手动试跑 · ${escapeHtml(l.sourceLabel)}</span>`
                : '<span class="pill is-green">✅ 到点自动执行</span>';
          return `
            <article class="log-card${cardCls}">
              <div class="log-head">
                <strong>${escapeHtml(l.taskName)} · 📁 ${escapeHtml(l.workspace)}</strong>
                <div>${statusBadge} <span class="pill">🕒 ${escapeHtml(l.time)}</span></div>
              </div>
              ${l.riskWarning ? `<div class="risk-banner">⚠️ ${escapeHtml(l.riskWarning)}</div>` : ''}
              <div class="log-output">${escapeHtml(l.output)}</div>
              ${
                l.pushedToPhone
                  ? `<div class="phone-push"><strong>📱 WorkBuddy 微信小程序 · 新结果已送达</strong><span>「${escapeHtml(l.taskName)}」已在 ${escapeHtml(l.time)} 执行完成，点击手机即可直接验收结果。</span></div>`
                  : ''
              }
            </article>
          `;
        })
        .join('');
    }
  }

  function renderGuide() {
    node('course-title').textContent = config.title;
    node('course-subtitle').textContent = config.subtitle;
    node('preview-pill').hidden = !isPreview;
    node('progress-text').textContent = state.quizPassed
      ? '🏆 已通关 5 / 5'
      : `进度 ${state.currentStep} / 5`;
    node('badge-pass').hidden = !state.quizPassed;

    node('step-list').innerHTML = model.STEPS.map((step) => {
      const done = state.quizPassed || step.id < state.currentStep;
      const current = !state.quizPassed && step.id === state.currentStep;
      const icon = done ? '✅' : current ? '👉' : '○';
      return `<li class="step-item${done ? ' is-done' : ''}${current ? ' is-current' : ''}"><span>${icon}</span><span>${step.title}</span></li>`;
    }).join('');

    const activeStep = model.STEPS[state.currentStep - 1] || model.STEPS[0];
    node('focus-title').textContent = state.quizPassed
      ? '🎉 恭喜通关！你已经掌握 WorkBuddy 自动化排班'
      : activeStep.title;
    node('focus-desc').textContent = state.quizPassed
      ? '记住金句：会用 AI 的人，不天天催重复工作；把重复动作排进班表，先低频试跑、留好护栏，只在结果送来时验收！'
      : activeStep.guide;

    // Show safety quiz once step 5 is reached and PC is back online
    node('safety-quiz').hidden = !(state.currentStep === 5 && state.pcOnline);

    const conceptBox = node('concept-box');
    if (state.conceptMode === 'conditions') {
      conceptBox.hidden = false;
      conceptBox.innerHTML =
        '<strong>📋 适合自动化的 3 个条件</strong><br>1. 周期固定；2. 目标明确；3. 结果容易验收。目标模糊或高风险任务不要急着自动化。';
    } else if (state.conceptMode === 'guardrails') {
      conceptBox.hidden = false;
      conceptBox.innerHTML =
        '<strong>🛡 无人值守安全护栏</strong><br>先手动试跑 → 低频验证 → 再放大频率；涉及写入/删除/外发必须“只生成副本 + 保留可追溯日志”。';
    } else if (state.conceptMode === 'local_client') {
      conceptBox.hidden = false;
      conceptBox.innerHTML =
        '<strong>💻 本地客户端前提</strong><br>自动化不是云端神秘机器人，它保存在本地客户端里：电脑关机、休眠或客户端退出时，任务不会触发！';
    } else {
      conceptBox.hidden = true;
    }

    document.querySelectorAll('.is-guide-target').forEach((el) => el.classList.remove('is-guide-target'));
    if (!state.quizPassed) {
      let targetId = activeStep.highlight;
      if (state.currentStep === 4 && !state.pcOnline) targetId = 'btn-fast-forward';
      if (state.currentStep === 5 && state.pcOnline) targetId = '';
      if (targetId) node(targetId)?.classList.add('is-guide-target');
    }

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

  function update(next, sound) {
    if (next === state) return;
    const justPassed = !state.quizPassed && next.quizPassed;
    state = next;
    if (justPassed && !completionReported) {
      completionReported = true;
      emitSensor('courseware_complete', 'quiz_passed');
    }
    if (sound) playTone(sound);
    render();
  }

  function fillModalTemplate(tpl) {
    node('f-name').value = tpl.name;
    node('f-workspace').value = tpl.workspace;
    node('f-schedule').value = tpl.schedule;
    node('f-prompt').value = tpl.prompt;
    node('f-push').checked = tpl.pushMiniProgram;
    node('f-safe').checked = tpl.safeCopyOnly;
    renderGuardMeter();
  }

  function openAddModal() {
    node('tpl-buttons').innerHTML = config.templates
      .map(
        (t) =>
          `<button type="button" data-tpl="${escapeHtml(t.id)}">${escapeHtml(t.name)}</button>`
      )
      .join('');
    fillModalTemplate(config.templates[0]);
    node('add-modal').hidden = false;
  }

  // Event bindings
  node('btn-add-auto').addEventListener('click', openAddModal);
  node('tpl-buttons').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tpl]');
    if (!btn) return;
    const tpl = config.templates.find((t) => t.id === btn.dataset.tpl);
    if (tpl) fillModalTemplate(tpl);
  });
  ['f-prompt', 'f-safe', 'f-schedule'].forEach((id) => {
    node(id).addEventListener('input', renderGuardMeter);
    node(id).addEventListener('change', renderGuardMeter);
  });

  node('btn-save-task').addEventListener('click', () => {
    const matchedTpl = config.templates.find((t) => t.name === node('f-name').value.trim());
    const draft = {
      name: node('f-name').value.trim(),
      workspace: node('f-workspace').value,
      schedule: node('f-schedule').value,
      prompt: node('f-prompt').value.trim(),
      pushMiniProgram: node('f-push').checked,
      safeCopyOnly: node('f-safe').checked,
      sampleOutput: matchedTpl?.sampleOutput || '',
    };
    const guard = model.evaluatePromptGuardrails(
      draft.prompt,
      draft.safeCopyOnly,
      draft.schedule
    );
    if (guard.warnings.length > 0) learnerTracker.riskyGuardrailCount++;
    node('add-modal').hidden = true;
    update(model.addTask(state, draft), 'step');
  });

  node('task-list').addEventListener('click', (e) => {
    const trialBtn = e.target.closest('button[data-trial]');
    if (trialBtn) {
      void runTrial(trialBtn.dataset.trial);
      return;
    }
    const toggleBtn = e.target.closest('button[data-toggle]');
    if (toggleBtn) {
      update(model.toggleTask(state, toggleBtn.dataset.toggle), 'step');
    }
  });

  node('btn-fast-forward').addEventListener('click', () => {
    const next = model.fastForwardClock(state);
    update(next, state.pcOnline ? 'step' : 'warn');
  });

  node('btn-pc-power').addEventListener('click', () => {
    update(model.togglePcPower(state), 'step');
  });

  node('tab-schedule').addEventListener('click', () => update(model.setView(state, 'schedule')));
  node('tab-logs').addEventListener('click', () => update(model.setView(state, 'logs')));

  node('quick-add-template').addEventListener('click', () => {
    update(model.addTask(state, config.templates[0]), 'step');
  });
  node('quick-toggle-sleep').addEventListener('click', () => {
    update(model.togglePcPower(state), 'step');
  });
  node('quick-open-logs').addEventListener('click', () => {
    update(model.setView(state, 'logs'));
  });

  document.querySelectorAll('button[data-quiz]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = model.answerQuiz(state, btn.dataset.quiz);
      const fb = node('quiz-feedback');
      fb.textContent = res.feedback;
      fb.classList.toggle('is-pass', res.passed);
      fb.hidden = false;
      if (!res.passed) {
        learnerTracker.wrongQuizCount++;
      }
      update(res.state, res.passed ? 'win' : 'warn');
    });
  });

  document.querySelectorAll('button[data-concept]').forEach((btn) => {
    btn.addEventListener('click', () => update(model.setConceptMode(state, btn.dataset.concept)));
  });

  node('reset').addEventListener('click', () => {
    completionReported = false;
    node('quiz-feedback').hidden = true;
    update(model.initialState(), 'step');
  });

  node('toggle-sound').addEventListener('click', () => {
    config = { ...config, soundEnabled: !config.soundEnabled };
    renderGuide();
  });

  // Export & Whiteboard Host Relay
  function safeFilename(base, ext) {
    const cleaned = String(base || 'WorkBuddy自动化排班台')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 48);
    return `${cleaned || 'WorkBuddy自动化排班台'}.${ext}`;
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
        coursewareId: config.id || 'workbuddy-automation',
        format,
        filename,
        config,
        ...extraPayload,
      },
      '*'
    );
  }

  node('open-export').addEventListener('click', () => {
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
    if (isEmbedded) {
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
      status.textContent = '已复制跨智能体规格包！';
    } catch {
      status.textContent = '当前环境限制剪贴板写入，请点击「下载 .md 规格包」。';
    }
    status.hidden = false;
  });

  node('download-agent-md-btn').addEventListener('click', () => {
    const md = cfgLib.buildAgentPromptPack(config);
    const filename = safeFilename(`${config.title}-智能体规格包`, 'md');
    if (isEmbedded) {
      requestHostExport('markdown', filename, { markdown: md });
      return;
    }
    triggerDirectDownload(filename, md, 'text/markdown;charset=utf-8');
    const status = node('export-status');
    status.textContent = `已下载跨智能体规格包：${filename}。`;
    status.hidden = false;
  });

  node('copy-memory-btn').addEventListener('click', async () => {
    const md = cfgLib.buildLearnerMemoryMarkdown(config, state, learnerTracker);
    const status = node('export-status');
    emitSensor('courseware_remix_or_export', 'copy_learner_memory');
    try {
      await navigator.clipboard.writeText(md);
      status.textContent = '已复制你的学习短板记忆！可直接粘贴给 WorkBuddy 或存进资料库。';
    } catch {
      status.textContent = '当前环境限制剪贴板写入，请点击右侧「下载学习记忆 .md」。';
    }
    status.hidden = false;
  });

  node('download-memory-btn').addEventListener('click', () => {
    const md = cfgLib.buildLearnerMemoryMarkdown(config, state, learnerTracker);
    const filename = safeFilename(`learning-memory-${config.id || 'workbuddy-automation'}`, 'md');
    if (isEmbedded) {
      // Whiteboard host records courseware_remix_or_export once upon completing the download.
      requestHostExport('markdown', filename, { markdown: md });
      return;
    }
    triggerDirectDownload(filename, md, 'text/markdown;charset=utf-8');
    const status = node('export-status');
    status.textContent = `已下载学习短板记忆：${filename}（可直接放进 WorkBuddy 工作空间）。`;
    status.hidden = false;
  });

  window.addEventListener('message', (event) => {
    const payload = event.data;
    if (!payload || typeof payload !== 'object') return;
    if (payload.type === 'courseware:ai-status') {
      hostAiAvailable = Boolean(payload.hasKey);
      hostAiProvider = typeof payload.provider === 'string' ? payload.provider : 'deepseek';
      renderSimulator();
      return;
    }
    if (payload.type === 'courseware:ai-result' && typeof payload.requestId === 'string') {
      const entry = pendingAi.get(payload.requestId);
      if (!entry) return;
      clearTimeout(entry.timer);
      pendingAi.delete(payload.requestId);
      if (payload.ok) entry.resolve(payload);
      else entry.reject(new Error(payload.error || 'AI error'));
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
      state = model.initialState();
      render();
    } else if (payload.type === 'courseware:restore-default') {
      config = cfgLib.defaultConfig();
      isPreview = false;
      state = model.initialState();
      render();
    }
  });

  if (isEmbedded) {
    try {
      window.parent.postMessage({ type: 'courseware:ai-status-request' }, '*');
    } catch {
      // Ignore.
    }
  }

  render();
})();
