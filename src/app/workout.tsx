import AsyncStorage from '@react-native-async-storage/async-storage';
import { Dumbbell, MapPin, Minus, Plus, Trash2, X } from 'lucide-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  LinearTransition,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { AppBottomNav } from '@/components/app-bottom-nav';

type Exercise = {
  id: string;
  name: string;
  sets: string[];
  weightKg: number | null;
  note?: string;
};

type WeightSuggestion = {
  setIndex: number;
  repCount: number;
};

type MuscleGroup = {
  id: string;
  name: string;
  exercises: Exercise[];
  note?: string;
};

type WorkoutData = {
  groups: MuscleGroup[];
  markedExercise?: { groupId: string; exerciseId: string } | null;
};

type ExerciseLayout = {
  top: number;
  height: number;
};

type ExerciseDragValues = {
  groupIndex: SharedValue<number>;
  exerciseIndex: SharedValue<number>;
  dropIndex: SharedValue<number>;
  translationY: SharedValue<number>;
  exerciseHeight: SharedValue<number>;
};

type WorkoutDialog =
  | { type: 'add-group' }
  | { type: 'add-exercise'; groupId: string; groupName: string }
  | {
      type: 'edit-exercise';
      groupId: string;
      exerciseId: string;
      exercise: Exercise;
    }
  | { type: 'delete-group'; groupId: string; groupName: string }
  | {
      type: 'delete-exercise';
      groupId: string;
      groupName: string;
      exerciseId: string;
      exerciseName: string;
    };

const STORAGE_KEY = '@sajel/workout-v1';
const FOUR_KG_GROUPS = new Set(['rear-delts', 'triceps', 'back']);
const FOUR_KG_EXERCISES = new Set(['butter-fly', 'leg-extension', 'hamstrings']);
const WEIGHT_SUGGESTION_REP_THRESHOLD = 13;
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
  warningSurface: 'rgba(242, 201, 76, 0.12)',
  warningBorder: 'rgba(242, 201, 76, 0.48)',
};

