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
  Plus,
  Search,
  ShieldCheck,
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
import { getInitials } from './utils/kinship.ts';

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
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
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
      <div className="min-h-screen flex items-center justify-center bg-[#f3f7fd]">
        <div className="rounded-3xl bg-white px-7 py-5 text-sm font-semibold text-[#143466] border border-blue-100 shadow-xs">
          Memuat AkarKeluarga...
        </div>
      </div>
    );
  }

  if (!fbUser) {
    return (
      <LandingView
        onSignIn={handleSignIn}
        onSignInRedirect={handleSignInRedirect}
        signingIn={signingIn}
        authError={authError}
      />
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
          window.history.replaceState({}, '', '/');
          setJoinRequestParams(null);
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
    <div className="min-h-screen bg-[#f3f7fd] text-[#0f2444] lg:flex">
      {/* Desktop Left Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-68 lg:shrink-0 lg:flex-col lg:justify-between border-r border-blue-100/90 bg-white px-4 py-5 sticky top-0 h-screen">
        <div className="space-y-5 overflow-y-auto no-scrollbar">
          <div className="flex items-center justify-between px-2">
            <button
              type="button"
              onClick={() => setSection('dashboard')}
              className="text-left cursor-pointer"
            >
              <span className="text-lg font-extrabold tracking-tight text-[#12305c]">
                AkarKeluarga
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCreateTreeOpen(true)}
              title="Buat Pohon Keluarga Baru"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#edf4ff] text-[#1d5fd1] hover:bg-[#dce9ff] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {/* Active Tree Switcher */}
          {trees.length > 0 && (
            <div className="px-1">
              <label className="block px-1 text-[11px] font-bold text-slate-400 mb-1">
                Pohon Aktif
              </label>
              <select
                value={activeTreeId ?? ''}
                onChange={(e) => setActiveTreeId(Number(e.target.value))}
                className="h-10 w-full rounded-xl border border-blue-100 bg-[#f6f9ff] px-3 text-xs font-bold text-[#0f2444]"
              >
                {trees.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Nav Links */}
          <nav className="space-y-1">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#14315e] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-[#edf4ff] hover:text-[#143466]'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-[#7cc0ff]' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                  {item.id === 'access' && pendingApprovalCount > 0 && (
                    <span
                      className={`ml-auto text-xs font-mono-num tabular-nums font-bold ${
                        active ? 'text-[#7cc0ff]' : 'text-amber-700'
                      }`}
                    >
                      ({pendingApprovalCount})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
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
      <main className="flex-1 min-w-0 pb-24 lg:pb-10">
        <div className="mx-auto max-w-6xl lg:px-7 lg:py-6">
          {/* Sub-page Header Bar (visible when not on dashboard) */}
          {section !== 'dashboard' && (
            <header className="no-print sticky top-0 z-20 flex items-center justify-between gap-3 bg-[#f3f7fd]/95 px-4 py-3.5 backdrop-blur-md lg:static lg:bg-transparent lg:px-0 lg:pt-0 lg:pb-5">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSection('dashboard')}
                  aria-label="Kembali ke beranda"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-[#143466] border border-blue-100 shadow-xs hover:bg-[#edf4ff] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate text-lg font-extrabold text-[#0f2444]">
                    {SECTION_TITLES[section]}
                  </h1>
                  {activeTree && section !== 'arisan' && (
                    <p className="truncate text-xs text-slate-500">
                      {activeTree.name} · {activeTree.memberCount} anggota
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
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
            </header>
          )}

          {globalError && (
            <div className="mx-4 mb-4 flex items-center justify-between gap-3 rounded-2xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700 lg:mx-0">
              <span>{globalError}</span>
              <button
                type="button"
                onClick={() => setGlobalError(null)}
                className="cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Active Section Views */}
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
              onSeedDemo={handleSeedDemo}
              seedingDemo={seedingDemo}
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
        </div>
      </main>

      {/* Mobile Curved Floating Bottom Navigation Bar matching Ui_mobile_design_42bddc3e.jpg */}
      <nav
        aria-label="Navigasi utama mobile"
        className="no-print fixed bottom-0 left-0 right-0 z-40 lg:hidden"
      >
        <div className="relative mx-auto flex h-16 max-w-md items-center justify-around rounded-t-[28px] bg-white/95 px-3 shadow-[0_-8px_28px_rgba(15,36,68,0.10)] backdrop-blur-md border-t border-blue-100/80">
          <button
            type="button"
            onClick={() => setSection('dashboard')}
            aria-label="Beranda"
            className={`flex min-h-[44px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer ${
              section === 'dashboard' ? 'text-[#0f2444]' : 'text-slate-400'
            }`}
          >
            <Home className="h-5 w-5" />
            <span className="text-[10px] font-bold">Beranda</span>
          </button>

          <button
            type="button"
            onClick={() => setSection('members')}
            aria-label="Cari Anggota"
            className={`flex min-h-[44px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer ${
              section === 'members' ? 'text-[#0f2444]' : 'text-slate-400'
            }`}
          >
            <Search className="h-5 w-5" />
            <span className="text-[10px] font-bold">Anggota</span>
          </button>

          {/* Iconic Center Elevated Floating Royal-Blue Button (Opens Pohon Silsilah) */}
          <button
            type="button"
            onClick={() => setSection('tree')}
            aria-label="Buka Pohon Silsilah"
            className="relative -mt-9 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#4793f8] to-[#1d5fd1] text-white shadow-lg shadow-blue-600/40 ring-4 ring-[#f3f7fd] active:scale-95 transition-transform cursor-pointer"
          >
            <GitBranch className="h-6 w-6" />
          </button>

          <button
            type="button"
            onClick={() => setSection('arisan')}
            aria-label="Arisan Keluarga"
            className={`flex min-h-[44px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer ${
              section === 'arisan' ? 'text-[#0f2444]' : 'text-slate-400'
            }`}
          >
            <Wallet className="h-5 w-5" />
            <span className="text-[10px] font-bold">Arisan</span>
          </button>

          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            aria-label="Profil Akun"
            className={`flex min-h-[44px] min-w-[48px] flex-col items-center justify-center gap-0.5 cursor-pointer ${
              accountOpen ? 'text-[#0f2444]' : 'text-slate-400'
            }`}
          >
            <UserIcon className="h-5 w-5" />
            <span className="text-[10px] font-bold">Akun</span>
          </button>
        </div>
      </nav>

      {/* Create Family Tree Modal */}
      {createTreeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1933]/50 p-4 backdrop-blur-xs"
          onClick={() => setCreateTreeOpen(false)}
        >
          <form
            onSubmit={handleCreateTree}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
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
              <button
                type="submit"
                className="rounded-xl bg-[#1d5fd1] px-5 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Buat Pohon
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Notifications / Recent Activity Drawer */}
      {notifOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-[#0a1933]/45 backdrop-blur-xs sm:items-stretch"
          onClick={() => setNotifOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-l-3xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-blue-100 pb-3">
              <h2 className="text-base font-extrabold text-[#0f2444]">Notifikasi & Aktivitas</h2>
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
          </div>
        </div>
      )}

      {/* Account Settings Modal (FR-AUTH-05 + Sign Out) */}
      {accountOpen && userProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1933]/50 p-4 backdrop-blur-xs"
          onClick={() => setAccountOpen(false)}
        >
          <form
            onSubmit={handleSaveAccount}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-blue-100 pb-3">
              <h2 className="text-base font-extrabold text-[#0f2444]">Pengaturan Akun</h2>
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

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Nama Tampilan Akun
              </label>
              <input
                required
                value={accountNameDraft}
                onChange={(e) => setAccountNameDraft(e.target.value)}
                className="h-10 w-full rounded-xl border border-blue-100 bg-[#f8fbff] px-3 text-sm"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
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
                type="submit"
                disabled={savingAccount}
                className="rounded-xl bg-[#1d5fd1] px-5 py-2.5 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {savingAccount ? 'Menyimpan...' : 'Simpan Nama'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
