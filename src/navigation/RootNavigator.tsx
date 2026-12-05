import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from './types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../theme/ThemeContext';

import { MainTabNavigator } from './MainTabNavigator';
import { WelcomeScreen } from '../screens/auth/WelcomeScreen';
import { AuthScreen } from '../screens/auth/AuthScreen';
import { LanguageScreen } from '../screens/auth/LanguageScreen';
import { VideoLessonsScreen } from '../screens/learn/VideoLessonsScreen';
import { LessonPlayerScreen } from '../screens/learn/LessonPlayerScreen';
import { TopicsScreen } from '../screens/learn/TopicsScreen';
import { ChapterScreen } from '../screens/learn/ChapterScreen';
import { StudyModeScreen } from '../screens/quiz/StudyModeScreen';
import { QuizQuestionScreen } from '../screens/quiz/QuizQuestionScreen';
import { ExamSimulationScreen } from '../screens/quiz/ExamSimulationScreen';
import { ExamResultScreen } from '../screens/quiz/ExamResultScreen';
import { ReviewScreen } from '../screens/quiz/ReviewScreen';
import { TeacherChatScreen } from '../screens/chat/TeacherChatScreen';
import { SupportChatScreen } from '../screens/chat/SupportChatScreen';
import { PaywallScreen } from '../screens/profile/PaywallScreen';
import { ProgressScreen } from '../screens/profile/ProgressScreen';
import { QuizSettingsScreen } from '../screens/profile/QuizSettingsScreen';
import { AccountSettingsScreen } from '../screens/profile/AccountSettingsScreen';
import { PersonalInfoScreen } from '../screens/profile/PersonalInfoScreen';
import { TwoFactorScreen } from '../screens/profile/TwoFactorScreen';
import { PasswordAndDeleteScreen } from '../screens/profile/PasswordAndDeleteScreen';
import { QuizChallengeScreen } from '../screens/challenges/QuizChallengeScreen';
import { LiveDuelScreen } from '../screens/challenges/LiveDuelScreen';
import { PracticalDrivingScreen } from '../screens/practical/PracticalDrivingScreen';
import { CarPartsScreen } from '../screens/practical/CarPartsScreen';
import { DrivingGuideScreen } from '../screens/practical/DrivingGuideScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

export const RootNavigator: React.FC = () => {
  const { isLoading, isAuthenticated, onboardingDone } = useAuth();
  const { colors } = useTheme();

  if (isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return (
      <Stack.Navigator
        initialRouteName="Welcome"
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="Welcome" component={WelcomeScreen} />
        <Stack.Screen name="Auth" component={AuthScreen} />
      </Stack.Navigator>
    );
  }

  return (
    <Stack.Navigator
      initialRouteName={onboardingDone ? 'MainTabs' : 'Language'}
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="MainTabs" component={MainTabNavigator} />
      <Stack.Screen name="Language" component={LanguageScreen} />
      
      {/* Learn & Content */}
      <Stack.Screen name="VideoLessons" component={VideoLessonsScreen} />
      <Stack.Screen name="LessonPlayer" component={LessonPlayerScreen} />
      <Stack.Screen name="Topics" component={TopicsScreen} />
      <Stack.Screen name="Chapter" component={ChapterScreen} />

      {/* Quiz & Exam */}
      <Stack.Screen name="StudyMode" component={StudyModeScreen} />
      <Stack.Screen name="QuizQuestion" component={QuizQuestionScreen} />
      <Stack.Screen
        name="ExamSimulation"
        component={ExamSimulationScreen}
        options={{
          gestureEnabled: false,
          headerBackButtonMenuEnabled: false,
          fullScreenGestureEnabled: false,
        }}
      />
      <Stack.Screen name="ExamResult" component={ExamResultScreen} />
      <Stack.Screen name="Review" component={ReviewScreen} />

      {/* Challenges */}
      <Stack.Screen name="QuizChallenge" component={QuizChallengeScreen} />
      <Stack.Screen name="LiveDuel" component={LiveDuelScreen} />

      {/* Practical Driving */}
      <Stack.Screen name="PracticalDriving" component={PracticalDrivingScreen} />
      <Stack.Screen name="CarParts" component={CarPartsScreen} />
      <Stack.Screen name="DrivingGuide" component={DrivingGuideScreen} />

      {/* Chat & Support */}
      <Stack.Screen name="TeacherChat" component={TeacherChatScreen} />
      <Stack.Screen name="SupportChat" component={SupportChatScreen} />

      {/* Profile & Settings */}
      <Stack.Screen
        name="Paywall"
        component={PaywallScreen}
        options={{ presentation: 'modal' }}
      />
      <Stack.Screen name="Progress" component={ProgressScreen} />
      <Stack.Screen name="QuizSettings" component={QuizSettingsScreen} />
      <Stack.Screen name="AccountSettings" component={AccountSettingsScreen} />
      <Stack.Screen name="PersonalInfo" component={PersonalInfoScreen} />
      <Stack.Screen name="TwoFactor" component={TwoFactorScreen} />
      <Stack.Screen name="PasswordAndDelete" component={PasswordAndDeleteScreen} />
    </Stack.Navigator>
  );
};
