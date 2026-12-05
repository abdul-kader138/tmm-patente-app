import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import Svg, { Circle, G } from 'react-native-svg';
import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Ionicons } from '@expo/vector-icons';
import { mockDuelData } from '../../api/mockData';
import { useApiResource } from '../../hooks/useApiResource';
import { DemoBadge } from '../../components/DemoBadge';
import {
  ChallengeMode,
  ChallengeResultPayload,
  DuelState,
  fetchDuelState,
  submitChallengeResult,
} from '../../api/challengeApi';

type Route = RouteProp<RootStackParamList, 'LiveDuel'>;

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

/* -------------------------------------------------------------------------- */
/* Types & session constants                                                  */
/* -------------------------------------------------------------------------- */

type Choice = 'V' | 'F';
type RoundResult = 'correct' | 'wrong' | null;

const TOTAL_QUESTIONS = 10;
const CURRENT_INDEX = 8; // Q9 of 10 in the design snapshot
const ROUND_SECONDS = 10;
const INITIAL_SECONDS = 6; // design snapshot: 6 s left
const RESULT_DELAY_MS = 1500;
const POLL_INTERVAL_MS = 2000;
const FALLBACK_INITIALS = 'RU';

/** Design snapshot values, used until the duel state endpoint is live. */
const CORRECT_ANSWER: Choice = 'F';
const OPPONENT_ANSWERED = true;

