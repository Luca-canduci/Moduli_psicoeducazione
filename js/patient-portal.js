/* =========================================================================
   RENDERING DELLE CARD DEI MODULI (CON PERCORSI PERSONALIZZATI)
   ========================================================================= */
function isModuleVisibleForPatient(mod) {
    const isUnlocked = portalState.unlockedIds.includes(mod.id);
    const mode = portalState.trackMode || 'full';

    if (isUnlocked) return true;
    if (mode === 'unlocked_only') return false;
    if (mode === 'adhd_only') {
        if (['2a', '2b', '3'].includes(mod.id)) return false;
        return ADHD_CORE_IDS.includes(mod.id);
    }
    if (mode === 'audhd_2a' && mod.id === '2b') return false;
    if (mode === 'audhd_2b' && mod.id === '2a') return false;
    return true;
}

function renderDirectory() {
    const container = document.getElementById('modulesDirectoryContainer');
    if (!container) return;
    const searchQuery = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();

    const visibleModules = MODULES_DB.filter(m => isModuleVisibleForPatient(m));
    const totalVisibleCount = visibleModules.length;
    const unlockedVisibleCount = visibleModules.filter(m => portalState.unlockedIds.includes(m.id)).length;

    document.getElementById('statUnlockedCount').textContent = `${unlockedVisibleCount} / ${totalVisibleCount}`;

    const welcomeBanner = document.getElementById('patientWelcomeBanner');
    const welcomeText = document.getElementById('patientWelcomeText');
    if (portalState.patientName && portalState.patientName.trim() !== '') {
        welcomeBanner.classList.remove('hidden');
        welcomeText.textContent = `Percorso personalizzato per ${portalState.patientName}`;
    } else {
        welcomeBanner.classList.add('hidden');
    }

    renderResumeHeroCard();

    const colorStyles = {
        indigo:  { bgIcon: 'bg-[#4F6F52]/15 text-[#4F6F52]', badge: 'bg-[#4F6F52]/10 text-[#3A533D] border-[#4F6F52]/25', btn: 'bg-[#4F6F52] hover:bg-[#3A533D]' },
        teal:    { bgIcon: 'bg-teal-100 text-teal-800',       badge: 'bg-teal-50 text-teal-800 border-teal-200',           btn: 'bg-teal-700 hover:bg-teal-800' },
        blue:    { bgIcon: 'bg-blue-100 text-blue-800',       badge: 'bg-blue-50 text-blue-800 border-blue-200',           btn: 'bg-blue-700 hover:bg-blue-800' },
        violet:  { bgIcon: 'bg-violet-100 text-violet-800',   badge: 'bg-violet-50 text-violet-800 border-violet-200',     btn: 'bg-violet-700 hover:bg-violet-800' },
        emerald: { bgIcon: 'bg-emerald-100 text-emerald-800', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',  btn: 'bg-emerald-700 hover:bg-emerald-800' },
        rose:    { bgIcon: 'bg-rose-100 text-rose-800',       badge: 'bg-rose-50 text-rose-800 border-rose-200',           btn: 'bg-rose-700 hover:bg-rose-800' },
        purple:  { bgIcon: 'bg-purple-100 text-purple-800',   badge: 'bg-purple-50 text-purple-800 border-purple-200',     btn: 'bg-purple-700 hover:bg-purple-800' },
        amber:   { bgIcon: 'bg-amber-100 text-amber-900',     badge: 'bg-amber-50 text-amber-900 border-amber-200',        btn: 'bg-amber-700 hover:bg-amber-800' }
    };

    let html = '';
    let totalVisible = 0;

    AREAS_INFO.forEach(area => {
        if (portalState.activeArea !== 'all' && portalState.activeArea !== area.id) return;

        const areaModules = MODULES_DB.filter(m => {
            if (m.area !== area.id) return false;
            if (!isModuleVisibleForPatient(m)) return false;
            const isUnlocked = portalState.unlockedIds.includes(m.id);
            if (portalState.onlyUnlockedFilter && !isUnlocked) return false;
            if (searchQuery) {
                const haystack = `${m.code} ${m.title} ${m.desc} ${m.tags.join(' ')}`.toLowerCase();
                return haystack.includes(searchQuery);
            }
            return true;
        });

        if (areaModules.length === 0) return;
        totalVisible += areaModules.length;

        const unlockedInArea = areaModules.filter(m => portalState.unlockedIds.includes(m.id)).length;

        const areaTitleDisplay = (portalState.trackMode === 'adhd_only' && area.id === '1')
            ? 'Comprendere l\'ADHD e il Percorso di Cura'
            : area.title;
        const areaSubDisplay = (portalState.trackMode === 'adhd_only' && area.id === '1')
            ? 'Dal giudizio morale alla lettura neurobiologica: funzionamento attentivo, falsi miti e trattamento multimodale.'
            : area.subtitle;

        html += `
            <section class="space-y-3.5">
                <div class="glass-panel rounded-2xl p-4 sm:p-5 border-t-4 ${area.borderAccent} flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div class="space-y-0.5">
                        <div class="flex items-center gap-2">
                            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${area.badgeColor}">
                                ${area.roman}
                            </span>
                            <span class="text-xs font-semibold text-slate-400">
                                • ${unlockedInArea} di ${areaModules.length} moduli attivi
                            </span>
                        </div>
                        <h2 class="text-base sm:text-xl font-extrabold text-slate-800">${areaTitleDisplay}</h2>
                        <p class="text-xs text-slate-600 hidden sm:block">${areaSubDisplay}</p>
                    </div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                    ${areaModules.map(mod => {
                        const isUnlocked = portalState.unlockedIds.includes(mod.id);
                        const st = colorStyles[mod.color] || colorStyles.indigo;

                        if (isUnlocked) {
                            const isHwDone = !isScreenSharePreview && ((portalState.completedHwIds || []).includes(mod.id) || hasLocalHomeworkData(mod.hwStorageKey));
                            const feedback = !isScreenSharePreview ? ((portalState.clinicianFeedbackMap || {})[mod.id] || null) : null;

                            return `
                                <article class="module-card glass-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
                                    <div class="space-y-2.5">
                                        <div class="flex items-center justify-between gap-2">
                                            <span class="px-2.5 py-1 rounded-lg border text-xs font-extrabold uppercase tracking-wide ${st.badge}">
                                                ${mod.code}
                                            </span>
                                            <div class="flex items-center gap-1.5">
                                                ${isHwDone ? `
                                                    <span class="inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
                                                        🟢 Homework Compilato
                                                    </span>
                                                ` : `
                                                    <span class="inline-flex items-center gap-1 text-[11px] font-bold text-[#4F6F52] bg-[#4F6F52]/10 px-2.5 py-0.5 rounded-full border border-[#4F6F52]/20">
                                                        <i class="fa-solid fa-lock-open text-[10px]"></i> Attivo
                                                    </span>
                                                `}
                                            </div>
                                        </div>

                                        <div class="flex items-start gap-3 pt-0.5">
                                            <div class="w-10 h-10 rounded-xl ${st.bgIcon} flex items-center justify-center shrink-0 text-base shadow-sm">
                                                <i class="fa-solid ${mod.icon}"></i>
                                            </div>
                                            <h3 class="text-sm sm:text-base font-extrabold text-slate-800 leading-snug">
                                                ${mod.title}
                                            </h3>
                                        </div>

                                        <p class="text-xs text-slate-600 leading-relaxed">
                                            ${mod.desc}
                                        </p>

                                        ${feedback && (feedback.seen || feedback.comment) ? `
                                            <div class="p-2.5 rounded-xl bg-amber-50/90 border border-amber-200 text-xs text-amber-950 space-y-1">
                                                <div class="font-extrabold text-[10px] uppercase tracking-wider text-amber-800 flex items-center gap-1">
                                                    <i class="fa-solid fa-user-doctor text-[#4F6F52]"></i>
                                                    ${feedback.seen ? '✅ Visto dal Dott. Canduci' : 'Riscontro del Terapeuta'}
                                                </div>
                                                ${feedback.comment ? `<p class="text-[11px] text-slate-700 italic">"${escapeHtml(feedback.comment)}"</p>` : ''}
                                            </div>
                                        ` : ''}
                                    </div>

                                    <div class="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
                                        <button type="button" onclick="openModuleOrHomework('${mod.id}', 'module')" class="mobile-touch-btn w-full py-2.5 px-3 rounded-xl ${st.btn} text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all">
                                            <i class="fa-solid fa-book-open"></i> Apri Modulo
                                        </button>
                                        <button type="button" onclick="openModuleOrHomework('${mod.id}', 'homework')" class="mobile-touch-btn w-full py-2.5 px-3 rounded-xl ${isHwDone ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-[#f4f6f3] hover:bg-[#e5ebe3] text-[#2C402E] border border-[#4F6F52]/30'} font-bold text-xs flex items-center justify-center gap-1.5 transition-all">
                                            <i class="fa-solid ${isHwDone ? 'fa-circle-check text-emerald-600' : 'fa-pen-to-square text-[#4F6F52]'}"></i>
                                            <span>${isHwDone ? 'Rivedi HW' : 'Homework'}</span>
                                        </button>
                                    </div>
                                </article>
                            `;
                        } else {
                            return `
                                <article class="module-card locked-card rounded-2xl p-4 sm:p-5 border border-slate-300 flex flex-col justify-between space-y-3">
                                    <div class="space-y-2 opacity-70">
                                        <div class="flex items-center justify-between gap-2">
                                            <span class="px-2.5 py-0.5 rounded-lg bg-slate-200 text-slate-600 text-xs font-bold uppercase">
                                                ${mod.code}
                                            </span>
                                            <span class="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 bg-slate-200/80 px-2.5 py-0.5 rounded-full">
                                                <i class="fa-solid fa-lock text-[10px]"></i> Da Sbloccare
                                            </span>
                                        </div>

                                        <div class="flex items-start gap-3 pt-0.5">
                                            <div class="w-9 h-9 rounded-xl bg-slate-200 text-slate-400 flex items-center justify-center shrink-0 text-sm">
                                                <i class="fa-solid fa-lock"></i>
                                            </div>
                                            <h3 class="text-sm font-bold text-slate-600 leading-snug">
                                                ${mod.title}
                                            </h3>
                                        </div>
                                    </div>

                                    <div class="pt-2.5 border-t border-slate-200/80 flex items-center justify-between gap-2">
                                        <span class="text-[11px] text-slate-500 italic">Attivabile dal terapeuta</span>
                                        <button type="button" onclick="openCodeUnlockModal()" class="py-1.5 px-3 rounded-xl bg-white hover:bg-amber-50 text-slate-700 border border-slate-300 font-bold text-xs flex items-center gap-1.5 transition-all">
                                            <i class="fa-solid fa-key text-amber-500"></i> Sblocca
                                        </button>
                                    </div>
                                </article>
                            `;
                        }
                    }).join('')}
                </div>
            </section>
        `;
    });

    if (totalVisible === 0) {
        html = `
            <div class="glass-panel rounded-3xl p-8 text-center space-y-3">
                <h3 class="text-base font-bold text-slate-800">Nessun modulo trovato</h3>
                <button type="button" onclick="resetFilters()" class="px-4 py-2 rounded-xl bg-[#4F6F52] text-white text-xs font-bold">
                    Mostra tutti i moduli
                </button>
            </div>
        `;
    }

    container.innerHTML = html;
}

function filterByArea(areaId, btnEl) {
    portalState.activeArea = areaId;
    document.querySelectorAll('.area-pill').forEach(b => b.classList.remove('active-pill'));
    if (btnEl) btnEl.classList.add('active-pill');
    renderDirectory();
}

function applySearchAndFilter() {
    renderDirectory();
}

function toggleUnlockedOnlyFilter() {
    portalState.onlyUnlockedFilter = !portalState.onlyUnlockedFilter;
    updateUnlockedFilterBtnUI();
    renderDirectory();
}

function updateUnlockedFilterBtnUI() {
    const btn = document.getElementById('btnFilterUnlockedOnly');
    if (btn) {
        if (portalState.onlyUnlockedFilter) {
            btn.className = 'shrink-0 px-3 py-2 rounded-xl border border-[#4F6F52] bg-[#4F6F52]/10 text-[#3A533D] text-xs font-extrabold flex items-center gap-1.5 transition-all';
        } else {
            btn.className = 'shrink-0 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all';
        }
    }

    const btnAll = document.getElementById('mobNavAll');
    const btnUnl = document.getElementById('mobNavUnlocked');
    if (btnAll && btnUnl) {
        if (portalState.onlyUnlockedFilter) {
            btnUnl.className = 'flex flex-col items-center justify-center py-1.5 rounded-xl text-[#4F6F52] font-extrabold text-[11px]';
            btnAll.className = 'flex flex-col items-center justify-center py-1.5 rounded-xl text-slate-500 font-semibold text-[11px]';
        } else {
            btnAll.className = 'flex flex-col items-center justify-center py-1.5 rounded-xl text-[#4F6F52] font-extrabold text-[11px]';
            btnUnl.className = 'flex flex-col items-center justify-center py-1.5 rounded-xl text-slate-500 font-semibold text-[11px]';
        }
    }
}

function resetFilters() {
    portalState.activeArea = 'all';
    portalState.onlyUnlockedFilter = false;
    const s = document.getElementById('searchInput');
    if (s) s.value = '';
    updateUnlockedFilterBtnUI();
    document.querySelectorAll('.area-pill').forEach((b, idx) => b.classList.toggle('active-pill', idx === 0));
    renderDirectory();
}

/* =========================================================================
   CARD "🎯 RIPRENDI DA QUI", LUCE SOFFUSA E DIARIO FLASH PER LA SEDUTA
   ========================================================================= */
function hasLocalHomeworkData(storageKey) {
    if (isScreenSharePreview || currentCloudProfile?.role === 'admin') return false;
    try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) return false;
        return isHomeworkDataMeaningful(JSON.parse(raw));
    } catch (e) {
        return false;
    }
}

