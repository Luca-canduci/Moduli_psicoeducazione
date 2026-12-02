/* =========================================================================
   CONNESSIONE SUPABASE E SEPARAZIONE AUTOMATICA DEGLI AMBIENTI
   (Senza Navigator Lock Deadlock in Supabase JS v2)
   ========================================================================= */
function ensureSupabaseClient() {
    if (supabaseClient) return supabaseClient;
    if (typeof window.supabase === 'undefined') return null;
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
            experimental: { passkey: true },
            // Evita il deadlock di Navigator LockManager quando le query al DB partono subito dopo signInWithPassword
            lock: async (_name, _acquireTimeout, fn) => await fn()
        }
    });
    return supabaseClient;
}

async function initSupabaseConnection() {
    try {
        if (!ensureSupabaseClient()) {
            openCloudAuthModal(true);
            return;
        }

        const { data: { session } } = await supabaseClient.auth.getSession();
        if (isPasswordRecoveryFlow) {
            closeCloudAuthModal();
            openPasswordUpdateModal();
        } else if (session && session.user) {
            await handleAuthenticatedUser(session.user);
        } else {
            openCloudAuthModal(true);
        }

        // IMPORTANTE: callback sincrono (con setTimeout 0) per non bloccare mai signInWithPassword in Supabase JS v2
        supabaseClient.auth.onAuthStateChange((event, session) => {
            if (event === 'PASSWORD_RECOVERY') {
                isPasswordRecoveryFlow = true;
                closeCloudAuthModal();
                openPasswordUpdateModal();
                return;
            }
            if (event === 'SIGNED_IN' && session?.user) {
                if (isPasswordRecoveryFlow) {
                    closeCloudAuthModal();
                    openPasswordUpdateModal();
                    return;
                }
                if (session.user.id !== lastAuthenticatedUserId) {
                    setTimeout(() => {
                        handleAuthenticatedUser(session.user);
                    }, 0);
                }
            } else if (event === 'SIGNED_OUT') {
                stopAdminRealtimeSubscription();
                currentCloudUser = null;
                currentCloudProfile = null;
                lastAuthenticatedUserId = null;
                isScreenSharePreview = false;
                clearLocalUserData();
                resetViewToLoggedOut();
            }
        });
    } catch (err) {
        console.error('Errore connessione Supabase:', err);
        openCloudAuthModal(true);
    }
}

function clearLocalUserData() {
    try {
        MODULES_DB.forEach(m => localStorage.removeItem(m.hwStorageKey));
        localStorage.removeItem('audhd_session_scratchpad_v1');
        if (adminTempViewingStorageKey) {
            localStorage.removeItem(adminTempViewingStorageKey);
            adminTempViewingStorageKey = null;
        }
        patientModuleStatesMap = {};
        currentDossierSubmissionsMap = {};
        const preserveSoftLight = Boolean(portalState.softLightMode);
        const preserveLargeText = Boolean(portalState.largeTextMode);
        const preserveReduceMotion = Boolean(portalState.reduceMotionMode);
        portalState = {
            unlockedIds: ['1'],
            patientName: '',
            onlyUnlockedFilter: false,
            activeArea: 'all',
            seenUnlockedIds: ['1'],
            lastOpenedModId: null,
            completedHwIds: [],
            clinicianFeedbackMap: {},
            softLightMode: preserveSoftLight,
            largeTextMode: preserveLargeText,
            reduceMotionMode: preserveReduceMotion,
            lastStepMap: {},
            trackMode: 'full',
            gentleReminders: {
                enabled: false,
                dayOfWeek: '3',
                time: '18:30',
                tone: '5min',
                dismissedDate: ''
            }
        };
        localStorage.removeItem(PORTAL_STORAGE_KEY);
        savePortalState();
    } catch (e) {}
}

