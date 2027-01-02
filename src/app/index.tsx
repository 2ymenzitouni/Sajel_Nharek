import AsyncStorage from '@react-native-async-storage/async-storage';
import { BellRing, ChevronLeft, ChevronRight, Lightbulb, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppBottomNav } from '@/components/app-bottom-nav';
import {
  getDailyReminderPreferences,
  scheduleTestReminder,
  setDailyRemindersEnabled,
  syncDailyReminders,
} from '@/lib/day-reminders';

type DayStatus = 'completed' | 'failed';
type CalendarData = {
  statuses: Record<string, DayStatus>;
  notes: Record<string, string>;
};

const STORAGE_KEY = '@sajel/calendar-v1';
const EMPTY_DATA: CalendarData = { statuses: {}, notes: {} };
const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCalendarData(value: unknown): value is CalendarData {
  if (!isRecord(value) || !isRecord(value.statuses) || !isRecord(value.notes)) return false;
  return (
    Object.values(value.statuses).every(
      (status) => status === 'completed' || status === 'failed',
    ) && Object.values(value.notes).every((note) => typeof note === 'string')
  );
}

function dateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'An unexpected storage error occurred.';
}

async function readCalendar(): Promise<CalendarData> {
  const saved = await AsyncStorage.getItem(STORAGE_KEY);
  if (saved === null) return EMPTY_DATA;
  const parsed: unknown = JSON.parse(saved);
  if (!isCalendarData(parsed)) {
    throw new Error('Saved calendar data has an invalid format.');
  }
  return parsed;
}