function renderResumeHeroCard() {
    const heroSection = document.getElementById('resumeHeroSection');
    if (!heroSection) return;

    if (isScreenSharePreview || portalState.activeArea !== 'all' || (document.getElementById('searchInput')?.value || '').trim() !== '') {
        heroSection.innerHTML = '';
        return;
    }

    const unlockedList = MODULES_DB.filter(m => portalState.unlockedIds.includes(m.id));
    if (unlockedList.length === 0) {
        heroSection.innerHTML = '';
        return;
    }

    const uncompleted = unlockedList.filter(m => !(portalState.completedHwIds || []).includes(m.id) && !hasLocalHomeworkData(m.hwStorageKey));
    let focusMod = portalState.lastOpenedModId
        ? unlockedList.find(m => m.id === portalState.lastOpenedModId)
        : null;

    if (!focusMod) {
        focusMod = uncompleted.length > 0 ? uncompleted[uncompleted.length - 1] : unlockedList[unlockedList.length - 1];
    }

    const isHwDone = (portalState.completedHwIds || []).includes(focusMod.id) || hasLocalHomeworkData(focusMod.hwStorageKey);
    const feedback = (portalState.clinicianFeedbackMap || {})[focusMod.id] || null;
    const hasSavedStep = Boolean(portalState.lastStepMap && (portalState.lastStepMap[`${focusMod.id}_module`] || portalState.lastStepMap[`${focusMod.id}_homework`]));

    heroSection.innerHTML = `
        <div class="glass-panel rounded-3xl p-4 sm:p-6 border-l-4 border-l-[#4F6F52] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div class="space-y-1.5 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                    <span class="px-2.5 py-0.5 rounded-full bg-[#4F6F52] text-[#ECE3CE] text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1">
                        <i class="fa-solid fa-bullseye"></i> Riprendi da qui • Il tuo modulo corrente
                    </span>
                    <span class="text-xs font-extrabold text-[#4F6F52]">${focusMod.code}</span>
                    ${isHwDone
                        ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold border border-emerald-300">🟢 Homework già compilato</span>`
                        : `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">✏️ ~3–5 min • Anche 2 spunte bastano</span>`
                    }
                    ${hasSavedStep ? `<span class="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold"><i class="fa-solid fa-bookmark mr-1"></i>Riparte dall'ultimo punto</span>` : ''}
                </div>
                <h3 class="text-base sm:text-lg font-extrabold text-slate-900">${focusMod.title}</h3>
                <p class="text-xs text-slate-600 leading-relaxed">${focusMod.desc}</p>
                ${feedback && (feedback.seen || feedback.comment) ? `
                    <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 mt-1">
                        <i class="fa-solid fa-comment-medical text-[#4F6F52]"></i>
                        <span><strong>Dott. Canduci:</strong> ${feedback.comment ? `"${escapeHtml(feedback.comment)}"` : 'Homework visionato ✅'}</span>
                    </div>
                ` : ''}
            </div>
            <div class="flex flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
                <button type="button" onclick="openModuleOrHomework('${focusMod.id}', 'module')" class="flex-1 lg:flex-initial py-3 px-4 rounded-xl bg-[#4F6F52] hover:bg-[#3A533D] text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all mobile-touch-btn">
                    <i class="fa-solid fa-book-open"></i> Apri ${focusMod.code}
                </button>
                <button type="button" onclick="openModuleOrHomework('${focusMod.id}', 'homework')" class="flex-1 lg:flex-initial py-3 px-4 rounded-xl bg-[#ECE3CE] hover:bg-[#dfd3b8] text-[#2C402E] font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all mobile-touch-btn">
                    <i class="fa-solid fa-pen-to-square"></i> ${isHwDone ? 'Rivedi Homework' : 'Vai all\'Homework'}
                </button>
            </div>
        </div>
    `;
}

function openSensoryPrefsModal() {
    const sInp = document.getElementById('prefSoftLightInput');
    const lInp = document.getElementById('prefLargeTextInput');
    const rInp = document.getElementById('prefReduceMotionInput');
    if (sInp) sInp.checked = Boolean(portalState.softLightMode);
    if (lInp) lInp.checked = Boolean(portalState.largeTextMode);
    if (rInp) rInp.checked = Boolean(portalState.reduceMotionMode);
    document.getElementById('sensoryPrefsModal')?.classList.remove('hidden');
}

function closeSensoryPrefsModal() {
    document.getElementById('sensoryPrefsModal')?.classList.add('hidden');
}

function saveSensoryPrefsFromModal() {
    portalState.softLightMode = Boolean(document.getElementById('prefSoftLightInput')?.checked);
    portalState.largeTextMode = Boolean(document.getElementById('prefLargeTextInput')?.checked);
    portalState.reduceMotionMode = Boolean(document.getElementById('prefReduceMotionInput')?.checked);
    try {
        const raw = localStorage.getItem(PORTAL_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        parsed.softLightMode = portalState.softLightMode;
        parsed.largeTextMode = portalState.largeTextMode;
        parsed.reduceMotionMode = portalState.reduceMotionMode;
        localStorage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(parsed));
    } catch (e) {}
    applySoftLightModeUI();
    applySensoryPreferencesUI();
}

function applySensoryPreferencesUI() {
    document.documentElement.classList.toggle('large-text-mode', Boolean(portalState.largeTextMode));
    document.body.classList.toggle('reduce-motion-mode', Boolean(portalState.reduceMotionMode));
    const frame = document.getElementById('integratedViewerFrame');
    if (frame && frame.contentDocument && frame.contentDocument.body) {
        applySoftLightToIframeDoc(frame.contentDocument);
    }
}

function toggleSoftLightMode() {
    portalState.softLightMode = !portalState.softLightMode;
    try {
        const raw = localStorage.getItem(PORTAL_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        parsed.softLightMode = portalState.softLightMode;
        localStorage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(parsed));
    } catch (e) {}
    applySoftLightModeUI();
    showToast(portalState.softLightMode ? '🌙 Modalità Luce Soffusa attivata (riposo visivo)' : '☀️ Luminosità standard ripristinata');
}

function applySoftLightModeUI() {
    document.body.classList.toggle('soft-light-mode', Boolean(portalState.softLightMode));
    const iconClass = portalState.softLightMode ? 'fa-solid fa-sun text-amber-300' : 'fa-solid fa-moon';
    const headerIcon = document.getElementById('softLightHeaderIcon');
    const viewerIcon = document.getElementById('softLightViewerIcon');
    if (headerIcon) headerIcon.className = iconClass;
    if (viewerIcon) viewerIcon.className = iconClass;

    const frame = document.getElementById('integratedViewerFrame');
    if (frame && frame.contentDocument && frame.contentDocument.body) {
        applySoftLightToIframeDoc(frame.contentDocument);
    }
}

function applySoftLightToIframeDoc(doc) {
    if (!doc || !doc.head) return;
    let styleEl = doc.getElementById('injectedSoftLightStyle');
    if (!styleEl) {
        styleEl = doc.createElement('style');
        styleEl.id = 'injectedSoftLightStyle';
        // Limitato a @media screen e :not(.pdf-export-mode) così i PDF e le stampe restano sempre su fondo bianco pulito
        styleEl.textContent = `
            @media screen {
                body.iframe-soft-light:not(.pdf-export-mode) {
                    background-color: #1c261f !important;
                    color: #e2e8f0 !important;
                }
                body.iframe-soft-light:not(.pdf-export-mode) .glass-panel,
                body.iframe-soft-light:not(.pdf-export-mode) .glass-card,
                body.iframe-soft-light:not(.pdf-export-mode) .bg-white {
                    background-color: #26332a !important;
                    color: #e2e8f0 !important;
                    border-color: rgba(148, 163, 184, 0.22) !important;
                }
                body.iframe-soft-light:not(.pdf-export-mode) .bg-slate-50,
                body.iframe-soft-light:not(.pdf-export-mode) .bg-slate-100 {
                    background-color: #1f2b23 !important;
                    color: #cbd5e1 !important;
                    border-color: rgba(148, 163, 184, 0.18) !important;
                }
                body.iframe-soft-light:not(.pdf-export-mode) h1,
                body.iframe-soft-light:not(.pdf-export-mode) h2,
                body.iframe-soft-light:not(.pdf-export-mode) h3,
                body.iframe-soft-light:not(.pdf-export-mode) h4,
                body.iframe-soft-light:not(.pdf-export-mode) .text-slate-800,
                body.iframe-soft-light:not(.pdf-export-mode) .text-slate-900 {
                    color: #f1f5f9 !important;
                }
                body.iframe-soft-light:not(.pdf-export-mode) p,
                body.iframe-soft-light:not(.pdf-export-mode) .text-slate-600,
                body.iframe-soft-light:not(.pdf-export-mode) .text-slate-700 {
                    color: #cbd5e1 !important;
                }
                body.iframe-soft-light:not(.pdf-export-mode) input,
                body.iframe-soft-light:not(.pdf-export-mode) textarea,
                body.iframe-soft-light:not(.pdf-export-mode) select {
                    background-color: #18221b !important;
                    color: #f8fafc !important;
                    border-color: rgba(115, 144, 114, 0.4) !important;
                }
                html.iframe-large-text:not(.pdf-export-mode) {
                    font-size: 18px !important;
                }
                body.iframe-reduce-motion *,
                body.iframe-reduce-motion *::before,
                body.iframe-reduce-motion *::after {
                    animation-duration: 0.001ms !important;
                    animation-iteration-count: 1 !important;
                    transition-duration: 0.001ms !important;
                    scroll-behavior: auto !important;
                }
            }
        `;
        doc.head.appendChild(styleEl);
    }
    doc.body.classList.toggle('iframe-soft-light', Boolean(portalState.softLightMode));
    doc.documentElement.classList.toggle('iframe-large-text', Boolean(portalState.largeTextMode));
    doc.body.classList.toggle('iframe-reduce-motion', Boolean(portalState.reduceMotionMode));
}

function openSessionScratchpadModal() {
    let savedNotes = '';
    try { savedNotes = localStorage.getItem('audhd_session_scratchpad_v1') || ''; } catch (e) {}
    document.getElementById('sessionScratchpadTextarea').value = savedNotes;
    document.getElementById('sessionScratchpadModal').classList.remove('hidden');
}

function closeSessionScratchpadModal() {
    document.getElementById('sessionScratchpadModal').classList.add('hidden');
}

function insertScratchpadPrompt(prefixText) {
    const area = document.getElementById('sessionScratchpadTextarea');
    const current = area.value;
    area.value = current ? `${current}\n${prefixText}` : prefixText;
    area.focus();
    handleScratchpadInput();
}

let scratchpadTimeout = null;
function handleScratchpadInput() {
    const val = document.getElementById('sessionScratchpadTextarea').value;
    try { localStorage.setItem('audhd_session_scratchpad_v1', val); } catch (e) {}
    document.getElementById('scratchpadSyncStatus').innerHTML = '<i class="fa-solid fa-spinner fa-spin text-amber-600 mr-1"></i> Salvataggio in corso...';
    clearTimeout(scratchpadTimeout);
    scratchpadTimeout = setTimeout(() => {
        syncScratchpadToCloud(val);
    }, 600);
}

async function syncScratchpadToCloud(notesText) {
    if (!supabaseClient || !currentCloudUser || currentCloudProfile?.role === 'admin') {
        document.getElementById('scratchpadSyncStatus').innerHTML = '<i class="fa-solid fa-check text-emerald-600 mr-1"></i> Salvato sul dispositivo';
        return;
    }
    try {
        await supabaseClient
            .from('homework_submissions')
            .upsert({
                user_id: currentCloudUser.id,
                module_id: 'session_notes',
                state_data: { notes: notesText, updatedAt: new Date().toISOString() },
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id,module_id' });
        document.getElementById('scratchpadSyncStatus').innerHTML = '<i class="fa-solid fa-cloud-check text-emerald-600 mr-1"></i> Sincronizzato con lo Studio Clinico';
    } catch (e) {}
}

async function saveScratchpadAndClose() {
    const val = document.getElementById('sessionScratchpadTextarea').value;
    try { localStorage.setItem('audhd_session_scratchpad_v1', val); } catch (e) {}
    await syncScratchpadToCloud(val);
    closeSessionScratchpadModal();
    showToast('Appunti salvati per la prossima seduta!');
}

function clearScratchpadNotes() {
    document.getElementById('sessionScratchpadTextarea').value = '';
    handleScratchpadInput();
}

/* =========================================================================
   VISUALIZZATORE INTEGRATO CON MOBILE UX BOOSTER, SWITCH & LAVORO IN SEDUTA
   ========================================================================= */
function openModuleOrHomework(modId, mode) {
    const mod = MODULES_DB.find(m => m.id === modId);
    if (!mod) return;

    activeClinicalSessionTarget = { active: false, patientId: '', patientName: '', modId: '', mode: '', returnTab: 'dossier' };
    currentViewerModId = mod.id;
    currentViewerMode = mode;
    portalState.lastOpenedModId = mod.id;
    savePortalState();

    const url = mode === 'homework' ? mod.hwUrl : mod.modUrl;
    const label = mode === 'homework'
        ? `Homework • ${mod.code}: ${mod.title}`
        : `${mod.code}: ${mod.title}`;

    openIntegratedViewer(url, label);
}

async function switchBetweenModuleAndHomework() {
    if (!currentViewerModId) return;
    const nextMode = currentViewerMode === 'module' ? 'homework' : 'module';
    if (activeClinicalSessionTarget.active) {
        await forceSaveCurrentViewerInSession(false);
        openClinicalSessionWork(
            activeClinicalSessionTarget.patientId,
            currentViewerModId,
            nextMode,
            activeClinicalSessionTarget.returnTab || 'dossier'
        );
    } else {
        await flushPendingHomeworkCloudPush();
        await flushPendingModuleStateCloudPush();
        openModuleOrHomework(currentViewerModId, nextMode);
    }
}

function updateViewerSwitchButtonUI() {
    const switchBtn = document.getElementById('viewerSwitchModHwBtn');
    const switchIcon = document.getElementById('viewerSwitchIcon');
    const switchLbl = document.getElementById('viewerSwitchLabel');
    const topSub = document.getElementById('viewerTopSubtitle');
    const syncBadge = document.getElementById('viewerCloudSyncBadge');
    const scratchBtn = document.getElementById('viewerScratchpadBtn');

    const inSessionBadge = document.getElementById('viewerInSessionBadge');
    const inSessionName = document.getElementById('viewerInSessionPatientName');
    const saveInSessionBtn = document.getElementById('viewerSaveInSessionBtn');
    const backBtnText = document.getElementById('viewerBackBtnText');
    const extLink = document.getElementById('viewerExternalLink');
    if (extLink) {
        extLink.classList.toggle('hidden', currentCloudProfile?.role !== 'admin');
        extLink.classList.toggle('sm:inline-flex', currentCloudProfile?.role === 'admin');
    }

    if (activeClinicalSessionTarget.active) {
        inSessionBadge.classList.remove('hidden');
        inSessionBadge.classList.add('inline-flex');
        inSessionName.textContent = activeClinicalSessionTarget.patientName;
        saveInSessionBtn.classList.remove('hidden');
        saveInSessionBtn.classList.add('inline-flex');
        if (scratchBtn) scratchBtn.classList.add('hidden');
        if (backBtnText) {
            backBtnText.textContent = activeClinicalSessionTarget.returnTab === 'homeworks' ? 'Archivio' : 'Scheda Pz.';
        }
    } else {
        inSessionBadge.classList.add('hidden');
        inSessionBadge.classList.remove('inline-flex');
        saveInSessionBtn.classList.add('hidden');
        saveInSessionBtn.classList.remove('inline-flex');
        if (scratchBtn) scratchBtn.classList.toggle('hidden', currentCloudProfile?.role === 'admin');
        if (backBtnText) backBtnText.textContent = 'Home';
    }

    if (!currentViewerModId) {
        switchBtn.classList.add('hidden');
        return;
    }
    const mod = MODULES_DB.find(m => m.id === currentViewerModId);
    if (!mod) return;

    switchBtn.classList.remove('hidden');
    switchBtn.classList.add('inline-flex');

    if (currentViewerMode === 'module') {
        if (topSub) topSub.textContent = activeClinicalSessionTarget.active ? `🩺 Seduta • ${mod.code}` : `${mod.code} • Guida Interattiva`;
        switchIcon.className = 'fa-solid fa-pen-to-square text-[#4F6F52]';
        switchLbl.textContent = `Homework ${mod.id.toUpperCase()} →`;
        if (syncBadge) {
            syncBadge.innerHTML = activeClinicalSessionTarget.active
                ? '<i class="fa-solid fa-cloud-arrow-up text-emerald-300"></i> Sync Seduta'
                : '<i class="fa-solid fa-book-open text-[#ECE3CE]"></i> Guida';
        }
    } else {
        if (topSub) topSub.textContent = activeClinicalSessionTarget.active ? `🩺 Seduta • Homework ${mod.id.toUpperCase()}` : `Homework • ${mod.code}`;
        switchIcon.className = 'fa-solid fa-book-open text-[#4F6F52]';
        switchLbl.textContent = `← ${mod.code}`;
        if (syncBadge) {
            syncBadge.innerHTML = activeClinicalSessionTarget.active
                ? '<i class="fa-solid fa-cloud-arrow-up text-emerald-300"></i> Sync Seduta'
                : (currentCloudProfile?.role === 'admin'
                    ? '<i class="fa-solid fa-eye text-amber-300"></i> Anteprima'
                    : '<i class="fa-solid fa-cloud-arrow-up text-emerald-300"></i> Cloud');
        }
    }
}

function openIntegratedViewer(url, titleText) {
    const matchMod = MODULES_DB.find(m => m.modUrl === url || m.hwUrl === url);
    if (matchMod) {
        currentViewerModId = matchMod.id;
        currentViewerMode = (matchMod.hwUrl === url) ? 'homework' : 'module';
    } else {
        currentViewerModId = null;
        currentViewerMode = null;
    }

    const modal = document.getElementById('integratedViewerModal');
    const frame = document.getElementById('integratedViewerFrame');
    document.getElementById('viewerTitleLabel').textContent = titleText;
    document.getElementById('viewerExternalLink').href = url;
    updateViewerSwitchButtonUI();
    applySoftLightModeUI();

    frame.src = url;
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    frame.onload = function() {
        try {
            const doc = frame.contentDocument || frame.contentWindow.document;
            if (doc && doc.head) {
                const mobileStyle = doc.createElement('style');
                mobileStyle.textContent = `
                    @media (max-width: 768px) {
                        body {
                            height: auto !important;
                            min-height: 100vh !important;
                            overflow-y: auto !important;
                            overflow-x: hidden !important;
                        }
                        #appWrapper, #mainScrollArea, #mainHomeworkArea {
                            height: auto !important;
                            overflow: visible !important;
                        }
                        input, textarea, select {
                            font-size: 16px !important;
                        }
                    }
                `;
                doc.head.appendChild(mobileStyle);

                applySoftLightToIframeDoc(doc);

                // Ripristina stato interattivo del Modulo teorico (sia per lavoro in seduta Clinico sia per il Paziente)
                if (currentViewerMode === 'module' && currentViewerModId) {
                    const savedModState = activeClinicalSessionTarget.active
                        ? currentDossierSubmissionsMap[`mod_state_${currentViewerModId}`]?.state_data
                        : patientModuleStatesMap[currentViewerModId];
                    if (savedModState) {
                        restoreModuleInteractiveDOMState(doc, frame.contentWindow, savedModState);
                    }
                }

                // Ripristina e traccia l'ultimo step/tab aperto dal paziente nel modulo/homework
                const NAV_STEP_SELECTOR = '[onclick*="goToStep("], [onclick*="goToSpace("], [onclick*="goToLab("], [onclick*="goToStation("], [onclick*="switchTab("], [onclick*="switchStep("], [onclick*="switchSpace("], [onclick*="switchStation("]';
                if (matchMod && !activeClinicalSessionTarget.active && currentCloudProfile?.role !== 'admin') {
                    const stepKey = `${matchMod.id}_${currentViewerMode}`;
                    const savedOnclick = portalState.lastStepMap && portalState.lastStepMap[stepKey];
                    if (savedOnclick) {
                        const targetBtn = Array.from(doc.querySelectorAll(NAV_STEP_SELECTOR))
                            .find(b => (b.getAttribute('onclick') || '').trim() === savedOnclick);
                        if (targetBtn) {
                            setTimeout(() => {
                                try { targetBtn.click(); } catch (e) {}
                            }, 60);
                        }
                    }
                    doc.addEventListener('click', (ev) => {
                        const navBtn = ev.target?.closest ? ev.target.closest(NAV_STEP_SELECTOR) : null;
                        if (navBtn) {
                            const oc = (navBtn.getAttribute('onclick') || '').trim();
                            if (oc) {
                                if (!portalState.lastStepMap || typeof portalState.lastStepMap !== 'object') {
                                    portalState.lastStepMap = {};
                                }
                                portalState.lastStepMap[stepKey] = oc;
                                savePortalState();
                            }
                        }
                    });
                }

                // Banner di collegamento in fondo a ogni Modulo o Homework
                if (matchMod && doc.body && !doc.getElementById('injectedBridgeBanner')) {
                    const scrollTarget = doc.getElementById('mainScrollArea') || doc.getElementById('mainHomeworkArea') || doc.body;
                    const bridgeDiv = doc.createElement('div');
                    bridgeDiv.id = 'injectedBridgeBanner';
                    bridgeDiv.className = 'no-print';
                    bridgeDiv.style.cssText = 'max-width: 56rem; margin: 2rem auto 2.5rem auto; padding: 1.25rem; border-radius: 1.25rem; background: linear-gradient(135deg, #3A533D 0%, #4F6F52 100%); color: #ffffff; box-shadow: 0 10px 25px -5px rgba(58,83,61,0.25); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; font-family: Inter, Plus Jakarta Sans, sans-serif;';

                    if (currentViewerMode === 'module') {
                        bridgeDiv.innerHTML = `
                            <div style="flex: 1; min-width: 220px;">
                                <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #ECE3CE;">Passaggio Pratico Consigliato</div>
                                <div style="font-size: 16px; font-weight: 800; margin-top: 2px;">Vuoi mettere in pratica il ${matchMod.code}?</div>
                                <div style="font-size: 12px; color: rgba(236,227,206,0.9); margin-top: 2px;">Apri la scheda Homework associata: si salva da sola mentre la compili.</div>
                            </div>
                            <button type="button" id="bridgeSwitchBtnInner" style="background: #ECE3CE; color: #2C402E; font-weight: 800; font-size: 13px; padding: 12px 20px; border-radius: 12px; border: none; cursor: pointer; white-space: nowrap; box-shadow: 0 4px 10px rgba(0,0,0,0.15);">
                                ✏️ Vai all'Homework ${matchMod.id.toUpperCase()} →
                            </button>
                        `;
                    } else {
                        bridgeDiv.innerHTML = `
                            <div style="flex: 1; min-width: 220px;">
                                <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #ECE3CE;">Riferimento Teorico</div>
                                <div style="font-size: 15px; font-weight: 800; margin-top: 2px;">Vuoi rivedere un concetto del ${matchMod.code}?</div>
                                <div style="font-size: 12px; color: rgba(236,227,206,0.9); margin-top: 2px;">Le risposte di questo homework sono già salvate automaticamente.</div>
                            </div>
                            <button type="button" id="bridgeSwitchBtnInner" style="background: rgba(255,255,255,0.18); color: #ffffff; font-weight: 700; font-size: 13px; padding: 11px 18px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.3); cursor: pointer; white-space: nowrap;">
                                📖 Rivedi ${matchMod.code}
                            </button>
                        `;
                    }

                    scrollTarget.appendChild(bridgeDiv);
                    const innerBtn = doc.getElementById('bridgeSwitchBtnInner');
                    if (innerBtn) {
                        innerBtn.onclick = function() {
                            window.parent.switchBetweenModuleAndHomework();
                        };
                    }
                }
            }

            // Intercettazione salvataggi e svuotamento scheda in tempo reale (con debounce)
            if (activeClinicalSessionTarget.active) {
                if (currentViewerMode === 'homework' && frame.contentWindow) {
                    if (typeof frame.contentWindow.saveData === 'function') {
                        const origSave = frame.contentWindow.saveData;
                        frame.contentWindow.saveData = function() {
                            origSave.apply(this, arguments);
                            clearTimeout(inSessionAutoSaveTimer);
                            inSessionAutoSaveTimer = setTimeout(() => forceSaveCurrentViewerInSession(false), 650);
                        };
                    }
                    if (typeof frame.contentWindow.resetAllData === 'function') {
                        const origReset = frame.contentWindow.resetAllData;
                        frame.contentWindow.resetAllData = function() {
                            origReset.apply(this, arguments);
                            clearTimeout(inSessionAutoSaveTimer);
                            inSessionAutoSaveTimer = setTimeout(() => forceSaveCurrentViewerInSession(false), 250);
                        };
                    }
                } else if (currentViewerMode === 'module' && doc) {
                    doc.addEventListener('click', () => {
                        clearTimeout(inSessionAutoSaveTimer);
                        inSessionAutoSaveTimer = setTimeout(() => forceSaveCurrentViewerInSession(false), 450);
                    });
                    doc.addEventListener('input', () => {
                        clearTimeout(inSessionAutoSaveTimer);
                        inSessionAutoSaveTimer = setTimeout(() => forceSaveCurrentViewerInSession(false), 650);
                    });
                }
            } else if (matchMod && currentCloudProfile?.role !== 'admin') {
                if (currentViewerMode === 'homework' && frame.contentWindow) {
                    if (typeof frame.contentWindow.saveData === 'function') {
                        const originalSave = frame.contentWindow.saveData;
                        frame.contentWindow.saveData = function() {
                            originalSave.apply(this, arguments);
                            scheduleHomeworkCloudPush(matchMod.id, matchMod.hwStorageKey);
                        };
                    }
                    if (typeof frame.contentWindow.resetAllData === 'function') {
                        const originalReset = frame.contentWindow.resetAllData;
                        frame.contentWindow.resetAllData = function() {
                            originalReset.apply(this, arguments);
                            scheduleHomeworkCloudPush(matchMod.id, matchMod.hwStorageKey);
                        };
                    }
                    if (doc) {
                        doc.addEventListener('input', () => {
                            scheduleHomeworkCloudPush(matchMod.id, matchMod.hwStorageKey);
                        });
                        doc.addEventListener('change', () => {
                            scheduleHomeworkCloudPush(matchMod.id, matchMod.hwStorageKey);
                        });
                    }
                } else if (currentViewerMode === 'module' && doc) {
                    doc.addEventListener('click', () => {
                        schedulePatientModuleStatePush(matchMod.id);
                    });
                    doc.addEventListener('input', () => {
                        schedulePatientModuleStatePush(matchMod.id);
                    });
                }
            }
        } catch (e) {
            console.error('Errore aggancio viewer iframe:', e);
            if (window.location.protocol === 'file:') {
                showToast('Apertura file:// bloccata dal browser: avvia Avvia_Spazio_Prova.bat per il salvataggio Cloud automatico.');
            }
        }
    };
}

async function closeIntegratedViewer() {
    const frame = document.getElementById('integratedViewerFrame');
    const wasInClinicalSession = activeClinicalSessionTarget.active;
    const sessionPatientId = activeClinicalSessionTarget.patientId;
    const sessionReturnTab = activeClinicalSessionTarget.returnTab || 'dossier';

    clearTimeout(inSessionAutoSaveTimer);

    if (wasInClinicalSession) {
        await forceSaveCurrentViewerInSession(false);
    } else if (currentCloudUser && currentCloudProfile?.role !== 'admin' && currentViewerModId) {
        if (currentViewerMode === 'homework') {
            try {
                if (frame?.contentWindow && typeof frame.contentWindow.saveData === 'function') {
                    frame.contentWindow.saveData();
                }
            } catch (e) {}
            const matchHw = MODULES_DB.find(m => m.id === currentViewerModId);
            if (matchHw) {
                pendingHwSyncPayload = { modId: matchHw.id, storageKey: matchHw.hwStorageKey };
                await flushPendingHomeworkCloudPush();
            }
        } else if (currentViewerMode === 'module') {
            pendingModSyncModId = currentViewerModId;
            await flushPendingModuleStateCloudPush();
        }
    }

    if (adminTempViewingStorageKey) {
        try { localStorage.removeItem(adminTempViewingStorageKey); } catch (e) {}
        adminTempViewingStorageKey = null;
    }

    document.getElementById('integratedViewerModal').classList.add('hidden');
    if (frame) frame.src = 'about:blank';
    document.body.style.overflow = '';

    currentViewerModId = null;
    currentViewerMode = null;
    activeClinicalSessionTarget = { active: false, patientId: '', patientName: '', modId: '', mode: '', returnTab: 'dossier' };

    if (wasInClinicalSession && sessionPatientId) {
        await loadAdminPatientsList();
        if (sessionReturnTab === 'homeworks') {
            switchStudioTab('homeworks');
            await inspectPatientHomeworks(sessionPatientId);
        } else {
            await openPatientDossier(sessionPatientId);
        }
    } else {
        renderDirectory();
    }
}

/* =========================================================================
   NOTIFICHE GENTILI IN-APP & GENERATORE PROMEMORIA CALENDARIO (.ICS / GOOGLE)
   ========================================================================= */
function getLocalDateKey(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function checkAndDisplayNewModuleNotification() {
    if (!Array.isArray(portalState.seenUnlockedIds)) {
        portalState.seenUnlockedIds = ['1'];
    }
    const newlyUnlocked = portalState.unlockedIds.filter(id => !portalState.seenUnlockedIds.includes(id));
    const banner = document.getElementById('inAppUnlockBanner');
    if (!banner) return;

    if (newlyUnlocked.length === 0) {
        banner.classList.add('hidden');
        return;
    }

    const newMods = MODULES_DB.filter(m => newlyUnlocked.includes(m.id));
    document.getElementById('inAppUnlockTitle').textContent = newMods.length === 1
        ? `Nuovo modulo attivo: ${newMods[0].code} – ${newMods[0].title}`
        : `Hai ${newMods.length} nuovi moduli attivi nel tuo percorso!`;

    const btnContainer = document.getElementById('inAppUnlockQuickButtons');
    btnContainer.innerHTML = newMods.slice(0, 2).map(m => `
        <button type="button" onclick="openModuleFromBanner('${m.id}', 'module')" class="px-3 py-1.5 rounded-xl bg-[#ECE3CE] hover:bg-white text-[#2C402E] font-extrabold text-xs shadow-sm transition-all">
            📖 Apri ${m.code}
        </button>
        <button type="button" onclick="openModuleFromBanner('${m.id}', 'homework')" class="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs border border-white/25 transition-all">
            ✏️ HW ${m.id.toUpperCase()}
        </button>
    `).join('');

    banner.classList.remove('hidden');
}

function openModuleFromBanner(modId, mode) {
    dismissInAppUnlockBanner();
    openModuleOrHomework(modId, mode);
}

function dismissInAppUnlockBanner() {
    portalState.seenUnlockedIds = [...portalState.unlockedIds];
    savePortalState();
    document.getElementById('inAppUnlockBanner')?.classList.add('hidden');
}

function initGentleRemindersUI() {
    const cfg = portalState.gentleReminders || { enabled: false, dayOfWeek: '3', time: '18:30', tone: '5min', dismissedDate: '' };
    const toggleEl = document.getElementById('toggleGentleNotificationsInput');
    const dayEl = document.getElementById('reminderDaySelect');
    const timeEl = document.getElementById('reminderTimeInput');
    const toneEl = document.getElementById('reminderToneSelect');
    const dotEl = document.getElementById('headerBellDot');
    const banner = document.getElementById('gentleReminderBanner');

    if (toggleEl) toggleEl.checked = Boolean(cfg.enabled);
    if (dayEl) dayEl.value = cfg.dayOfWeek ?? '3';
    if (timeEl) timeEl.value = cfg.time || '18:30';
    if (toneEl) toneEl.value = cfg.tone || '5min';
    if (dotEl) dotEl.classList.toggle('hidden', !cfg.enabled);

    if (!cfg.enabled) {
        banner?.classList.add('hidden');
        return;
    }

    const now = new Date();
    const todayKey = getLocalDateKey(now);
    if (cfg.dismissedDate === todayKey) {
        banner?.classList.add('hidden');
        return;
    }

    // Mostra il banner nel giorno della settimana scelto a partire dall'orario indicato
    const targetDay = parseInt(cfg.dayOfWeek ?? '3', 10);
    const [hh, mm] = (cfg.time || '18:30').split(':').map(n => parseInt(n, 10));
    const targetMins = (isNaN(hh) ? 18 : hh) * 60 + (isNaN(mm) ? 30 : mm);
    const currentMins = now.getHours() * 60 + now.getMinutes();

    if (now.getDay() !== targetDay || currentMins < targetMins) {
        banner?.classList.add('hidden');
        return;
    }

    const messages = {
        '5min': '🌿 Promemoria gentile: hai 5 minuti e un po\' di batteria oggi per aprire un solo micro-passo del tuo percorso?',
        'prep': '📅 Promemoria pre-seduta: se ti va, tocca qualche etichetta nell\'Homework del modulo corrente per portarlo al colloquio.',
        'nocolpa': '✨ Zero perfezionismo: anche dare uno sguardo veloce a una sola scheda vale al 100%!'
    };
    const txt = document.getElementById('gentleReminderText');
    if (banner && txt) {
        txt.textContent = messages[cfg.tone] || messages['5min'];
        banner.classList.remove('hidden');
    }
}

function dismissGentleReminderBanner() {
    if (!portalState.gentleReminders) portalState.gentleReminders = {};
    portalState.gentleReminders.dismissedDate = getLocalDateKey();
    savePortalState();
    document.getElementById('gentleReminderBanner')?.classList.add('hidden');
}

function openGentleRemindersModal() {
    initGentleRemindersUI();
    document.getElementById('gentleRemindersModal').classList.remove('hidden');
}

function closeGentleRemindersModal() {
    document.getElementById('gentleRemindersModal').classList.add('hidden');
}

function saveGentleReminderSettings() {
    portalState.gentleReminders = {
        enabled: document.getElementById('toggleGentleNotificationsInput').checked,
        dayOfWeek: document.getElementById('reminderDaySelect').value,
        time: document.getElementById('reminderTimeInput').value || '18:30',
        tone: document.getElementById('reminderToneSelect').value || '5min',
        dismissedDate: ''
    };
    savePortalState();
    initGentleRemindersUI();
}

function getNextReminderDateInstance() {
    const cfg = portalState.gentleReminders || { dayOfWeek: '3', time: '18:30' };
    const targetDay = parseInt(cfg.dayOfWeek, 10);
    const [hh, mm] = (cfg.time || '18:30').split(':').map(n => parseInt(n, 10));

    const now = new Date();
    const result = new Date();
    result.setHours(isNaN(hh) ? 18 : hh, isNaN(mm) ? 30 : mm, 0, 0);

    let diff = (targetDay - now.getDay() + 7) % 7;
    if (diff === 0 && result <= now) diff = 7;
    result.setDate(now.getDate() + diff);
    return result;
}

function formatCalDateUTC(dateObj) {
    return dateObj.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function addReminderToGoogleCalendar() {
    saveGentleReminderSettings();
    const start = getNextReminderDateInstance();
    const end = new Date(start.getTime() + 20 * 60000);
    const dayCodes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const byDay = dayCodes[start.getDay()];

    const title = encodeURIComponent('🌿 5 Minuti per il Mio Percorso (Dott. Luca Canduci)');
    const details = encodeURIComponent(`Promemoria gentile senza fretta: apri il tuo modulo o l'homework della settimana.\n\nLink diretto all'App:\n${OFFICIAL_PORTAL_URL}`);
    const dates = `${formatCalDateUTC(start)}/${formatCalDateUTC(end)}`;
    const recur = encodeURIComponent(`RRULE:FREQ=WEEKLY;BYDAY=${byDay}`);

    const gCalUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${dates}&details=${details}&recur=${recur}`;
    window.open(gCalUrl, '_blank', 'noopener');
}

