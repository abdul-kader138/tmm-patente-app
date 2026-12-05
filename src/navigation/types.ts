import { NavigatorScreenParams } from '@react-navigation/native';
import type { ApiQuizQuestion } from '../api/quizApi';

export type MainTabParamList = {
  Home: undefined;
  Learn: undefined;
  RoadSigns: undefined;
  EClass: undefined;
  Topics: undefined;
  Chapter: { chapterId?: number; title?: string } | undefined;
  PracticalDriving: undefined;
  Practice: undefined;
  Dictionary: undefined;
  Progress: undefined;
  Me: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Welcome: undefined;
  Auth: { initialMode?: 'login' | 'register' } | undefined;
  Language: { fromProfile?: boolean } | undefined;
  VideoLessons: undefined;
  LessonPlayer: { lessonId?: number; title?: string } | undefined;
  Topics: undefined;
  Chapter: { chapterId?: number; title?: string } | undefined;
  StudyMode: { topicId?: number; title?: string } | undefined;
  QuizQuestion:
    | {
        topicId?: number;
        mode?: 'study' | 'practice';
        /** A sheet already built server-side (custom quiz), used as-is. */
        questions?: ApiQuizQuestion[];
        /** Countdown to start with, in minutes. */
        timeLimitMinutes?: number;
      }
    | undefined;
  ExamSimulation: undefined;
  ExamResult: { examId?: number; score?: number; passed?: boolean; result?: any } | undefined;
  Review: undefined;
  TeacherChat: undefined;
  SupportChat: undefined;
  Paywall: undefined;
  Progress: undefined;
  QuizSettings: undefined;
  AccountSettings: undefined;
  PersonalInfo: undefined;
  TwoFactor: undefined;
  PasswordAndDelete: undefined;
  QuizChallenge: undefined;
  LiveDuel:
    | {
        /** Duel room id, used by `/api/v1/duel/{id}/state`. */
        roomId?: string;
        /** Code shown in the lobby, echoed back when reporting the score. */
        inviteCode?: string;
        mode?: 'friend' | 'random' | 'batch';
      }
    | undefined;
  PracticalDriving: undefined;
  CarParts: undefined;
  DrivingGuide: undefined;
};