async function handleAuthenticatedUser(user) {
    if (!user || isAuthProcessing) return;
    isAuthProcessing = true;

    try {
        const savedOwnerId = localStorage.getItem('audhd_portal_last_user_id');
        if (savedOwnerId && savedOwnerId !== user.id) {
            clearLocalUserData();
        }
        localStorage.setItem('audhd_portal_last_user_id', user.id);

        currentCloudUser = user;
        lastAuthenticatedUserId = user.id;

        let { data: profile, error } = await supabaseClient
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();

        const metaName = (user.user_metadata?.display_name || user.user_metadata?.full_name || '').trim();

        if (!error && !profile) {
            const fallbackName = metaName || (user.email ? user.email.split('@')[0] : 'Partecipante');
            const { data: inserted } = await supabaseClient
                .from('profiles')
                .upsert({
                    id: user.id,
                    email: user.email,
                    display_name: fallbackName
                })
                .select()
                .maybeSingle();
            profile = inserted;
        } else if (error) {
            console.error('Errore lettura profilo Supabase:', error);
            lastAuthenticatedUserId = null;
            openCloudAuthModal(true);
            showAuthFeedback('Errore nel caricamento del profilo dal Cloud: ' + error.message, true);
            return;
        } else if ((!profile.display_name || !profile.display_name.trim()) && metaName) {
            const { data: patched } = await supabaseClient
                .from('profiles')
                .update({ display_name: metaName })
                .eq('id', user.id)
                .select()
                .maybeSingle();
            if (patched) profile = patched;
        }

        currentCloudProfile = profile;
        closeCloudAuthModal();

        // 1. Se è un nuovo paziente non ancora approvato -> Sala d'Attesa
        if (profile && !profile.is_approved && profile.role !== 'admin') {
            // Sincronizza comunque eventuali parametri del Link Magico sul profilo in attesa
            await syncPendingMagicParamsToCloudProfile(profile);
            document.getElementById('waitingUserName').textContent = profile.display_name || 'Partecipante';
            document.getElementById('waitingUserEmail').textContent = profile.email || user.email;
            document.getElementById('waitingRoomOverlay').classList.remove('hidden');
            return;
        }

        document.getElementById('waitingRoomOverlay').classList.add('hidden');

        // 2. SE È IL CLINICO (role === 'admin') -> APRE LO STUDIO CLINICO SEPARATO
        if (profile && profile.role === 'admin') {
            isScreenSharePreview = false;
            document.getElementById('patientPortalBody').classList.add('hidden');
            document.getElementById('clinicianStudioView').classList.remove('hidden');
            await loadAdminPatientsList();
            startAdminRealtimeSubscription();
            return;
        }

        // 3. SE È UN PAZIENTE APPROVATO -> MOSTRA SOLO L'AMBIENTE PAZIENTE
        document.getElementById('clinicianStudioView').classList.add('hidden');
        document.getElementById('patientPortalBody').classList.remove('hidden');

        if (profile) {
            profile = await syncPendingMagicParamsToCloudProfile(profile);
            currentCloudProfile = profile;

            portalState.patientName = profile.display_name || '';
            const rawMods = Array.isArray(profile.unlocked_modules) && profile.unlocked_modules.length > 0
                ? profile.unlocked_modules
                : ['1'];
            const trackMarker = rawMods.find(m => typeof m === 'string' && m.startsWith('__track:'));
            portalState.trackMode = trackMarker ? trackMarker.replace('__track:', '') : 'full';
            portalState.unlockedIds = rawMods.filter(m => typeof m === 'string' && !m.startsWith('__'));
            if (portalState.unlockedIds.length === 0) portalState.unlockedIds = ['1'];

            savePortalState();
            renderDirectory();
        }

        const pill = document.getElementById('loggedUserPill');
        pill.classList.remove('hidden');
        pill.classList.add('flex');
        const btnPasskeys = document.getElementById('btnPatientPasskeys');
        if (btnPasskeys) {
            btnPasskeys.classList.remove('hidden');
            btnPasskeys.classList.add('flex');
        }
        const btnPrivacyData = document.getElementById('btnOpenMyPrivacyData');
        if (btnPrivacyData) {
            btnPrivacyData.classList.remove('hidden');
            btnPrivacyData.classList.add('inline-flex');
        }
        if (profile && !profile.privacy_accepted_at && user.user_metadata?.privacy_accepted_at) {
            supabaseClient.from('profiles').update({
                privacy_accepted_at: user.user_metadata.privacy_accepted_at,
                privacy_version: user.user_metadata.privacy_version || PRIVACY_POLICY_VERSION
            }).eq('id', user.id).then(() => {});
        }
        document.getElementById('loggedUserNameLabel').textContent = profile?.display_name || user.email;
        document.getElementById('btnOpenCloudAuth').classList.add('hidden');

        await pullCloudHomeworksToLocal();
        checkAndDisplayNewModuleNotification();
    } finally {
        isAuthProcessing = false;
    }
}

async function syncPendingMagicParamsToCloudProfile(profile) {
    if (!profile || profile.role === 'admin' || !supabaseClient) return profile;
    let pending = null;
    try {
        const rawPending = localStorage.getItem(PENDING_MAGIC_STORAGE_KEY);
        if (rawPending) pending = JSON.parse(rawPending);
    } catch (e) {}

    if (!pending) return profile;

    try {
        const rawMods = Array.isArray(profile.unlocked_modules) && profile.unlocked_modules.length > 0
            ? profile.unlocked_modules
            : ['1'];
        const existingTrackMarker = rawMods.find(m => typeof m === 'string' && m.startsWith('__track:'));
        const existingTrack = existingTrackMarker ? existingTrackMarker.replace('__track:', '') : 'full';
        const cleanExisting = rawMods.filter(m => typeof m === 'string' && !m.startsWith('__'));

        const mergedSet = new Set(cleanExisting.length ? cleanExisting : ['1']);
        (pending.unlockedIds || []).forEach(id => {
            if (MODULES_DB.some(m => m.id === id)) mergedSet.add(id);
        });

        const finalTrack = pending.trackMode || existingTrack || 'full';
        const updatedModules = [...Array.from(mergedSet), `__track:${finalTrack}`];
        const updates = { unlocked_modules: updatedModules };

        if (pending.patientName && (!profile.display_name || !profile.display_name.trim())) {
            updates.display_name = pending.patientName;
        }

        const { data: updatedProfile, error } = await supabaseClient
            .from('profiles')
            .update(updates)
            .eq('id', profile.id)
            .select()
            .single();

        localStorage.removeItem(PENDING_MAGIC_STORAGE_KEY);
        if (!error && updatedProfile) {
            return updatedProfile;
        }
    } catch (e) {}
    return profile;
}

let adminRealtimeChannel = null;
let adminRealtimeDebounceTimer = null;

function startAdminRealtimeSubscription() {
    if (!supabaseClient || currentCloudProfile?.role !== 'admin') return;
    if (adminRealtimeChannel) return;

    try {
        adminRealtimeChannel = supabaseClient
            .channel('admin-studio-realtime')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'homework_submissions' }, (payload) => {
                const row = payload?.new || payload?.old || {};
                if (row.user_id === currentCloudUser?.id && String(row.module_id || '').startsWith('clinician_notes_')) {
                    return;
                }
                clearTimeout(adminRealtimeDebounceTimer);
                adminRealtimeDebounceTimer = setTimeout(async () => {
                    if (typeof refreshActiveAdminStudioView === 'function') {
                        await refreshActiveAdminStudioView();
                    }
                    const pill = document.getElementById('adminCloudStatusPill');
                    if (pill) {
                        pill.textContent = '● Realtime Attivo';
                        pill.className = 'text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30';
                    }
                    showToast('🔔 Aggiornamento dal Cloud ricevuto in tempo reale');
                }, 700);
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
                clearTimeout(adminRealtimeDebounceTimer);
                adminRealtimeDebounceTimer = setTimeout(async () => {
                    if (typeof refreshActiveAdminStudioView === 'function') {
                        await refreshActiveAdminStudioView();
                    }
                }, 700);
            })
            .subscribe((status) => {
                const pill = document.getElementById('adminCloudStatusPill');
                if (pill && status === 'SUBSCRIBED') {
                    pill.textContent = '● Realtime Attivo';
                    pill.className = 'text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30';
                }
            });
    } catch (err) {
        console.error('Errore sottoscrizione Realtime Admin:', err);
    }
}

