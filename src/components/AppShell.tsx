import React, { useEffect, useState } from 'react';
import {
  Award,
  BookmarkPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Home,
  Languages,
  LogOut,
  Menu,
  NotebookPen,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  ShieldCheck,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useNotebookBridge } from '../context/NotebookBridgeContext';
import { EXTRA_TOOL_IDS, FEATURES, NAV_SECTIONS } from '../data/catalog';
import { LANGUAGE_OPTIONS } from '../lib/multilingual';
import { StudyverseLogo } from './Brand';
import { FeatureIcon } from './FeatureIcon';
import { FEATURE_SQUIRCLE_GRADIENTS } from './FeatureSquircleDock';
import { PWAInstallButton } from './PWAControls';
import { BesideNotebookPanel } from './notebook/SaveToNotebookUI';
import { CreditHeaderBadge } from './CreditWidget';
import { GlobalTextQAButton } from './GlobalTextQAOption';
import type { AppRoute, LanguageCode } from '../types/studyverse';

const COLLAPSE_KEY = 'sv_sidebar_collapsed';

export const AppShell: React.FC<{ children: React.ReactNode; fullHeight?: boolean }> = ({
  children,
  fullHeight = false,
}) => {
  const {
    profile,
    route,
    setRoute,
    theme,
    toggleTheme,
    language,
    setLanguage,
    isServerAdmin,
    updateGradeLevel,
    logout,
    t,
  } = useApp();
  const {
    notebooks,
    besideOpen,
    toggleBesideOpen,
    openSaveModal,
    latestDraft,
    registerLatestDraft,
  } = useNotebookBridge();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showMoreTools, setShowMoreTools] = useState<boolean>(() =>
    EXTRA_TOOL_IDS.includes(route as (typeof EXTRA_TOOL_IDS)[number])
  );

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      // ignore storage quota errors
    }
  }, [collapsed]);

  useEffect(() => {
    if (EXTRA_TOOL_IDS.includes(route as (typeof EXTRA_TOOL_IDS)[number])) {
      setShowMoreTools(true);
    }
    registerLatestDraft(null);
  }, [route, registerLatestDraft]);

  const currentFeature = FEATURES.find((f) => f.id === route);
  const pageTitle =
    route === 'home'
      ? 'STUDYVERSE Home'
      : route === 'dashboard'
      ? 'Notebook Workspace'
      : route === 'settings'
      ? 'Settings & Profile'
      : route === 'admin'
      ? t('adminPanel')
      : currentFeature?.title || 'STUDYVERSE';

  const navigate = (target: AppRoute) => {
    setRoute(target);
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSidebarBody = (isMobileDrawer = false) => {
    const isCollapsed = !isMobileDrawer && collapsed;
    return (
      <div className="flex flex-col h-full bg-white dark:bg-[#10152B] border-r border-[#E4E7F5] dark:border-[#222B52]">
        <div className="sv-top-stripe h-1 w-full shrink-0" />

        {/* Logo + Collapse / Close */}
        <div className={`flex items-center ${isCollapsed ? 'justify-center px-2' : 'justify-between px-4'} py-3.5 border-b border-[#E4E7F5] dark:border-[#222B52] shrink-0`}>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="cursor-pointer focus-visible:outline-none min-w-0"
            title="STUDYVERSE Home"
          >
            <StudyverseLogo iconSize={28} showWordmark={!isCollapsed} />
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close navigation drawer"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={() => setCollapsed(true)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed on desktop */}
        {isCollapsed && (
          <div className="px-2 pt-2.5 flex justify-center shrink-0">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="w-9 h-9 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300 hover:bg-[#7047EB]/10 hover:text-[#7047EB] flex items-center justify-center cursor-pointer"
              title="Expand FEATURES TO STUDY sidebar"
              aria-label="Expand sidebar"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation List */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3">
          {/* Primary Top Links: Home, Notebook, Achievements, Settings, Admin */}
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => navigate('home')}
              title="Home — All Features Gallery"
              className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'} py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                route === 'home'
                  ? 'bg-gradient-to-r from-[#7047EB] via-[#E83E8C] to-[#FF914D] text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-[#7047EB]/8 dark:hover:bg-white/5'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              {!isCollapsed && <span className="truncate">Home · All Features</span>}
            </button>

            <button
              type="button"
              onClick={() => navigate('dashboard')}
              title="Notebook Workspace (Sources, Chat, Studio)"
              className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'} py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                route === 'dashboard'
                  ? 'sv-gradient-bg text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-[#7047EB]/8 dark:hover:bg-white/5'
              }`}
            >
              <NotebookPen className="w-4 h-4 shrink-0" />
              {!isCollapsed && (
                <span className="flex-1 flex items-center justify-between gap-1 min-w-0">
                  <span className="truncate">Notebook</span>
                  {notebooks.length > 0 && (
                    <span
                      className={`text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                        route === 'dashboard'
                          ? 'bg-white/20 text-white'
                          : 'bg-[#7047EB]/12 text-[#7047EB] dark:text-[#C4B5FD]'
                      }`}
                    >
                      {notebooks.length}
                    </span>
                  )}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => navigate('gamification')}
              title="Achievements & XP"
              className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'} py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                route === 'gamification'
                  ? 'bg-[#FF914D]/15 text-[#D96B27] dark:bg-[#FF914D]/25 dark:text-[#FDBA74]'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-[#F5F6FC] dark:hover:bg-white/5'
              }`}
            >
              <Award className="w-4 h-4 shrink-0" />
              {!isCollapsed && <span className="truncate">Achievements</span>}
            </button>

            <button
              type="button"
              onClick={() => navigate('settings')}
              title="Settings & Profile"
              className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'} py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                route === 'settings'
                  ? 'bg-[#19B8A6]/15 text-[#0F9486] dark:bg-[#19B8A6]/25 dark:text-[#5EEAD4]'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-[#F5F6FC] dark:hover:bg-white/5'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              {!isCollapsed && <span className="truncate">Settings</span>}
            </button>

            {isServerAdmin && (
              <button
                type="button"
                onClick={() => navigate('admin')}
                title="Admin Panel"
                className={`w-full flex items-center ${isCollapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'} py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  route === 'admin'
                    ? 'bg-gradient-to-r from-[#E83E8C] to-[#7047EB] text-white shadow-sm'
                    : 'bg-[#E83E8C]/10 text-[#C2186B] dark:bg-[#E83E8C]/20 dark:text-[#F9A8D4] hover:bg-[#E83E8C]/20'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                {!isCollapsed && <span className="truncate">{t('adminPanel')}</span>}
              </button>
            )}
          </div>

          {/* Categorized Navigation Hierarchy (All 24 Features) */}
          {NAV_SECTIONS.map((section) => (
            <div key={section.id} className="pt-2 border-t border-[#E4E7F5] dark:border-[#222B52]">
              {!isCollapsed && (
                <div className="px-2.5 mb-1.5 flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold tracking-wider uppercase text-[#7047EB] dark:text-[#C4B5FD]">
                    {section.label}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                    {section.items.length}
                  </span>
                </div>
              )}

              <div className="space-y-0.5">
                {section.items.map((entry) => {
                  const meta = FEATURES.find((f) => f.id === entry.id);
                  if (!meta) return null;
                  const active = route === entry.id;
                  const grad = FEATURE_SQUIRCLE_GRADIENTS[entry.id];
                  const isNew = ['group-chat', 'ai-chatbot'].includes(entry.id);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => navigate(entry.id)}
                      title={`${entry.label} — ${meta.description}`}
                      className={`w-full flex items-center ${isCollapsed ? 'justify-center px-1.5 py-1.5' : 'gap-2.5 px-2 py-1.5'} rounded-xl text-[12.5px] transition cursor-pointer ${
                        active
                          ? 'bg-[#7047EB]/12 dark:bg-[#7047EB]/28 text-[#7047EB] dark:text-white font-bold ring-1 ring-[#7047EB]/30'
                          : 'text-slate-700 dark:text-slate-300 font-medium hover:bg-[#F5F6FC] dark:hover:bg-white/6'
                      }`}
                    >
                      <span
                        className={`sv-squircle-icon w-6 h-6 bg-gradient-to-br ${grad} text-white flex items-center justify-center shrink-0 shadow-xs`}
                      >
                        <FeatureIcon name={meta.iconName} className="w-3.5 h-3.5" />
                      </span>
                      {!isCollapsed && (
                        <span className="truncate text-left flex-1 flex items-center justify-between gap-1.5">
                          <span className="truncate">{entry.label}</span>
                          {isNew && (
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#E83E8C] dark:text-[#F472B6] shrink-0">
                              New
                            </span>
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Preserved Additional Tools (zero features deleted) */}
          {!isCollapsed && (
            <div className="pt-2 border-t border-[#E4E7F5] dark:border-[#222B52]">
              <button
                type="button"
                onClick={() => setShowMoreTools((v) => !v)}
                className="w-full px-2.5 py-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <span>More Existing Tools</span>
                {showMoreTools ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              {showMoreTools && (
                <div className="mt-1 space-y-0.5">
                  {EXTRA_TOOL_IDS.map((id) => {
                    const meta = FEATURES.find((f) => f.id === id);
                    if (!meta) return null;
                    const active = route === id;
                    const grad = FEATURE_SQUIRCLE_GRADIENTS[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => navigate(id)}
                        className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl text-xs transition cursor-pointer ${
                          active
                            ? 'bg-[#7047EB]/12 text-[#7047EB] dark:bg-[#7047EB]/25 dark:text-white font-bold'
                            : 'text-slate-600 dark:text-slate-300 font-medium hover:bg-[#F5F6FC] dark:hover:bg-white/5'
                        }`}
                      >
                        <span className={`sv-squircle-icon w-6 h-6 bg-gradient-to-br ${grad} text-white flex items-center justify-center shrink-0`}>
                          <FeatureIcon name={meta.iconName} className="w-3.5 h-3.5" />
                        </span>
                        <span className="truncate">{meta.title}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </nav>

        {/* Footer Profile & Guest Sync */}
        <div className="p-2.5 border-t border-[#E4E7F5] dark:border-[#222B52] space-y-2 shrink-0">
          {profile?.isGuest && !isCollapsed && (
            <button
              type="button"
              onClick={() => navigate('auth')}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold text-white sv-guest-btn hover:opacity-95 transition cursor-pointer shadow-sm"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Sign In to Sync
            </button>
          )}
          <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'justify-between gap-2 px-1.5'} py-1`}>
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#10152B] dark:text-white truncate">
                  {profile?.displayName || 'Learner'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {profile?.isGuest ? 'Guest Mode' : `Class ${profile?.gradeLevel || 10} · ${profile?.role || 'student'}`}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition cursor-pointer shrink-0"
              title={t('signOut')}
              aria-label={t('signOut')}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={`${fullHeight ? 'h-screen overflow-hidden' : 'min-h-screen'} flex bg-[#F5F6FC] dark:bg-[#0B0F21] text-[#10152B] dark:text-[#F5F6FC]`}>
      {/* Desktop Permanent Collapsible Left Sidebar */}
      <aside
        className={`hidden lg:block ${collapsed ? 'w-[70px]' : 'w-64 xl:w-[272px]'} shrink-0 sticky top-0 h-screen transition-[width] duration-200 z-30`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Slide-Out Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">{renderSidebarBody(true)}</div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-black/50 backdrop-blur-[1px]"
            aria-label="Close sidebar overlay"
          />
        </div>
      )}

      {/* Right Main Column */}
      <div className={`flex-1 min-w-0 flex flex-col ${fullHeight ? 'h-screen overflow-hidden' : ''}`}>
        <div className="sv-top-stripe h-1 w-full sticky top-0 z-40 shrink-0" />
        <header className="sticky top-1 z-30 h-14 px-3 sm:px-5 flex items-center justify-between gap-3 bg-white/94 dark:bg-[#10152B]/94 backdrop-blur-md border-b border-[#E4E7F5] dark:border-[#222B52] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
              aria-label="Open FEATURES TO STUDY menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-extrabold text-[#10152B] dark:text-white truncate">
              {pageTitle}
            </h1>
            {isServerAdmin && (
              <span className="hidden xl:inline-flex items-center gap-1 text-[11px] font-bold text-[#E83E8C] dark:text-[#F9A8D4] shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <GlobalTextQAButton compact label="Text" />
            {route !== 'dashboard' && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    openSaveModal(
                      latestDraft || {
                        title: `${pageTitle} Notes`,
                        content: '',
                        saveAs: 'both',
                        sourceType: 'note',
                        artifactKind: 'note',
                        featureLabel: pageTitle,
                      }
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-[#7047EB] to-[#19B8A6] hover:opacity-95 transition cursor-pointer shrink-0 shadow-xs"
                  title="Save this feature's notes or output directly in a Notebook"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline">Save this in my Notebook</span>
                </button>

                <button
                  type="button"
                  onClick={toggleBesideOpen}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition cursor-pointer shrink-0 ${
                    besideOpen
                      ? 'border-[#7047EB] bg-[#7047EB]/12 text-[#7047EB] dark:text-[#C4B5FD]'
                      : 'border-[#E4E7F5] dark:border-[#222B52] text-slate-700 dark:text-slate-200 hover:border-[#7047EB]/50'
                  }`}
                  title={besideOpen ? 'Hide Notebook panel' : 'Open Notebook right beside this feature'}
                >
                  {besideOpen ? (
                    <PanelRightClose className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <PanelRightOpen className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="hidden lg:inline">Notebook</span>
                </button>
              </>
            )}

            <CreditHeaderBadge />

            <PWAInstallButton compact />

            {profile && (
              <label className="hidden xl:inline-flex items-center text-xs font-medium text-slate-600 dark:text-slate-300">
                <span className="sr-only">Select Class</span>
                <select
                  value={profile.gradeLevel}
                  onChange={(e) => void updateGradeLevel(Number(e.target.value))}
                  className="rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#161E40] px-2 py-1.5 text-xs font-semibold text-[#10152B] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7047EB] cursor-pointer"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((g) => (
                    <option key={g} value={g}>
                      {t('classLabel')} {g}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#161E40] px-2 py-1">
              <Languages className="w-3.5 h-3.5 text-[#7047EB] dark:text-[#C4B5FD] shrink-0" />
              <span className="sr-only">AI Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="bg-transparent text-xs font-bold text-[#10152B] dark:text-white focus:outline-none cursor-pointer max-w-[96px] sm:max-w-[140px]"
                title="AI Response Language (supports Auto-Detect & Romanized languages like Hinglish)"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code} className="bg-white dark:bg-[#131936]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-[#E4E7F5] dark:border-[#222B52] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer shrink-0"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#7047EB]" />}
            </button>
          </div>
        </header>

        {fullHeight ? (
          <main className="flex-1 min-h-0 overflow-hidden">{children}</main>
        ) : (
          <div className="flex-1 flex flex-col xl:flex-row min-w-0">
            <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-4">
              {children}
            </main>
            {besideOpen && <BesideNotebookPanel />}
          </div>
        )}
      </div>
    </div>
  );
};
