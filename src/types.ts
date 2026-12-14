export const MEDICATION_FORMS = [
  'Tablet',
  'Capsule',
  'Liquid',
  'Injection',
  'Inhaler',
  'Topical',
  'Drops',
  'Patch',
] as const;

export type MedicationForm = (typeof MEDICATION_FORMS)[number];

/**
 * Validation Synchronicity constants matching firebase-blueprint.json verbatim
 */
export const FIELD_LIMITS = {
  idMaxLength: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  displayNameMaxLength: 100,
  fullNameMaxLength: 100,
  ageMin: 0,
  ageMax: 130,
  bloodTypeMaxLength: 12,
  allergiesMaxLength: 300,
  primaryPhysicianMaxLength: 120,
  emergencyContactNameMaxLength: 100,
  emergencyContactPhoneMaxLength: 30,
  addressMaxLength: 240,
  notesMaxLength: 500,
  medicationNameMaxLength: 120,
  dosageMaxLength: 60,
  instructionsMaxLength: 240,
  prescriberMaxLength: 100,
  scheduledTimesMin: 1,
  scheduledTimesMax: 8,
  timePattern: /^[0-2][0-9]:[0-5][0-9]$/,
  dateKeyPattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  supplyCountMin: 0,
  supplyCountMax: 10000,
  doseNoteMaxLength: 240,
} as const;

export interface Patient {
  id: string;
  caregiverId: string;
  fullName: string;
  age: number;
  bloodType?: string;
  allergies?: string;
  primaryPhysician?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  address?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PatientInput {
  fullName: string;
  age: number;
  bloodType?: string;
  allergies?: string;
  primaryPhysician?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  address?: string;
  notes?: string;
}

export interface Medication {
  id: string;
  caregiverId: string;
  patientId: string;
  name: string;
  dosage: string;
  form: MedicationForm;
  instructions?: string;
  scheduledTimes: string[];
  supplyCount: number;
  prescriber?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicationInput {
  name: string;
  dosage: string;
  form: MedicationForm;
  instructions?: string;
  scheduledTimes: string[];
  supplyCount: number;
  prescriber?: string;
  active: boolean;
}

export type DoseStatus = 'taken' | 'skipped';

export interface DoseLog {
  id: string;
  caregiverId: string;
  patientId: string;
  medicationId: string;
  medicationName: string;
  dosage: string;
  dateKey: string;
  scheduledTime: string;
  status: DoseStatus;
  note?: string;
  loggedAt?: unknown;
}

export type ComputedDoseState = 'taken' | 'skipped' | 'overdue' | 'due' | 'upcoming';

export type DayPeriod = 'Morning' | 'Midday' | 'Evening' | 'Night';

export interface ScheduledDoseItem {
  key: string;
  medication: Medication;
  scheduledTime: string;
  period: DayPeriod;
  state: ComputedDoseState;
  minutesDelta: number; // positive = minutes until dose, negative = minutes past scheduled time
  log?: DoseLog;
}

export type AppSection = 'rounds' | 'medications' | 'patients' | 'emergency';

export interface LatLngLiteral {
  lat: number;
  lng: number;
}

export interface HospitalPlace {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: LatLngLiteral;
  nationalPhoneNumber?: string;
  openNow?: boolean | null;
  businessStatus?: string;
  googleMapsURI?: string;
  distanceMeters?: number;
}

export function sanitizeText(value: string | undefined, maxLength: number): string {
  return (value ?? '').trim().slice(0, maxLength);
}

export function isValidTimeString(time: string): boolean {
  if (!FIELD_LIMITS.timePattern.test(time)) return false;
  const [h, m] = time.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}
