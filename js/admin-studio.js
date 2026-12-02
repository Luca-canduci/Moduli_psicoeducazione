/* =========================================================================
   FUNZIONI DELLO STUDIO CLINICO (4 SCHEDE COMPLETE + PRIVACY PROTETTA)
   ========================================================================= */
function switchStudioTab(tabName, skipAutoRefresh = false) {
    currentStudioTab = tabName;
    const sections = {
        patients: 'studioSectionPatients',
        dossier: 'studioSectionDossier',
        unlocks: 'studioSectionUnlocks',
        homeworks: 'studioSectionHomeworks'
    };
    const navs = {
        patients: 'studioNavPatients',
        dossier: 'studioNavDossier',
        unlocks: 'studioNavUnlocks',
        homeworks: 'studioNavHomeworks'
    };

    Object.keys(sections).forEach(k => {
        document.getElementById(sections[k])?.classList.toggle('hidden', k !== tabName);
        const btn = document.getElementById(navs[k]);
        if (btn) {
            if (k === tabName) {
                btn.className = 'flex-1 lg:flex-initial px-3 py-2 rounded-lg text-xs font-extrabold bg-[#4F6F52] text-white transition-all flex items-center justify-center gap-1.5';
            } else {
                btn.className = 'flex-1 lg:flex-initial px-3 py-2 rounded-lg text-xs font-bold text-slate-300 hover:text-white transition-all flex items-center justify-center gap-1.5';
            }
        }
    });

    if (skipAutoRefresh) return;

    const isLiveAdmin = currentCloudProfile?.role === 'admin' && currentCloudProfile.id !== 'sandbox-admin';
    if (tabName === 'patients' && isLiveAdmin) {
        loadAdminPatientsList();
    } else if (tabName === 'dossier') {
        if (selectedDossierPatientId) {
            if (isLiveAdmin) openPatientDossier(selectedDossierPatientId, { preservePrivateNotesIfFocused: true });
        } else if (adminPatientsCache.length > 0) {
            const firstApproved = adminPatientsCache.find(p => p.role !== 'admin') || adminPatientsCache[0];
            if (firstApproved && firstApproved.role !== 'admin') {
                openPatientDossier(firstApproved.id);
            }
        }
    } else if (tabName === 'homeworks' && isLiveAdmin) {
        const hwSel = document.getElementById('homeworkInspectorPatientSelect')?.value;
        if (hwSel) {
            inspectPatientHomeworks(hwSel);
        }
    }
}

function toggleScreenSharePreviewMode(enablePreview) {
    isScreenSharePreview = Boolean(enablePreview);
    if (enablePreview) {
        document.getElementById('clinicianStudioView').classList.add('hidden');
        document.getElementById('patientPortalBody').classList.remove('hidden');
        document.getElementById('clinicianScreenShareBanner').classList.remove('hidden');
        portalState.trackMode = 'full';
        portalState.unlockedIds = MODULES_DB.map(m => m.id);
        portalState.patientName = 'Vista Seduta (Clinico)';
        renderDirectory();
        showToast('Vista Condivisione Schermo attiva: i dati degli altri pazienti sono nascosti.');
    } else {
        document.getElementById('clinicianScreenShareBanner').classList.add('hidden');
        document.getElementById('patientPortalBody').classList.add('hidden');
        document.getElementById('clinicianStudioView').classList.remove('hidden');
    }
}

async function loadAdminPatientsList() {
    if (!supabaseClient || currentCloudProfile?.role !== 'admin') return;

    const { data: patients, error } = await supabaseClient
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

    if (error) {
        showToast('Errore nel caricamento pazienti: ' + error.message);
        return;
    }

    const { data: allSubs, error: subsErr } = await supabaseClient
        .from('homework_submissions')
        .select('user_id, module_id, state_data, updated_at');

    if (subsErr) {
        showToast('Errore lettura homework dei pazienti: ' + subsErr.message + ' (controlla le policy RLS su Supabase)');
    } else if (!window.__rlsHintShown && (allSubs || []).length > 0 && !(allSubs || []).some(s => s.user_id !== currentCloudUser?.id)) {
        // L'admin vede solo righe proprie: la policy RLS non gli concede la lettura dei dati dei pazienti
        window.__rlsHintShown = true;
        showToast('Attenzione: vedo solo i miei dati. Esegui lo script SQL delle policy RLS su Supabase per leggere gli homework dei pazienti.');
    }

    const subsByUser = {};
    (allSubs || []).forEach(s => {
        if (!subsByUser[s.user_id]) subsByUser[s.user_id] = [];
        subsByUser[s.user_id].push(s);
    });

    adminPatientsCache = (patients || []).map(p => ({
        ...p,
        _subs: subsByUser[p.id] || []
    }));

    renderAdminPatientsTable();
    populatePatientSelectDropdowns();
}

function populatePatientSelectDropdowns() {
    const selectUnlocks = document.getElementById('adminCloudPatientSelect');
    const selectHw = document.getElementById('homeworkInspectorPatientSelect');
    const selectDossier = document.getElementById('dossierPatientSelect');

    const approvedPatients = adminPatientsCache.filter(p => p.role !== 'admin');

    if (selectUnlocks) {
        selectUnlocks.innerHTML = `<option value="">-- Seleziona un paziente registrato --</option>` +
            approvedPatients.map(p => {
                const rawM = Array.isArray(p.unlocked_modules) ? p.unlocked_modules : ['1'];
                const cleanCount = rawM.filter(x => typeof x === 'string' && !x.startsWith('__')).length;
                const isAdhdOnly = rawM.includes('__track:adhd_only');
                return `<option value="${p.id}" ${p.id === selectedCloudPatientId ? 'selected' : ''}>${escapeHtml(p.display_name || p.email || 'Paziente')} (${isAdhdOnly ? '🎯 Solo ADHD • ' : ''}${cleanCount} sbloccati)</option>`;
            }).join('');
    }

    if (selectHw) {
        const currentHwPatient = selectHw.value;
        selectHw.innerHTML = `<option value="">-- Scegli il paziente da esaminare --</option>` +
            approvedPatients.map(p => `<option value="${p.id}" ${p.id === currentHwPatient ? 'selected' : ''}>${escapeHtml(p.display_name || p.email || 'Paziente')} (${escapeHtml(p.email || '')})</option>`).join('');
    }

    if (selectDossier) {
        selectDossier.innerHTML = `<option value="">-- Scegli Paziente --</option>` +
            approvedPatients.map(p => `<option value="${p.id}" ${p.id === selectedDossierPatientId ? 'selected' : ''}>${escapeHtml(p.display_name || p.email || 'Paziente')} (${escapeHtml(p.email || '')})</option>`).join('');
    }
}

let adminOnlyUnseenFilter = false;
let currentDossierPrivateNotesState = { notes: '', entries: [] };

function toggleUnseenPatientsFilter() {
    adminOnlyUnseenFilter = !adminOnlyUnseenFilter;
    const btn = document.getElementById('btnFilterUnseenPatients');
    if (btn) {
        btn.className = adminOnlyUnseenFilter
            ? 'px-3 py-2 rounded-xl bg-amber-500 text-slate-950 border border-amber-400 text-xs font-extrabold flex items-center gap-1.5 transition-all'
            : 'px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 flex items-center gap-1.5 transition-all';
    }
    renderAdminPatientsTable();
}

function getPatientUnseenHomeworkCount(patient) {
    const subs = patient?._subs || [];
    return subs.filter(s =>
        MODULES_DB.some(m => m.id === s.module_id) &&
        isHomeworkDataMeaningful(s.state_data) &&
        !s.state_data?._clinician_feedback?.seen
    ).length;
}

