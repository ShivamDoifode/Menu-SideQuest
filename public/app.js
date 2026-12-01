(() => {
  const MEAL_ORDER = ['breakfast', 'lunch', 'snacks', 'dinner'];
  const DEFAULT_WINDOWS = {
    breakfast: { label: 'Breakfast', start: '07:00', end: '10:00' },
    lunch: { label: 'Lunch', start: '12:00', end: '14:30' },
    snacks: { label: 'Snacks', start: '16:30', end: '18:15' },
    dinner: { label: 'Dinner', start: '19:30', end: '22:00' },
  };
  const VALID_THEMES = new Set(['light', 'dark', 'forest']);

  const state = {
    menu: null,
    activeSectionIndex: 0,
    mealFilter: 'all',
    showFullMenu: false,
    showPast: false,
  };

  const els = {
    liveClock: document.getElementById('live-clock'),
    emptyState: document.getElementById('empty-state'),
    sectionTabsWrap: document.getElementById('section-tabs-wrap'),
    sectionTabs: document.getElementById('section-tabs'),
    heroSection: document.getElementById('hero-section'),
    todaySection: document.getElementById('today-section'),
    todayHeading: document.getElementById('today-heading'),
    todaySubheading: document.getElementById('today-subheading'),
    todayGrid: document.getElementById('today-grid'),
    tomorrowSection: document.getElementById('tomorrow-section'),
    tomorrowSubheading: document.getElementById('tomorrow-subheading'),
    tomorrowCardWrap: document.getElementById('tomorrow-card-wrap'),
    fullMenuBar: document.getElementById('full-menu-bar'),
    toggleFullMenuBtn: document.getElementById('toggle-full-menu-btn'),
    scheduleSection: document.getElementById('schedule-section'),
    scheduleHeading: document.getElementById('schedule-heading'),
    scheduleMeta: document.getElementById('schedule-meta'),
    daysList: document.getElementById('days-list'),
    pastWrap: document.getElementById('past-wrap'),
    pastToggleBtn: document.getElementById('past-toggle-btn'),
    pastDaysList: document.getElementById('past-days-list'),
    instructionsSection: document.getElementById('instructions-section'),
    instructionsList: document.getElementById('instructions-list'),
    menuUpdatedInfo: document.getElementById('menu-updated-info'),
    openUploadBtn: document.getElementById('open-upload-btn'),
    emptyUploadBtn: document.getElementById('empty-upload-btn'),
    uploadModal: document.getElementById('upload-modal'),
    closeModalBtn: document.getElementById('close-modal-btn'),
    cancelModalBtn: document.getElementById('cancel-modal-btn'),
    modalBackdropClose: document.getElementById('modal-backdrop-close'),
    uploadForm: document.getElementById('upload-form'),
    uploadCode: document.getElementById('upload-code'),
    toggleCodeBtn: document.getElementById('toggle-code-btn'),
    uploadFile: document.getElementById('upload-file'),
    dropzone: document.getElementById('dropzone'),
    dropzoneTitle: document.getElementById('dropzone-title'),
    formFeedback: document.getElementById('form-feedback'),
    submitUploadBtn: document.getElementById('submit-upload-btn'),
    themeRadios: document.querySelectorAll('input.theme-controller[name="theme-radios"]'),
  };

  function initThemeController() {
    let current = 'light';
    try {
      const saved = localStorage.getItem('mess-menu-theme');
      if (saved && VALID_THEMES.has(saved)) current = saved;
    } catch {
      current = 'light';
    }

    document.documentElement.setAttribute('data-theme', current);
    els.themeRadios.forEach((radio) => {
      radio.checked = radio.value === current;
      radio.addEventListener('change', () => {
        if (!radio.checked || !VALID_THEMES.has(radio.value)) return;
        document.documentElement.setAttribute('data-theme', radio.value);
        try {
          localStorage.setItem('mess-menu-theme', radio.value);
        } catch {
          // Ignore storage restrictions
        }
      });
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toIsoDate(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function toMinutes(hhmm) {
    const [h, m] = String(hhmm || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function format12h(hhmm) {
    const [hRaw, mRaw] = String(hhmm || '00:00').split(':').map(Number);
    const period = hRaw >= 12 ? 'PM' : 'AM';
    const h12 = hRaw % 12 || 12;
    return `${h12}:${pad2(mRaw)} ${period}`;
  }

  function formatDuration(mins) {
    if (mins <= 1) return 'in 1m';
    if (mins < 60) return `in ${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `in ${h}h ${m}m` : `in ${h}h`;
  }

  function formatHumanDate(isoDate, fallbackDayName) {
    if (!isoDate) return fallbackDayName || '';
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  function updateClock() {
    const now = new Date();
    const dateStr = now.toLocaleDateString(undefined, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const timeStr = now.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
    els.liveClock.textContent = `${dateStr} · ${timeStr}`;
  }

  function getActiveSection(menu) {
    if (!menu) return null;
    if (Array.isArray(menu.sections) && menu.sections.length > 0) {
      const idx = Math.min(state.activeSectionIndex, menu.sections.length - 1);
      return menu.sections[idx];
    }
    return {
      name: 'Mess Menu',
      entries: menu.entries || [],
    };
  }

  function getMealWindows(menu) {
    const merged = {};
    for (const key of MEAL_ORDER) {
      merged[key] = {
        ...DEFAULT_WINDOWS[key],
        ...((menu && menu.mealWindows && menu.mealWindows[key]) || {}),
      };
    }
    return merged;
  }

  function classifyMealsForNow(minutesNow, windows) {
    let activeKey = null;
    let nextKey = null;
    let minsUntilNext = null;

    const statuses = {};
    for (const key of MEAL_ORDER) {
      const w = windows[key];
      const start = toMinutes(w.start);
      const end = toMinutes(w.end);
      if (minutesNow >= start && minutesNow <= end) {
        statuses[key] = 'now';
        activeKey = key;
      } else if (minutesNow < start) {
        statuses[key] = 'upcoming';
        if (!nextKey) {
          nextKey = key;
          minsUntilNext = start - minutesNow;
        }
      } else {
        statuses[key] = 'past';
      }
    }

    return { activeKey, nextKey, minsUntilNext, statuses };
  }

  function renderSectionTabs(menu) {
    const sections = menu && Array.isArray(menu.sections) ? menu.sections : [];
    if (sections.length <= 1) {
      els.sectionTabsWrap.classList.add('hidden');
      els.sectionTabs.innerHTML = '';
      return;
    }

    els.sectionTabsWrap.classList.remove('hidden');
    els.sectionTabs.innerHTML = sections
      .map(
        (sec, idx) => `
          <button
            type="button"
            class="tab font-semibold ${idx === state.activeSectionIndex ? 'tab-active' : ''}"
            data-section-idx="${idx}"
            role="tab"
            aria-selected="${idx === state.activeSectionIndex}"
          >
            ${escapeHtml(sec.name)}
          </button>
        `
      )
      .join('');
  }

  function renderSpecialExtrasHtml(extras, isHero = false) {
    if (!Array.isArray(extras) || extras.length === 0) return '';
    return `
      <div class="spl-extras-box ${isHero ? 'mt-4' : 'mt-3'}">
        <div class="spl-extras-label">
          <span class="badge badge-secondary badge-xs font-bold">SPL</span>
          <span>Extra in Special Mess</span>
        </div>
        <ul class="spl-extras-list">
          ${extras.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
        </ul>
      </div>
    `;
  }

  function renderHero({ todayEntry, tomorrowEntry, windows, timing, now, sectionName }) {
    const todayIso = toIsoDate(now);
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const tomorrowIso = toIsoDate(tomorrow);

    let mode = 'muted';
    let pillHtml = '';
    let title = '';
    let dateLine = '';
    let windowLine = '';
    let dishes = [];
    let splExtras = [];

    if (todayEntry && timing.activeKey) {
      const key = timing.activeKey;
      const w = windows[key];
      mode = 'is-now';
      pillHtml = `<span class="badge badge-success font-bold gap-1.5"><span class="live-dot"></span>Serving Now</span>`;
      title = w.label;
      dateLine = `Today · ${formatHumanDate(todayEntry.date || todayIso, todayEntry.dayName)}`;
      windowLine = `${format12h(w.start)} – ${format12h(w.end)}`;
      dishes = todayEntry.meals[key] || [];
      splExtras = (todayEntry.specialExtras && todayEntry.specialExtras[key]) || [];
    } else if (todayEntry && timing.nextKey) {
      const key = timing.nextKey;
      const w = windows[key];
      mode = 'is-next';
      const countdown = formatDuration(timing.minsUntilNext);
      pillHtml = `<span class="badge badge-warning font-bold">Up Next · ${escapeHtml(countdown)}</span>`;
      title = w.label;
      dateLine = `Today · ${formatHumanDate(todayEntry.date || todayIso, todayEntry.dayName)}`;
      windowLine = `${format12h(w.start)} – ${format12h(w.end)}`;
      dishes = todayEntry.meals[key] || [];
      splExtras = (todayEntry.specialExtras && todayEntry.specialExtras[key]) || [];
    } else if (tomorrowEntry && (tomorrowEntry.meals.breakfast || []).length > 0) {
      const w = windows.breakfast;
      mode = 'is-next';
      pillHtml = `<span class="badge badge-warning font-bold">Up Next · Tomorrow</span>`;
      title = `Tomorrow's ${w.label}`;
      dateLine = formatHumanDate(tomorrowEntry.date || tomorrowIso, tomorrowEntry.dayName);
      windowLine = `${format12h(w.start)} – ${format12h(w.end)}`;
      dishes = tomorrowEntry.meals.breakfast || [];
      splExtras = (tomorrowEntry.specialExtras && tomorrowEntry.specialExtras.breakfast) || [];
    } else if (todayEntry) {
      const w = windows.dinner;
      mode = 'is-past';
      pillHtml = `<span class="badge badge-ghost font-semibold">Mess Closed for Today</span>`;
      title = `Today's ${w.label}`;
      dateLine = formatHumanDate(todayEntry.date || todayIso, todayEntry.dayName);
      windowLine = `Ended at ${format12h(w.end)}`;
      dishes = todayEntry.meals.dinner || [];
      splExtras = (todayEntry.specialExtras && todayEntry.specialExtras.dinner) || [];
    } else {
      els.heroSection.classList.add('hidden');
      return;
    }

    const sectionTag = sectionName && sectionName !== 'Mess Menu' ? ` · ${sectionName}` : '';
    const dishesHtml =
      dishes.length > 0
        ? `<ul class="hero-dishes">${dishes.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>`
        : `<p class="text-sm text-base-content/70">No items listed for this meal.</p>`;

    els.heroSection.classList.remove('hidden');
    els.heroSection.innerHTML = `
      <div class="hero-card ${mode}">
        <div class="hero-top">
          ${pillHtml}
          <span class="text-sm font-semibold text-base-content/70">${escapeHtml(windowLine)}</span>
        </div>
        <h2 class="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">${escapeHtml(title)}</h2>
        <p class="text-sm text-base-content/70 mt-1 mb-4">${escapeHtml(dateLine + sectionTag)}</p>
        ${dishesHtml}
        ${renderSpecialExtrasHtml(splExtras, true)}
      </div>
    `;
  }

  function renderTodaySection({ todayEntry, windows, timing, isFallbackUpcoming }) {
    if (!todayEntry) {
      els.todaySection.classList.add('hidden');
      return;
    }

    els.todaySection.classList.remove('hidden');
    els.todayHeading.textContent = isFallbackUpcoming
      ? `Next Scheduled Menu (${formatHumanDate(todayEntry.date, todayEntry.dayName)})`
      : "Today's Menu";
    els.todaySubheading.textContent = isFallbackUpcoming
      ? 'No menu entry found for today — showing the closest upcoming day.'
      : `${formatHumanDate(todayEntry.date, todayEntry.dayName)} · Current & upcoming meals pinned first`;

    const priority = { now: 0, upcoming: 1, past: 2 };
    const orderedMeals = [...MEAL_ORDER].sort((a, b) => {
      if (isFallbackUpcoming) return MEAL_ORDER.indexOf(a) - MEAL_ORDER.indexOf(b);
      const pa = priority[timing.statuses[a]] ?? 1;
      const pb = priority[timing.statuses[b]] ?? 1;
      if (pa !== pb) return pa - pb;
      return MEAL_ORDER.indexOf(a) - MEAL_ORDER.indexOf(b);
    });

    els.todayGrid.innerHTML = orderedMeals
      .map((mealKey) => {
        const w = windows[mealKey];
        const status = isFallbackUpcoming ? 'upcoming' : timing.statuses[mealKey];
        const dishes = todayEntry.meals[mealKey] || [];

        let cardClass = '';
        let badgeHtml = '';
        if (!isFallbackUpcoming) {
          if (status === 'now') {
            cardClass = 'is-active';
            badgeHtml = `<span class="badge badge-success badge-sm font-bold">Now</span>`;
          } else if (mealKey === timing.nextKey) {
            cardClass = 'is-next';
            badgeHtml = `<span class="badge badge-warning badge-sm font-bold">Next</span>`;
          } else if (status === 'past') {
            cardClass = 'is-past';
            badgeHtml = `<span class="badge badge-ghost badge-sm">Served</span>`;
          }
        }

        const splExtras = (todayEntry.specialExtras && todayEntry.specialExtras[mealKey]) || [];
        const listHtml =
          dishes.length > 0
            ? `<ul class="dish-list">${dishes.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>`
            : `<p class="text-sm italic text-base-content/50">Not listed</p>`;

        return `
          <article class="meal-card ${cardClass}">
            <div class="meal-card-head">
              <div>
                <h3 class="text-base font-bold">${escapeHtml(w.label)}</h3>
                <div class="text-xs text-base-content/60 font-medium">${escapeHtml(format12h(w.start))} – ${escapeHtml(format12h(w.end))}</div>
              </div>
              ${badgeHtml}
            </div>
            ${listHtml}
            ${renderSpecialExtrasHtml(splExtras, false)}
          </article>
        `;
      })
      .join('');
  }

  function renderDayCard(entry, windows, tagText, mealFilter = 'all') {
    const mealsToShow = mealFilter === 'all' ? MEAL_ORDER : [mealFilter];

    const colsHtml = mealsToShow
      .map((mealKey) => {
        const w = windows[mealKey];
        const dishes = entry.meals[mealKey] || [];
        const splExtras = (entry.specialExtras && entry.specialExtras[mealKey]) || [];
        const itemsHtml =
          dishes.length > 0
            ? `<ul class="dish-list">${dishes.map((d) => `<li>${escapeHtml(d)}</li>`).join('')}</ul>`
            : `<p class="text-sm italic text-base-content/50">Not listed</p>`;
        return `
          <div class="day-meal-col">
            <h4>${escapeHtml(w.label)}</h4>
            ${itemsHtml}
            ${renderSpecialExtrasHtml(splExtras, false)}
          </div>
        `;
      })
      .join('');

    const title = entry.date
      ? formatHumanDate(entry.date, entry.dayName)
      : entry.dayName || 'Day';

    return `
      <article class="day-card">
        <div class="day-card-head">
          <h3 class="text-base font-bold">${escapeHtml(title)}</h3>
          ${tagText ? `<span class="badge badge-ghost badge-sm font-semibold">${escapeHtml(tagText)}</span>` : ''}
        </div>
        <div class="day-meals-grid">${colsHtml}</div>
      </article>
    `;
  }

  function renderTomorrowSection({ tomorrowEntry, windows }) {
    if (!tomorrowEntry) {
      els.tomorrowSection.classList.add('hidden');
      els.tomorrowCardWrap.innerHTML = '';
      return;
    }

    els.tomorrowSection.classList.remove('hidden');
    els.tomorrowSubheading.textContent = formatHumanDate(
      tomorrowEntry.date,
      tomorrowEntry.dayName
    );
    els.tomorrowCardWrap.innerHTML = renderDayCard(tomorrowEntry, windows, 'Tomorrow', 'all');
  }

  function renderFullSchedule({
    otherUpcoming,
    pastEntries,
    windows,
    hasDated,
    hasAnyFullContent,
  }) {
    if (!hasAnyFullContent) {
      els.fullMenuBar.classList.add('hidden');
      els.scheduleSection.classList.add('hidden');
      return;
    }

    els.fullMenuBar.classList.remove('hidden');
    const extraCount = otherUpcoming.length + pastEntries.length;
    els.toggleFullMenuBtn.textContent = state.showFullMenu
      ? 'Show Today & Tomorrow Only'
      : extraCount > 0
        ? `View Full Menu (${extraCount} more day${extraCount === 1 ? '' : 's'})`
        : 'View Full Menu';
    els.toggleFullMenuBtn.setAttribute('aria-expanded', String(state.showFullMenu));

    if (!state.showFullMenu) {
      els.scheduleSection.classList.add('hidden');
      return;
    }

    els.scheduleSection.classList.remove('hidden');
    els.scheduleHeading.textContent = hasDated ? 'Rest of the Month / Week' : 'Rest of the Week';
    els.scheduleMeta.textContent = `${otherUpcoming.length} more upcoming day(s)`;

    els.daysList.innerHTML =
      otherUpcoming.length > 0
        ? otherUpcoming
            .map((entry) => renderDayCard(entry, windows, '', state.mealFilter))
            .join('')
        : `<p class="text-sm italic text-base-content/50">No additional upcoming days beyond tomorrow.</p>`;

    if (pastEntries.length > 0) {
      els.pastWrap.classList.remove('hidden');
      els.pastToggleBtn.textContent = state.showPast
        ? `Hide previous days (${pastEntries.length})`
        : `Show previous days (${pastEntries.length})`;
      els.pastToggleBtn.setAttribute('aria-expanded', String(state.showPast));
      els.pastDaysList.classList.toggle('hidden', !state.showPast);
      els.pastDaysList.innerHTML = state.showPast
        ? [...pastEntries]
            .reverse()
            .map((entry) => renderDayCard(entry, windows, 'Past', state.mealFilter))
            .join('')
        : '';
    } else {
      els.pastWrap.classList.add('hidden');
      els.pastDaysList.innerHTML = '';
    }
  }

  function renderInstructions(menu) {
    const list = menu && Array.isArray(menu.instructions) ? menu.instructions : [];
    if (list.length === 0 || !state.showFullMenu) {
      els.instructionsSection.classList.add('hidden');
      els.instructionsList.innerHTML = '';
      return;
    }
    els.instructionsSection.classList.remove('hidden');
    els.instructionsList.innerHTML = list
      .map((line) => `<li>${escapeHtml(line.replace(/^\d+\.\s*/, ''))}</li>`)
      .join('');
  }

  function render() {
    updateClock();
    const menu = state.menu;

    if (!menu) {
      els.emptyState.classList.remove('hidden');
      els.sectionTabsWrap.classList.add('hidden');
      els.heroSection.classList.add('hidden');
      els.todaySection.classList.add('hidden');
      els.tomorrowSection.classList.add('hidden');
      els.fullMenuBar.classList.add('hidden');
      els.scheduleSection.classList.add('hidden');
      els.instructionsSection.classList.add('hidden');
      els.menuUpdatedInfo.textContent = 'No menu uploaded yet';
      return;
    }

    els.emptyState.classList.add('hidden');
    renderSectionTabs(menu);

    const section = getActiveSection(menu);
    const entries = (section && section.entries) || [];
    const windows = getMealWindows(menu);
    const now = new Date();
    const todayIso = toIsoDate(now);
    const tomorrowDt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const tomorrowIso = toIsoDate(tomorrowDt);
    const todayDayIdx = now.getDay();
    const tomorrowDayIdx = tomorrowDt.getDay();
    const minutesNow = now.getHours() * 60 + now.getMinutes();

    const hasDated = entries.some((e) => Boolean(e.date));
    let todayEntry = null;
    let tomorrowEntry = null;
    let otherUpcoming = [];
    let pastEntries = [];
    let isFallbackUpcoming = false;

    if (hasDated) {
      todayEntry = entries.find((e) => e.date === todayIso) || null;
      tomorrowEntry = entries.find((e) => e.date === tomorrowIso) || null;

      if (todayEntry) {
        otherUpcoming = entries.filter(
          (e) => e.date > todayIso && (!tomorrowEntry || e.date !== tomorrowEntry.date)
        );
        pastEntries = entries.filter((e) => e.date < todayIso);
      } else if (tomorrowEntry) {
        otherUpcoming = entries.filter((e) => e.date > tomorrowIso);
        pastEntries = entries.filter((e) => e.date < todayIso);
      } else {
        const future = entries.filter((e) => e.date > todayIso);
        if (future.length > 0) {
          isFallbackUpcoming = true;
          todayEntry = future[0];
          otherUpcoming = future.slice(1);
          pastEntries = entries.filter((e) => e.date < todayIso);
        } else {
          pastEntries = entries;
        }
      }
    } else {
      todayEntry = entries.find((e) => e.dayIndex === todayDayIdx) || null;
      tomorrowEntry = entries.find((e) => e.dayIndex === tomorrowDayIdx) || null;

      const order = [];
      for (let offset = 2; offset <= 6; offset++) {
        order.push((todayDayIdx + offset) % 7);
      }
      otherUpcoming = order
        .map((idx) => entries.find((e) => e.dayIndex === idx))
        .filter(Boolean);
    }

    const timing = classifyMealsForNow(minutesNow, windows);

    if (isFallbackUpcoming) {
      els.heroSection.classList.add('hidden');
    } else {
      renderHero({
        todayEntry,
        tomorrowEntry,
        windows,
        timing,
        now,
        sectionName: section && section.name,
      });
    }

    renderTodaySection({ todayEntry, windows, timing, isFallbackUpcoming });
    renderTomorrowSection({ tomorrowEntry, windows });

    const hasInstructions = Array.isArray(menu.instructions) && menu.instructions.length > 0;
    const hasAnyFullContent =
      otherUpcoming.length > 0 || pastEntries.length > 0 || hasInstructions;

    if (!todayEntry && !tomorrowEntry && pastEntries.length > 0) {
      state.showFullMenu = true;
      state.showPast = true;
    }

    renderFullSchedule({
      otherUpcoming,
      pastEntries,
      windows,
      hasDated,
      hasAnyFullContent,
    });
    renderInstructions(menu);

    if (menu.updatedAt) {
      const updated = new Date(menu.updatedAt).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      });
      els.menuUpdatedInfo.textContent = `Last updated ${updated}`;
    }
  }

  async function loadMenu() {
    try {
      const res = await fetch('/api/menu', { cache: 'no-store' });
      const data = await res.json();
      state.menu = data && !data.empty ? data.menu : null;
      state.activeSectionIndex = 0;
      render();
    } catch {
      els.menuUpdatedInfo.textContent = 'Could not load menu from server';
    }
  }

  function openModal() {
    els.formFeedback.classList.add('hidden');
    els.formFeedback.textContent = '';
    if (typeof els.uploadModal.showModal === 'function') {
      els.uploadModal.showModal();
    } else {
      els.uploadModal.setAttribute('open', '');
    }
    els.uploadCode.focus();
  }

  function closeModal() {
    if (typeof els.uploadModal.close === 'function') {
      els.uploadModal.close();
    } else {
      els.uploadModal.removeAttribute('open');
    }
  }

  function showFeedback(type, message) {
    els.formFeedback.className = `alert text-sm py-2.5 ${type === 'error' ? 'alert-error' : 'alert-success'}`;
    els.formFeedback.textContent = message;
    els.formFeedback.classList.remove('hidden');
  }

  function updateFileLabel() {
    const file = els.uploadFile.files && els.uploadFile.files[0];
    els.dropzoneTitle.textContent = file
      ? `Selected: ${file.name}`
      : 'Click to choose a file or drag & drop';
  }

  els.openUploadBtn.addEventListener('click', openModal);
  els.emptyUploadBtn.addEventListener('click', openModal);
  els.closeModalBtn.addEventListener('click', closeModal);
  els.cancelModalBtn.addEventListener('click', closeModal);
  els.modalBackdropClose.addEventListener('click', closeModal);

  els.toggleCodeBtn.addEventListener('click', () => {
    const isPassword = els.uploadCode.type === 'password';
    els.uploadCode.type = isPassword ? 'text' : 'password';
    els.toggleCodeBtn.textContent = isPassword ? 'Hide' : 'Show';
  });

  els.uploadFile.addEventListener('change', updateFileLabel);

  ['dragenter', 'dragover'].forEach((evtName) => {
    els.dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      els.dropzone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evtName) => {
    els.dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      els.dropzone.classList.remove('drag-over');
    });
  });

  els.dropzone.addEventListener('drop', (e) => {
    const files = e.dataTransfer && e.dataTransfer.files;
    if (files && files.length > 0) {
      const dt = new DataTransfer();
      dt.items.add(files[0]);
      els.uploadFile.files = dt.files;
      updateFileLabel();
    }
  });

  els.uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = els.uploadCode.value.trim();
    const file = els.uploadFile.files && els.uploadFile.files[0];

    if (!code) {
      showFeedback('error', 'Please enter the upload access code.');
      els.uploadCode.focus();
      return;
    }
    if (!file) {
      showFeedback('error', 'Please choose an Excel or CSV file.');
      return;
    }

    const formData = new FormData();
    formData.append('code', code);
    formData.append('file', file);

    els.submitUploadBtn.disabled = true;
    els.submitUploadBtn.textContent = 'Uploading…';
    els.formFeedback.classList.add('hidden');

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback('error', data.error || 'Upload failed.');
        return;
      }

      state.menu = data.menu;
      state.activeSectionIndex = 0;
      render();
      showFeedback('success', data.message || 'Menu uploaded!');
      els.uploadFile.value = '';
      updateFileLabel();

      setTimeout(() => {
        closeModal();
      }, 900);
    } catch {
      showFeedback('error', 'Network error while uploading. Please try again.');
    } finally {
      els.submitUploadBtn.disabled = false;
      els.submitUploadBtn.textContent = 'Upload & Format';
    }
  });

  els.sectionTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-section-idx]');
    if (!btn) return;
    state.activeSectionIndex = Number(btn.dataset.sectionIdx) || 0;
    render();
  });

  els.toggleFullMenuBtn.addEventListener('click', () => {
    state.showFullMenu = !state.showFullMenu;
    render();
  });

  document.querySelector('.meal-filter').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-meal]');
    if (!chip) return;
    state.mealFilter = chip.dataset.meal;
    document.querySelectorAll('.filter-chip').forEach((el) => {
      const active = el === chip;
      el.classList.toggle('active', active);
      el.classList.toggle('btn-neutral', active);
      el.classList.toggle('btn-ghost', !active);
      el.classList.toggle('border', !active);
      el.classList.toggle('border-base-300', !active);
    });
    render();
  });

  els.pastToggleBtn.addEventListener('click', () => {
    state.showPast = !state.showPast;
    render();
  });

  initThemeController();
  loadMenu();
  setInterval(() => {
    if (state.menu) render();
    else updateClock();
  }, 15000);
})();
