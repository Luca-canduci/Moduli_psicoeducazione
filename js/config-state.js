/* =========================================================================
   CREDENZIALI SUPABASE & URL UFFICIALE GITHUB PAGES
   ========================================================================= */
const SUPABASE_URL = 'https://rhpduiwkcqnfgwdjqfmf.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJocGR1aXdrY3FuZmd3ZGpxZm1mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNDMyNTUsImV4cCI6MjEwOTkxOTI1NX0.uKsgRt55i_jm6aYQLfXVsK1k0AVWNwh_f_qWeJ_PKNo';

/* =========================================================================
   DATI IDENTIFICATIVI STUDIO & INFORMATIVA PRIVACY (GDPR / D.Lgs. 70/2003)
   Compila i campi tra parentesi quadre prima di pubblicare in produzione.
   ========================================================================= */
const PRIVACY_POLICY_VERSION = 'v1.0-2026';
const CLINIC_LEGAL_INFO = {
    professionista: 'Dott. Luca Canduci – Psicologo',
    ordineRegione: 'Sicilia',
    numeroAlbo: '11455',
    emailStudio: 'canduci.luca8@gmail.com',
    conservazioneGiorni: '30 giorni'
};
const OFFICIAL_PORTAL_URL = (window.location.protocol === 'http:' || window.location.protocol === 'https:')
    ? (window.location.origin + window.location.pathname.replace(/index\.html$/i, ''))
    : 'https://luca-canduci.github.io/Moduli_psicoeducazione/';
const IS_SANDBOX_ENV = (
    window.location.protocol === 'file:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    /test|prova|staging|dev/i.test(window.location.pathname)
);

let supabaseClient = null;
let currentCloudUser = null;
let currentCloudProfile = null;
let adminPatientsCache = [];
let selectedCloudPatientId = '';
let selectedDossierPatientId = '';
let currentStudioTab = 'patients';
let currentDossierSubmissionsMap = {}; // module_id -> submission row (usata dal Clinico nel Dossier)
let patientModuleStatesMap = {};       // modId -> domState (usata dal Paziente a casa)
let deferredInstallPrompt = null;

// Stato quando il Clinico apre un Modulo o un Homework dalla Scheda Paziente / Archivio per lavorarci
let activeClinicalSessionTarget = {
    active: false,
    patientId: '',
    patientName: '',
    modId: '',
    mode: '', // 'module' | 'homework'
    returnTab: 'dossier'
};

// Guardie contro race condition Auth, debounce salvataggi e isolamento cache tra Admin e Paziente
let isAuthProcessing = false;
let isPasswordRecoveryFlow = false;
let isScreenSharePreview = false;
let lastAuthenticatedUserId = null;
let pendingHwSyncTimer = null;
let pendingHwSyncPayload = null;
let pendingModSyncTimer = null;
let pendingModSyncModId = null;
let inSessionAutoSaveTimer = null;
let adminTempViewingStorageKey = null;
let toastTimeoutId = null;

const PENDING_MAGIC_STORAGE_KEY = 'audhd_pending_magic_params_v1';

/* =========================================================================
   DATABASE DEI 16 MODULI E DELLE 5 AREE CLINICHE
   ========================================================================= */
const AREAS_INFO = [
    {
        id: '1',
        roman: 'Area I',
        title: 'Psicoinformazione, Profili Fenotipici e Trattamento',
        subtitle: 'Dal giudizio morale alla lettura neurobiologica: funzionamento attentivo, camouflaging (2A/2B), intersezione AuDHD e terapia.',
        badgeColor: 'bg-[#4F6F52] text-white',
        borderAccent: 'border-t-[#4F6F52]'
    },
    {
        id: '2',
        roman: 'Area II',
        title: 'Funzioni Esecutive, Tempo, Spazio e Avvio',
        subtitle: 'Strumenti operativi contro la Time Blindness, l\'effetto "lontano dagli occhi, lontano dalla mente" e la paralisi esecutiva.',
        badgeColor: 'bg-teal-700 text-white',
        borderAccent: 'border-t-teal-600'
    },
    {
        id: '3',
        roman: 'Area III',
        title: 'Ecologia Sensoriale, Regolazione Emotiva ed Energia',
        subtitle: 'Interocezione, dieta sensoriale, gestione dell\'onda emotiva/RSD, Brain Spinning e prevenzione di Meltdown, Shutdown e Burnout.',
        badgeColor: 'bg-rose-700 text-white',
        borderAccent: 'border-t-rose-600'
    },
    {
        id: '4',
        roman: 'Area IV',
        title: 'Relazioni Interpersonali, Comunicazione e Confini',
        subtitle: 'Superare i fraintendimenti da Doppia Empatia con le Frasi-Ponte, praticare l\'Unmasking sicuro nei 3 cerchi e mettere confini gentili.',
        badgeColor: 'bg-amber-700 text-white',
        borderAccent: 'border-t-amber-600'
    },
    {
        id: '5',
        roman: 'Area V',
        title: 'Autostima, Cura di Sé (Sonno/Cibo) e Potenzialità',
        subtitle: 'Separare il valore umano dalla produttività, costruire la rampa del sonno, il menu salva-batteria e il manuale per il futuro.',
        badgeColor: 'bg-emerald-800 text-white',
        borderAccent: 'border-t-emerald-700'
    }
];