function renderAdminPatientsTable() {
    const container = document.getElementById('adminPatientsTableContainer');
    const searchQ = (document.getElementById('adminPatientSearchInput')?.value || '').trim().toLowerCase();

    const waitingCount = adminPatientsCache.filter(p => !p.is_approved && p.role !== 'admin').length;
    const badge = document.getElementById('waitingBadgeCount');
    if (badge) {
        badge.textContent = waitingCount;
        badge.classList.toggle('hidden', waitingCount === 0);
    }

    const totalUnseen = adminPatientsCache
        .filter(p => p.role !== 'admin')
        .reduce((acc, p) => acc + getPatientUnseenHomeworkCount(p), 0);
    const unseenBadge = document.getElementById('unseenPatientsBadge');
    if (unseenBadge) {
        unseenBadge.textContent = totalUnseen;
        unseenBadge.classList.toggle('hidden', totalUnseen === 0);
    }

    const filtered = adminPatientsCache.filter(p => {
        if (p.role === 'admin') return false;
        if (adminOnlyUnseenFilter && getPatientUnseenHomeworkCount(p) === 0 && p.is_approved) return false;
        if (!searchQ) return true;
        const hay = `${p.display_name || ''} ${p.email || ''}`.toLowerCase();
        return hay.includes(searchQ);
    });

    if (filtered.length === 0) {
        container.innerHTML = adminOnlyUnseenFilter
            ? `<div class="text-xs text-slate-400 italic py-6 text-center">Ottimo! Nessun homework in sospeso da revisionare.</div>`
            : `<div class="text-xs text-slate-400 italic py-6 text-center">Nessun paziente trovato. Usa il pulsante "Invita Paziente" in alto per inviare il link di registrazione.</div>`;
        return;
    }

    container.innerHTML = filtered.map(p => {
        const isApproved = p.is_approved;
        const rawMods = Array.isArray(p.unlocked_modules) && p.unlocked_modules.length ? p.unlocked_modules : ['1'];
        const cleanMods = rawMods.filter(x => typeof x === 'string' && !x.startsWith('__'));
        const trackM = rawMods.find(x => typeof x === 'string' && x.startsWith('__track:'));
        const trackMode = trackM ? trackM.replace('__track:', '') : 'full';
        const totalTarget = trackMode === 'adhd_only' ? 10 : ((trackMode === 'audhd_2a' || trackMode === 'audhd_2b') ? 15 : 16);
        const trackTag = trackMode === 'adhd_only'
            ? '<span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-bold">🎯 Solo ADHD</span>'
            : (trackMode === 'audhd_2a' || trackMode === 'audhd_2b'
                ? `<span class="px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/30 text-[10px] font-bold">🌿 ${escapeHtml(trackMode.toUpperCase().replace('_', ' '))}</span>`
                : '');

        const userSubs = p._subs || [];
        const hwDoneCount = userSubs.filter(s => MODULES_DB.some(m => m.id === s.module_id) && isHomeworkDataMeaningful(s.state_data)).length;
        const hwUnseenCount = getPatientUnseenHomeworkCount(p);
        const modWorkedCount = userSubs.filter(s => String(s.module_id).startsWith('mod_state_') && isModuleStateMeaningful(s.state_data)).length;
        const hasScratchpad = userSubs.some(s => s.module_id === 'session_notes' && (s.state_data?.notes || '').trim().length > 0);
        const pctUnlocked = Math.min(100, Math.round((cleanMods.length / totalTarget) * 100));

        return `
            <div class="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 p-4 rounded-2xl ${isApproved ? 'bg-slate-800/90 border border-slate-700' : 'bg-amber-950/40 border-2 border-amber-500/60'}">
                <div class="space-y-1.5 flex-1 min-w-0 w-full">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="font-extrabold text-white text-sm">${escapeHtml(p.display_name || 'Senza Nome')}</span>
                        <span class="text-xs text-slate-400">${escapeHtml(p.email || '')}</span>
                        ${isApproved
                            ? '<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">Attivo</span>'
                            : '<span class="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold animate-pulse">⏳ IN SALA D\'ATTESA</span>'
                        }
                        ${trackTag}
                        ${hwUnseenCount > 0 ? `<span class="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold"><i class="fa-solid fa-bell mr-1"></i>${hwUnseenCount} da vedere</span>` : ''}
                        ${hasScratchpad ? '<span class="px-2 py-0.5 rounded bg-amber-400/20 text-amber-200 border border-amber-400/30 text-[10px] font-bold"><i class="fa-solid fa-note-sticky mr-1"></i>Ha appunti seduta</span>' : ''}
                    </div>

                    <!-- Barra di avanzamento paziente -->
                    <div class="flex flex-wrap items-center gap-3 text-[11px] text-slate-300 pt-0.5">
                        <div class="flex items-center gap-2 w-44">
                            <div class="flex-1 h-2 bg-slate-950 rounded-full overflow-hidden">
                                <div class="h-full bg-[#739072]" style="width: ${pctUnlocked}%"></div>
                            </div>
                            <span class="font-bold text-[#a4bc92] shrink-0">${cleanMods.length}/${totalTarget} Mod.</span>
                        </div>
                        <span class="text-slate-500">•</span>
                        <span class="text-amber-300 font-semibold"><i class="fa-solid fa-pen-to-square mr-1"></i>Homework svolti: <strong>${hwDoneCount}</strong></span>
                        ${modWorkedCount > 0 ? `<span class="text-slate-500">•</span><span class="text-sky-300 font-semibold"><i class="fa-solid fa-chalkboard-user mr-1"></i>Moduli lavorati: <strong>${modWorkedCount}</strong></span>` : ''}
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-2 self-end lg:self-auto shrink-0">
                    ${!isApproved ? `
                        <button type="button" onclick="approveCloudPatient('${p.id}', true)" class="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shadow-sm">
                            <i class="fa-solid fa-check"></i> Approva Accesso
                        </button>
                    ` : `
                        <button type="button" onclick="openPatientDossier('${p.id}')" class="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 shadow-sm">
                            <i class="fa-solid fa-folder-open"></i> Scheda Paziente &amp; Seduta
                        </button>
                        <button type="button" onclick="openPatientInUnlocksTab('${p.id}')" class="px-3 py-2 rounded-xl bg-[#4F6F52] hover:bg-[#3A533D] text-white font-bold text-xs flex items-center gap-1.5">
                            <i class="fa-solid fa-unlock-keyhole"></i> Sblocchi
                        </button>
                        <button type="button" onclick="openPatientInHomeworksTab('${p.id}')" class="px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-amber-300 font-bold text-xs flex items-center gap-1.5">
                            <i class="fa-solid fa-file-lines"></i> Homework
                        </button>
                        <button type="button" onclick="approveCloudPatient('${p.id}', false)" class="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-300 text-xs" title="Sospendi accesso">
                            <i class="fa-solid fa-ban"></i>
                        </button>
                    `}
                </div>
            </div>
        `;
    }).join('');
}

/* =========================================================================
   FUNZIONI DELLA "SCHEDA PAZIENTE & LAVORO IN SEDUTA" (TAB 2 DOSSIER)
   ========================================================================= */
