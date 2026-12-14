import React, { useState } from 'react';
import { Edit2, Pause, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Medication, MedicationInput, Patient } from '../types';
import { formatTime12h } from '../utils/schedule';

interface MedicationsViewProps {
  patient: Patient;
  medications: Medication[];
  loading: boolean;
  onAddMedication: () => void;
  onEditMedication: (med: Medication) => void;
  onToggleActive: (med: Medication) => Promise<void>;
  onRefillSupply: (med: Medication, addAmount: number) => Promise<void>;
  onDeleteMedication: (med: Medication) => Promise<void>;
}

export const MedicationsView: React.FC<MedicationsViewProps> = ({
  patient,
  medications,
  loading,
  onAddMedication,
  onEditMedication,
  onToggleActive,
  onRefillSupply,
  onDeleteMedication,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteMed, setConfirmDeleteMed] = useState<Medication | null>(null);

  const handleAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Medication Regimen · {patient.fullName}
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Manage daily dosing times, supply inventory, and clinical administration notes.
          </p>
        </div>
        <button
          type="button"
          onClick={onAddMedication}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Medication
        </button>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 bg-slate-100 rounded-lg" />
          ))}
        </div>
      ) : medications.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h3 className="text-base font-semibold text-slate-900">
            No Prescriptions Configured
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Add medications with their daily dosing schedule and remaining pill count to populate {patient.fullName}&apos;s daily rounds.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onAddMedication}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add First Medication
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Medication</th>
                  <th className="py-3 px-4">Schedule</th>
                  <th className="py-3 px-4">Instructions</th>
                  <th className="py-3 px-4 text-right">Supply</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {medications.map((med) => {
                  const lowSupply = med.supplyCount <= 7;
                  const isBusy = busyId === med.id;
                  return (
                    <tr key={med.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-4 align-top">
                        <p className="font-semibold text-slate-900">{med.name}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          <span className="font-mono tabular-nums">{med.dosage}</span> · {med.form}
                          {med.prescriber ? ` · ${med.prescriber}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <p className="text-xs font-mono tabular-nums text-slate-700">
                          {med.scheduledTimes.map(formatTime12h).join(' · ')}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top max-w-xs">
                        <p className="text-xs text-slate-600 line-clamp-2">
                          {med.instructions || 'No special instructions'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top text-right">
                        <div className="inline-flex flex-col items-end gap-1">
                          <span
                            className={`text-xs font-semibold font-mono tabular-nums ${
                              lowSupply ? 'text-amber-700' : 'text-slate-900'
                            }`}
                          >
                            {med.supplyCount} units
                          </span>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAction(med.id, () => onRefillSupply(med, 30))}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
                          >
                            <RefreshCw className="w-3 h-3" />
                            +30 Refill
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <span
                          className={`text-xs font-medium whitespace-nowrap ${
                            med.active ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {med.active ? 'Active' : 'Paused'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleAction(med.id, () => onToggleActive(med))}
                            title={med.active ? 'Pause schedule' : 'Resume schedule'}
                            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            {med.active ? (
                              <Pause className="w-4 h-4" />
                            ) : (
                              <Play className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => onEditMedication(med)}
                            title="Edit medication"
                            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteMed(med)}
                            title="Delete medication"
                            className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {confirmDeleteMed && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg">
            <h3 className="text-base font-semibold text-slate-900">
              Remove Medication
            </h3>
            <p className="text-sm text-slate-600">
              Remove <span className="font-semibold text-slate-900">{confirmDeleteMed.name}</span> from{' '}
              {patient.fullName}&apos;s regimen? Historical dose logs remain preserved.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteMed(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === confirmDeleteMed.id}
                onClick={() =>
                  void handleAction(confirmDeleteMed.id, async () => {
                    await onDeleteMedication(confirmDeleteMed);
                    setConfirmDeleteMed(null);
                  })
                }
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Delete Medication
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export type { MedicationInput };
