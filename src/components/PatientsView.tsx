import React, { useState } from 'react';
import { Edit2, MapPin, Phone, Plus, Trash2, UserCheck } from 'lucide-react';
import { Patient } from '../types';

interface PatientsViewProps {
  patients: Patient[];
  selectedPatientId: string | null;
  onSelectPatient: (patientId: string) => void;
  onAddPatient: () => void;
  onEditPatient: (patient: Patient) => void;
  onDeletePatient: (patient: Patient) => Promise<void>;
  onFindHospitalsForPatient: (patient: Patient) => void;
}

export const PatientsView: React.FC<PatientsViewProps> = ({
  patients,
  selectedPatientId,
  onSelectPatient,
  onAddPatient,
  onEditPatient,
  onDeletePatient,
  onFindHospitalsForPatient,
}) => {
  const [confirmDelete, setConfirmDelete] = useState<Patient | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await onDeletePatient(confirmDelete);
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Patient Care Profiles</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Maintain allergies, physician contacts, home addresses, and emergency details for each patient.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddPatient}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Patient
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {patients.map((patient) => {
          const isSelected = patient.id === selectedPatientId;
          const initials = patient.fullName
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase())
            .join('');

          return (
            <article
              key={patient.id}
              className={`bg-white rounded-xl p-5 border transition-colors flex flex-col justify-between gap-4 ${
                isSelected ? 'border-teal-600 ring-1 ring-teal-600/20' : 'border-slate-200'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center text-sm font-semibold shrink-0 ${
                        isSelected
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {initials || 'PT'}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-slate-900 truncate">
                        {patient.fullName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Age <span className="font-mono tabular-nums">{patient.age}</span>
                        {patient.bloodType ? ` · Blood ${patient.bloodType}` : ''}
                        {patient.primaryPhysician ? ` · ${patient.primaryPhysician}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEditPatient(patient)}
                      title="Edit patient profile"
                      className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(patient)}
                      title="Remove patient"
                      className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <dl className="grid grid-cols-1 gap-2 text-xs pt-2 border-t border-slate-100">
                  <div>
                    <dt className="text-slate-400">Allergies</dt>
                    <dd className="text-slate-800 font-medium mt-0.5">
                      {patient.allergies || 'No known allergies recorded'}
                    </dd>
                  </div>
                  {patient.address && (
                    <div>
                      <dt className="text-slate-400">Home Address</dt>
                      <dd className="text-slate-700 mt-0.5">{patient.address}</dd>
                    </div>
                  )}
                  {(patient.emergencyContactName || patient.emergencyContactPhone) && (
                    <div>
                      <dt className="text-slate-400">Emergency Contact</dt>
                      <dd className="text-slate-800 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{patient.emergencyContactName || 'Contact'}</span>
                        {patient.emergencyContactPhone && (
                          <a
                            href={`tel:${patient.emergencyContactPhone}`}
                            className="inline-flex items-center gap-1 font-mono tabular-nums text-teal-700 hover:underline"
                          >
                            <Phone className="w-3 h-3" />
                            {patient.emergencyContactPhone}
                          </a>
                        )}
                      </dd>
                    </div>
                  )}
                  {patient.notes && (
                    <div>
                      <dt className="text-slate-400">Care Notes</dt>
                      <dd className="text-slate-600 mt-0.5">{patient.notes}</dd>
                    </div>
                  )}
                </dl>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onSelectPatient(patient.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-teal-50 text-teal-800 border border-teal-200'
                      : 'bg-slate-900 text-white hover:bg-slate-800'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {isSelected ? 'Active Patient' : 'Switch to Patient'}
                </button>

                <button
                  type="button"
                  onClick={() => onFindHospitalsForPatient(patient)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Nearby Hospitals
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <h3 className="text-base font-semibold text-slate-900">
              Delete Patient Profile
            </h3>
            <p className="text-sm text-slate-600">
              Are you sure you want to remove <span className="font-semibold text-slate-900">{confirmDelete.fullName}</span> from your patient roster?
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {deleting ? 'Deleting...' : 'Delete Patient'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
