import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import {
  AndroidImportance,
  IosAuthorizationStatus,
  SchedulableTriggerInputTypes,
  type NotificationPermissionsStatus,
} from 'expo-notifications';
import { Platform } from 'react-native';

type DayStatus = 'completed' | 'failed';

export type DailyReminderPreferences = {
  enabled: boolean;
  activeDayKey: string | null;
  ignoredDays: Record<string, true>;
};

const PREFERENCES_KEY = '@sajel/day-reminder-settings-v1';
const CALENDAR_KEY = '@sajel/calendar-v1';
const REMINDER_CATEGORY = 'dailyReminder';
const REMINDER_CHANNEL = 'daily-reminder';
const IGNORE_ACTION = 'ignoreDailyReminder';
const REMINDER_SOUND = 'day_reminder.wav';
const REMINDER_INTERVAL_MS = 30 * 60 * 1000;
const MAX_SCHEDULED_REMINDERS = Platform.OS === 'ios' ? 60 : 96;

let operationQueue: Promise<void> = Promise.resolve();

function serializeOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = operationQueue.then(operation, operation);
  operationQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function defaultPreferences(): DailyReminderPreferences {
  return { enabled: false, activeDayKey: null, ignoredDays: {} };
}

function parsePreferences(value: unknown): DailyReminderPreferences {
  if (
    !isRecord(value) ||
    typeof value.enabled !== 'boolean' ||
    (value.activeDayKey !== null && typeof value.activeDayKey !== 'string') ||
    !isRecord(value.ignoredDays)
  ) {
    throw new Error('Saved reminder settings have an invalid format.');
  }

  const ignoredDays: Record<string, true> = {};
  for (const [key, ignored] of Object.entries(value.ignoredDays)) {
    if (ignored !== true) throw new Error('Saved reminder settings have an invalid format.');
    ignoredDays[key] = true;
  }

  return {
    enabled: value.enabled,
    activeDayKey: typeof value.activeDayKey === 'string' ? value.activeDayKey : null,
    ignoredDays,
  };
}

async function readPreferences(): Promise<DailyReminderPreferences> {
  const saved = await AsyncStorage.getItem(PREFERENCES_KEY);
  if (saved === null) return defaultPreferences();
  return parsePreferences(JSON.parse(saved) as unknown);
}

async function savePreferences(preferences: DailyReminderPreferences): Promise<void> {
  await AsyncStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
}

async function readCalendarStatuses(): Promise<Record<string, DayStatus>> {
  const saved = await AsyncStorage.getItem(CALENDAR_KEY);
  if (saved === null) return {};
  const parsed: unknown = JSON.parse(saved);
  if (!isRecord(parsed) || !isRecord(parsed.statuses)) {
    throw new Error('Saved calendar data has an invalid format.');
  }

  const statuses: Record<string, DayStatus> = {};
  for (const [key, status] of Object.entries(parsed.statuses)) {
    if (status !== 'completed' && status !== 'failed') {
      throw new Error('Saved calendar data has an invalid format.');
    }
    statuses[key] = status;
  }
  return statuses;
}

function getLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function getDateFromKey(key: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) throw new Error('The reminder date has an invalid format.');
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day, 12);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
    throw new Error('The reminder date has an invalid format.');
  }
  return date;
}

function getNextUnmarkedDay(
  statuses: Record<string, DayStatus>,
  ignoredDays: Record<string, true>,
  start: Date,
): string {
  for (let offset = 0; offset < 3660; offset += 1) {
    const candidate = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset, 12);
    const key = getLocalDateKey(candidate);
    if (!statuses[key] && !ignoredDays[key]) return key;
  }
  throw new Error('Could not find an available date for a daily reminder.');
}

function getFirstReminderTime(dayKey: string, now: Date): Date {
  const day = getDateFromKey(dayKey);
  const atTenPm = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 22);
  if (atTenPm.getTime() >= now.getTime()) return atTenPm;

  return new Date(now.getTime() + REMINDER_INTERVAL_MS);
}