function initialsFrom(name: string | null | undefined): string {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return FALLBACK_INITIALS;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

// Rounds 1-8 are already played in the snapshot (round 3 was wrong).
const INITIAL_RESULTS: RoundResult[] = Array.from({ length: TOTAL_QUESTIONS }, (_, i) =>
  i < CURRENT_INDEX ? (i === 2 ? 'wrong' : 'correct') : null,
);

const NO_ENTRY_RED = '#D92D20';

/* -------------------------------------------------------------------------- */
/* Sub-components                                                             */
/* -------------------------------------------------------------------------- */

interface TimerRingProps {
  secondsLeft: number;
  total: number;
  color: string;
  trackColor: string;
  textColor: string;
}

/** 52pt ring, 4pt stroke, round cap; the arc is the remaining time, clockwise from 12 o'clock. */
const TimerRing = memo(({ secondsLeft, total, color, trackColor, textColor }: TimerRingProps) => {
  const size = 52;
  const stroke = 4;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const progress = Math.min(1, Math.max(0, secondsLeft / total));

  return (
    <View
      style={styles.timerRing}
      accessible
      accessibilityRole="timer"
      accessibilityLabel={`${secondsLeft} seconds left`}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={trackColor} strokeWidth={stroke} fill="none" />
          {progress > 0 && (
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={color}
              strokeWidth={stroke}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${c * progress} ${c}`}
            />
          )}
        </G>
      </Svg>
      <Text style={[styles.timerDigit, { color: textColor }]}>{secondsLeft}</Text>
    </View>
  );
});

type ChoiceState = 'idle' | 'correct' | 'wrong';

interface ChoiceButtonProps {
  letter: Choice;
  label: string;
  state: ChoiceState;
  disabled: boolean;
  onPress: (c: Choice) => void;
}

const ChoiceButton = memo(({ letter, label, state, disabled, onPress }: ChoiceButtonProps) => {
  const { colors } = useTheme();
  const tone =
    state === 'correct'
      ? { bg: colors.successLight, border: colors.success }
      : state === 'wrong'
        ? { bg: colors.errorLight, border: colors.error }
        : { bg: colors.card, border: colors.border };

  return (
    <TouchableOpacity
      style={[styles.choiceBtn, { backgroundColor: tone.bg, borderColor: tone.border }]}
      onPress={() => onPress(letter)}
      disabled={disabled}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`${label}`}
      accessibilityState={{ disabled }}
    >
      <Text style={[styles.choiceLetter, { color: colors.textPrimary }]}>{letter}</Text>
      <Text style={[styles.choiceLabel, { color: colors.textMuted }]}>{label}</Text>
    </TouchableOpacity>
  );
});

/* -------------------------------------------------------------------------- */
/* Screen                                                                     */
/* -------------------------------------------------------------------------- */

export const LiveDuelScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<Route>();
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const { showInfo } = useToast();

  const duel = mockDuelData.activeDuel;

  const roomId = route.params?.roomId ?? null;
  const inviteCode = route.params?.inviteCode ?? null;
  const mode: ChallengeMode = route.params?.mode ?? 'random';

  const [shouldPoll, setShouldPoll] = useState(false);
  const loadState = useCallback(() => fetchDuelState(roomId), [roomId]);
  const {
    data: state,
    error,
    refresh,
    isDemo: apiIsDemo,
  } = useApiResource<DuelState>(loadState, {
    pollIntervalMs: shouldPoll ? POLL_INTERVAL_MS : 0,
  });

  const isDemo = apiIsDemo || Boolean(state?.pending);

  // Live payload wins; the design snapshot stays behind <DemoBadge /> until the
  // duel routes are published.
  const live = state && !isDemo ? state : null;
  const liveQuestion = live?.question ?? null;
  const totalQuestions = live ? Math.max(1, live.questionsCount) : TOTAL_QUESTIONS;
  const currentIndex = live
    ? Math.min(totalQuestions - 1, Math.max(0, live.questionIndex))
    : CURRENT_INDEX;
  const opponentName = live?.opponent || duel.opponentName;
  const opponentInitials = live?.opponentInitials || duel.opponentInitials;
  const correctAnswer: Choice = liveQuestion?.answer ?? CORRECT_ANSWER;
  const opponentAnswered = live ? live.opponentAnswered : OPPONENT_ANSWERED;
  const questionItalian = liveQuestion?.italian || duel.question.textItalian;
  const questionTranslation = liveQuestion?.translation || duel.question.translation;
  const questionImage = liveQuestion?.imageUrl ?? null;
  const userInitials = initialsFrom(user?.name);

  const [userScore, setUserScore] = useState<number>(duel.userScore);
  const [opponentScore, setOpponentScore] = useState<number>(duel.opponentScore);
  const [secondsLeft, setSecondsLeft] = useState(INITIAL_SECONDS);
  const [selectedAns, setSelectedAns] = useState<Choice | null>(null);
  const [resolved, setResolved] = useState(false);
  const [results, setResults] = useState<RoundResult[]>(INITIAL_RESULTS);

  const resolvedRef = useRef(false);
  const seededRef = useRef(false);
  const navTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Seed the local round once from the server snapshot; later polls only follow
  // the room, they never overwrite the score the player is building.
  useEffect(() => {
    if (seededRef.current || !live || live.pending) return;
    seededRef.current = true;
    if (live.secondsLeft > 0) setSecondsLeft(Math.min(ROUND_SECONDS, live.secondsLeft));
    setUserScore(live.userScore);
    setOpponentScore(live.opponentScore);
  }, [live]);

  // Poll every 2 s only while the room is active: a waiting, finished or demo
  // room stops the interval instead of hammering the API.
  useEffect(() => {
    const next = Boolean(live) && live?.status !== 'finished';
    setShouldPoll((prev) => (prev === next ? prev : next));
  }, [live]);

  /** Locks the round, scores it and moves on to the result screen. `null` = time ran out. */
  const resolveRound = useCallback(
    (choice: Choice | null) => {
      if (resolvedRef.current) return;
      resolvedRef.current = true;

      const correct = choice !== null && choice === correctAnswer;
      const finalScore = userScore + (correct ? 1 : 0);

      setSelectedAns(choice);
      setResolved(true);
      setUserScore(finalScore);
      setResults((prev) => {
        const next = [...prev];
        while (next.length < totalQuestions) next.push(null);
        next[currentIndex] = correct ? 'correct' : 'wrong';
        return next;
      });

      // Report the finished room. challengeApi queues the score when the route is
      // still unpublished or the phone is offline, so navigation never blocks.
      if (!isDemo) {
        const payload: ChallengeResultPayload = {
          roomId: roomId && /^\d+$/.test(roomId) ? Number(roomId) : null,
          inviteCode,
          mode,
          userScore: finalScore,
          opponentScore,
          questionsCount: totalQuestions,
          durationSeconds:
            currentIndex * ROUND_SECONDS + (ROUND_SECONDS - Math.max(0, secondsLeft)),
          finishedAt: new Date().toISOString(),
        };
        void submitChallengeResult(payload).then((synced) => {
          if (!synced) {
            showInfo('Duel result saved on this device - it will sync when the API is ready.');
          }
        });
      }

      navTimeoutRef.current = setTimeout(() => {
        navigation.navigate('ExamResult', { score: finalScore, passed: finalScore > opponentScore });
      }, RESULT_DELAY_MS);
    },
    [
      correctAnswer,
      currentIndex,
      inviteCode,
      isDemo,
      mode,
      navigation,
      opponentScore,
      roomId,
      secondsLeft,
      showInfo,
      totalQuestions,
      userScore,
    ],
  );

  // Countdown: one tick per second, paused once the round is resolved.
  useEffect(() => {
    if (resolved) return;
    if (secondsLeft <= 0) {
      resolveRound(null);
      return;
    }
    const id = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [secondsLeft, resolved, resolveRound]);

  useEffect(
    () => () => {
      if (navTimeoutRef.current) clearTimeout(navTimeoutRef.current);
    },
    [],
  );

  const choiceState = useCallback(
    (c: Choice): ChoiceState => {
      if (!resolved) return 'idle';
      if (c === correctAnswer) return 'correct';
      if (c === selectedAns) return 'wrong';
      return 'idle';
    },
    [resolved, selectedAns, correctAnswer],
  );

  const segmentResults = useMemo<RoundResult[]>(() => {
    if (!live) return results;
    return Array.from({ length: totalQuestions }, (_, i) => {
      if (resolved && i === currentIndex) return results[i] ?? null;
      const round = live.results[i];
      return round === 'correct' ? 'correct' : round === 'wrong' ? 'wrong' : null;
    });
  }, [live, results, totalQuestions, resolved, currentIndex]);

  const segmentColors = useMemo(
    () =>
      segmentResults.map((r, i) => {
        if (i === currentIndex && !resolved) return colors.primary;
        if (r === 'correct') return colors.success;
        if (r === 'wrong') return colors.error;
        return colors.indicatorInactive;
      }),
    [segmentResults, resolved, colors, currentIndex],
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* 1-vs-1 score header */}
      <View style={styles.topScoreHeader}>
        <View style={styles.scoreSideLeft}>
          <View style={[styles.playerAvatar, { backgroundColor: colors.primaryLight }]}>
            <Text style={[styles.avatarText, { color: colors.primary }]}>{userInitials}</Text>
          </View>
          <View>
            <Text style={[styles.playerNameText, { color: colors.textPrimary }]}>You</Text>
            <Text style={[styles.scoreValue, { color: colors.primary }]}>{userScore}</Text>
          </View>
        </View>

        <View style={styles.centerTimerBox}>
          <Text style={[styles.qIndexText, { color: colors.textMuted }]}>
            Q {currentIndex + 1} / {totalQuestions}
          </Text>
          <TimerRing
            secondsLeft={secondsLeft}
            total={ROUND_SECONDS}
            color={colors.warning}
            trackColor={colors.chipBackground}
            textColor={colors.textPrimary}
          />
        </View>

        <View style={styles.scoreSideRight}>
          <View style={styles.opponentTextCol}>
            <Text style={[styles.playerNameText, { color: colors.textPrimary }]} numberOfLines={1}>
              {opponentName}
            </Text>
            <Text style={[styles.scoreValue, { color: colors.error }]}>{opponentScore}</Text>
          </View>
          <View style={[styles.playerAvatar, { backgroundColor: colors.errorLight }]}>
            <Text style={[styles.avatarText, { color: colors.error }]}>{opponentInitials}</Text>
          </View>
        </View>
      </View>

      {/* Round progress */}
      <View
        style={styles.progressBarRow}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`Question ${currentIndex + 1} of ${totalQuestions}`}
      >
        {segmentColors.map((bg, i) => (
          <View key={i} style={[styles.barSegment, { backgroundColor: bg }]} />
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <DemoBadge visible={isDemo} style={styles.demoBadge} />

        {error && !isDemo ? (
          <View style={[styles.errorBar, { backgroundColor: colors.errorLight, borderColor: colors.error }]}>
            <Ionicons name="cloud-offline-outline" size={15} color={colors.error} />
            <Text style={[styles.errorText, { color: colors.error }]} numberOfLines={2}>
              {error}
            </Text>
            <TouchableOpacity onPress={refresh} accessibilityRole="button" accessibilityLabel="Retry">
              <Text style={[styles.errorRetry, { color: colors.error }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Road sign, or the live question image when the API sends one */}
        <View style={[styles.signCard, { backgroundColor: colors.cardHighlight }]}>
          {questionImage ? (
            <Image source={{ uri: questionImage }} style={styles.signImage} resizeMode="contain" />
          ) : (
            <View style={styles.noEntrySign}>
              <View style={styles.whiteDash} />
            </View>
          )}
        </View>

        <Text style={[styles.questionText, { color: colors.textPrimary }]}>{questionItalian}</Text>

        {questionTranslation ? (
          <View style={[styles.transCard, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="language" size={15} color={colors.primary} style={styles.transIcon} />
            <Text style={[styles.transText, { color: colors.textPrimary }]}>{questionTranslation}</Text>
          </View>
        ) : null}

        <View style={styles.choiceRow}>
          <ChoiceButton letter="V" label="VERO" state={choiceState('V')} disabled={resolved} onPress={resolveRound} />
          <ChoiceButton letter="F" label="FALSO" state={choiceState('F')} disabled={resolved} onPress={resolveRound} />
        </View>

        {opponentAnswered && (
          <View style={styles.opponentStatusRow}>
            <View style={[styles.miniBadge, { backgroundColor: colors.errorLight }]}>
              <Text style={[styles.miniBadgeText, { color: colors.error }]}>{opponentInitials}</Text>
            </View>
            <Text style={[styles.opponentStatusText, { color: colors.textMuted }]}>
              {opponentName} has already answered
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

export default LiveDuelScreen;

/* -------------------------------------------------------------------------- */
/* Styles (measured from the 780x1688 @2x design: px / 2 = pt)                */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  container: { flex: 1 },

  // Header: natural-width sides + space-between puts the timer at x=188.5 like the design
  topScoreHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 7,
  },
  scoreSideLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  scoreSideRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  opponentTextCol: { alignItems: 'flex-end' },
  playerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '800', includeFontPadding: false },
  playerNameText: { fontSize: 13, lineHeight: 16, fontWeight: '700', includeFontPadding: false },
  scoreValue: { fontSize: 24, lineHeight: 28, fontWeight: '900', includeFontPadding: false },

  centerTimerBox: { alignItems: 'center', gap: 3.5 },
  qIndexText: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.4,
    includeFontPadding: false,
  },
  timerRing: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  timerDigit: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },

  // 10 dashes: 28pt wide, 6pt gap, 6pt high, 28pt side padding
  progressBarRow: {
    flexDirection: 'row',
    paddingHorizontal: 28,
    gap: 6,
    marginTop: 13,
  },
  barSegment: { flex: 1, height: 6, borderRadius: 3 },

  content: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 32,
  },
  demoBadge: { alignSelf: 'center', marginBottom: 10 },
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  errorText: { flex: 1, fontSize: 12, lineHeight: 16, includeFontPadding: false },
  errorRetry: { fontSize: 12, fontWeight: '700', includeFontPadding: false },
  signCard: {
    height: 150,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  signImage: { width: 124, height: 124, borderRadius: 12 },
  noEntrySign: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: NO_ENTRY_RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whiteDash: {
    width: 64,
    height: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 3,
  },
  questionText: {
    fontSize: 19,
    lineHeight: 25,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 13,
    includeFontPadding: false,
  },
  transCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 10,
    paddingHorizontal: 13,
    borderRadius: 14,
    gap: 8,
    marginBottom: 14,
  },
  transIcon: { width: 14, marginTop: 2 },
  transText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 17,
    opacity: 0.78,
    includeFontPadding: false,
  },
  choiceRow: { flexDirection: 'row', gap: 13, marginBottom: 14 },
  choiceBtn: {
    flex: 1,
    height: 78,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceLetter: {
    fontSize: 32,
    lineHeight: 34,
    fontWeight: '900',
    includeFontPadding: false,
  },
  choiceLabel: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
  opponentStatusRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  miniBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBadgeText: { fontSize: 9, fontWeight: '800', includeFontPadding: false },
  opponentStatusText: { fontSize: 14, lineHeight: 18, fontWeight: '500', includeFontPadding: false },
});