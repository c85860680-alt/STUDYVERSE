import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from './AppContext';
import {
  createEmptyNotebook,
  deleteCloudNotebook,
  loadCloudNotebooks,
  loadLocalNotebooks,
  makeNotebookId,
  saveCloudNotebook,
  saveLocalNotebooks,
} from '../lib/notebookStore';
import type {
  MindMapNode,
  Notebook,
  NotebookArtifact,
  NotebookSource,
  SourceType,
  StudioArtifactKind,
  StudioDataTable,
  StudioFlashcard,
  StudioQuizQuestion,
} from '../types/notebook';

export interface SaveToNotebookDraft {
  title: string;
  content: string;
  /** Default destination inside the notebook */
  saveAs?: 'source' | 'note' | 'both';
  sourceType?: SourceType;
  artifactKind?: StudioArtifactKind;
  mindMap?: MindMapNode;
  flashcards?: StudioFlashcard[];
  quiz?: StudioQuizQuestion[];
  tableData?: StudioDataTable;
  featureLabel?: string;
}

interface NotebookBridgeValue {
  notebooks: Notebook[];
  activeNotebookId: string | null;
  activeNotebook: Notebook | null;
  setActiveNotebookId: (id: string | null) => void;
  persistNotebook: (updated: Notebook) => void;
  createNotebook: (title?: string, emoji?: string) => Notebook;
  deleteNotebook: (id: string) => void;
  getLatestNotebook: (id: string) => Notebook | null;
  /** Right-beside-feature companion panel */
  besideOpen: boolean;
  setBesideOpen: (open: boolean) => void;
  toggleBesideOpen: () => void;
  /** Save modal control */
  saveModalDraft: SaveToNotebookDraft | null;
  openSaveModal: (draft: SaveToNotebookDraft) => void;
  closeSaveModal: () => void;
  /** Latest feature snapshot so the global header "Save in Notebook" button always works */
  latestDraft: SaveToNotebookDraft | null;
  registerLatestDraft: (draft: SaveToNotebookDraft | null) => void;
  /** Commit content into an existing or newly created notebook */
  saveDraftToNotebook: (params: {
    draft: SaveToNotebookDraft;
    notebookId: string | '__new__';
    newNotebookTitle?: string;
    saveAs: 'source' | 'note' | 'both';
    customTitle?: string;
  }) => Notebook;
  /** Toast feedback */
  toast: { message: string; notebookId: string } | null;
  dismissToast: () => void;
}

const NotebookBridgeContext = createContext<NotebookBridgeValue | null>(null);

const NOTEBOOK_EMOJIS = ['📓', '📘', '🧠', '🔬', '🚀', '✨', '📊', '🌍', '🎨', '💡'];