async function openPatientDossier(patientId, options = {}) {
    if (!patientId || !supabaseClient) return;
    selectedDossierPatientId = patientId;
    selectedCloudPatientId = patientId;

    switchStudioTab('dossier', true);
    const selectEl = document.getElementById('dossierPatientSelect');
    if (selectEl) selectEl.value = patientId;

    const patient = adminPatientsCache.find(p => p.id === patientId);
    if (!patient) return;

    document.getElementById('dossierPatientNameTitle').textContent = patient.display_name || 'Paziente';
    document.getElementById('dossierPatientEmailSubtitle').textContent = `${patient.email || ''} • Qualsiasi Modulo o Homework aperto da qui verrà salvato sul suo profilo Cloud.`;

    const rawMods = Array.isArray(patient.unlocked_modules) && patient.unlocked_modules.length ? patient.unlocked_modules : ['1'];
    const trackMarker = rawMods.find(m => typeof m === 'string' && m.startsWith('__track:'));
    const trackMode = trackMarker ? trackMarker.replace('__track:', '') : 'full';
    const unlockedIds = rawMods.filter(m => typeof m === 'string' && !m.startsWith('__'));

    document.getElementById('dossierTrackModeSelect').value = trackMode;
    const pathNames = {
        full: '🗺️ Percorso Completo AuDHD',
        adhd_only: '🎯 Percorso Solo ADHD',
        audhd_2a: '🌿 Percorso AuDHD 2A',
        audhd_2b: '🛡️ Percorso AuDHD 2B',
        unlocked_only: '🔒 Solo Moduli Sbloccati'
    };
    document.getElementById('dossierPathBadge').textContent = pathNames[trackMode] || 'Percorso Completo';

    // 1. Scarica le submissions del paziente
    const { data: subs, error: subsErr } = await supabaseClient
        .from('homework_submissions')
        .select('*')
        .eq('user_id', patientId);

    if (subsErr) {
        console.error('Errore lettura dati paziente:', subsErr);
        showToast('Errore lettura dati paziente: ' + subsErr.message);
    } else if (Array.isArray(subs)) {
        patient._subs = subs;
    }

    currentDossierSubmissionsMap = {};
    let latestDate = null;
    (subs || []).forEach(s => {
        currentDossierSubmissionsMap[s.module_id] = s;
        if (s.module_id !== 'clinician_private_notes' && s.updated_at) {
            const d = new Date(s.updated_at);
            if (!latestDate || d > latestDate) latestDate = d;
        }
    });

    // 2. Scarica le Note Cliniche Riservate dall'account ADMIN (protette da RLS: il paziente non può mai leggerle)
    let privateNotesText = '';
    let privateNotesEntries = [];
    if (currentCloudUser?.id) {
        const adminNoteKey = `clinician_notes_${patientId}`;
        const { data: adminPrivRow } = await supabaseClient
            .from('homework_submissions')
            .select('*')
            .eq('user_id', currentCloudUser.id)
            .eq('module_id', adminNoteKey)
            .maybeSingle();

        if (adminPrivRow?.state_data) {
            privateNotesText = adminPrivRow.state_data.notes || '';
            if (Array.isArray(adminPrivRow.state_data.entries)) {
                privateNotesEntries = adminPrivRow.state_data.entries;
            }
        } else if (currentDossierSubmissionsMap['clinician_private_notes']?.state_data?.notes) {
            // Migrazione automatica e messa in sicurezza di eventuali note salvate nella vecchia versione
            privateNotesText = currentDossierSubmissionsMap['clinician_private_notes'].state_data.notes;
            await supabaseClient
                .from('homework_submissions')
                .upsert({
                    user_id: currentCloudUser.id,
                    module_id: adminNoteKey,
                    state_data: { notes: privateNotesText, entries: [], updatedAt: new Date().toISOString() },
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id,module_id' });
            await supabaseClient
                .from('homework_submissions')
                .update({ state_data: {}, updated_at: new Date().toISOString() })
                .eq('user_id', patientId)
                .eq('module_id', 'clinician_private_notes');
            await supabaseClient
                .from('homework_submissions')
                .delete()
                .eq('user_id', patientId)
                .eq('module_id', 'clinician_private_notes');
            delete currentDossierSubmissionsMap['clinician_private_notes'];
        }
    }
    currentDossierPrivateNotesState = { notes: privateNotesText, entries: privateNotesEntries };

    // Statistiche della Scheda Paziente
    const visibleModules = MODULES_DB.filter(m => {
        if (trackMode === 'adhd_only' && ['2a', '2b', '3'].includes(m.id) && !unlockedIds.includes(m.id)) return false;
        if (trackMode === 'adhd_only' && !ADHD_CORE_IDS.includes(m.id) && !unlockedIds.includes(m.id)) return false;
        if (trackMode === 'audhd_2a' && m.id === '2b' && !unlockedIds.includes(m.id)) return false;
        if (trackMode === 'audhd_2b' && m.id === '2a' && !unlockedIds.includes(m.id)) return false;
        return true;
    });

    const unlockedVisibleCount = visibleModules.filter(m => unlockedIds.includes(m.id)).length;
    const pct = visibleModules.length > 0 ? Math.round((unlockedVisibleCount / visibleModules.length) * 100) : 0;

    const hwDoneCount = MODULES_DB.filter(m => isHomeworkDataMeaningful(currentDossierSubmissionsMap[m.id]?.state_data)).length;
    const modSavedCount = MODULES_DB.filter(m => isModuleStateMeaningful(currentDossierSubmissionsMap[`mod_state_${m.id}`]?.state_data)).length;

    document.getElementById('dossierStatProgressPct').textContent = `${pct}%`;
    document.getElementById('dossierStatUnlockedCount').textContent = `${unlockedVisibleCount} / ${visibleModules.length} sbloccati`;
    document.getElementById('dossierStatProgressBar').style.width = `${pct}%`;
    document.getElementById('dossierStatHwDone').textContent = hwDoneCount;
    document.getElementById('dossierStatModSaved').textContent = modSavedCount;
    document.getElementById('dossierLastActivityLabel').textContent = latestDate
        ? `Ultima attività: ${latestDate.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
        : 'Ultima attività: Nessun salvataggio';

    const scratchSub = currentDossierSubmissionsMap['session_notes'];
    const scratchNotes = scratchSub?.state_data?.notes || '';
    document.getElementById('dossierPatientScratchpadText').textContent = scratchNotes.trim()
        ? scratchNotes
        : 'Nessun appunto scritto dal paziente per questa seduta.';
    document.getElementById('dossierScratchpadDate').textContent = scratchSub?.updated_at
        ? new Date(scratchSub.updated_at).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        : '';

    const dateInp = document.getElementById('dossierPrivateNoteDate');
    if (dateInp && !dateInp.value) {
        dateInp.value = getLocalDateKey();
    }
    const notesEl = document.getElementById('dossierClinicianPrivateNotes');
    if (notesEl && !(options.preservePrivateNotesIfFocused && document.activeElement === notesEl)) {
        if (!options.preservePrivateNotesIfFocused) notesEl.value = '';
    }
    renderClinicianPrivateNotesTimeline();

    renderPatientDossierModules(patient, unlockedIds, trackMode);
}

function renderPatientDossierModules(patient, unlockedIds, trackMode) {
    const container = document.getElementById('dossierModulesListContainer');
    if (!container) return;

    container.innerHTML = MODULES_DB.map(m => {
        const isUnlocked = unlockedIds.includes(m.id);
        const isHiddenInTrack = (trackMode === 'adhd_only' && !ADHD_CORE_IDS.includes(m.id) && !isUnlocked);
        const hwRow = currentDossierSubmissionsMap[m.id];
        const isHwCompiled = isHomeworkDataMeaningful(hwRow?.state_data);
        const modStateRow = currentDossierSubmissionsMap[`mod_state_${m.id}`];
        const isModWorked = isModuleStateMeaningful(modStateRow?.state_data);
        const feedbackObj = hwRow?.state_data?._clinician_feedback || null;

        return `
            <div class="p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                isUnlocked
                    ? 'bg-slate-950/90 border-slate-700'
                    : 'bg-slate-950/40 border-slate-800/80 opacity-75'
            }">
                <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                        <div class="flex items-center gap-2">
                            <span class="px-2.5 py-0.5 rounded-lg text-[10px] font-extrabold uppercase ${
                                isUnlocked ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
                            }">
                                ${m.code}
                            </span>
                            ${isHiddenInTrack ? '<span class="text-[10px] text-amber-300/80 font-bold">(Nascosto in Solo ADHD)</span>' : ''}
                        </div>

                        <button type="button" onclick="toggleSingleModuleForDossierPatient('${m.id}')" class="px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition-all ${
                            isUnlocked
                                ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300 hover:bg-rose-950/50 hover:text-rose-200'
                                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-[#4F6F52] hover:text-white'
                        }">
                            <i class="fa-solid ${isUnlocked ? 'fa-lock-open' : 'fa-lock'} mr-1"></i>
                            ${isUnlocked ? 'Sbloccato' : 'Sblocca Ora'}
                        </button>
                    </div>

                    <h4 class="text-sm font-bold text-white leading-snug">${escapeHtml(m.title)}</h4>

                    <div class="flex flex-wrap gap-1.5 pt-0.5">
                        ${isModWorked
                            ? `<span class="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 text-[10px] font-bold"><i class="fa-solid fa-bookmark mr-1"></i>Modulo lavorato (${new Date(modStateRow.updated_at).toLocaleDateString('it-IT')})</span>`
                            : `<span class="px-2 py-0.5 rounded bg-slate-900 text-slate-500 text-[10px]">Modulo non ancora annotato</span>`
                        }
                        ${isHwCompiled
                            ? `<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">🟢 Homework compilato (${new Date(hwRow.updated_at).toLocaleDateString('it-IT')})</span>`
                            : `<span class="px-2 py-0.5 rounded bg-slate-900 text-slate-500 text-[10px]">Homework da compilare</span>`
                        }
                        ${feedbackObj?.seen
                            ? `<span class="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">✅ Visto dal Clinico</span>`
                            : (isHwCompiled ? `<button type="button" onclick="markDossierHomeworkSeen('${patient.id}', '${m.id}')" class="px-2 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-[10px] font-extrabold flex items-center gap-1 transition-all" title="Segna come visionato"><i class="fa-solid fa-bell"></i> Da vedere • Segna visto</button>` : '')
                        }
                    </div>
                </div>

                <div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80">
                    <button type="button" onclick="openClinicalSessionWork('${patient.id}', '${m.id}', 'module', 'dossier')" class="py-2.5 px-3 rounded-xl bg-[#4F6F52] hover:bg-[#3A533D] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all">
                        <i class="fa-solid fa-book-open"></i> Lavora Modulo
                    </button>
                    <button type="button" onclick="openClinicalSessionWork('${patient.id}', '${m.id}', 'homework', 'dossier')" class="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all">
                        <i class="fa-solid fa-pen-to-square"></i> Lavora Homework
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

async function toggleSingleModuleForDossierPatient(modId) {
    if (!selectedDossierPatientId || !supabaseClient) return;
    const patient = adminPatientsCache.find(p => p.id === selectedDossierPatientId);
    if (!patient) return;

    const rawMods = Array.isArray(patient.unlocked_modules) && patient.unlocked_modules.length ? [...patient.unlocked_modules] : ['1'];
    const trackMarker = rawMods.find(m => typeof m === 'string' && m.startsWith('__track:')) || '__track:full';
    let cleanMods = rawMods.filter(m => typeof m === 'string' && !m.startsWith('__'));

    if (cleanMods.includes(modId)) {
        if (cleanMods.length === 1) {
            showToast('Almeno un modulo deve restare sbloccato.');
            return;
        }
        cleanMods = cleanMods.filter(id => id !== modId);
    } else {
        cleanMods.push(modId);
    }

    const updatedArray = [...cleanMods, trackMarker];
    const { error } = await supabaseClient
        .from('profiles')
        .update({ unlocked_modules: updatedArray })
        .eq('id', selectedDossierPatientId);

    if (error) {
        showToast('Errore aggiornamento modulo: ' + error.message);
        return;
    }
    patient.unlocked_modules = updatedArray;
    showToast(`Modulo ${modId.toUpperCase()} aggiornato per ${patient.display_name || patient.email}!`);
    await openPatientDossier(selectedDossierPatientId);
    renderAdminPatientsTable();
    populatePatientSelectDropdowns();
}

async function saveDossierTrackMode(newMode) {
    if (!selectedDossierPatientId || !supabaseClient) return;
    const patient = adminPatientsCache.find(p => p.id === selectedDossierPatientId);
    if (!patient) return;

    const rawMods = Array.isArray(patient.unlocked_modules) && patient.unlocked_modules.length ? [...patient.unlocked_modules] : ['1'];
    const cleanMods = rawMods.filter(m => typeof m === 'string' && !m.startsWith('__'));
    const updatedArray = [...cleanMods, `__track:${newMode}`];

    const { error } = await supabaseClient
        .from('profiles')
        .update({ unlocked_modules: updatedArray })
        .eq('id', selectedDossierPatientId);

    if (error) {
        showToast('Errore salvataggio percorso: ' + error.message);
        return;
    }
    patient.unlocked_modules = updatedArray;
    showToast('Mappa percorso aggiornata nel Cloud del paziente!');
    await openPatientDossier(selectedDossierPatientId);
    renderAdminPatientsTable();
    populatePatientSelectDropdowns();
}

function renderClinicianPrivateNotesTimeline() {
    const box = document.getElementById('dossierPrivateNotesTimeline');
    if (!box) return;
    const entries = Array.isArray(currentDossierPrivateNotesState.entries) ? [...currentDossierPrivateNotesState.entries] : [];
    const legacyText = (currentDossierPrivateNotesState.notes || '').trim();

    if (entries.length === 0 && !legacyText) {
        box.innerHTML = `<div class="text-[11px] text-slate-500 italic">Nessuna nota clinica registrata per questo paziente.</div>`;
        return;
    }

    entries.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    let html = entries.map(ent => `
        <div class="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1">
            <div class="flex items-center justify-between gap-2">
                <span class="text-[10px] font-extrabold text-[#a4bc92] uppercase tracking-wider">
                    <i class="fa-regular fa-calendar mr-1"></i>${escapeHtml(ent.date ? new Date(ent.date + 'T00:00:00').toLocaleDateString('it-IT') : 'Seduta')}
                </span>
                <button type="button" onclick="deleteClinicianSessionNoteEntry('${escapeHtml(ent.id)}')" class="text-[10px] text-slate-500 hover:text-rose-400 px-1" title="Elimina nota">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
            <p class="text-xs text-slate-200 whitespace-pre-line leading-relaxed">${escapeHtml(ent.text || '')}</p>
        </div>
    `).join('');

    if (legacyText) {
        html += `
            <div class="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/70 space-y-1">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Nota precedente</span>
                    <button type="button" onclick="clearLegacyClinicianNote()" class="text-[10px] text-slate-500 hover:text-rose-400 px-1" title="Archivia/rimuovi nota precedente">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
                <p class="text-xs text-slate-300 whitespace-pre-line leading-relaxed">${escapeHtml(legacyText)}</p>
            </div>
        `;
    }

    box.innerHTML = html;
}

async function persistClinicianPrivateNotesState(successMsg) {
    if (!selectedDossierPatientId || !supabaseClient || !currentCloudUser?.id) return;
    const adminNoteKey = `clinician_notes_${selectedDossierPatientId}`;
    const { error } = await supabaseClient
        .from('homework_submissions')
        .upsert({
            user_id: currentCloudUser.id,
            module_id: adminNoteKey,
            state_data: {
                notes: currentDossierPrivateNotesState.notes || '',
                entries: currentDossierPrivateNotesState.entries || [],
                patientId: selectedDossierPatientId,
                updatedAt: new Date().toISOString()
            },
            updated_at: new Date().toISOString()
        }, { onConflict: 'user_id,module_id' });

    if (error) {
        showToast('Errore salvataggio note: ' + error.message);
    } else if (successMsg) {
        showToast(successMsg);
    }
}

async function addClinicianSessionNoteEntry() {
    if (!selectedDossierPatientId || !supabaseClient || !currentCloudUser?.id) return;
    const inp = document.getElementById('dossierClinicianPrivateNotes');
    const dateInp = document.getElementById('dossierPrivateNoteDate');
    const text = (inp?.value || '').trim();
    if (!text) {
        showToast('Scrivi una nota prima di aggiungerla alla timeline.');
        return;
    }
    const dateVal = dateInp?.value || getLocalDateKey();
    const newEntry = {
        id: 'sn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        date: dateVal,
        text,
        createdAt: new Date().toISOString()
    };
    if (!Array.isArray(currentDossierPrivateNotesState.entries)) currentDossierPrivateNotesState.entries = [];
    currentDossierPrivateNotesState.entries.unshift(newEntry);
    if (inp) inp.value = '';
    renderClinicianPrivateNotesTimeline();
    await persistClinicianPrivateNotesState('Nota di seduta salvata nella timeline riservata!');
}

async function deleteClinicianSessionNoteEntry(entryId) {
    currentDossierPrivateNotesState.entries = (currentDossierPrivateNotesState.entries || []).filter(e => e.id !== entryId);
    renderClinicianPrivateNotesTimeline();
    await persistClinicianPrivateNotesState('Nota rimossa.');
}

async function clearLegacyClinicianNote() {
    currentDossierPrivateNotesState.notes = '';
    renderClinicianPrivateNotesTimeline();
    await persistClinicianPrivateNotesState('Nota precedente rimossa.');
}

async function saveClinicianPrivateNotes() {
    await addClinicianSessionNoteEntry();
}

async function markDossierHomeworkSeen(patientId, modId) {
    if (!supabaseClient || !patientId || !modId) return;
    const existing = currentDossierSubmissionsMap[modId];
    if (!existing) return;
    const prevFb = existing.state_data?._clinician_feedback || {};
    const updatedData = Object.assign({}, existing.state_data || {}, {
        _clinician_feedback: {
            seen: true,
            comment: prevFb.comment || '',
            updatedAt: new Date().toISOString()
        }
    });
    const { error } = await supabaseClient
        .from('homework_submissions')
        .update({ state_data: updatedData })
        .eq('user_id', patientId)
        .eq('module_id', modId);

    if (error) {
        showToast('Errore aggiornamento stato visto: ' + error.message);
        return;
    }
    existing.state_data = updatedData;
    showToast('Homework segnato come "✅ Visto dal Clinico"!');
    await loadAdminPatientsList();
    await openPatientDossier(patientId, { preservePrivateNotesIfFocused: true });
}

function copyDossierWhatsAppUpdate() {
    if (!selectedDossierPatientId) {
        showToast('Seleziona prima un paziente.');
        return;
    }
    const patient = adminPatientsCache.find(p => p.id === selectedDossierPatientId);
    if (!patient) return;

    const rawMods = Array.isArray(patient.unlocked_modules) && patient.unlocked_modules.length ? patient.unlocked_modules : ['1'];
    const unlockedIds = rawMods.filter(x => typeof x === 'string' && !x.startsWith('__'));
    const unlockedNames = MODULES_DB
        .filter(m => unlockedIds.includes(m.id))
        .map(m => `• ${m.code}: ${m.title}`)
        .join('\n');
    const nameStr = patient.display_name ? ` ${patient.display_name}` : '';

    const message = `Ciao${nameStr}! 🌿\nHo aggiornato il tuo percorso personale (Dott. Luca Canduci):\n${OFFICIAL_PORTAL_URL}\n\nModuli attualmente attivi per te:\n${unlockedNames}\n\nQuando hai 5 minuti puoi aprire il modulo o l'homework direttamente dall'app!`;
    copyTextToClipboard(message, `Messaggio WhatsApp per ${patient.display_name || 'il paziente'} copiato!`);
}

function exportPatientDossierPDF() {
    if (!selectedDossierPatientId) {
        showToast('Seleziona prima un paziente.');
        return;
    }
    const patient = adminPatientsCache.find(p => p.id === selectedDossierPatientId);
    if (!patient) return;

    const rawMods = Array.isArray(patient.unlocked_modules) && patient.unlocked_modules.length ? patient.unlocked_modules : ['1'];
    const trackMarker = rawMods.find(m => typeof m === 'string' && m.startsWith('__track:'));
    const trackMode = trackMarker ? trackMarker.replace('__track:', '') : 'full';
    const unlockedIds = rawMods.filter(m => typeof m === 'string' && !m.startsWith('__'));
    const includePrivate = Boolean(document.getElementById('dossierPrintIncludePrivateNotes')?.checked);

    const scratchNotes = (currentDossierSubmissionsMap['session_notes']?.state_data?.notes || '').trim();
    const entries = Array.isArray(currentDossierPrivateNotesState.entries) ? [...currentDossierPrivateNotesState.entries] : [];
    const legacyNotes = (currentDossierPrivateNotesState.notes || '').trim();

    const rowsHtml = MODULES_DB.map(m => {
        const isUnlocked = unlockedIds.includes(m.id);
        const hwRow = currentDossierSubmissionsMap[m.id];
        const isHwDone = isHomeworkDataMeaningful(hwRow?.state_data);
        const fb = hwRow?.state_data?._clinician_feedback;
        return `
            <tr style="border-bottom:1px solid #e2e8f0;">
                <td style="padding:6px 8px;font-weight:700;font-size:12px;">${escapeHtml(m.code)}</td>
                <td style="padding:6px 8px;font-size:12px;">${escapeHtml(m.title)}</td>
                <td style="padding:6px 8px;font-size:12px;">${isUnlocked ? 'Sbloccato' : 'Bloccato'}</td>
                <td style="padding:6px 8px;font-size:12px;">${isHwDone ? 'Compilato' : '—'}</td>
                <td style="padding:6px 8px;font-size:11px;color:#475569;">${fb?.seen ? 'Visto' : ''}${fb?.comment ? ` — "${escapeHtml(fb.comment)}"` : ''}</td>
            </tr>
        `;
    }).join('');

    const privateHtml = includePrivate ? `
        <div style="margin-top:18px;padding:12px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;">
            <h3 style="margin:0 0 8px 0;font-size:13px;font-weight:800;color:#1e293b;">Note Cliniche Riservate (Timeline)</h3>
            ${entries.map(e => `<div style="margin-bottom:6px;font-size:12px;"><strong>${escapeHtml(e.date || '')}:</strong> ${escapeHtml(e.text || '').replace(/\n/g, '<br>')}</div>`).join('')}
            ${legacyNotes ? `<div style="font-size:12px;"><strong>Nota precedente:</strong> ${escapeHtml(legacyNotes).replace(/\n/g, '<br>')}</div>` : ''}
            ${entries.length === 0 && !legacyNotes ? '<div style="font-size:12px;color:#64748b;">Nessuna nota clinica registrata.</div>' : ''}
        </div>
    ` : '';

    const printBox = document.getElementById('dossierPrintArea');
    printBox.innerHTML = `
        <div style="border-bottom:2px solid #4F6F52;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-end;">
            <div>
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#4F6F52;">Dott. Luca Canduci – Psicologo • Riepilogo Percorso</div>
                <h1 style="margin:4px 0 0 0;font-size:20px;font-weight:800;">${escapeHtml(patient.display_name || 'Paziente')}</h1>
                <div style="font-size:12px;color:#475569;">${escapeHtml(patient.email || '')} • Percorso: ${escapeHtml(trackMode)}</div>
            </div>
            <div style="font-size:11px;color:#64748b;">Stampato il ${new Date().toLocaleDateString('it-IT')}</div>
        </div>
        ${scratchNotes ? `
            <div style="margin-bottom:14px;padding:10px 12px;border:1px solid #fcd34d;border-radius:10px;background:#fffbeb;">
                <div style="font-size:11px;font-weight:800;color:#92400e;margin-bottom:4px;">APPUNTI DEL PAZIENTE PER LA SEDUTA</div>
                <div style="font-size:12px;white-space:pre-line;">${escapeHtml(scratchNotes)}</div>
            </div>
        ` : ''}
        <table style="width:100%;border-collapse:collapse;text-align:left;">
            <thead>
                <tr style="background:#f1f5f9;border-bottom:2px solid #cbd5e1;font-size:11px;text-transform:uppercase;">
                    <th style="padding:6px 8px;">Modulo</th>
                    <th style="padding:6px 8px;">Titolo</th>
                    <th style="padding:6px 8px;">Stato</th>
                    <th style="padding:6px 8px;">Homework</th>
                    <th style="padding:6px 8px;">Riscontro</th>
                </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
        </table>
        ${privateHtml}
    `;

    document.body.classList.add('printing-dossier');
    window.print();
    setTimeout(() => {
        document.body.classList.remove('printing-dossier');
    }, 300);
}

/* =========================================================================
   MODALITÀ "LAVORA IN SEDUTA E SALVA SUL PROFILO DEL PAZIENTE"
   ========================================================================= */
function openClinicalSessionWork(patientId, modId, mode, returnTab = 'dossier') {
    const patient = adminPatientsCache.find(p => p.id === patientId);
    const mod = MODULES_DB.find(m => m.id === modId);
    if (!patient || !mod) return;

    if (adminTempViewingStorageKey && adminTempViewingStorageKey !== mod.hwStorageKey) {
        try { localStorage.removeItem(adminTempViewingStorageKey); } catch (e) {}
    }
    adminTempViewingStorageKey = mod.hwStorageKey;

    activeClinicalSessionTarget = {
        active: true,
        patientId: patientId,
        patientName: patient.display_name || patient.email || 'Paziente',
        modId: modId,
        mode: mode,
        returnTab: returnTab
    };

    const existingHwRow = currentDossierSubmissionsMap[modId];
    try {
        if (existingHwRow && existingHwRow.state_data) {
            localStorage.setItem(mod.hwStorageKey, JSON.stringify(existingHwRow.state_data));
        } else {
            localStorage.removeItem(mod.hwStorageKey);
        }
    } catch (e) {}

    const url = mode === 'homework' ? mod.hwUrl : mod.modUrl;
    const label = mode === 'homework'
        ? `Homework • ${mod.code}: ${mod.title}`
        : `${mod.code}: ${mod.title}`;

    openIntegratedViewer(url, label);
}

const INTERACTIVE_MODULE_CHIP_SELECTOR = '.resonance-chip, .sensory-tag, .space-tag, .exec-tag, .kit-chip, .protocol-chip, .bridge-chip, .boundary-chip, .treasure-chip, .sleep-chip, .care-chip, .strength-chip, .factor-tag, .food-tag, .env-tag, .emotion-btn, .spoon-activity-btn';
const ACTIVE_MODULE_CHIP_CLASSES = ['selected', 'active-tag', 'active-ally', 'active-obstacle', 'active-thrive', 'active-drain', 'active-flight', 'ring-2'];
const GENERIC_CHIP_LABELS = new Set(['Mi ci rivedo', 'Voglio sperimentarlo', 'Voglio provarlo', 'Aggiungi al mio Kit']);

function getModuleChipSignature(btn, idx) {
    const oc = (btn.getAttribute('onclick') || '').trim();
    if (oc && oc.length > 26) {
        return `oc:${oc}`;
    }
    return `idx:${idx}:${btn.textContent.trim()}`;
}

function isChipCurrentlyActive(btn) {
    return ACTIVE_MODULE_CHIP_CLASSES.some(cls => btn.classList.contains(cls));
}

function captureModuleInteractiveDOMState(doc) {
    if (!doc) return null;
    const selectedChipSignatures = [];
    doc.querySelectorAll(INTERACTIVE_MODULE_CHIP_SELECTOR).forEach((btn, idx) => {
        if (isChipCurrentlyActive(btn)) {
            selectedChipSignatures.push(getModuleChipSignature(btn, idx));
        }
    });

    const inputsMap = {};
    doc.querySelectorAll('input[id], textarea[id], select[id]').forEach(el => {
        if (el.type === 'radio' || el.type === 'checkbox') {
            inputsMap[el.id] = el.checked;
        } else {
            inputsMap[el.id] = el.value;
        }
    });

    const radiosMap = {};
    doc.querySelectorAll('input[type="radio"]:checked').forEach(r => {
        if (r.name) radiosMap[r.name] = r.value;
    });

    const rangeValues = [];
    doc.querySelectorAll('input[type="range"]:not([id])').forEach(r => {
        rangeValues.push(r.value);
    });

    return {
        selectedChipSignatures,
        inputsMap,
        radiosMap,
        rangeValues,
        savedAt: new Date().toISOString()
    };
}

function isModuleStateMeaningful(modState) {
    if (!modState || typeof modState !== 'object') return false;
    if (Array.isArray(modState.selectedChipSignatures) && modState.selectedChipSignatures.length > 0) return true;
    if (Array.isArray(modState.selectedChipTexts) && modState.selectedChipTexts.length > 0) return true;
    if (modState.radiosMap && Object.keys(modState.radiosMap).length > 0) return true;
    if (modState.inputsMap) {
        const hasText = Object.entries(modState.inputsMap).some(([k, v]) => {
            if (typeof v === 'boolean') return v;
            if (typeof v === 'string' && !k.toLowerCase().includes('slider') && v.trim().length > 0) return true;
            return false;
        });
        if (hasText) return true;
    }
    return false;
}

function restoreModuleInteractiveDOMState(doc, win, savedState) {
    if (!doc || !savedState) return;
    try {
        if (Array.isArray(savedState.selectedChipSignatures) && savedState.selectedChipSignatures.length > 0) {
            const wantedSigs = new Set(savedState.selectedChipSignatures);
            doc.querySelectorAll(INTERACTIVE_MODULE_CHIP_SELECTOR).forEach((btn, idx) => {
                const sig = getModuleChipSignature(btn, idx);
                if (wantedSigs.has(sig) && !isChipCurrentlyActive(btn)) {
                    btn.click();
                }
            });
        } else if (Array.isArray(savedState.selectedChipTexts) && savedState.selectedChipTexts.length > 0) {
            // Compatibilità sicura con salvataggi precedenti (ignora etichette generiche duplicate come "Mi ci rivedo")
            const wantedTexts = new Set(savedState.selectedChipTexts.filter(t => !GENERIC_CHIP_LABELS.has(t)));
            if (wantedTexts.size > 0) {
                doc.querySelectorAll(INTERACTIVE_MODULE_CHIP_SELECTOR).forEach(btn => {
                    const txt = btn.textContent.trim();
                    if (wantedTexts.has(txt) && !isChipCurrentlyActive(btn)) {
                        btn.click();
                    }
                });
            }
        }

        if (savedState.inputsMap) {
            Object.entries(savedState.inputsMap).forEach(([id, val]) => {
                const el = doc.getElementById(id);
                if (!el) return;
                if (el.type === 'radio' || el.type === 'checkbox') {
                    el.checked = Boolean(val);
                } else {
                    el.value = val;
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                }
            });
        }

        if (savedState.radiosMap) {
            Object.entries(savedState.radiosMap).forEach(([name, val]) => {
                const r = doc.querySelector(`input[type="radio"][name="${CSS.escape(name)}"][value="${CSS.escape(val)}"]`);
                if (r) r.checked = true;
            });
        }

        if (Array.isArray(savedState.rangeValues)) {
            const ranges = doc.querySelectorAll('input[type="range"]:not([id])');
            savedState.rangeValues.forEach((v, idx) => {
                if (ranges[idx]) {
                    ranges[idx].value = v;
                    ranges[idx].dispatchEvent(new Event('input', { bubbles: true }));
                }
            });
        }
    } catch (e) {}
}

async function forceSaveCurrentViewerInSession(showToastFeedback = true) {
    const frame = document.getElementById('integratedViewerFrame');
    if (!frame || !currentViewerModId || !supabaseClient) return;

    const targetUserId = activeClinicalSessionTarget.active
        ? activeClinicalSessionTarget.patientId
        : currentCloudUser?.id;

    if (!targetUserId) return;
    const mod = MODULES_DB.find(m => m.id === currentViewerModId);
    if (!mod) return;

    try {
        let saveError = null;
        if (currentViewerMode === 'homework') {
            if (frame.contentWindow && typeof frame.contentWindow.saveData === 'function') {
                frame.contentWindow.saveData();
            }
            const raw = localStorage.getItem(mod.hwStorageKey);
            const existingRow = currentDossierSubmissionsMap[mod.id];
            const existingFb = existingRow?.state_data?._clinician_feedback || null;

            if (raw) {
                const parsed = JSON.parse(raw);
                if (existingFb) parsed._clinician_feedback = existingFb;

                if (isHomeworkDataMeaningful(parsed) || existingFb) {
                    const { data: upRow, error } = await supabaseClient
                        .from('homework_submissions')
                        .upsert({
                            user_id: targetUserId,
                            module_id: mod.id,
                            state_data: parsed,
                            updated_at: new Date().toISOString()
                        }, { onConflict: 'user_id,module_id' })
                        .select()
                        .single();
                    saveError = error;
                    if (upRow) currentDossierSubmissionsMap[mod.id] = upRow;
                } else {
                    const { error } = await supabaseClient
                        .from('homework_submissions')
                        .upsert({
                            user_id: targetUserId,
                            module_id: mod.id,
                            state_data: {},
                            updated_at: new Date().toISOString()
                        }, { onConflict: 'user_id,module_id' });
                    saveError = error;
                    if (!error) delete currentDossierSubmissionsMap[mod.id];
                }
            } else {
                const { error } = await supabaseClient
                    .from('homework_submissions')
                    .upsert({
                        user_id: targetUserId,
                        module_id: mod.id,
                        state_data: existingFb ? { _clinician_feedback: existingFb } : {},
                        updated_at: new Date().toISOString()
                    }, { onConflict: 'user_id,module_id' });
                saveError = error;
                if (!error && !existingFb) delete currentDossierSubmissionsMap[mod.id];
            }
        } else {
            const doc = frame.contentDocument || frame.contentWindow?.document;
            const domState = captureModuleInteractiveDOMState(doc);
            if (domState && isModuleStateMeaningful(domState)) {
                const { data: upModRow, error } = await supabaseClient
                    .from('homework_submissions')
                    .upsert({
                        user_id: targetUserId,
                        module_id: `mod_state_${mod.id}`,
                        state_data: domState,
                        updated_at: new Date().toISOString()
                    }, { onConflict: 'user_id,module_id' })
                    .select()
                    .single();
                saveError = error;
                if (upModRow) currentDossierSubmissionsMap[`mod_state_${mod.id}`] = upModRow;
            }
        }

        const badge = document.getElementById('viewerCloudSyncBadge');
        if (saveError) {
            console.error('Errore salvataggio Cloud in seduta:', saveError);
            if (badge) {
                badge.innerHTML = '<i class="fa-solid fa-triangle-exclamation text-rose-300"></i> Errore Cloud';
            }
            showToast('Errore salvataggio Cloud: ' + saveError.message);
            return;
        }
        if (badge) {
            badge.innerHTML = `<i class="fa-solid fa-check text-emerald-300"></i> Salvato su ${activeClinicalSessionTarget.active ? escapeHtml(activeClinicalSessionTarget.patientName) : 'Cloud'}`;
        }
        if (showToastFeedback && activeClinicalSessionTarget.active) {
            showToast(`Salvataggio completato sul profilo di ${activeClinicalSessionTarget.patientName}!`);
        }
    } catch (e) {
        console.error('Errore salvataggio in seduta:', e);
        showToast('Errore salvataggio in seduta: ' + (e?.message || String(e)));
    }
}

function openPatientInUnlocksTab(patientId) {
    switchStudioTab('unlocks');
    const select = document.getElementById('adminCloudPatientSelect');
    if (select) {
        select.value = patientId;
        onSelectCloudPatient(patientId);
    }
}

function openPatientInHomeworksTab(patientId) {
    switchStudioTab('homeworks');
    const select = document.getElementById('homeworkInspectorPatientSelect');
    if (select) {
        select.value = patientId;
        inspectPatientHomeworks(patientId);
    }
}

async function approveCloudPatient(patientId, approveFlag) {
    if (!supabaseClient) return;
    const { error } = await supabaseClient
        .from('profiles')
        .update({ is_approved: approveFlag })
        .eq('id', patientId);

    if (error) {
        showToast('Errore nell\'aggiornamento: ' + error.message);
        return;
    }
    showToast(approveFlag ? 'Paziente approvato con successo!' : 'Accesso paziente sospeso.');
    await loadAdminPatientsList();
}

function onSelectCloudPatient(patientId) {
    selectedCloudPatientId = patientId;
    if (!patientId) return;
    const patient = adminPatientsCache.find(p => p.id === patientId);
    if (!patient) return;

    adminSelectedPatientName = patient.display_name || '';
    document.getElementById('adminPatientNameInput').value = adminSelectedPatientName;
    const rawMods = Array.isArray(patient.unlocked_modules) && patient.unlocked_modules.length > 0
        ? [...patient.unlocked_modules]
        : ['1'];
    const trackMarker = rawMods.find(m => typeof m === 'string' && m.startsWith('__track:'));
    currentAdminTrackMode = trackMarker ? trackMarker.replace('__track:', '') : 'full';
    adminSelectedUnlockedIds = rawMods.filter(m => typeof m === 'string' && !m.startsWith('__'));
    if (adminSelectedUnlockedIds.length === 0) adminSelectedUnlockedIds = ['1'];

    updateAdminTrackModeButtonsUI();
    renderAdminConfigPanel();
}

function setAdminPatientTrackMode(mode) {
    currentAdminTrackMode = mode;
    updateAdminTrackModeButtonsUI();
    updateMagicLinkPreview();
}

function updateAdminTrackModeButtonsUI() {
    ['full', 'adhd_only', 'audhd_2a', 'audhd_2b', 'unlocked_only'].forEach(m => {
        const btn = document.getElementById(`trackModeBtn-${m}`);
        if (!btn) return;
        if (m === currentAdminTrackMode) {
            btn.className = 'px-3 py-2 rounded-xl text-xs font-extrabold bg-[#4F6F52] text-white border border-[#739072] transition-all';
        } else {
            btn.className = 'px-3 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-300 border border-slate-700 hover:text-white transition-all';
        }
    });
}

async function saveUnlocksToCloudPatient() {
    if (!supabaseClient) return;
    if (!selectedCloudPatientId) {
        showToast('Seleziona prima un paziente dal menu a tendina al punto 1!');
        return;
    }

    const nameVal = document.getElementById('adminPatientNameInput').value.trim();
    const cleanModules = adminSelectedUnlockedIds.filter(m => typeof m === 'string' && !m.startsWith('__'));
    const modulesWithTrackMeta = [...cleanModules, `__track:${currentAdminTrackMode}`];

    const updates = { unlocked_modules: modulesWithTrackMeta };
    if (nameVal) updates.display_name = nameVal;

    const { error } = await supabaseClient
        .from('profiles')
        .update(updates)
        .eq('id', selectedCloudPatientId);

    if (error) {
        showToast('Errore salvataggio Cloud: ' + error.message);
        return;
    }

    showToast('Moduli sbloccati nel Cloud per il paziente selezionato!');
    await loadAdminPatientsList();
}

async function inspectPatientHomeworks(patientId) {
    const container = document.getElementById('patientHomeworksListContainer');
    if (!patientId || !supabaseClient) {
        container.innerHTML = `<div class="col-span-full text-center py-8 text-xs text-slate-400 italic">Seleziona un paziente dal menu in alto per visualizzare le schede compilate.</div>`;
        return;
    }

    container.innerHTML = `<div class="col-span-full text-center py-8 text-xs text-slate-400"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Caricamento homework da Supabase...</div>`;

    const { data: subs, error } = await supabaseClient
        .from('homework_submissions')
        .select('*')
        .eq('user_id', patientId)
        .order('updated_at', { ascending: false });

    if (error) {
        container.innerHTML = `<div class="col-span-full text-center py-8 text-xs text-rose-400">Errore nel caricamento: ${escapeHtml(error.message)}</div>`;
        return;
    }

    if (!subs || subs.length === 0) {
        container.innerHTML = `<div class="col-span-full text-center py-8 text-xs text-slate-400 italic">Questo paziente non ha ancora salvato homework o appunti nel Cloud. Se il paziente ha appena compilato una scheda e non la vedi, clicca ↻ o verifica le policy RLS admin su Supabase.</div>`;
        return;
    }

    const scratchpadSub = subs.find(s => s.module_id === 'session_notes' && (s.state_data?.notes || '').trim().length > 0);
    const regularSubs = subs.filter(s => MODULES_DB.some(m => m.id === s.module_id) && (isHomeworkDataMeaningful(s.state_data) || s.state_data?._clinician_feedback));

    let html = '';

    if (scratchpadSub && scratchpadSub.state_data?.notes) {
        const updatedNoteDate = scratchpadSub.updated_at
            ? new Date(scratchpadSub.updated_at).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
            : '';
        html += `
            <div class="col-span-full bg-amber-950/40 border-2 border-amber-500/50 rounded-2xl p-4 sm:p-5 space-y-2">
                <div class="flex items-center justify-between">
                    <span class="px-2.5 py-0.5 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-extrabold uppercase flex items-center gap-1.5">
                        <i class="fa-solid fa-note-sticky"></i> Appunti del Paziente per la Prossima Seduta
                    </span>
                    <span class="text-[11px] text-amber-200/80">${escapeHtml(updatedNoteDate)}</span>
                </div>
                <p class="text-xs sm:text-sm text-amber-50 whitespace-pre-line leading-relaxed bg-slate-950/60 p-3.5 rounded-xl border border-amber-500/20">${escapeHtml(scratchpadSub.state_data.notes)}</p>
            </div>
        `;
    }

    html += regularSubs.map(sub => {
        const mod = MODULES_DB.find(m => m.id === sub.module_id);
        if (!mod) return '';
        const updatedStr = sub.updated_at ? new Date(sub.updated_at).toLocaleString('it-IT', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        }) : '';
        const existingFeedback = sub.state_data?._clinician_feedback || { seen: false, comment: '' };

        return `
            <div class="bg-slate-800/90 border border-slate-700 rounded-2xl p-4 flex flex-col justify-between gap-3">
                <div class="space-y-2">
                    <div class="flex items-center justify-between">
                        <span class="px-2.5 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-[11px] font-bold">
                            🟢 Homework ${mod.code}
                        </span>
                        <span class="text-[11px] text-slate-400">${escapeHtml(updatedStr)}</span>
                    </div>
                    <h4 class="font-bold text-white text-sm leading-snug">${escapeHtml(mod.title)}</h4>

                    <div class="pt-2 border-t border-slate-700/80 space-y-2">
                        <div class="flex items-center justify-between">
                            <label class="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 cursor-pointer">
                                <input type="checkbox" id="fbSeen_${sub.module_id}" ${existingFeedback.seen ? 'checked' : ''} class="rounded accent-amber-400">
                                <span>Segna come "✅ Visto dal Dott. Canduci"</span>
                            </label>
                        </div>
                        <div class="flex gap-1.5">
                            <input type="text" id="fbComment_${sub.module_id}" value="${escapeHtml(existingFeedback.comment || '')}" placeholder="Breve riscontro per il paziente (opzionale)..." class="flex-1 rounded-xl bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none">
                            <button type="button" onclick="saveClinicianHomeworkFeedback('${patientId}', '${sub.module_id}')" class="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs shrink-0" title="Invia riscontro sulla card del paziente">
                                Invia
                            </button>
                        </div>
                    </div>
                </div>

                <button type="button" onclick="openPatientHomeworkInViewer('${patientId}', '${sub.module_id}')" class="w-full py-2.5 px-3 rounded-xl bg-[#4F6F52] hover:bg-[#3A533D] text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all">
                    <i class="fa-solid fa-eye"></i> Apri e Lavora sull'Homework
                </button>
            </div>
        `;
    }).join('');

    container.innerHTML = html || `<div class="col-span-full text-center py-8 text-xs text-slate-400 italic">Nessun homework compilato ancora.</div>`;
}