function stopAdminRealtimeSubscription() {
    clearTimeout(adminRealtimeDebounceTimer);
    adminRealtimeDebounceTimer = null;
    if (adminRealtimeChannel && supabaseClient) {
        try {
            supabaseClient.removeChannel(adminRealtimeChannel);
        } catch (e) {}
    }
    adminRealtimeChannel = null;
}

function resetViewToLoggedOut() {
    document.getElementById('clinicianStudioView').classList.add('hidden');
    document.getElementById('clinicianScreenShareBanner').classList.add('hidden');
    document.getElementById('patientPortalBody').classList.remove('hidden');
    document.getElementById('loggedUserPill').classList.add('hidden');
    document.getElementById('loggedUserPill').classList.remove('flex');
    const btnPasskeys = document.getElementById('btnPatientPasskeys');
    if (btnPasskeys) {
        btnPasskeys.classList.add('hidden');
        btnPasskeys.classList.remove('flex');
    }
    const btnPrivacyData = document.getElementById('btnOpenMyPrivacyData');
    if (btnPrivacyData) {
        btnPrivacyData.classList.add('hidden');
        btnPrivacyData.classList.remove('inline-flex');
    }
    document.getElementById('btnOpenCloudAuth').classList.remove('hidden');
    document.getElementById('waitingRoomOverlay').classList.add('hidden');
    openCloudAuthModal(true);
}

/* =========================================================================
   AUTENTICAZIONE LOGIN / REGISTRAZIONE / RECUPERO PASSWORD & SYNC HOMEWORK
   ========================================================================= */
function openCloudAuthModal(lockModal = false) {
    document.getElementById('cloudAuthModal').classList.remove('hidden');
    document.getElementById('closeAuthModalBtn').classList.toggle('hidden', lockModal);
    const passkeySec = document.getElementById('passkeyLoginSection');
    if (passkeySec) {
        const webauthnOk = Boolean(window.PublicKeyCredential);
        passkeySec.classList.toggle('hidden', !webauthnOk);
    }
}

function closeCloudAuthModal() {
    document.getElementById('cloudAuthModal').classList.add('hidden');
}

function openPasswordUpdateModal() {
    document.getElementById('passwordUpdateFeedback').classList.add('hidden');
    document.getElementById('newPasswordInput').value = '';
    document.getElementById('confirmNewPasswordInput').value = '';
    document.getElementById('passwordUpdateModal').classList.remove('hidden');
}

function closePasswordUpdateModal() {
    isPasswordRecoveryFlow = false;
    document.getElementById('passwordUpdateModal').classList.add('hidden');
    if (currentCloudUser) {
        handleAuthenticatedUser(currentCloudUser);
    } else if (supabaseClient) {
        supabaseClient.auth.getSession().then(({ data: { session } }) => {
            if (session?.user) handleAuthenticatedUser(session.user);
            else openCloudAuthModal(true);
        });
    }
}

async function handlePasswordUpdateSubmit(e) {
    e.preventDefault();
    if (!supabaseClient) return;
    const p1 = document.getElementById('newPasswordInput').value;
    const p2 = document.getElementById('confirmNewPasswordInput').value;
    const fb = document.getElementById('passwordUpdateFeedback');

    if (p1 !== p2) {
        fb.textContent = 'Le due password non coincidono. Riprova.';
        fb.className = 'p-3 rounded-xl text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200';
        fb.classList.remove('hidden');
        return;
    }

    const btn = document.getElementById('btnSubmitNewPassword');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Aggiornamento...';

    const { data, error } = await supabaseClient.auth.updateUser({ password: p1 });
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> Salva Nuova Password';

    if (error) {
        fb.textContent = 'Errore aggiornamento password: ' + error.message;
        fb.className = 'p-3 rounded-xl text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200';
        fb.classList.remove('hidden');
        return;
    }

    isPasswordRecoveryFlow = false;
    if (window.history && window.history.replaceState) {
        const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
        window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
    }
    document.getElementById('passwordUpdateModal').classList.add('hidden');
    showToast('Nuova password salvata con successo!');
    if (data?.user) {
        lastAuthenticatedUserId = null;
        await handleAuthenticatedUser(data.user);
    }
}

function switchAuthTab(tab) {
    const isLogin = tab === 'login';
    document.getElementById('cloudLoginForm').classList.toggle('hidden', !isLogin);
    document.getElementById('cloudSignupForm').classList.toggle('hidden', isLogin);

    document.getElementById('tabBtnLogin').className = isLogin
        ? 'py-2.5 rounded-xl text-xs font-extrabold bg-white text-slate-900 shadow-sm transition-all'
        : 'py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 transition-all';
    document.getElementById('tabBtnSignup').className = !isLogin
        ? 'py-2.5 rounded-xl text-xs font-extrabold bg-white text-slate-900 shadow-sm transition-all'
        : 'py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 transition-all';

    document.getElementById('authFeedbackBox').classList.add('hidden');
}

