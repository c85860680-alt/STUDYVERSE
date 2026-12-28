import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, isFirebaseConfigured, makeSafeId } from './firebase';
import type { Notebook } from '../types/notebook';

const LOCAL_KEY = 'studyverse_notebooks_v1';

export function makeNotebookId(prefix = 'nb'): string {
  return makeSafeId(prefix);
}

/** Strips large audio base64 before writing to localStorage / Firestore so storage never overflows. */
function serializeForStorage(nb: Notebook): Notebook {
  return {
    ...nb,
    sources: nb.sources.map((s) => ({
      ...s,
      content: s.content.slice(0, 25000),
    })),
    audioOverview: nb.audioOverview
      ? {
          ...nb.audioOverview,
          audioBase64: undefined,
        }
      : undefined,
  };
}

export function loadLocalNotebooks(): Notebook[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Notebook[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalNotebooks(notebooks: Notebook[]): void {
  try {
    const compact = notebooks.map(serializeForStorage);
    localStorage.setItem(LOCAL_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export async function loadCloudNotebooks(uid: string): Promise<Notebook[] | null> {
  if (!isFirebaseConfigured || !uid) return null;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'notebooks'), orderBy('updatedAt', 'desc'))
    );
    const items: Notebook[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      if (typeof data?.payloadJson === 'string') {
        try {
          const parsed = JSON.parse(data.payloadJson) as Notebook;
          items.push({ ...parsed, id: d.id });
        } catch {
          // skip corrupt entry
        }
      }
    }
    return items;
  } catch {
    return null;
  }
}

export async function saveCloudNotebook(uid: string, notebook: Notebook): Promise<void> {
  if (!isFirebaseConfigured || !uid) return;
  try {
    const compact = serializeForStorage(notebook);
    const payloadJson = JSON.stringify(compact);
    if (payloadJson.length > 850_000) return; // Respect Firestore 1MB doc limit
    await setDoc(doc(db, 'users', uid, 'notebooks', notebook.id), {
      ownerId: uid,
      title: compact.title.slice(0, 140),
      sourceCount: compact.sources.length,
      payloadJson,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Local storage remains up to date if offline or sync fails
  }
}

export async function deleteCloudNotebook(uid: string, notebookId: string): Promise<void> {
  if (!isFirebaseConfigured || !uid) return;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notebooks', notebookId));
  } catch {
    // Graceful fallback
  }
}

export function createEmptyNotebook(title = 'Untitled Notebook', emoji = '📓'): Notebook {
  const now = Date.now();
  return {
    id: makeNotebookId('nb'),
    title,
    emoji,
    sources: [],
    messages: [],
    artifacts: [],
    chatStyle: 'default',
    customInstruction: '',
    createdAtMs: now,
    updatedAtMs: now,
  };
}
