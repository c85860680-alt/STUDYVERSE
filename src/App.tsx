import React, { useEffect, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { NotebookBridgeProvider } from './context/NotebookBridgeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StudyverseLoader } from './components/Brand';
import { OfflineBanner } from './components/PWAControls';
import { AppShell } from './components/AppShell';
import {
  SaveToNotebookModal,
  SaveToNotebookToast,
} from './components/notebook/SaveToNotebookUI';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { NotebookApp } from './pages/NotebookApp';
import { AdminDashboard } from './pages/AdminDashboard';
import { AITutorPage } from './pages/features/AITutorPage';
import { QuizToolsPage } from './pages/features/QuizToolsPage';
import { DocumentToolsPage } from './pages/features/DocumentToolsPage';
import { FlashcardsPage } from './pages/features/FlashcardsPage';
import { AnalyticsToolsPage } from './pages/features/AnalyticsToolsPage';
import { PlannerToolsPage } from './pages/features/PlannerToolsPage';
import { OfflineModePage } from './pages/features/OfflineModePage';
import { LanguageToolsPage } from './pages/features/LanguageToolsPage';
import { AnswerCheckerPage } from './pages/features/AnswerCheckerPage';
import { GroupStudyPage } from './pages/features/GroupStudyPage';
import { CodingPracticePage } from './pages/features/CodingPracticePage';
import { FormulaSheetsPage } from './pages/features/FormulaSheetsPage';
import { TeacherDashboard } from './pages/TeacherDashboard';
import { ParentReportsPage } from './pages/ParentReportsPage';
import {
  GamificationPage,
  MindMapGeneratorPage,
  SmartTextToolPage,
  TextToSpeechPage,
} from './pages/features/StudyStudioToolsPage';
import { HomeDashboardPage } from './pages/HomeDashboardPage';
import { SettingsPage } from './pages/SettingsPage';
import { GroupChatPage } from './pages/features/GroupChatPage';
import { AIChatbotPage } from './pages/features/AIChatbotPage';

const AppRouter: React.FC = () => {
  const { authReady, route, profile, setRoute } = useApp();
  const [showLoader, setShowLoader] = useState(true);
  const [fadeLoader, setFadeLoader] = useState(false);

  // Brief branded gradient ring intro fading smoothly when auth is ready
  useEffect(() => {
    if (!authReady) return;
    const t1 = window.setTimeout(() => setFadeLoader(true), 550);
    const t2 = window.setTimeout(() => setShowLoader(false), 1000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [authReady]);

  // If user tries to open workspace routes without profile, show auth page
  const isWorkspaceRoute = route !== 'landing' && route !== 'auth';
  useEffect(() => {
    if (authReady && isWorkspaceRoute && !profile) {
      setRoute('auth');
    }
  }, [authReady, isWorkspaceRoute, profile, setRoute]);

  const renderWorkspacePage = () => {
    switch (route) {
      case 'home':
        return <HomeDashboardPage />;
      case 'dashboard':
        return <NotebookApp />;
      case 'settings':
        return <SettingsPage />;
      case 'admin':
        return <AdminDashboard />;
      // 1-22 FEATURES TO STUDY
      case 'ai-tutor':
        return <AITutorPage mode="tutor" />;
      case 'notes-to-quiz':
        return <QuizToolsPage mode="notes-quiz" />;
      case 'pdf-upload':
        return <DocumentToolsPage mode="pdf" />;
      case 'flashcards':
        return <FlashcardsPage />;
      case 'mock-exams':
        return <QuizToolsPage mode="mock-exam" />;
      case 'progress-dashboard':
        return <AnalyticsToolsPage mode="progress" />;
      case 'voice-tutor':
        return <AITutorPage mode="voice" voiceMode />;
      case 'study-planner':
        return <PlannerToolsPage mode="planner" />;
      case 'offline-mode':
        return <OfflineModePage />;
      case 'multilingual':
        return <LanguageToolsPage mode="multilingual" />;
      case 'answer-checker':
        return <AnswerCheckerPage />;
      case 'group-study':
        return <GroupStudyPage />;
      case 'smart-summarizer':
        return <SmartTextToolPage tool="summarize" />;
      case 'mind-map':
        return <MindMapGeneratorPage />;
      case 'doubt-solver':
        return <AITutorPage mode="doubt" />;
      case 'homework-helper':
        return <AITutorPage mode="homework" />;
      case 'text-to-speech':
        return <TextToSpeechPage />;
      case 'notes-generator':
        return <SmartTextToolPage tool="notes" />;
      case 'gamification':
        return <GamificationPage />;
      case 'accuracy-check':
        return <AnalyticsToolsPage mode="accuracy" />;
      case 'study-streak':
        return <AnalyticsToolsPage mode="streak" />;
      case 'answer-timer':
        return <QuizToolsPage mode="answer-timer" />;
      // Preserved Extra Existing Tools
      case 'handwriting':
        return <DocumentToolsPage mode="ocr" />;
      case 'formula-sheets':
        return <FormulaSheetsPage />;
      case 'coding-practice':
        return <CodingPracticePage />;
      case 'english-speaking':
        return <LanguageToolsPage mode="english" />;
      case 'revision-reminders':
        return <PlannerToolsPage mode="reminders" />;
      case 'teacher-dashboard':
        return <TeacherDashboard />;
      case 'parent-reports':
        return <ParentReportsPage />;
      case 'group-chat':
        return <GroupChatPage />;
      case 'ai-chatbot':
        return <AIChatbotPage />;
      default:
        return <HomeDashboardPage />;
    }
  };

  return (
    <>
      {showLoader && <StudyverseLoader fadingOut={fadeLoader} />}
      {route === 'landing' ? (
        <LandingPage />
      ) : route === 'auth' ? (
        <AuthPage />
      ) : (
        <AppShell fullHeight={route === 'dashboard'}>{renderWorkspacePage()}</AppShell>
      )}
      <SaveToNotebookModal />
      <SaveToNotebookToast />
      <OfflineBanner />
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <NotebookBridgeProvider>
          <AppRouter />
        </NotebookBridgeProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}
