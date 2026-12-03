import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  Image,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Polygon, Rect, Circle } from 'react-native-svg';
import { Search, Check, Download, Lock, ChevronRight, X } from 'lucide-react-native';

import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../theme/ThemeContext';
import { getHeaderTopInset } from '../../utils/safeArea';
import { fetchVideoLessons, LessonStatus, VideoLessonItem } from '../../api/learnApi';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

/* -------------------------------------------------------------------------- */
/*  Design tokens (measured from the mockup, 1dp = 2px)                       */
/* -------------------------------------------------------------------------- */

const HORIZONTAL_MARGIN = 20;
const MAX_CONTENT_WIDTH = 420;

const palette = (isDark: boolean) => ({
  bg: isDark ? '#0A0E18' : '#F5F7FB',
  textPrimary: isDark ? '#FFFFFF' : '#101828',
  textMuted: isDark ? '#8E95A5' : '#9AA3B5',
  surface: isDark ? '#141A29' : '#FFFFFF',
  border: isDark ? '#222A3E' : '#E6EAF2',
  searchIcon: isDark ? '#CBD5E1' : '#101828',
  chipText: isDark ? '#94A3B8' : '#475467',
  accent: '#2D5BFF',
  badgeBg: isDark ? 'rgba(45, 91, 255, 0.2)' : '#EAF0FF',
  badgeText: isDark ? '#5B7CFF' : '#2D5BFF',
  actionBg: isDark ? '#1E293B' : '#EDF0F7',
  downloadIcon: isDark ? '#94A3B8' : '#475569',
  lockIcon: isDark ? '#64748B' : '#9AA3B5',
  success: '#10B981',
});

/* -------------------------------------------------------------------------- */
/*  Pure vector road signs                                                    */
/* -------------------------------------------------------------------------- */

/** Railway level crossing danger sign (with barrier) */
const LevelCrossingSign: React.FC<{ width?: number; height?: number }> = ({
  width = 100,
  height = 87.5,
}) => (
  <Svg width={width} height={height} viewBox="0 0 200 175">
    <Polygon
      points="100,4 196,172 4,172"
      fill="#D82D20"
      stroke="#D82D20"
      strokeWidth="6"
      strokeLinejoin="round"
      strokeLinecap="round"
    />
    <Polygon points="100,43 163,152 37,152" fill="#FFFFFF" />
    {/* rails */}
    <Rect x={58} y={105} width={84} height={9} fill="#111827" />
    <Rect x={58} y={128} width={84} height={9} fill="#111827" />
    {/* 5 evenly spaced pickets: 62 → 135, pitch 18.25 */}
    <Rect x={62} y={94} width={7} height={49} fill="#111827" />
    <Rect x={80.25} y={94} width={7} height={49} fill="#111827" />
    <Rect x={98.5} y={94} width={7} height={49} fill="#111827" />
    <Rect x={116.75} y={94} width={7} height={49} fill="#111827" />
    <Rect x={135} y={94} width={7} height={49} fill="#111827" />
  </Svg>
);

/** General danger sign (!) */
const DangerSign: React.FC<{ width?: number; height?: number }> = ({
  width = 40,
  height = 37.5,
}) => (
  <Svg width={width} height={height} viewBox="0 0 45 42">
    <Path
      d="M 22.5 3 L 42.5 39 A 2 2 0 0 1 40.5 41 L 4.5 41 A 2 2 0 0 1 2.5 39 Z"
      fill="#D82D20"
      stroke="#D82D20"
      strokeWidth={1.5}
      strokeLinejoin="round"
    />
    <Polygon points="22.5,11 37.5,37 7.5,37" fill="#FFFFFF" />
    <Rect x={21.2} y={18} width={2.6} height={10} rx={1.3} fill="#111827" />
    <Circle cx={22.5} cy={32} r={1.5} fill="#111827" />
  </Svg>
);

/** Inverted yield / give way sign */
const YieldSign: React.FC<{ width?: number; height?: number }> = ({
  width = 40,
  height = 37.5,
}) => (
  <Svg width={width} height={height} viewBox="0 0 45 42">
    <Path
      d="M 4.5 3 L 40.5 3 A 2 2 0 0 1 42.5 5 L 24.5 39 A 2 2 0 0 1 20.5 39 L 2.5 5 A 2 2 0 0 1 4.5 3 Z"
      fill="#D82D20"
      stroke="#D82D20"
      strokeWidth={1.5}
      strokeLinejoin="round"
    />
    <Polygon points="22.5,32 37.5,7 7.5,7" fill="#FFFFFF" />
  </Svg>
);

/* -------------------------------------------------------------------------- */
/*  Data                                                                      */
/* -------------------------------------------------------------------------- */

