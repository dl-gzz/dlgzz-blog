/**
 * 《AI 刊 · NO.01》— 纯白底 2:3（1:1.493）精准比例斜角卷页引擎
 */

const sheets = Array.from(document.querySelectorAll('.sheet'));
const book = document.getElementById('book');
const TOTAL_SHEETS = sheets.length;
let currentSheet = 0;
let activeAnim = null;
const mobileLayout = window.matchMedia('(max-width: 768px) and (orientation: portrait)');
const pages = sheets.flatMap(sheet => Array.from(sheet.querySelectorAll('.face')));
let mobilePage = 0;

function updateMobilePage() {
  pages.forEach((page, index) => {
    page.classList.toggle('mobile-current', index === mobilePage);
    page.parentElement.classList.toggle('mobile-visible',
      page.parentElement === pages[mobilePage].parentElement);
  });
  document.getElementById('mobile-prev').disabled = mobilePage === 0;
  document.getElementById('mobile-next').disabled = mobilePage === pages.length - 1;
  document.getElementById('mobile-page').textContent = `${mobilePage + 1} / ${pages.length}`;
  const pad = pages[mobilePage].querySelector('.page-pad');
  if (pad) pad.scrollTop = 0;
  try {
    sessionStorage.setItem('ai-kan-mobile-page', String(mobilePage));
    sessionStorage.setItem('ai-kan-sheet', String(Math.ceil(mobilePage / 2)));
    history.replaceState(null, '', `${location.pathname}${mobilePage ? '#page=' + mobilePage : ''}`);
  } catch (_) {}
}

function showMobilePage(target) {
  mobilePage = Math.max(0, Math.min(pages.length - 1, target));
  updateMobilePage();
}

sheets.forEach((s) => {
  const back = s.querySelector('.face.back');
  if (back && !back.querySelector('.curl-sheen')) {
    const sheen = document.createElement('div');
    sheen.className = 'curl-sheen';
    back.appendChild(sheen);
  }
});

function clampCornerPoint(px, py, W, H) {
  let x = Math.max(-W, Math.min(W - 0.5, px));
  let y = Math.max(H * 0.14, Math.min(H, py));

  const distB = Math.hypot(x, y - H);
  if (distB > W) {
    x = (x / distB) * W;
    y = H + ((y - H) / distB) * W;
  }

  const maxTop = Math.hypot(W, H);
  const distT = Math.hypot(x, y);
  if (distT > maxTop) {
    x = (x / distT) * maxTop;
    y = (y / distT) * maxTop;
  }
  return { x, y };
}

function applyDiagonalCurl(sheetIdx, rawPx, rawPy) {
  const sheet = sheets[sheetIdx];
  if (!sheet) return;
  const W = sheet.offsetWidth;
  const H = sheet.offsetHeight;
  const { x: px, y: py } = clampCornerPoint(rawPx, rawPy, W, H);

  const front = sheet.querySelector('.face.front');
  const back = sheet.querySelector('.face.back');

  sheet.classList.add('curling');
  sheet.classList.remove('flipped', 'hidden-deep');
  sheet.style.zIndex = TOTAL_SHEETS + 30;
  if (sheets[sheetIdx + 1]) sheets[sheetIdx + 1].classList.remove('hidden-deep');
  if (sheets[sheetIdx - 1]) sheets[sheetIdx - 1].classList.remove('hidden-deep');

  const nx = W - px;
  const ny = H - py;
  const mx = (W + px) / 2;
  const my = (H + py) / 2;

  const xBottom = nx > 0.001 ? mx - (H - my) * (ny / nx) : W;
  const yRight = ny > 0.001 ? my - (W - mx) * (nx / ny) : -9999;
  const xTop = nx > 0.001 ? mx + my * (ny / nx) : W;

  const xb = Math.max(0, Math.min(W, xBottom));
  const yr = Math.max(0, Math.min(H, yRight));
  const xt = Math.max(0, Math.min(W, xTop));

  const isTri = (yRight >= 0 && yRight <= H);
  const pTopX = isTri ? W : xt;
  const pRightX = isTri ? W : xt;
  const pRightY = isTri ? yr : 0;
  front.style.clipPath = `polygon(0px 0px, ${pTopX}px 0px, ${pRightX}px ${pRightY}px, ${xb}px ${H}px, 0px ${H}px)`;

  const alpha = Math.atan2(ny, nx);
  const rotDeg = (2 * alpha * 180) / Math.PI;
  back.style.transform = `translate3d(${px}px, ${py - H}px, 0) rotate(${rotDeg}deg)`;

  const backBottomW = W - xb;
  const backTopW = isTri ? 0 : (W - xt);
  const backTopY = isTri ? yr : 0;
  back.style.clipPath = `polygon(0px ${H}px, ${backBottomW}px ${H}px, ${backTopW}px ${backTopY}px, 0px ${backTopY}px)`;

  const progress = Math.max(0, Math.min(1, (W - px) / (2 * W)));
  if (sheetIdx === 0) {
    book.style.transform = `translateX(${-0.5 * (1 - progress) * W}px)`;
  } else if (sheetIdx === TOTAL_SHEETS - 1) {
    book.style.transform = `translateX(${0.5 * progress * W}px)`;
  }
}

