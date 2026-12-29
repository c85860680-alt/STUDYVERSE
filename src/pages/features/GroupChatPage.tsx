import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Bell,
  Check,
  CheckCheck,
  Download,
  FileText,
  Flag,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  MessagesSquare,
  Music,
  Plus,
  Reply,
  Search,
  Send,
  Settings,
  Smile,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../../lib/firebase';
import { useApp } from '../../context/AppContext';
import type {
  ChatAttachment,
  ChatGroupItem,
  ChatInviteItem,
  ChatMessageItem,
  ChatUserProfile,
  DirectChatThread,
  UserBlockItem,
} from '../../types/studyverse';

const QUICK_EMOJIS = ['👍', '❤️', '🔥', '😂', '🎉', '👏', '💡', '📚', '✅', '🚀', '✨', '🙌'];

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function makeDirectId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function formatTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/** Securely renders an attachment fetched with the user's Firebase ID token */
const ProtectedAttachment: React.FC<{
  attachment: ChatAttachment;
  getToken: () => Promise<string | null>;
}> = ({ attachment, getToken }) => {
  const [objectUrl, setObjectUrl] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(false);

  const loadBlob = async () => {
    if (objectUrl || loading) return;
    setLoading(true);
    setErr(false);
    try {
      const token = await getToken();
      if (!token) throw new Error('auth');
      const res = await fetch(attachment.url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('forbidden');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setObjectUrl(url);
    } catch {
      setErr(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (attachment.kind === 'image' || attachment.kind === 'audio' || attachment.kind === 'video') {
      void loadBlob();
    }
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachment.fileId]);

  if (err) {
    return (
      <div className="mt-1.5 rounded-xl bg-black/10 px-3 py-1.5 text-[11px] flex items-center gap-1.5">
        <Lock className="w-3.5 h-3.5" />
        <span>Protected file unavailable</span>
      </div>
    );
  }

  if (attachment.kind === 'image' && objectUrl) {
    return (
      <div className="mt-2 overflow-hidden rounded-2xl border border-white/20">
        <img src={objectUrl} alt={attachment.name} className="max-h-56 w-full object-cover" />
      </div>
    );
  }

  if (attachment.kind === 'video' && objectUrl) {
    return (
      <video src={objectUrl} controls className="mt-2 max-h-56 w-full rounded-2xl border border-white/20" />
    );
  }

  if (attachment.kind === 'audio' && objectUrl) {
    return (
      <div className="mt-2 rounded-xl bg-black/15 p-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold mb-1">
          <Music className="w-3.5 h-3.5" />
          <span className="truncate">{attachment.name}</span>
        </div>
        <audio src={objectUrl} controls className="w-full h-8" />
      </div>
    );
  }

  const Icon =
    attachment.kind === 'image'
      ? ImageIcon
      : attachment.kind === 'video'
        ? Video
        : attachment.kind === 'audio'
          ? Music
          : FileText;

  return (
    <button
      type="button"
      onClick={async () => {
        if (!objectUrl) await loadBlob();
        const a = document.createElement('a');
        const token = await getToken();
        if (!token) return;
        const res = await fetch(attachment.url, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) return;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        a.href = url;
        a.download = attachment.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      }}
      className="mt-2 inline-flex items-center gap-2 rounded-xl bg-black/15 hover:bg-black/25 px-3 py-2 text-xs font-semibold transition cursor-pointer max-w-full"
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span className="truncate max-w-[180px]">{attachment.name}</span>
      <Download className="w-3.5 h-3.5 shrink-0 opacity-80" />
    </button>
  );
};

export const GroupChatPage: React.FC = () => {
  const { firebaseUser, profile, setRoute } = useApp();
  const isReady = Boolean(firebaseUser && !profile?.isGuest && isFirebaseConfigured);

  const [myProfile, setMyProfile] = useState<ChatUserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [usernameError, setUsernameError] = useState('');

  const [directory, setDirectory] = useState<ChatUserProfile[]>([]);
  const [groups, setGroups] = useState<ChatGroupItem[]>([]);
  const [directs, setDirects] = useState<DirectChatThread[]>([]);
  const [invites, setInvites] = useState<ChatInviteItem[]>([]);
  const [blocks, setBlocks] = useState<UserBlockItem[]>([]);

  const [leftTab, setLeftTab] = useState<'groups' | 'direct' | 'invites' | 'search'>('groups');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeConv, setActiveConv] = useState<{ kind: 'group' | 'direct'; id: string } | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);

  const [composer, setComposer] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessageItem | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Create group modal
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupAvatar, setNewGroupAvatar] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  // Group settings modal
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupAvatar, setEditGroupAvatar] = useState('');

  // Report modal
  const [reportTarget, setReportTarget] = useState<{ uid: string; username: string; groupId?: string } | null>(null);
  const [reportReason, setReportReason] = useState('');

  const msgEndRef = useRef<HTMLDivElement | null>(null);

  const getToken = async () => (firebaseUser ? firebaseUser.getIdToken() : null);

  // Load own chatProfile
  useEffect(() => {
    if (!isReady || !firebaseUser) {
      setProfileLoaded(true);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'chatProfiles', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setMyProfile({
            uid: String(d.uid),
            username: String(d.username),
            usernameLower: String(d.usernameLower),
            displayName: String(d.displayName),
            photoURL: d.photoURL ? String(d.photoURL) : undefined,
            bio: d.bio ? String(d.bio) : undefined,
            updatedAtMs: toMs(d.updatedAt),
          });
        } else {
          setMyProfile(null);
        }
        setProfileLoaded(true);
      },
      () => setProfileLoaded(true)
    );
    return () => unsub();
  }, [isReady, firebaseUser]);

  // Subscribe to directory, groups, direct chats, invites, and blocks
  useEffect(() => {
    if (!isReady || !firebaseUser || !myProfile) return;
    const uid = firebaseUser.uid;

    const unsubDir = onSnapshot(collection(db, 'chatProfiles'), (snap) => {
      const list: ChatUserProfile[] = [];
      snap.forEach((ds) => {
        const d = ds.data();
        list.push({
          uid: String(d.uid),
          username: String(d.username),
          usernameLower: String(d.usernameLower),
          displayName: String(d.displayName),
          photoURL: d.photoURL ? String(d.photoURL) : undefined,
          bio: d.bio ? String(d.bio) : undefined,
          updatedAtMs: toMs(d.updatedAt),
        });
      });
      setDirectory(list);
    });

    const unsubGroups = onSnapshot(
      query(collection(db, 'chatGroups'), where('memberIds', 'array-contains', uid)),
      (snap) => {
        const list: ChatGroupItem[] = [];
        snap.forEach((ds) => {
          const d = ds.data();
          list.push({
            id: ds.id,
            creatorId: String(d.creatorId),
            name: String(d.name),
            avatarUrl: d.avatarUrl ? String(d.avatarUrl) : undefined,
            description: d.description ? String(d.description) : undefined,
            memberIds: Array.isArray(d.memberIds) ? d.memberIds.map(String) : [],
            maxMembers: Number(d.maxMembers || 12),
            createdAtMs: toMs(d.createdAt),
            updatedAtMs: toMs(d.updatedAt),
            lastMessageText: d.lastMessageText ? String(d.lastMessageText) : undefined,
            lastMessageAtMs: d.lastMessageAt ? toMs(d.lastMessageAt) : undefined,
          });
        });
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        setGroups(list);
      }
    );

    const unsubDirects = onSnapshot(
      query(collection(db, 'directChats'), where('participantIds', 'array-contains', uid)),
      (snap) => {
        const list: DirectChatThread[] = [];
        snap.forEach((ds) => {
          const d = ds.data();
          list.push({
            id: ds.id,
            participantIds: Array.isArray(d.participantIds) ? d.participantIds.map(String) : [],
            participantNames: (d.participantNames || {}) as Record<string, string>,
            participantUsernames: (d.participantUsernames || {}) as Record<string, string>,
            createdAtMs: toMs(d.createdAt),
            updatedAtMs: toMs(d.updatedAt),
            lastMessageText: d.lastMessageText ? String(d.lastMessageText) : undefined,
            lastMessageAtMs: d.lastMessageAt ? toMs(d.lastMessageAt) : undefined,
          });
        });
        list.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        setDirects(list);
      }
    );

    const unsubInvites = onSnapshot(
      query(collection(db, 'chatInvites'), where('toUid', '==', uid)),
      (snap) => {
        const list: ChatInviteItem[] = [];
        snap.forEach((ds) => {
          const d = ds.data();
          list.push({
            id: ds.id,
            kind: d.kind === 'group' ? 'group' : 'direct',
            fromUid: String(d.fromUid),
            fromUsername: String(d.fromUsername),
            fromDisplayName: String(d.fromDisplayName),
            toUid: String(d.toUid),
            groupId: d.groupId ? String(d.groupId) : undefined,
            groupName: d.groupName ? String(d.groupName) : undefined,
            status: d.status === 'accepted' ? 'accepted' : d.status === 'rejected' ? 'rejected' : 'pending',
            createdAtMs: toMs(d.createdAt),
            updatedAtMs: toMs(d.updatedAt),
          });
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setInvites(list);
      }
    );

    const unsubBlocks = onSnapshot(
      query(collection(db, 'userBlocks'), where('blockerId', '==', uid)),
      (snap) => {
        const list: UserBlockItem[] = [];
        snap.forEach((ds) => {
          const d = ds.data();
          list.push({
            id: ds.id,
            blockerId: String(d.blockerId),
            blockedId: String(d.blockedId),
            blockedUsername: String(d.blockedUsername),
            createdAtMs: toMs(d.createdAt),
          });
        });
        setBlocks(list);
      }
    );

    return () => {
      unsubDir();
      unsubGroups();
      unsubDirects();
      unsubInvites();
      unsubBlocks();
    };
  }, [isReady, firebaseUser, myProfile]);

  // Subscribe to messages of the active conversation
  useEffect(() => {
    if (!isReady || !firebaseUser || !activeConv) {
      setMessages([]);
      return;
    }
    const parentCol = activeConv.kind === 'group' ? 'chatGroups' : 'directChats';
    const q = query(
      collection(db, parentCol, activeConv.id, 'messages'),
      orderBy('createdAt', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ChatMessageItem[] = [];
        snap.forEach((ds) => {
          const d = ds.data();
          list.push({
            id: ds.id,
            senderId: String(d.senderId),
            senderName: String(d.senderName),
            senderUsername: d.senderUsername ? String(d.senderUsername) : undefined,
            text: String(d.text || ''),
            attachments: Array.isArray(d.attachments) ? (d.attachments as ChatAttachment[]) : undefined,
            replyToId: d.replyToId ? String(d.replyToId) : undefined,
            replyToPreview: d.replyToPreview ? String(d.replyToPreview) : undefined,
            readBy: Array.isArray(d.readBy) ? d.readBy.map(String) : [],
            createdAtMs: toMs(d.createdAt),
          });
        });
        setMessages(list);
        // Mark latest incoming message read
        const unread = list.filter(
          (m) => m.senderId !== firebaseUser.uid && !(m.readBy || []).includes(firebaseUser.uid)
        );
        unread.slice(-5).forEach((m) => {
          void updateDoc(doc(db, parentCol, activeConv.id, 'messages', m.id), {
            readBy: arrayUnion(firebaseUser.uid),
          }).catch(() => {});
        });
      },
      (err) => setErrorMsg(err.message)
    );
    return () => unsub();
  }, [isReady, firebaseUser, activeConv]);

  useEffect(() => {
    msgEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const blockedIds = useMemo(() => new Set(blocks.map((b) => b.blockedId)), [blocks]);

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directory.filter((u) => {
      if (u.uid === firebaseUser?.uid) return false;
      if (!q) return true;
      return (
        u.usernameLower.includes(q) ||
        u.displayName.toLowerCase().includes(q)
      );
    });
  }, [directory, firebaseUser?.uid, searchQuery]);

  const activeGroup = useMemo(
    () => (activeConv?.kind === 'group' ? groups.find((g) => g.id === activeConv.id) || null : null),
    [activeConv, groups]
  );

  const activeDirect = useMemo(
    () => (activeConv?.kind === 'direct' ? directs.find((d) => d.id === activeConv.id) || null : null),
    [activeConv, directs]
  );

  const pendingInvitesCount = invites.filter((i) => i.status === 'pending').length;

  const notify = (msg: string) => {
    setBannerMsg(msg);
    setErrorMsg('');
    window.setTimeout(() => setBannerMsg((p) => (p === msg ? '' : p)), 2800);
  };

  const handleClaimUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setUsernameError('');
    const clean = usernameInput.trim().replace(/[^a-zA-Z0-9_.]/g, '');
    if (clean.length < 3 || clean.length > 28) {
      setUsernameError('Username must be 3–28 characters (letters, numbers, _, .).');
      return;
    }
    try {
      const existing = await getDocs(
        query(collection(db, 'chatProfiles'), where('usernameLower', '==', clean.toLowerCase()))
      );
      if (!existing.empty && existing.docs.some((d) => d.id !== firebaseUser.uid)) {
        setUsernameError('That username is already taken. Try another one.');
        return;
      }
      await setDoc(doc(db, 'chatProfiles', firebaseUser.uid), {
        uid: firebaseUser.uid,
        username: clean,
        usernameLower: clean.toLowerCase(),
        displayName: (profile?.displayName || clean).slice(0, 80),
        photoURL: firebaseUser.photoURL || '',
        bio: '',
        updatedAt: serverTimestamp(),
      });
      notify(`Username @${clean} saved!`);
    } catch (err) {
      setUsernameError(err instanceof Error ? err.message : 'Could not save username.');
    }
  };

  const handleOpenDirect = async (target: ChatUserProfile) => {
    if (!firebaseUser || !myProfile) return;
    if (blockedIds.has(target.uid)) {
      setErrorMsg(`Unblock @${target.username} first to start messaging.`);
      return;
    }
    const threadId = makeDirectId(firebaseUser.uid, target.uid);
    try {
      const existing = directs.find((d) => d.id === threadId);
      if (!existing) {
        await setDoc(doc(db, 'directChats', threadId), {
          participantIds: [firebaseUser.uid, target.uid].sort(),
          participantNames: {
            [firebaseUser.uid]: myProfile.displayName,
            [target.uid]: target.displayName,
          },
          participantUsernames: {
            [firebaseUser.uid]: myProfile.username,
            [target.uid]: target.username,
          },
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setActiveConv({ kind: 'direct', id: threadId });
      setLeftTab('direct');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not open direct chat.');
    }
  };

  const handleSendDirectInvite = async (target: ChatUserProfile) => {
    if (!firebaseUser || !myProfile) return;
    const invId = `dm_${firebaseUser.uid}_${target.uid}`.slice(0, 120);
    try {
      await setDoc(doc(db, 'chatInvites', invId), {
        kind: 'direct',
        fromUid: firebaseUser.uid,
        fromUsername: myProfile.username,
        fromDisplayName: myProfile.displayName,
        toUid: target.uid,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify(`Chat invitation sent to @${target.username}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send invite.');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !myProfile) return;
    const cleanName = newGroupName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('Group name must be at least 2 characters.');
      return;
    }
    const members = Array.from(new Set([firebaseUser.uid, ...selectedMembers]));
    if (members.length < 2 || members.length > 12) {
      setErrorMsg('Groups require at least 2 and at most 12 members.');
      return;
    }
    const groupId = makeSafeId('grp');
    try {
      await setDoc(doc(db, 'chatGroups', groupId), {
        creatorId: firebaseUser.uid,
        name: cleanName.slice(0, 80),
        description: newGroupDesc.trim().slice(0, 240),
        avatarUrl: newGroupAvatar.trim().slice(0, 500),
        memberIds: members,
        maxMembers: 12,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowCreateGroup(false);
      setNewGroupName('');
      setNewGroupDesc('');
      setNewGroupAvatar('');
      setSelectedMembers([]);
      setActiveConv({ kind: 'group', id: groupId });
      setLeftTab('groups');
      notify(`Group "${cleanName}" created!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create group.');
    }
  };

  const handleInviteToGroup = async (group: ChatGroupItem, target: ChatUserProfile) => {
    if (!firebaseUser || !myProfile) return;
    if (group.memberIds.length >= 12) {
      setErrorMsg('This group already has the maximum 12 members.');
      return;
    }
    const invId = `grp_${group.id}_${target.uid}`.slice(0, 120);
    try {
      await setDoc(doc(db, 'chatInvites', invId), {
        kind: 'group',
        fromUid: firebaseUser.uid,
        fromUsername: myProfile.username,
        fromDisplayName: myProfile.displayName,
        toUid: target.uid,
        groupId: group.id,
        groupName: group.name,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify(`Invited @${target.username} to ${group.name}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send group invite.');
    }
  };

  const handleRespondInvite = async (inv: ChatInviteItem, accept: boolean) => {
    if (!firebaseUser || !myProfile) return;
    try {
      await updateDoc(doc(db, 'chatInvites', inv.id), {
        status: accept ? 'accepted' : 'rejected',
        updatedAt: serverTimestamp(),
      });
      if (accept && inv.kind === 'group' && inv.groupId) {
        await updateDoc(doc(db, 'chatGroups', inv.groupId), {
          memberIds: arrayUnion(firebaseUser.uid),
          updatedAt: serverTimestamp(),
        });
        setActiveConv({ kind: 'group', id: inv.groupId });
        setLeftTab('groups');
        notify(`Joined "${inv.groupName}"!`);
      } else if (accept && inv.kind === 'direct') {
        const senderProfile: ChatUserProfile = {
          uid: inv.fromUid,
          username: inv.fromUsername,
          usernameLower: inv.fromUsername.toLowerCase(),
          displayName: inv.fromDisplayName,
          updatedAtMs: Date.now(),
        };
        await handleOpenDirect(senderProfile);
      } else {
        notify('Invitation rejected.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update invitation.');
    }
  };

  const handleUpdateGroupSettings = async () => {
    if (!activeGroup || !firebaseUser || activeGroup.creatorId !== firebaseUser.uid) return;
    if (editGroupName.trim().length < 2) {
      setErrorMsg('Group name must be at least 2 characters.');
      return;
    }
    try {
      await updateDoc(doc(db, 'chatGroups', activeGroup.id), {
        name: editGroupName.trim().slice(0, 80),
        avatarUrl: editGroupAvatar.trim().slice(0, 500),
        updatedAt: serverTimestamp(),
      });
      setShowGroupSettings(false);
      notify('Group updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update group.');
    }
  };

  const handleRemoveMember = async (group: ChatGroupItem, targetUid: string) => {
    if (!firebaseUser || group.creatorId !== firebaseUser.uid) return;
    const nextMembers = group.memberIds.filter((id) => id !== targetUid);
    if (nextMembers.length < 2) {
      setErrorMsg('Groups must keep at least 2 members.');
      return;
    }
    try {
      await updateDoc(doc(db, 'chatGroups', group.id), {
        memberIds: nextMembers,
        updatedAt: serverTimestamp(),
      });
      notify('Member removed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove member.');
    }
  };

  const handleBlockToggle = async (target: ChatUserProfile) => {
    if (!firebaseUser) return;
    const blockId = `blk_${firebaseUser.uid}_${target.uid}`.slice(0, 120);
    try {
      if (blockedIds.has(target.uid)) {
        await deleteDoc(doc(db, 'userBlocks', blockId));
        notify(`Unblocked @${target.username}`);
      } else {
        await setDoc(doc(db, 'userBlocks', blockId), {
          blockerId: firebaseUser.uid,
          blockedId: target.uid,
          blockedUsername: target.username,
          createdAt: serverTimestamp(),
        });
        notify(`Blocked @${target.username}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update block list.');
    }
  };

  const handleSubmitReport = async () => {
    if (!firebaseUser || !reportTarget || reportReason.trim().length < 3) return;
    try {
      const repId = makeSafeId('rep');
      await setDoc(doc(db, 'chatReports', repId), {
        reporterId: firebaseUser.uid,
        targetUid: reportTarget.uid,
        ...(reportTarget.groupId ? { targetGroupId: reportTarget.groupId } : {}),
        reason: reportReason.trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });
      setReportTarget(null);
      setReportReason('');
      notify('Report submitted to administrators.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not submit report.');
    }
  };

  const handleSendMessage = async () => {
    if (!firebaseUser || !myProfile || !activeConv) return;
    const text = composer.trim();
    if (!text) return;
    setComposer('');
    const replySnapshot = replyTo;
    setReplyTo(null);

    const parentCol = activeConv.kind === 'group' ? 'chatGroups' : 'directChats';
    const msgId = makeSafeId('m');
    const preview = text;

    try {
      await setDoc(doc(db, parentCol, activeConv.id, 'messages', msgId), {
        senderId: firebaseUser.uid,
        senderName: myProfile.displayName,
        senderUsername: myProfile.username,
        text: text.slice(0, 4000),
        ...(replySnapshot
          ? {
              replyToId: replySnapshot.id,
              replyToPreview: (replySnapshot.text || 'Message').slice(0, 160),
            }
          : {}),
        readBy: [firebaseUser.uid],
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, parentCol, activeConv.id), {
        lastMessageText: preview.slice(0, 200),
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send message.');
    }
  };

  // Sign-in gate for Guest users
  if (!isReady) {
    return (
      <div className="max-w-xl mx-auto mt-12 rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-8 text-center shadow-sm space-y-4">
        <span className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-[#19B8A6] to-[#3978F6] text-white flex items-center justify-center shadow-lg">
          <MessagesSquare className="w-7 h-7" />
        </span>
        <h1 className="text-2xl font-extrabold text-[#10152B] dark:text-white">
          Sign In for Group Chat
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Real-time group messaging, private chats, and username search require a verified Google or Email account.
        </p>
        <button
          type="button"
          onClick={() => setRoute('auth')}
          className="rounded-2xl bg-gradient-to-r from-[#19B8A6] via-[#3978F6] to-[#7047EB] px-6 py-2.5 text-sm font-bold text-white shadow-md hover:brightness-110 cursor-pointer"
        >
          Sign In / Create Account
        </button>
      </div>
    );
  }

  // Username onboarding if user hasn't claimed one yet
  if (profileLoaded && !myProfile) {
    return (
      <div className="max-w-lg mx-auto mt-12 rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-8 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#19B8A6] to-[#7047EB] text-white flex items-center justify-center shadow-md">
            <Users className="w-6 h-6" />
          </span>
          <div>
            <h1 className="text-xl font-extrabold text-[#10152B] dark:text-white">
              Choose Your Chat Username
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Other students can search this handle to invite you. Your email stays private.
            </p>
          </div>
        </div>
        <form onSubmit={(e) => void handleClaimUsername(e)} className="space-y-4">
          <input
            type="text"
            value={usernameInput}
            onChange={(e) => setUsernameInput(e.target.value)}
            placeholder="e.g. priya_class10"
            className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-3 text-sm text-[#10152B] dark:text-white focus:outline-none focus:border-[#7047EB]"
          />
          {usernameError && (
            <p className="text-xs font-semibold text-rose-500">{usernameError}</p>
          )}
          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-[#19B8A6] via-[#3978F6] to-[#7047EB] py-3 text-sm font-bold text-white shadow-md hover:brightness-110 cursor-pointer"
          >
            Claim Username & Enter Group Chat
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-112px)] min-h-[580px] flex rounded-3xl overflow-hidden border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] shadow-sm relative">
      {/* Left Navigation Panel */}
      <aside className="w-full sm:w-80 shrink-0 border-r border-[#E4E7F5] dark:border-[#222B52] bg-[#FAFBFD] dark:bg-[#0F142C] flex flex-col">
        <div className="p-4 border-b border-[#E4E7F5] dark:border-[#222B52] space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-base font-extrabold text-[#10152B] dark:text-white">Group Chat</h1>
              <p className="text-[11px] font-semibold text-[#19B8A6]">@{myProfile?.username}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateGroup(true)}
              title="Create new group (2–12 members)"
              className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#7047EB] to-[#E83E8C] px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:brightness-110 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Group
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 bg-[#F0F2FA] dark:bg-[#0B0F21] p-1 rounded-xl">
            {([
              { id: 'groups', label: 'Groups' },
              { id: 'direct', label: 'DMs' },
              { id: 'invites', label: pendingInvitesCount ? `Inv (${pendingInvitesCount})` : 'Inv' },
              { id: 'search', label: 'Find' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLeftTab(t.id)}
                className={`py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  leftTab === t.id
                    ? 'bg-white dark:bg-[#1A2247] text-[#7047EB] dark:text-[#C4B5FD] shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {leftTab === 'groups' &&
            (groups.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">
                No groups yet. Tap <strong>+ Group</strong> to start one (2–12 members).
              </p>
            ) : (
              groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setActiveConv({ kind: 'group', id: g.id })}
                  className={`w-full text-left rounded-2xl p-3 flex items-center gap-3 transition cursor-pointer ${
                    activeConv?.kind === 'group' && activeConv.id === g.id
                      ? 'bg-[#7047EB]/12 dark:bg-[#7047EB]/25'
                      : 'hover:bg-[#F5F6FC] dark:hover:bg-[#172042]'
                  }`}
                >
                  {g.avatarUrl ? (
                    <img src={g.avatarUrl} alt={g.name} className="w-10 h-10 rounded-2xl object-cover shrink-0" />
                  ) : (
                    <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#7047EB] to-[#E83E8C] text-white font-extrabold flex items-center justify-center shrink-0">
                      {g.name.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#10152B] dark:text-white truncate">{g.name}</span>
                      <span className="text-[10px] text-slate-400 tabular-nums shrink-0">{g.memberIds.length}/12</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {g.lastMessageText || 'No messages yet'}
                    </p>
                  </div>
                </button>
              ))
            ))}

          {leftTab === 'direct' &&
            (directs.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">
                Use the <strong>Find</strong> tab to search a username and message privately.
              </p>
            ) : (
              directs.map((d) => {
                const otherId = d.participantIds.find((id) => id !== firebaseUser?.uid) || '';
                const otherName = d.participantNames[otherId] || 'User';
                const otherHandle = d.participantUsernames[otherId] || '';
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setActiveConv({ kind: 'direct', id: d.id })}
                    className={`w-full text-left rounded-2xl p-3 flex items-center gap-3 transition cursor-pointer ${
                      activeConv?.kind === 'direct' && activeConv.id === d.id
                        ? 'bg-[#19B8A6]/15 dark:bg-[#19B8A6]/25'
                        : 'hover:bg-[#F5F6FC] dark:hover:bg-[#172042]'
                    }`}
                  >
                    <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#19B8A6] to-[#3978F6] text-white font-extrabold flex items-center justify-center shrink-0">
                      {otherName.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-[#10152B] dark:text-white truncate">
                        {otherName} <span className="font-normal text-slate-400">@{otherHandle}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {d.lastMessageText || 'Private conversation'}
                      </p>
                    </div>
                  </button>
                );
              })
            ))}

          {leftTab === 'invites' &&
            (invites.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">
                No invitations yet.
              </p>
            ) : (
              invites.map((inv) => (
                <div
                  key={inv.id}
                  className="rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] p-3 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <Bell className="w-4 h-4 text-[#FF914D] shrink-0 mt-0.5" />
                    <div className="text-xs text-[#10152B] dark:text-slate-200">
                      <strong>@{inv.fromUsername}</strong> invited you to{' '}
                      {inv.kind === 'group' ? <strong>{inv.groupName}</strong> : 'a private chat'}.
                    </div>
                  </div>
                  {inv.status === 'pending' ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleRespondInvite(inv, true)}
                        className="flex-1 rounded-xl bg-emerald-500 text-white py-1.5 text-[11px] font-bold hover:brightness-110 cursor-pointer"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRespondInvite(inv, false)}
                        className="flex-1 rounded-xl bg-slate-200 dark:bg-[#0B0F21] text-slate-700 dark:text-slate-300 py-1.5 text-[11px] font-bold cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  ) : (
                    <div className="text-[11px] font-semibold capitalize text-slate-400">
                      {inv.status}
                    </div>
                  )}
                </div>
              ))
            ))}

          {leftTab === 'search' && (
            <div className="space-y-2.5 p-1">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by username..."
                  className="w-full rounded-xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#0B0F21] pl-9 pr-3 py-2 text-xs text-[#10152B] dark:text-white focus:outline-none focus:border-[#7047EB]"
                />
              </div>

              {filteredDirectory.map((u) => {
                const blocked = blockedIds.has(u.uid);
                return (
                  <div
                    key={u.uid}
                    className="rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] p-3 space-y-2"
                  >
                    <div className="flex items-center gap-2.5">
                      {u.photoURL ? (
                        <img src={u.photoURL} alt={u.displayName} className="w-9 h-9 rounded-xl object-cover" />
                      ) : (
                        <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#3978F6] to-[#7047EB] text-white font-bold text-xs flex items-center justify-center">
                          {u.displayName.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-[#10152B] dark:text-white truncate">{u.displayName}</div>
                        <div className="text-[11px] text-[#19B8A6] truncate">@{u.username}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleOpenDirect(u)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#19B8A6]/15 text-[#0F9486] dark:text-[#5EEAD4] px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                      >
                        <MessageCircle className="w-3 h-3" /> DM
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSendDirectInvite(u)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#7047EB]/15 text-[#7047EB] dark:text-[#C4B5FD] px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                      >
                        <UserPlus className="w-3 h-3" /> Invite
                      </button>
                      {activeGroup && activeGroup.creatorId === firebaseUser?.uid && !activeGroup.memberIds.includes(u.uid) && (
                        <button
                          type="button"
                          onClick={() => void handleInviteToGroup(activeGroup, u)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#FF914D]/15 text-[#D96B27] dark:text-[#FDBA74] px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                        >
                          <Users className="w-3 h-3" /> Add to Group
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleBlockToggle(u)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0B0F21] text-slate-600 dark:text-slate-300 px-2 py-1 text-[11px] font-bold cursor-pointer"
                      >
                        <Ban className="w-3 h-3" /> {blocked ? 'Unblock' : 'Block'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportTarget({ uid: u.uid, username: u.username })}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 px-2 py-1 text-[11px] font-bold cursor-pointer"
                      >
                        <Flag className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {filteredDirectory.length === 0 && (
                <p className="py-6 text-center text-xs text-slate-400">No matching users found.</p>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Conversation Screen */}
      <div className="hidden sm:flex flex-1 flex-col min-w-0">
        {bannerMsg && (
          <div className="bg-emerald-500 text-white text-xs font-bold px-4 py-2 text-center">
            {bannerMsg}
          </div>
        )}
        {errorMsg && (
          <div className="bg-rose-500 text-white text-xs font-bold px-4 py-2 flex items-center justify-between">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        )}

        {!activeConv ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <span className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#19B8A6] via-[#3978F6] to-[#7047EB] text-white flex items-center justify-center shadow-xl mb-4">
              <MessagesSquare className="w-8 h-8" />
            </span>
            <h2 className="text-xl font-extrabold text-[#10152B] dark:text-white">
              Select a Conversation
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-sm">
              Choose a group or private DM on the left, or search a friend by username to start chatting safely.
            </p>
          </div>
        ) : (
          <>
            {/* Conversation Header */}
            <header className="px-5 py-3.5 border-b border-[#E4E7F5] dark:border-[#222B52] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#7047EB] to-[#19B8A6] text-white font-extrabold flex items-center justify-center shrink-0">
                  {activeGroup
                    ? activeGroup.name.charAt(0).toUpperCase()
                    : (activeDirect?.participantNames[activeDirect.participantIds.find((id) => id !== firebaseUser?.uid) || ''] || 'D').charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-[#10152B] dark:text-white truncate">
                    {activeGroup
                      ? activeGroup.name
                      : activeDirect?.participantNames[activeDirect.participantIds.find((id) => id !== firebaseUser?.uid) || ''] || 'Direct Chat'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activeGroup
                      ? `${activeGroup.memberIds.length} member${activeGroup.memberIds.length === 1 ? '' : 's'} (max 12) · Authorized members only`
                      : 'Private end-to-participant conversation'}
                  </div>
                </div>
              </div>

              {activeGroup && (
                <button
                  type="button"
                  onClick={() => {
                    setEditGroupName(activeGroup.name);
                    setEditGroupAvatar(activeGroup.avatarUrl || '');
                    setShowGroupSettings(true);
                  }}
                  className="p-2 rounded-xl border border-[#E4E7F5] dark:border-[#222B52] hover:border-[#7047EB] cursor-pointer"
                  title="Group members & settings"
                >
                  <Settings className="w-4 h-4" />
                </button>
              )}
            </header>

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-[#F5F6FC]/40 dark:bg-[#0B0F21]/30">
              {messages.map((m) => {
                const mine = m.senderId === firebaseUser?.uid;
                const readCount = (m.readBy || []).filter((id) => id !== m.senderId).length;
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`group max-w-[75%] rounded-3xl px-4 py-2.5 text-sm shadow-sm ${
                        mine
                          ? 'bg-gradient-to-br from-[#7047EB] to-[#3978F6] text-white rounded-br-md'
                          : 'bg-white dark:bg-[#131936] text-[#10152B] dark:text-slate-100 border border-[#E4E7F5] dark:border-[#222B52] rounded-bl-md'
                      }`}
                    >
                      {!mine && (
                        <div className="text-[11px] font-bold text-[#19B8A6] mb-0.5">
                          {m.senderName} {m.senderUsername ? `@${m.senderUsername}` : ''}
                        </div>
                      )}
                      {m.replyToPreview && (
                        <div className={`mb-1.5 rounded-xl px-2.5 py-1 text-[11px] border-l-2 ${mine ? 'bg-black/15 border-white/60 text-white/90' : 'bg-[#F5F6FC] dark:bg-[#0B0F21] border-[#7047EB] text-slate-500'}`}>
                          {m.replyToPreview}
                        </div>
                      )}
                      {m.text && <div className="whitespace-pre-wrap break-words">{m.text}</div>}
                      {m.attachments?.map((att) => (
                        <ProtectedAttachment key={att.fileId} attachment={att} getToken={getToken} />
                      ))}
                      <div className={`mt-1.5 flex items-center justify-end gap-1.5 text-[10px] ${mine ? 'text-white/75' : 'text-slate-400'}`}>
                        <button
                          type="button"
                          onClick={() => setReplyTo(m)}
                          className="opacity-0 group-hover:opacity-100 transition cursor-pointer"
                          title="Reply"
                        >
                          <Reply className="w-3 h-3" />
                        </button>
                        <span>{formatTime(m.createdAtMs)}</span>
                        {mine && (readCount > 0 ? <CheckCheck className="w-3.5 h-3.5 text-[#7DD3FC]" /> : <Check className="w-3 h-3" />)}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={msgEndRef} />
            </div>

            {/* Composer */}
            <div className="p-3.5 border-t border-[#E4E7F5] dark:border-[#222B52] bg-white dark:bg-[#131936] space-y-2 relative">
              {replyTo && (
                <div className="flex items-center justify-between rounded-xl bg-[#7047EB]/10 px-3 py-1.5 text-xs">
                  <span className="truncate">Replying to <strong>{replyTo.senderName}</strong>: {replyTo.text}</span>
                  <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                </div>
              )}

              {showEmoji && (
                <div className="flex flex-wrap gap-1.5 p-2 rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#FAFBFD] dark:bg-[#0B0F21]">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setComposer((p) => p + em);
                        setShowEmoji(false);
                      }}
                      className="text-lg hover:scale-125 transition cursor-pointer px-1"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEmoji((v) => !v)}
                  title="Emoji"
                  className="w-10 h-10 rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] flex items-center justify-center hover:border-[#7047EB] cursor-pointer shrink-0"
                >
                  <Smile className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  value={composer}
                  onChange={(e) => setComposer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendMessage();
                    }
                  }}
                  placeholder="Type a message..."
                  className="flex-1 rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm text-[#10152B] dark:text-white focus:outline-none focus:border-[#7047EB]"
                />
                <button
                  type="button"
                  onClick={() => void handleSendMessage()}
                  disabled={!composer.trim()}
                  className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#19B8A6] to-[#3978F6] text-white flex items-center justify-center shadow-md hover:brightness-110 disabled:opacity-45 cursor-pointer shrink-0"
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Create Group Modal */}
      {showCreateGroup && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCreateGroup(e)}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#10152B] dark:text-white">Create Group (2–12 Members)</h2>
              <button type="button" onClick={() => setShowCreateGroup(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <input
              type="text"
              required
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="Group name"
              className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm"
            />
            <input
              type="text"
              value={newGroupDesc}
              onChange={(e) => setNewGroupDesc(e.target.value)}
              placeholder="Description (optional)"
              className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm"
            />
            <input
              type="url"
              value={newGroupAvatar}
              onChange={(e) => setNewGroupAvatar(e.target.value)}
              placeholder="Group picture URL (optional)"
              className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2.5 text-sm"
            />
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-500">
                Select at least 1 other member ({selectedMembers.length + 1}/12 selected)
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1 rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] p-2">
                {directory
                  .filter((u) => u.uid !== firebaseUser?.uid)
                  .map((u) => {
                    const checked = selectedMembers.includes(u.uid);
                    return (
                      <label key={u.uid} className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl hover:bg-[#F5F6FC] dark:hover:bg-[#0B0F21] text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            if (checked) setSelectedMembers((p) => p.filter((id) => id !== u.uid));
                            else if (selectedMembers.length < 11) setSelectedMembers((p) => [...p, u.uid]);
                          }}
                        />
                        <span className="font-bold">{u.displayName}</span>
                        <span className="text-slate-400">@{u.username}</span>
                      </label>
                    );
                  })}
                {directory.filter((u) => u.uid !== firebaseUser?.uid).length === 0 && (
                  <p className="text-xs text-slate-400 p-2 text-center">No other registered chat users yet.</p>
                )}
              </div>
            </div>
            <button
              type="submit"
              disabled={selectedMembers.length < 1}
              className="w-full rounded-2xl bg-gradient-to-r from-[#7047EB] via-[#E83E8C] to-[#FF914D] py-2.5 text-sm font-bold text-white disabled:opacity-45 cursor-pointer"
            >
              Create Group
            </button>
          </form>
        </div>
      )}

      {/* Group Settings Modal */}
      {showGroupSettings && activeGroup && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#10152B] dark:text-white">Group Info & Members</h2>
              <button type="button" onClick={() => setShowGroupSettings(false)} className="cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            {activeGroup.creatorId === firebaseUser?.uid && (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={editGroupName}
                  onChange={(e) => setEditGroupName(e.target.value)}
                  placeholder="Group name"
                  className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2 text-sm"
                />
                <input
                  type="url"
                  value={editGroupAvatar}
                  onChange={(e) => setEditGroupAvatar(e.target.value)}
                  placeholder="Group avatar URL"
                  className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] px-4 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void handleUpdateGroupSettings()}
                  className="w-full rounded-xl bg-[#7047EB] text-white py-2 text-xs font-bold cursor-pointer"
                >
                  Save Group Details
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-500">Members ({activeGroup.memberIds.length}/12)</div>
              <div className="max-h-48 overflow-y-auto space-y-1">
                {activeGroup.memberIds.map((mid) => {
                  const u = directory.find((x) => x.uid === mid);
                  const isCreator = mid === activeGroup.creatorId;
                  return (
                    <div key={mid} className="flex items-center justify-between rounded-xl bg-[#F5F6FC] dark:bg-[#0B0F21] px-3 py-2 text-xs">
                      <div>
                        <span className="font-bold">{u?.displayName || mid.slice(0, 8)}</span>{' '}
                        {u?.username && <span className="text-slate-400">@{u.username}</span>}
                        {isCreator && <span className="ml-1.5 text-[10px] font-bold text-[#FF914D]">Admin</span>}
                      </div>
                      {activeGroup.creatorId === firebaseUser?.uid && mid !== firebaseUser.uid && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveMember(activeGroup, mid)}
                          className="text-rose-500 hover:bg-rose-500/10 p-1 rounded-lg cursor-pointer"
                          title="Remove member"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#131936] border border-[#E4E7F5] dark:border-[#222B52] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#10152B] dark:text-white">
                Report @{reportTarget.username}
              </h2>
              <button type="button" onClick={() => setReportTarget(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <textarea
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Briefly describe the issue..."
              className="w-full rounded-2xl border border-[#E4E7F5] dark:border-[#222B52] bg-[#F5F6FC] dark:bg-[#0B0F21] p-3 text-sm"
            />
            <button
              type="button"
              onClick={() => void handleSubmitReport()}
              className="w-full rounded-2xl bg-rose-500 text-white py-2.5 text-sm font-bold cursor-pointer"
            >
              Submit Report
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