const MODULES_DB = [
    {
        id: '1', area: '1', code: 'Modulo 1', unlockCode: 'MAPPA-1',
        title: 'Comprendere l\'ADHD in Età Adulta e Falsi Miti',
        desc: 'Regolazione attentiva, iperattività mentale, metafora del motore da Formula 1 e smontaggio dei 7 falsi miti.',
        tags: ['Attenzione', 'Memoria di Lavoro', '7 Miti', 'Ah-Ah! Moments'],
        icon: 'fa-brain', color: 'indigo',
        modUrl: 'web_app_incontro_1.html', hwUrl: 'homework_incontro_1.html',
        hwStorageKey: 'audhd_homework_1_general_v2'
    },
    {
        id: '2a', area: '1', code: 'Modulo 2A', unlockCode: 'SPECCHIO-2A',
        title: 'Fenotipo Internalizzante, Camouflaging e Sensi',
        desc: 'Modello CAT-Q (compensazione, masking, assimilazione), calcolo logico sociale e profilo sensoriale AASP.',
        tags: ['Camouflaging CAT-Q', 'People Pleasing', 'Profilo AASP'],
        icon: 'fa-masks-theater', color: 'teal',
        modUrl: 'web_app_incontro_2.html', hwUrl: 'homework_incontro_2.html',
        hwStorageKey: 'audhd_homework_2a_general_v1'
    },
    {
        id: '2b', area: '1', code: 'Modulo 2B', unlockCode: 'SCUDO-2B',
        title: 'Fenotipo Razionalizzante, Masking Stoico e Sensi',
        desc: 'Compensazione tramite ruolo tecnico/esperto, scudo stoico, bassa registrazione interocettiva, alessitimia e monotropismo.',
        tags: ['Masking Stoico', 'Alessitimia', 'Monotropismo'],
        icon: 'fa-shield-halved', color: 'blue',
        modUrl: 'web_app_incontro_2b.html', hwUrl: 'homework_incontro_2b.html',
        hwStorageKey: 'audhd_homework_2b_general_v1'
    },
    {
        id: '3', area: '1', code: 'Modulo 3', unlockCode: 'PONTE-3',
        title: 'L\'Intersezione AuDHD, Paradossi e Ruota Sintomi',
        desc: 'Il "tiro alla fune" tra bisogno di routine e ricerca di novità, grafico radar a 9 domini e Menu Flessibile A/B/C.',
        tags: ['4 Paradossi AuDHD', 'Ruota 9 Domini', 'Menu A/B/C'],
        icon: 'fa-infinity', color: 'violet',
        modUrl: 'web_app_incontro_3.html', hwUrl: 'homework_incontro_3.html',
        hwStorageKey: 'audhd_homework_3_general_v1'
    },
    {
        id: '4', area: '1', code: 'Modulo 4', unlockCode: 'BUSSOLA-4',
        title: 'Cura Multimodale e Guida alla Farmacoterapia',
        desc: 'Una sola priorità alla volta, neuroplasticità, formulazioni in Italia (Medikinet, Ritalin, Equasym) e Ricetta a Ricalco.',
        tags: ['Una Priorità', 'Farmaci Italia', 'Guida RMR'],
        icon: 'fa-staff-snake', color: 'emerald',
        modUrl: 'web_app_incontro_4.html', hwUrl: 'homework_incontro_4.html',
        hwStorageKey: 'audhd_homework_4_general_v1'
    },
    {
        id: '5', area: '2', code: 'Modulo 5', unlockCode: 'TEMPO-5',
        title: 'Time Blindness, Agenda Unica e Spazio Visivo',
        desc: 'Orizzonte "Adesso vs Non Adesso", Waiting Mode, cuscinetti di transizione, Agenda Unica e casa fissa per gli oggetti.',
        tags: ['Time Blindness', 'Cuscinetti', 'Agenda Unica', 'Spazio'],
        icon: 'fa-clock-rotate-left', color: 'teal',
        modUrl: 'web_app_incontro_5.html', hwUrl: 'homework_incontro_5.html',
        hwStorageKey: 'audhd_homework_5_general_v1'
    },
    {
        id: '6', area: '2', code: 'Modulo 6', unlockCode: 'PASSO-6',
        title: 'Paralisi Esecutiva, Procrastinazione e Micro-Stepping',
        desc: 'Differenza tra riposo e Task Paralysis, ciclo del perfezionismo, Scompositore di Montagne, Body Doubling e Segnalibro.',
        tags: ['Task Paralysis', 'Micro-Stepping', 'Body Doubling'],
        icon: 'fa-stairs', color: 'indigo',
        modUrl: 'web_app_incontro_6.html', hwUrl: 'homework_incontro_6.html',
        hwStorageKey: 'audhd_homework_6_general_v1'
    },
    {
        id: '7', area: '3', code: 'Modulo 7', unlockCode: 'SENSI-7',
        title: 'Ecologia Sensoriale, Interocezione e Dieta Sensoriale',
        desc: 'Gli 8 canali sensoriali, segnali precoci di Zona Gialla, termostato neuro-sensoriale, stimming e adattamento ambientale.',
        tags: ['8 Sensi', 'Interocezione', 'Zona Gialla', 'Alleati'],
        icon: 'fa-wave-square', color: 'rose',
        modUrl: 'web_app_incontro_7.html', hwUrl: 'homework_incontro_7.html',
        hwStorageKey: 'audhd_homework_7_general_v1'
    },
    {
        id: '8', area: '3', code: 'Modulo 8', unlockCode: 'ONDA-8',
        title: 'Regolazione Emotiva, RSD e Stop Brain Spinning',
        desc: 'Curva dell\'onda emotiva e regola dei 10 minuti, decodificatore della Sensibilità al Rifiuto (RSD) e smistatore dei pensieri.',
        tags: ['Onda Emotiva', 'Decodifica RSD', 'Brain Spinning'],
        icon: 'fa-water', color: 'purple',
        modUrl: 'web_app_incontro_8.html', hwUrl: 'homework_incontro_8.html',
        hwStorageKey: 'audhd_homework_8_general_v1'
    },
    {
        id: '9', area: '3', code: 'Modulo 9', unlockCode: 'ENERGIA-9',
        title: 'Prevenzione di Meltdown, Shutdown e Burnout',
        desc: 'Distinzione tra Meltdown, Shutdown e Burnout (vs Depressione), Skill Loss reversibile, Pacing dei 12 Cucchiai e Semaforo.',
        tags: ['Meltdown/Shutdown', 'Burnout', '12 Cucchiai'],
        icon: 'fa-battery-half', color: 'amber',
        modUrl: 'web_app_incontro_9.html', hwUrl: 'homework_incontro_9.html',
        hwStorageKey: 'audhd_homework_9_general_v1'
    },
    {
        id: '10', area: '4', code: 'Modulo 10', unlockCode: 'DIALOGO-10',
        title: 'Relazioni I: Comunicazione e Doppia Empatia',
        desc: 'Fraintendimenti involontari, paradigma della Doppia Empatia, Traduttore Simultaneo, Frasi-Ponte e Facilitatori del dialogo.',
        tags: ['Doppia Empatia', 'Frasi-Ponte', 'Manuale d\'Uso'],
        icon: 'fa-comments', color: 'amber',
        modUrl: 'web_app_incontro_10.html', hwUrl: 'homework_incontro_10.html',
        hwStorageKey: 'audhd_homework_10_general_v1'
    },
    {
        id: '11', area: '4', code: 'Modulo 11', unlockCode: 'CONFINI-11',
        title: 'Relazioni II: Unmasking Sicuro, Confini e Supporto',
        desc: 'Fermare il pendolo tra People Pleasing e sparizione, mappa dei 3 Cerchi dell\'Unmasking e formule di confine gentile.',
        tags: ['Pendolo Confini', '3 Cerchi Unmasking', 'Self-Advocacy'],
        icon: 'fa-shield-heart', color: 'teal',
        modUrl: 'web_app_incontro_11.html', hwUrl: 'homework_incontro_11.html',
        hwStorageKey: 'audhd_homework_11_general_v1'
    },
    {
        id: '12', area: '5', code: 'Modulo 12', unlockCode: 'VALORE-12',
        title: 'Autostima, Senso di Colpa e Immagine di Sé',
        desc: 'Smontare le accuse del Critico Interiore, sganciare il valore umano (100%) dalla produttività e notare vantaggi e complimenti.',
        tags: ['Critico Interiore', 'Valore 100%', 'Vantaggi'],
        icon: 'fa-seedling', color: 'emerald',
        modUrl: 'web_app_incontro_12.html', hwUrl: 'homework_incontro_12.html',
        hwStorageKey: 'audhd_homework_12_general_v1'
    },
    {
        id: '13', area: '5', code: 'Modulo 13', unlockCode: 'SONNO-13',
        title: 'Cura di Sé I: Il Sonno e la Rampa di Atterraggio',
        desc: 'Ritardo di fase circadiana, Revenge Bedtime Procrastination, Rampa serale in 3 scalini e risveglio a basso attrito.',
        tags: ['Ritmi Circadiani', 'Rampa 3 Scalini', 'Alleati Sonno'],
        icon: 'fa-moon', color: 'indigo',
        modUrl: 'web_app_incontro_13.html', hwUrl: 'homework_incontro_13.html',
        hwStorageKey: 'audhd_homework_13_general_v1'
    },
    {
        id: '14', area: '5', code: 'Modulo 14', unlockCode: 'NUTRIRE-14',
        title: 'Cura di Sé II: Alimentazione Sostenibile e Movimento',
        desc: 'Superare la paralisi davanti al frigo con il Menu a 3 Livelli di Batteria (Verde, Giallo, Rosso) e gli Snack Motori da 10 min.',
        tags: ['Menu 3 Livelli', 'Pasti 5 Min', 'Snack Motori'],
        icon: 'fa-apple-whole', color: 'emerald',
        modUrl: 'web_app_incontro_14.html', hwUrl: 'homework_incontro_14.html',
        hwStorageKey: 'audhd_homework_14_general_v1'
    },
    {
        id: '15', area: '5', code: 'Modulo 15', unlockCode: 'FUTURO-15',
        title: 'Valorizzare le Potenzialità e Manuale per il Futuro',
        desc: 'Le 5 potenzialità neurodivergenti, volo sicuro nell\'iperfocalizzazione, scelta dell\'habitat ideale e Passaporto Finale.',
        tags: ['5 Potenzialità', 'Guida Hyperfocus', 'Passaporto Finale'],
        icon: 'fa-compass', color: 'amber',
        modUrl: 'web_app_incontro_15.html', hwUrl: 'homework_incontro_15.html',
        hwStorageKey: 'audhd_homework_15_general_v1'
    }
];