function downloadIcsCalendarReminder() {
    saveGentleReminderSettings();
    const start = getNextReminderDateInstance();
    const end = new Date(start.getTime() + 20 * 60000);
    const dayCodes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    const byDay = dayCodes[start.getDay()];

    const icsContent = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Luca Canduci Psicologo//Percorso Modulare//IT',
        'BEGIN:VEVENT',
        `DTSTART:${formatCalDateUTC(start)}`,
        `DTEND:${formatCalDateUTC(end)}`,
        `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
        'SUMMARY:🌿 5 Minuti per il Mio Percorso (Dott. Luca Canduci)',
        `DESCRIPTION:Promemoria gentile senza fretta: apri un modulo o il relativo homework.\\nLink diretto: ${OFFICIAL_PORTAL_URL}`,
        `URL:${OFFICIAL_PORTAL_URL}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT10M',
        'ACTION:DISPLAY',
        'DESCRIPTION:Promemoria gentile Percorso ADHD e AuDHD',
        'END:VALARM',
        'END:VEVENT',
        'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objUrl;
    link.download = 'promemoria_percorso_canduci.ics';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
    showToast('File Calendario (.ics) scaricato! Aprilo per attivare l\'avviso sul telefono.');
}

function requestBrowserNotificationPermission() {
    if (!('Notification' in window)) {
        showToast('Usa i pulsanti Google Calendar o iPhone/Android (.ics) qui sopra per ricevere le notifiche sul telefono!');
        return;
    }
    Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
            document.getElementById('toggleGentleNotificationsInput').checked = true;
            saveGentleReminderSettings();
            new Notification('Notifiche Gentili Attivate 🌿', {
                body: 'Riceverai un promemoria discreto senza alcuna pressione.',
                icon: 'icon-192.png'
            });
        } else {
            showToast('Consiglio: usa il pulsante Calendario qui sopra per gli avvisi nativi sullo smartphone.');
        }
    });
}

