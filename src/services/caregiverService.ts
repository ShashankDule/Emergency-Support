import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  DoseLog,
  DoseStatus,
  FIELD_LIMITS,
  isValidTimeString,
  MEDICATION_FORMS,
  Medication,
  MedicationInput,
  Patient,
  PatientInput,
  sanitizeText,
} from '../types';
import { buildDoseLogId, getTodayDateKey } from '../utils/schedule';

function normalizeOptionalString(val: string | undefined, maxLen: number): string | undefined {
  const cleaned = sanitizeText(val, maxLen);
  return cleaned.length > 0 ? cleaned : undefined;
}

export async function upsertCaregiverProfile(
  uid: string,
  displayName: string
): Promise<void> {
  const path = `caregivers/${uid}`;
  const docRef = doc(db, 'caregivers', uid);
  const cleanName = sanitizeText(displayName, FIELD_LIMITS.displayNameMaxLength) || 'Caregiver';
  try {
    const snap = await getDoc(docRef);
    if (!snap.exists()) {
      await setDoc(docRef, {
        uid,
        displayName: cleanName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribePatients(
  uid: string,
  onData: (patients: Patient[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = 'patients';
  const q = query(
    collection(db, path),
    where('caregiverId', '==', uid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: Patient[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          caregiverId: String(data.caregiverId ?? ''),
          fullName: String(data.fullName ?? ''),
          age: Number(data.age ?? 0),
          bloodType: data.bloodType ? String(data.bloodType) : undefined,
          allergies: data.allergies ? String(data.allergies) : undefined,
          primaryPhysician: data.primaryPhysician ? String(data.primaryPhysician) : undefined,
          emergencyContactName: data.emergencyContactName ? String(data.emergencyContactName) : undefined,
          emergencyContactPhone: data.emergencyContactPhone ? String(data.emergencyContactPhone) : undefined,
          address: data.address ? String(data.address) : undefined,
          notes: data.notes ? String(data.notes) : undefined,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      list.sort((a, b) => a.fullName.localeCompare(b.fullName));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

function buildPatientDocFields(input: PatientInput) {
  const fullName = sanitizeText(input.fullName, FIELD_LIMITS.fullNameMaxLength);
  if (!fullName) {
    throw new Error('Patient full name is required.');
  }
  const parsedAge = Math.min(
    FIELD_LIMITS.ageMax,
    Math.max(FIELD_LIMITS.ageMin, Math.round(Number(input.age) || 0))
  );

  const payload: Record<string, unknown> = {
    fullName,
    age: parsedAge,
  };

  const bloodType = normalizeOptionalString(input.bloodType, FIELD_LIMITS.bloodTypeMaxLength);
  if (bloodType) payload.bloodType = bloodType;

  const allergies = normalizeOptionalString(input.allergies, FIELD_LIMITS.allergiesMaxLength);
  if (allergies) payload.allergies = allergies;

  const primaryPhysician = normalizeOptionalString(
    input.primaryPhysician,
    FIELD_LIMITS.primaryPhysicianMaxLength
  );
  if (primaryPhysician) payload.primaryPhysician = primaryPhysician;

  const emergencyContactName = normalizeOptionalString(
    input.emergencyContactName,
    FIELD_LIMITS.emergencyContactNameMaxLength
  );
  if (emergencyContactName) payload.emergencyContactName = emergencyContactName;

  const emergencyContactPhone = normalizeOptionalString(
    input.emergencyContactPhone,
    FIELD_LIMITS.emergencyContactPhoneMaxLength
  );
  if (emergencyContactPhone) payload.emergencyContactPhone = emergencyContactPhone;

  const address = normalizeOptionalString(input.address, FIELD_LIMITS.addressMaxLength);
  if (address) payload.address = address;

  const notes = normalizeOptionalString(input.notes, FIELD_LIMITS.notesMaxLength);
  if (notes) payload.notes = notes;

  return payload;
}

export async function createPatient(uid: string, input: PatientInput): Promise<string> {
  const ref = doc(collection(db, 'patients'));
  const path = `patients/${ref.id}`;
  try {
    const fields = buildPatientDocFields(input);
    await setDoc(ref, {
      ...fields,
      caregiverId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePatient(
  patientId: string,
  input: PatientInput
): Promise<void> {
  const path = `patients/${patientId}`;
  try {
    const fields = buildPatientDocFields(input);
    await updateDoc(doc(db, 'patients', patientId), {
      fullName: fields.fullName,
      age: fields.age,
      bloodType: fields.bloodType ?? '',
      allergies: fields.allergies ?? '',
      primaryPhysician: fields.primaryPhysician ?? '',
      emergencyContactName: fields.emergencyContactName ?? '',
      emergencyContactPhone: fields.emergencyContactPhone ?? '',
      address: fields.address ?? '',
      notes: fields.notes ?? '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePatient(patientId: string): Promise<void> {
  const path = `patients/${patientId}`;
  try {
    await deleteDoc(doc(db, 'patients', patientId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMedications(
  uid: string,
  patientId: string,
  onData: (meds: Medication[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `patients/${patientId}/medications`;
  const q = query(
    collection(db, path),
    where('caregiverId', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const meds: Medication[] = snapshot.docs.map((d) => {
        const data = d.data();
        const form = MEDICATION_FORMS.includes(data.form) ? data.form : 'Tablet';
        return {
          id: d.id,
          caregiverId: String(data.caregiverId ?? ''),
          patientId: String(data.patientId ?? patientId),
          name: String(data.name ?? ''),
          dosage: String(data.dosage ?? ''),
          form,
          instructions: data.instructions ? String(data.instructions) : undefined,
          scheduledTimes: Array.isArray(data.scheduledTimes)
            ? data.scheduledTimes.map((t) => String(t)).filter(isValidTimeString)
            : [],
          supplyCount: Number(data.supplyCount ?? 0),
          prescriber: data.prescriber ? String(data.prescriber) : undefined,
          active: Boolean(data.active),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      meds.sort((a, b) => a.name.localeCompare(b.name));
      onData(meds);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

function buildMedicationDocFields(input: MedicationInput) {
  const name = sanitizeText(input.name, FIELD_LIMITS.medicationNameMaxLength);
  const dosage = sanitizeText(input.dosage, FIELD_LIMITS.dosageMaxLength);
  if (!name || !dosage) {
    throw new Error('Medication name and dosage are required.');
  }

  const form = MEDICATION_FORMS.includes(input.form) ? input.form : 'Tablet';
  const uniqueTimes = Array.from(
    new Set(input.scheduledTimes.map((t) => t.trim()).filter(isValidTimeString))
  )
    .sort()
    .slice(0, FIELD_LIMITS.scheduledTimesMax);

  if (uniqueTimes.length < FIELD_LIMITS.scheduledTimesMin) {
    throw new Error('At least one valid scheduled time (HH:MM) is required.');
  }

  const supplyCount = Math.min(
    FIELD_LIMITS.supplyCountMax,
    Math.max(FIELD_LIMITS.supplyCountMin, Math.round(Number(input.supplyCount) || 0))
  );

  const payload: Record<string, unknown> = {
    name,
    dosage,
    form,
    scheduledTimes: uniqueTimes,
    supplyCount,
    active: Boolean(input.active),
  };

  const instructions = normalizeOptionalString(
    input.instructions,
    FIELD_LIMITS.instructionsMaxLength
  );
  if (instructions) payload.instructions = instructions;

  const prescriber = normalizeOptionalString(
    input.prescriber,
    FIELD_LIMITS.prescriberMaxLength
  );
  if (prescriber) payload.prescriber = prescriber;

  return payload;
}

export async function createMedication(
  uid: string,
  patientId: string,
  input: MedicationInput
): Promise<string> {
  const colPath = `patients/${patientId}/medications`;
  const ref = doc(collection(db, colPath));
  try {
    const fields = buildMedicationDocFields(input);
    await setDoc(ref, {
      ...fields,
      caregiverId: uid,
      patientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colPath}/${ref.id}`);
  }
}

export async function updateMedication(
  patientId: string,
  medicationId: string,
  input: MedicationInput
): Promise<void> {
  const path = `patients/${patientId}/medications/${medicationId}`;
  try {
    const fields = buildMedicationDocFields(input);
    await updateDoc(doc(db, path), {
      name: fields.name,
      dosage: fields.dosage,
      form: fields.form,
      instructions: fields.instructions ?? '',
      scheduledTimes: fields.scheduledTimes,
      supplyCount: fields.supplyCount,
      prescriber: fields.prescriber ?? '',
      active: fields.active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adjustMedicationSupply(
  patientId: string,
  medicationId: string,
  newSupplyCount: number
): Promise<void> {
  const path = `patients/${patientId}/medications/${medicationId}`;
  const clamped = Math.min(
    FIELD_LIMITS.supplyCountMax,
    Math.max(FIELD_LIMITS.supplyCountMin, Math.round(newSupplyCount))
  );
  try {
    await updateDoc(doc(db, path), {
      supplyCount: clamped,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMedication(
  patientId: string,
  medicationId: string
): Promise<void> {
  const path = `patients/${patientId}/medications/${medicationId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeDoseLogsForDate(
  uid: string,
  patientId: string,
  dateKey: string,
  onData: (logs: DoseLog[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `patients/${patientId}/doseLogs`;
  const q = query(
    collection(db, path),
    where('caregiverId', '==', uid),
    where('dateKey', '==', dateKey),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const logs: DoseLog[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          caregiverId: String(data.caregiverId ?? ''),
          patientId: String(data.patientId ?? patientId),
          medicationId: String(data.medicationId ?? ''),
          medicationName: String(data.medicationName ?? ''),
          dosage: String(data.dosage ?? ''),
          dateKey: String(data.dateKey ?? dateKey),
          scheduledTime: String(data.scheduledTime ?? ''),
          status: data.status === 'skipped' ? 'skipped' : 'taken',
          note: data.note ? String(data.note) : undefined,
          loggedAt: data.loggedAt,
        };
      });
      onData(logs);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function recordDoseAction(params: {
  uid: string;
  patientId: string;
  medication: Medication;
  dateKey: string;
  scheduledTime: string;
  status: DoseStatus;
  existingLog?: DoseLog;
  note?: string;
}): Promise<void> {
  const { uid, patientId, medication, dateKey, scheduledTime, status, existingLog, note } = params;
  const logId = buildDoseLogId(dateKey, medication.id, scheduledTime);
  const logPath = `patients/${patientId}/doseLogs/${logId}`;
  const medPath = `patients/${patientId}/medications/${medication.id}`;

  try {
    const batch = writeBatch(db);
    const cleanNote = sanitizeText(note, FIELD_LIMITS.doseNoteMaxLength);

    if (existingLog) {
      batch.update(doc(db, logPath), {
        status,
        note: cleanNote,
        loggedAt: serverTimestamp(),
      });
    } else {
      const payload: Record<string, unknown> = {
        caregiverId: uid,
        patientId,
        medicationId: medication.id,
        medicationName: sanitizeText(medication.name, FIELD_LIMITS.medicationNameMaxLength),
        dosage: sanitizeText(medication.dosage, FIELD_LIMITS.dosageMaxLength),
        dateKey,
        scheduledTime,
        status,
        loggedAt: serverTimestamp(),
      };
      if (cleanNote) {
        payload.note = cleanNote;
      }
      batch.set(doc(db, logPath), payload);
    }

    // Adjust supply count only when transitioning to/from 'taken'
    const wasTaken = existingLog?.status === 'taken';
    const isTaken = status === 'taken';
    if (!wasTaken && isTaken && medication.supplyCount > 0) {
      batch.update(doc(db, medPath), {
        supplyCount: Math.max(0, medication.supplyCount - 1),
        updatedAt: serverTimestamp(),
      });
    } else if (wasTaken && !isTaken) {
      batch.update(doc(db, medPath), {
        supplyCount: Math.min(FIELD_LIMITS.supplyCountMax, medication.supplyCount + 1),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, logPath);
  }
}

export async function clearDoseLog(params: {
  patientId: string;
  medication: Medication;
  existingLog: DoseLog;
}): Promise<void> {
  const { patientId, medication, existingLog } = params;
  const logPath = `patients/${patientId}/doseLogs/${existingLog.id}`;
  const medPath = `patients/${patientId}/medications/${medication.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, logPath));
    if (existingLog.status === 'taken') {
      batch.update(doc(db, medPath), {
        supplyCount: Math.min(FIELD_LIMITS.supplyCountMax, medication.supplyCount + 1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, logPath);
  }
}

/**
 * Explicit user-triggered sample schedule seeder (<= 6 docs, never called automatically).
 */
export async function seedSampleCareData(uid: string): Promise<string> {
  const batch = writeBatch(db);
  const patientRef = doc(collection(db, 'patients'));
  const patientId = patientRef.id;

  batch.set(patientRef, {
    caregiverId: uid,
    fullName: 'Suresh Deshmukh',
    age: 74,
    bloodType: 'B+',
    allergies: 'Penicillin, Sulfa drugs',
    primaryPhysician: 'Dr. Anjali Kulkarni, MD',
    emergencyContactName: 'Rohan Deshmukh (Son)',
    emergencyContactPhone: '+91 98230 45120',
    address: 'Plot 24, Ramdaspeth, Central Bazar Road, Nagpur, Maharashtra 440010, India',
    notes: 'Monitor morning blood pressure before administering Metoprolol. Prefers warm water with tablets.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const now = new Date();
  const curHour = now.getHours();
  const pad = (n: number) => String((n + 24) % 24).padStart(2, '0');
  const dueSoonTime = `${pad(curHour)}:${String(now.getMinutes()).padStart(2, '0')}`;
  const earlierTime = `${pad(curHour - 1)}:00`;
  const laterTime = `${pad(curHour + 3)}:00`;

  const sampleMeds = [
    {
      name: 'Metoprolol Succinate',
      dosage: '50 mg',
      form: 'Tablet',
      instructions: 'Take with breakfast; check resting pulse prior to dose.',
      scheduledTimes: ['08:00', laterTime].sort(),
      supplyCount: 24,
      prescriber: 'Dr. Anjali Kulkarni',
      active: true,
    },
    {
      name: 'Telmisartan',
      dosage: '40 mg',
      form: 'Tablet',
      instructions: 'Daily blood pressure maintenance. Ensure adequate hydration.',
      scheduledTimes: [dueSoonTime],
      supplyCount: 18,
      prescriber: 'Dr. Anjali Kulkarni',
      active: true,
    },
    {
      name: 'Metformin SR',
      dosage: '500 mg',
      form: 'Tablet',
      instructions: 'Take with evening meal to minimize GI upset.',
      scheduledTimes: [earlierTime, '20:00'].sort(),
      supplyCount: 7,
      prescriber: 'Dr. Vivek Joshi',
      active: true,
    },
    {
      name: 'Atorvastatin',
      dosage: '20 mg',
      form: 'Tablet',
      instructions: 'Administer at bedtime.',
      scheduledTimes: ['21:30'],
      supplyCount: 30,
      prescriber: 'Dr. Anjali Kulkarni',
      active: true,
    },
  ];

  const todayKey = getTodayDateKey(now);
  let firstMedRefId = '';

  sampleMeds.forEach((med, idx) => {
    const medRef = doc(collection(db, `patients/${patientId}/medications`));
    if (idx === 0) firstMedRefId = medRef.id;
    batch.set(medRef, {
      ...med,
      caregiverId: uid,
      patientId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  if (firstMedRefId) {
    const firstTime = sampleMeds[0].scheduledTimes[0];
    const logId = buildDoseLogId(todayKey, firstMedRefId, firstTime);
    batch.set(doc(db, `patients/${patientId}/doseLogs/${logId}`), {
      caregiverId: uid,
      patientId,
      medicationId: firstMedRefId,
      medicationName: sampleMeds[0].name,
      dosage: sampleMeds[0].dosage,
      dateKey: todayKey,
      scheduledTime: firstTime,
      status: 'taken',
      note: 'BP 124/78 mmHg prior to dose.',
      loggedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return patientId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `patients/${patientId}`);
  }
}