const INITIAL_WORKOUT: WorkoutData = {
  groups: [
    {
      id: 'chest',
      name: 'Chest',
      exercises: [
        { id: 'dumbbell-bench-press', name: 'Dumbel bench press', sets: ['10', '9', '8'], weightKg: 15 },
        { id: 'incline', name: 'Incline', sets: ['7', '6', '9'], weightKg: 10 },
        {
          id: 'butter-fly',
          name: 'Butter fly (5)',
          sets: ['11', '8', '7'],
          weightKg: 25,
          note: '@ydik mlezemhech tkoun mfrouda',
        },
      ],
    },
    {
      id: 'delts',
      name: 'Delts',
      exercises: [
        { id: 'shoulder-press', name: 'Shoulder press', sets: ['11', '7', '6'], weightKg: 15 },
      ],
    },
    { id: 'front-delts', name: 'Front delts', exercises: [] },
    { id: 'side-delts', name: 'Side delts', exercises: [] },
    { id: 'rear-delts', name: 'Rear delts', exercises: [] },
    {
      id: 'triceps',
      name: 'Triceps',
      exercises: [
        { id: 'triceps', name: 'Triceps', sets: [], weightKg: 44 },
        { id: 'overhead-triceps', name: 'Overhead triceps', sets: [], weightKg: 12 },
      ],
    },
    {
      id: 'biceps',
      name: 'Biceps',
      exercises: [
        { id: 'bicep-curl', name: 'bicep curl', sets: ['10'], weightKg: 10 },
        { id: 'preacher-curl', name: 'preac her curl', sets: ['10', '8', '8'], weightKg: 7.5 },
      ],
    },
    {
      id: 'back',
      name: 'Back',
      exercises: [
        { id: 'lats-large-grip', name: 'Lats (large grip)', sets: ['11', '8', '6', '7'], weightKg: 28, note: '(22)' },
        { id: 'lats-close-grip', name: 'Lats (close grip)', sets: ['7', '6'], weightKg: 40, note: '(20)' },
        { id: 'cable-row-close', name: 'Cable row(close)', sets: ['11', '10', '8'], weightKg: 36 },
        { id: 'cable-row-large', name: 'Cable row(large)', sets: ['13'], weightKg: 24 },
        { id: 't-bar', name: 'T-bar', sets: ['8', '8', '12'], weightKg: 2.5 },
      ],
    },
    {
      id: 'legs',
      name: 'Legs',
      note: 'Se9in mest7a9in barcha sets',
      exercises: [
        { id: 'squat', name: 'squat', sets: ['10', '7', '7'], weightKg: 20 },
        { id: 'calves', name: 'calves', sets: [], weightKg: null },
        { id: 'leg-extension', name: 'leg extension', sets: [], weightKg: 6 },
        { id: 'leg-press', name: 'leg press', sets: [], weightKg: 25, note: 'me 7sbtch' },
        { id: 'leg-curl', name: 'leg curl', sets: [], weightKg: null },
        { id: 'hamstrings', name: 'Hamstrings', sets: ['—'], weightKg: 35 },
      ],
    },
  ],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isWorkoutData(value: unknown): value is WorkoutData {
  return (
    isRecord(value) &&
    Array.isArray(value.groups) &&
    (value.markedExercise === undefined ||
      value.markedExercise === null ||
      (isRecord(value.markedExercise) &&
        typeof value.markedExercise.groupId === 'string' &&
        typeof value.markedExercise.exerciseId === 'string')) &&
    value.groups.every(
      (group) =>
        isRecord(group) &&
        typeof group.id === 'string' &&
        typeof group.name === 'string' &&
        Array.isArray(group.exercises) &&
        group.exercises.every(
          (exercise) =>
            isRecord(exercise) &&
            typeof exercise.id === 'string' &&
            typeof exercise.name === 'string' &&
            Array.isArray(exercise.sets) &&
            exercise.sets.every((set) => typeof set === 'string') &&
            (exercise.weightKg === null ||
              (typeof exercise.weightKg === 'number' &&
                Number.isFinite(exercise.weightKg) &&
                exercise.weightKg >= 0)) &&
            (exercise.note === undefined || typeof exercise.note === 'string'),
        ) &&
        (group.note === undefined || typeof group.note === 'string'),
    )
  );
}

function getWeightSuggestion(sets: string[]): WeightSuggestion | null {
  const setIndex = sets.findIndex((set) => {
    const repCount = Number(set);
    return Number.isInteger(repCount) && repCount >= WEIGHT_SUGGESTION_REP_THRESHOLD;
  });
  if (setIndex === -1) return null;
  return { setIndex, repCount: Number(sets[setIndex]) };
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'An unexpected storage error occurred.';
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatWeight(weightKg: number | null) {
  if (weightKg === null) return '—';
  return `${Number.isInteger(weightKg) ? weightKg : weightKg.toFixed(1)} kg`;
}

function getWeightStep(groupId: string, exerciseId: string, groupName: string) {
  const normalizedGroupName = groupName.trim().toLowerCase().replace(/\s+/g, '-');
  return FOUR_KG_GROUPS.has(groupId) ||
    FOUR_KG_GROUPS.has(normalizedGroupName) ||
    FOUR_KG_EXERCISES.has(exerciseId)
    ? 4
    : 2.5;
}

function wrapExerciseName(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .reduce<string[]>((lines, word, index) => {
      const lineIndex = Math.floor(index / 2);
      lines[lineIndex] = lines[lineIndex] ? `${lines[lineIndex]} ${word}` : word;
      return lines;
    }, [])
    .join('\n');
}

async function readWorkout(): Promise<WorkoutData> {
  const saved = await AsyncStorage.getItem(STORAGE_KEY);
  const loaded: unknown = saved === null ? INITIAL_WORKOUT : JSON.parse(saved);
  if (!isWorkoutData(loaded)) {
    throw new Error('Saved workout data has an invalid format.');
  }
  if (saved === null) {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(loaded));
  }
  return loaded;
}

export default function WorkoutScreen() {
  const [workout, setWorkout] = useState<WorkoutData>(INITIAL_WORKOUT);
  const workoutRef = useRef(INITIAL_WORKOUT);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<WorkoutDialog | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [weightDraft, setWeightDraft] = useState('');
  const [setsDraft, setSetsDraft] = useState<string[]>([]);
  const [focusedSetIndex, setFocusedSetIndex] = useState(0);
  const [noteDraft, setNoteDraft] = useState('');
  const [dialogError, setDialogError] = useState<string | null>(null);
  const editorScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [exerciseLayouts, setExerciseLayouts] = useState(
    () => new Map<string, ExerciseLayout>(),
  );
  const dragValues: ExerciseDragValues = {
    groupIndex: useSharedValue(-1),
    exerciseIndex: useSharedValue(-1),
    dropIndex: useSharedValue(-1),
    translationY: useSharedValue(0),
    exerciseHeight: useSharedValue(0),
  };

  useEffect(() => {
    let active = true;
    readWorkout()
      .then((loaded) => {
        if (!active) return;
        workoutRef.current = loaded;
        setWorkout(loaded);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(`Could not load your workout. ${getErrorMessage(error)}`);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const saveWorkout = (next: WorkoutData) => {
    workoutRef.current = next;
    setWorkout(next);
    setStorageError(null);
    writeQueue.current = writeQueue.current
      .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)))
      .catch((error: unknown) => {
        setStorageError(`Could not save your workout. ${getErrorMessage(error)}`);
      });
  };

  const openDialog = (next: WorkoutDialog, focusSetIndex = 0) => {
    setDialog(next);
    setFocusedSetIndex(focusSetIndex);
    setNameDraft(next.type === 'edit-exercise' ? next.exercise.name : '');
    setWeightDraft(
      next.type === 'edit-exercise' && next.exercise.weightKg !== null
        ? String(next.exercise.weightKg)
        : '',
    );
    setSetsDraft(
      next.type === 'edit-exercise' && next.exercise.sets.length
        ? [...next.exercise.sets]
        : [''],
    );
    setNoteDraft(next.type === 'edit-exercise' ? next.exercise.note ?? '' : '');
    setDialogError(null);
  };

  const dismissDialog = () => {
    setDialog(null);
    setDialogError(null);
  };

  const saveExerciseDraft = (
    currentDialog: Extract<WorkoutDialog, { type: 'add-exercise' | 'edit-exercise' }>,
  ) => {
    const name = nameDraft.trim();
    if (!name) {
      setDialogError('Enter an exercise name.');
      return false;
    }
    const parsedWeight = weightDraft.trim() ? Number(weightDraft) : null;
    if (parsedWeight !== null && (!Number.isFinite(parsedWeight) || parsedWeight < 0)) {
      setDialogError('Enter a valid weight of 0 or more.');
      return false;
    }

    const sets = setsDraft.map((set) => set.trim()).filter(Boolean);
    const exercise: Exercise = {
      id: currentDialog.type === 'edit-exercise' ? currentDialog.exerciseId : createId('exercise'),
      name,
      sets,
      weightKg: parsedWeight,
      ...(noteDraft.trim() ? { note: noteDraft.trim() } : {}),
    };
    saveWorkout({
      ...workoutRef.current,
      groups: workoutRef.current.groups.map((group) =>
        group.id === currentDialog.groupId
          ? {
              ...group,
              exercises:
                currentDialog.type === 'edit-exercise'
                  ? group.exercises.map((current) =>
                      current.id === currentDialog.exerciseId ? exercise : current,
                    )
                  : [...group.exercises, exercise],
            }
          : group,
      ),
    });
    return true;
  };

  const closeDialog = () => {
    if (dialog?.type === 'edit-exercise' && !saveExerciseDraft(dialog)) return;
    dismissDialog();
  };

  const updateWeight = (groupId: string, exerciseId: string, direction: -1 | 1) => {
    const next: WorkoutData = {
      ...workoutRef.current,
      groups: workoutRef.current.groups.map((group) =>
        group.id !== groupId
          ? group
          : {
              ...group,
              exercises: group.exercises.map((exercise) =>
                exercise.id !== exerciseId
                  ? exercise
                  : {
                      ...exercise,
                      weightKg: Math.max(
                        0,
                        Number(
                          (
                            (exercise.weightKg ?? 0) +
                            direction * getWeightStep(group.id, exercise.id, group.name)
                          ).toFixed(1),
                        ),
                      ),
                    },
              ),
            },
      ),
    };
    saveWorkout(next);
  };

  const toggleExerciseMark = (groupId: string, exerciseId: string) => {
    const marked = workoutRef.current.markedExercise;
    const isCurrentMark = marked?.groupId === groupId && marked.exerciseId === exerciseId;
    saveWorkout({
      ...workoutRef.current,
      markedExercise: isCurrentMark ? null : { groupId, exerciseId },
    });
  };

  const clearDrag = () => {
    dragValues.groupIndex.value = -1;
    dragValues.exerciseIndex.value = -1;
    dragValues.dropIndex.value = -1;
    dragValues.translationY.value = 0;
    dragValues.exerciseHeight.value = 0;
  };

  const reorderExercise = (groupId: string, exerciseId: string, toIndex: number) => {
    const group = workoutRef.current.groups.find((item) => item.id === groupId);
    if (!group) {
      clearDrag();
      return;
    }
    const exercises = [...group.exercises];
    const fromIndex = exercises.findIndex((exercise) => exercise.id === exerciseId);
    if (fromIndex === -1) {
      clearDrag();
      return;
    }
    const [movedExercise] = exercises.splice(fromIndex, 1);
    if (!movedExercise) {
      clearDrag();
      return;
    }
    exercises.splice(Math.min(toIndex, exercises.length), 0, movedExercise);
    if (!exercises.every((exercise, index) => exercise.id === group.exercises[index]?.id)) {
      saveWorkout({
        ...workoutRef.current,
        groups: workoutRef.current.groups.map((item) =>
          item.id === group.id ? { ...item, exercises } : item,
        ),
      });
    }
    clearDrag();
  };

  const saveDialog = () => {
    if (!dialog) return;
    if (dialog.type === 'add-group') {
      const name = nameDraft.trim();
      if (!name) {
        setDialogError('Enter a muscle name.');
        return;
      }
      saveWorkout({
        ...workoutRef.current,
        groups: [...workoutRef.current.groups, { id: createId('group'), name, exercises: [] }],
      });
      closeDialog();
      return;
    }
    if (dialog.type !== 'add-exercise' && dialog.type !== 'edit-exercise') return;
    if (!saveExerciseDraft(dialog)) return;
    dismissDialog();
  };

  const confirmDelete = () => {
    if (!dialog) return;
    const marked = workoutRef.current.markedExercise;
    if (dialog.type === 'delete-group') {
      saveWorkout({
        ...workoutRef.current,
        markedExercise: marked?.groupId === dialog.groupId ? null : marked,
        groups: workoutRef.current.groups.filter((group) => group.id !== dialog.groupId),
      });
    } else if (dialog.type === 'delete-exercise') {
      saveWorkout({
        ...workoutRef.current,
        markedExercise:
          marked?.groupId === dialog.groupId && marked.exerciseId === dialog.exerciseId
            ? null
            : marked,
        groups: workoutRef.current.groups.map((group) =>
          group.id === dialog.groupId
            ? {
                ...group,
                exercises: group.exercises.filter(
                  (exercise) => exercise.id !== dialog.exerciseId,
                ),
              }
            : group,
        ),
      });
    }
    closeDialog();
  };

  const isDeleteDialog =
    dialog?.type === 'delete-group' || dialog?.type === 'delete-exercise';
  const dialogTitle =
    dialog?.type === 'add-group'
      ? 'Add muscle'
      : dialog?.type === 'add-exercise'
        ? `Add exercise to ${dialog.groupName}`
        : dialog?.type === 'edit-exercise'
          ? 'Edit exercise'
          : dialog?.type === 'delete-group'
            ? `Delete ${dialog.groupName}?`
            : dialog?.type === 'delete-exercise'
              ? `Delete ${dialog.exerciseName}?`
              : '';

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
                  readWorkout()
                    .then((loaded) => {
                      workoutRef.current = loaded;
                      setWorkout(loaded);
                    })
                    .catch((error: unknown) => {
                      setLoadError(`Could not load your workout. ${getErrorMessage(error)}`);
                    })
                    .finally(() => {
                      setIsLoading(false);
                    });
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
          <Text style={styles.topCaption}>YOUR TRAINING LOG</Text>
        </View>

        <View style={styles.heading}>
          <Text style={styles.eyebrow}>YOUR TRAINING LOG</Text>
          <Text style={styles.title}>Muscle building</Text>
          <Text style={styles.subtitle}>Track your sets and build your strength.</Text>
        </View>

        {!!storageError && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{storageError}</Text>
          </View>
        )}

        {workout.groups.map((group, groupIndex) => {
          const layoutCenters = group.exercises.map((exercise) => {
            const layout = exerciseLayouts.get(exercise.id);
            return layout ? layout.top + layout.height / 2 : -1;
          });
          return (
            <View key={group.id} style={styles.groupCard}>
              <View style={styles.groupHeader}>
                <View style={styles.groupTitleRow}>
                  <Dumbbell color={COLORS.green} size={16} />
                  <Text style={styles.groupTitle}>{group.name}</Text>
                </View>
                <Pressable
                  accessibilityLabel={`Delete ${group.name} muscle group`}
                  hitSlop={8}
                  onPress={() =>
                    openDialog({
                      type: 'delete-group',
                      groupId: group.id,
                      groupName: group.name,
                    })
                  }
                  style={styles.iconButton}>
                  <Trash2 color={COLORS.textMuted} size={16} />
                </Pressable>
              </View>

              {!!group.note && <Text style={styles.groupNote}>{group.note}</Text>}

              {group.exercises.map((exercise, exerciseIndex) => {
                const weightStep = getWeightStep(group.id, exercise.id, group.name);
                const itemLayout = exerciseLayouts.get(exercise.id);
                return (
                  <DraggableExerciseCard
                    key={exercise.id}
                    dragValues={dragValues}
                    exercise={exercise}
                    exerciseCount={group.exercises.length}
                    exerciseHeight={itemLayout?.height ?? 0}
                    exerciseIndex={exerciseIndex}
                    groupId={group.id}
                    groupIndex={groupIndex}
                    isMarked={
                      workout.markedExercise?.groupId === group.id &&
                      workout.markedExercise.exerciseId === exercise.id
                    }
                    layoutCenters={layoutCenters}
                    weightSuggestion={getWeightSuggestion(exercise.sets)}
                    onDelete={() =>
                      openDialog({
                        type: 'delete-exercise',
                        groupId: group.id,
                        groupName: group.name,
                        exerciseId: exercise.id,
                        exerciseName: exercise.name,
                      })
                    }
                    onEdit={(setIndex = 0) =>
                      openDialog({
                        type: 'edit-exercise',
                        groupId: group.id,
                        exerciseId: exercise.id,
                        exercise,
                      }, setIndex)
                    }
                    onLayout={(layout) => {
                      setExerciseLayouts((current) => {
                        const previous = current.get(exercise.id);
                        if (previous?.top === layout.top && previous.height === layout.height) {
                          return current;
                        }
                        const next = new Map(current);
                        next.set(exercise.id, layout);
                        return next;
                      });
                    }}
                    onReorder={reorderExercise}
                    onToggleMark={() => toggleExerciseMark(group.id, exercise.id)}
                    onWeightChange={(direction) =>
                      updateWeight(group.id, exercise.id, direction)
                    }
                    weightStep={weightStep}
                  />
                );
              })}

              <Pressable
                accessibilityLabel={`Add exercise to ${group.name}`}
                onPress={() =>
                  openDialog({ type: 'add-exercise', groupId: group.id, groupName: group.name })
                }
                style={({ pressed }) => [styles.addButton, pressed && styles.addButtonPressed]}>
                <Plus color={COLORS.muted} size={17} />
                <Text style={styles.addButtonText}>Add exercise</Text>
              </Pressable>
            </View>
          );
        })}

        <Pressable
          accessibilityLabel="Add muscle group"
          onPress={() => openDialog({ type: 'add-group' })}
          style={({ pressed }) => [styles.addButton, styles.addGroupButton, pressed && styles.addButtonPressed]}>
          <Plus color={COLORS.muted} size={18} />
          <Text style={styles.addButtonText}>Add muscle group</Text>
        </Pressable>

        <Text style={styles.hint}>
          Long press and drag an exercise to reorder it within its muscle group.
        </Text>
        <Text style={styles.hint}>
          Each tap changes 2.5 kg normally, or 4 kg for Butter fly, Rear delts, Triceps, Back,
          leg extension, and Hamstrings.
        </Text>
      </ScrollView>

      <AppBottomNav activePage="workout" />

      <Modal
        animationType="fade"
        transparent
        visible={dialog !== null}
        onRequestClose={closeDialog}>
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <Pressable
            accessibilityLabel="Close editor"
            accessibilityRole="button"
            onPress={closeDialog}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.dialogCard}>
            <View style={styles.dialogHeader}>
              <Text style={styles.dialogTitle}>{dialogTitle}</Text>
              <Pressable
                accessibilityLabel="Close dialog"
                onPress={closeDialog}
                style={styles.closeButton}>
                <X color={COLORS.textMuted} size={18} />
              </Pressable>
            </View>

            <ScrollView
              ref={editorScrollRef}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.dialogScroll}
              contentContainerStyle={styles.dialogScrollContent}>
              {dialog?.type === 'add-group' && (
                <TextInput
                  autoFocus
                  onChangeText={setNameDraft}
                  onSubmitEditing={saveDialog}
                  placeholder="Muscle name"
                  placeholderTextColor={COLORS.textMuted}
                  returnKeyType="done"
                  style={styles.input}
                  value={nameDraft}
                />
              )}

              {(dialog?.type === 'add-exercise' || dialog?.type === 'edit-exercise') && (
                <>
                  <View style={styles.formField}>
                    <Text style={styles.formLabel}>Exercise name</Text>
                    <TextInput
                      autoFocus={dialog.type === 'add-exercise'}
                      onChangeText={setNameDraft}
                      placeholder="Exercise name"
                      placeholderTextColor={COLORS.textMuted}
                      returnKeyType="next"
                      style={styles.input}
                      value={nameDraft}
                    />
                  </View>
                  <View style={styles.formField}>
                    <Text style={styles.formLabel}>Note</Text>
                    <TextInput
                      onChangeText={setNoteDraft}
                      onFocus={() => {
                        setTimeout(() => {
                          editorScrollRef.current?.scrollToEnd({ animated: true });
                        }, 200);
                      }}
                      placeholder="Optional"
                      placeholderTextColor={COLORS.textMuted}
                      style={styles.input}
                      value={noteDraft}
                    />
                  </View>
                  <View style={styles.formField}>
                    <Text style={styles.formLabel}>
                      Weight (kg){dialog.type === 'edit-exercise' ? ' · read only' : ''}
                    </Text>
                    <TextInput
                      editable={dialog.type !== 'edit-exercise'}
                      keyboardType="decimal-pad"
                      onChangeText={setWeightDraft}
                      placeholder="Optional"
                      placeholderTextColor={COLORS.textMuted}
                      style={[
                        styles.input,
                        dialog.type === 'edit-exercise' && styles.readOnlyInput,
                      ]}
                      value={weightDraft}
                    />
                  </View>
                  <View style={styles.formField}>
                    <Text style={styles.formLabel}>Reps for each set</Text>
                    <View style={styles.repsInputRow}>
                      {setsDraft.map((set, index) => (
                        <View key={`rep-${index}`} style={styles.repInputGroup}>
                          {index > 0 && <Text style={styles.repComma}>,</Text>}
                          <TextInput
                            accessibilityLabel={`Repetitions for set ${index + 1}`}
                            autoFocus={
                              dialog.type === 'edit-exercise' && index === focusedSetIndex
                            }
                            keyboardType="number-pad"
                            maxLength={3}
                            onChangeText={(value) =>
                              setSetsDraft((current) =>
                                current.map((currentSet, currentIndex) =>
                                  currentIndex === index ? value : currentSet,
                                ),
                              )
                            }
                            placeholder="—"
                            placeholderTextColor={COLORS.textMuted}
                            returnKeyType="done"
                            style={styles.repInput}
                            value={set}
                          />
                        </View>
                      ))}
                      <Pressable
                        accessibilityLabel="Add another set"
                        onPress={() => setSetsDraft((current) => [...current, ''])}
                        style={styles.addSetButton}>
                        <Plus color={COLORS.green} size={16} />
                      </Pressable>
                    </View>
                  </View>
                </>
              )}

              {isDeleteDialog && (
                <Text style={styles.deleteDescription}>
                  This will remove it from your saved workout.
                </Text>
              )}

              {!!dialogError && <Text style={styles.dialogError}>{dialogError}</Text>}
            </ScrollView>

            <View style={styles.dialogActions}>
              {dialog?.type !== 'edit-exercise' && (
                <Pressable onPress={closeDialog} style={styles.cancelButton}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
              )}
              <Pressable
                onPress={
                  isDeleteDialog
                    ? confirmDelete
                    : dialog?.type === 'edit-exercise'
                      ? closeDialog
                      : saveDialog
                }
                style={[styles.primaryButton, isDeleteDialog && styles.deleteButton]}>
                <Text style={styles.primaryButtonText}>
                  {isDeleteDialog ? 'Delete' : dialog?.type === 'edit-exercise' ? 'Done' : 'Save'}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

