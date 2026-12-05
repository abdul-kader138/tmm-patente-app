import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  Switch,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { Ionicons } from '@expo/vector-icons';
import { ApiError, isMissingEndpointError } from '../../api/client';
import { QuizSetupOverview, fetchQuizSetup, startCustomQuiz } from '../../api/quizSettingsApi';
import { useApiResource } from '../../hooks/useApiResource';
import { useQuizPreferences } from '../../hooks/useQuizPreferences';
import { AUDIO_SPEEDS, QUIZ_CATEGORIES } from '../../storage/quizSettingsStorage';
import { DemoBadge } from '../../components/DemoBadge';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

export const QuizSettingsScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const { colors } = useTheme();
  const { showError, showInfo, showWarning } = useToast();

  // Preferences live in AsyncStorage through this hook, so every control below
  // reads and writes the same persisted object.
  const { preferences, update, toggleTopic } = useQuizPreferences();

  const loadSetup = useCallback(() => fetchQuizSetup(), []);
  const {
    data,
    loading,
    refreshing,
    refresh,
    isDemo: apiIsDemo,
    error,
  } = useApiResource<QuizSetupOverview>(loadSetup);

  const [starting, setStarting] = useState(false);

  const isDemo = apiIsDemo || Boolean(data?.pending);
  const topics = data?.topics ?? [];
  const rules = data?.rules ?? null;

  const rulesSummary = useMemo(() => {
    if (!rules) return '';
    const parts: string[] = [];
    if (rules.questionsCount > 0) parts.push(rules.questionsCount + ' questions');
    if (rules.timeLimitMinutes > 0) parts.push(rules.timeLimitMinutes + ' min');
    if (rules.maxErrors > 0) parts.push('max ' + rules.maxErrors + ' errors');
    return parts.join(' · ');
  }, [rules]);

  const cycleAudioSpeed = useCallback(() => {
    const index = AUDIO_SPEEDS.indexOf(preferences.audioSpeed);
    update({ audioSpeed: AUDIO_SPEEDS[(index + 1) % AUDIO_SPEEDS.length] });
  }, [preferences.audioSpeed, update]);

  const openPracticeSet = useCallback(() => {
    navigation.navigate('QuizQuestion', {
      topicId: preferences.topicIds[0],
      mode: 'practice',
      timeLimitMinutes: preferences.timeLimit,
    });
  }, [navigation, preferences.timeLimit, preferences.topicIds]);

  const handleStart = useCallback(async () => {
    if (starting) return;
    setStarting(true);

    try {
      const session = await startCustomQuiz({
        category: preferences.category,
        topicIds: preferences.topicIds,
        questionsCount: preferences.questionsCount,
        timeLimitMinutes: preferences.timeLimit,
        shuffle: preferences.shuffleQuestions,
      });

      if (session.questions.length > 0) {
        navigation.navigate('QuizQuestion', {
          questions: session.questions,
          topicId: session.topicId ?? undefined,
          mode: 'practice',
          timeLimitMinutes: preferences.timeLimit,
        });
        return;
      }

      showWarning('That custom sheet came back empty - starting a practice set instead.');
      openPracticeSet();
    } catch (err) {
      // Policy (b): while /topics/custom-quiz is unpublished the settings still
      // launch a quiz, built from the first selected topic.
      if (isMissingEndpointError(err)) {
        showInfo('Custom sheets are coming soon - starting a practice set instead.');
        openPracticeSet();
        return;
      }
      showError(err instanceof ApiError ? err.message : 'Could not start the custom quiz.');
    } finally {
      setStarting(false);
    }
  }, [navigation, openPracticeSet, preferences, showError, showInfo, showWarning, starting]);

  const handleWebLogin = useCallback(() => {
    showInfo('Web login is coming soon.');
  }, [showInfo]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Quiz settings</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <DemoBadge visible={isDemo} />

        {error && !isDemo ? (
          <View
            style={[styles.errorBar, { backgroundColor: colors.errorLight, borderColor: colors.border }]}
          >
            <Ionicons name="cloud-offline-outline" size={16} color={colors.error} />
            <Text style={[styles.errorText, { color: colors.textPrimary }]} numberOfLines={3}>
              {error}
            </Text>
            <TouchableOpacity onPress={refresh} accessibilityRole="button" accessibilityLabel="Retry">
              <Text style={[styles.errorRetry, { color: colors.primary }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* LICENCE CATEGORY */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>LICENCE CATEGORY</Text>
          <View style={styles.categoriesRow}>
            {QUIZ_CATEGORIES.map((item) => {
              const isSelected = preferences.category === item.code;
              return (
                <TouchableOpacity
                  key={item.code}
                  style={[
                    styles.catCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: isSelected ? colors.primary : colors.border,
                      borderWidth: isSelected ? 2 : 1,
                    },
                  ]}
                  onPress={() => update({ category: item.code })}
                >
                  <Text
                    style={[
                      styles.catCode,
                      { color: isSelected ? colors.primary : colors.textPrimary },
                    ]}
                  >
                    {item.code}
                  </Text>
                  <Text style={[styles.catLabel, { color: colors.textMuted }]}>{item.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* QUIZ TOPICS */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>QUIZ TOPICS</Text>
            <Text style={[styles.sectionMeta, { color: colors.textMuted }]}>
              {preferences.topicIds.length > 0
                ? `${preferences.topicIds.length} selected`
                : 'All topics'}
            </Text>
          </View>

          {loading && topics.length === 0 ? (
            <View style={styles.topicsState}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : topics.length === 0 ? (
            <Text style={[styles.topicsStateText, { color: colors.textMuted }]}>
              Topics appear here once the quiz library is published.
            </Text>
          ) : (
            <View style={styles.topicsWrap}>
              {topics.map((topic) => {
                const isSelected = preferences.topicIds.includes(topic.id);
                return (
                  <TouchableOpacity
                    key={topic.id}
                    style={[
                      styles.topicChip,
                      {
                        backgroundColor: isSelected ? colors.primary : colors.chipBackground,
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => toggleTopic(topic.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={topic.title}
                  >
                    <Text
                      style={[
                        styles.topicChipText,
                        { color: isSelected ? '#FFFFFF' : colors.textPrimary },
                      ]}
                      numberOfLines={1}
                    >
                      {topic.title}
                    </Text>
                    {topic.questionCount > 0 ? (
                      <Text
                        style={[
                          styles.topicChipCount,
                          { color: isSelected ? 'rgba(255, 255, 255, 0.85)' : colors.textMuted },
                        ]}
                      >
                        {topic.questionCount}
                      </Text>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* QUIZ SHEETS */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>QUIZ SHEETS</Text>

          {rulesSummary ? (
            <Text style={[styles.rulesHint, { color: colors.textMuted }]}>
              Ministerial rules: {rulesSummary}
            </Text>
          ) : null}

          <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {/* Questions per sheet */}
            <View style={styles.settingRow}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                Questions per sheet
              </Text>
              <View style={styles.stepperContainer}>
                <TouchableOpacity
                  style={[styles.stepperBtn, { backgroundColor: colors.chipBackground }]}
                  onPress={() =>
                    update({ questionsCount: Math.max(10, preferences.questionsCount - 5) })
                  }
                >
                  <Ionicons name="arrow-back" size={16} color={colors.textPrimary} />
                </TouchableOpacity>
                <Text style={[styles.stepperValue, { color: colors.textPrimary }]}>
                  {preferences.questionsCount}
                </Text>
                <TouchableOpacity
                  style={[styles.stepperBtn, { backgroundColor: colors.chipBackground }]}
                  onPress={() =>
                    update({ questionsCount: Math.min(60, preferences.questionsCount + 5) })
                  }
                >
                  <Ionicons name="add" size={16} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

            {/* Time limit */}
            <View style={styles.settingRow}>
              <View>
                <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>Time limit</Text>
                <Text style={[styles.settingSubtext, { color: colors.textMuted }]}>
                  Ministerial: {rules?.timeLimitMinutes ?? 20} minutes
                </Text>
              </View>
              <View style={styles.stepperContainer}>
                <TouchableOpacity
                  style={[styles.stepperBtn, { backgroundColor: colors.chipBackground }]}
                  onPress={() => update({ timeLimit: Math.max(10, preferences.timeLimit - 5) })}
                >
                  <Ionicons name="arrow-back" size={16} color={colors.textPrimary} />
                </TouchableOpacity>
                <Text style={[styles.stepperValue, { color: colors.textPrimary }]}>
                  {preferences.timeLimit}
                </Text>
                <TouchableOpacity
                  style={[styles.stepperBtn, { backgroundColor: colors.chipBackground }]}
                  onPress={() => update({ timeLimit: Math.min(40, preferences.timeLimit + 5) })}
                >
                  <Ionicons name="add" size={16} color={colors.textPrimary} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

            {/* Shuffle questions */}
            <View style={styles.settingRow}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                Shuffle questions
              </Text>
              <Switch
                value={preferences.shuffleQuestions}
                onValueChange={(next) => update({ shuffleQuestions: next })}
                trackColor={{ false: colors.indicatorInactive, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

            {/* Show answer after each quiz */}
            <View style={styles.settingRow}>
              <View>
                <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                  Show answer after each quiz
                </Text>
                <Text style={[styles.settingSubtext, { color: colors.textMuted }]}>
                  Off in exam simulation
                </Text>
              </View>
              <Switch
                value={preferences.showAnswerInstantly}
                onValueChange={(next) => update({ showAnswerInstantly: next })}
                trackColor={{ false: colors.indicatorInactive, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>
        </View>
        {/* LANGUAGE & AUDIO */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>LANGUAGE & AUDIO</Text>
          <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {/* Translation under the question */}
            <View style={styles.settingRow}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                Translation under the question
              </Text>
              <Switch
                value={preferences.showTranslation}
                onValueChange={(next) => update({ showTranslation: next })}
                trackColor={{ false: colors.indicatorInactive, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

            {/* Read questions aloud */}
            <View style={styles.settingRow}>
              <View>
                <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>
                  Read questions aloud
                </Text>
                <Text style={[styles.settingSubtext, { color: colors.textMuted }]}>
                  Italian voice
                </Text>
              </View>
              <Switch
                value={preferences.readAloud}
                onValueChange={(next) => update({ readAloud: next })}
                trackColor={{ false: colors.indicatorInactive, true: colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={[styles.divider, { backgroundColor: colors.borderLight }]} />

            {/* Audio speed */}
            <TouchableOpacity style={styles.settingRow} onPress={cycleAudioSpeed}>
              <Text style={[styles.settingLabel, { color: colors.textPrimary }]}>Audio speed</Text>
              <View style={styles.speedSelectorRow}>
                <Text style={[styles.speedText, { color: colors.textMuted }]}>
                  {preferences.audioSpeed}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Start the custom sheet */}
        <View style={styles.startBlock}>
          <TouchableOpacity
            style={[styles.startButton, { backgroundColor: colors.primary }]}
            onPress={handleStart}
            disabled={starting}
            accessibilityRole="button"
            accessibilityLabel="Start custom quiz"
          >
            {starting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="play" size={16} color="#FFFFFF" />
                <Text style={styles.startButtonText}>
                  Start custom quiz · {preferences.questionsCount} questions
                </Text>
              </>
            )}
          </TouchableOpacity>
          <Text style={[styles.startHint, { color: colors.textMuted }]}>
            Preferences are saved on this device.
          </Text>
        </View>

        {/* Login on web app card */}
        <TouchableOpacity
          style={[styles.webQrCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={handleWebLogin}
        >
          <View style={[styles.qrIconBox, { backgroundColor: colors.primaryLight }]}>
            <Ionicons name="qr-code-outline" size={22} color={colors.primary} />
          </View>
          <View style={styles.qrInfo}>
            <Text style={[styles.qrTitle, { color: colors.textPrimary }]}>Login on the web app</Text>
            <Text style={[styles.qrSubtitle, { color: colors.textMuted }]}>
              Scan the QR code from your computer
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  backButton: {
    padding: 6,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 40,
    gap: 20,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionMeta: {
    fontSize: 11,
    fontWeight: '700',
  },
  categoriesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  catCard: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 2,
  },
  catCode: {
    fontSize: 16,
    fontWeight: '800',
  },
  catLabel: {
    fontSize: 11,
  },
  topicsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  topicChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    maxWidth: '100%',
  },
  topicChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  topicChipCount: {
    fontSize: 11,
    fontWeight: '600',
  },
  topicsState: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  topicsStateText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  rulesHint: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  groupCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  settingLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  settingSubtext: {
    fontSize: 12,
    marginTop: 2,
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepperBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    fontSize: 16,
    fontWeight: '700',
    minWidth: 24,
    textAlign: 'center',
  },
  divider: {
    height: 1,
    marginLeft: 16,
  },
  speedSelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  speedText: {
    fontSize: 14,
    fontWeight: '600',
  },
  startBlock: {
    gap: 8,
  },
  startButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 16,
  },
  startButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  startHint: {
    fontSize: 11.5,
    textAlign: 'center',
  },
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
  },
  errorRetry: {
    fontSize: 12,
    fontWeight: '700',
  },
  webQrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    gap: 14,
  },
  qrIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrInfo: {
    flex: 1,
  },
  qrTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  qrSubtitle: {
    fontSize: 12,
  },
});
