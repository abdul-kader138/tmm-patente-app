import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  BackHandler,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeContext';
import { Ionicons } from '@expo/vector-icons';
import { mockBadges } from '../../api/mockData';
import { fetchProgressOverview, ProgressOverview } from '../../api/progressApi';
import { useApiResource } from '../../hooks/useApiResource';
import { DemoBadge } from '../../components/DemoBadge';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

interface ChartBar {
  day: string;
  height: number;
  active: boolean;
}

/* Design snapshot — shown whenever the API has no data for a block yet. */
const DEMO_CHART: ChartBar[] = [
  { day: 'M', height: 40, active: false },
  { day: 'T', height: 65, active: false },
  { day: 'W', height: 35, active: false },
  { day: 'T', height: 75, active: false },
  { day: 'F', height: 95, active: true },
  { day: 'S', height: 80, active: false },
  { day: 'S', height: 30, active: false },
];

const DEMO_TOPICS = [
  { name: 'Overtaking', percent: 54, color: '#EF4444' },
  { name: 'Right of way', percent: 63, color: '#F97316' },
  { name: 'Speed & distances', percent: 71, color: '#F59E0B' },
  { name: 'Danger signs', percent: 96, color: '#10B981' },
];

const TOPIC_COLORS = DEMO_TOPICS.map((topic) => topic.color);
const MAX_TOPIC_ROWS = DEMO_TOPICS.length;

const DEMO_READINESS = 78;
const DEMO_QUESTIONS = 389;
const DEMO_DAILY_AVERAGE = 56;
const DEMO_TOPIC_COUNT = 25;
const DEMO_BADGES_TOTAL = 24;

const BADGE_ICONS: Record<string, string> = {
  fire: 'flame',
  'alert-triangle': 'warning',
  award: 'trophy',
  lock: 'lock-closed',
  flame: 'flame',
  warning: 'warning',
  trophy: 'trophy',
  'lock-closed': 'lock-closed',
};

const iconFor = (icon: string) => BADGE_ICONS[icon] ?? 'ribbon';