/* =========================================================================
   SBLOCCO CON CODICE SEGRETO E CONFIGURAZIONE GRIGLIA ADMIN (TAB 3)
   ========================================================================= */
function openCodeUnlockModal() {
    const inp = document.getElementById('secretCodeInput');
    inp.value = '';
    document.getElementById('codeErrorMsg').classList.add('hidden');
    document.getElementById('codeUnlockModal').classList.remove('hidden');
    setTimeout(() => inp.focus(), 60);
}

function closeCodeUnlockModal() {
    document.getElementById('codeUnlockModal').classList.add('hidden');
}

async function redeemSecretCode() {
    const rawCode = document.getElementById('secretCodeInput').value.trim().toUpperCase();
    if (!rawCode) return;

    if (rawCode === 'PERCORSO-COMPLETO' || rawCode === 'AUDHD-15') {
        portalState.unlockedIds = MODULES_DB.map(m => m.id);
        savePortalState();
        if (supabaseClient && currentCloudUser && currentCloudProfile?.role !== 'admin') {
            const payload = [...portalState.unlockedIds, `__track:${portalState.trackMode || 'full'}`];
            await supabaseClient
                .from('profiles')
                .update({ unlocked_modules: payload })
                .eq('id', currentCloudUser.id);
        }
        renderDirectory();
        closeCodeUnlockModal();
        showToast('Tutti i 16 moduli sono stati sbloccati!');
        return;
    }

    const matched = MODULES_DB.find(m =>
        m.unlockCode.toUpperCase() === rawCode ||
        `MODULO-${m.id.toUpperCase()}` === rawCode ||
        `M${m.id.toUpperCase()}` === rawCode
    );

    if (matched) {
        if (!portalState.unlockedIds.includes(matched.id)) {
            portalState.unlockedIds.push(matched.id);
            savePortalState();
            if (supabaseClient && currentCloudUser && currentCloudProfile?.role !== 'admin') {
                const payload = [...portalState.unlockedIds, `__track:${portalState.trackMode || 'full'}`];
                await supabaseClient
                    .from('profiles')
                    .update({ unlocked_modules: payload })
                    .eq('id', currentCloudUser.id);
            }
        }
        renderDirectory();
        closeCodeUnlockModal();
        showToast(`${matched.code} sbloccato con successo!`);
    } else {
        document.getElementById('codeErrorMsg').classList.remove('hidden');
    }
}

