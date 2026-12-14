import {
  ComputedDoseState,
  DayPeriod,
  DoseLog,
  Medication,
  ScheduledDoseItem,
} from '../types';

export function getTodayDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getMinutesFromMidnight(timeStr: string): number {
  const [hours, minutes] = timeStr.split(':').map(Number);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return 0;
  return hours * 60 + minutes;
}

export function getPeriodForTime(timeStr: string): DayPeriod {
  const mins = getMinutesFromMidnight(timeStr);
  if (mins >= 300 && mins < 720) return 'Morning';
  if (mins >= 720 && mins < 1020) return 'Midday';
  if (mins >= 1020 && mins < 1260) return 'Evening';
  return 'Night';
}

export function formatTime12h(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatMinutesDelta(minutesDelta: number): string {
  const absMins = Math.abs(Math.round(minutesDelta));
  const hrs = Math.floor(absMins / 60);
  const mins = absMins % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function buildDoseLogId(
  dateKey: string,
  medicationId: string,
  scheduledTime: string
): string {
  return `${dateKey}_${medicationId}_${scheduledTime.replace(':', '')}`;
}

export function buildDailySchedule(
  medications: Medication[],
  doseLogs: DoseLog[],
  now: Date = new Date(),
  snoozedKeys: Record<string, number> = {}
): ScheduledDoseItem[] {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowMs = now.getTime();
  const logLookup: Record<string, DoseLog> = {};

  for (const log of doseLogs) {
    const key = `${log.medicationId}__${log.scheduledTime}`;
    logLookup[key] = log;
  }

  const items: ScheduledDoseItem[] = [];

  for (const med of medications) {
    if (!med.active) continue;
    for (const scheduledTime of med.scheduledTimes) {
      const key = `${med.id}__${scheduledTime}`;
      const log = logLookup[key];
      const scheduledMins = getMinutesFromMidnight(scheduledTime);
      const minutesDelta = scheduledMins - nowMinutes;

      let state: ComputedDoseState;
      if (log) {
        state = log.status;
      } else {
        const snoozeUntil = snoozedKeys[key];
        if (snoozeUntil && snoozeUntil > nowMs) {
          state = 'upcoming';
        } else if (minutesDelta < -30) {
          state = 'overdue';
        } else if (minutesDelta <= 30) {
          state = 'due';
        } else {
          state = 'upcoming';
        }
      }

      items.push({
        key,
        medication: med,
        scheduledTime,
        period: getPeriodForTime(scheduledTime),
        state,
        minutesDelta,
        log,
      });
    }
  }

  items.sort((a, b) => {
    const diff = getMinutesFromMidnight(a.scheduledTime) - getMinutesFromMidnight(b.scheduledTime);
    if (diff !== 0) return diff;
    return a.medication.name.localeCompare(b.medication.name);
  });

  return items;
}

export function playReminderChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const frequencies = [523.25, 659.25];
    frequencies.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {
    // Ignore audio context restrictions when user hasn't interacted yet
  }
}