export const ProgressScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const { colors } = useTheme();

  const [period, setPeriod] = useState<'Week' | 'Month'>('Week');

  const loadOverview = useCallback(
    () => fetchProgressOverview(period === 'Month' ? 'month' : 'week'),
    [period],
  );

  const {
    data,
    refreshing,
    refresh,
    isDemo: apiIsDemo,
  } = useApiResource<ProgressOverview>(loadOverview);

  // Design snapshot on screen: either the request is missing on the backend or no block loaded.
  const isDemo = apiIsDemo || Boolean(data?.pending);

  const periodLabel = period === 'Month' ? 'This month' : 'This week';

  const chartBars = useMemo<ChartBar[]>(() => {
    const activity = data?.activity;
    if (!activity || activity.length === 0) return DEMO_CHART;

    const peak = Math.max(...activity.map((entry) => entry.count), 1);
    return activity.map((entry) => ({
      day: entry.label,
      height: Math.max(18, Math.round((entry.count / peak) * 95)),
      active: entry.count > 0 && entry.count === peak,
    }));
  }, [data]);

  const readinessPercent = data?.readinessPercent ?? DEMO_READINESS;
  const questionsTotal = data?.questionsTotal ?? DEMO_QUESTIONS;
  const dailyAverage = data?.dailyAverage ?? DEMO_DAILY_AVERAGE;
  const topicCount = data?.topicCount ?? DEMO_TOPIC_COUNT;

  const topics = useMemo(
    () =>
      data?.topics && data.topics.length > 0
        ? data.topics.slice(0, MAX_TOPIC_ROWS).map((topic, index) => ({
            ...topic,
            color: TOPIC_COLORS[index % TOPIC_COLORS.length],
          }))
        : DEMO_TOPICS,
    [data],
  );

  const badges = data?.badges && data.badges.length > 0 ? data.badges : mockBadges;
  const badgesEarned = data?.badgesEarned ?? badges.filter((badge) => badge.unlocked).length;
  const badgesTotal = data?.badgesTotal ?? DEMO_BADGES_TOTAL;

  const handleBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('MainTabs', { screen: 'Home' });
    }
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          {navigation.canGoBack() && (
            <TouchableOpacity
              onPress={handleBack}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
            </TouchableOpacity>
          )}
          <Text style={[styles.title, { color: colors.textPrimary }]}>Progress</Text>
        </View>
        <View style={[styles.readinessPill, { backgroundColor: colors.primaryLight }]}>
          <Text style={[styles.readinessText, { color: colors.primary }]}>
            Readiness {readinessPercent}%
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />
        }
      >
        <DemoBadge visible={isDemo} />

        {/* Weekly Questions Bar Chart Card */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardHeaderRow}>
            <View>
              <Text style={[styles.bigStatNumber, { color: colors.textPrimary }]}>
                {questionsTotal.toLocaleString('en-US')} questions
              </Text>
              <Text style={[styles.cardSubText, { color: colors.textMuted }]}>
                {periodLabel} · avg {dailyAverage} a day
              </Text>
            </View>

            <View style={[styles.periodPill, { backgroundColor: colors.chipBackground }]}>
              <TouchableOpacity
                style={[styles.periodOption, period === 'Week' && { backgroundColor: colors.card }]}
                onPress={() => setPeriod('Week')}
              >
                <Text style={[styles.periodText, { color: colors.textPrimary }]}>Week</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.periodOption, period === 'Month' && { backgroundColor: colors.card }]}
                onPress={() => setPeriod('Month')}
              >
                <Text style={[styles.periodText, { color: colors.textMuted }]}>Month</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Bar Chart Bars */}
          <View style={styles.chartArea}>
            {chartBars.map((d, index) => (
              <View key={index} style={styles.barCol}>
                <View
                  style={[
                    styles.barFill,
                    {
                      height: d.height,
                      backgroundColor: d.active ? colors.primary : colors.chipBackground,
                    },
                  ]}
                />
                <Text
                  style={[
                    styles.barDayText,
                    {
                      color: d.active ? colors.textPrimary : colors.textMuted,
                      fontWeight: d.active ? '700' : '500',
                    },
                  ]}
                >
                  {d.day}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Topic Mastery Card */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>Topic mastery</Text>
            <Text style={[styles.linkSubtext, { color: colors.primary }]}>
              {topicCount} topics
            </Text>
          </View>

          <View style={styles.topicsProgressList}>
            {topics.map((t, idx) => (
              <View key={idx} style={styles.topicRow}>
                <View style={styles.topicTextRow}>
                  <Text style={[styles.topicLabel, { color: colors.textPrimary }]}>{t.name}</Text>
                  <Text style={[styles.topicPercent, { color: colors.textPrimary }]}>
                    {t.percent}%
                  </Text>
                </View>

                <View style={[styles.progressBarTrack, { backgroundColor: colors.chipBackground }]}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { backgroundColor: t.color, width: `${t.percent}%` },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* Gold League Leaderboard Banner */}
        <TouchableOpacity
          style={[styles.card, styles.leagueCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          activeOpacity={0.7}
        >
          <View style={[styles.leagueIconBox, { backgroundColor: colors.warningLight }]}>
            <Ionicons name="trophy" size={24} color={colors.warning} />
          </View>
          <View style={styles.leagueInfo}>
            <Text style={[styles.leagueTitle, { color: colors.textPrimary }]}>
              Gold league · #4 of 30
            </Text>
            <Text style={[styles.leagueSub, { color: colors.textMuted }]}>
              Top 5 move up on Sunday
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>

        {/* Badges Section */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>Badges</Text>
            <Text style={[styles.cardSubText, { color: colors.textMuted }]}>
              {badgesEarned} of {badgesTotal} earned
            </Text>
          </View>

          <View style={styles.badgesRow}>
            {badges.map((badge) => (
              <View key={badge.id} style={styles.badgeItem}>
                <View
                  style={[
                    styles.badgeCircle,
                    {
                      backgroundColor: badge.unlocked ? colors.primaryLight : colors.chipBackground,
                    },
                  ]}
                >
                  <Ionicons
                    name={iconFor(badge.icon) as any}
                    size={24}
                    color={badge.unlocked ? colors.primary : colors.textMuted}
                  />
                </View>
                <Text
                  style={[
                    styles.badgeName,
                    { color: badge.unlocked ? colors.textPrimary : colors.textMuted },
                  ]}
                  numberOfLines={2}
                >
                  {badge.name}
                </Text>
              </View>
            ))}
          </View>
        </View>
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
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    padding: 4,
    marginRight: 2,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
  },
  readinessPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  readinessText: {
    fontSize: 13,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 40,
    gap: 16,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  bigStatNumber: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 2,
  },
  cardSubText: {
    fontSize: 12,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  linkSubtext: {
    fontSize: 13,
    fontWeight: '700',
  },
  periodPill: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 10,
  },
  periodOption: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  periodText: {
    fontSize: 12,
    fontWeight: '600',
  },
  chartArea: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 120,
    paddingTop: 10,
  },
  barCol: {
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  barFill: {
    width: 28,
    borderRadius: 8,
  },
  barDayText: {
    fontSize: 12,
  },
  topicsProgressList: {
    gap: 14,
  },
  topicRow: {
    gap: 6,
  },
  topicTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  topicLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  topicPercent: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  leagueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  leagueIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leagueInfo: {
    flex: 1,
  },
  leagueTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 2,
  },
  leagueSub: {
    fontSize: 12,
  },
  badgesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  badgeItem: {
    alignItems: 'center',
    width: '23%',
    gap: 6,
  },
  badgeCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeName: {
    fontSize: 11,
    textAlign: 'center',
    fontWeight: '600',
    lineHeight: 14,
  },
});