function clearCurl(sheet) {
  sheet.classList.remove('curling');
  const f = sheet.querySelector('.face.front');
  const b = sheet.querySelector('.face.back');
  f.style.clipPath = '';
  b.style.clipPath = '';
  b.style.transform = '';
}

function updateBookState() {
  if (activeAnim) { cancelAnimationFrame(activeAnim); activeAnim = null; }
  book.style.transition = '';
  book.style.transform = '';
  book.classList.toggle('closed-front', currentSheet === 0);
  book.classList.toggle('closed-back', currentSheet === TOTAL_SHEETS);

  sheets.forEach((sheet, idx) => {
    clearCurl(sheet);
    const isFlipped = idx < currentSheet;
    sheet.classList.toggle('flipped', isFlipped);
    sheet.classList.toggle('is-right-top', idx === currentSheet);
    sheet.classList.toggle('is-left-top', idx === currentSheet - 1);
    const isVis = (idx === currentSheet - 1) || (idx === currentSheet) || (idx === currentSheet + 1);
    sheet.classList.toggle('hidden-deep', !isVis);
    sheet.style.zIndex = isFlipped ? (idx + 1) : (TOTAL_SHEETS - idx + 10);
  });

  try {
    sessionStorage.setItem('ai-kan-sheet', String(currentSheet));
    const targetHash = currentSheet > 0 ? `#p=${currentSheet}` : '';
    if (window.location.hash !== targetHash) {
      history.replaceState(null, '', `${window.location.pathname}${targetHash}`);
    }
  } catch (_) {}

  const coverVideo = document.getElementById('cover-video');
  if (coverVideo && currentSheet !== 0) {
    coverVideo.pause();
    coverVideo.currentTime = 0;
  }

  if (currentSheet === 2) {
    const jade = document.getElementById('jade-3d-iframe');
    if (jade && !jade.dataset.loaded) {
      jade.dataset.loaded = '1';
      jade.src = jade.dataset.src;
    }
  }
}

function animateTurn(sheetIdx, fromX, fromY, toX, toY, onComplete, duration = 1200) {
  if (activeAnim) cancelAnimationFrame(activeAnim);
  book.style.transition = 'none';
  const W = sheets[sheetIdx].offsetWidth;
  const H = sheets[sheetIdx].offsetHeight;
  const start = performance.now();

  function step(now) {
    const rawT = Math.min(1, (now - start) / duration);
    const t = -(Math.cos(Math.PI * rawT) - 1) / 2;
    const px = fromX + (toX - fromX) * t;
    const distFromRight = Math.max(0, W - px);
    const maxLift = Math.min(H * 0.20, distFromRight * 0.58);
    const py = Math.min(H, (fromY + (toY - fromY) * t) - Math.sin(t * Math.PI) * maxLift);

    applyDiagonalCurl(sheetIdx, px, py);

    if (rawT < 1) {
      activeAnim = requestAnimationFrame(step);
    } else {
      activeAnim = null;
      onComplete();
    }
  }
  activeAnim = requestAnimationFrame(step);
}

function nextSheet() {
  if (activeAnim || currentSheet >= TOTAL_SHEETS) return;
  const idx = currentSheet;
  const W = sheets[idx].offsetWidth, H = sheets[idx].offsetHeight;
  animateTurn(idx, W - 2, H - 1, -W, H, () => { currentSheet++; updateBookState(); }, 1200);
}

