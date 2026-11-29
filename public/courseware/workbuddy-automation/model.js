// Pure state machine for WorkBuddy 自动化微模拟（配套《WorkBuddy 的自动化介绍》）.
// Classic script: works in sandbox="allow-scripts" iframes and Node unit tests.
const workbuddyAutomationModel = (() => {
  const STEPS = [
    {
      id: 1,
      key: 'create_task',
      title: '第 1 步 · 填写工作说明书并排班',
      guide: '点击右上角「＋ 添加定时任务」，选好模板或填好提示词与安全护栏，把第一个数字员工排进班表。',
      highlight: 'btn-add-auto',
    },
    {
      id: 2,
      key: 'manual_trial',
      title: '第 2 步 · 先低频「手动试跑」验收',
      guide: '按文章原则“先试跑再放大”：点击任务卡片上的「▶ 手动试跑」，先验收一次输出是否符合预期。',
      highlight: 'btn-trial-first',
    },
    {
      id: 3,
      key: 'clock_trigger',
      title: '第 3 步 · 快进时钟触发 & 看小程序推送',
      guide: '点击顶栏「⏩ 快进到触发点」，看系统到点自动上班，并在执行记录里查收手机小程序推送。',
      highlight: 'btn-fast-forward',
    },
    {
      id: 4,
      key: 'sleep_boundary',
      title: '第 4 步 · 验证「电脑休眠」边界',
      guide: '点击左下角把电脑切换为「💤 电脑休眠」，再点一次「⏩ 快进到触发点」，亲眼验证本地客户端离线不会触发！',
      highlight: 'btn-pc-power',
    },
    {
      id: 5,
      key: 'safety_quiz',
      title: '第 5 步 · 无人值守安全验收',
      guide: '点左下角恢复电脑在线，再完成下方一道「无人值守安全边界」实战小确认即可通关！',
      highlight: 'btn-pc-power',
    },
  ];

  const SCHEDULE_LABELS = {
    once_trial: '低频试跑（先跑1次）',
    daily_0800: '每天 08:00',
    weekly_fri_1700: '每周五 17:00',
    hourly_risk: '每小时（高频慎用）',
  };

  function evaluatePromptGuardrails(promptText, safeCopyOnly, schedule) {
    const text = String(promptText || '').trim();
    const checks = {
      clearGoal: text.length >= 24,
      hasFormat: /markdown|表格|清单|摘要|简报|报告|副本|条/i.test(text),
      safeBoundary: Boolean(safeCopyOnly) || /不覆盖|不删除|副本|日志|不要直接/i.test(text),
      lowFreqSafe: schedule !== 'hourly_risk',
    };
    const score = Object.values(checks).filter(Boolean).length;
    const warnings = [];
    if (!checks.clearGoal) warnings.push('提示词太短太空泛，容易变成“定时抽盲盒”');
    if (!checks.hasFormat) warnings.push('建议写明交付格式（如 Markdown / 清单 / 5条要点）');
    if (!checks.safeBoundary) warnings.push('高风险：无人值守未限制写副本/留日志，可能误改原文件');
    if (!checks.lowFreqSafe) warnings.push('高风险：未试跑直接设每小时高频，会把错误成倍放大');
    return { checks, score, maxScore: 4, warnings };
  }

  function initialState() {
    return {
      pcOnline: true,
      clockLabel: '周四 07:55',
      clockTick: 0,
      activeView: 'schedule', // 'schedule' | 'logs'
      tasks: [],
      logs: [],
      taskCreated: false,
      trialDone: false,
      triggeredOnline: false,
      testedSleepMiss: false,
      quizPassed: false,
      currentStep: 1,
      conceptMode: 'none', // 'none' | 'conditions' | 'guardrails' | 'local_client'
    };
  }

  function computeStep(s) {
    if (s.quizPassed) return 5;
    if (!s.taskCreated) return 1;
    if (!s.trialDone) return 2;
    if (!s.triggeredOnline) return 3;
    if (!s.testedSleepMiss) return 4;
    return 5;
  }

  function addTask(state, draft) {
    const name = String(draft?.name || '').trim().slice(0, 32) || '每日 AI 办公简报';
    const workspace = String(draft?.workspace || 'AI简报').slice(0, 20);
    const schedule = draft?.schedule in SCHEDULE_LABELS ? draft.schedule : 'daily_0800';
    const prompt = String(draft?.prompt || '').trim().slice(0, 400);
    const pushMiniProgram = draft?.pushMiniProgram !== false;
    const safeCopyOnly = draft?.safeCopyOnly !== false;
    const sampleOutput =
      String(draft?.sampleOutput || '').trim() ||
      `【${name} · 已生成副本】\n已按工作说明书完成整理，保存到「${workspace}」工作空间。`;

    const task = {
      id: `auto_${state.tasks.length + 1}_${Date.now().toString(36)}`,
      name,
      workspace,
      schedule,
      prompt,
      pushMiniProgram,
      safeCopyOnly,
      sampleOutput,
      enabled: true,
      trialVerified: false,
      runCount: 0,
    };
    const next = {
      ...state,
      tasks: [task, ...state.tasks],
      taskCreated: true,
      activeView: 'schedule',
    };
    return { ...next, currentStep: computeStep(next) };
  }

  function toggleTask(state, taskId) {
    return {
      ...state,
      tasks: state.tasks.map((t) =>
        t.id === taskId ? { ...t, enabled: !t.enabled } : t
      ),
    };
  }

  function togglePcPower(state) {
    return {
      ...state,
      pcOnline: !state.pcOnline,
    };
  }

  function recordTrialRun(state, taskId, outputText, sourceLabel = '内置演练引擎') {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) return state;
    const guard = evaluatePromptGuardrails(task.prompt, task.safeCopyOnly, task.schedule);
    const log = {
      id: `log_${state.logs.length + 1}_${Date.now().toString(36)}`,
      taskId: task.id,
      taskName: task.name,
      workspace: task.workspace,
      triggerType: 'manual_trial',
      time: state.clockLabel,
      status: 'success',
      sourceLabel,
      pushedToPhone: task.pushMiniProgram,
      riskWarning: guard.warnings[0] || '',
      output: outputText || task.sampleOutput,
    };
    const next = {
      ...state,
      tasks: state.tasks.map((t) =>
        t.id === taskId ? { ...t, trialVerified: true, runCount: t.runCount + 1 } : t
      ),
      logs: [log, ...state.logs].slice(0, 12),
      trialDone: true,
      activeView: 'logs',
    };
    return { ...next, currentStep: computeStep(next) };
  }

  const CLOCK_SLOTS = ['周四 07:55', '周四 08:00', '周五 17:00', '周六 08:00', '周日 08:00', '周一 08:00'];

  function fastForwardClock(state) {
    const nextTick = state.clockTick + 1;
    const nextClock = CLOCK_SLOTS[nextTick % CLOCK_SLOTS.length];
    const enabledTasks = state.tasks.filter((t) => t.enabled);
    if (!enabledTasks.length) {
      return { ...state, clockTick: nextTick, clockLabel: nextClock };
    }

    if (!state.pcOnline) {
      const missLogs = enabledTasks.map((t, idx) => ({
        id: `log_miss_${nextTick}_${idx}`,
        taskId: t.id,
        taskName: t.name,
        workspace: t.workspace,
        triggerType: 'scheduled',
        time: nextClock,
        status: 'missed_offline',
        sourceLabel: '本地客户端离线',
        pushedToPhone: false,
        riskWarning: '电脑处于休眠/关机状态，本地 WorkBuddy 未运行，本次定时任务未触发。',
        output: '⏸ 错过触发：自动化配置保存在本地客户端，需要保持电脑开机联网且 WorkBuddy 在线。',
      }));
      const next = {
        ...state,
        clockTick: nextTick,
        clockLabel: nextClock,
        logs: [...missLogs, ...state.logs].slice(0, 12),
        testedSleepMiss: true,
        activeView: 'logs',
      };
      return { ...next, currentStep: computeStep(next) };
    }

    const runLogs = enabledTasks.map((t, idx) => {
      const guard = evaluatePromptGuardrails(t.prompt, t.safeCopyOnly, t.schedule);
      return {
        id: `log_run_${nextTick}_${idx}`,
        taskId: t.id,
        taskName: t.name,
        workspace: t.workspace,
        triggerType: 'scheduled',
        time: nextClock,
        status: guard.warnings.length && !t.safeCopyOnly ? 'warn' : 'success',
        sourceLabel: '定时自动触发',
        pushedToPhone: t.pushMiniProgram,
        riskWarning: guard.warnings[0] || '',
        output: t.sampleOutput,
      };
    });

    const next = {
      ...state,
      clockTick: nextTick,
      clockLabel: nextClock,
      tasks: state.tasks.map((t) =>
        t.enabled ? { ...t, runCount: t.runCount + 1 } : t
      ),
      logs: [...runLogs, ...state.logs].slice(0, 12),
      triggeredOnline: true,
      activeView: 'logs',
    };
    return { ...next, currentStep: computeStep(next) };
  }

  function answerQuiz(state, choice) {
    if (choice === 'copy_and_trial') {
      return {
        state: { ...state, quizPassed: true, currentStep: 5 },
        passed: true,
        feedback: '回答正确！无人值守任务必须先低频试跑，涉及修改只生成副本并保留可追溯日志，绝不直接盲跑高频覆盖原文件。',
      };
    }
    return {
      state,
      passed: false,
      feedback: '再想一想：无人值守时一旦写错规则，高频直接改写/外发会把错误成倍放大！最稳的做法是什么？',
    };
  }

  function setView(state, view) {
    return { ...state, activeView: view === 'logs' ? 'logs' : 'schedule' };
  }

  function setConceptMode(state, mode) {
    return { ...state, conceptMode: state.conceptMode === mode ? 'none' : mode };
  }

  return {
    STEPS,
    SCHEDULE_LABELS,
    evaluatePromptGuardrails,
    initialState,
    addTask,
    toggleTask,
    togglePcPower,
    recordTrialRun,
    fastForwardClock,
    answerQuiz,
    setView,
    setConceptMode,
  };
})();

if (typeof module !== 'undefined') module.exports = workbuddyAutomationModel;