function copyTextToClipboard(text, successMsg) {
    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(() => {
            showToast(successMsg);
        }).catch(() => {
            fallbackCopyText(text, successMsg);
        });
    } else {
        fallbackCopyText(text, successMsg);
    }
}

function fallbackCopyText(text, successMsg) {
    const hidden = document.getElementById('hiddenClipboardArea');
    hidden.value = text;
    hidden.classList.remove('sr-only');
    hidden.select();
    hidden.setSelectionRange(0, 99999);
    try {
        document.execCommand('copy');
        showToast(successMsg);
    } catch (e) {}
    hidden.classList.add('sr-only');
}

function showToast(msg) {
    const box = document.getElementById('toastBox');
    document.getElementById('toastText').textContent = msg;
    box.classList.remove('hidden');
    clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(() => box.classList.add('hidden'), 3400);
}

function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>'"]/g, tag => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    }[tag]));
}

/* =========================================================================
   TRASPARENZA LEGALE, PRIVACY GDPR & DIRITTI SELF-SERVICE (ARTT. 13-20)
   ========================================================================= */
function renderLegalFooters() {
    const info = CLINIC_LEGAL_INFO;
    const identityStr = `${info.professionista} • Ordine Psicologi Regione ${info.ordineRegione} n. ${info.numeroAlbo} • Email: ${info.emailStudio}`;
    const loginLine = document.getElementById('loginLegalIdentityLine');
    const portalLine = document.getElementById('portalFooterIdentityLine');
    if (loginLine) loginLine.textContent = identityStr;
    if (portalLine) portalLine.textContent = identityStr;
    const verEl = document.getElementById('legalVersionBadge');
    if (verEl) verEl.textContent = PRIVACY_POLICY_VERSION;
}