const LESSON_GRADIENTS: [string, string][] = [
  ['#8E1F1C', '#CB2C20'],
  ['#5E2A9E', '#7650DE'],
  ['#8A5006', '#E58C0A'],
  ['#1E3A8F', '#2B55E8'],
];

const STATUS_LABEL: Record<LessonStatus, string> = {
  watched: 'Watched',
  downloaded: 'Downloaded',
  locked: 'Full version',
  available: 'Ready to watch',
};

export const VideoLessonsScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { isDark } = useTheme();

  const [activeCategory, setActiveCategory] = useState('All');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [lessons, setLessons] = useState<VideoLessonItem[]>([]);
  const [categories, setCategories] = useState<string[]>(['All']);
  const [featured, setFeatured] = useState<VideoLessonItem | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [totalHoursLabel, setTotalHoursLabel] = useState('0 h');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const colors = useMemo(() => palette(isDark), [isDark]);

  const loadVideos = useCallback(async () => {
    try {
      const overview = await fetchVideoLessons();
      setLessons(overview.lessons);
      setCategories(overview.categories);
      setFeatured(overview.featured);
      setTotalCount(overview.totalCount);
      setTotalHoursLabel(overview.totalHoursLabel);
    } catch {
      // Keep last known list on transient failure.
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadVideos();
    }, [loadVideos]),
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadVideos();
    } finally {
      setRefreshing(false);
    }
  }, [loadVideos]);

  const filteredLessons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return lessons.filter((item) => {
      const catMatch = activeCategory === 'All' || item.category === activeCategory;
      const queryMatch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.chapterTitle.toLowerCase().includes(q) ||
        String(item.lessonNumber) === q;
      return catMatch && queryMatch;
    });
  }, [activeCategory, lessons, searchQuery]);

  // Mockup: title block starts ~4dp below the status bar
  const statusBarOffset = getHeaderTopInset(insets, 4);
  const contentWidth = Math.min(width - HORIZONTAL_MARGIN * 2, MAX_CONTENT_WIDTH);

  const handleOpenLesson = (lessonId: number, title: string) => {
    navigation.navigate('LessonPlayer', { lessonId, title });
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: statusBarOffset, paddingBottom: 40 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
        }
      >
        <View style={{ width: contentWidth }}>
          {/* ------------------------------ Header ------------------------------ */}
          <View style={styles.topHeader}>
            <View style={styles.headerTitles}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Lessons</Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                {totalCount > 0 ? `${totalCount} videos · ${totalHoursLabel}` : 'Video lessons'}
              </Text>
            </View>

            <TouchableOpacity
              style={[
                styles.searchButton,
                { backgroundColor: colors.surface, borderColor: isDark ? colors.border : '#EEF1F7' },
              ]}
              onPress={() => {
                setSearchOpen((prev) => {
                  if (prev) setSearchQuery('');
                  return !prev;
                });
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Search video lessons"
            >
              {searchOpen ? (
                <X size={18} color={colors.searchIcon} strokeWidth={2.2} />
              ) : (
                <Search size={18} color={colors.searchIcon} strokeWidth={2.2} />
              )}
            </TouchableOpacity>
          </View>

          {searchOpen && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                height: 42,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
                paddingHorizontal: 12,
                marginBottom: 12,
                gap: 8,
              }}
            >
              <Search size={16} color={colors.textMuted} />
              <TextInput
                style={{ flex: 1, fontSize: 14, color: colors.textPrimary }}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search lessons..."
                placeholderTextColor={colors.textMuted}
                autoFocus
              />
            </View>
          )}

          {/* --------------------------- Category chips ------------------------- */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.categoryScroll}
            contentContainerStyle={styles.categoryContainer}
          >
            {categories.map((cat) => {
              const isActive = cat === activeCategory;
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => setActiveCategory(cat)}
                  hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }}
                  style={[
                    styles.categoryChip,
                    isActive
                      ? { backgroundColor: colors.accent }
                      : {
                          backgroundColor: colors.surface,
                          borderWidth: 1,
                          borderColor: colors.border,
                        },
                  ]}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                >
                  <Text
                    style={[
                      styles.categoryText,
                      isActive
                        ? styles.categoryTextActive
                        : { color: colors.chipText, fontWeight: '600' },
                    ]}
                  >
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* ------------------------- Featured / hero card --------------------- */}
          {featured && (
            <TouchableOpacity
              style={styles.featuredCard}
              onPress={() =>
                handleOpenLesson(featured.id, `Lesson ${featured.lessonNumber} · ${featured.title}`)
              }
              activeOpacity={0.9}
              accessibilityRole="button"
              accessibilityLabel={`Featured lesson ${featured.lessonNumber}, ${featured.title}`}
            >
              <LinearGradient
                colors={['#1E3A8F', '#2B55E8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.featuredThumbnail}
              >
                {featured.thumbnailUrl ? (
                  <>
                    <Image
                      source={{ uri: featured.thumbnailUrl }}
                      style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
                      resizeMode="cover"
                    />
                    <View
                      style={{
                        position: 'absolute',
                        top: 0,
                        right: 0,
                        bottom: 0,
                        left: 0,
                        backgroundColor: 'rgba(15, 23, 42, 0.22)',
                      }}
                    />
                  </>
                ) : (
                  <>
                    <View style={styles.heroBackdropCircle} />
                    <View style={styles.heroSignContainer}>
                      <LevelCrossingSign width={100} height={87.5} />
                    </View>
                  </>
                )}

                <View style={styles.heroPlayButton}>
                  <Svg width={10} height={12} viewBox="0 0 10 12" style={{ marginLeft: 2 }}>
                    <Polygon points="1,1 9,6 1,11" fill="#111827" />
                  </Svg>
                </View>

                <View style={styles.durationBadge}>
                  <Text style={styles.durationText}>{featured.duration}</Text>
                </View>

                <View style={styles.progressBarTrack}>
                  <View style={[styles.progressBarFill, { width: `${featured.progressPercent}%` }]} />
                </View>
              </LinearGradient>

              <View style={styles.featuredMeta}>
                <Text style={[styles.featuredTitle, { color: colors.textPrimary }]}>
                  Lesson {featured.lessonNumber} · {featured.title}
                </Text>

                <View style={styles.badgeRow}>
                  <View style={[styles.langBadge, { backgroundColor: colors.badgeBg }]}>
                    <Text style={[styles.langBadgeText, { color: colors.badgeText }]}>
                      {featured.language}
                    </Text>
                  </View>
                  <Text style={[styles.linkedMetaText, { color: colors.textMuted }]}>
                    {featured.linkedQuestionsCount > 0
                      ? `${featured.linkedQuestionsCount} linked questions`
                      : featured.chapterTitle}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          )}

          {/* ------------------------------ Lessons List ----------------------------- */}
          <Text style={[styles.sectionHeader, { color: colors.textMuted }]}>
            {activeCategory === 'All' ? 'VIDEO LESSONS' : activeCategory.toUpperCase()}
          </Text>

          {loading ? (
            <View style={{ paddingVertical: 32, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.accent} />
            </View>
          ) : filteredLessons.length === 0 ? (
            <View style={{ paddingVertical: 32, alignItems: 'center' }}>
              <Text style={{ color: colors.textMuted, fontSize: 14 }}>No video lessons found.</Text>
            </View>
          ) : (
            <View style={styles.listContainer}>
              {filteredLessons.map((item, idx) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.lessonItemRow}
                  onPress={() =>
                    handleOpenLesson(item.id, `Lesson ${item.lessonNumber} · ${item.title}`)
                  }
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`Lesson ${item.lessonNumber}, ${item.title}`}
                >
                  <LinearGradient
                    colors={LESSON_GRADIENTS[idx % LESSON_GRADIENTS.length]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.itemThumbnail}
                  >
                    {item.thumbnailUrl ? (
                      <>
                        <Image
                          source={{ uri: item.thumbnailUrl }}
                          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
                          resizeMode="cover"
                        />
                        <View
                          style={{
                            position: 'absolute',
                            top: 0,
                            right: 0,
                            bottom: 0,
                            left: 0,
                            backgroundColor: 'rgba(15, 23, 42, 0.18)',
                          }}
                        />
                      </>
                    ) : (
                      <>
                        <View style={styles.itemThumbnailCurve} />
                        <View style={styles.itemSignContainer}>
                          {idx % 2 === 1 ? <YieldSign /> : <DangerSign />}
                        </View>
                      </>
                    )}

                    <View style={styles.itemPlayCircle}>
                      <Svg width={8} height={10} viewBox="0 0 8 10" style={{ marginLeft: 1.5 }}>
                        <Polygon points="1,1 7,5 1,9" fill="#111827" />
                      </Svg>
                    </View>
                  </LinearGradient>

                  <View style={styles.itemInfo}>
                    <Text style={[styles.itemLessonTag, { color: colors.textMuted }]}>
                      Lesson {item.lessonNumber}
                    </Text>
                    <Text
                      style={[styles.itemTitle, { color: colors.textPrimary }]}
                      numberOfLines={2}
                    >
                      {item.title}
                    </Text>
                    <Text style={[styles.itemMeta, { color: colors.textMuted }]}>
                      {item.duration} · {STATUS_LABEL[item.status]}
                    </Text>
                  </View>

                  <View style={styles.itemActionContainer}>
                    {item.status === 'watched' && (
                      <View style={[styles.watchedIconCircle, { backgroundColor: colors.success }]}>
                        <Check size={13} color="#FFFFFF" strokeWidth={3} />
                      </View>
                    )}
                    {item.status === 'downloaded' && (
                      <View style={[styles.actionIconCircle, { backgroundColor: colors.actionBg }]}>
                        <Download size={14} color={colors.downloadIcon} strokeWidth={2.2} />
                      </View>
                    )}
                    {item.status === 'locked' && (
                      <View style={[styles.actionIconCircle, { backgroundColor: colors.actionBg }]}>
                        <Lock size={13} color={colors.lockIcon} strokeWidth={2.2} />
                      </View>
                    )}
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Practical Driving Entry */}
          <TouchableOpacity
            style={[
              styles.practicalBanner,
              {
                backgroundColor: isDark ? '#131D38' : '#EFF6FF',
                borderColor: isDark ? '#233463' : '#DBEAFE',
              },
            ]}
            onPress={() => navigation.navigate('MainTabs', { screen: 'PracticalDriving' })}
            activeOpacity={0.8}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.practicalTag}>PRACTICAL DRIVING</Text>
              <Text style={[styles.practicalTitle, { color: colors.textPrimary }]}>
                Road Lessons & Foglio Rosa
              </Text>
              <Text style={[styles.practicalSub, { color: colors.textMuted }]}>
                Book in-car practice with Bangla instructors
              </Text>
            </View>
            <View style={styles.practicalArrow}>
              <ChevronRight size={18} color="#FFFFFF" strokeWidth={2.5} />
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
};

/* -------------------------------------------------------------------------- */
/*  Styles                                                                    */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
  },

  /* Header */
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerTitles: {
    flex: 1,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '500',
    marginTop: 2,
  },
  searchButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },

  /* Chips */
  categoryScroll: {
    flexGrow: 0,
    marginBottom: 14,
  },
  categoryContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  categoryChip: {
    height: 25,
    paddingHorizontal: 10,
    borderRadius: 12.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryText: {
    fontSize: 13,
    lineHeight: 16,
    includeFontPadding: false,
  },
  categoryTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  /* Hero */
  featuredCard: {
    width: '100%',
    marginBottom: 16,
  },
  featuredThumbnail: {
    width: '100%',
    height: 168,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
  },
  heroBackdropCircle: {
    position: 'absolute',
    left: -72,
    top: 50,
    width: 206,
    height: 206,
    borderRadius: 103,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  heroPlayButton: {
    position: 'absolute',
    left: 76,
    top: '50%',
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 4,
  },
  heroSignContainer: {
    position: 'absolute',
    right: 84,
    top: 39,
    width: 100,
    height: 87.5,
  },
  durationBadge: {
    position: 'absolute',
    right: 6,
    bottom: 7,
    width: 46,
    height: 21,
    borderRadius: 10.5,
    backgroundColor: '#101E3C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  progressBarTrack: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: '#6A87EA',
  },
  progressBarFill: {
    height: 4,
    backgroundColor: '#FF4D4F',
  },
  featuredMeta: {
    marginTop: 10,
  },
  featuredTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  langBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    marginRight: 8,
  },
  langBadgeText: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '700',
  },
  linkedMetaText: {
    fontSize: 12.5,
    fontWeight: '500',
  },

  /* Chapter list */
  sectionHeader: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 16,
  },
  listContainer: {
    gap: 14,
  },
  lessonItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemThumbnail: {
    width: 108,
    height: 66,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  itemThumbnailCurve: {
    position: 'absolute',
    left: -44,
    top: 38,
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  itemPlayCircle: {
    position: 'absolute',
    left: 16,
    top: '50%',
    marginTop: -14,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemSignContainer: {
    position: 'absolute',
    right: 21,
    top: '50%',
    marginTop: -18.75,
    width: 40,
    height: 37.5,
  },
  itemInfo: {
    flex: 1,
    paddingLeft: 12,
    paddingRight: 14,
  },
  itemLessonTag: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
  },
  itemTitle: {
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '700',
    marginTop: 2,
  },
  itemMeta: {
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '500',
    marginTop: 2,
  },
  itemActionContainer: {
    width: 28,
    alignItems: 'flex-end',
  },
  watchedIconCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  practicalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 18,
    marginBottom: 12,
  },
  practicalTag: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2563EB',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  practicalTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  practicalSub: {
    fontSize: 12,
    marginTop: 2,
  },
  practicalArrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
});