function showAuthFeedback(msg, isError = true) {
    const box = document.getElementById('authFeedbackBox');
    box.textContent = msg;
    box.className = `p-3 rounded-xl text-xs font-semibold ${isError ? 'bg-rose-50 text-rose-800 border border-rose-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`;
    box.classList.remove('hidden');
}

function togglePasswordVisibility(inputId, btnEl) {
    const inp = document.getElementById(inputId);
    if (!inp) return;
    const isPwd = inp.type === 'password';
    inp.type = isPwd ? 'text' : 'password';
    const icon = btnEl?.querySelector('i');
    if (icon) {
        icon.className = isPwd ? 'fa-solid fa-eye-slash text-xs text-[#4F6F52]' : 'fa-solid fa-eye text-xs';
    }
}

function enterSandboxOfflineDemo(roleMode) {
    if (!IS_SANDBOX_ENV) return;
    closeCloudAuthModal();
    document.getElementById('waitingRoomOverlay').classList.add('hidden');
    if (roleMode === 'admin') {
        currentCloudProfile = { id: 'sandbox-admin', role: 'admin', display_name: 'Dott. Luca Canduci (Demo)' };
        const statusPill = document.getElementById('adminCloudStatusPill');
        if (statusPill) {
            statusPill.textContent = '🧪 Modalità Demo Locale';
            statusPill.className = 'text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30';
        }
        adminPatientsCache = [
            {
                id: 'demo-pz-1',
                display_name: 'Marco R. (Paziente Demo)',
                email: 'marco.demo@esempio.it',
                role: 'patient',
                is_approved: true,
                unlocked_modules: ['1', '4', '5', '6', '__track:adhd_only'],
                _subs: []
            },
            {
                id: 'demo-pz-2',
                display_name: 'Elena B. (Paziente Demo)',
                email: 'elena.demo@esempio.it',
                role: 'patient',
                is_approved: true,
                unlocked_modules: ['1', '2a', '3', '4', '7', '__track:audhd_2a'],
                _subs: []
            }
        ];
        document.getElementById('patientPortalBody').classList.add('hidden');
        document.getElementById('clinicianStudioView').classList.remove('hidden');
        renderAdminPatientsTable();
        populatePatientSelectDropdowns();
        showToast('Studio Clinico aperto in modalità Demo Locale!');
    } else {
        currentCloudProfile = { id: 'sandbox-patient', role: 'patient', is_approved: true, display_name: 'Paziente Prova' };
        document.getElementById('clinicianStudioView').classList.add('hidden');
        document.getElementById('patientPortalBody').classList.remove('hidden');
        portalState.unlockedIds = MODULES_DB.map(m => m.id);
        portalState.trackMode = 'full';
        portalState.patientName = 'Paziente Prova (Demo)';
        const pill = document.getElementById('loggedUserPill');
        pill.classList.remove('hidden');
        pill.classList.add('flex');
        document.getElementById('loggedUserNameLabel').textContent = 'Demo Paziente';
        document.getElementById('btnOpenCloudAuth').classList.add('hidden');
        renderDirectory();
        showToast('Vista Paziente Demo aperta con tutti i 16 moduli sbloccati!');
    }
}

/* =========================================================================
   ACCESSO BIOMETRICO & PASSKEY (WebAuthn nativo Supabase Auth)
   ========================================================================= */
function translatePasskeyError(err) {
    const code = String(err?.code || err?.error_code || '');
    const msg = String(err?.message || err || '');
    if (code === 'passkey_disabled' || /passkey.*disabled/i.test(msg)) {
        return 'Accesso Passkey/Biometrico non ancora abilitato su Supabase (Authentication → Passkeys).';
    }
    if (code === 'webauthn_credential_not_found' || /credential not found/i.test(msg)) {
        return 'Nessuna Passkey trovata per questo dominio. Accedi prima con email e password, poi clicca su "Passkey" in alto per registrare il dispositivo.';
    }
    if (code === 'webauthn_credential_exists' || /already registered/i.test(msg)) {
        return 'Questo dispositivo/biometria è già registrato su questo account.';
    }
    if (code === 'too_many_passkeys') {
        return 'Hai raggiunto il numero massimo di Passkey consentite su questo account.';
    }
    if (/NotAllowedError|abort|cancel|ceremony/i.test(msg) || /NotAllowedError/i.test(String(err?.name || ''))) {
        return 'Verifica biometrica annullata o scaduta. Riprova quando sei pronto.';
    }
    return msg || 'Operazione Passkey non riuscita.';
}

async function handlePasskeyLogin() {
    if (!ensureSupabaseClient()) {
        showAuthFeedback('Impossibile connettersi a Supabase. Verifica la connessione internet.', true);
        return;
    }
    if (!window.PublicKeyCredential) {
        showAuthFeedback('Questo browser o dispositivo non supporta Passkey / accesso biometrico.', true);
        return;
    }
    if (typeof supabaseClient.auth.signInWithPasskey !== 'function') {
        showAuthFeedback('Versione libreria Supabase non ancora aggiornata per le Passkey.', true);
        return;
    }

    const btn = document.getElementById('btnPasskeyLogin');
    document.getElementById('authFeedbackBox').classList.add('hidden');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-emerald-300"></i> <span>Verifica biometrica in corso...</span>';

    try {
        const { data, error } = await supabaseClient.auth.signInWithPasskey();
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-fingerprint text-emerald-300 text-base"></i> <span>Accedi con Impronta / Face ID / Passkey</span>';

        if (error) {
            showAuthFeedback(translatePasskeyError(error), true);
            return;
        }
        if (data?.user) {
            await handleAuthenticatedUser(data.user);
        }
    } catch (err) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-fingerprint text-emerald-300 text-base"></i> <span>Accedi con Impronta / Face ID / Passkey</span>';
        showAuthFeedback(translatePasskeyError(err), true);
    }
}