async function saveClinicianHomeworkFeedback(patientId, modId) {
    if (!supabaseClient) return;
    const seenChecked = document.getElementById(`fbSeen_${modId}`)?.checked || false;
    const commentVal = (document.getElementById(`fbComment_${modId}`)?.value || '').trim();

    const { data: sub, error: fetchErr } = await supabaseClient
        .from('homework_submissions')
        .select('*')
        .eq('user_id', patientId)
        .eq('module_id', modId)
        .single();

    if (fetchErr || !sub) {
        showToast('Errore nel recupero dell\'homework.');
        return;
    }

    const updatedData = Object.assign({}, sub.state_data || {}, {
        _clinician_feedback: {
            seen: seenChecked || Boolean(commentVal),
            comment: commentVal,
            updatedAt: new Date().toISOString()
        }
    });

    const { error: upErr } = await supabaseClient
        .from('homework_submissions')
        .update({ state_data: updatedData })
        .eq('user_id', patientId)
        .eq('module_id', modId);

    if (upErr) {
        showToast('Errore nel salvataggio del riscontro: ' + upErr.message);
        return;
    }

    showToast('Riscontro clinico inviato! Il paziente lo vedrà direttamente sulla sua card.');
}

async function openPatientHomeworkInViewer(patientId, modId) {
    if (!supabaseClient) return;
    const mod = MODULES_DB.find(m => m.id === modId);
    if (!mod) return;

    const { data: subs } = await supabaseClient
        .from('homework_submissions')
        .select('*')
        .eq('user_id', patientId)
        .in('module_id', [modId, `mod_state_${modId}`]);

    currentDossierSubmissionsMap = {};
    (subs || []).forEach(s => {
        currentDossierSubmissionsMap[s.module_id] = s;
    });

    openClinicalSessionWork(patientId, modId, 'homework', 'homeworks');
}

