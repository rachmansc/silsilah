import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  ArrowLeft,
  BookHeart,
  Download,
  GitBranch,
  History,
  Home,
  Link2,
  LogOut,
  Megaphone,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  auth,
  completeGoogleRedirectSignIn,
  logOut,
  parseGoogleAuthError,
  signInWithGoogle,
  signInWithGoogleRedirect,
  type ParsedAuthError,
} from './lib/firebase.ts';
import { api, resetFirestoreStoreCache } from './lib/api.ts';
import type {
  ArisanGroupSummary,
  AuditLogEntry,
  FamilyMember,
  FamilyTreeSummary,
  TreeDetailPayload,
  TreeRole,
  TreeVisibility,
  UserProfile,
} from './types/domain.ts';
import { LandingView } from './components/LandingView.tsx';
import { PublicTreeView } from './components/PublicTreeView.tsx';
import { DashboardHome, type AppSection } from './components/DashboardHome.tsx';
import { FamilyTreeCanvas } from './components/FamilyTreeCanvas.tsx';
import { MembersDirectory } from './components/MembersDirectory.tsx';
import { RelationshipsManager } from './components/RelationshipsManager.tsx';
import { StoriesGallery } from './components/StoriesGallery.tsx';
import { ArisanModule } from './components/ArisanModule.tsx';
import { AccessAndExportView } from './components/AccessAndExportView.tsx';
import { AccessRequestView } from './components/AccessRequestView.tsx';
import { SectionEmptyState } from './components/SectionEmptyState.tsx';
import { BannerSettingsForm } from './components/BannerSettingsForm.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from 'motion/react';
import { getInitials } from './utils/kinship.ts';
import {
  AmbientGridBackdrop,
  DynamicGlassSurface,
  MagneticButton,
  RadarPulseBeacon,
  SPRING_FLUID,
  SPRING_SNAPPY,
  ScrambleText,
  SpringDrawer,
  SpringModal,
  TopLoadingBar,
} from './components/motion/MotionPrimitives.tsx';

const SECTION_TITLES: Record<AppSection, string> = {
  dashboard: 'Beranda',
  tree: 'Pohon Silsilah',
  members: 'Daftar Anggota',
  relationships: 'Kelola Relasi',
  arisan: 'Arisan Keluarga',
  stories: 'Cerita & Galeri',
  access: 'Kelola Akses & Privasi',
  data: 'Impor & Ekspor Data',
  audit: 'Log Audit',
};