/* =========================================================================
   STATO DELL'APPLICAZIONE (PAZIENTE + STATO SEPARATO ADMIN)
   ========================================================================= */
const PORTAL_STORAGE_KEY = 'audhd_clinical_portal_state_v2';
let portalState = {
    unlockedIds: ['1'],
    patientName: '',
    onlyUnlockedFilter: false,
    activeArea: 'all',
    seenUnlockedIds: ['1'],
    lastOpenedModId: null,
    completedHwIds: [],
    clinicianFeedbackMap: {},
    softLightMode: false,
    largeTextMode: false,
    reduceMotionMode: false,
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

const ADHD_CORE_IDS = ['1', '4', '5', '6', '8', '10', '12', '13', '14', '15'];
const ADHD_PLUS_IDS = ['1', '4', '5', '6', '8', '10', '11', '12', '13', '14', '15'];
let adminSelectedUnlockedIds = ['1'];
let adminSelectedPatientName = '';
let currentAdminTrackMode = 'full';

// Stato per lo switch rapido Modulo <-> Homework nel visualizzatore
let currentViewerModId = null;
let currentViewerMode = null; // 'module' | 'homework'

window.onload = async function() {
    if (IS_SANDBOX_ENV && !document.getElementById('sandboxEnvRibbon')) {
        const ribbon = document.createElement('div');
        ribbon.id = 'sandboxEnvRibbon';
        ribbon.className = 'bg-amber-400 text-slate-950 text-[11px] font-extrabold text-center py-1.5 px-3 tracking-wide z-[90] relative shadow-sm';
        ribbon.textContent = window.location.protocol === 'file:'
            ? '⚠️ APERTURA FILE DIRETTA (file://) • Per usare tutte le funzioni senza blocchi del browser, avvia "Avvia_Spazio_Prova.bat"'
            : '🧪 SPAZIO DI PROVA (SANDBOX) • Le modifiche ai file qui non toccano la versione di produzione';
        document.body.prepend(ribbon);
    }
    if (IS_SANDBOX_ENV) {
        document.getElementById('sandboxQuickBypassBox')?.classList.remove('hidden');
    }

    // Intercetta eventuale hash di recupero password prima che Supabase lo consumi
    if (window.location.hash && window.location.hash.includes('type=recovery')) {
        isPasswordRecoveryFlow = true;
    }

    loadPortalState();
    applySoftLightModeUI();
    if (typeof applySensoryPreferencesUI === 'function') applySensoryPreferencesUI();
    if (typeof renderLegalFooters === 'function') renderLegalFooters();
    parseUrlParameters();
    setupDynamicPwaAssets();
    renderAdminConfigPanel();
    renderDirectory();
    initGentleRemindersUI();
    await initSupabaseConnection();
};

// Aggiornamento automatico della dashboard del terapeuta (tutti i tab, ogni 25s e al ritorno in primo piano)
async function refreshActiveAdminStudioView() {
    if (currentCloudProfile?.role !== 'admin' || currentCloudProfile.id === 'sandbox-admin') return;
    if (activeClinicalSessionTarget.active || isScreenSharePreview) return;

    await loadAdminPatientsList();

    if (currentStudioTab === 'dossier' && selectedDossierPatientId) {
        await openPatientDossier(selectedDossierPatientId, { preservePrivateNotesIfFocused: true });
    } else if (currentStudioTab === 'homeworks') {
        const hwSel = document.getElementById('homeworkInspectorPatientSelect')?.value;
        const hwContainer = document.getElementById('patientHomeworksListContainer');
        const isEditingFeedback = Boolean(hwContainer && document.activeElement && hwContainer.contains(document.activeElement)
            && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA'));
        if (hwSel && !isEditingFeedback) {
            await inspectPatientHomeworks(hwSel);
        }
    }
}

setInterval(() => {
    if (document.visibilityState === 'visible') {
        refreshActiveAdminStudioView();
    }
}, 25000);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        refreshActiveAdminStudioView();
    }
});

