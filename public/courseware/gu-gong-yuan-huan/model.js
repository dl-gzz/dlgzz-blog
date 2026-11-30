// Pure math & interaction model for 故宫修复台 · 青玉圆环.
// Classic script: works inside sandbox="allow-scripts" iframes and Node tests.
const yuanHuanModel = (() => {
  const PI = 3.14;
  const MIN_OUTER = 4;
  const MAX_OUTER = 20;
  const MIN_INNER = 1;
  const MIN_GAP = 1;

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  /**
   * Clamp eccentric inner-hole offset so the inner circle stays strictly inside the outer circle.
   */
  function clampOffset(offsetX, offsetY, outerR, innerR) {
    const maxDist = Math.max(0, outerR - innerR - 0.35);
    const dist = Math.hypot(offsetX, offsetY);
    if (dist <= maxDist || dist < 1e-6) {
      return { offsetX: round2(offsetX), offsetY: round2(offsetY) };
    }
    const ratio = maxDist / dist;
    return {
      offsetX: round2(offsetX * ratio),
      offsetY: round2(offsetY * ratio),
    };
  }

  function initialState(outerR = 13.15, innerR = 2.7, skin = 'qingyu') {
    const safeOuter = round2(clamp(outerR, MIN_OUTER, MAX_OUTER));
    const safeInner = round2(clamp(innerR, MIN_INNER, safeOuter - MIN_GAP));
    return {
      outerR: safeOuter,
      innerR: safeInner,
      skin,
      measureMode: 'diameter', // 'none' | 'diameter' | 'radius'
      formulaStyle: 'factored', // 'split' (πR² - πr²) | 'factored' (π(R² - r²))
      extracted: false,
      compareWrong: false,
      offsetX: 0,
      offsetY: 0,
      dataHidden: false,
      formulaHidden: false,
    };
  }

  function setOuterR(state, nextOuter) {
    const outerR = round2(clamp(Number(nextOuter) || state.outerR, MIN_OUTER, MAX_OUTER));
    const innerR = round2(Math.min(state.innerR, outerR - MIN_GAP));
    const off = clampOffset(state.offsetX, state.offsetY, outerR, innerR);
    return { ...state, outerR, innerR, ...off };
  }

  function setInnerR(state, nextInner) {
    const innerR = round2(
      clamp(Number(nextInner) || state.innerR, MIN_INNER, state.outerR - MIN_GAP)
    );
    const off = clampOffset(state.offsetX, state.offsetY, state.outerR, innerR);
    return { ...state, innerR, ...off };
  }

  function setOffset(state, offsetX, offsetY) {
    const off = clampOffset(offsetX, offsetY, state.outerR, state.innerR);
    return { ...state, ...off };
  }

  function centerHole(state) {
    return { ...state, offsetX: 0, offsetY: 0 };
  }

  function setSkin(state, skin) {
    return { ...state, skin };
  }

  function setMeasureMode(state, measureMode) {
    return { ...state, measureMode };
  }

  function setFormulaStyle(state, formulaStyle) {
    return { ...state, formulaStyle };
  }

  function toggleExtract(state) {
    return { ...state, extracted: !state.extracted };
  }

  function toggleCompareWrong(state) {
    return { ...state, compareWrong: !state.compareWrong };
  }

  function toggleData(state) {
    return { ...state, dataHidden: !state.dataHidden };
  }

  function toggleFormula(state) {
    return { ...state, formulaHidden: !state.formulaHidden };
  }

  function readout(state, pi = PI) {
    const R = state.outerR;
    const r = state.innerR;
    const D = round2(R * 2);
    const d = round2(r * 2);
    const ringWidth = round2(R - r);
    const outerArea = round2(pi * R * R);
    const innerArea = round2(pi * r * r);
    const diffSquares = round2(R * R - r * r);
    const ringArea = round2(pi * diffSquares);
    const wrongArea = round2(pi * ringWidth * ringWidth);
    const wrongDiff = round2(ringArea - wrongArea);
    const isEccentric = Math.hypot(state.offsetX, state.offsetY) > 0.15;

    const formulaText =
      state.formulaStyle === 'split'
        ? `S = πR² − πr² = ${outerArea.toFixed(1)} − ${innerArea.toFixed(1)}`
        : `S = π(R² − r²) = ${pi} × (${round2(R * R)} − ${round2(r * r)})`;

    return {
      R,
      r,
      D,
      d,
      ringWidth,
      outerArea,
      innerArea,
      diffSquares,
      ringArea,
      ringAreaRounded1: round1(ringArea),
      wrongArea,
      wrongDiff,
      isEccentric,
      formulaText: state.formulaHidden ? null : formulaText,
    };
  }

  /**
   * Evaluate a student's submitted numerical answer for a Forbidden City mission.
   */
  function evaluateAnswer(rawAnswer, mission, pi = PI) {
    if (!mission) return { passed: false, feedback: '请先选择关卡。' };
    const cleaned = String(rawAnswer ?? '').trim();
    if (!cleaned) {
      return { passed: false, feedback: '请先在答题框输入你算出的圆环面积（单位：cm²）。' };
    }
    const value = Number(cleaned);
    if (!Number.isFinite(value) || value <= 0) {
      return { passed: false, feedback: '请输入大于 0 的数字，例如 520.1。' };
    }

    const exact = round2(pi * (mission.outerR * mission.outerR - mission.innerR * mission.innerR));
    const wrong = round2(pi * Math.pow(mission.outerR - mission.innerR, 2));
    const diameterTrap = round2(
      pi * (Math.pow(mission.outerR * 2, 2) - Math.pow(mission.innerR * 2, 2))
    );
    const tolerance = Math.max(0.2, Number(mission.tolerance) || 0.4);

    if (
      Math.abs(value - exact) <= tolerance ||
      Math.abs(value - mission.expectedArea) <= tolerance
    ) {
      return {
        passed: true,
        feedback: `鉴定通过！精确面积约 ${exact.toFixed(2)} cm²，已为你盖上「故宫小小修复师」朱砂印章！`,
      };
    }

    if (Math.abs(value - wrong) <= Math.max(1.5, wrong * 0.03)) {
      return {
        passed: false,
        feedback: `小心掉进经典大坑！${value} 是按错法 π(R − r)² 算出的环宽小圆面积，点「⚡ 错法打假」对比看看！`,
      };
    }

    if (
      mission.givenType === 'diameter' &&
      Math.abs(value - diameterTrap) <= Math.max(4, diameterTrap * 0.03)
    ) {
      return {
        passed: false,
        feedback: '忘了把直径除以 2 哦！题干给的是外直径和内直径，先点「📐 找圆心·算半径」再算。',
      };
    }

    return {
      passed: false,
      feedback: `还差一点点！再核对一下外半径 R = ${mission.outerR} cm、内半径 r = ${mission.innerR} cm，或点「💡 提示」查看步骤。`,
    };
  }

  return {
    PI,
    initialState,
    setOuterR,
    setInnerR,
    setOffset,
    centerHole,
    setSkin,
    setMeasureMode,
    setFormulaStyle,
    toggleExtract,
    toggleCompareWrong,
    toggleData,
    toggleFormula,
    readout,
    evaluateAnswer,
  };
})();

if (typeof module !== 'undefined') module.exports = yuanHuanModel;