function showPasskeyManagerFeedback(msg, isError = false) {
    const box = document.getElementById('passkeyManagerFeedback');
    if (!box) return;
    box.textContent = msg;
    box.className = `p-3 rounded-xl text-xs font-semibold ${isError ? 'bg-rose-50 text-rose-800 border border-rose-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`;
    box.classList.remove('hidden');
}

function openPasskeyManagerModal() {
    if (!currentCloudUser || currentCloudProfile?.id === 'sandbox-admin' || currentCloudProfile?.id === 'sandbox-patient') {
        showToast('Accedi prima con il tuo account reale per registrare una Passkey.');
        return;
    }
    document.getElementById('passkeyManagerFeedback')?.classList.add('hidden');
    document.getElementById('passkeySandboxNote')?.classList.toggle('hidden', !IS_SANDBOX_ENV);
    document.getElementById('passkeyManagerModal').classList.remove('hidden');
    loadRegisteredPasskeys();
}

function closePasskeyManagerModal() {
    document.getElementById('passkeyManagerModal').classList.add('hidden');
}

async function loadRegisteredPasskeys() {
    const container = document.getElementById('passkeysListContainer');
    if (!container) return;
    if (!supabaseClient?.auth?.passkey?.list) {
        container.innerHTML = '<div class="text-xs text-rose-600 py-3 text-center">API Passkey non disponibile in questa sessione.</div>';
        return;
    }
    container.innerHTML = '<div class="text-xs text-slate-400 italic py-3 text-center"><i class="fa-solid fa-spinner fa-spin mr-1"></i> Caricamento dispositivi...</div>';

    try {
        const { data, error } = await supabaseClient.auth.passkey.list();
        if (error) {
            container.innerHTML = `<div class="text-xs text-rose-600 p-3 rounded-xl bg-rose-50 border border-rose-200">${escapeHtml(translatePasskeyError(error))}</div>`;
            return;
        }
        const list = Array.isArray(data) ? data : (data?.passkeys || []);
        if (list.length === 0) {
            container.innerHTML = '<div class="text-xs text-slate-500 italic py-3 text-center bg-slate-50 rounded-xl border border-slate-200">Nessuna Passkey ancora registrata su questo account.</div>';
            return;
        }
        container.innerHTML = list.map(pk => {
            const name = pk.friendly_name || 'Dispositivo Passkey';
            const created = pk.created_at ? new Date(pk.created_at).toLocaleDateString('it-IT') : '';
            const lastUsed = pk.last_used_at ? new Date(pk.last_used_at).toLocaleDateString('it-IT') : 'Mai usata';
            return `
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                        <div class="min-w-0">
                            <div class="text-xs font-extrabold text-slate-800 truncate flex items-center gap-1.5">
                                <i class="fa-solid fa-key text-[#4F6F52]"></i> ${escapeHtml(name)}
                            </div>
                            <div class="text-[10px] text-slate-500">Creata: ${escapeHtml(created)} • Ultimo uso: ${escapeHtml(lastUsed)}</div>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                            <button type="button" onclick="toggleRenamePasskeyRow('${escapeHtml(pk.id)}')" class="p-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs" title="Rinomina">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            <button type="button" onclick="deletePasskeyById('${escapeHtml(pk.id)}')" class="p-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 text-rose-600 text-xs" title="Rimuovi">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                        </div>
                    </div>
                    <div id="pkRenameRow_${escapeHtml(pk.id)}" class="hidden flex gap-1.5">
                        <input type="text" id="pkRenameInput_${escapeHtml(pk.id)}" maxlength="120" value="${escapeHtml(name)}" class="flex-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white text-slate-800 focus:border-[#4F6F52] focus:outline-none">
                        <button type="button" onclick="savePasskeyRename('${escapeHtml(pk.id)}')" class="px-2.5 py-1 rounded-lg bg-[#4F6F52] text-white text-xs font-bold">Salva</button>
                    </div>
                </div>
            `;
        }).join('');
    } catch (err) {
        container.innerHTML = `<div class="text-xs text-rose-600 p-3 rounded-xl bg-rose-50 border border-rose-200">${escapeHtml(translatePasskeyError(err))}</div>`;
    }
}

async function registerNewPasskey() {
    if (!window.PublicKeyCredential) {
        showPasskeyManagerFeedback('Questo browser non supporta Passkey / WebAuthn.', true);
        return;
    }
    if (typeof supabaseClient?.auth?.registerPasskey !== 'function') {
        showPasskeyManagerFeedback('Libreria Supabase non pronta per la registrazione Passkey.', true);
        return;
    }
    const btn = document.getElementById('btnRegisterNewPasskey');
    document.getElementById('passkeyManagerFeedback')?.classList.add('hidden');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Segui le istruzioni del dispositivo...';

    try {
        const { data, error } = await supabaseClient.auth.registerPasskey();
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-plus"></i> Registra Passkey su questo dispositivo';

        if (error) {
            showPasskeyManagerFeedback(translatePasskeyError(error), true);
            return;
        }
        showPasskeyManagerFeedback(`Passkey "${data?.friendly_name || 'Dispositivo'}" registrata con successo!`, false);
        await loadRegisteredPasskeys();
    } catch (err) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-plus"></i> Registra Passkey su questo dispositivo';
        showPasskeyManagerFeedback(translatePasskeyError(err), true);
    }
}

function toggleRenamePasskeyRow(passkeyId) {
    const row = document.getElementById(`pkRenameRow_${passkeyId}`);
    if (!row) return;
    row.classList.toggle('hidden');
    if (!row.classList.contains('hidden')) {
        document.getElementById(`pkRenameInput_${passkeyId}`)?.focus();
    }
}