export const NotebookBridgeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { profile } = useApp();
  const [notebooks, setNotebooks] = useState<Notebook[]>(() => loadLocalNotebooks());
  const [activeNotebookId, setActiveNotebookId] = useState<string | null>(() => {
    const initial = loadLocalNotebooks();
    return initial[0]?.id || null;
  });
  const [besideOpen, setBesideOpen] = useState(false);
  const [saveModalDraft, setSaveModalDraft] = useState<SaveToNotebookDraft | null>(null);
  const [latestDraft, setLatestDraft] = useState<SaveToNotebookDraft | null>(null);
  const [toast, setToast] = useState<{ message: string; notebookId: string } | null>(null);

  const notebooksRef = useRef<Notebook[]>(notebooks);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    notebooksRef.current = notebooks;
  }, [notebooks]);

  // Sync cloud notebooks when signed in
  useEffect(() => {
    let mounted = true;
    const uid = profile && !profile.isGuest ? profile.uid : '';
    if (!uid) return;
    loadCloudNotebooks(uid).then((cloud) => {
      if (!mounted || !cloud || cloud.length === 0) return;
      setNotebooks(cloud);
      notebooksRef.current = cloud;
      saveLocalNotebooks(cloud);
      setActiveNotebookId((prev) => (prev && cloud.some((n) => n.id === prev) ? prev : cloud[0].id));
    });
    return () => {
      mounted = false;
    };
  }, [profile]);

  const showToast = useCallback((message: string, notebookId: string) => {
    setToast({ message, notebookId });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const persistNotebook = useCallback(
    (updated: Notebook) => {
      const stamped: Notebook = { ...updated, updatedAtMs: Date.now() };
      const next = [stamped, ...notebooksRef.current.filter((n) => n.id !== stamped.id)];
      notebooksRef.current = next;
      setNotebooks(next);
      saveLocalNotebooks(next);
      if (profile && !profile.isGuest) {
        void saveCloudNotebook(profile.uid, stamped);
      }
    },
    [profile]
  );

  const getLatestNotebook = useCallback((id: string): Notebook | null => {
    return notebooksRef.current.find((n) => n.id === id) || null;
  }, []);

  const createNotebook = useCallback(
    (title = 'Untitled Notebook', emoji?: string): Notebook => {
      const icon = emoji || NOTEBOOK_EMOJIS[notebooksRef.current.length % NOTEBOOK_EMOJIS.length];
      const nb = createEmptyNotebook(title.trim() || 'Untitled Notebook', icon);
      const next = [nb, ...notebooksRef.current];
      notebooksRef.current = next;
      setNotebooks(next);
      saveLocalNotebooks(next);
      if (profile && !profile.isGuest) {
        void saveCloudNotebook(profile.uid, nb);
      }
      setActiveNotebookId(nb.id);
      return nb;
    },
    [profile]
  );

  const deleteNotebook = useCallback(
    (id: string) => {
      const next = notebooksRef.current.filter((n) => n.id !== id);
      notebooksRef.current = next;
      setNotebooks(next);
      saveLocalNotebooks(next);
      if (profile && !profile.isGuest) {
        void deleteCloudNotebook(profile.uid, id);
      }
      setActiveNotebookId((prev) => (prev === id ? next[0]?.id || null : prev));
    },
    [profile]
  );

  const saveDraftToNotebook = useCallback(
    ({
      draft,
      notebookId,
      newNotebookTitle,
      saveAs,
      customTitle,
    }: {
      draft: SaveToNotebookDraft;
      notebookId: string | '__new__';
      newNotebookTitle?: string;
      saveAs: 'source' | 'note' | 'both';
      customTitle?: string;
    }): Notebook => {
      const now = Date.now();
      const itemTitle = (customTitle?.trim() || draft.title || 'Saved Study Item').slice(0, 120);
      const safeContent = (draft.content || '').slice(0, 25000);

      let target: Notebook;
      if (notebookId === '__new__' || !notebooksRef.current.some((n) => n.id === notebookId)) {
        const nbTitle = newNotebookTitle?.trim() || itemTitle.slice(0, 52) || 'Study Notes Notebook';
        const icon = NOTEBOOK_EMOJIS[notebooksRef.current.length % NOTEBOOK_EMOJIS.length];
        target = createEmptyNotebook(nbTitle, icon);
      } else {
        target = notebooksRef.current.find((n) => n.id === notebookId)!;
      }

      const nextSources = [...target.sources];
      const nextArtifacts = [...target.artifacts];

      if (saveAs === 'source' || saveAs === 'both') {
        const src: NotebookSource = {
          id: makeNotebookId('src'),
          title: itemTitle,
          type: draft.sourceType || 'note',
          content: safeContent || itemTitle,
          summary: draft.featureLabel
            ? `Saved from ${draft.featureLabel}.`
            : 'Saved from STUDYVERSE feature.',
          keyTopics: draft.featureLabel ? [draft.featureLabel] : ['Study Note'],
          selected: true,
          createdAtMs: now,
        };
        nextSources.unshift(src);
      }

      if (saveAs === 'note' || saveAs === 'both') {
        const art: NotebookArtifact = {
          id: makeNotebookId('art'),
          kind: draft.artifactKind || 'note',
          title: itemTitle,
          content: safeContent,
          mindMap: draft.mindMap,
          flashcards: draft.flashcards,
          quiz: draft.quiz,
          tableData: draft.tableData,
          createdAtMs: now,
        };
        nextArtifacts.unshift(art);
      }

      const updated: Notebook = {
        ...target,
        sources: nextSources,
        artifacts: nextArtifacts,
        updatedAtMs: now,
      };
      persistNotebook(updated);
      setActiveNotebookId(updated.id);
      showToast(`Saved "${itemTitle}" to ${updated.title}`, updated.id);
      return updated;
    },
    [persistNotebook, showToast]
  );

  const openSaveModal = useCallback((draft: SaveToNotebookDraft) => {
    setSaveModalDraft(draft);
  }, []);

  const closeSaveModal = useCallback(() => {
    setSaveModalDraft(null);
  }, []);

  const registerLatestDraft = useCallback((draft: SaveToNotebookDraft | null) => {
    setLatestDraft(draft);
  }, []);

  const toggleBesideOpen = useCallback(() => {
    setBesideOpen((v) => !v);
  }, []);

  const activeNotebook = useMemo(
    () => notebooks.find((n) => n.id === activeNotebookId) || notebooks[0] || null,
    [notebooks, activeNotebookId]
  );

  const value = useMemo<NotebookBridgeValue>(
    () => ({
      notebooks,
      activeNotebookId,
      activeNotebook,
      setActiveNotebookId,
      persistNotebook,
      createNotebook,
      deleteNotebook,
      getLatestNotebook,
      besideOpen,
      setBesideOpen,
      toggleBesideOpen,
      saveModalDraft,
      openSaveModal,
      closeSaveModal,
      latestDraft,
      registerLatestDraft,
      saveDraftToNotebook,
      toast,
      dismissToast,
    }),
    [
      notebooks,
      activeNotebookId,
      activeNotebook,
      persistNotebook,
      createNotebook,
      deleteNotebook,
      getLatestNotebook,
      besideOpen,
      toggleBesideOpen,
      saveModalDraft,
      openSaveModal,
      closeSaveModal,
      latestDraft,
      registerLatestDraft,
      saveDraftToNotebook,
      toast,
      dismissToast,
    ]
  );

  return (
    <NotebookBridgeContext.Provider value={value}>
      {children}
    </NotebookBridgeContext.Provider>
  );
};

export function useNotebookBridge(): NotebookBridgeValue {
  const ctx = useContext(NotebookBridgeContext);
  if (!ctx) throw new Error('useNotebookBridge must be used inside NotebookBridgeProvider');
  return ctx;
}