// Sincronizza anche quando un homework viene compilato in una scheda separata dello stesso browser/origine
window.addEventListener('storage', (ev) => {
    if (!ev || !ev.key) return;
    if (!supabaseClient || !currentCloudUser || currentCloudProfile?.role === 'admin' || activeClinicalSessionTarget.active) return;
    const mod = MODULES_DB.find(m => m.hwStorageKey === ev.key);
    if (mod) {
        scheduleHomeworkCloudPush(mod.id, mod.hwStorageKey);
    }
});

// Salvataggio garantito in uscita / cambio app mobile
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
        flushPendingHomeworkCloudPush();
        flushPendingModuleStateCloudPush();
    }
});
window.addEventListener('pagehide', () => {
    flushPendingHomeworkCloudPush();
    flushPendingModuleStateCloudPush();
});

/* =========================================================================
   PWA SERVICE WORKER E PROMPT DI INSTALLAZIONE
   ========================================================================= */
function setupDynamicPwaAssets() {
    const isStandalonePwa = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (isStandalonePwa) {
        document.getElementById('installPwaHeaderBtn')?.classList.add('hidden');
        document.getElementById('loginInstallPwaBar')?.classList.add('hidden');
    }

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
    });

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        navigator.serviceWorker.register('sw.js').catch(() => {});
    }
}

function triggerInstallAppPrompt() {
    if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        deferredInstallPrompt.userChoice.then(() => {
            deferredInstallPrompt = null;
        });
        return;
    }
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    if (isIOS) {
        showToast('Su iPhone/iPad: tocca "Condividi" in Safari e scegli "Aggiungi alla schermata Home"!');
    } else {
        showToast('Dal menu in alto a destra di Chrome (⋮), tocca "Installa app" o "Aggiungi a schermata Home"!');
    }
}

function mobileNavSwitch(mode) {
    portalState.onlyUnlockedFilter = (mode === 'unlocked');
    updateUnlockedFilterBtnUI();
    renderDirectory();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}
