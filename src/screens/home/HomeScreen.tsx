import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { fetchHomeDashboard, HomeDashboardData } from '../../api/homeApi';
import { getHeaderTopInset } from '../../utils/safeArea';
import Svg, { Rect, Polygon } from 'react-native-svg';
import {
  Flame,
  Bell,
  LayoutGrid,
  Clock,
  BookOpen,
  Users,
  TriangleAlert,
  Trophy,
  Headphones,
} from 'lucide-react-native';
import { CircularGauge } from '../../components/common/CircularGauge';

const LessonsVideoIcon: React.FC<{ color: string; size?: number }> = ({ color, size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Rect x="2" y="3.5" width="20" height="17" rx="2.5" stroke={color} strokeWidth="2" />
    <Polygon
      points="10,8 16.5,12 10,16"
      stroke={color}
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="none"
    />
  </Svg>
);

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getInitials(firstName?: string | null, lastName?: string | null, fullName?: string | null, email?: string | null): string {
  const f = firstName?.trim();
  const l = lastName?.trim();
  if (f && l) return `${f[0]}${l[0]}`.toUpperCase();
  if (f) return f.slice(0, 2).toUpperCase();
  if (fullName?.trim()) {
    const parts = fullName.trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return parts[0].slice(0, 2).toUpperCase();
  }
  if (email?.trim()) return email.trim().slice(0, 2).toUpperCase();
  return 'TP';
}

const DEFAULT_DASHBOARD: HomeDashboardData = {
  streakDays: 0,
  readinessPercent: 0,
  readinessTitle: 'Start your preparation',
  readinessSubtitle: 'Take a practice quiz or exam simulation',
  videosCount: null,
  topicsCount: null,
  dictionaryCount: null,
  signsCount: null,
  eClassLive: false,
  eClassSubtitle: 'Live classes',
  latestLearning: null,
  unreadSupportCount: 0,
  supportSubtitle: 'Ask our teachers anytime',
};

export const HomeScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { isDark } = useTheme();
  const { user, refreshSession } = useAuth();

  const [dashboard, setDashboard] = useState<HomeDashboardData>(DEFAULT_DASHBOARD);
  const [refreshing, setRefreshing] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await fetchHomeDashboard();
      setDashboard(data);
    } catch {
      // Keep last known dashboard state on transient network failure.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
    }, [loadDashboard]),
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.allSettled([refreshSession(), loadDashboard()]);
    } finally {
      setRefreshing(false);
    }
  }, [refreshSession, loadDashboard]);

  const displayName =
    user?.first_name?.trim() ||
    user?.name?.trim().split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    'Learner';
  const initials = getInitials(user?.first_name, user?.last_name, user?.name, user?.email);
  const greeting = getTimeGreeting();

  const videosLabel =
    dashboard.videosCount !== null ? `${dashboard.videosCount.toLocaleString()} videos` : 'Video lessons';
  const topicsLabel =
    dashboard.topicsCount !== null ? `${dashboard.topicsCount.toLocaleString()} chapters` : 'Study topics';
  const dictionaryLabel =
    dashboard.dictionaryCount !== null ? `${dashboard.dictionaryCount.toLocaleString()} words` : 'Key terms';
  const signsLabel =
    dashboard.signsCount !== null ? `${dashboard.signsCount.toLocaleString()} signs` : 'Road signs';

  const statusBarOffset = getHeaderTopInset(insets, 16);

  const horizontalMargin = 20;
  const contentWidth = Math.min(width - horizontalMargin * 2, 420);

  return (
    <View style={[styles.root, { backgroundColor: isDark ? '#0A0E18' : '#F5F7FB' }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: statusBarOffset,
            paddingBottom: 32,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={isDark ? '#5B7CFF' : '#2D5BFF'}
          />
        }
      >
        <View style={[styles.mainContent, { width: contentWidth }]}>
          {/* Top Header */}
          <View style={styles.topHeader}>
            <View style={styles.userSection}>
              <TouchableOpacity
                style={[
                  styles.avatar,
                  { backgroundColor: isDark ? '#1B2547' : '#EFF4FF' },
                ]}
                activeOpacity={0.8}
                onPress={() => navigation.navigate('MainTabs', { screen: 'Me' })}
                accessibilityRole="button"
                accessibilityLabel="Go to profile"
              >
                {user?.avatar_url ? (
                  <Image source={{ uri: user.avatar_url }} style={styles.avatarImage} />
                ) : (
                  <Text
                    style={[
                      styles.avatarText,
                      { color: isDark ? '#5B7CFF' : '#2D5BFF' },
                    ]}
                  >
                    {initials}
                  </Text>
                )}
              </TouchableOpacity>
              <View>
                <Text
                  style={[
                    styles.greetingText,
                    { color: isDark ? '#8E95A5' : '#64748B' },
                  ]}
                >
                  {greeting}
                </Text>
                <Text
                  style={[
                    styles.userName,
                    { color: isDark ? '#FFFFFF' : '#101828' },
                  ]}
                  numberOfLines={1}
                >
                  {displayName}
                </Text>
              </View>
            </View>

            <View style={styles.headerRight}>
              {/* Streak Pill */}
              <View
                style={[
                  styles.streakPill,
                  { backgroundColor: isDark ? '#261F1A' : '#FFF7ED' },
                ]}
              >
                <Flame size={16} color="#F97316" fill="#F97316" />
                <Text
                  style={[
                    styles.streakText,
                    { color: isDark ? '#FFFFFF' : '#101828' },
                  ]}
                >
                  {dashboard.streakDays}
                </Text>
              </View>

              {/* Notification Bell */}
              <TouchableOpacity
                style={[
                  styles.iconButton,
                  {
                    backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                    borderColor: isDark ? '#1E2740' : '#EAECF0',
                  },
                ]}
                onPress={() => navigation.navigate('SupportChat')}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Notifications"
              >
                <Bell
                  size={19}
                  color={isDark ? '#FFFFFF' : '#101828'}
                  strokeWidth={2}
                />
                {dashboard.unreadSupportCount > 0 && (
                  <View
                    style={[
                      styles.badgeDot,
                      {
                        borderColor: isDark ? '#131A2A' : '#FFFFFF',
                      },
                    ]}
                  />
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Hero Card: Exam Readiness */}
          <LinearGradient
            colors={
              isDark
                ? ['#152657', '#1F3A9E', '#3253D9']
                : ['#1D3ED6', '#2F5BFF', '#5679FF']
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            <View style={styles.heroLeft}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => navigation.navigate('Progress')}
                accessibilityRole="button"
                accessibilityLabel="View exam readiness progress"
              >
                <Text style={styles.heroTag}>EXAM READINESS</Text>
                <Text style={styles.heroTitle}>{dashboard.readinessTitle}</Text>
                <Text style={styles.heroSub}>{dashboard.readinessSubtitle}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.heroButton}
                onPress={() => navigation.navigate('ExamSimulation')}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Start exam simulation"
              >
                <Text style={styles.heroButtonText}>Exam simulation</Text>
              </TouchableOpacity>
            </View>

            {/* Pure Code-Driven SVG Circular Readiness Gauge */}
            <TouchableOpacity
              style={styles.heroRight}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('Progress')}
              accessibilityRole="button"
              accessibilityLabel="View progress statistics"
            >
              <CircularGauge
                value={dashboard.readinessPercent}
                size={92}
                strokeWidth={7}
                trackColor="rgba(255, 255, 255, 0.20)"
                progressColor="#FFFFFF"
                textColor="#FFFFFF"
                fontSize={20}
              />
            </TouchableOpacity>
          </LinearGradient>

          {/* 6-Grid Feature Cards (3 columns x 2 rows) */}
          <View style={styles.gridContainer}>
            {/* Row 1 */}
            <View style={styles.gridRow}>
              {/* 1. Lessons */}
              <TouchableOpacity
                style={[
                  styles.gridCard,
                  {
                    backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                    borderColor: isDark ? '#1E2740' : '#EAECF0',
                  },
                ]}
                onPress={() =>
                  navigation.navigate('MainTabs', { screen: 'Learn' })
                }
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Lessons, 124 videos"
              >
                <View
                  style={[
                    styles.gridIconBox,
                    { backgroundColor: isDark ? '#1A2544' : '#EFF4FF' },
                  ]}
                >
                  <LessonsVideoIcon
                    color={isDark ? '#5B7CFF' : '#2D5BFF'}
                    size={20}
                  />
                </View>
                <Text
                  style={[
                    styles.gridTitle,
                    { color: isDark ? '#FFFFFF' : '#101828' },
                  ]}
                >
                  Lessons
                </Text>
                <Text
                  style={[
                    styles.gridSubtitle,
                    { color: isDark ? '#8E95A5' : '#64748B' },
                  ]}
                >
                  {videosLabel}
                </Text>
              </TouchableOpacity>

              {/* 2. Topics */}
              <TouchableOpacity
                style={[
                  styles.gridCard,
                  {
                    backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                    borderColor: isDark ? '#1E2740' : '#EAECF0',
                  },
                ]}
                onPress={() =>
                  navigation.navigate('MainTabs', { screen: 'Topics' })
                }
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Topics, 25 chapters"
              >
                <View
                  style={[
                    styles.gridIconBox,
                    { backgroundColor: isDark ? '#231C3D' : '#F5F3FF' },
                  ]}
                >
                  <LayoutGrid size={20} color="#8B5CF6" strokeWidth={2} />
                </View>
                <Text
                  style={[
                    styles.gridTitle,
                    { color: isDark ? '#FFFFFF' : '#101828' },
                  ]}
                >
                  Topics
                </Text>
                <Text
                  style={[
                    styles.gridSubtitle,
                    { color: isDark ? '#8E95A5' : '#64748B' },
                  ]}
                >
                  {topicsLabel}
                </Text>
              </TouchableOpacity>

              {/* 3. Exam test */}
              <TouchableOpacity
                style={[
                  styles.gridCard,
                  {
                    backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                    borderColor: isDark ? '#1E2740' : '#EAECF0',
                  },
                ]}
                onPress={() => navigation.navigate('ExamSimulation')}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Exam test, 30 questions, 20 minutes"
              >
                <View
                  style={[
                    styles.gridIconBox,
                    { backgroundColor: isDark ? '#142C24' : '#ECFDF5' },
                  ]}
                >
                  <Clock size={20} color="#10B981" strokeWidth={2} />
                </View>
                <Text
                  style={[
                    styles.gridTitle,
                    { color: isDark ? '#FFFFFF' : '#101828' },
                  ]}
                >
                  Exam test
                </Text>
                <Text
                  style={[
                    styles.gridSubtitle,
                    { color: isDark ? '#8E95A5' : '#64748B' },
                  ]}
                >
                  30 Q · 20 min
                </Text>
              </TouchableOpacity>
            </View>

            {/* Row 2 */}
            <View style={styles.gridRow}>
              {/* 4. Dictionary */}
              <TouchableOpacity
                style={[
                  styles.gridCard,
                  {
                    backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                    borderColor: isDark ? '#1E2740' : '#EAECF0',
                  },
                ]}
                onPress={() => navigation.navigate('MainTabs', { screen: 'Dictionary' })}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Dictionary, 1900 words"
              >
                <View
                  style={[
                    styles.gridIconBox,
                    { backgroundColor: isDark ? '#2E2514' : '#FFFBEB' },
                  ]}
                >
                  <BookOpen size={20} color="#F59E0B" strokeWidth={2} />
                </View>
                <Text
                  style={[
                    styles.gridTitle,
                    { color: isDark ? '#FFFFFF' : '#101828' },
                  ]}
                >
                  Dictionary
                </Text>
                <Text
                  style={[
                    styles.gridSubtitle,
                    { color: isDark ? '#8E95A5' : '#64748B' },
                  ]}
                >
                  {dictionaryLabel}
                </Text>
              </TouchableOpacity>

              {/* 5. E-Class */}
              <TouchableOpacity
                style={[
                  styles.gridCard,
                  {
                    backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                    borderColor: isDark ? '#1E2740' : '#EAECF0',
                  },
                ]}
                onPress={() =>
                  navigation.navigate('MainTabs', { screen: 'EClass' })
                }
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="E-Class, Live 20:30"
              >
                <View style={styles.eClassTopRow}>
                  <View
                    style={[
                      styles.gridIconBox,
                      { backgroundColor: isDark ? '#301B1E' : '#FEF2F2' },
                    ]}
                  >
                    <Users size={20} color="#EF4444" strokeWidth={2} />
                  </View>
                  {dashboard.eClassLive && (
                    <View style={styles.liveTag}>
                      <Text style={styles.liveTagText}>LIVE</Text>
                    </View>
                  )}
                </View>
                <Text
                  style={[
                    styles.gridTitle,
                    { color: isDark ? '#FFFFFF' : '#101828' },
                  ]}
                >
                  E-Class
                </Text>
                <Text
                  style={[
                    styles.gridSubtitle,
                    { color: isDark ? '#8E95A5' : '#64748B' },
                  ]}
                >
                  {dashboard.eClassSubtitle}
                </Text>
              </TouchableOpacity>

              {/* 6. Road signs */}
              <TouchableOpacity
                style={[
                  styles.gridCard,
                  {
                    backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                    borderColor: isDark ? '#1E2740' : '#EAECF0',
                  },
                ]}
                onPress={() =>
                  navigation.navigate('MainTabs', { screen: 'RoadSigns' })
                }
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Road signs, 400 plus signs"
              >
                <View
                  style={[
                    styles.gridIconBox,
                    { backgroundColor: isDark ? '#16223C' : '#EFF6FF' },
                  ]}
                >
                  <TriangleAlert
                    size={20}
                    color={isDark ? '#5B7CFF' : '#2D5BFF'}
                    strokeWidth={2}
                  />
                </View>
                <Text
                  style={[
                    styles.gridTitle,
                    { color: isDark ? '#FFFFFF' : '#101828' },
                  ]}
                >
                  Road signs
                </Text>
                <Text
                  style={[
                    styles.gridSubtitle,
                    { color: isDark ? '#8E95A5' : '#64748B' },
                  ]}
                >
                  {signsLabel}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Continue Learning Card */}
          <TouchableOpacity
            style={[
              styles.continueCard,
              {
                backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                borderColor: isDark ? '#1E2740' : '#EAECF0',
              },
            ]}
            onPress={() => navigation.navigate('StudyMode')}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Continue study mode, Definizioni stradali: la strada"
          >
            <View
              style={[
                styles.continuePlayBox,
                { backgroundColor: isDark ? '#5B7CFF' : '#2D5BFF' },
              ]}
            >
              <Svg width={16} height={16} viewBox="0 0 24 24" style={{ marginLeft: 2 }}>
                <Polygon points="7.5,5.5 18.5,12 7.5,18.5" fill="#FFFFFF" />
              </Svg>
            </View>
            <View style={styles.continueInfo}>
              <Text
                style={[
                  styles.continueTag,
                  { color: isDark ? '#8E95A5' : '#64748B' },
                ]}
              >
                {dashboard.latestLearning?.tag || 'START · STUDY MODE'}
              </Text>
              <Text
                style={[
                  styles.continueTitle,
                  { color: isDark ? '#FFFFFF' : '#101828' },
                ]}
                numberOfLines={1}
              >
                {dashboard.latestLearning?.title || 'Start your first study topic'}
              </Text>
              <View style={styles.progressRow}>
                <View
                  style={[
                    styles.progressBarBg,
                    { backgroundColor: isDark ? '#1E2740' : '#E7EAF0' },
                  ]}
                >
                  <View
                    style={[
                      styles.progressBarFill,
                      {
                        backgroundColor: isDark ? '#5B7CFF' : '#2D5BFF',
                        width: `${dashboard.latestLearning?.percent ?? 0}%`,
                      },
                    ]}
                  />
                </View>
                <Text
                  style={[
                    styles.progressRatio,
                    { color: isDark ? '#8E95A5' : '#64748B' },
                  ]}
                >
                  {dashboard.latestLearning
                    ? `${dashboard.latestLearning.completed} / ${dashboard.latestLearning.total}`
                    : '0 / 10'}
                </Text>
              </View>
            </View>
          </TouchableOpacity>

          {/* Bottom Split Cards: Quiz Challenge & Support 24h */}
          <View style={styles.bottomRow}>
            {/* Quiz Challenge */}
            <TouchableOpacity
              style={[
                styles.bottomCard,
                {
                  backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                  borderColor: isDark ? '#1E2740' : '#EAECF0',
                },
              ]}
              onPress={() => navigation.navigate('QuizChallenge')}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Quiz challenge, duel a friend"
            >
              <View
                style={[
                  styles.bottomIconBox,
                  { backgroundColor: isDark ? '#2E2514' : '#FFFBEB' },
                ]}
              >
                <Trophy size={20} color="#F59E0B" strokeWidth={2} />
              </View>
              <Text
                style={[
                  styles.bottomCardTitle,
                  { color: isDark ? '#FFFFFF' : '#101828' },
                ]}
              >
                Quiz challenge
              </Text>
              <Text
                style={[
                  styles.bottomCardSub,
                  { color: isDark ? '#8E95A5' : '#64748B' },
                ]}
              >
                Duel a friend · live 20:30
              </Text>
            </TouchableOpacity>

            {/* Support 24h */}
            <TouchableOpacity
              style={[
                styles.bottomCard,
                {
                  backgroundColor: isDark ? '#131A2A' : '#FFFFFF',
                  borderColor: isDark ? '#1E2740' : '#EAECF0',
                },
              ]}
              onPress={() => navigation.navigate('SupportChat')}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Support 24h, 2 new messages"
            >
              <View style={styles.supportHeaderRow}>
                <View
                  style={[
                    styles.bottomIconBox,
                    { backgroundColor: isDark ? '#142C24' : '#ECFDF5' },
                  ]}
                >
                  <Headphones size={20} color="#10B981" strokeWidth={2} />
                </View>
                {dashboard.unreadSupportCount > 0 && (
                  <View style={styles.badgeNumber}>
                    <Text style={styles.badgeNumberText}>{dashboard.unreadSupportCount}</Text>
                  </View>
                )}
              </View>
              <Text
                style={[
                  styles.bottomCardTitle,
                  { color: isDark ? '#FFFFFF' : '#101828' },
                ]}
              >
                Support 24h
              </Text>
              <Text
                style={[
                  styles.bottomCardSub,
                  { color: isDark ? '#8E95A5' : '#64748B' },
                ]}
              >
                {dashboard.supportSubtitle}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  mainContent: {
    alignItems: 'center',
  },
  topHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  userSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  greetingText: {
    fontSize: 13,
    fontWeight: '400',
    marginBottom: 2,
  },
  userName: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 19,
    gap: 6,
  },
  streakText: {
    fontSize: 15,
    fontWeight: '800',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badgeDot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
  },
  heroCard: {
    width: '100%',
    borderRadius: 24,
    paddingVertical: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  heroLeft: {
    flex: 1,
    paddingRight: 8,
  },
  heroTag: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 3,
  },
  heroSub: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  heroButton: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 12,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
  },
  heroButtonText: {
    color: '#101828',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  heroRight: {
    marginLeft: 6,
    width: 92,
    height: 92,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  gaugeImage: {
    width: 104,
    height: 104,
  },
  gaugeText: {
    position: 'absolute',
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  gridContainer: {
    width: '100%',
    gap: 10,
    marginBottom: 16,
  },
  gridRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  gridCard: {
    flex: 1,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    minHeight: 118,
    alignItems: 'flex-start',
  },
  gridIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  eClassTopRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  liveTag: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  liveTagText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  gridTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  gridSubtitle: {
    fontSize: 12,
    fontWeight: '400',
    letterSpacing: -0.1,
  },
  continueCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    gap: 14,
    marginBottom: 16,
  },
  continuePlayBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueInfo: {
    flex: 1,
  },
  continueTag: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  continueTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 8,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  progressBarBg: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressRatio: {
    fontSize: 12,
    fontWeight: '600',
  },
  bottomRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  bottomCard: {
    flex: 1,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    alignItems: 'flex-start',
  },
  supportHeaderRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  badgeNumber: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeNumberText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  bottomIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  bottomCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  bottomCardSub: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: -0.1,
  },
});