async function savePasskeyRename(passkeyId) {
    const inp = document.getElementById(`pkRenameInput_${passkeyId}`);
    const newName = (inp?.value || '').trim();
    if (!newName || !supabaseClient?.auth?.passkey?.update) return;
    const { error } = await supabaseClient.auth.passkey.update({ passkeyId, friendlyName: newName });
    if (error) {
        showPasskeyManagerFeedback(translatePasskeyError(error), true);
        return;
    }
    showPasskeyManagerFeedback('Nome Passkey aggiornato.', false);
    await loadRegisteredPasskeys();
}

async function deletePasskeyById(passkeyId) {
    if (!supabaseClient?.auth?.passkey?.delete) return;
    const { error } = await supabaseClient.auth.passkey.delete({ passkeyId });
    if (error) {
        showPasskeyManagerFeedback(translatePasskeyError(error), true);
        return;
    }
    showPasskeyManagerFeedback('Passkey rimossa.', false);
    await loadRegisteredPasskeys();
}

async function handleCloudLogin(e) {
    e.preventDefault();
    if (!ensureSupabaseClient()) {
        showAuthFeedback('Impossibile connettersi alla libreria Cloud Supabase. Verifica la connessione internet o disattiva eventuali blocchi tracker del browser.', true);
        return;
    }

    const email = document.getElementById('loginEmailInput').value.trim();
    const password = document.getElementById('loginPasswordInput').value;
    const btn = document.getElementById('btnSubmitLogin');
    document.getElementById('authFeedbackBox').classList.add('hidden');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Accesso in corso...';

    try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Entra nel Percorso';

        if (error) {
            const msg = String(error.message || '');
            if (/invalid login credentials/i.test(msg)) {
                showAuthFeedback('Email o password non corretti. Usa l\'icona 👁️ nel campo password per verificare eventuali errori di battitura, oppure clicca su "Hai dimenticato la password?".', true);
            } else if (/email not confirmed/i.test(msg)) {
                showAuthFeedback('Indirizzo email non ancora confermato: controlla la tua casella email (anche in Spam) e clicca sul link di conferma.', true);
            } else {
                showAuthFeedback('Errore di autenticazione Cloud: ' + msg, true);
            }
            return;
        }

        if (data?.user) {
            await handleAuthenticatedUser(data.user);
        }
    } catch (err) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Entra nel Percorso';
        showAuthFeedback('Errore di rete durante il login: ' + (err?.message || String(err)), true);
    }
}

async function handleCloudSignup(e) {
    e.preventDefault();
    if (!supabaseClient) return;

    const privacyChecked = Boolean(document.getElementById('signupPrivacyCheck')?.checked);
    const healthConsentChecked = Boolean(document.getElementById('signupHealthConsentCheck')?.checked);
    if (!privacyChecked || !healthConsentChecked) {
        showAuthFeedback('Per registrarti devi accettare entrambe le caselle obbligatorie (Informativa Privacy Art. 13 e consenso dati sanitari Art. 9 GDPR).', true);
        return;
    }

    const fullName = document.getElementById('signupNameInput').value.trim();
    const email = document.getElementById('signupEmailInput').value.trim();
    const password = document.getElementById('signupPasswordInput').value;
    const btn = document.getElementById('btnSubmitSignup');
    const acceptedAt = new Date().toISOString();

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creazione profilo...';

    const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
            data: {
                display_name: fullName,
                full_name: fullName,
                privacy_accepted_at: acceptedAt,
                privacy_version: PRIVACY_POLICY_VERSION
            }
        }
    });

    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-user-check"></i> Crea Account Paziente';

    if (error) {
        showAuthFeedback('Errore durante la registrazione: ' + error.message, true);
        return;
    }

    if (data?.user) {
        if (data.session) {
            await supabaseClient
                .from('profiles')
                .update({
                    privacy_accepted_at: acceptedAt,
                    privacy_version: PRIVACY_POLICY_VERSION
                })
                .eq('id', data.user.id);
            showAuthFeedback('Registrazione completata! Il tuo account è ora nella Sala d\'Attesa del Dott. Canduci.', false);
            await handleAuthenticatedUser(data.user);
        } else {
            showAuthFeedback('Registrazione ricevuta! Controlla la tua email per confermare l\'account, poi accedi con le tue credenziali.', false);
        }
    }
}

async function handlePasswordResetRequest() {
    if (!supabaseClient) return;
    const email = document.getElementById('loginEmailInput').value.trim();
    if (!email) {
        showAuthFeedback('Inserisci prima la tua email nel campo sopra, poi clicca su "Hai dimenticato la password?".', true);
        return;
    }
    const redirectUrl = (location.protocol === 'https:' || location.hostname === 'localhost')
        ? (location.origin + location.pathname)
        : OFFICIAL_PORTAL_URL;

    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: redirectUrl
    });
    if (error) {
        showAuthFeedback('Errore invio email: ' + error.message, true);
    } else {
        showAuthFeedback('Ti abbiamo inviato un\'email con il link per impostare una nuova password!', false);
    }
}

async function refreshApprovalStatus() {
    if (!currentCloudUser) return;
    lastAuthenticatedUserId = null;
    await handleAuthenticatedUser(currentCloudUser);
    if (currentCloudProfile && !currentCloudProfile.is_approved) {
        showToast('Ancora in attesa di attivazione da parte del Dott. Canduci.');
    }
}

async function handleCloudLogout() {
    await flushPendingHomeworkCloudPush();
    await flushPendingModuleStateCloudPush();
    clearLocalUserData();
    if (supabaseClient) {
        await supabaseClient.auth.signOut();
    }
    showToast('Sessione chiusa correttamente.');
}

