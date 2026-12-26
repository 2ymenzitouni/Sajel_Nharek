import AsyncStorage from '@react-native-async-storage/async-storage';
import { Apple, Check, Plus, Scale, Trash2 } from 'lucide-react-native';
import { Fragment, useEffect, useRef, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

import { AppBottomNav } from '@/components/app-bottom-nav';

type WeightEntry = {
  id: string;
  date: string;
  loggedAt: string;
  kg: number;
};

type NutritionData = {
  weights: WeightEntry[];
  carbGoalGrams: number | null;
  dailyCarbsGrams: Record<string, number>;
};

const STORAGE_KEY = '@sajel/nutrition-v1';
const EMPTY_DATA: NutritionData = {
  weights: [],
  carbGoalGrams: null,
  dailyCarbsGrams: {},
};
const COLORS = {
  background: '#08090B',
  surface: '#111316',
  surfaceRaised: '#17191D',
  border: '#24272C',
  text: '#F3F4F5',
  textMuted: '#8D929B',
  muted: '#777C85',
  green: '#79C99A',
  red: '#E17C7C',
  yellow: '#F2C94C',
};
const GRAPH_WIDTH = 340;
const GRAPH_HEIGHT = 184;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNutritionData(value: unknown): value is NutritionData {
  return (
    isRecord(value) &&
    Array.isArray(value.weights) &&
    value.weights.every(
      (entry) =>
        isRecord(entry) &&
        typeof entry.id === 'string' &&
        typeof entry.date === 'string' &&
        typeof entry.loggedAt === 'string' &&
        typeof entry.kg === 'number' &&
        Number.isFinite(entry.kg) &&
        entry.kg > 0,
    ) &&
    (value.carbGoalGrams === null ||
      (typeof value.carbGoalGrams === 'number' &&
        Number.isFinite(value.carbGoalGrams) &&
        value.carbGoalGrams > 0)) &&
    isRecord(value.dailyCarbsGrams) &&
    Object.values(value.dailyCarbsGrams).every(
      (grams) => typeof grams === 'number' && Number.isFinite(grams) && grams >= 0,
    )
  );
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'An unexpected storage error occurred.';
}

function getTodayKey() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate(),
  ).padStart(2, '0')}`;
}

function formatDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getWeightPointColor(entry: WeightEntry, todayKey: string, isFirstPoint: boolean) {
  if (entry.date === todayKey) return COLORS.red;
  return isFirstPoint ? COLORS.yellow : COLORS.green;
}

function formatWeighIn(entry: WeightEntry) {
  const time = new Date(entry.loggedAt).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${formatDate(entry.date)} · ${time}`;
}