async function initializeNotifications(): Promise<void> {
  await Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY, [
    {
      identifier: IGNORE_ACTION,
      buttonTitle: 'تجاهل',
      options: { opensAppToForeground: true },
    },
  ]);
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
      name: 'Daily reminders',
      importance: AndroidImportance.HIGH,
      sound: REMINDER_SOUND,
      vibrationPattern: [0, 200, 100, 200],
      lightColor: '#79C99A',
    });
  }
}

function hasNotificationPermission(
  permissions: NotificationPermissionsStatus,
): boolean {
  return (
    permissions.granted ||
    permissions.ios?.status === IosAuthorizationStatus.PROVISIONAL
  );
}

async function ensureNotificationPermission(requireExactAlarm: boolean): Promise<void> {
  let permissions = await Notifications.getPermissionsAsync();
  if (!hasNotificationPermission(permissions)) {
    permissions = await Notifications.requestPermissionsAsync();
  }
  if (!hasNotificationPermission(permissions)) {
    throw new Error('Allow notifications in system settings to use daily reminders.');
  }

  if (requireExactAlarm && Platform.OS === 'android') {
    let exactAlarmPermission = await Notifications.getExactAlarmPermissionsAsync();
    if (!exactAlarmPermission.granted) {
      exactAlarmPermission = await Notifications.requestExactAlarmPermissionsAsync();
    }
    if (!exactAlarmPermission.granted) {
      throw new Error('Allow exact alarms in system settings to receive reminders at 10 PM.');
    }
  }
}

async function cancelScheduledReminders(dayKey?: string): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const matchingScheduled = scheduled.filter((notification) => {
    const data = notification.content.data;
    return (
      isRecord(data) &&
      data.kind === 'day-reminder' &&
      (dayKey === undefined || data.dayKey === dayKey)
    );
  });
  await Promise.all(
    matchingScheduled.map((notification) =>
      Notifications.cancelScheduledNotificationAsync(notification.identifier),
    ),
  );

  const presented = await Notifications.getPresentedNotificationsAsync();
  const matchingPresented = presented.filter((notification) => {
    const data = notification.request.content.data;
    return (
      isRecord(data) &&
      data.kind === 'day-reminder' &&
      (dayKey === undefined || data.dayKey === dayKey)
    );
  });
  await Promise.all(
    matchingPresented.map((notification) =>
      Notifications.dismissNotificationAsync(notification.request.identifier),
    ),
  );
}

async function reconcileSchedule(
  statuses: Record<string, DayStatus>,
  preferences: DailyReminderPreferences,
): Promise<void> {
  if (!preferences.enabled) {
    await cancelScheduledReminders();
    return;
  }

  const now = new Date();
  const todayKey = getLocalDateKey(now);
  let activeDayKey = preferences.activeDayKey;
  if (
    activeDayKey &&
    (statuses[activeDayKey] !== undefined || preferences.ignoredDays[activeDayKey])
  ) {
    activeDayKey = null;
  }
  if (
    activeDayKey &&
    activeDayKey > todayKey &&
    !statuses[todayKey] &&
    !preferences.ignoredDays[todayKey]
  ) {
    activeDayKey = todayKey;
  }
  if (!activeDayKey) {
    activeDayKey = getNextUnmarkedDay(statuses, preferences.ignoredDays, now);
  }

  const nextPreferences = { ...preferences, activeDayKey };
  await savePreferences(nextPreferences);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const remainingForActiveDay = scheduled.filter((notification) => {
    const data = notification.content.data;
    return isRecord(data) && data.kind === 'day-reminder' && data.dayKey === activeDayKey;
  }).length;
  if (
    preferences.activeDayKey === activeDayKey &&
    remainingForActiveDay >= Math.ceil(MAX_SCHEDULED_REMINDERS / 2)
  ) {
    return;
  }
  await cancelScheduledReminders();

  const firstReminder = getFirstReminderTime(activeDayKey, now);
  try {
    for (let index = 0; index < MAX_SCHEDULED_REMINDERS; index += 1) {
      const date = new Date(firstReminder.getTime() + index * REMINDER_INTERVAL_MS);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'سجّل نهارك',
          body: 'هل نسيت تسجيل يومك؟',
          sound: REMINDER_SOUND,
          categoryIdentifier: REMINDER_CATEGORY,
          data: { kind: 'day-reminder', dayKey: activeDayKey },
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date,
          channelId: REMINDER_CHANNEL,
        },
      });
    }
  } catch (error) {
    await cancelScheduledReminders();
    throw error;
  }
}

