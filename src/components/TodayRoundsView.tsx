import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  Clock,
  Plus,
  RotateCcw,
  Search,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ComputedDoseState,
  DayPeriod,
  DoseLog,
  DoseStatus,
  Medication,
  Patient,
  ScheduledDoseItem,
} from '../types';
import { formatMinutesDelta, formatTime12h } from '../utils/schedule';

interface TodayRoundsViewProps {
  patient: Patient;
  scheduleItems: ScheduledDoseItem[];
  loading: boolean;
  now: Date;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  onToggleSound: () => void;
  onRequestNotifications: () => void;
  onRecordDose: (
    item: ScheduledDoseItem,
    status: DoseStatus,
    note?: string
  ) => Promise<void>;
  onClearLog: (medication: Medication, log: DoseLog) => Promise<void>;
  onSnooze: (key: string) => void;
  onOpenAddMedication: () => void;
}

type StatusFilter = 'all' | 'actionable' | 'upcoming' | 'completed';

const PERIOD_ORDER: DayPeriod[] = ['Morning', 'Midday', 'Evening', 'Night'];

export const TodayRoundsView: React.FC<TodayRoundsViewProps> = ({
  patient,
  scheduleItems,
  loading,
  now,
  soundEnabled,
  notificationsEnabled,
  onToggleSound,
  onRequestNotifications,
  onRecordDose,
  onClearLog,
  onSnooze,
  onOpenAddMedication,
}) => {
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [skippingItem, setSkippingItem] = useState<ScheduledDoseItem | null>(null);
  const [skipNote, setSkipNote] = useState('');

  const counts = useMemo(() => {
    let taken = 0;
    let actionable = 0;
    let overdue = 0;
    let upcoming = 0;
    for (const item of scheduleItems) {
      if (item.state === 'taken' || item.state === 'skipped') taken += 1;
      if (item.state === 'due') actionable += 1;
      if (item.state === 'overdue') {
        actionable += 1;
        overdue += 1;
      }
      if (item.state === 'upcoming') upcoming += 1;
    }
    return {
      total: scheduleItems.length,
      taken,
      actionable,
      overdue,
      upcoming,
    };
  }, [scheduleItems]);

  const urgentItems = useMemo(
    () =>
      scheduleItems.filter(
        (item) => item.state === 'overdue' || item.state === 'due'
      ),
    [scheduleItems]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scheduleItems.filter((item) => {
      if (filter === 'actionable' && item.state !== 'due' && item.state !== 'overdue') {
        return false;
      }
      if (filter === 'upcoming' && item.state !== 'upcoming') {
        return false;
      }
      if (filter === 'completed' && item.state !== 'taken' && item.state !== 'skipped') {
        return false;
      }
      if (q) {
        const hay = `${item.medication.name} ${item.medication.dosage} ${item.medication.instructions ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scheduleItems, filter, searchQuery]);

  const groupedByPeriod = useMemo(() => {
    const groups: Record<DayPeriod, ScheduledDoseItem[]> = {
      Morning: [],
      Midday: [],
      Evening: [],
      Night: [],
    };
    for (const item of filteredItems) {
      groups[item.period].push(item);
    }
    return groups;
  }, [filteredItems]);

  const handleMarkTaken = async (item: ScheduledDoseItem) => {
    setBusyKey(item.key);
    try {
      await onRecordDose(item, 'taken');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmSkip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skippingItem) return;
    setBusyKey(skippingItem.key);
    try {
      await onRecordDose(skippingItem, 'skipped', skipNote);
      setSkippingItem(null);
      setSkipNote('');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUndo = async (item: ScheduledDoseItem) => {
    if (!item.log) return;
    setBusyKey(item.key);
    try {
      await onClearLog(item.medication, item.log);
    } finally {
      setBusyKey(null);
    }
  };

  const renderStatusIndicator = (item: ScheduledDoseItem) => {
    const state: ComputedDoseState = item.state;
    if (state === 'taken') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <Check className="w-3.5 h-3.5 shrink-0" />
          Taken
        </span>
      );
    }
    if (state === 'skipped') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <SkipForward className="w-3.5 h-3.5 shrink-0" />
          Skipped
        </span>
      );
    }
    if (state === 'overdue') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          Overdue · <span className="font-mono tabular-nums">{formatMinutesDelta(item.minutesDelta)}</span>
        </span>
      );
    }
    if (state === 'due') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <BellRing className="w-3.5 h-3.5 shrink-0" />
          Due Now
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        In <span className="font-mono tabular-nums">{formatMinutesDelta(item.minutesDelta)}</span>
      </span>
    );
  };

  const currentClock = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-6">
      {/* Daily Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Scheduled Today</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {counts.total}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Active doses for {patient.fullName.split(' ')[0]}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Completed</p>
          <p className="mt-1.5 text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {counts.taken} / {counts.total}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {counts.total > 0
              ? `${Math.round((counts.taken / counts.total) * 100)}% daily progress`
              : 'No doses scheduled'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Due or Overdue</p>
          <p
            className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
              counts.overdue > 0
                ? 'text-red-700'
                : counts.actionable > 0
                  ? 'text-amber-700'
                  : 'text-slate-900'
            }`}
          >
            {counts.actionable}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {counts.overdue > 0
              ? `${counts.overdue} overdue requires attention`
              : 'Within scheduled window'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Reminder Alerts</p>
            <p className="mt-1.5 text-lg font-semibold text-slate-900 font-mono tabular-nums">
              {currentClock}
            </p>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              onClick={onRequestNotifications}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                notificationsEnabled
                  ? 'bg-teal-50 border-teal-200 text-teal-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              {notificationsEnabled ? 'Alerts On' : 'Enable Alerts'}
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute reminder chime' : 'Enable reminder chime'}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-teal-700" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              )}
              {soundEnabled ? 'Chime' : 'Muted'}
            </button>
          </div>
        </div>
      </div>

      {/* Live Actionable Reminder Callout */}
      {urgentItems.length > 0 && (
        <section
          aria-label="Medication reminders requiring attention"
          className={`rounded-xl border p-4 ${
            counts.overdue > 0
              ? 'bg-red-50/70 border-red-200'
              : 'bg-amber-50/70 border-amber-200'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {counts.overdue > 0 ? (
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
                ) : (
                  <BellRing className="w-4 h-4 text-amber-700 shrink-0" />
                )}
                <h2 className="text-sm font-semibold text-slate-900">
                  {counts.overdue > 0
                    ? `Overdue Medication Reminder (${urgentItems.length} pending)`
                    : `Medication Due Now (${urgentItems.length} pending)`}
                </h2>
              </div>
              <p className="text-sm text-slate-700">
                Next round: <span className="font-medium">{urgentItems[0].medication.name}</span>{' '}
                <span className="font-mono tabular-nums text-slate-600">
                  {urgentItems[0].medication.dosage}
                </span>{' '}
                scheduled for{' '}
                <span className="font-mono tabular-nums font-medium">
                  {formatTime12h(urgentItems[0].scheduledTime)}
                </span>
                {urgentItems[0].medication.instructions
                  ? ` · ${urgentItems[0].medication.instructions}`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busyKey === urgentItems[0].key}
                onClick={() => void handleMarkTaken(urgentItems[0])}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                Mark Taken
              </button>
              <button
                type="button"
                onClick={() => onSnooze(urgentItems[0].key)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Clock className="w-3.5 h-3.5" />
                Snooze 15m
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              ['all', 'All Rounds'],
              ['actionable', `Due & Overdue (${counts.actionable})`],
              ['upcoming', `Upcoming (${counts.upcoming})`],
              ['completed', `Completed (${counts.taken})`],
            ] as [StatusFilter, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter medications..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>
          <button
            type="button"
            onClick={onOpenAddMedication}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Medication
          </button>
        </div>
      </div>

      {/* Main Daily Schedule Table */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="p-4 flex items-center justify-between gap-4 animate-pulse">
              <div className="flex items-center gap-4 flex-1">
                <div className="h-4 w-16 bg-slate-200 rounded" />
                <div className="space-y-2 flex-1 max-w-xs">
                  <div className="h-4 w-40 bg-slate-200 rounded" />
                  <div className="h-3 w-56 bg-slate-100 rounded" />
                </div>
              </div>
              <div className="h-8 w-24 bg-slate-200 rounded-lg" />
            </div>
          ))}
        </div>
      ) : scheduleItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h3 className="text-base font-semibold text-slate-900">
            No Daily Medications Scheduled
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Add {patient.fullName}&apos;s prescriptions and daily dosing times to start tracking rounds and receiving reminders.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenAddMedication}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add First Medication
            </button>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">
            No scheduled doses match the current filter
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSearchQuery('');
            }}
            className="text-xs font-medium text-teal-700 hover:underline"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {PERIOD_ORDER.map((period) => {
            const group = groupedByPeriod[period];
            if (group.length === 0) return null;
            return (
              <section key={period} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700">
                    {period} Round
                  </h3>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {group.length} {group.length === 1 ? 'dose' : 'doses'}
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {group.map((item) => {
                    const isCompleted = item.state === 'taken' || item.state === 'skipped';
                    const isBusy = busyKey === item.key;
                    const lowSupply = item.medication.supplyCount <= 7;

                    return (
                      <div
                        key={item.key}
                        className={`px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors ${
                          isCompleted ? 'bg-slate-50/40' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 min-w-0 flex-1">
                          <div className="w-24 shrink-0">
                            <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                              {formatTime12h(item.scheduledTime)}
                            </p>
                            <p className="text-xs text-slate-400 font-mono tabular-nums">
                              {item.scheduledTime}
                            </p>
                          </div>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span
                                className={`text-sm font-semibold ${
                                  item.state === 'taken'
                                    ? 'text-slate-500 line-through'
                                    : 'text-slate-900'
                                }`}
                              >
                                {item.medication.name}
                              </span>
                              <span className="text-xs text-slate-500 font-mono tabular-nums">
                                {item.medication.dosage}
                              </span>
                              <span className="text-xs text-slate-400" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-xs text-slate-500">
                                {item.medication.form}
                              </span>
                              {lowSupply && (
                                <>
                                  <span className="text-xs text-slate-400" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-xs font-medium text-amber-700 font-mono tabular-nums">
                                    {item.medication.supplyCount} left
                                  </span>
                                </>
                              )}
                            </div>

                            {(item.medication.instructions || item.log?.note) && (
                              <p className="text-xs text-slate-600 truncate">
                                {item.log?.note
                                  ? `Note: ${item.log.note}`
                                  : item.medication.instructions}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                          {renderStatusIndicator(item)}

                          <div className="flex items-center gap-2 shrink-0">
                            {isCompleted ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleUndo(item)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Undo
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleMarkTaken(item)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Mark Taken
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setSkippingItem(item);
                                    setSkipNote('');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                                >
                                  <SkipForward className="w-3.5 h-3.5" />
                                  Skip
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Skip Dose Confirmation Dialog */}
      {skippingItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="skip-dose-title"
        >
          <form
            onSubmit={handleConfirmSkip}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 shadow-lg"
          >
            <h3 id="skip-dose-title" className="text-base font-semibold text-slate-900">
              Skip Scheduled Dose
            </h3>
            <p className="text-sm text-slate-600">
              Recording skipped dose for{' '}
              <span className="font-medium text-slate-900">
                {skippingItem.medication.name} ({skippingItem.medication.dosage})
              </span>{' '}
              at{' '}
              <span className="font-mono tabular-nums">
                {formatTime12h(skippingItem.scheduledTime)}
              </span>
              .
            </p>
            <div>
              <label
                htmlFor="skip-reason"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Caregiver Note (optional)
              </label>
              <input
                id="skip-reason"
                type="text"
                maxLength={240}
                value={skipNote}
                onChange={(e) => setSkipNote(e.target.value)}
                placeholder="e.g., Patient sleeping, physician advised hold"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSkippingItem(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyKey === skippingItem.key}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Confirm Skip
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