function parseNumber(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

function createWeightId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function readNutrition(): Promise<NutritionData> {
  const saved = await AsyncStorage.getItem(STORAGE_KEY);
  if (saved === null) return EMPTY_DATA;
  const parsed: unknown = JSON.parse(saved);
  if (!isNutritionData(parsed)) {
    throw new Error('Saved nutrition data has an invalid format.');
  }
  return parsed;
}

function getGraphPoints(entries: WeightEntry[]) {
  const visibleEntries = entries.slice(-7);
  if (!visibleEntries.length) return { points: [], min: 0, max: 0 };

  const values = visibleEntries.map((entry) => entry.kg);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const padding = Math.max((rawMax - rawMin) * 0.18, 0.5);
  const min = rawMin - padding;
  const max = rawMax + padding;
  const points = visibleEntries.map((entry, index) => ({
    x:
      visibleEntries.length === 1
        ? GRAPH_WIDTH / 2
        : 30 + (index / (visibleEntries.length - 1)) * (GRAPH_WIDTH - 60),
    y: 22 + ((max - entry.kg) / (max - min)) * 112,
    entry,
  }));
  return { points, min, max };
}

export default function NutritionScreen() {
  const [nutrition, setNutrition] = useState<NutritionData>(EMPTY_DATA);
  const dataRef = useRef(EMPTY_DATA);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [weightDraft, setWeightDraft] = useState('');
  const [goalDraft, setGoalDraft] = useState('');
  const [carbsDraft, setCarbsDraft] = useState('');
  const [weightError, setWeightError] = useState<string | null>(null);
  const [carbError, setCarbError] = useState<string | null>(null);
  const todayKey = getTodayKey();

  useEffect(() => {
    let active = true;
    readNutrition()
      .then((loaded) => {
        if (!active) return;
        dataRef.current = loaded;
        setNutrition(loaded);
        setGoalDraft(loaded.carbGoalGrams === null ? '' : String(loaded.carbGoalGrams));
        const todayCarbs = loaded.dailyCarbsGrams[todayKey];
        setCarbsDraft(todayCarbs === undefined ? '' : String(todayCarbs));
      })
      .catch((error: unknown) => {
        if (active) setLoadError(`Could not load your nutrition data. ${getErrorMessage(error)}`);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [todayKey]);

  const saveNutrition = (next: NutritionData) => {
    dataRef.current = next;
    setNutrition(next);
    setStorageError(null);
    writeQueue.current = writeQueue.current
      .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)))
      .catch((error: unknown) => {
        setStorageError(`Could not save your nutrition data. ${getErrorMessage(error)}`);
      });
  };

  const addWeight = () => {
    const kg = parseNumber(weightDraft);
    if (kg === null || kg <= 0) {
      setWeightError('Enter a weight greater than zero.');
      return;
    }

    const loggedAt = new Date().toISOString();
    const next: NutritionData = {
      ...dataRef.current,
      weights: [
        ...dataRef.current.weights,
        {
          id: createWeightId(),
          date: todayKey,
          loggedAt,
          kg,
        },
      ],
    };
    saveNutrition(next);
    setWeightDraft('');
    setWeightError(null);
  };

  const saveCarbGoal = () => {
    const goal = parseNumber(goalDraft);
    if (goal === null || goal <= 0) {
      setCarbError('Enter a daily carb goal greater than zero.');
      return;
    }
    saveNutrition({ ...dataRef.current, carbGoalGrams: goal });
    setCarbError(null);
  };

  const confirmDeleteWeight = (entry: WeightEntry) => {
    Alert.alert('Delete weigh-in?', `Remove ${entry.kg} kg from ${formatDate(entry.date)}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          saveNutrition({
            ...dataRef.current,
            weights: dataRef.current.weights.filter((weight) => weight.id !== entry.id),
          }),
      },
    ]);
  };

  const saveTodayCarbs = () => {
    const grams = parseNumber(carbsDraft);
    if (grams === null || grams < 0) {
      setCarbError('Enter today’s carbs as zero or more grams.');
      return;
    }
    saveNutrition({
      ...dataRef.current,
      dailyCarbsGrams: { ...dataRef.current.dailyCarbsGrams, [todayKey]: grams },
    });
    setCarbError(null);
  };

  if (isLoading || loadError) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.feedbackScreen}>
          {isLoading ? (
            <ActivityIndicator color={COLORS.green} />
          ) : (
            <>
              <Text style={styles.errorText}>{loadError}</Text>
              <Pressable
                onPress={() => {
                  setIsLoading(true);
                  setLoadError(null);
                  readNutrition()
                    .then((loaded) => {
                      dataRef.current = loaded;
                      setNutrition(loaded);
                      setGoalDraft(
                        loaded.carbGoalGrams === null ? '' : String(loaded.carbGoalGrams),
                      );
                      const currentCarbs = loaded.dailyCarbsGrams[todayKey];
                      setCarbsDraft(currentCarbs === undefined ? '' : String(currentCarbs));
                    })
                    .catch((error: unknown) => {
                      setLoadError(
                        `Could not load your nutrition data. ${getErrorMessage(error)}`,
                      );
                    })
                    .finally(() => setIsLoading(false));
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

  const todayCarbs = nutrition.dailyCarbsGrams[todayKey];
  const goalReached =
    nutrition.carbGoalGrams !== null &&
    todayCarbs !== undefined &&
    todayCarbs >= nutrition.carbGoalGrams;
  const recentWeights = [...nutrition.weights].reverse();
  const graph = getGraphPoints(nutrition.weights);
  const latestWeight = nutrition.weights[nutrition.weights.length - 1];
  const chartPolyline = graph.points.map(({ x, y }) => `${x},${y}`).join(' ');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.screen}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <View style={styles.brandMark}>
            <View style={styles.brandDot} />
            <Text style={styles.brandName}>SAJEL NHAREK</Text>
          </View>
          <Text style={styles.topCaption}>NUTRITION & PROGRESS</Text>
        </View>

        <View style={styles.heading}>
          <Text style={styles.eyebrow}>YOUR DAILY HEALTH</Text>
          <Text style={styles.title}>Nutrition</Text>
          <Text style={styles.subtitle}>Keep an eye on your weight and daily carbs.</Text>
        </View>

        {!!storageError && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{storageError}</Text>
          </View>
        )}

        <View style={styles.card}>
          <View style={styles.cardHeading}>
            <Scale color={COLORS.green} size={18} />
            <Text style={styles.cardTitle}>Weight tracker</Text>
          </View>
          <Text style={styles.cardDescription}>Add each time you weigh yourself.</Text>
          <View style={styles.entryRow}>
            <TextInput
              accessibilityLabel="Your weight in kilograms"
              keyboardType="decimal-pad"
              onChangeText={setWeightDraft}
              onSubmitEditing={addWeight}
              placeholder="Weight in kg"
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="done"
              style={[styles.input, styles.weightInput]}
              value={weightDraft}
            />
            <Pressable
              accessibilityLabel="Save today's weight"
              onPress={addWeight}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
              <Plus color="#FFFFFF" size={17} />
              <Text style={styles.primaryButtonText}>Log weight</Text>
            </Pressable>
          </View>
          {!!weightError && <Text style={styles.formError}>{weightError}</Text>}

          <View style={styles.graphHeader}>
            <Text style={styles.sectionTitle}>Weight trend</Text>
            {!!latestWeight && (
              <Text style={styles.latestWeight}>{latestWeight.kg} kg</Text>
            )}
          </View>
          {graph.points.length ? (
            <>
              <Svg
                accessibilityLabel="Graph of your last seven weight entries"
                height={GRAPH_HEIGHT}
                viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}
                width="100%">
                {[25, 80, 135].map((y) => (
                  <Line
                    key={`grid-${y}`}
                    x1="30"
                    x2={GRAPH_WIDTH - 30}
                    y1={y}
                    y2={y}
                    stroke={COLORS.border}
                    strokeDasharray="4 5"
                    strokeWidth="1"
                  />
                ))}
                <SvgText x="2" y="28" fill={COLORS.textMuted} fontSize="9">
                  {graph.max.toFixed(1)}
                </SvgText>
                <SvgText x="2" y="138" fill={COLORS.textMuted} fontSize="9">
                  {graph.min.toFixed(1)}
                </SvgText>
                {graph.points.length > 1 && (
                  <Polyline
                    fill="none"
                    points={chartPolyline}
                    stroke={COLORS.green}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeWidth="3"
                  />
                )}
                {graph.points.map(({ x, y, entry }, index) => {
                  const pointColor = getWeightPointColor(entry, todayKey, index === 0);
                  return (
                  <Fragment key={entry.id}>
                    <SvgText
                      x={x}
                      y={y - 10}
                      fill={pointColor}
                      fontSize="9"
                      fontWeight="600"
                      textAnchor="middle">
                      {entry.kg} kg
                    </SvgText>
                    <Circle
                      cx={x}
                      cy={y}
                      r="4.5"
                      fill={pointColor}
                      stroke={COLORS.surface}
                      strokeWidth="2"
                    />
                  </Fragment>
                  );
                })}
                <SvgText x="30" y="166" fill={COLORS.textMuted} fontSize="9">
                  {formatDate(graph.points[0].entry.date)}
                </SvgText>
                {graph.points.length > 1 && (
                  <SvgText
                    x={GRAPH_WIDTH - 30}
                    y="166"
                    fill={COLORS.textMuted}
                    fontSize="9"
                    textAnchor="end">
                    {formatDate(graph.points[graph.points.length - 1].entry.date)}
                  </SvgText>
                )}
              </Svg>
              <Text style={styles.graphCaption}>Showing your latest {graph.points.length} weigh-ins</Text>
            </>
          ) : (
            <View style={styles.emptyGraph}>
              <Text style={styles.emptyText}>Your weight chart will appear after your first entry.</Text>
            </View>
          )}

          {recentWeights.length > 0 && (
            <View style={styles.historyList}>
              <Text style={styles.sectionTitle}>Weigh-ins</Text>
              {recentWeights.map((entry) => (
                <View key={entry.id} style={styles.historyRow}>
                  <View style={styles.historyDetails}>
                    <Text style={styles.historyDate}>{formatWeighIn(entry)}</Text>
                    <Text style={styles.historyWeight}>{entry.kg} kg</Text>
                  </View>
                  <Pressable
                    accessibilityLabel={`Delete weigh-in of ${entry.kg} kilograms from ${formatDate(entry.date)}`}
                    hitSlop={8}
                    onPress={() => confirmDeleteWeight(entry)}
                    style={({ pressed }) => [
                      styles.deleteWeightButton,
                      pressed && styles.pressed,
                    ]}>
                    <Trash2 color={COLORS.red} size={15} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeading}>
            <Apple color={COLORS.green} size={18} />
            <Text style={styles.cardTitle}>Daily carbs</Text>
          </View>
          <Text style={styles.cardDescription}>Set a goal, then log how many grams you eat today.</Text>

          <Text style={styles.fieldLabel}>Daily goal (g)</Text>
          <View style={styles.entryRow}>
            <TextInput
              accessibilityLabel="Daily carbohydrates goal in grams"
              keyboardType="decimal-pad"
              onChangeText={setGoalDraft}
              placeholder="For example, 250"
              placeholderTextColor={COLORS.textMuted}
              style={[styles.input, styles.numberInput]}
              value={goalDraft}
            />
            <Pressable
              accessibilityLabel="Save daily carb goal"
              onPress={saveCarbGoal}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryButtonText}>Save goal</Text>
            </Pressable>
          </View>

          <Text style={[styles.fieldLabel, styles.secondFieldLabel]}>Today’s carbs (g)</Text>
          <View style={styles.entryRow}>
            <TextInput
              accessibilityLabel="Carbohydrates eaten today in grams"
              keyboardType="decimal-pad"
              onChangeText={setCarbsDraft}
              onSubmitEditing={saveTodayCarbs}
              placeholder="Enter today’s total"
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="done"
              style={[styles.input, styles.numberInput]}
              value={carbsDraft}
            />
            <Pressable
              accessibilityLabel="Save today's carbs"
              onPress={saveTodayCarbs}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryButtonText}>Save today</Text>
            </Pressable>
          </View>
          {!!carbError && <Text style={styles.formError}>{carbError}</Text>}

          <View style={[styles.goalStatus, goalReached && styles.goalStatusReached]}>
            {goalReached ? (
              <Check color={COLORS.green} size={18} />
            ) : (
              <View style={styles.statusDot} />
            )}
            <Text style={[styles.goalStatusText, goalReached && styles.goalReachedText]}>
              {nutrition.carbGoalGrams === null
                ? 'Set a daily carb goal to start tracking.'
                : todayCarbs === undefined
                  ? `Goal: ${nutrition.carbGoalGrams} g — log today’s carbs to check progress.`
                  : goalReached
                    ? `Goal reached: ${todayCarbs} / ${nutrition.carbGoalGrams} g`
                    : `${todayCarbs} / ${nutrition.carbGoalGrams} g — ${(
                        nutrition.carbGoalGrams - todayCarbs
                      ).toFixed(1)} g to go`}
            </Text>
          </View>
        </View>
      </ScrollView>

      <AppBottomNav activePage="nutrition" />
    </SafeAreaView>
  );
}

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
    paddingBottom: 30,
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
    letterSpacing: 1.2,
  },
  heading: {
    marginTop: 27,
    marginBottom: 22,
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
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 7,
  },
  card: {
    padding: 15,
    marginBottom: 13,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  cardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  cardTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
  },
  cardDescription: {
    color: COLORS.textMuted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 7,
    marginBottom: 13,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: COLORS.surfaceRaised,
    color: COLORS.text,
    fontSize: 13,
  },
  weightInput: {
    flex: 1,
  },
  numberInput: {
    flex: 1,
  },
  primaryButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 13,
    backgroundColor: '#26834D',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  secondaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingHorizontal: 13,
    backgroundColor: COLORS.surfaceRaised,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  secondaryButtonText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.65,
  },
  formError: {
    color: COLORS.red,
    fontSize: 11,
    marginTop: 8,
  },
  graphHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 7,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  latestWeight: {
    color: COLORS.green,
    fontSize: 13,
    fontWeight: '700',
  },
  graphCaption: {
    color: COLORS.textMuted,
    fontSize: 9,
    textAlign: 'center',
    marginTop: -4,
  },
  emptyGraph: {
    minHeight: 130,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  emptyText: {
    color: COLORS.textMuted,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 17,
  },
  historyList: {
    gap: 9,
    paddingTop: 16,
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyDetails: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyDate: {
    color: COLORS.textMuted,
    fontSize: 11,
    flexShrink: 1,
  },
  historyWeight: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  deleteWeightButton: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: 'rgba(225, 124, 124, 0.1)',
  },
  fieldLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '600',
    marginBottom: 7,
  },
  secondFieldLabel: {
    marginTop: 15,
  },
  goalStatus: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 11,
    marginTop: 14,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceRaised,
  },
  goalStatusReached: {
    backgroundColor: 'rgba(121, 201, 154, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(121, 201, 154, 0.28)',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.textMuted,
  },
  goalStatusText: {
    flex: 1,
    color: COLORS.textMuted,
    fontSize: 10,
    lineHeight: 15,
  },
  goalReachedText: {
    color: COLORS.green,
    fontWeight: '600',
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
  feedbackScreen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 14,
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
});