function prevSheet() {
  if (activeAnim || currentSheet <= 0) return;
  const idx = currentSheet - 1;
  const W = sheets[idx].offsetWidth, H = sheets[idx].offsetHeight;
  animateTurn(idx, -W + 2, H - 1, W, H, () => { currentSheet--; updateBookState(); }, 1200);
}

// Cover ambient art
function initCanvases() {
  const c1 = document.getElementById('cover-canvas');
  if (c1) {
    const ctx = c1.getContext('2d');
    let t = 0;
    function loop1() {
      if (!activeAnim) {
        t += 0.015;
        const w = c1.width, h = c1.height;
        ctx.fillStyle = '#121418';
        ctx.fillRect(0, 0, w, h);
        const cx = w * (0.5 + Math.sin(t) * 0.08);
        const cy = h * (0.48 + Math.cos(t * 0.8) * 0.08);
        const g = ctx.createRadialGradient(cx, cy, 12, cx, cy, 240);
        g.addColorStop(0, 'rgba(0,113,227,0.72)');
        g.addColorStop(0.55, 'rgba(41,151,255,0.16)');
        g.addColorStop(1, 'rgba(18,20,24,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      requestAnimationFrame(loop1);
    }
    loop1();
  }

  const c2 = document.getElementById('p2-canvas');
  if (c2) {
    const ctx = c2.getContext('2d');
    let f = 0;
    function loop2() {
      if (!activeAnim) {
        f += 0.028;
        const w = c2.width, h = c2.height;
        ctx.fillStyle = '#141518';
        ctx.fillRect(0, 0, w, h);
        const bars = 26, step = (w - 64) / bars;
        for (let i = 0; i < bars; i++) {
          const amp = Math.abs(Math.sin(f + i * 0.36)) * 200 + 28;
          ctx.fillStyle = i % 4 === 0 ? '#0071E3' : 'rgba(255,255,255,0.24)';
          ctx.fillRect(32 + i * step, h / 2 - amp / 2, step * 0.5, amp);
        }
      }
      requestAnimationFrame(loop2);
    }
    loop2();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  // Restore exact spread when returning from article/skill or via #p=N / ?sheet=N
  const params = new URLSearchParams(window.location.search);
  const hashMatch = window.location.hash.match(/^#p=(\d+)$/);
  const pageMatch = window.location.hash.match(/^#page=(\d+)$/);
  const isReturning = params.get('restore') === '1' || /\/(article|skill)\.html/.test(document.referrer);
  let restored = null;
  if (params.has('sheet')) {
    restored = parseInt(params.get('sheet'), 10);
  } else if (hashMatch) {
    restored = parseInt(hashMatch[1], 10);
  } else if (pageMatch) {
    restored = Math.ceil(Number(pageMatch[1]) / 2);
  } else if (isReturning) {
    try {
      const saved = sessionStorage.getItem('ai-kan-sheet');
      if (saved !== null) restored = parseInt(saved, 10);
    } catch (_) {}
  }
  if (Number.isInteger(restored) && restored >= 0 && restored <= TOTAL_SHEETS) {
    currentSheet = restored;
    book.style.transition = 'none';
  }
  const desktopToMobile = () => Math.max(0, Math.min(pages.length - 1, currentSheet > 0 ? currentSheet * 2 - 1 : 0));
  function setLayout() {
    document.body.classList.toggle('mobile-reader', mobileLayout.matches);
    if (mobileLayout.matches) {
      if (activeAnim) cancelAnimationFrame(activeAnim);
      activeAnim = null;
      sheets.forEach(clearCurl);
      showMobilePage(desktopToMobile());
    } else {
      updateBookState();
    }
  }
  let savedMobilePage = null;
  if (isReturning) {
    try { savedMobilePage = sessionStorage.getItem('ai-kan-mobile-page'); } catch (_) {}
  }
  setLayout();
  if (mobileLayout.matches) {
    let page = pageMatch ? Number(pageMatch[1]) : desktopToMobile();
    if (!pageMatch && isReturning) {
      if (savedMobilePage !== null && /^\d+$/.test(savedMobilePage)) page = Number(savedMobilePage);
    }
    showMobilePage(page);
  }
  mobileLayout.addEventListener('change', () => {
    if (!mobileLayout.matches) currentSheet = Math.ceil(mobilePage / 2);
    setLayout();
  });
  document.getElementById('mobile-prev').addEventListener('click', () => showMobilePage(mobilePage - 1));
  document.getElementById('mobile-next').addEventListener('click', () => showMobilePage(mobilePage + 1));
  requestAnimationFrame(() => { book.style.transition = ''; });
  initCanvases();

  // Live-Photo hover trigger on cover: static by default, animates while pointer hovers
  const coverFace = document.querySelector('.cover-face');
  const coverVideo = document.getElementById('cover-video');
  if (coverFace && coverVideo) {
    coverFace.addEventListener('mouseenter', () => {
      if (currentSheet === 0 && !activeAnim) {
        coverVideo.play().catch(() => {});
      }
    });
    coverFace.addEventListener('mouseleave', () => {
      coverVideo.pause();
      coverVideo.currentTime = 0;
    });
  }

  document.querySelectorAll('[data-turn="next"]').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); nextSheet(); }));
  document.querySelectorAll('[data-turn="prev"]').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); prevSheet(); }));

  let drag = null;
  book.addEventListener('pointerdown', (e) => {
    if (mobileLayout.matches || e.button !== 0 || activeAnim) return;
    if (e.target.closest('a, button, iframe')) return;
    e.preventDefault();
    const rect = book.getBoundingClientRect();
    const pageW = rect.width / 2, pageH = rect.height;
    const relX = e.clientX - rect.left;
    const onRight = currentSheet === 0 ? true : (currentSheet === TOTAL_SHEETS ? false : relX >= pageW);
    const dir = onRight ? 'next' : 'prev';
    const sheetIdx = dir === 'next' ? currentSheet : currentSheet - 1;
    if (sheetIdx < 0 || sheetIdx >= TOTAL_SHEETS) return;

    drag = { dir, sheetIdx, originX: rect.left + pageW, originY: rect.top, pageW, pageH, startX: e.clientX, startY: e.clientY, px: dir === 'next' ? pageW : -pageW, py: pageH, active: false };
  });

  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    e.preventDefault();
    if (!drag.active && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 8) return;
    if (!drag.active) { drag.active = true; book.style.transition = 'none'; document.body.classList.add('is-dragging'); }
    const lx = e.clientX - drag.originX;
    const ly = e.clientY - drag.originY;
    drag.px = Math.max(-drag.pageW, Math.min(drag.pageW - 2, lx));
    drag.py = Math.max(drag.pageH * 0.28, Math.min(drag.pageH, Math.max(ly, drag.pageH - Math.abs(drag.pageW - drag.px) * 0.35)));
    applyDiagonalCurl(drag.sheetIdx, drag.px, drag.py);
  });

  function finishDrag() {
    document.body.classList.remove('is-dragging');
    if (!drag) return;
    const d = drag;
    drag = null;
    if (!d.active) return;
    if (d.dir === 'next') {
      if (d.px < d.pageW * 0.25) animateTurn(d.sheetIdx, d.px, d.py, -d.pageW, d.pageH, () => { currentSheet++; updateBookState(); }, 880);
      else animateTurn(d.sheetIdx, d.px, d.py, d.pageW, d.pageH, () => updateBookState(), 520);
    } else {
      if (d.px > -d.pageW * 0.25) animateTurn(d.sheetIdx, d.px, d.py, d.pageW, d.pageH, () => { currentSheet--; updateBookState(); }, 880);
      else animateTurn(d.sheetIdx, d.px, d.py, -d.pageW, d.pageH, () => updateBookState(), 520);
    }
  }
  window.addEventListener('pointerup', finishDrag);
  window.addEventListener('pointercancel', finishDrag);

  window.addEventListener('keydown', (e) => {
    if (mobileLayout.matches) {
      if (e.key === 'ArrowRight') showMobilePage(mobilePage + 1);
      else if (e.key === 'ArrowLeft') showMobilePage(mobilePage - 1);
      return;
    }
    if (e.key === 'ArrowRight') nextSheet();
    else if (e.key === 'ArrowLeft') prevSheet();
  });
});