export default function App() {
  const [publicToken, setPublicToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  });

  const [joinRequestParams, setJoinRequestParams] = useState<{
    familyTreeId: number;
    targetOwnerUid: string;
    treeName: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const treeRaw = params.get('joinTree');
    const owner = params.get('owner');
    if (treeRaw && owner) {
      const id = Number(treeRaw);
      if (Number.isFinite(id) && id > 0) {
        return {
          familyTreeId: id,
          targetOwnerUid: owner,
          treeName: params.get('name') || 'Pohon Keluarga',
        };
      }
    }
    return null;
  });

  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<ParsedAuthError | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [trees, setTrees] = useState<FamilyTreeSummary[]>([]);
  const [activeTreeId, setActiveTreeId] = useState<number | null>(null);
  const [treeDetail, setTreeDetail] = useState<TreeDetailPayload | null>(null);
  const [arisanGroups, setArisanGroups] = useState<ArisanGroupSummary[]>([]);
  const [selectedArisanId, setSelectedArisanId] = useState<number | null>(null);
  const [recentActivity, setRecentActivity] = useState<AuditLogEntry[]>([]);

  const [section, setSection] = useState<AppSection>('dashboard');
  const [privacyMaskLiving, setPrivacyMaskLiving] = useState(false);
  const [selectedMember, setSelectedMember] = useState<FamilyMember | null>(null);
  const [loadingApp, setLoadingApp] = useState(false);
  const [loadingTreeDetail, setLoadingTreeDetail] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Modals & Drawers
  const [createTreeOpen, setCreateTreeOpen] = useState(false);
  const [newTreeName, setNewTreeName] = useState('');
  const [newTreeDesc, setNewTreeDesc] = useState('');
  const [newTreeVis, setNewTreeVis] = useState<TreeVisibility>('private');
  const [editingTree, setEditingTree] = useState<FamilyTreeSummary | null>(null);
  const [editTreeName, setEditTreeName] = useState('');
  const [editTreeDesc, setEditTreeDesc] = useState('');
  const [editTreeVis, setEditTreeVis] = useState<TreeVisibility>('private');
  const [savingTreeEdit, setSavingTreeEdit] = useState(false);
  const [deletingTree, setDeletingTree] = useState<FamilyTreeSummary | null>(null);
  const [deletingTreeBusy, setDeletingTreeBusy] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [bannerSettingsOpen, setBannerSettingsOpen] = useState(false);
  const [accountNameDraft, setAccountNameDraft] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  useEffect(() => {
    completeGoogleRedirectSignIn().catch((err) => {
      setAuthError(parseGoogleAuthError(err));
    });
    const unsub = onAuthStateChanged(auth, (u) => {
      resetFirestoreStoreCache();
      setFbUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadBootstrap = useCallback(async (preferredTreeId?: number | null) => {
    setLoadingApp(true);
    setGlobalError(null);
    try {
      const data = await api.bootstrap();
      setUserProfile(data.user);
      setAccountNameDraft(data.user.name);
      setTrees(data.trees);
      setArisanGroups(data.arisanGroups);
      setRecentActivity(data.recentActivity);

      setActiveTreeId((prev) => {
        if (preferredTreeId && data.trees.some((t) => t.id === preferredTreeId)) {
          return preferredTreeId;
        }
        if (prev && data.trees.some((t) => t.id === prev)) return prev;
        return data.trees[0]?.id ?? null;
      });
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal memuat data aplikasi.');
    } finally {
      setLoadingApp(false);
    }
  }, []);

  const loadTreeDetail = useCallback(async (treeId: number) => {
    setLoadingTreeDetail(true);
    try {
      const detail = await api.getTreeDetail(treeId);
      setTreeDetail(detail);
      setSelectedMember((prev) =>
        prev ? (detail.members.find((m) => m.id === prev.id) ?? null) : null,
      );
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal memuat detail pohon keluarga.');
    } finally {
      setLoadingTreeDetail(false);
    }
  }, []);

  useEffect(() => {
    if (fbUser && !publicToken) {
      loadBootstrap();
    } else if (!fbUser) {
      resetFirestoreStoreCache();
      setUserProfile(null);
      setTrees([]);
      setTreeDetail(null);
      setActiveTreeId(null);
      setArisanGroups([]);
      setSelectedArisanId(null);
      setRecentActivity([]);
      setSelectedMember(null);
      setGlobalError(null);
    }
  }, [fbUser, loadBootstrap, publicToken]);

  useEffect(() => {
    if (fbUser && activeTreeId && !publicToken) {
      loadTreeDetail(activeTreeId);
    } else {
      setTreeDetail(null);
    }
  }, [activeTreeId, fbUser, loadTreeDetail, publicToken]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(parseGoogleAuthError(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignInRedirect = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setAuthError(parseGoogleAuthError(err));
      setSigningIn(false);
    }
  };

  const handleCreateTree = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTreeName.trim()) return;
    try {
      const res = await api.createTree({
        name: newTreeName,
        description: newTreeDesc,
        visibility: newTreeVis,
      });
      setCreateTreeOpen(false);
      setNewTreeName('');
      setNewTreeDesc('');
      setNewTreeVis('private');
      await loadBootstrap(res.tree.id);
      setSection((curr) => (curr === 'dashboard' ? 'tree' : curr));
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal membuat pohon keluarga.');
    }
  };

  const openEditTree = (tree: FamilyTreeSummary) => {
    setEditingTree(tree);
    setEditTreeName(tree.name);
    setEditTreeDesc(tree.description ?? '');
    setEditTreeVis(tree.visibility);
  };

  const handleSaveEditTree = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTree || !editTreeName.trim()) return;
    setSavingTreeEdit(true);
    setGlobalError(null);
    try {
      await api.updateTree(editingTree.id, {
        name: editTreeName.trim(),
        description: editTreeDesc.trim(),
        visibility: editTreeVis,
      });
      const targetId = editingTree.id;
      setEditingTree(null);
      await loadBootstrap(activeTreeId ?? targetId);
      if (activeTreeId === targetId) {
        await loadTreeDetail(targetId);
      }
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal memperbarui pohon silsilah.');
    } finally {
      setSavingTreeEdit(false);
    }
  };

  const handleConfirmDeleteTree = async () => {
    if (!deletingTree) return;
    setDeletingTreeBusy(true);
    setGlobalError(null);
    try {
      const deletedId = deletingTree.id;
      await api.archiveTree(deletedId);
      setDeletingTree(null);
      if (editingTree?.id === deletedId) {
        setEditingTree(null);
      }
      if (activeTreeId === deletedId) {
        setActiveTreeId(null);
        setTreeDetail(null);
        setSelectedMember(null);
        setSection('dashboard');
        await loadBootstrap(null);
      } else {
        await loadBootstrap(activeTreeId);
      }
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal menghapus pohon silsilah.');
    } finally {
      setDeletingTreeBusy(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    setGlobalError(null);
    try {
      const res = await api.seedDemoWorkspace();
      await loadBootstrap(res.treeId);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal memuat contoh keluarga.');
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    try {
      const res = await api.updateProfile(accountNameDraft);
      setUserProfile(res.user);
      setAccountOpen(false);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Gagal memperbarui akun.');
    } finally {
      setSavingAccount(false);
    }
  };

  // Public share link mode
  if (publicToken) {
    return (
      <PublicTreeView
        shareToken={publicToken}
        onExitPublic={() => {
          window.history.replaceState({}, '', '/');
          setPublicToken(null);
        }}
      />
    );
  }

  if (!authReady) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="relative min-h-screen flex items-center justify-center bg-[#f3f7fd] overflow-hidden">
          <AmbientGridBackdrop variant="light" className="fixed inset-0 h-full w-full" />
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={SPRING_FLUID}
            className="relative z-10 flex items-center gap-3 rounded-3xl bg-white/85 backdrop-blur-xl px-7 py-5 text-sm font-semibold text-[#143466] border border-blue-100/90 shadow-lg shadow-blue-900/5"
          >
            <RadarPulseBeacon color="sky" size="md" />
            <ScrambleText text="Memuat AkarKeluarga..." durationMs={520} />
          </motion.div>
        </div>
      </MotionConfig>
    );
  }

  if (!fbUser) {
    return (
      <MotionConfig reducedMotion="user">
        <LandingView
          onSignIn={handleSignIn}
          onSignInRedirect={handleSignInRedirect}
          signingIn={signingIn}
          authError={authError}
        />
      </MotionConfig>
    );
  }

  if (joinRequestParams && userProfile) {
    return (
      <AccessRequestView
        user={userProfile}
        targetOwnerUid={joinRequestParams.targetOwnerUid}
        familyTreeId={joinRequestParams.familyTreeId}
        treeName={joinRequestParams.treeName}
        onBackToApp={() => {
          const targetTreeId = joinRequestParams.familyTreeId;
          window.history.replaceState({}, '', '/');
          setJoinRequestParams(null);
          loadBootstrap(targetTreeId);
        }}
      />
    );
  }

  const activeTree = trees.find((t) => t.id === activeTreeId) ?? null;
  const pendingApprovalCount =
    (treeDetail?.collaborators.filter((c) => c.status === 'pending_approval').length ?? 0) +
    (treeDetail?.accessRequests?.filter((r) => r.status === 'pending_approval').length ?? 0);

  const sidebarItems: Array<{ id: AppSection; label: string; icon: typeof Home }> = [
    { id: 'dashboard', label: 'Beranda', icon: Home },
    { id: 'tree', label: 'Pohon Silsilah', icon: GitBranch },
    { id: 'members', label: 'Daftar Anggota', icon: Users },
    { id: 'relationships', label: 'Kelola Relasi', icon: Link2 },
    { id: 'arisan', label: 'Arisan Keluarga', icon: Wallet },
    { id: 'stories', label: 'Cerita & Galeri', icon: BookHeart },
    { id: 'access', label: 'Kelola Akses', icon: ShieldCheck },
    { id: 'data', label: 'Impor & Ekspor', icon: Download },
    { id: 'audit', label: 'Log Audit', icon: History },
  ];

  const refreshActiveTree = async () => {
    if (activeTreeId) {
      await Promise.all([loadTreeDetail(activeTreeId), loadBootstrap(activeTreeId)]);
    } else {
      await loadBootstrap();
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen bg-[#f3f7fd] text-[#0f2444] lg:flex">
        {/* Interactive Ambient Particle & Architectural Grid Backdrop */}
        <AmbientGridBackdrop
          variant="light"
          className="no-print fixed inset-0 z-0 h-full w-full"
        />

        {/* Elastic Top Loading Bar */}
        <TopLoadingBar active={loadingApp || loadingTreeDetail} />

        {/* Mobile PWA Offline Status Indicator */}
        <OfflineIndicator />

        {/* Desktop Left Sidebar with Glassmorphism & Liquid Morphing Nav */}
        <aside className="no-print relative z-20 hidden lg:flex lg:w-68 lg:shrink-0 lg:flex-col lg:justify-between border-r border-blue-100/90 bg-white/82 backdrop-blur-xl px-4 py-5 sticky top-0 h-screen">
          <div className="space-y-5 overflow-y-auto no-scrollbar">
            <div className="flex items-center justify-between px-2">
              <motion.button
                type="button"
                whileHover={{ x: 1.5 }}
                whileTap={{ scale: 0.97 }}
                transition={SPRING_SNAPPY}
                onClick={() => setSection('dashboard')}
                className="text-left cursor-pointer"
              >
                <span className="text-lg font-extrabold tracking-tight text-[#12305c]">
                  AkarKeluarga
                </span>
              </motion.button>
              <MagneticButton
                type="button"
                strength={5}
                onClick={() => setCreateTreeOpen(true)}
                title="Buat Pohon Keluarga Baru"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#edf4ff] text-[#1d5fd1] hover:bg-[#dce9ff] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </MagneticButton>
            </div>

            {/* Active Tree Switcher */}
            {trees.length > 0 && (
              <div className="px-1 space-y-2">
                <div className="flex items-center justify-between px-1">
                  <label className="block text-[11px] font-bold text-slate-400">
                    Pohon Aktif
                  </label>
                  {activeTree && (activeTree.role === 'owner' || activeTree.role === 'admin') && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditTree(activeTree)}
                        title="Edit Pohon Silsilah"
                        aria-label={`Edit pohon ${activeTree.name}`}
                        className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-[#edf4ff] hover:text-[#1d5fd1] transition-colors cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {activeTree.role === 'owner' && (
                        <button
                          type="button"
                          onClick={() => setDeletingTree(activeTree)}
                          title="Hapus Pohon Silsilah"
                          aria-label={`Hapus pohon ${activeTree.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
                <select
                  value={activeTreeId ?? ''}
                  onChange={(e) => setActiveTreeId(Number(e.target.value))}
                  className="h-10 w-full rounded-xl border border-blue-100 bg-[#f6f9ff]/90 px-3 text-xs font-bold text-[#0f2444] transition-colors focus:border-[#2563eb] focus:outline-none"
                >
                  {trees.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.role === 'owner' ? t.name : `${t.name} (${t.role.toUpperCase()})`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Liquid Morphing Nav Links */}
            <LayoutGroup id="desktop-sidebar-nav">
              <nav className="space-y-1">
                {sidebarItems.map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      onClick={() => setSection(item.id)}
                      className={`relative flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-bold transition-colors cursor-pointer ${
                        active
                          ? 'text-white'
                          : 'text-slate-600 hover:bg-[#edf4ff]/80 hover:text-[#143466]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="sidebar-active-pill"
                          transition={SPRING_SNAPPY}
                          className="absolute inset-0 -z-10 rounded-2xl bg-gradient-to-r from-[#112a52] to-[#1a4382] shadow-md shadow-blue-950/15"
                        />
                      )}
                      <Icon className={`h-4 w-4 transition-colors ${active ? 'text-[#7cc0ff]' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                      {item.id === 'access' && pendingApprovalCount > 0 && (
                        <span
                          className={`ml-auto inline-flex items-center gap-1.5 text-xs font-mono-num tabular-nums font-bold ${
                            active ? 'text-[#7cc0ff]' : 'text-amber-700'
                          }`}
                        >
                          <RadarPulseBeacon color="amber" size="sm" />
                          ({pendingApprovalCount})
                        </span>
                      )}
                    </motion.button>
                  );
                })}
              </nav>
            </LayoutGroup>
          </div>

        {/* Account Footer */}
        {userProfile && (
          <div className="border-t border-blue-100 pt-4 space-y-2">
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 hover:bg-[#f3f7fd] text-left cursor-pointer"
            >
              {userProfile.avatarUrl ? (
                <img
                  src={userProfile.avatarUrl}
                  alt={userProfile.name}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#163a72] text-xs font-extrabold text-white">
                  {getInitials(userProfile.name)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-extrabold text-[#0f2444]">{userProfile.name}</p>
                <p className="truncate text-[11px] text-slate-500">{userProfile.email}</p>
              </div>
            </button>
            <PWAInstallButton variant="sidebar" />
            <button
              type="button"
              onClick={() => logOut()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-100 py-2 text-xs font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar Akun
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Viewport */}
      <main className="relative z-10 flex-1 min-w-0 pb-24 lg:pb-10">
        <div className="mx-auto max-w-6xl lg:px-7 lg:py-6">
          {/* Sub-page Header Bar (Dynamic Glassmorphism + Scramble Title) */}
          {section !== 'dashboard' && (
            <DynamicGlassSurface
              tone="light"
              className="no-print sticky top-0 z-20 border-b border-blue-100/70 bg-[#f3f7fd]/80 px-4 py-3.5 lg:static lg:border-b-0 lg:bg-transparent lg:backdrop-blur-none lg:px-0 lg:pt-0 lg:pb-5"
            >
              <header className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <MagneticButton
                    type="button"
                    strength={5}
                    onClick={() => setSection('dashboard')}
                    aria-label="Kembali ke beranda"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/90 text-[#143466] border border-blue-100 shadow-xs hover:bg-[#edf4ff] cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </MagneticButton>
                  <div className="min-w-0">
                    <h1 className="truncate text-lg font-extrabold text-[#0f2444]">
                      <ScrambleText key={section} text={SECTION_TITLES[section]} durationMs={360} />
                    </h1>
                    {activeTree && section !== 'arisan' && (
                      <p className="truncate text-xs text-slate-500">
                        {activeTree.name} ·{' '}
                        <span className="font-mono-num tabular-nums">{activeTree.memberCount}</span>{' '}
                        anggota
                      </p>
                    )}
                  </div>
                </div>

                {trees.length > 1 && section !== 'arisan' && (
                  <select
                    value={activeTreeId ?? ''}
                    onChange={(e) => setActiveTreeId(Number(e.target.value))}
                    className="h-9 max-w-[160px] rounded-xl border border-blue-100 bg-white px-2.5 text-xs font-bold text-[#0f2444] lg:hidden"
                  >
                    {trees.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.role === 'owner' ? t.name : `${t.name} (${t.role.toUpperCase()})`}
                      </option>
                    ))}
                  </select>
                )}
              </header>
            </DynamicGlassSurface>
          )}

          <AnimatePresence>
            {globalError && (
              <motion.div
                initial={{ opacity: 0, y: -10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                transition={SPRING_SNAPPY}
                className="mx-4 mb-4 flex items-center justify-between gap-3 rounded-2xl bg-red-50/95 backdrop-blur-md border border-red-200 px-4 py-3 text-xs font-medium text-red-700 lg:mx-0"
              >
                <span>{globalError}</span>
                <button
                  type="button"
                  onClick={() => setGlobalError(null)}
                  className="cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Active Section Views with Liquid Spring Morph Transition */}
          <AnimatePresence mode="wait">
            <motion.div
              key={section}
              initial={{ opacity: 0, y: 12, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.99 }}
              transition={SPRING_FLUID}
            >
              {section === 'dashboard' && userProfile && (
            <DashboardHome
              user={userProfile}
              trees={trees}
              activeTree={activeTree}
              stories={treeDetail?.stories ?? []}
              canEditStories={Boolean(treeDetail && treeDetail.tree.role !== 'viewer')}
              arisanGroups={arisanGroups}
              recentActivity={recentActivity}
              privacyMaskLiving={privacyMaskLiving}
              onTogglePrivacyMask={() => setPrivacyMaskLiving((v) => !v)}
              onOpenNotifications={() => setNotifOpen(true)}
              onNavigate={(target) => setSection(target)}
              onSelectTree={(id) => setActiveTreeId(id)}
              onSelectArisan={(id) => setSelectedArisanId(id)}
              onToggleStoryHighlight={async (storyId, isHighlighted) => {
                if (!activeTreeId) return;
                await api.toggleStoryHighlight(activeTreeId, storyId, isHighlighted);
                await refreshActiveTree();
              }}
              onOpenCreateTree={() => setCreateTreeOpen(true)}
              onOpenBannerSettings={() => setBannerSettingsOpen(true)}
              onEditTree={openEditTree}
              onDeleteTree={(tree) => setDeletingTree(tree)}
              onSeedDemo={handleSeedDemo}
              seedingDemo={seedingDemo}
              pwaInstallSlot={<PWAInstallButton variant="hero" />}
            />
          )}

          {section !== 'dashboard' && (
            <div className="px-4 lg:px-0">
              {section === 'arisan' ? (
                <ArisanModule
                  groups={arisanGroups}
                  selectedGroupId={selectedArisanId}
                  onSelectGroup={setSelectedArisanId}
                  trees={trees}
                  activeTreeMembers={treeDetail?.members ?? []}
                  onRefreshBootstrap={() => loadBootstrap(activeTreeId)}
                />
              ) : !activeTree || !treeDetail ? (
                section === 'audit' ? (
                  <div className="rounded-3xl bg-white p-5 sm:p-6 border border-blue-100 shadow-xs space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-extrabold text-[#0f2444]">
                          Riwayat Aktivitas & Log Audit
                        </h2>
                        <p className="text-xs text-slate-500">
                          Catatan perubahan silsilah, galeri, dan arisan keluarga pada akun Anda.
                        </p>
                      </div>
                    </div>
                    {recentActivity.length === 0 ? (
                      <p className="rounded-2xl bg-[#f6f9ff] p-6 text-center text-xs text-slate-500">
                        Belum ada catatan aktivitas. Aktivitas akan muncul otomatis setelah Anda
                        membuat pohon keluarga atau kelompok arisan.
                      </p>
                    ) : (
                      <div className="divide-y divide-blue-50">
                        {recentActivity.map((log) => (
                          <div key={log.id} className="py-3 flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#0f2444]">{log.summary}</p>
                              <p className="text-xs text-slate-500">
                                {log.actorName} · {log.action}
                              </p>
                            </div>
                            <span className="shrink-0 text-[11px] font-mono-num text-slate-400">
                              {new Date(log.createdAt).toLocaleString('id-ID')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : loadingApp || (activeTree && loadingTreeDetail) ? (
                  <div className="rounded-3xl bg-white p-10 text-center border border-blue-100 space-y-2">
                    <p className="text-sm font-extrabold text-[#0f2444]">
                      {activeTree
                        ? `Memuat data ${activeTree.name}...`
                        : 'Memuat data AkarKeluarga...'}
                    </p>
                    <p className="text-xs text-slate-500">Mohon tunggu sebentar.</p>
                  </div>
                ) : activeTree ? (
                  <div className="rounded-3xl bg-white p-10 text-center border border-blue-100 space-y-3">
                    <p className="text-base font-extrabold text-[#0f2444]">
                      Gagal Memuat Detail {activeTree.name}
                    </p>
                    <button
                      type="button"
                      onClick={() => loadTreeDetail(activeTree.id)}
                      className="rounded-xl bg-[#1d5fd1] px-4 py-2.5 text-xs font-bold text-white cursor-pointer"
                    >
                      Muat Ulang Data
                    </button>
                  </div>
                ) : (
                  <SectionEmptyState
                    section={section}
                    onOpenCreateTree={() => setCreateTreeOpen(true)}
                    onSeedDemo={handleSeedDemo}
                    seedingDemo={seedingDemo}
                  />
                )
              ) : section === 'tree' ? (
                <FamilyTreeCanvas
                  treeName={treeDetail.tree.name}
                  role={treeDetail.tree.role}
                  members={treeDetail.members}
                  relationships={treeDetail.relationships}
                  privacyMaskLiving={privacyMaskLiving}
                  onSelectMember={(m) => {
                    setSelectedMember(m);
                    setSection('members');
                  }}
                  onOpenAddMember={() => setSection('members')}
                  onOpenAddRelationship={() => setSection('relationships')}
                  onSwitchToList={() => setSection('members')}
                  onQuickAddRelative={async (payload) => {
                    let targetMemberId = payload.existingMemberId;
                    if (payload.mode === 'new' && payload.newMember) {
                      const created = await api.createMember(treeDetail.tree.id, {
                        fullName: payload.newMember.fullName,
                        gender: payload.newMember.gender,
                        birthDate: payload.newMember.birthDate,
                        isLiving: payload.newMember.isLiving,
                        branchName: payload.newMember.branchName,
                        privacyLevel: 'family',
                        dataStatus: 'confirmed',
                      });
                      targetMemberId = created.member.id;
                    }
                    if (!targetMemberId) {
                      throw new Error('Anggota yang akan dihubungkan tidak ditemukan.');
                    }

                    if (payload.kind === 'parent') {
                      await api.createRelationship(treeDetail.tree.id, {
                        fromMemberId: targetMemberId,
                        toMemberId: payload.anchorMemberId,
                        relationshipType: 'parent_child',
                        subtype: payload.subtype || 'biological',
                      });
                      if (payload.alsoLinkMemberId) {
                        await api
                          .createRelationship(treeDetail.tree.id, {
                            fromMemberId: payload.alsoLinkMemberId,
                            toMemberId: targetMemberId,
                            relationshipType: 'partner',
                            subtype: 'married',
                          })
                          .catch(() => undefined);
                      }
                    } else if (payload.kind === 'partner') {
                      await api.createRelationship(treeDetail.tree.id, {
                        fromMemberId: payload.anchorMemberId,
                        toMemberId: targetMemberId,
                        relationshipType: 'partner',
                        subtype: payload.subtype || 'married',
                        startDate: payload.startDate || '',
                      });
                    } else {
                      await api.createRelationship(treeDetail.tree.id, {
                        fromMemberId: payload.anchorMemberId,
                        toMemberId: targetMemberId,
                        relationshipType: 'parent_child',
                        subtype: payload.subtype || 'biological',
                      });
                      if (payload.alsoLinkMemberId) {
                        await api
                          .createRelationship(treeDetail.tree.id, {
                            fromMemberId: payload.alsoLinkMemberId,
                            toMemberId: targetMemberId,
                            relationshipType: 'parent_child',
                            subtype: payload.subtype || 'biological',
                          })
                          .catch(() => undefined);
                      }
                    }

                    await refreshActiveTree();
                  }}
                  onEditTree={
                    treeDetail.tree.role === 'owner' || treeDetail.tree.role === 'admin'
                      ? () => openEditTree(treeDetail.tree)
                      : undefined
                  }
                  onDeleteTree={
                    treeDetail.tree.role === 'owner'
                      ? () => setDeletingTree(treeDetail.tree)
                      : undefined
                  }
                />
              ) : section === 'members' ? (
                <MembersDirectory
                  role={treeDetail.tree.role}
                  members={treeDetail.members}
                  relationships={treeDetail.relationships}
                  stories={treeDetail.stories}
                  privacyMaskLiving={privacyMaskLiving}
                  selectedMember={selectedMember}
                  onSelectMember={setSelectedMember}
                  onSaveMember={async (memberId, payload) => {
                    if (memberId) {
                      await api.updateMember(treeDetail.tree.id, memberId, payload);
                    } else {
                      await api.createMember(treeDetail.tree.id, payload);
                    }
                    await refreshActiveTree();
                  }}
                  onArchiveMember={async (memberId, archive) => {
                    await api.archiveMember(treeDetail.tree.id, memberId, archive);
                    await refreshActiveTree();
                  }}
                  onNavigateToRelationships={() => setSection('relationships')}
                />
              ) : section === 'relationships' ? (
                <RelationshipsManager
                  role={treeDetail.tree.role}
                  members={treeDetail.members}
                  relationships={treeDetail.relationships}
                  onCreateRelationship={async (payload) => {
                    await api.createRelationship(treeDetail.tree.id, payload);
                    await refreshActiveTree();
                  }}
                  onDeleteRelationship={async (relId) => {
                    await api.deleteRelationship(treeDetail.tree.id, relId);
                    await refreshActiveTree();
                  }}
                />
              ) : section === 'stories' ? (
                <StoriesGallery
                  role={treeDetail.tree.role}
                  members={treeDetail.members}
                  stories={treeDetail.stories}
                  onCreateStory={async (payload) => {
                    await api.createStory(treeDetail.tree.id, payload);
                    await refreshActiveTree();
                  }}
                  onToggleHighlight={async (storyId, isHighlighted) => {
                    await api.toggleStoryHighlight(treeDetail.tree.id, storyId, isHighlighted);
                    await refreshActiveTree();
                  }}
                  onDeleteStory={async (storyId) => {
                    await api.deleteStory(treeDetail.tree.id, storyId);
                    await refreshActiveTree();
                  }}
                />
              ) : (
                <AccessAndExportView
                  mode={section === 'data' ? 'data' : section === 'audit' ? 'audit' : 'access'}
                  currentUserUid={userProfile?.uid ?? fbUser.uid}
                  tree={treeDetail.tree}
                  members={treeDetail.members}
                  relationships={treeDetail.relationships}
                  collaborators={treeDetail.collaborators}
                  accessRequests={treeDetail.accessRequests ?? []}
                  auditLogs={treeDetail.auditLogs}
                  onUpdateTree={async (payload) => {
                    await api.updateTree(treeDetail.tree.id, payload);
                    await refreshActiveTree();
                  }}
                  onArchiveTree={async () => {
                    await api.archiveTree(treeDetail.tree.id);
                    setActiveTreeId(null);
                    setSection('dashboard');
                    await loadBootstrap();
                  }}
                  onInviteCollaborator={async (email, role, options) => {
                    await api.inviteCollaborator(treeDetail.tree.id, email, role, options);
                    await refreshActiveTree();
                  }}
                  onUpdateCollaborator={async (
                    collabId,
                    payload: {
                      role?: TreeRole;
                      revoke?: boolean;
                      action?: 'approve' | 'reject' | 'revoke' | 'restore';
                      reviewNote?: string;
                    },
                  ) => {
                    await api.updateCollaborator(treeDetail.tree.id, collabId, payload);
                    await refreshActiveTree();
                  }}
                  onReviewAccessRequest={async (requestId, payload) => {
                    await api.reviewAccessRequest(requestId, payload);
                    await refreshActiveTree();
                  }}
                  onImportCsvRows={async (rows) => {
                    await api.importMembersCsv(treeDetail.tree.id, rows);
                    await refreshActiveTree();
                  }}
                />
              )}
            </div>
          )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Mobile Curved Floating Bottom Navigation Bar with Dynamic Glassmorphism & Morphing Indicator */}
      <nav
        aria-label="Navigasi utama mobile"
        className="no-print fixed bottom-0 left-0 right-0 z-40 lg:hidden"
      >
        <LayoutGroup id="mobile-bottom-nav">
          <div className="relative mx-auto flex h-16 max-w-md items-center justify-around rounded-t-[28px] bg-white/88 px-3 shadow-[0_-8px_28px_rgba(15,36,68,0.12)] backdrop-blur-xl border-t border-blue-100/80">
            {[
              { id: 'dashboard' as const, label: 'Beranda', icon: Home, aria: 'Beranda' },
              { id: 'members' as const, label: 'Anggota', icon: Search, aria: 'Cari Anggota' },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = section === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={() => setSection(item.id)}
                  aria-label={item.aria}
                  className={`relative flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                    isActive ? 'text-[#0f2444]' : 'text-slate-400'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="mobile-nav-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute -top-1 h-1 w-6 rounded-full bg-[#1d5fd1]"
                    />
                  )}
                  <Icon className="h-5 w-5" />
                  <span className="text-[10px] font-bold">{item.label}</span>
                </motion.button>
              );
            })}

            {/* Iconic Center Elevated Floating Royal-Blue Magnetic Button */}
            <MagneticButton
              type="button"
              strength={6}
              glowColor="rgba(255,255,255,0.4)"
              onClick={() => setSection('tree')}
              aria-label="Buka Pohon Silsilah"
              className="relative -mt-9 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#4793f8] to-[#1d5fd1] text-white shadow-lg shadow-blue-600/40 ring-4 ring-[#f3f7fd] cursor-pointer"
            >
              <GitBranch className="h-6 w-6" />
            </MagneticButton>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setSection('arisan')}
              aria-label="Arisan Keluarga"
              className={`relative flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                section === 'arisan' ? 'text-[#0f2444]' : 'text-slate-400'
              }`}
            >
              {section === 'arisan' && (
                <motion.span
                  layoutId="mobile-nav-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute -top-1 h-1 w-6 rounded-full bg-[#1d5fd1]"
                />
              )}
              <Wallet className="h-5 w-5" />
              <span className="text-[10px] font-bold">Arisan</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setAccountOpen(true)}
              aria-label="Profil Akun"
              className={`relative flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                accountOpen ? 'text-[#0f2444]' : 'text-slate-400'
              }`}
            >
              <UserIcon className="h-5 w-5" />
              <span className="text-[10px] font-bold">Akun</span>
            </motion.button>
          </div>
        </LayoutGroup>
      </nav>

      {/* Create Family Tree Spring Modal */}
      <SpringModal open={createTreeOpen} onClose={() => setCreateTreeOpen(false)}>
        <form onSubmit={handleCreateTree} className="p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-blue-100 pb-3">
            <h2 className="text-base font-extrabold text-[#0f2444]">Buat Pohon Keluarga Baru</h2>
            <button
              type="button"
              onClick={() => setCreateTreeOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Nama Keluarga / Pohon *
            </label>
            <input
              required
              value={newTreeName}
              onChange={(e) => setNewTreeName(e.target.value)}
              placeholder="Contoh: Keluarga Besar Wijaya"
              className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Deskripsi</label>
            <textarea
              rows={3}
              value={newTreeDesc}
              onChange={(e) => setNewTreeDesc(e.target.value)}
              placeholder="Asal daerah, sejarah singkat, atau catatan keluarga..."
              className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Pengaturan Privasi Awal
            </label>
            <select
              value={newTreeVis}
              onChange={(e) => setNewTreeVis(e.target.value as TreeVisibility)}
              className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
            >
              <option value="private">Privat (Disarankan)</option>
              <option value="members">Hanya Anggota Pohon</option>
              <option value="public_limited">Publik Terbatas via Tautan</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateTreeOpen(false)}
              className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <MagneticButton
              type="submit"
              strength={4}
              className="rounded-xl bg-[#1d5fd1] px-5 py-2 text-xs font-bold text-white cursor-pointer"
            >
              Buat Pohon
            </MagneticButton>
          </div>
        </form>
      </SpringModal>

      {/* Edit Family Tree Spring Modal */}
      <SpringModal open={Boolean(editingTree)} onClose={() => setEditingTree(null)}>
        {editingTree && (
          <form onSubmit={handleSaveEditTree} className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-blue-100 pb-3">
              <div>
                <h2 className="text-base font-extrabold text-[#0f2444]">Edit Pohon Silsilah</h2>
                <p className="text-xs text-slate-500">
                  Ubah nama, deskripsi, atau pengaturan privasi pohon keluarga.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTree(null)}
                aria-label="Tutup edit pohon"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Nama Keluarga / Pohon *
              </label>
              <input
                required
                value={editTreeName}
                onChange={(e) => setEditTreeName(e.target.value)}
                placeholder="Contoh: Keluarga Besar Wijaya"
                className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Deskripsi</label>
              <textarea
                rows={3}
                value={editTreeDesc}
                onChange={(e) => setEditTreeDesc(e.target.value)}
                placeholder="Asal daerah, sejarah singkat, atau catatan keluarga..."
                className="w-full rounded-xl border border-blue-100 bg-[#f8fbff] p-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Pengaturan Privasi
              </label>
              <select
                value={editTreeVis}
                onChange={(e) => setEditTreeVis(e.target.value as TreeVisibility)}
                className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
              >
                <option value="private">Privat (Disarankan)</option>
                <option value="members">Hanya Anggota Pohon</option>
                <option value="public_limited">Publik Terbatas via Tautan</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-blue-50 pt-3">
              {editingTree.role === 'owner' ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = editingTree;
                    setEditingTree(null);
                    setDeletingTree(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus Pohon
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTree(null)}
                  className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <MagneticButton
                  type="submit"
                  strength={4}
                  disabled={savingTreeEdit}
                  className="rounded-xl bg-[#1d5fd1] px-5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {savingTreeEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </MagneticButton>
              </div>
            </div>
          </form>
        )}
      </SpringModal>

      {/* Delete Family Tree Confirmation Spring Modal */}
      <SpringModal
        open={Boolean(deletingTree)}
        onClose={() => {
          if (!deletingTreeBusy) setDeletingTree(null);
        }}
      >
        {deletingTree && (
          <div className="p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-rose-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#0f2444]">
                    Hapus Pohon Silsilah?
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tindakan ini akan menghapus pohon dari daftar aktif.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingTreeBusy}
                onClick={() => setDeletingTree(null)}
                aria-label="Tutup konfirmasi hapus"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-rose-50/70 border border-rose-100 p-4 space-y-1">
              <p className="text-sm font-extrabold text-rose-900">{deletingTree.name}</p>
              <p className="text-xs text-rose-700/90">
                {deletingTree.memberCount} anggota · {deletingTree.generationCount} generasi akan
                diarsipkan dan tidak lagi tampil bagi Anda maupun kolaborator.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingTreeBusy}
                onClick={() => setDeletingTree(null)}
                className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <MagneticButton
                type="button"
                strength={4}
                disabled={deletingTreeBusy}
                onClick={handleConfirmDeleteTree}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingTreeBusy ? 'Menghapus...' : 'Ya, Hapus Pohon'}
              </MagneticButton>
            </div>
          </div>
        )}
      </SpringModal>

      {/* Notifications / Recent Activity Spring Drawer */}
      <SpringDrawer open={notifOpen} onClose={() => setNotifOpen(false)}>
        <div className="flex items-center justify-between border-b border-blue-100 pb-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-extrabold text-[#0f2444]">Notifikasi & Aktivitas</h2>
            {recentActivity.length > 0 && <RadarPulseBeacon color="sky" size="sm" />}
          </div>
          <button
            type="button"
            onClick={() => setNotifOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {recentActivity.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            Belum ada aktivitas terbaru.
          </p>
        ) : (
          <div className="divide-y divide-blue-50">
            {recentActivity.map((act) => (
              <div key={act.id} className="py-3 text-xs space-y-0.5">
                <p className="font-bold text-[#0f2444]">{act.summary}</p>
                <p className="text-slate-500">
                  {act.actorName} · {new Date(act.createdAt).toLocaleString('id-ID')}
                </p>
              </div>
            ))}
          </div>
        )}
      </SpringDrawer>

      {/* Banner Configuration Spring Modal */}
      <SpringModal
        open={Boolean(bannerSettingsOpen && activeTree)}
        onClose={() => setBannerSettingsOpen(false)}
        maxWidthClass="max-w-lg"
      >
        {activeTree && (
          <div className="max-h-[88vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-blue-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#dce9ff] text-[#1d5fd1]">
                  <Megaphone className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-[#0f2444]">
                    Atur Banner Beranda
                  </h2>
                  <p className="text-xs text-slate-500">
                    Pengumuman, Hari Raya, Ucapan & Acara untuk {activeTree.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBannerSettingsOpen(false)}
                aria-label="Tutup pengaturan banner"
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <BannerSettingsForm
              compact
              treeName={activeTree.name}
              initialConfig={activeTree.bannerConfig}
              canEdit={activeTree.role === 'owner' || activeTree.role === 'admin'}
              onSave={async (bannerConfig) => {
                await api.updateTree(activeTree.id, { bannerConfig });
                await refreshActiveTree();
              }}
              onCancel={() => setBannerSettingsOpen(false)}
            />
          </div>
        )}
      </SpringModal>

      {/* Account & App Settings Spring Modal */}
      <SpringModal
        open={Boolean(accountOpen && userProfile)}
        onClose={() => setAccountOpen(false)}
      >
        {userProfile && (
          <div className="max-h-[88vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-blue-100 pb-3">
              <h2 className="text-base font-extrabold text-[#0f2444]">
                Pengaturan Akun & Aplikasi
              </h2>
              <button
                type="button"
                onClick={() => setAccountOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 rounded-2xl bg-[#f4f8ff] p-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#163a72] text-sm font-extrabold text-white">
                {getInitials(userProfile.name)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#0f2444]">{userProfile.name}</p>
                <p className="truncate text-xs text-slate-500">{userProfile.email}</p>
              </div>
            </div>

            <form onSubmit={handleSaveAccount} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Nama Tampilan Akun
                </label>
                <div className="flex items-center gap-2">
                  <input
                    required
                    value={accountNameDraft}
                    onChange={(e) => setAccountNameDraft(e.target.value)}
                    className="h-10 flex-1 rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
                  />
                  <MagneticButton
                    type="submit"
                    strength={4}
                    disabled={savingAccount}
                    className="h-10 rounded-xl bg-[#1d5fd1] px-4 text-xs font-bold text-white cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    {savingAccount ? 'Menyimpan...' : 'Simpan'}
                  </MagneticButton>
                </div>
              </div>
            </form>

            {/* Quick Banner Settings Entry (for Owner/Admin) */}
            {activeTree && (activeTree.role === 'owner' || activeTree.role === 'admin') && (
              <div className="rounded-2xl bg-[#f4f8ff] border border-blue-100 p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#0f2444]">Banner Beranda Keluarga</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Atur pengumuman, hari raya, ucapan, atau jadwal acara di beranda.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    setBannerSettingsOpen(true);
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1d5fd1] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#164bb0] cursor-pointer"
                >
                  <Megaphone className="h-3.5 w-3.5" />
                  Atur Banner
                </button>
              </div>
            )}

            {/* Mobile PWA Installation Section */}
            <PWAInstallButton variant="settings" showGuideFallback />

            <div className="flex items-center justify-between border-t border-blue-50 pt-3">
              <button
                type="button"
                onClick={() => {
                  setAccountOpen(false);
                  logOut();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                Keluar Akun
              </button>
              <button
                type="button"
                onClick={() => setAccountOpen(false)}
                className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </SpringModal>
      </div>
    </MotionConfig>
  );
}