function copyPatientRegistrationInvite() {
    const msg = `Ciao! Per accedere al tuo percorso digitale "ADHD e AuDHD" (Dott. Luca Canduci), apri questo link:\n${OFFICIAL_PORTAL_URL}\n\n1. Clicca su "Nuovo Paziente (Registrati)" e inserisci Nome, Email e una Password.\n2. Per installarlo come App a tutto schermo sul telefono, tocca "Installa App" (o "Aggiungi a schermata Home" su iPhone).\n3. Appena ti sarai registrato/a, abiliterò il tuo profilo!`;
    copyTextToClipboard(msg, 'Invito WhatsApp per nuovo paziente copiato negli appunti!');
}

function renderAdminConfigPanel() {
    const grid = document.getElementById('adminModuleTogglesGrid');
    const codesGrid = document.getElementById('secretCodesReferenceGrid');
    if (!grid) return;

    grid.innerHTML = MODULES_DB.map(m => {
        const isUnl = adminSelectedUnlockedIds.includes(m.id);
        const isAdhdCore = ADHD_CORE_IDS.includes(m.id);
        return `
            <button type="button" onclick="adminToggleSingleModule('${m.id}')" class="admin-Switch-pill ${isUnl ? 'unlocked' : 'bg-slate-800 border-slate-700 text-slate-300'} p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between">
                <div class="flex items-center justify-between w-full">
                    <span class="text-xs font-extrabold uppercase">${m.code}</span>
                    <i class="fa-solid ${isUnl ? 'fa-check-circle text-emerald-700' : 'fa-lock text-slate-500'} text-xs"></i>
                </div>
                <div class="flex items-center justify-between gap-1 mt-1">
                    <span class="text-[10px] truncate opacity-85">${escapeHtml(m.title)}</span>
                    ${isAdhdCore ? `<span class="shrink-0 px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[8px] font-extrabold">ADHD</span>` : ''}
                </div>
            </button>
        `;
    }).join('');

    if (codesGrid) {
        codesGrid.innerHTML = MODULES_DB.map(m => `
            <div class="p-2 rounded-lg bg-slate-900 border border-slate-800 flex flex-col">
                <span class="text-[10px] text-slate-400 font-bold">${m.code}</span>
                <span class="font-mono font-extrabold text-amber-300">${m.unlockCode}</span>
            </div>
        `).join('');
    }

    updateMagicLinkPreview();
}