function openLegalModal(tab = 'privacy') {
    const modal = document.getElementById('legalInfoModal');
    const box = document.getElementById('legalModalContentBox');
    if (!modal || !box) return;

    ['privacy', 'cookies', 'terms'].forEach(t => {
        const btn = document.getElementById(`legalTabBtn-${t}`);
        if (!btn) return;
        btn.className = (t === tab)
            ? 'flex-1 py-2 px-3 rounded-xl text-xs font-extrabold bg-white text-slate-900 shadow-sm'
            : 'flex-1 py-2 px-3 rounded-xl text-xs font-bold text-slate-600';
    });

    const i = CLINIC_LEGAL_INFO;
    if (tab === 'privacy') {
        box.innerHTML = `
            <p class="font-extrabold text-slate-900">INFORMATIVA SUL TRATTAMENTO DEI DATI PERSONALI (ART. 13 REG. UE 2016/679 – GDPR)</p>
            <p><strong>1. Titolare del trattamento:</strong> ${escapeHtml(i.professionista)}, iscritto all'Ordine degli Psicologi della Regione ${escapeHtml(i.ordineRegione)} con n. ${escapeHtml(i.numeroAlbo)}, email: ${escapeHtml(i.emailStudio)}.</p>
            <p><strong>2. Tipologia di dati e minimizzazione:</strong> indirizzo email e nome/pseudonimo scelto dall'utente (si raccomanda l'uso delle sole iniziali); dati relativi alla salute (Art. 9 GDPR) inseriti nelle schede di auto-osservazione (homework), appunti per i colloqui e stato di avanzamento; salvataggio tecnico locale (<code>localStorage</code>).</p>
            <p><strong>3. Finalità e base giuridica:</strong> supporto psicoeducativo e continuità del percorso psicologico concordato. Base giuridica: consenso esplicito dell'interessato (Art. 6.1.a e Art. 9.2.a GDPR) e finalità di assistenza sanitaria/psicologica soggetta a segreto professionale (Art. 9.2.h e 9.3 GDPR).</p>
            <p><strong>4. Sicurezza e Responsabili (Art. 28 GDPR):</strong> comunicazioni cifrate HTTPS/TLS, isolamento per singolo utente tramite Row Level Security (RLS) e attivazione manuale degli account in Sala d'Attesa. Fornitori responsabili: Supabase Inc. (database/auth) e GitHub Inc. (interfaccia web).</p>
            <p><strong>5. Conservazione:</strong> i dati nell'app sono conservati per la durata del percorso e rimossi entro ${escapeHtml(i.conservazioneGiorni)} dalla conclusione o su richiesta immediata dell'utente, fermi gli obblighi di legge sulla documentazione clinica.</p>
            <p><strong>6. Diritti dell'interessato (Artt. 15–22 GDPR):</strong> accesso, rettifica, cancellazione ("diritto all'oblio"), portabilità (scaricabile dalla sezione "I Miei Dati") e reclamo al Garante Privacy (www.garanteprivacy.it).</p>
        `;
    } else if (tab === 'cookies') {
        box.innerHTML = `
            <p class="font-extrabold text-slate-900">COOKIE &amp; ARCHIVIAZIONE LOCALE (LINEE GUIDA GARANTE PRIVACY)</p>
            <p>Questa Web App <strong>non utilizza cookie di profilazione, pubblicitari o analytics di terze parti</strong>.</p>
            <p>Utilizza esclusivamente <strong>archiviazione tecnica locale (<code>localStorage</code>)</strong> sul tuo dispositivo, strettamente necessaria per:</p>
            <ul class="list-disc pl-5 space-y-1">
                <li>mantenere aperta la sessione autenticata;</li>
                <li>conservare le bozze degli homework durante la compilazione ed evitare perdite di testo;</li>
                <li>ricordare le tue preferenze sensoriali (Luce Soffusa, Testo Grande, Riduci Animazioni) e l'ultimo punto aperto nei moduli.</li>
            </ul>
            <p>Trattandosi di strumenti tecnici indispensabili all'erogazione del servizio richiesto dall'utente, non è necessario il banner di consenso pubblicitario.</p>
        `;
    } else {
        box.innerHTML = `
            <p class="font-extrabold text-rose-800">AVVERTENZE CLINICHE, EMERGENZE (112) &amp; LIMITAZIONE DI RESPONSABILITÀ</p>
            <p><strong>1. Strumento di supporto, non dispositivo medico:</strong> la piattaforma ha finalità esclusivamente psicoeducative e di auto-osservazione a supporto del percorso psicologico; non sostituisce visite mediche, diagnosi o psicoterapia.</p>
            <p><strong>2. Divieto d'uso per emergenze:</strong> l'app <strong>non è monitorata in tempo reale</strong> e non è un servizio di pronto intervento. In caso di crisi acuta o emergenza sanitaria/psicologica, contatta immediatamente il <strong>Numero Unico di Emergenza 112</strong> o i servizi territoriali di emergenza.</p>
            <p><strong>3. Requisiti di età:</strong> la registrazione autonoma è riservata a utenti maggiorenni. Per i minorenni è necessario il consenso scritto di entrambi gli esercenti la responsabilità genitoriale acquisito preventivamente in studio.</p>
        `;
    }
    modal.classList.remove('hidden');
}

