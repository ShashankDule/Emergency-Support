import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { FIELD_LIMITS, Patient, PatientInput } from '../types';

interface PatientModalProps {
  open: boolean;
  initialPatient?: Patient | null;
  onClose: () => void;
  onSave: (input: PatientInput) => Promise<void>;
}

export const PatientModal: React.FC<PatientModalProps> = ({
  open,
  initialPatient,
  onClose,
  onSave,
}) => {
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('70');
  const [bloodType, setBloodType] = useState('');
  const [allergies, setAllergies] = useState('');
  const [primaryPhysician, setPrimaryPhysician] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialPatient) {
      setFullName(initialPatient.fullName);
      setAge(String(initialPatient.age));
      setBloodType(initialPatient.bloodType ?? '');
      setAllergies(initialPatient.allergies ?? '');
      setPrimaryPhysician(initialPatient.primaryPhysician ?? '');
      setEmergencyContactName(initialPatient.emergencyContactName ?? '');
      setEmergencyContactPhone(initialPatient.emergencyContactPhone ?? '');
      setAddress(initialPatient.address ?? '');
      setNotes(initialPatient.notes ?? '');
    } else {
      setFullName('');
      setAge('72');
      setBloodType('');
      setAllergies('');
      setPrimaryPhysician('');
      setEmergencyContactName('');
      setEmergencyContactPhone('');
      setAddress('');
      setNotes('');
    }
    setError(null);
  }, [open, initialPatient]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!fullName.trim()) {
      setError('Patient full name is required.');
      return;
    }
    const parsedAge = Number(age);
    if (Number.isNaN(parsedAge) || parsedAge < FIELD_LIMITS.ageMin || parsedAge > FIELD_LIMITS.ageMax) {
      setError(`Age must be between ${FIELD_LIMITS.ageMin} and ${FIELD_LIMITS.ageMax}.`);
      return;
    }
    setSaving(true);
    try {
      await onSave({
        fullName: fullName.trim(),
        age: parsedAge,
        bloodType: bloodType.trim(),
        allergies: allergies.trim(),
        primaryPhysician: primaryPhysician.trim(),
        emergencyContactName: emergencyContactName.trim(),
        emergencyContactPhone: emergencyContactPhone.trim(),
        address: address.trim(),
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save patient.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="patient-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
          <h2 id="patient-modal-title" className="text-base font-semibold text-slate-900">
            {initialPatient ? 'Edit Patient Profile' : 'Add Patient Profile'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.fullNameMaxLength}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Suresh Deshmukh"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Age *
              </label>
              <input
                type="number"
                required
                min={FIELD_LIMITS.ageMin}
                max={FIELD_LIMITS.ageMax}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Blood Type
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.bloodTypeMaxLength}
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value)}
                placeholder="e.g., O+, A-"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Primary Physician
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.primaryPhysicianMaxLength}
                value={primaryPhysician}
                onChange={(e) => setPrimaryPhysician(e.target.value)}
                placeholder="e.g., Dr. Anjali Kulkarni"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Known Allergies
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.allergiesMaxLength}
              value={allergies}
              onChange={(e) => setAllergies(e.target.value)}
              placeholder="e.g., Penicillin, Sulfa drugs"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Emergency Contact Name
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.emergencyContactNameMaxLength}
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                placeholder="e.g., Rohan Deshmukh (Son)"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Emergency Phone
              </label>
              <input
                type="tel"
                maxLength={FIELD_LIMITS.emergencyContactPhoneMaxLength}
                value={emergencyContactPhone}
                onChange={(e) => setEmergencyContactPhone(e.target.value)}
                placeholder="+91 98230 45120"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Patient Home / Care Address
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.addressMaxLength}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g., Ramdaspeth, Nagpur, Maharashtra 440010, India"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Care Instructions & Notes
            </label>
            <textarea
              rows={3}
              maxLength={FIELD_LIMITS.notesMaxLength}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Important mobility, vitals, or administration notes..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {saving ? 'Saving...' : initialPatient ? 'Save Changes' : 'Create Patient'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
