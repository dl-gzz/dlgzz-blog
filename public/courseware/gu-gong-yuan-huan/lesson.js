(() => {
  const model = yuanHuanModel;
  const cfgLib = yuanHuanConfig;
  const node = (id) => document.getElementById(id);
  const svg = node('workbench');

  let config = cfgLib.normalizeConfig(
    window.__COURSEWARE_INLINE_CONFIG__ || cfgLib.defaultConfig()
  );
  let isPreview = false;
  let state = model.initialState(
    config.defaultOuterR,
    config.defaultInnerR,
    config.defaultSkin
  );

  let gameMode = 'explore'; // 'explore' | 'mission'
  let missionIndex = 0;
  const completedMissions = new Set();

  // Center of the jade disc on the velvet mat (680x380 viewBox)
  const CX = 270;
  const CY = 192;
  const TRAY_CX = 570;
  const TRAY_CY = 192;
  const MAX_PX_RADIUS = 138;

  function pxPerCm(outerR) {
    return MAX_PX_RADIUS / Math.max(13.5, outerR);
  }

  // Synthesized jade chime & stone tap Web Audio (zero external MP3)
  let audioCtx = null;
  function playTone(kind) {
    if (!config.soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const tone = (freq, delay, dur, wave = 'sine', vol = 0.08) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + delay);
        gain.gain.setValueAtTime(vol, now + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + dur);
      };
      if (kind === 'jade') {
        tone(587, 0, 0.16, 'sine', 0.09);
        tone(880, 0.05, 0.22, 'triangle', 0.06);
      } else if (kind === 'warn') {
        tone(310, 0, 0.12, 'triangle', 0.07);
        tone(250, 0.07, 0.14, 'sine', 0.06);
      } else if (kind === 'win') {
        [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.09, 0.28, 'sine', 0.1));
      }
    } catch {
      // Ignore audio restrictions.
    }
  }

  function spawnParticles(x, y, count = 14) {
    const fx = node('fx');
    if (!fx) return;
    const colors = ['#f0c75e', '#c81e1e', '#8bb8a2', '#fef08a'];
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const d = 24 + Math.random() * 44;
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('cx', String(x));
      c.setAttribute('cy', String(y));
      c.setAttribute('r', String(3.2 + Math.random() * 2.5));
      c.setAttribute('fill', colors[i % colors.length]);
      c.setAttribute('class', 'particle');
      c.style.setProperty('--dx', `${(Math.cos(a) * d).toFixed(1)}px`);
      c.style.setProperty('--dy', `${(Math.sin(a) * d).toFixed(1)}px`);
      frag.appendChild(c);
      setTimeout(() => c.remove(), 600);
    }
    fx.appendChild(frag);
  }

  function eye(hidden) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
      <path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.75"/>
      ${hidden ? '<path d="m4 4 16 16"/>' : ''}</svg>`;
  }

  function renderWorkbench() {
    const data = model.readout(state, config.pi);
    const scale = pxPerCm(state.outerR);
    const outerPx = state.outerR * scale;
    const innerPx = state.innerR * scale;
    const holeCx = CX + state.offsetX * scale;
    const holeCy = CY + state.offsetY * scale;

    // Update SVG mask hole
    const maskHole = node('mask-hole');
    maskHole.setAttribute('cx', holeCx.toFixed(2));
    maskHole.setAttribute('cy', holeCy.toFixed(2));
    maskHole.setAttribute('r', innerPx.toFixed(2));

    const strokeMap = {
      qingyu: '#3b6654',
      hetian: '#9c8b6e',
      disc: '#334155',
      garden: '#14532d',
    };
    const patternStroke =
      state.skin === 'qingyu' || state.skin === 'hetian'
        ? '#f3ebd8'
        : '#ffffff';

    // Decorative concentric silkworm/grain rings inside the jade disc
    const rings = [];
    for (let frac = 0.35; frac <= 0.88; frac += 0.17) {
      const rr = outerPx * frac;
      if (rr > innerPx + 8) {
        rings.push(
          `<circle cx="${CX}" cy="${CY}" r="${rr.toFixed(1)}" fill="none" stroke="${patternStroke}" stroke-opacity=".28" stroke-width="1.5" stroke-dasharray="5 6"/>`
        );
      }
    }

    node('artifact-layer').innerHTML = `
      <circle cx="${CX + 4}" cy="${CY + 7}" r="${outerPx.toFixed(1)}" fill="#0b1317" opacity=".45"/>
      <g mask="url(#ring-hole-mask)">
        <circle cx="${CX}" cy="${CY}" r="${outerPx.toFixed(1)}" fill="url(#skin-${state.skin})" stroke="${strokeMap[state.skin]}" stroke-width="3"/>
        ${rings.join('')}
      </g>
      <circle id="hole-handle" class="draggable-hole" cx="${holeCx.toFixed(1)}" cy="${holeCy.toFixed(1)}" r="${innerPx.toFixed(1)}"
        fill="rgba(20, 32, 39, ${state.extracted ? '0.68' : '0.18'})"
        stroke="#e2b857" stroke-width="2.2" stroke-dasharray="${state.extracted ? 'none' : '5 4'}"/>
    `;

    // Inner jade core: sits in hole or slides out onto the right velvet tray
    const dx = state.extracted ? TRAY_CX - holeCx : 0;
    const dy = state.extracted ? TRAY_CY - holeCy : 0;
    const coreOpacity = state.extracted ? 1 : 0.34;
    node('core-tray').setAttribute('opacity', state.extracted ? '1' : '0.42');
    node('tray-caption').textContent = state.extracted
      ? `已取出玉芯（r = ${data.r} cm）`
      : '点「管钻取芯」取出';

    node('core-layer').innerHTML = `
      <g class="core-group" style="transform: translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)">
        <circle cx="${holeCx.toFixed(1)}" cy="${holeCy.toFixed(1)}" r="${innerPx.toFixed(1)}"
          fill="url(#skin-${state.skin})" opacity="${coreOpacity}" stroke="#e2b857" stroke-width="2"/>
        ${
          state.extracted
            ? `<text x="${holeCx.toFixed(1)}" y="${(holeCy + 4).toFixed(1)}" text-anchor="middle" fill="#172722" font-size="12" font-weight="800">玉芯</text>`
            : ''
        }
      </g>
    `;

    // Wrong formula π(R - r)² visual comparison circle
    if (state.compareWrong) {
      const wrongPx = (state.outerR - state.innerR) * scale;
      node('wrong-layer').innerHTML = `
        <g>
          <circle cx="${CX}" cy="${CY}" r="${wrongPx.toFixed(1)}"
            fill="rgba(220, 38, 38, 0.22)" stroke="#f87171" stroke-width="2.6" stroke-dasharray="8 5"/>
          <rect x="${(CX - 94).toFixed(1)}" y="${(CY - wrongPx - 28).toFixed(1)}" width="188" height="24" rx="12" fill="#991b1b" stroke="#fecaca" stroke-width="1.2"/>
          <text x="${CX}" y="${(CY - wrongPx - 12).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="12" font-weight="800">
            错法 π(R−r)² = ${data.wrongArea.toFixed(1)} cm²
          </text>
        </g>
      `;
    } else {
      node('wrong-layer').innerHTML = '';
    }

    // Golden Caliper (Diameter) or Radius measurement lines
    if (state.measureMode === 'diameter') {
      const x1 = CX - outerPx;
      const x2 = CX + outerPx;
      const topY = CY - outerPx - 18;
      const ix1 = holeCx - innerPx;
      const ix2 = holeCx + innerPx;
      node('measure-layer').innerHTML = `
        <!-- Outer Caliper -->
        <line x1="${x1.toFixed(1)}" y1="${(topY - 6).toFixed(1)}" x2="${x1.toFixed(1)}" y2="${CY}" stroke="#f0c75e" stroke-width="1.6" stroke-dasharray="4 4"/>
        <line x1="${x2.toFixed(1)}" y1="${(topY - 6).toFixed(1)}" x2="${x2.toFixed(1)}" y2="${CY}" stroke="#f0c75e" stroke-width="1.6" stroke-dasharray="4 4"/>
        <line x1="${x1.toFixed(1)}" y1="${topY.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${topY.toFixed(1)}" stroke="#f0c75e" stroke-width="2.6"/>
        <rect x="${(CX - 70).toFixed(1)}" y="${(topY - 12).toFixed(1)}" width="140" height="23" rx="11" fill="#17242c" stroke="#f0c75e" stroke-width="1.4"/>
        <text x="${CX}" y="${(topY + 4).toFixed(1)}" text-anchor="middle" fill="#fde68a" font-size="12.5" font-weight="800">外径 D = ${data.D} cm</text>
        <!-- Inner Diameter -->
        <line x1="${ix1.toFixed(1)}" y1="${holeCy.toFixed(1)}" x2="${ix2.toFixed(1)}" y2="${holeCy.toFixed(1)}" stroke="#93c5fd" stroke-width="2.4"/>
        <rect x="${(holeCx - 58).toFixed(1)}" y="${(holeCy + innerPx + 6).toFixed(1)}" width="116" height="21" rx="10" fill="#17242c" stroke="#93c5fd" stroke-width="1.2"/>
        <text x="${holeCx.toFixed(1)}" y="${(holeCy + innerPx + 20).toFixed(1)}" text-anchor="middle" fill="#dbeafe" font-size="11.5" font-weight="800">内径 d = ${data.d} cm</text>
      `;
    } else if (state.measureMode === 'radius') {
      const rEndX = CX + outerPx;
      const irEndX = holeCx + innerPx * Math.cos(-0.65);
      const irEndY = holeCy + innerPx * Math.sin(-0.65);
      node('measure-layer').innerHTML = `
        <line x1="${CX}" y1="${CY}" x2="${rEndX.toFixed(1)}" y2="${CY}" stroke="#f0c75e" stroke-width="2.8"/>
        <rect x="${(CX + outerPx * 0.5 - 48).toFixed(1)}" y="${(CY - 25).toFixed(1)}" width="96" height="21" rx="10" fill="#17242c" stroke="#f0c75e" stroke-width="1.3"/>
        <text x="${(CX + outerPx * 0.5).toFixed(1)}" y="${(CY - 10).toFixed(1)}" text-anchor="middle" fill="#fde68a" font-size="12" font-weight="800">R = ${data.R} cm</text>
        <line x1="${holeCx.toFixed(1)}" y1="${holeCy.toFixed(1)}" x2="${irEndX.toFixed(1)}" y2="${irEndY.toFixed(1)}" stroke="#93c5fd" stroke-width="2.5"/>
        <rect x="${(holeCx - 44).toFixed(1)}" y="${(holeCy + innerPx + 6).toFixed(1)}" width="88" height="21" rx="10" fill="#17242c" stroke="#93c5fd" stroke-width="1.2"/>
        <text x="${holeCx.toFixed(1)}" y="${(holeCy + innerPx + 20).toFixed(1)}" text-anchor="middle" fill="#dbeafe" font-size="11.5" font-weight="800">r = ${data.r} cm</text>
        <circle cx="${CX}" cy="${CY}" r="4.5" fill="#dc2626" stroke="#fff" stroke-width="1.8"/>
      `;
    } else {
      node('measure-layer').innerHTML = '';
    }
  }

  function renderData() {
    const data = model.readout(state, config.pi);
    node('course-title').textContent = config.title;
    node('course-subtitle').textContent = config.subtitle;
    node('preview-pill').hidden = !isPreview;

    node('val-outer').textContent = data.R.toFixed(2).replace(/\.00$/, '');
    node('val-outer-d').textContent = `外径 ${data.D} cm`;
    node('val-inner').textContent = data.r.toFixed(2).replace(/\.00$/, '');
    node('val-inner-d').textContent = `内径 ${data.d} cm`;
    node('val-area').textContent = data.ringAreaRounded1.toFixed(1);
    node('val-area-unit').textContent = `精确约 ${data.ringArea.toFixed(2)} cm² · 环宽 ${data.ringWidth} cm`;
    node('eccentric-tag').hidden = !data.isEccentric;

    node('counts').hidden = state.dataHidden;
    node('data-hidden').hidden = !state.dataHidden;

    const formulaEl = node('formula');
    const subEl = node('formula-sub');
    if (state.formulaHidden) {
      formulaEl.textContent = '公式已隐藏';
      subEl.textContent = '请先口述圆环面积公式再展开核对';
    } else if (state.formulaStyle === 'split') {
      formulaEl.textContent = 'S = πR² − πr²';
      subEl.textContent = `= ${data.outerArea.toFixed(1)} − ${data.innerArea.toFixed(1)} = ${data.ringArea.toFixed(2)} cm²`;
    } else {
      formulaEl.textContent = 'S = π(R² − r²)';
      subEl.textContent = `= ${config.pi} × (${(data.R * data.R).toFixed(2).replace(/\.00$/, '')} − ${(data.r * data.r).toFixed(2).replace(/\.00$/, '')}) = ${data.ringArea.toFixed(2)} cm²`;
    }

    const wrongBox = node('wrong-compare-box');
    wrongBox.hidden = !state.compareWrong;
    if (state.compareWrong) {
      wrongBox.textContent = `⚡ 错法 π(R−r)² = ${data.wrongArea.toFixed(2)} cm²，比真实圆环少了 ${data.wrongDiff.toFixed(2)} cm²！`;
    }

    const dataBtn = node('toggle-data');
    dataBtn.innerHTML = eye(state.dataHidden) + (state.dataHidden ? '显示数据' : '隐藏数据');
    dataBtn.setAttribute('aria-pressed', String(state.dataHidden));

    const formulaBtn = node('toggle-formula');
    formulaBtn.innerHTML = eye(state.formulaHidden);
    formulaBtn.setAttribute('aria-pressed', String(state.formulaHidden));

    node('formula-split').setAttribute('aria-pressed', String(state.formulaStyle === 'split'));
    node('formula-factored').setAttribute('aria-pressed', String(state.formulaStyle === 'factored'));

    const soundBtn = node('toggle-sound');
    soundBtn.textContent = config.soundEnabled ? '🔊' : '🔇';
    soundBtn.setAttribute('aria-pressed', String(config.soundEnabled));

    // Sync sliders
    const sliderOuter = node('slider-outer');
    const sliderInner = node('slider-inner');
    sliderOuter.value = String(state.outerR);
    sliderInner.max = String(Math.max(1, state.outerR - 1));
    sliderInner.value = String(state.innerR);
    node('slider-outer-val').textContent = String(state.outerR);
    node('slider-inner-val').textContent = String(state.innerR);
  }

  function renderMissions() {
    const missions = config.missions || [];
    node('star-counter').textContent = `⭐ ${completedMissions.size}/${missions.length}`;
    node('mission-bar').hidden = gameMode !== 'mission';
    node('tab-explore').classList.toggle('is-active', gameMode === 'explore');
    node('tab-explore').setAttribute('aria-selected', String(gameMode === 'explore'));
    node('tab-mission').classList.toggle('is-active', gameMode === 'mission');
    node('tab-mission').setAttribute('aria-selected', String(gameMode === 'mission'));
    if (gameMode !== 'mission' || !missions.length) {
      node('seal-stamp').hidden = true;
      return;
    }

    missionIndex = Math.max(0, Math.min(missions.length - 1, missionIndex));
    const m = missions[missionIndex];
    node('mission-pills').innerHTML = missions
      .map(
        (item, idx) =>
          `<button type="button" class="mission-pill${idx === missionIndex ? ' is-current' : ''}${completedMissions.has(item.id) ? ' is-done' : ''}" data-mission-idx="${idx}">${completedMissions.has(item.id) ? '⭐ ' : ''}${idx + 1}</button>`
      )
      .join('');
    node('mission-title').textContent = m.title;
    node('mission-story').textContent = m.story;
    node('seal-stamp').hidden = !completedMissions.has(m.id);
    node('mission-next-btn').hidden =
      !completedMissions.has(m.id) || missionIndex >= missions.length - 1;
  }

  function loadMission(idx) {
    const missions = config.missions || [];
    const m = missions[idx];
    if (!m) return;
    missionIndex = idx;
    state = {
      ...model.initialState(m.outerR, m.innerR, m.skin),
      measureMode: m.givenType === 'diameter' ? 'diameter' : 'radius',
      dataHidden: true, // Hide answer in mission mode until student solves or peeks!
      compareWrong: false,
    };
    node('mission-answer').value = '';
    const fb = node('mission-feedback');
    fb.hidden = true;
    fb.classList.remove('is-pass');
    render();
  }

  function render() {
    renderWorkbench();
    renderData();
    renderMissions();
    document.querySelectorAll('button[data-skin]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.skin === state.skin));
    });
    document.querySelectorAll('button[data-measure]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.measure === state.measureMode));
    });
    const extBtn = node('btn-extract');
    extBtn.setAttribute('aria-pressed', String(state.extracted));
    extBtn.textContent = state.extracted ? '↩ 玉芯复位' : '🔨 管钻取芯';
    node('btn-wrong').setAttribute('aria-pressed', String(state.compareWrong));
  }

  function update(next, sound) {
    if (next === state) return;
    state = next;
    if (sound) playTone(sound);
    render();
  }

  // Dragging the inner hole to demonstrate eccentric area conservation!
  let draggingHole = false;
  svg.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#hole-handle')) return;
    draggingHole = true;
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!draggingHole) return;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const scale = pxPerCm(state.outerR);
    update(model.setOffset(state, (pt.x - CX) / scale, (pt.y - CY) / scale));
  });
  const endDrag = () => {
    draggingHole = false;
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);

  // Controls
  document.querySelectorAll('button[data-skin]').forEach((btn) => {
    btn.addEventListener('click', () => update(model.setSkin(state, btn.dataset.skin), 'jade'));
  });
  document.querySelectorAll('button[data-measure]').forEach((btn) => {
    btn.addEventListener('click', () =>
      update(model.setMeasureMode(state, btn.dataset.measure), 'jade')
    );
  });
  node('btn-extract').addEventListener('click', () =>
    update(model.toggleExtract(state), 'jade')
  );
  node('btn-wrong').addEventListener('click', () =>
    update(model.toggleCompareWrong(state), 'warn')
  );
  node('slider-outer').addEventListener('input', (e) => {
    update(model.setOuterR(state, Number(e.target.value)));
  });
  node('slider-inner').addEventListener('input', (e) => {
    update(model.setInnerR(state, Number(e.target.value)));
  });
  node('formula-split').addEventListener('click', () =>
    update(model.setFormulaStyle(state, 'split'))
  );
  node('formula-factored').addEventListener('click', () =>
    update(model.setFormulaStyle(state, 'factored'))
  );
  node('toggle-data').addEventListener('click', () => update(model.toggleData(state)));
  node('toggle-formula').addEventListener('click', () => update(model.toggleFormula(state)));
  node('toggle-sound').addEventListener('click', () => {
    config = { ...config, soundEnabled: !config.soundEnabled };
    renderData();
  });
  node('reset').addEventListener('click', () => {
    if (gameMode === 'mission') {
      loadMission(missionIndex);
    } else {
      update(
        model.initialState(config.defaultOuterR, config.defaultInnerR, config.defaultSkin),
        'jade'
      );
    }
  });

  // Tabs
  node('tab-explore').addEventListener('click', () => {
    gameMode = 'explore';
    state = model.initialState(config.defaultOuterR, config.defaultInnerR, config.defaultSkin);
    render();
  });
  node('tab-mission').addEventListener('click', () => {
    gameMode = 'mission';
    loadMission(missionIndex);
  });

  // Mission checks
  node('mission-pills').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-mission-idx]');
    if (!btn) return;
    loadMission(Number(btn.dataset.missionIdx));
  });
  node('mission-hint-btn').addEventListener('click', () => {
    const m = config.missions[missionIndex];
    if (!m) return;
    const fb = node('mission-feedback');
    fb.textContent = `💡 提示：${m.hint}`;
    fb.classList.remove('is-pass');
    fb.hidden = false;
  });
  node('mission-check-btn').addEventListener('click', () => {
    const m = config.missions[missionIndex];
    const result = model.evaluateAnswer(node('mission-answer').value, m, config.pi);
    const fb = node('mission-feedback');
    fb.textContent = result.feedback;
    fb.classList.toggle('is-pass', result.passed);
    fb.hidden = false;
    if (result.passed) {
      completedMissions.add(m.id);
      state = { ...state, dataHidden: false };
      playTone('win');
      spawnParticles(CX, CY, 18);
      render();
    } else {
      playTone('warn');
    }
  });
  node('mission-next-btn').addEventListener('click', () => loadMission(missionIndex + 1));

  // Export & Whiteboard Host Relay
  const isEmbedded = (() => {
    try {
      return window.parent && window.parent !== window;
    } catch {
      return true;
    }
  })();
  const pendingExports = new Map();

  function safeFilename(base, ext) {
    const cleaned = String(base || '故宫青玉圆环')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 48);
    return `${cleaned || '故宫青玉圆环'}.${ext}`;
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
      status.textContent = '当前嵌入环境未响应下载请求，请单独打开课件页下载，或使用「复制给其他智能体」。';
    }, 5000);
    pendingExports.set(requestId, { timer, status });
    window.parent.postMessage(
      {
        type: 'courseware:export-request',
        requestId,
        coursewareId: config.id || 'gu-gong-yuan-huan',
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
      status.textContent = '已复制跨智能体规格包，可直接粘贴给 DeepSeek / 豆包 / Kimi 继续改编！';
    } catch {
      status.textContent = '当前环境限制剪贴板写入，请点击右侧「下载 .md 规格包」。';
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

  // Whiteboard AI Assistant live preview & undo sync
  window.addEventListener('message', (event) => {
    const payload = event.data;
    if (!payload || typeof payload !== 'object') return;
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
      state = model.initialState(config.defaultOuterR, config.defaultInnerR, config.defaultSkin);
      render();
    } else if (payload.type === 'courseware:restore-default') {
      config = cfgLib.defaultConfig();
      isPreview = false;
      state = model.initialState(config.defaultOuterR, config.defaultInnerR, config.defaultSkin);
      render();
    }
  });

  render();
})();
