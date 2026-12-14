import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  FIELD_LIMITS,
  isValidTimeString,
  MEDICATION_FORMS,
  Medication,
  MedicationForm,
  MedicationInput,
} from '../types';

interface MedicationModalProps {
  open: boolean;
  initialMedication?: Medication | null;
  onClose: () => void;
  onSave: (input: MedicationInput) => Promise<void>;
}

export const MedicationModal: React.FC<MedicationModalProps> = ({
  open,
  initialMedication,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('');
  const [form, setForm] = useState<MedicationForm>('Tablet');
  const [instructions, setInstructions] = useState('');
  const [prescriber, setPrescriber] = useState('');
  const [supplyCount, setSupplyCount] = useState('30');
  const [scheduledTimes, setScheduledTimes] = useState<string[]>(['08:00']);
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialMedication) {
      setName(initialMedication.name);
      setDosage(initialMedication.dosage);
      setForm(initialMedication.form);
      setInstructions(initialMedication.instructions ?? '');
      setPrescriber(initialMedication.prescriber ?? '');
      setSupplyCount(String(initialMedication.supplyCount));
      setScheduledTimes(
        initialMedication.scheduledTimes.length > 0
          ? initialMedication.scheduledTimes
          : ['08:00']
      );
      setActive(initialMedication.active);
    } else {
      setName('');
      setDosage('');
      setForm('Tablet');
      setInstructions('');
      setPrescriber('');
      setSupplyCount('30');
      setScheduledTimes(['08:00']);
      setActive(true);
    }
    setError(null);
  }, [open, initialMedication]);

  if (!open) return null;

  const handleAddTime = () => {
    if (scheduledTimes.length >= FIELD_LIMITS.scheduledTimesMax) return;
    const defaults = ['08:00', '12:00', '18:00', '21:00', '10:00', '14:00', '16:00', '22:00'];
    const next = defaults.find((d) => !scheduledTimes.includes(d)) ?? '12:00';
    setScheduledTimes([...scheduledTimes, next]);
  };

  const handleTimeChange = (idx: number, val: string) => {
    const next = [...scheduledTimes];
    next[idx] = val;
    setScheduledTimes(next);
  };

  const handleRemoveTime = (idx: number) => {
    if (scheduledTimes.length <= 1) return;
    setScheduledTimes(scheduledTimes.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !dosage.trim()) {
      setError('Medication name and dosage are required.');
      return;
    }
    const validTimes = Array.from(
      new Set(scheduledTimes.map((t) => t.trim()).filter(isValidTimeString))
    ).sort();
    if (validTimes.length < FIELD_LIMITS.scheduledTimesMin) {
      setError('Enter at least one valid 24-hour time (HH:MM).');
      return;
    }

    const parsedSupply = Number(supplyCount);
    if (
      Number.isNaN(parsedSupply) ||
      parsedSupply < FIELD_LIMITS.supplyCountMin ||
      parsedSupply > FIELD_LIMITS.supplyCountMax
    ) {
      setError(`Supply count must be between ${FIELD_LIMITS.supplyCountMin} and ${FIELD_LIMITS.supplyCountMax}.`);
      return;
    }

    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        dosage: dosage.trim(),
        form,
        instructions: instructions.trim(),
        prescriber: prescriber.trim(),
        supplyCount: parsedSupply,
        scheduledTimes: validTimes,
        active,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save medication.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="med-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
          <h2 id="med-modal-title" className="text-base font-semibold text-slate-900">
            {initialMedication ? 'Edit Medication' : 'Add Medication'}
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Medication Name *
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.medicationNameMaxLength}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Metoprolol Succinate"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Dosage *
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.dosageMaxLength}
                value={dosage}
                onChange={(e) => setDosage(e.target.value)}
                placeholder="e.g., 50 mg"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Form
              </label>
              <select
                value={form}
                onChange={(e) => setForm(e.target.value as MedicationForm)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              >
                {MEDICATION_FORMS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Supply Count
              </label>
              <input
                type="number"
                min={FIELD_LIMITS.supplyCountMin}
                max={FIELD_LIMITS.supplyCountMax}
                value={supplyCount}
                onChange={(e) => setSupplyCount(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Daily Schedule Times (max {FIELD_LIMITS.scheduledTimesMax}) *
              </label>
              {scheduledTimes.length < FIELD_LIMITS.scheduledTimesMax && (
                <button
                  type="button"
                  onClick={handleAddTime}
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Time
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {scheduledTimes.map((time, idx) => (
                <div key={idx} className="flex items-center gap-1">
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => handleTimeChange(idx, e.target.value)}
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                  />
                  {scheduledTimes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveTime(idx)}
                      aria-label="Remove time"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Prescriber
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.prescriberMaxLength}
              value={prescriber}
              onChange={(e) => setPrescriber(e.target.value)}
              placeholder="e.g., Dr. Anjali Kulkarni"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Administration Instructions
            </label>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.instructionsMaxLength}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g., Take with breakfast; check blood pressure prior to dose."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            Active in daily medication schedule
          </label>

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
              {saving ? 'Saving...' : initialMedication ? 'Save Medication' : 'Add Medication'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
