import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  LogIn,
  LogOut,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  adjustMedicationSupply,
  clearDoseLog,
  createMedication,
  createPatient,
  deleteMedication,
  deletePatient,
  recordDoseAction,
  seedSampleCareData,
  subscribeDoseLogsForDate,
  subscribeMedications,
  subscribePatients,
  updateMedication,
  updatePatient,
  upsertCaregiverProfile,
} from './services/caregiverService';
import {
  AppSection,
  DoseLog,
  DoseStatus,
  Medication,
  MedicationInput,
  Patient,
  PatientInput,
  ScheduledDoseItem,
} from './types';
import {
  buildDailySchedule,
  formatTime12h,
  getTodayDateKey,
  playReminderChime,
} from './utils/schedule';
import { TodayRoundsView } from './components/TodayRoundsView';
import { MedicationsView } from './components/MedicationsView';
import { PatientsView } from './components/PatientsView';
import { EmergencyMapView } from './components/EmergencyMapView';
import { PatientModal } from './components/PatientModal';
import { MedicationModal } from './components/MedicationModal';

const NAV_ITEMS: { id: AppSection; label: string }[] = [
  { id: 'rounds', label: "Today's Rounds" },
  { id: 'medications', label: 'Medications' },
  { id: 'patients', label: 'Patients' },
  { id: 'emergency', label: 'Emergency Map' },
];

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [activeSection, setActiveSection] = useState<AppSection>('rounds');

  // Auth state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Care data state
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientsLoading, setPatientsLoading] = useState(false);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('vitalround_selected_patient');
    } catch {
      return null;
    }
  });

  const [medications, setMedications] = useState<Medication[]>([]);
  const [medicationsLoading, setMedicationsLoading] = useState(false);
  const [doseLogs, setDoseLogs] = useState<DoseLog[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Modals
  const [patientModalOpen, setPatientModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [editingMedication, setEditingMedication] = useState<Medication | null>(null);

  // Emergency map integration
  const [emergencyAddressQuery, setEmergencyAddressQuery] = useState<string | null>(null);

  // Reminder engine state (purely local clock, no Firestore polling)
  const [now, setNow] = useState<Date>(() => new Date());
  const [snoozedKeys, setSnoozedKeys] = useState<Record<string, number>>({});
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  });
  const notifiedKeysRef = useRef<Record<string, boolean>>({});

  // Listen for Case A Google Maps quota exhaustion
  useEffect(() => {
    const handleQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  // Local 15s clock tick for medication reminders
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void upsertCaregiverProfile(
          nextUser.uid,
          nextUser.displayName || nextUser.email || 'Caregiver'
        ).catch((err) => {
          console.error('Failed to sync caregiver profile:', err);
        });
      } else {
        setPatients([]);
        setMedications([]);
        setDoseLogs([]);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid ?? null;

  // Subscribe to caregiver's patients once authenticated
  useEffect(() => {
    if (!authReady || !uid) return;
    setPatientsLoading(true);
    setDataError(null);

    const unsub = subscribePatients(
      uid,
      (list) => {
        setPatients(list);
        setPatientsLoading(false);
        setSelectedPatientId((prev) => {
          if (prev && list.some((p) => p.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (err) => {
        setPatientsLoading(false);
        setDataError(err.message);
      }
    );

    return unsub;
  }, [authReady, uid]);

  // Persist selected patient ID locally
  useEffect(() => {
    try {
      if (selectedPatientId) {
        localStorage.setItem('vitalround_selected_patient', selectedPatientId);
      } else {
        localStorage.removeItem('vitalround_selected_patient');
      }
    } catch {
      // Ignore storage failures
    }
  }, [selectedPatientId]);

  const activePatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? patients[0] ?? null,
    [patients, selectedPatientId]
  );

  const activePatientId = activePatient?.id ?? null;
  const todayKey = getTodayDateKey(now);

  // Subscribe to active patient's medications and today's dose logs
  useEffect(() => {
    if (!authReady || !uid || !activePatientId) {
      setMedications([]);
      setDoseLogs([]);
      return;
    }
    setMedicationsLoading(true);

    const unsubMeds = subscribeMedications(
      uid,
      activePatientId,
      (meds) => {
        setMedications(meds);
        setMedicationsLoading(false);
      },
      (err) => {
        setMedicationsLoading(false);
        setDataError(err.message);
      }
    );

    const unsubLogs = subscribeDoseLogsForDate(
      uid,
      activePatientId,
      todayKey,
      (logs) => {
        setDoseLogs(logs);
      },
      (err) => {
        setDataError(err.message);
      }
    );

    return () => {
      unsubMeds();
      unsubLogs();
    };
  }, [authReady, uid, activePatientId, todayKey]);

  const scheduleItems = useMemo(
    () => buildDailySchedule(medications, doseLogs, now, snoozedKeys),
    [medications, doseLogs, now, snoozedKeys]
  );

  // Trigger browser notifications / chime when a dose enters 'due' or 'overdue'
  useEffect(() => {
    if (!activePatient) return;
    for (const item of scheduleItems) {
      if (item.state !== 'due' && item.state !== 'overdue') continue;
      const notifyKey = `${todayKey}_${item.key}`;
      if (notifiedKeysRef.current[notifyKey]) continue;
      notifiedKeysRef.current[notifyKey] = true;

      if (soundEnabled) {
        playReminderChime();
      }
      if (
        notificationsEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`Medication ${item.state === 'overdue' ? 'Overdue' : 'Due Now'}`, {
            body: `${activePatient.fullName}: ${item.medication.name} (${item.medication.dosage}) scheduled at ${formatTime12h(item.scheduledTime)}`,
          });
        } catch {
          // Notification constructor may be restricted in some sandboxed frames
        }
      }
    }
  }, [scheduleItems, todayKey, activePatient, soundEnabled, notificationsEnabled]);

  const handleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'granted') {
      setNotificationsEnabled((prev) => !prev);
      return;
    }
    const perm = await Notification.requestPermission();
    setNotificationsEnabled(perm === 'granted');
  };

  const handleSnooze = useCallback((key: string) => {
    setSnoozedKeys((prev) => ({
      ...prev,
      [key]: Date.now() + 15 * 60 * 1000,
    }));
  }, []);

  const handleRecordDose = useCallback(
    async (item: ScheduledDoseItem, status: DoseStatus, note?: string) => {
      if (!uid || !activePatientId) return;
      await recordDoseAction({
        uid,
        patientId: activePatientId,
        medication: item.medication,
        dateKey: todayKey,
        scheduledTime: item.scheduledTime,
        status,
        existingLog: item.log,
        note,
      });
    },
    [uid, activePatientId, todayKey]
  );

  const handleClearLog = useCallback(
    async (medication: Medication, log: DoseLog) => {
      if (!activePatientId) return;
      await clearDoseLog({
        patientId: activePatientId,
        medication,
        existingLog: log,
      });
    },
    [activePatientId]
  );

  const handleSavePatient = async (input: PatientInput) => {
    if (!uid) return;
    if (editingPatient) {
      await updatePatient(editingPatient.id, input);
    } else {
      const newId = await createPatient(uid, input);
      setSelectedPatientId(newId);
    }
  };

  const handleDeletePatient = async (patient: Patient) => {
    await deletePatient(patient.id);
    if (selectedPatientId === patient.id) {
      setSelectedPatientId(null);
    }
  };

  const handleSaveMedication = async (input: MedicationInput) => {
    if (!uid || !activePatientId) return;
    if (editingMedication) {
      await updateMedication(activePatientId, editingMedication.id, input);
    } else {
      await createMedication(uid, activePatientId, input);
    }
  };

  const handleSeedSample = async () => {
    if (!uid) return;
    setSeeding(true);
    try {
      const newPatientId = await seedSampleCareData(uid);
      setSelectedPatientId(newPatientId);
    } finally {
      setSeeding(false);
    }
  };

  const renderCareAuthGate = () => (
    <div className="bg-white border border-slate-200 rounded-xl p-8 md:p-10 max-w-3xl mx-auto space-y-6">
      <div className="space-y-2">
        <p className="text-xs font-medium text-teal-700">
          Caregiver Medication &amp; Emergency Workspace
        </p>
        <h1 className="text-2xl md:text-3xl font-bold text-slate-900 text-balance">
          Daily Medication Rounds &amp; Emergency Hospital Routing
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
          Sign in with your Google account to securely save patient profiles, daily prescription schedules, and dose logs across devices—or open the Emergency Map immediately to locate nearby hospitals.
        </p>
      </div>

      {authError && (
        <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {authError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 text-xs text-slate-600">
        <div className="space-y-1">
          <p className="font-semibold text-slate-900">Timed Dose Tracking</p>
          <p>Chronological Morning, Midday, Evening, and Night medication checklists with supply alerts.</p>
        </div>
        <div className="space-y-1">
          <p className="font-semibold text-slate-900">Live Care Reminders</p>
          <p>Instant overdue alerts, snooze controls, and optional browser &amp; chime notifications.</p>
        </div>
        <div className="space-y-1">
          <p className="font-semibold text-slate-900">GPS Hospital Mapping</p>
          <p>Real-time nearby emergency hospital search and turn-by-turn driving directions.</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          disabled={!authReady || signingIn}
          onClick={() => void handleSignIn()}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <LogIn className="w-4 h-4" />
          {signingIn ? 'Signing in...' : 'Sign in with Google'}
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('emergency')}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <MapPin className="w-4 h-4" />
          Open Emergency Hospital Map
        </button>
      </div>
    </div>
  );

  const renderEmptyRosterState = () => (
    <div className="bg-white border border-slate-200 rounded-xl p-8 md:p-10 max-w-2xl mx-auto text-center space-y-4">
      <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center mx-auto">
        <CheckCircle2 className="w-5 h-5" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-lg font-semibold text-slate-900">
          Set Up Your First Patient Care Schedule
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Add a patient profile to begin tracking daily medications and reminders, or load a sample schedule to explore the workflow.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => {
            setEditingPatient(null);
            setPatientModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Patient Profile
        </button>
        <button
          type="button"
          disabled={seeding}
          onClick={() => void handleSeedSample()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-4 h-4 text-teal-700" />
          {seeding ? 'Loading Sample...' : 'Load Sample Patient Schedule'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Case A Demo Key Quota Banner */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveSection('rounds')}
            className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            VitalRound
          </button>

          {/* Zone 2: 4 single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-slate-900 border-teal-700'
                      : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveSection('emergency')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <MapPin className="w-3.5 h-3.5" />
              Emergency Hospital
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Nav Bar (compact inline strip below header) */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSection(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Workspace Context Toolbar (Patient Selector & Caregiver Account) */}
      {user && (
        <div className="bg-white/70 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              {patients.length > 0 && activePatient && (
                <>
                  <label htmlFor="active-patient-select" className="text-xs font-medium text-slate-500">
                    Active Patient
                  </label>
                  <select
                    id="active-patient-select"
                    value={activePatient.id}
                    onChange={(e) => setSelectedPatientId(e.target.value)}
                    className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  >
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} (Age {p.age})
                      </option>
                    ))}
                  </select>
                  <span className="hidden lg:inline text-xs text-slate-500 truncate max-w-md">
                    {activePatient.allergies
                      ? `Allergies: ${activePatient.allergies}`
                      : 'No recorded allergies'}
                    {activePatient.primaryPhysician
                      ? ` · ${activePatient.primaryPhysician}`
                      : ''}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
              <span className="hidden sm:inline">
                Caregiver: <span className="font-medium text-slate-900">{user.displayName || user.email}</span>
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {dataError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs text-red-800">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{dataError}</span>
          </div>
        )}

        {activeSection === 'emergency' ? (
          <EmergencyMapView
            activePatient={activePatient}
            initialSearchAddress={emergencyAddressQuery}
            onClearInitialAddress={() => setEmergencyAddressQuery(null)}
          />
        ) : !authReady ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            Initializing caregiver workspace...
          </div>
        ) : !user ? (
          renderCareAuthGate()
        ) : patientsLoading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
            <div className="h-5 w-48 bg-slate-200 rounded" />
            <div className="h-24 bg-slate-100 rounded-lg" />
          </div>
        ) : patients.length === 0 || !activePatient ? (
          renderEmptyRosterState()
        ) : activeSection === 'rounds' ? (
          <TodayRoundsView
            patient={activePatient}
            scheduleItems={scheduleItems}
            loading={medicationsLoading}
            now={now}
            soundEnabled={soundEnabled}
            notificationsEnabled={notificationsEnabled}
            onToggleSound={() => setSoundEnabled((s) => !s)}
            onRequestNotifications={() => void handleRequestNotifications()}
            onRecordDose={handleRecordDose}
            onClearLog={handleClearLog}
            onSnooze={handleSnooze}
            onOpenAddMedication={() => {
              setEditingMedication(null);
              setMedModalOpen(true);
            }}
          />
        ) : activeSection === 'medications' ? (
          <MedicationsView
            patient={activePatient}
            medications={medications}
            loading={medicationsLoading}
            onAddMedication={() => {
              setEditingMedication(null);
              setMedModalOpen(true);
            }}
            onEditMedication={(med) => {
              setEditingMedication(med);
              setMedModalOpen(true);
            }}
            onToggleActive={async (med) => {
              await updateMedication(activePatient.id, med.id, {
                name: med.name,
                dosage: med.dosage,
                form: med.form,
                instructions: med.instructions,
                scheduledTimes: med.scheduledTimes,
                supplyCount: med.supplyCount,
                prescriber: med.prescriber,
                active: !med.active,
              });
            }}
            onRefillSupply={async (med, addAmount) => {
              await adjustMedicationSupply(
                activePatient.id,
                med.id,
                med.supplyCount + addAmount
              );
            }}
            onDeleteMedication={async (med) => {
              await deleteMedication(activePatient.id, med.id);
            }}
          />
        ) : (
          <PatientsView
            patients={patients}
            selectedPatientId={activePatient.id}
            onSelectPatient={(id) => {
              setSelectedPatientId(id);
              setActiveSection('rounds');
            }}
            onAddPatient={() => {
              setEditingPatient(null);
              setPatientModalOpen(true);
            }}
            onEditPatient={(p) => {
              setEditingPatient(p);
              setPatientModalOpen(true);
            }}
            onDeletePatient={handleDeletePatient}
            onFindHospitalsForPatient={(p) => {
              setSelectedPatientId(p.id);
              if (p.address) {
                setEmergencyAddressQuery(p.address);
              }
              setActiveSection('emergency');
            }}
          />
        )}
      </main>

      {/* Quiet Clinical Footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              VitalRound Caregiver Support · Always verify prescriptions with a licensed clinician.
            </span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 underline"
            >
              Google Maps End User Terms
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-900 underline"
            >
              Privacy Policy
            </a>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <PatientModal
        open={patientModalOpen}
        initialPatient={editingPatient}
        onClose={() => setPatientModalOpen(false)}
        onSave={handleSavePatient}
      />

      <MedicationModal
        open={medModalOpen}
        initialMedication={editingMedication}
        onClose={() => setMedModalOpen(false)}
        onSave={handleSaveMedication}
      />
    </div>
  );
}
