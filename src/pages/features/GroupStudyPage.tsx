import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  Timestamp,
} from 'firebase/firestore';
import { FileText, MessageSquare, Plus, Send, Users } from 'lucide-react';
import { db, isFirebaseConfigured, makeSafeId } from '../../lib/firebase';
import { useApp } from '../../context/AppContext';
import { SUBJECTS } from '../../data/catalog';
import { SaveToNotebookButton } from '../../components/notebook/SaveToNotebookUI';
import { StudyFileUploadButton } from '../../components/FileUploadButton';
import type { GroupMessageItem, StudyGroupItem } from '../../types/studyverse';

function toMs(val: unknown): number {
  return val instanceof Timestamp ? val.toMillis() : Date.now();
}

export const GroupStudyPage: React.FC = () => {
  const { firebaseUser, profile, language, setRoute } = useApp();
  const [groups, setGroups] = useState<StudyGroupItem[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<StudyGroupItem | null>(null);
  const [messages, setMessages] = useState<GroupMessageItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Create group form
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');

  // Message composer
  const [kind, setKind] = useState<'message' | 'note'>('message');
  const [draft, setDraft] = useState('');

  const loadGroups = async () => {
    if (!firebaseUser || !isFirebaseConfigured) return;
    setLoading(true);
    setError('');
    try {
      const pubQ = query(collection(db, 'studyGroups'), where('visibility', '==', 'public'), limit(30));
      const ownQ = query(collection(db, 'studyGroups'), where('creatorId', '==', firebaseUser.uid), limit(30));
      const [pubSnap, ownSnap] = await Promise.all([getDocs(pubQ), getDocs(ownQ)]);
      const map = new Map<string, StudyGroupItem>();
      for (const d of [...pubSnap.docs, ...ownSnap.docs]) {
        const data = d.data();
        map.set(d.id, {
          id: d.id,
          creatorId: String(data.creatorId),
          name: String(data.name),
          subject: String(data.subject),
          gradeLevel: Number(data.gradeLevel) || 10,
          description: String(data.description || ''),
          visibility: data.visibility === 'private' ? 'private' : 'public',
          createdAtMs: toMs(data.createdAt),
        });
      }
      setGroups(Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load study groups.');
    } finally {
      setLoading(false);
    }
  };

  const loadMessages = async (groupId: string) => {
    if (!firebaseUser) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'studyGroups', groupId, 'messages'), orderBy('createdAt', 'asc'), limit(50))
      );
      setMessages(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            authorId: String(data.authorId),
            authorName: String(data.authorName),
            kind: data.kind === 'note' ? 'note' : 'message',
            content: String(data.content),
            createdAtMs: toMs(data.createdAt),
          };
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load group messages.');
    }
  };

  useEffect(() => {
    void loadGroups();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  useEffect(() => {
    if (selectedGroup) void loadMessages(selectedGroup.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroup?.id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !name.trim()) return;
    setError('');
    const id = makeSafeId('grp');
    try {
      await setDoc(doc(db, 'studyGroups', id), {
        creatorId: firebaseUser.uid,
        name: name.trim().slice(0, 80),
        subject,
        gradeLevel: profile?.gradeLevel || 10,
        description: description.trim().slice(0, 400),
        visibility,
        createdAt: serverTimestamp(),
      });
      setName('');
      setDescription('');
      setShowCreate(false);
      await loadGroups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create study group.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedGroup || !draft.trim()) return;
    const id = makeSafeId('msg');
    try {
      await setDoc(doc(db, 'studyGroups', selectedGroup.id, 'messages', id), {
        authorId: firebaseUser.uid,
        authorName: (profile?.displayName || 'Student').slice(0, 80),
        kind,
        content: draft.trim().slice(0, 2000),
        createdAt: serverTimestamp(),
      });
      setDraft('');
      await loadMessages(selectedGroup.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message.');
    }
  };

  if (!firebaseUser) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-12 text-center">
        <Users className="w-10 h-10 mx-auto text-[#3978F6]" />
        <h2 className="mt-4 text-xl font-bold text-[#10152B] dark:text-white">Sign in to join Group Study</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Collaborative study groups, shared notes, and discussions require a signed-in account so peer messages are safely stored in Firestore.
        </p>
        <button
          onClick={() => setRoute('auth')}
          className="mt-5 rounded-xl px-6 py-2.5 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
        >
          Sign In / Register
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">Group Study</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Create or join collaborative study rooms to share notes and discuss problems.
          </p>
        </div>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Create Group
        </button>
      </div>

      {error && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>}

      {showCreate && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4"
        >
          <div className="grid sm:grid-cols-3 gap-4">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Group name (e.g., Class 10 Physics)"
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white"
              required
            />
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white"
            >
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
              className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white"
            >
              <option value="public">Public (Joinable)</option>
              <option value="private">Private</option>
            </select>
          </div>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short study focus or exam goal..."
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3.5 py-2.5 text-sm text-[#10152B] dark:text-white"
          />
          <button type="submit" className="rounded-xl px-5 py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer">
            Launch Group
          </button>
        </form>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-3">
          {loading ? (
            <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 text-xs text-slate-500">
              Loading study groups...
            </div>
          ) : groups.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 text-xs text-slate-500">
              No study groups yet. Create the first room for your class!
            </div>
          ) : (
            groups.map((g) => (
              <button
                key={g.id}
                onClick={() => setSelectedGroup(g)}
                className={`w-full text-left rounded-2xl border p-4 transition cursor-pointer ${
                  selectedGroup?.id === g.id
                    ? 'border-[#3978F6] bg-[#3978F6]/10 dark:bg-[#3978F6]/20'
                    : 'border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] hover:border-[#3978F6]/50'
                }`}
              >
                <div className="text-sm font-bold text-[#10152B] dark:text-white">{g.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {g.subject} · Class {g.gradeLevel} · {g.visibility}
                </div>
                {g.description && <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{g.description}</p>}
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] flex flex-col min-h-[420px]">
          {!selectedGroup ? (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
              Select a study group to view discussions and shared notes.
            </div>
          ) : (
            <>
              <div className="p-5 border-b border-[#E4E7F5] dark:border-[#222B52]">
                <h3 className="text-base font-bold text-[#10152B] dark:text-white">{selectedGroup.name}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedGroup.subject} · Class {selectedGroup.gradeLevel}
                </p>
              </div>
              <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[380px]">
                {messages.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">No posts yet. Share a note or start the discussion!</p>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl p-3.5 text-sm ${
                        m.kind === 'note'
                          ? 'bg-[#7047EB]/10 dark:bg-[#7047EB]/20 border border-[#7047EB]/30'
                          : 'bg-[#F5F6FC] dark:bg-[#0B0F21]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-[#10152B] dark:text-white inline-flex items-center gap-1.5">
                          {m.kind === 'note' ? <FileText className="w-3.5 h-3.5 text-[#7047EB]" /> : <MessageSquare className="w-3.5 h-3.5" />}
                          {m.authorName}
                        </span>
                        <div className="flex items-center gap-2">
                          <span>{m.kind === 'note' ? 'Shared Note' : 'Discussion'}</span>
                          <SaveToNotebookButton
                            compact
                            label="Save this in my Notebook"
                            draft={{
                              title: `${selectedGroup.name} · ${m.authorName}`,
                              content: m.content,
                              saveAs: 'both',
                              sourceType: 'note',
                              artifactKind: 'note',
                              featureLabel: 'Group Study',
                            }}
                          />
                        </div>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-slate-700 dark:text-slate-200">{m.content}</p>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={(e) => void handleSend(e)} className="p-3 border-t border-[#E4E7F5] dark:border-[#222B52] flex flex-wrap sm:flex-nowrap items-center gap-2">
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as 'message' | 'note')}
                  className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-2.5 py-2 text-xs font-semibold text-[#10152B] dark:text-white"
                >
                  <option value="message">Message</option>
                  <option value="note">Note</option>
                </select>
                <StudyFileUploadButton
                  compact
                  language={language}
                  label="Upload"
                  onExtracted={(res) => {
                    setError('');
                    setKind('note');
                    setDraft(res.content.slice(0, 2000));
                  }}
                  onError={(msg) => setError(msg)}
                />
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write a message or paste a study note..."
                  className="flex-1 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl px-4 py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
                >
                  <Send className="w-4 h-4" /> Send
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