async function pullCloudHomeworksToLocal() {
    if (!supabaseClient || !currentCloudUser || currentCloudProfile?.role === 'admin') return;
    try {
        const { data: subs } = await supabaseClient
            .from('homework_submissions')
            .select('*')
            .eq('user_id', currentCloudUser.id);

        if (!subs) return;
        const completedSet = new Set();
        const feedbackMap = {};
        const modStates = {};

        subs.forEach(row => {
            if (!row.module_id) return;
            // Ignora qualsiasi record riservato al clinico per sicurezza difensiva
            if (row.module_id === 'clinician_private_notes' || String(row.module_id).startsWith('clinician_notes_')) {
                return;
            }
            if (row.module_id === 'session_notes' && row.state_data?.notes !== undefined) {
                try { localStorage.setItem('audhd_session_scratchpad_v1', row.state_data.notes); } catch (e) {}
                return;
            }
            if (String(row.module_id).startsWith('mod_state_')) {
                const mId = String(row.module_id).replace('mod_state_', '');
                if (row.state_data) modStates[mId] = row.state_data;
                return;
            }
            const mod = MODULES_DB.find(m => m.id === row.module_id);
            if (mod && row.state_data) {
                if (isHomeworkDataMeaningful(row.state_data)) {
                    try { localStorage.setItem(mod.hwStorageKey, JSON.stringify(row.state_data)); } catch (e) {}
                    completedSet.add(mod.id);
                } else {
                    try { localStorage.removeItem(mod.hwStorageKey); } catch (e) {}
                }
                if (row.state_data._clinician_feedback) {
                    feedbackMap[mod.id] = row.state_data._clinician_feedback;
                }
            }
        });

        patientModuleStatesMap = modStates;
        portalState.completedHwIds = Array.from(completedSet);
        portalState.clinicianFeedbackMap = feedbackMap;
        savePortalState();
        renderDirectory();
    } catch (err) {
        console.error('Errore sincronizzazione homework:', err);
    }
}

function isHomeworkDataMeaningful(hwData) {
    if (!hwData || typeof hwData !== 'object') return false;
    return Object.entries(hwData).some(([k, v]) => {
        if (k === '_clinician_feedback' || k === 'patientName') return false;
        if (Array.isArray(v) && v.length > 0) return true;
        if (typeof v === 'string' && v.trim().length > 0) return true;
        return false;
    });
}

function scheduleHomeworkCloudPush(modId, storageKey) {
    if (!supabaseClient || !currentCloudUser || currentCloudProfile?.role === 'admin') return;
    pendingHwSyncPayload = { modId, storageKey };
    const badge = document.getElementById('viewerCloudSyncBadge');
    if (badge) {
        badge.innerHTML = '<i class="fa-solid fa-spinner fa-spin text-amber-300"></i> Sync...';
    }
    clearTimeout(pendingHwSyncTimer);
    pendingHwSyncTimer = setTimeout(() => {
        flushPendingHomeworkCloudPush();
    }, 700);
}

async function flushPendingHomeworkCloudPush() {
    clearTimeout(pendingHwSyncTimer);
    pendingHwSyncTimer = null;
    if (!pendingHwSyncPayload) return;
    const { modId, storageKey } = pendingHwSyncPayload;
    pendingHwSyncPayload = null;
    await pushSingleHomeworkToCloud(modId, storageKey);
}