function getCalendarCells(year: number, month: number) {
  const firstDay = new Date(year, month, 1).getDay();
  const mondayOffset = (firstDay + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadingCells = [
    ...Array.from({ length: mondayOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  const trailingCellCount = (7 - (leadingCells.length % 7)) % 7;
  return {
    daysInMonth,
    cells: [...leadingCells, ...Array.from({ length: trailingCellCount }, () => null)],
  };
}

export default function HomeScreen() {
  const today = new Date();
  const [visibleMonth, setVisibleMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [calendarData, setCalendarData] = useState<CalendarData>(EMPTY_DATA);
  const dataRef = useRef<CalendarData>(EMPTY_DATA);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [noteDate, setNoteDate] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [isUpdatingReminders, setIsUpdatingReminders] = useState(false);
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [reminderFeedback, setReminderFeedback] = useState<string | null>(null);

  const loadCalendar = useCallback(async () => {
    try {
      const loaded = await readCalendar();
      dataRef.current = loaded;
      setCalendarData(loaded);
    } catch (error) {
      setLoadError(`Could not load your saved calendar. ${getErrorMessage(error)}`);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    readCalendar()
      .then((loaded) => {
        if (!active) return;
        dataRef.current = loaded;
        setCalendarData(loaded);
        void syncDailyReminders(loaded.statuses).catch((error: unknown) => {
          if (active) {
            setReminderError(`Could not update reminders. ${getErrorMessage(error)}`);
          }
        });
      })
      .catch((error: unknown) => {
        if (active) setLoadError(`Could not load your saved calendar. ${getErrorMessage(error)}`);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getDailyReminderPreferences()
      .then((preferences) => {
        if (active) setRemindersEnabled(preferences.enabled);
      })
      .catch((error: unknown) => {
        if (active) setReminderError(`Could not load reminder settings. ${getErrorMessage(error)}`);
      });
    return () => {
      active = false;
    };
  }, []);

  const saveCalendar = useCallback((next: CalendarData) => {
    dataRef.current = next;
    setCalendarData(next);
    setStorageError(null);
    writeQueue.current = writeQueue.current
      .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)))
      .catch((error: unknown) => {
        setStorageError(`Could not save your calendar. ${getErrorMessage(error)}`);
      });
  }, []);

  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const { cells, daysInMonth } = useMemo(() => getCalendarCells(year, month), [year, month]);
  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();
  const counts = useMemo(() => {
    let completed = 0;
    let failed = 0;
    for (let day = 1; day <= daysInMonth; day += 1) {
      const status = calendarData.statuses[dateKey(year, month, day)];
      if (status === 'completed') completed += 1;
      if (status === 'failed') failed += 1;
    }
    return {
      completed,
      failed,
      empty: daysInMonth - completed - failed,
      percentage: Math.round((completed / daysInMonth) * 100),
    };
  }, [calendarData.statuses, daysInMonth, month, year]);

  const moveMonth = (amount: number) => {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  };

  const changeDayStatus = (key: string) => {
    const current = dataRef.current.statuses[key];
    const statuses = { ...dataRef.current.statuses };
    if (!current) statuses[key] = 'completed';
    else if (current === 'completed') statuses[key] = 'failed';
    else delete statuses[key];
    saveCalendar({ ...dataRef.current, statuses });
    setReminderError(null);
    void syncDailyReminders(statuses, key).catch((error: unknown) => {
      setReminderError(`Could not update reminders. ${getErrorMessage(error)}`);
    });
  };

  const updateReminderSetting = async (enabled: boolean) => {
    setIsUpdatingReminders(true);
    setReminderError(null);
    setReminderFeedback(null);
    try {
      await setDailyRemindersEnabled(enabled, dataRef.current.statuses);
      setRemindersEnabled(enabled);
    } catch (error) {
      setReminderError(getErrorMessage(error));
    } finally {
      setIsUpdatingReminders(false);
    }
  };

  const testReminder = async () => {
    setIsUpdatingReminders(true);
    setReminderError(null);
    setReminderFeedback(null);
    try {
      await scheduleTestReminder();
      setReminderFeedback('Test notification will arrive in a moment.');
    } catch (error) {
      setReminderError(getErrorMessage(error));
    } finally {
      setIsUpdatingReminders(false);
    }
  };

  const openNoteEditor = (key: string) => {
    setNoteDate(key);
    setNoteDraft(dataRef.current.notes[key] ?? '');
  };

  const saveNote = () => {
    if (!noteDate) return;
    const notes = { ...dataRef.current.notes };
    if (noteDraft.trim()) notes[noteDate] = noteDraft.trim();
    else delete notes[noteDate];
    saveCalendar({ ...dataRef.current, notes });
    setNoteDate(null);
  };

  if (isLoading || loadError) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.feedbackScreen}>
          {isLoading ? (
            <ActivityIndicator color={COLORS.accent} />
          ) : (
            <>
              <Text style={styles.errorText}>{loadError}</Text>
              <Pressable
                onPress={() => {
                  setIsLoading(true);
                  setLoadError(null);
                  void loadCalendar();
                }}
                style={styles.retryButton}>
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.screen}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <View style={styles.topBar}>
          <View style={styles.brandMark}>
            <View style={styles.brandDot} />
            <Text style={styles.brandName}>SAJEL NHAREK</Text>
          </View>
          <Text style={styles.topCaption}>YOUR DAILY LOG</Text>
        </View>

        <View style={styles.heading}>
          <Text style={styles.eyebrow}>A LITTLE PROGRESS, EVERY DAY</Text>
          <Text style={styles.title}>Your calendar</Text>
        </View>

        {!!storageError && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{storageError}</Text>
          </View>
        )}

        <View style={styles.calendarCard}>
          <View style={styles.monthHeader}>
            <Pressable
              accessibilityLabel="Previous month"
              onPress={() => moveMonth(-1)}
              style={({ pressed }) => [styles.monthButton, pressed && styles.pressed]}>
              <ChevronLeft size={20} stroke={COLORS.text} strokeWidth={1.8} />
            </Pressable>
            <View style={styles.monthLabel}>
              <Text style={styles.monthName}>{MONTHS[month]}</Text>
              <Text style={styles.yearName}>{year}</Text>
            </View>
            <Pressable
              accessibilityLabel="Next month"
              onPress={() => moveMonth(1)}
              style={({ pressed }) => [styles.monthButton, pressed && styles.pressed]}>
              <ChevronRight size={20} stroke={COLORS.text} strokeWidth={1.8} />
            </Pressable>
          </View>
          {!isCurrentMonth && (
            <Pressable onPress={() => setVisibleMonth(new Date(today.getFullYear(), today.getMonth(), 1))}>
              <Text style={styles.todayLink}>Back to today</Text>
            </Pressable>
          )}

          <CalendarGrid
            year={year}
            month={month}
            cells={cells}
            calendarData={calendarData}
            today={today}
            onDayTap={changeDayStatus}
            onDayLongPress={openNoteEditor}
          />

          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={styles.completedSwatch} />
              <Text style={styles.legendText}>Completed</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={styles.failedSwatch} />
              <Text style={styles.legendText}>Failed</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={styles.legendEmpty} />
              <Text style={styles.legendText}>Empty</Text>
            </View>
          </View>
          <View style={styles.reminderPanel}>
            <View style={styles.reminderRow}>
              <BellRing color={COLORS.green} size={17} />
              <View style={styles.reminderCopy}>
                <Text style={styles.reminderTitle}>Daily reminder</Text>
                <Text style={styles.reminderDescription}>
                  10 PM · repeats every 30 min if unmarked
                </Text>
              </View>
              <Switch
                accessibilityLabel="Enable daily reminders"
                accessibilityState={{ checked: remindersEnabled, disabled: isUpdatingReminders }}
                disabled={isUpdatingReminders || Platform.OS === 'web'}
                onValueChange={(enabled) => void updateReminderSetting(enabled)}
                thumbColor={remindersEnabled ? COLORS.green : '#A0A4AB'}
                trackColor={{ false: '#34383E', true: 'rgba(121, 201, 154, 0.4)' }}
                value={remindersEnabled}
              />
            </View>
            <View style={styles.reminderFooter}>
              <View style={styles.reminderMessage}>
                {!!reminderError && <Text style={styles.reminderError}>{reminderError}</Text>}
                {!!reminderFeedback && (
                  <Text style={styles.reminderFeedback}>{reminderFeedback}</Text>
                )}
              </View>
              <Pressable
                accessibilityRole="button"
                disabled={isUpdatingReminders || Platform.OS === 'web'}
                onPress={() => void testReminder()}
                style={({ pressed }) => [
                  styles.testReminderButton,
                  (pressed || isUpdatingReminders || Platform.OS === 'web') && styles.pressed,
                ]}>
                <Text style={styles.testReminderText}>Test notification</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <View style={styles.statsHeader}>
          <Text style={styles.sectionTitle}>This month</Text>
          <Text style={styles.sectionHint}>YOUR OVERVIEW</Text>
        </View>
        <View style={styles.statsCard}>
          <View style={styles.statsRow}>
            <Stat label="Completed" value={counts.completed} color={COLORS.green} />
            <View style={styles.statDivider} />
            <Stat label="Failed" value={counts.failed} color={COLORS.red} />
            <View style={styles.statDivider} />
            <Stat label="Empty" value={counts.empty} color={COLORS.muted} />
          </View>
          <View style={styles.completionRow}>
            <View style={styles.completionLabel}>
              <Text style={styles.completionTitle}>Completion</Text>
              <Text style={styles.completionValue}>{counts.percentage}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${counts.percentage}%` }]} />
            </View>
          </View>
        </View>

        <Text style={styles.hint}>Tap a day to update it · Hold a day to add a note</Text>
      </ScrollView>

      <AppBottomNav activePage="calendar" />

      <Modal
        animationType="fade"
        transparent
        visible={noteDate !== null}
        onRequestClose={() => setNoteDate(null)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}>
          <View style={styles.noteCard}>
            <View style={styles.noteHeader}>
              <View>
                <Text style={styles.noteEyebrow}>PERSONAL NOTE</Text>
                <Text style={styles.noteTitle}>
                  {noteDate
                    ? new Date(`${noteDate}T12:00:00`).toLocaleDateString(undefined, {
                        month: 'long',
                        day: 'numeric',
                        year: 'numeric',
                      })
                    : ''}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Close note editor"
                onPress={() => setNoteDate(null)}
                style={styles.closeButton}>
                <X size={18} stroke={COLORS.textMuted} strokeWidth={1.8} />
              </Pressable>
            </View>
            <TextInput
              autoFocus
              multiline
              maxLength={2000}
              placeholder="Write a note for this day..."
              placeholderTextColor={COLORS.placeholder}
              selectionColor={COLORS.accent}
              value={noteDraft}
              onChangeText={setNoteDraft}
              style={styles.noteInput}
              textAlignVertical="top"
            />
            <View style={styles.noteActions}>
              <Pressable onPress={() => setNoteDate(null)} style={styles.cancelButton}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={saveNote} style={styles.saveButton}>
                <Text style={styles.saveText}>Save note</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function CalendarGrid({
  year,
  month,
  cells,
  calendarData,
  today,
  onDayTap,
  onDayLongPress,
}: {
  year: number;
  month: number;
  cells: (number | null)[];
  calendarData: CalendarData;
  today: Date;
  onDayTap: (key: string) => void;
  onDayLongPress: (key: string) => void;
}) {
  return (
    <View>
      <View style={styles.weekdays}>
        {WEEKDAYS.map((weekday) => (
          <Text key={weekday} style={styles.weekday}>
            {weekday}
          </Text>
        ))}
      </View>
      <View style={styles.calendarGrid}>
        {Array.from({ length: cells.length / WEEKDAYS.length }, (_, weekIndex) => (
          <View key={`week-${weekIndex}`} style={styles.calendarWeek}>
            {cells
              .slice(weekIndex * WEEKDAYS.length, (weekIndex + 1) * WEEKDAYS.length)
              .map((day, dayIndex) => {
                if (day === null) {
                  return <View key={`empty-${weekIndex}-${dayIndex}`} style={styles.dayCell} />;
                }
                const key = dateKey(year, month, day);
                const status = calendarData.statuses[key];
                const hasNote = Boolean(calendarData.notes[key]);
                const statusDescription =
                  status === 'completed' ? 'prayer completed' : status ?? 'empty';
                const isToday =
                  year === today.getFullYear() &&
                  month === today.getMonth() &&
                  day === today.getDate();
                const gesture = Gesture.Exclusive(
                  Gesture.LongPress()
                    .minDuration(450)
                    .maxDistance(12)
                    .runOnJS(true)
                    .onStart(() => onDayLongPress(key)),
                  Gesture.Tap()
                    .maxDuration(250)
                    .runOnJS(true)
                    .onEnd((_, success) => {
                      if (success) onDayTap(key);
                    }),
                );
                return (
                  <GestureDetector key={key} gesture={gesture}>
                    <View
                      accessible
                      accessibilityRole="button"
                      accessibilityLabel={`${MONTHS[month]} ${day}, ${year}, ${statusDescription}${hasNote ? ', has a note' : ''}`}
                      style={[
                        styles.dayCell,
                        (hasNote || status === 'completed') && styles.dayCellWithMarker,
                      ]}>
                      <View
                        style={[
                          styles.dayNumberWrap,
                          isToday && styles.todayWrap,
                          status === 'completed' && styles.completedDayWrap,
                          status === 'failed' && styles.failedDayWrap,
                        ]}>
                        {(hasNote || status === 'completed') && (
                          <View pointerEvents="none" style={styles.dayMarkers}>
                            {status === 'completed' && (
                              <View style={styles.dayMarker}>
                                <Image
                                  source={require('../../assets/images/prayer-completed.png')}
                                  resizeMode="contain"
                                  style={styles.prayerMarkerImage}
                                />
                              </View>
                            )}
                            {hasNote && (
                              <View style={styles.dayMarker}>
                                <View style={[styles.dayNoteRay, styles.dayNoteRayTop]} />
                                <View style={[styles.dayNoteRay, styles.dayNoteRayLeft]} />
                                <View style={[styles.dayNoteRay, styles.dayNoteRayRight]} />
                                <Lightbulb color="#FFE59A" fill="#F4C95D" size={15} />
                              </View>
                            )}
                          </View>
                        )}
                        <Text
                          style={[
                            styles.dayNumber,
                            isToday && styles.todayNumber,
                            status === 'completed' && styles.completedDayNumber,
                            status === 'failed' && styles.failedDayNumber,
                          ]}>
                          {day}
                        </Text>
                      </View>
                    </View>
                  </GestureDetector>
                );
              })}
          </View>
        ))}
      </View>
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.statItem}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const COLORS = {
  background: '#08090B',
  surface: '#111316',
  surfaceRaised: '#17191D',
  border: '#24272C',
  text: '#F3F4F5',
  textMuted: '#8D929B',
  muted: '#555A63',
  placeholder: '#666B74',
  accent: '#D5E4D7',
  green: '#79C99A',
  red: '#E17C7C',
  completedSurface: '#16A34A',
  failedSurface: '#DC2626',
  completedText: '#FFFFFF',
  failedText: '#FFFFFF',
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  screen: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 520,
    paddingHorizontal: 14,
    paddingBottom: 28,
  },
  topBar: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandMark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  brandDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.green,
  },
  brandName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 2,
  },
  topCaption: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.5,
  },
  heading: {
    marginTop: 27,
    marginBottom: 24,
  },
  eyebrow: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.55,
  },
  title: {
    color: COLORS.text,
    fontSize: 30,
    fontWeight: '500',
    letterSpacing: -0.8,
    marginTop: 7,
  },
  calendarCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingTop: 17,
    paddingBottom: 15,
  },
  monthHeader: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  monthButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surfaceRaised,
  },
  pressed: {
    opacity: 0.62,
  },
  monthLabel: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  monthName: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: '600',
  },
  yearName: {
    color: COLORS.textMuted,
    fontSize: 15,
    fontWeight: '500',
  },
  todayLink: {
    color: COLORS.accent,
    fontSize: 11,
    textAlign: 'center',
    marginTop: -7,
    marginBottom: 12,
  },
  weekdays: {
    flexDirection: 'row',
    gap: 5,
    marginBottom: 8,
  },
  weekday: {
    flex: 1,
    color: COLORS.textMuted,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  calendarGrid: {
    gap: 6,
  },
  calendarWeek: {
    flexDirection: 'row',
    gap: 5,
  },
  dayCell: {
    flex: 1,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellWithMarker: {
    zIndex: 1,
    elevation: 1,
  },
  dayNumberWrap: {
    width: '100%',
    maxWidth: 40,
    aspectRatio: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  todayWrap: {
    backgroundColor: COLORS.surfaceRaised,
    borderWidth: 1,
    borderColor: '#454A50',
  },
  completedDayWrap: {
    backgroundColor: COLORS.completedSurface,
    borderRadius: 12,
  },
  failedDayWrap: {
    backgroundColor: COLORS.failedSurface,
    borderRadius: 12,
  },
  dayNumber: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '500',
  },
  completedDayNumber: {
    color: COLORS.completedText,
    fontWeight: '600',
  },
  failedDayNumber: {
    color: COLORS.failedText,
    fontWeight: '600',
  },
  todayNumber: {
    color: COLORS.accent,
  },
  dayMarkers: {
    position: 'absolute',
    top: -14,
    right: -8,
    flexDirection: 'row',
    zIndex: 3,
  },
  dayMarker: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prayerMarkerImage: {
    width: 20,
    height: 20,
  },
  dayNoteRay: {
    position: 'absolute',
    width: 2,
    height: 4,
    borderRadius: 1,
    backgroundColor: '#FFE59A',
  },
  dayNoteRayTop: {
    top: 0,
    left: 11,
  },
  dayNoteRayLeft: {
    top: 3,
    left: 3,
    transform: [{ rotate: '-45deg' }],
  },
  dayNoteRayRight: {
    top: 3,
    right: 3,
    transform: [{ rotate: '45deg' }],
  },
  completedSwatch: {
    width: 8,
    height: 8,
    borderRadius: 2,
    backgroundColor: COLORS.completedSurface,
  },
  failedSwatch: {
    width: 8,
    height: 8,
    borderRadius: 2,
    backgroundColor: COLORS.failedSurface,
  },
  legend: {
    borderTopColor: COLORS.border,
    borderTopWidth: 1,
    marginTop: 11,
    paddingTop: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 22,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendText: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  legendEmpty: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.muted,
  },
  reminderPanel: {
    borderTopColor: COLORS.border,
    borderTopWidth: 1,
    marginTop: 14,
    paddingTop: 13,
  },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  reminderCopy: {
    flex: 1,
    minWidth: 0,
  },
  reminderTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  reminderDescription: {
    color: COLORS.textMuted,
    fontSize: 9,
    marginTop: 3,
  },
  reminderFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 8,
  },
  reminderMessage: {
    flex: 1,
  },
  reminderError: {
    color: '#F0A5A5',
    fontSize: 9,
    lineHeight: 13,
  },
  reminderFeedback: {
    color: COLORS.green,
    fontSize: 9,
    lineHeight: 13,
  },
  testReminderButton: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: COLORS.surfaceRaised,
  },
  testReminderText: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '600',
  },
  statsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 27,
    marginBottom: 12,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
  },
  sectionHint: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.1,
  },
  statsCard: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 15,
    paddingBottom: 17,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingBottom: 17,
  },
  statItem: {
    alignItems: 'center',
    flex: 1,
    gap: 5,
  },
  statValue: {
    fontSize: 21,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
  },
  statDivider: {
    height: 30,
    width: 1,
    backgroundColor: COLORS.border,
  },
  completionRow: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 14,
  },
  completionLabel: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  completionTitle: {
    color: COLORS.textMuted,
    fontSize: 11,
  },
  completionValue: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '600',
  },
  progressTrack: {
    height: 4,
    backgroundColor: COLORS.surfaceRaised,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.green,
    borderRadius: 3,
  },
  hint: {
    color: COLORS.textMuted,
    textAlign: 'center',
    fontSize: 10,
    marginTop: 18,
  },
  feedbackScreen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 14,
  },
  errorBanner: {
    padding: 12,
    marginBottom: 14,
    borderRadius: 10,
    backgroundColor: '#271919',
  },
  errorText: {
    color: '#F0A5A5',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  retryButton: {
    paddingHorizontal: 17,
    paddingVertical: 10,
    backgroundColor: COLORS.surfaceRaised,
    borderRadius: 10,
  },
  retryText: {
    color: COLORS.text,
    fontSize: 12,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  noteCard: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 460,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 19,
  },
  noteHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 17,
  },
  noteEyebrow: {
    color: COLORS.textMuted,
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 1.4,
  },
  noteTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '600',
    marginTop: 5,
  },
  closeButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: COLORS.surfaceRaised,
  },
  noteInput: {
    minHeight: 145,
    maxHeight: 260,
    borderRadius: 12,
    padding: 13,
    backgroundColor: COLORS.surfaceRaised,
    color: COLORS.text,
    fontSize: 14,
    lineHeight: 21,
  },
  noteActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 9,
    marginTop: 16,
  },
  cancelButton: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
  },
  cancelText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  saveButton: {
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  saveText: {
    color: COLORS.background,
    fontSize: 12,
    fontWeight: '600',
  },
});