type DraggableExerciseCardProps = {
  dragValues: ExerciseDragValues;
  exercise: Exercise;
  exerciseCount: number;
  exerciseHeight: number;
  exerciseIndex: number;
  groupId: string;
  groupIndex: number;
  isMarked: boolean;
  layoutCenters: number[];
  onDelete: () => void;
  onEdit: (setIndex?: number) => void;
  onLayout: (layout: ExerciseLayout) => void;
  onReorder: (groupId: string, exerciseId: string, toIndex: number) => void;
  onToggleMark: () => void;
  onWeightChange: (direction: 1 | -1) => void;
  weightSuggestion: WeightSuggestion | null;
  weightStep: number;
};

function DraggableExerciseCard({
  dragValues,
  exercise,
  exerciseCount,
  exerciseHeight,
  exerciseIndex,
  groupId,
  groupIndex,
  isMarked,
  layoutCenters,
  onDelete,
  onEdit,
  onLayout,
  onReorder,
  onToggleMark,
  onWeightChange,
  weightSuggestion,
  weightStep,
}: DraggableExerciseCardProps) {
  const showWeightSuggestion = weightSuggestion !== null;
  const animatedStyle = useAnimatedStyle(() => {
    const isActive =
      dragValues.groupIndex.value === groupIndex &&
      dragValues.exerciseIndex.value === exerciseIndex;
    let neighborOffset = 0;

    if (dragValues.groupIndex.value === groupIndex && !isActive) {
      const sourceIndex = dragValues.exerciseIndex.value;
      const targetIndex = dragValues.dropIndex.value;
      const rowStep = dragValues.exerciseHeight.value + 8;

      if (targetIndex > sourceIndex && exerciseIndex > sourceIndex && exerciseIndex < targetIndex) {
        neighborOffset = -rowStep;
      } else if (
        targetIndex < sourceIndex &&
        exerciseIndex >= targetIndex &&
        exerciseIndex < sourceIndex
      ) {
        neighborOffset = rowStep;
      }
    }

    return {
      transform: [
        {
          translateY: isActive
            ? dragValues.translationY.value
            : withSpring(neighborOffset, { damping: 22, stiffness: 260 }),
        },
        { scale: withSpring(isActive ? 1.035 : 1, { damping: 18, stiffness: 250 }) },
      ],
      backgroundColor: withTiming(
        isActive
          ? 'rgba(220, 38, 38, 0.3)'
          : showWeightSuggestion
            ? COLORS.warningSurface
            : COLORS.surfaceRaised,
        { duration: 120 },
      ),
      borderColor: withTiming(
        isActive
          ? 'rgba(239, 68, 68, 0.75)'
          : isMarked
            ? COLORS.green
          : showWeightSuggestion
            ? COLORS.warningBorder
            : 'transparent',
        { duration: 120 },
      ),
      elevation: isActive ? 8 : 0,
      zIndex: isActive ? 10 : 0,
    };
  });

  // SharedValue writes here run only from native gesture callbacks.
  /* eslint-disable react-hooks/immutability */
  const dragGesture = Gesture.Pan()
    .activateAfterLongPress(300)
    .maxPointers(1)
    .onStart(() => {
      dragValues.groupIndex.value = groupIndex;
      dragValues.exerciseIndex.value = exerciseIndex;
      dragValues.dropIndex.value = exerciseIndex;
      dragValues.translationY.value = 0;
      dragValues.exerciseHeight.value = exerciseHeight;
    })
    .onUpdate((event) => {
      const sourceCenter = layoutCenters[exerciseIndex];
      if (sourceCenter < 0) return;

      dragValues.translationY.value = event.translationY;
      const draggedCenter = sourceCenter + event.translationY;
      let targetIndex = exerciseCount;
      for (let index = 0; index < layoutCenters.length; index += 1) {
        if (layoutCenters[index] >= 0 && draggedCenter < layoutCenters[index]) {
          targetIndex = index;
          break;
        }
      }
      dragValues.dropIndex.value = targetIndex;
    })
    .onEnd((_event, success) => {
      if (!success) return;
      const targetIndex = dragValues.dropIndex.value;
      if (targetIndex >= 0) {
        runOnJS(onReorder)(groupId, exercise.id, targetIndex);
      }
    })
    .onFinalize((_event, success) => {
      if (!success) {
        dragValues.groupIndex.value = -1;
        dragValues.exerciseIndex.value = -1;
        dragValues.dropIndex.value = -1;
        dragValues.translationY.value = 0;
        dragValues.exerciseHeight.value = 0;
      }
    });
  /* eslint-enable react-hooks/immutability */

  return (
    <GestureDetector gesture={dragGesture}>
      <Animated.View
        layout={LinearTransition.springify().damping(22).stiffness(260)}
        onLayout={(event) =>
          onLayout({
            top: event.nativeEvent.layout.y,
            height: event.nativeEvent.layout.height,
          })
        }
        style={[styles.exerciseCard, animatedStyle]}>
        <View style={styles.exerciseRow}>
          <Pressable
            accessibilityLabel={`Edit ${exercise.name}`}
            accessibilityHint="Edit the exercise name, weight, sets, and note. Long press and drag to reorder."
            accessibilityRole="button"
            onPress={() => onEdit()}
            style={styles.exerciseNameButton}>
            <Text style={styles.exerciseName}>{wrapExerciseName(exercise.name)}</Text>
          </Pressable>
          <View style={styles.setsBlock}>
            {exercise.sets.length ? (
              exercise.sets.map((set, index) => (
                <Pressable
                  key={`set-${index}`}
                  accessibilityLabel={`Edit ${exercise.name}, set ${index + 1}`}
                  accessibilityHint="Edit this exercise's name, weight, sets, and note"
                  accessibilityRole="button"
                  onPress={() => onEdit(index)}
                  style={styles.setButton}>
                  <Text style={styles.setsText}>{set}</Text>
                </Pressable>
              ))
            ) : (
              <Text style={styles.setsText}>—</Text>
            )}
          </View>
          <View style={styles.weightBlock}>
            <Pressable
              accessibilityLabel={`Remove ${weightStep} kilograms from ${exercise.name}`}
              accessibilityState={{
                disabled: exercise.weightKg === null || exercise.weightKg < weightStep,
              }}
              disabled={exercise.weightKg === null || exercise.weightKg < weightStep}
              onPress={() => onWeightChange(-1)}
              style={({ pressed }) => [
                styles.weightButton,
                styles.decreaseButton,
                (exercise.weightKg === null || exercise.weightKg < weightStep) &&
                  styles.disabledButton,
                pressed && styles.pressed,
              ]}>
              <Minus color="#FFFFFF" size={15} strokeWidth={2.5} />
            </Pressable>
            <Text numberOfLines={1} style={styles.weightText}>
              {formatWeight(exercise.weightKg)}
            </Text>
            <Pressable
              accessibilityLabel={`Add ${weightStep} kilograms to ${exercise.name}`}
              onPress={() => onWeightChange(1)}
              style={({ pressed }) => [styles.weightButton, pressed && styles.pressed]}>
              <Plus color="#FFFFFF" size={16} strokeWidth={2.5} />
            </Pressable>
          </View>
          <Pressable
            accessibilityLabel={`${isMarked ? 'Unmark' : 'Mark'} ${exercise.name}`}
            accessibilityRole="button"
            accessibilityState={{ selected: isMarked }}
            onPress={onToggleMark}
            style={({ pressed }) => [
              styles.exerciseMarkButton,
              pressed && styles.pressed,
            ]}>
            <MapPin
              color={isMarked ? COLORS.green : COLORS.textMuted}
              fill={isMarked ? 'rgba(121, 201, 154, 0.16)' : 'transparent'}
              size={16}
              strokeWidth={2}
            />
          </Pressable>
          <Pressable
            accessibilityLabel={`Delete ${exercise.name}`}
            hitSlop={8}
            onPress={onDelete}
            style={styles.exerciseDelete}>
            <X color={COLORS.textMuted} size={15} />
          </Pressable>
        </View>
        {weightSuggestion && (
          <Text style={styles.progressionWarning}>
            Set {weightSuggestion.setIndex + 1} reached {weightSuggestion.repCount} reps ·
            increase weight next time
          </Text>
        )}
        {!!exercise.note && <Text style={styles.exerciseNote}>{exercise.note}</Text>}
      </Animated.View>
    </GestureDetector>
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
    letterSpacing: 1.5,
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
  groupCard: {
    position: 'relative',
    padding: 14,
    marginBottom: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  groupHeader: {
    minHeight: 29,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  groupTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '600',
  },
  iconButton: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupNote: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontStyle: 'italic',
    marginBottom: 10,
  },
  exerciseCard: {
    paddingHorizontal: 11,
    paddingVertical: 10,
    marginBottom: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: COLORS.surfaceRaised,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  exerciseNameButton: {
    flex: 1,
    minWidth: 0,
  },
  exerciseName: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '500',
  },
  exerciseDelete: {
    width: 18,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseMarkButton: {
    width: 24,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setsBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  setsText: {
    color: COLORS.green,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  setButton: {
    minWidth: 22,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weightBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  weightText: {
    color: COLORS.red,
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    minWidth: 34,
    textAlign: 'center',
  },
  weightButton: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#26834D',
  },
  decreaseButton: {
    backgroundColor: '#DC2626',
  },
  disabledButton: {
    opacity: 0.35,
  },
  pressed: {
    opacity: 0.65,
  },
  exerciseNote: {
    color: COLORS.textMuted,
    fontSize: 10,
    marginTop: 7,
  },
  progressionWarning: {
    color: COLORS.yellow,
    fontSize: 10,
    fontWeight: '600',
    marginTop: 7,
  },
  addButton: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#50545B',
    borderRadius: 11,
  },
  addButtonPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  addButtonText: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: '500',
  },
  addGroupButton: {
    minHeight: 48,
    marginTop: 2,
  },
  hint: {
    color: COLORS.textMuted,
    textAlign: 'center',
    fontSize: 10,
    marginTop: 17,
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
  dialogCard: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    flexShrink: 1,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 18,
    padding: 18,
  },
  dialogScroll: {
    flexShrink: 1,
  },
  dialogScrollContent: {
    flexGrow: 1,
  },
  dialogHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  dialogTitle: {
    flex: 1,
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '600',
  },
  closeButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: COLORS.surfaceRaised,
  },
  input: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: COLORS.surfaceRaised,
    color: COLORS.text,
    fontSize: 13,
  },
  readOnlyInput: {
    backgroundColor: '#3A3D43',
    color: '#B8BCC3',
  },
  formField: {
    marginBottom: 10,
  },
  formLabel: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '500',
    marginBottom: 5,
  },
  repsInputRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  repInputGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  repComma: {
    color: COLORS.textMuted,
    fontSize: 14,
  },
  repInput: {
    width: 44,
    height: 42,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: COLORS.surfaceRaised,
    color: COLORS.green,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  addSetButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
    backgroundColor: COLORS.surfaceRaised,
  },
  deleteDescription: {
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  dialogError: {
    color: COLORS.red,
    fontSize: 11,
    marginTop: 3,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 9,
    marginTop: 13,
  },
  cancelButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  cancelText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  primaryButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 17,
    borderRadius: 10,
    backgroundColor: '#26834D',
  },
  deleteButton: {
    backgroundColor: '#9F3E3E',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
});
