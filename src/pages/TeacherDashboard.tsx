import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  Timestamp,
} from 'firebase/firestore';
import { GraduationCap, Plus, Trash2 } from 'lucide-react';
import { db, makeSafeId } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { FEATURES, SUBJECTS } from '../data/catalog';
import type { AssignmentItem, ClassroomItem, FeatureId } from '../types/studyverse';

function toMs(val: unknown): number {
  return val instanceof Timestamp ? val.toMillis() : Date.now();
}

export const TeacherDashboard: React.FC = () => {
  const { firebaseUser, profile, setRoute } = useApp();
  const [classes, setClasses] = useState<ClassroomItem[]>([]);
  const [selectedClass, setSelectedClass] = useState<ClassroomItem | null>(null);
  const [assignments, setAssignments] = useState<AssignmentItem[]>([]);
  const [error, setError] = useState('');

  // Create class form
  const [className, setClassName] = useState('');
  const [classSubject, setClassSubject] = useState(SUBJECTS[0]);
  const [classGrade, setClassGrade] = useState(10);

  // Assignment form
  const [assignTitle, setAssignTitle] = useState('');
  const [assignDesc, setAssignDesc] = useState('');
  const [assignDue, setAssignDue] = useState(() => new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10));
  const [assignModule, setAssignModule] = useState<FeatureId>('mock-exams');

  const loadClasses = async () => {
    if (!firebaseUser) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'classrooms'), where('teacherId', '==', firebaseUser.uid), limit(30))
      );
      const list = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            teacherId: String(data.teacherId),
            name: String(data.name),
            subject: String(data.subject),
            gradeLevel: Number(data.gradeLevel) || 10,
            joinCode: String(data.joinCode),
            createdAtMs: toMs(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      setClasses(list);
      if (!selectedClass && list.length) setSelectedClass(list[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load classes.');
    }
  };

  const loadAssignments = async (classId: string) => {
    if (!firebaseUser) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'classrooms', classId, 'assignments'), limit(50))
      );
      setAssignments(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            teacherId: String(data.teacherId),
            title: String(data.title),
            description: String(data.description || ''),
            dueDate: String(data.dueDate),
            moduleId: (data.moduleId as FeatureId) || 'mock-exams',
            createdAtMs: toMs(data.createdAt),
          };
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load assignments.');
    }
  };

  useEffect(() => {
    void loadClasses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  useEffect(() => {
    if (selectedClass) void loadAssignments(selectedClass.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClass?.id]);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !className.trim()) return;
    const id = makeSafeId('cls');
    const joinCode = Math.random().toString(36).slice(2, 8).toUpperCase();
    try {
      await setDoc(doc(db, 'classrooms', id), {
        teacherId: firebaseUser.uid,
        name: className.trim().slice(0, 100),
        subject: classSubject,
        gradeLevel: Number(classGrade),
        joinCode,
        createdAt: serverTimestamp(),
      });
      setClassName('');
      await loadClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create classroom.');
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedClass || !assignTitle.trim()) return;
    const id = makeSafeId('asg');
    try {
      await setDoc(doc(db, 'classrooms', selectedClass.id, 'assignments', id), {
        teacherId: firebaseUser.uid,
        title: assignTitle.trim().slice(0, 120),
        description: assignDesc.trim().slice(0, 600),
        dueDate: assignDue,
        moduleId: assignModule,
        createdAt: serverTimestamp(),
      });
      setAssignTitle('');
      setAssignDesc('');
      await loadAssignments(selectedClass.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create assignment.');
    }
  };

  const handleDeleteAssignment = async (asgId: string) => {
    if (!selectedClass) return;
    try {
      await deleteDoc(doc(db, 'classrooms', selectedClass.id, 'assignments', asgId));
      await loadAssignments(selectedClass.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete assignment.');
    }
  };

  if (!firebaseUser) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-12 text-center">
        <GraduationCap className="w-10 h-10 mx-auto text-[#7047EB]" />
        <h2 className="mt-4 text-xl font-bold text-[#10152B] dark:text-white">Sign in to open Teacher Dashboard</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
          Class management, join codes, and practice assignments are synced securely to your teacher account.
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
          <p className="text-xs font-semibold text-[#7047EB] dark:text-[#A78BFA]">Teacher Portal</p>
          <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">
            {profile?.displayName || 'Educator'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {classes.length} active class(es) · {assignments.length} assignment(s) in selected class
          </p>
        </div>
      </div>

      {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      <form
        onSubmit={(e) => void handleCreateClass(e)}
        className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Class Name</label>
          <input
            type="text"
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            placeholder="Section A Physics"
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
            required
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Subject</label>
          <select
            value={classSubject}
            onChange={(e) => setClassSubject(e.target.value)}
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
          >
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Class Level</label>
          <select
            value={classGrade}
            onChange={(e) => setClassGrade(Number(e.target.value))}
            className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((g) => (
              <option key={g} value={g}>Class {g}</option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Create Class
        </button>
      </form>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-3">
          {classes.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 text-xs text-slate-500">
              Create your first class above to assign practice activities.
            </div>
          ) : (
            classes.map((c) => (
              <button
                key={c.id}
                onClick={() => setSelectedClass(c)}
                className={`w-full text-left rounded-2xl border p-4 cursor-pointer transition ${
                  selectedClass?.id === c.id
                    ? 'border-[#7047EB] bg-[#7047EB]/10 dark:bg-[#7047EB]/20'
                    : 'border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936]'
                }`}
              >
                <div className="text-sm font-bold text-[#10152B] dark:text-white">{c.name}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {c.subject} · Class {c.gradeLevel}
                </div>
                <div className="mt-2 font-mono text-xs font-bold text-[#7047EB] dark:text-[#A78BFA]">
                  Join Code: {c.joinCode}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-8 space-y-4">
          {selectedClass && (
            <>
              <form
                onSubmit={(e) => void handleCreateAssignment(e)}
                className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-3"
              >
                <h3 className="text-sm font-bold text-[#10152B] dark:text-white">
                  Assign Practice Activity to {selectedClass.name}
                </h3>
                <div className="grid sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={assignTitle}
                    onChange={(e) => setAssignTitle(e.target.value)}
                    placeholder="Activity title"
                    className="sm:col-span-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
                    required
                  />
                  <input
                    type="date"
                    value={assignDue}
                    onChange={(e) => setAssignDue(e.target.value)}
                    className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
                    required
                  />
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={assignDesc}
                    onChange={(e) => setAssignDesc(e.target.value)}
                    placeholder="Short instructions for students..."
                    className="sm:col-span-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-sm text-[#10152B] dark:text-white"
                  />
                  <select
                    value={assignModule}
                    onChange={(e) => setAssignModule(e.target.value as FeatureId)}
                    className="rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs font-semibold text-[#10152B] dark:text-white"
                  >
                    {FEATURES.filter((f) => f.category !== 'Portals').map((f) => (
                      <option key={f.id} value={f.id}>{f.title}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="rounded-xl px-5 py-2 text-sm font-semibold text-white sv-gradient-bg cursor-pointer"
                >
                  Assign Activity
                </button>
              </form>

              <div className="rounded-2xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6">
                <h3 className="text-sm font-bold text-[#10152B] dark:text-white">Active Assignments</h3>
                {assignments.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500">No assignments posted for this class yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#E4E7F5] dark:divide-[#222B52]">
                    {assignments.map((a) => (
                      <li key={a.id} className="py-3.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-[#10152B] dark:text-white">{a.title}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            Due {a.dueDate} · Module: {a.moduleId}
                          </div>
                          {a.description && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{a.description}</p>}
                        </div>
                        <button
                          onClick={() => void handleDeleteAssignment(a.id)}
                          className="p-2 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label="Delete assignment"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