export async function getDailyReminderPreferences(): Promise<DailyReminderPreferences> {
  return readPreferences();
}

export async function setDailyRemindersEnabled(
  enabled: boolean,
  statuses: Record<string, DayStatus>,
): Promise<void> {
  return serializeOperation(async () => {
    if (Platform.OS === 'web') {
      throw new Error('Daily reminders are available in the Android and iOS apps.');
    }
    if (enabled) {
      await initializeNotifications();
      await ensureNotificationPermission(true);
    }

    const preferences = await readPreferences();
    const nextPreferences: DailyReminderPreferences = {
      ...preferences,
      enabled,
      activeDayKey: enabled ? preferences.activeDayKey : null,
    };
    if (enabled) {
      try {
        await reconcileSchedule(statuses, nextPreferences);
      } catch (error) {
        await cancelScheduledReminders();
        await savePreferences(preferences);
        throw error;
      }
    } else {
      await savePreferences(nextPreferences);
      await reconcileSchedule(statuses, nextPreferences);
    }
  });
}

export async function syncDailyReminders(
  statuses?: Record<string, DayStatus>,
  changedDayKey?: string,
): Promise<void> {
  if (Platform.OS === 'web') return;
  return serializeOperation(async () => {
    const preferences = await readPreferences();
    if (!preferences.enabled) {
      await cancelScheduledReminders();
      return;
    }

    await initializeNotifications();
    if (!hasNotificationPermission(await Notifications.getPermissionsAsync())) {
      await cancelScheduledReminders();
      throw new Error('Notifications are disabled in system settings. Allow them to resume reminders.');
    }
    if (Platform.OS === 'android' && !(await Notifications.getExactAlarmPermissionsAsync()).granted) {
      await cancelScheduledReminders();
      throw new Error('Allow exact alarms in system settings to receive reminders at 10 PM.');
    }
    const currentStatuses = statuses ?? (await readCalendarStatuses());
    const todayKey = getLocalDateKey(new Date());
    let activeDayKey = preferences.activeDayKey;
    if (changedDayKey === todayKey) {
      activeDayKey = currentStatuses[todayKey] ? null : todayKey;
    } else if (activeDayKey && activeDayKey < todayKey && currentStatuses[todayKey]) {
      activeDayKey = null;
    }
    await reconcileSchedule(currentStatuses, { ...preferences, activeDayKey });
  });
}

export async function ignoreDayReminder(dayKey: string): Promise<void> {
  return serializeOperation(async () => {
    getDateFromKey(dayKey);
    const preferences = await readPreferences();
    const ignoredDays = { ...preferences.ignoredDays, [dayKey]: true as const };
    const nextPreferences = {
      ...preferences,
      ignoredDays,
      activeDayKey: preferences.activeDayKey === dayKey ? null : preferences.activeDayKey,
    };
    await savePreferences(nextPreferences);
    await cancelScheduledReminders(dayKey);
    await reconcileSchedule(await readCalendarStatuses(), nextPreferences);
  });
}

export async function scheduleTestReminder(): Promise<void> {
  return serializeOperation(async () => {
    if (Platform.OS === 'web') {
      throw new Error('Test reminders are available in the Android and iOS apps.');
    }
    await initializeNotifications();
    await ensureNotificationPermission(false);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'سجّل نهارك',
        body: 'هل نسيت تسجيل يومك؟',
        sound: REMINDER_SOUND,
        categoryIdentifier: REMINDER_CATEGORY,
        data: { kind: 'test-reminder' },
      },
      trigger: {
        type: SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 2,
        channelId: REMINDER_CHANNEL,
      },
    });
  });
}

export function getIgnoreActionIdentifier(): string {
  return IGNORE_ACTION;
}
