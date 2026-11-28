// Pure state machine for WorkBuddy 新建任务栏微模拟（配套《WorkBuddy 的新建任务栏介绍》）.
// Classic script: works in sandbox="allow-scripts" iframes and Node unit tests.
const workbuddyFirstTaskModel = (() => {
  const STEPS = [
    {
      id: 1,
      key: 'select_mode',
      title: '第 1 步 · 点开「+」选好模式',
      guide: '点击输入框左下角的「＋」，在「仅问答 Ask / 计划 Plan / 默认模式」之间选好这次任务的放手程度。',
      highlight: 'btn-plus-menu',
    },
    {
      id: 2,
      key: 'workspace_and_perm',
      title: '第 2 步 · 选好「工作空间」与「权限」',
      guide: '点击输入框下方的「📁 工作空间」给 AI 分好办公桌，再点「🛡 默认权限」确认安全刹车边界。',
      highlight: 'btn-workspace-menu',
    },
    {
      id: 3,
      key: 'select_model',
      title: '第 3 步 · 选好模型（支持 DeepSeek）',
      guide: '点击右下角按钮选择离线练习，或在白板中启用 DeepSeek 进行真实对话。',
      highlight: 'btn-api-config',
    },
    {
      id: 4,
      key: 'send_task',
      title: '第 4 步 · 发送真实派工单',
      guide: '在输入框里写下你的真实问题按回车发送，看 WorkBuddy 按你刚配好的「模式 + 空间 + 权限」回复。',
      highlight: 'btn-send',
    },
    {
      id: 5,
      key: 'independent_task',
      title: '第 5 步 · 追问或点「新建任务」',
      guide: '在当前任务继续追问，或点左上角「⊕ 新建任务」体会“一个任务一个对话，上下文不串台”，即通关！',
      highlight: 'btn-new-task',
    },
  ];

  function initialState(scenarioId = 'task-bar') {
    return {
      scenarioId,
      mode: 'default', // 'default' | 'plan' | 'ask'
      modeVisited: false,
      workspace: '默认工作空间',
      workspaceVisited: false,
      permission: 'sandbox', // 'sandbox' | 'full'
      permissionVisited: false,
      modelChosen: false,
      selectedModelLabel: '离线练习',
      draftPrompt: '',
      firstSent: false,
      followUpCount: 0,
      completed: false,
      currentStep: 1,
      conceptMode: 'none', // 'none' | 'modes' | 'safety' | 'checklist'
    };
  }

  function computeStep(s) {
    if (s.completed) return 5;
    if (s.firstSent) return 5;
    if (!s.modeVisited) return 1;
    if (!s.workspaceVisited && !s.permissionVisited) return 2;
    if (!s.modelChosen) return 3;
    return 4;
  }

  function selectMode(state, mode) {
    const valid = mode === 'plan' || mode === 'ask' ? mode : 'default';
    const next = {
      ...state,
      mode: valid,
      modeVisited: true,
    };
    return { ...next, currentStep: computeStep(next) };
  }

  function selectWorkspace(state, workspace) {
    const next = {
      ...state,
      workspace: String(workspace || '默认工作空间').slice(0, 24),
      workspaceVisited: true,
      modeVisited: true,
    };
    return { ...next, currentStep: computeStep(next) };
  }

  function selectPermission(state, permission) {
    const valid = permission === 'full' ? 'full' : 'sandbox';
    const next = {
      ...state,
      permission: valid,
      permissionVisited: true,
      modeVisited: true,
    };
    return { ...next, currentStep: computeStep(next) };
  }

  function selectModel(state, modelLabel) {
    const next = {
      ...state,
      modelChosen: true,
      modeVisited: true,
      workspaceVisited: true,
      selectedModelLabel: String(modelLabel || '离线练习').slice(0, 32),
    };
    return { ...next, currentStep: computeStep(next) };
  }

  function setDraftPrompt(state, draftPrompt) {
    return { ...state, draftPrompt: String(draftPrompt ?? '').slice(0, 600) };
  }

  function sendMessage(state, fallbackPrompt = '') {
    const text = (state.draftPrompt || fallbackPrompt).trim();
    if (!text) return state;

    if (!state.firstSent) {
      const next = {
        ...state,
        modeVisited: true,
        workspaceVisited: true,
        modelChosen: true,
        draftPrompt: text,
        firstSent: true,
      };
      return { ...next, currentStep: 5 };
    }

    return {
      ...state,
      draftPrompt: text,
      followUpCount: state.followUpCount + 1,
      completed: true,
      currentStep: 5,
    };
  }

  function startNewChat(state) {
    const completed = state.completed || state.firstSent;
    const next = {
      ...state,
      draftPrompt: '',
      firstSent: false,
      completed,
    };
    return { ...next, currentStep: completed ? 5 : computeStep(next) };
  }

  function jumpToStep(state, stepId) {
    const id = Math.max(1, Math.min(5, Number(stepId) || 1));
    if (id === 1) return initialState(state.scenarioId);
    if (id === 2) {
      return {
        ...initialState(state.scenarioId),
        mode: 'ask',
        modeVisited: true,
        currentStep: 2,
      };
    }
    if (id === 3) {
      return {
        ...initialState(state.scenarioId),
        mode: 'plan',
        modeVisited: true,
        workspace: '周报',
        workspaceVisited: true,
        permissionVisited: true,
        currentStep: 3,
      };
    }
    if (id === 4) {
      return {
        ...initialState(state.scenarioId),
        mode: 'plan',
        modeVisited: true,
        workspace: '周报',
        workspaceVisited: true,
        permissionVisited: true,
        modelChosen: true,
        currentStep: 4,
      };
    }
    return {
      ...initialState(state.scenarioId),
      mode: 'plan',
      modeVisited: true,
      workspace: '周报',
      workspaceVisited: true,
      permissionVisited: true,
      modelChosen: true,
      firstSent: true,
      currentStep: 5,
    };
  }

  function setConceptMode(state, mode) {
    return {
      ...state,
      conceptMode: state.conceptMode === mode ? 'none' : mode,
    };
  }

  return {
    STEPS,
    initialState,
    selectMode,
    selectWorkspace,
    selectPermission,
    selectModel,
    setDraftPrompt,
    sendMessage,
    startNewChat,
    jumpToStep,
    setConceptMode,
  };
})();

if (typeof module !== 'undefined') module.exports = workbuddyFirstTaskModel;