async function pushSingleHomeworkToCloud(modId, storageKey) {
    if (!supabaseClient || !currentCloudUser || currentCloudProfile?.role === 'admin') return;

    let raw = null;
    try { raw = localStorage.getItem(storageKey); } catch (e) {}
    const existingFb = (portalState.clinicianFeedbackMap && portalState.clinicianFeedbackMap[modId])
        ? portalState.clinicianFeedbackMap[modId]
        : null;

    try {
        if (!raw) {
            // L'utente ha svuotato la scheda (resetAllData): usa upsert con oggetto vuoto così funziona anche senza policy DELETE RLS su Supabase
            if (Array.isArray(portalState.completedHwIds)) {
                portalState.completedHwIds = portalState.completedHwIds.filter(id => id !== modId);
                savePortalState();
            }
            const { error } = await supabaseClient
                .from('homework_submissions')
                .upsert({
                    user_id: currentCloudUser.id,
                    module_id: modId,
                    state_data: existingFb ? { _clinician_feedback: existingFb } : {},
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id,module_id' });
            if (error) {
                console.error('Errore svuotamento homework su Supabase:', error);
                showToast('Salvataggio Cloud non riuscito: ' + error.message);
            } else {
                supabaseClient.from('profiles').update({ completed_modules: portalState.completedHwIds || [] }).eq('id', currentCloudUser.id).then(() => {});
            }
            const badge = document.getElementById('viewerCloudSyncBadge');
            if (badge) {
                badge.innerHTML = error
                    ? '<i class="fa-solid fa-triangle-exclamation text-rose-300"></i> Errore Cloud'
                    : '<i class="fa-solid fa-check text-emerald-300"></i> Svuotato';
            }
            return;
        }

        const parsed = JSON.parse(raw);
        if (existingFb) {
            parsed._clinician_feedback = existingFb;
        }

        const meaningful = isHomeworkDataMeaningful(parsed);
        if (!Array.isArray(portalState.completedHwIds)) portalState.completedHwIds = [];

        if (meaningful) {
            if (!portalState.completedHwIds.includes(modId)) {
                portalState.completedHwIds.push(modId);
                savePortalState();
            }
            const { error } = await supabaseClient
                .from('homework_submissions')
                .upsert({
                    user_id: currentCloudUser.id,
                    module_id: modId,
                    state_data: parsed,
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id,module_id' });

            if (error) {
                console.error('Errore salvataggio homework su Supabase:', error);
                showToast('Salvataggio Cloud non riuscito: ' + error.message);
            } else {
                supabaseClient.from('profiles').update({ completed_modules: portalState.completedHwIds || [] }).eq('id', currentCloudUser.id).then(() => {});
            }
            const badge = document.getElementById('viewerCloudSyncBadge');
            if (badge) {
                badge.innerHTML = error
                    ? '<i class="fa-solid fa-triangle-exclamation text-rose-300"></i> Errore Cloud'
                    : '<i class="fa-solid fa-check text-emerald-300"></i> Salvato';
            }
        } else {
            portalState.completedHwIds = portalState.completedHwIds.filter(id => id !== modId);
            savePortalState();
            const { error } = await supabaseClient
                .from('homework_submissions')
                .upsert({
                    user_id: currentCloudUser.id,
                    module_id: modId,
                    state_data: existingFb ? { _clinician_feedback: existingFb } : {},
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id,module_id' });
            if (error) {
                console.error('Errore sincronizzazione homework vuoto su Supabase:', error);
                showToast('Salvataggio Cloud non riuscito: ' + error.message);
            } else {
                supabaseClient.from('profiles').update({ completed_modules: portalState.completedHwIds || [] }).eq('id', currentCloudUser.id).then(() => {});
            }
            const badge = document.getElementById('viewerCloudSyncBadge');
            if (badge) {
                badge.innerHTML = error
                    ? '<i class="fa-solid fa-triangle-exclamation text-rose-300"></i> Errore Cloud'
                    : '<i class="fa-solid fa-cloud-arrow-up text-emerald-300"></i> Cloud';
            }
        }
    } catch (e) {
        console.error('Eccezione salvataggio homework Cloud:', e);
        const badge = document.getElementById('viewerCloudSyncBadge');
        if (badge) {
            badge.innerHTML = '<i class="fa-solid fa-triangle-exclamation text-rose-300"></i> Errore Cloud';
        }
        showToast('Errore salvataggio Cloud: ' + (e?.message || String(e)));
    }
}

function schedulePatientModuleStatePush(modId) {
    if (!supabaseClient || !currentCloudUser || currentCloudProfile?.role === 'admin') return;
    pendingModSyncModId = modId;
    clearTimeout(pendingModSyncTimer);
    pendingModSyncTimer = setTimeout(() => {
        flushPendingModuleStateCloudPush();
    }, 850);
}

async function flushPendingModuleStateCloudPush() {
    clearTimeout(pendingModSyncTimer);
    pendingModSyncTimer = null;
    if (!pendingModSyncModId) return;
    const modId = pendingModSyncModId;
    pendingModSyncModId = null;

    if (!supabaseClient || !currentCloudUser || currentCloudProfile?.role === 'admin') return;
    const frame = document.getElementById('integratedViewerFrame');
    const doc = frame?.contentDocument || frame?.contentWindow?.document;
    if (!doc || currentViewerModId !== modId || currentViewerMode !== 'module') return;

    try {
        const domState = captureModuleInteractiveDOMState(doc);
        if (!domState) return;
        patientModuleStatesMap[modId] = domState;
        if (isModuleStateMeaningful(domState)) {
            await supabaseClient
                .from('homework_submissions')
                .upsert({
                    user_id: currentCloudUser.id,
                    module_id: `mod_state_${modId}`,
                    state_data: domState,
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id,module_id' });
        }
    } catch (e) {}
}

/* =========================================================================
   CARICAMENTO STATO E PARAMETRI URL (?sblocca=1,2a,3&nome=Marco)
   ========================================================================= */
function loadPortalState() {
    try {
        const saved = localStorage.getItem(PORTAL_STORAGE_KEY);
        if (saved) {
            const parsed = JSON.parse(saved);
            portalState = Object.assign(portalState, parsed);
        }
    } catch (e) {}
    if (!Array.isArray(portalState.unlockedIds) || portalState.unlockedIds.length === 0) {
        portalState.unlockedIds = ['1'];
    }
}

function savePortalState() {
    if (isScreenSharePreview || currentCloudProfile?.role === 'admin') return;
    try {
        localStorage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(portalState));
    } catch (e) {}
}

function parseUrlParameters() {
    try {
        const params = new URLSearchParams(window.location.search);
        let changed = false;
        const parsedMagic = { unlockedIds: [], patientName: '', trackMode: '' };

        if (params.has('sblocca')) {
            const rawList = params.get('sblocca').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
            const validIds = MODULES_DB.map(m => m.id);
            const merged = new Set(portalState.unlockedIds);
            rawList.forEach(id => {
                if (validIds.includes(id)) {
                    merged.add(id);
                    parsedMagic.unlockedIds.push(id);
                }
            });
            portalState.unlockedIds = Array.from(merged);
            changed = true;
        }

        if (params.has('nome')) {
            const cleanName = params.get('nome').trim();
            if (cleanName) {
                portalState.patientName = cleanName;
                parsedMagic.patientName = cleanName;
                changed = true;
            }
        }

        if (params.has('percorso')) {
            const pMode = params.get('percorso').trim();
            if (['full', 'adhd_only', 'audhd_2a', 'audhd_2b', 'unlocked_only'].includes(pMode)) {
                portalState.trackMode = pMode;
                parsedMagic.trackMode = pMode;
                changed = true;
            }
        }

        if (changed) {
            localStorage.setItem(PENDING_MAGIC_STORAGE_KEY, JSON.stringify(parsedMagic));
            savePortalState();
            if (window.history && window.history.replaceState) {
                const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname + window.location.hash;
                window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
            }
        }
    } catch (e) {}
}