function closeLegalModal() {
    document.getElementById('legalInfoModal')?.classList.add('hidden');
}

function openMyPrivacyDataModal() {
    if (!currentCloudUser || currentCloudProfile?.id === 'sandbox-patient') {
        showToast('Accedi con il tuo account reale per gestire ed esportare i tuoi dati.');
        return;
    }
    const meta = document.getElementById('myPrivacyConsentMeta');
    if (meta) {
        const dt = currentCloudProfile?.privacy_accepted_at
            ? new Date(currentCloudProfile.privacy_accepted_at).toLocaleString('it-IT')
            : 'Registrato al momento dell\'iscrizione';
        const ver = currentCloudProfile?.privacy_version || PRIVACY_POLICY_VERSION;
        meta.innerHTML = `<strong>Consenso Privacy:</strong> accettato (${escapeHtml(dt)}) • Versione: <code>${escapeHtml(ver)}</code>`;
    }
    const delInp = document.getElementById('deleteAccountConfirmInput');
    if (delInp) delInp.value = '';
    document.getElementById('myPrivacyDataModal')?.classList.remove('hidden');
}

function closeMyPrivacyDataModal() {
    document.getElementById('myPrivacyDataModal')?.classList.add('hidden');
}

async function exportMyGdprDataJson() {
    if (!supabaseClient || !currentCloudUser) return;
    const { data: subs, error } = await supabaseClient
        .from('homework_submissions')
        .select('module_id, state_data, updated_at')
        .eq('user_id', currentCloudUser.id);

    if (error) {
        showToast('Errore esportazione dati: ' + error.message);
        return;
    }

    const sanitizedSubs = (subs || []).filter(r => !String(r.module_id || '').startsWith('clinician_notes_') && r.module_id !== 'clinician_private_notes');
    const payload = {
        exportedAt: new Date().toISOString(),
        portal: 'Percorso Modulare ADHD & AuDHD – Dott. Luca Canduci',
        profile: {
            email: currentCloudProfile?.email || currentCloudUser.email,
            display_name: currentCloudProfile?.display_name || '',
            unlocked_modules: currentCloudProfile?.unlocked_modules || [],
            privacy_accepted_at: currentCloudProfile?.privacy_accepted_at || null,
            privacy_version: currentCloudProfile?.privacy_version || PRIVACY_POLICY_VERSION
        },
        submissions: sanitizedSubs
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `i_miei_dati_percorso_${getLocalDateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('Copia completa dei tuoi dati scaricata in formato JSON!');
}

async function deleteMyGdprAccount() {
    if (!supabaseClient || !currentCloudUser) return;
    const conf = (document.getElementById('deleteAccountConfirmInput')?.value || '').trim().toUpperCase();
    if (conf !== 'ELIMINA') {
        showToast('Scrivi ELIMINA nel campo di conferma per procedere.');
        return;
    }

    const uid = currentCloudUser.id;
    const { error: hwErr } = await supabaseClient
        .from('homework_submissions')
        .delete()
        .eq('user_id', uid);

    if (hwErr) {
        showToast('Errore cancellazione schede: ' + hwErr.message);
        return;
    }

    const { error: profErr } = await supabaseClient
        .from('profiles')
        .delete()
        .eq('id', uid);

    if (profErr) {
        showToast('Schede eliminate; per rimuovere il profilo esegui lo script SQL GDPR su Supabase: ' + profErr.message);
        return;
    }

    closeMyPrivacyDataModal();
    clearLocalUserData();
    await supabaseClient.auth.signOut();
    showToast('Tutti i tuoi dati e il profilo sono stati eliminati dal Cloud.');
}