function adminToggleSingleModule(modId) {
    const idx = adminSelectedUnlockedIds.indexOf(modId);
    if (idx > -1) {
        if (adminSelectedUnlockedIds.length === 1) {
            showToast('Almeno un modulo deve rimanere attivo.');
            return;
        }
        adminSelectedUnlockedIds.splice(idx, 1);
    } else {
        adminSelectedUnlockedIds.push(modId);
    }
    renderAdminConfigPanel();
}

function adminPresetUnlock(presetType) {
    if (presetType === 'adhd_base') {
        adminSelectedUnlockedIds = ['1', '4', '5', '6'];
        currentAdminTrackMode = 'adhd_only';
    } else if (presetType === 'adhd_full') {
        adminSelectedUnlockedIds = [...ADHD_CORE_IDS];
        currentAdminTrackMode = 'adhd_only';
    } else if (presetType === 'adhd_plus') {
        adminSelectedUnlockedIds = [...ADHD_PLUS_IDS];
        currentAdminTrackMode = 'adhd_only';
    } else if (presetType === 'area1_2a') {
        adminSelectedUnlockedIds = ['1', '2a', '3', '4'];
        currentAdminTrackMode = 'audhd_2a';
    } else if (presetType === 'area1_2b') {
        adminSelectedUnlockedIds = ['1', '2b', '3', '4'];
        currentAdminTrackMode = 'audhd_2b';
    } else if (presetType === 'all') {
        adminSelectedUnlockedIds = MODULES_DB.map(m => m.id);
        currentAdminTrackMode = 'full';
    } else if (presetType === 'reset') {
        adminSelectedUnlockedIds = ['1'];
    }
    updateAdminTrackModeButtonsUI();
    renderAdminConfigPanel();
}

function updateMagicLinkPreview() {
    const nameInput = document.getElementById('adminPatientNameInput');
    const nameVal = nameInput ? nameInput.value.trim() : '';
    adminSelectedPatientName = nameVal;

    const cleanIds = adminSelectedUnlockedIds.filter(m => typeof m === 'string' && !m.startsWith('__'));
    const params = new URLSearchParams();
    params.set('sblocca', cleanIds.join(','));
    if (nameVal) params.set('nome', nameVal);
    if (currentAdminTrackMode && currentAdminTrackMode !== 'full') {
        params.set('percorso', currentAdminTrackMode);
    }

    const fullLink = `${OFFICIAL_PORTAL_URL}?${params.toString()}`;
    const out = document.getElementById('magicLinkOutput');
    if (out) out.value = fullLink;
}

function copyMagicLinkToClipboard() {
    updateMagicLinkPreview();
    const link = document.getElementById('magicLinkOutput').value;
    copyTextToClipboard(link, 'Link Magico copiato negli appunti!');
}

function copyWhatsAppMessage() {
    updateMagicLinkPreview();
    const link = document.getElementById('magicLinkOutput').value;
    const name = adminSelectedPatientName ? ` ${adminSelectedPatientName}` : '';
    const unlockedNames = MODULES_DB
        .filter(m => adminSelectedUnlockedIds.includes(m.id))
        .map(m => `• ${m.code}: ${m.title}`)
        .join('\n');

    const message = `Ciao${name}! 🌿\nEcco il tuo link personale per accedere al percorso interattivo (Dott. Luca Canduci):\n${link}\n\nModuli attivi per te:\n${unlockedNames}\n\nBuona esplorazione!`;
    copyTextToClipboard(message, 'Messaggio pronto per WhatsApp copiato!');
}
