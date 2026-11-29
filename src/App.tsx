import { useEffect, useState } from 'react';
import {
  Briefcase,
  CalendarClock,
  FileCheck2,
  Loader2,
  Menu,
  MessageSquareText,
  Play,
  Radar,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  CareerProfile,
  DailyAutomationConfig,
  JobOpportunity,
  JobStage,
  WorkspaceTab,
} from './types';
import {
  loadAutomation,
  loadJobs,
  loadProfile,
  saveAutomation,
  saveJobs,
  saveProfile,
} from './lib/storage';
import { runDailyAutomationNow } from './lib/api';
import { createId } from './lib/utils';
import { OverviewView } from './components/OverviewView';
import { DiscoverView } from './components/DiscoverView';
import { ApplyStudioView } from './components/ApplyStudioView';
import { InterviewView } from './components/InterviewView';
import { ProfileView } from './components/ProfileView';
import { AutomationView } from './components/AutomationView';

interface NavItem {
  id: WorkspaceTab;
  label: string;
  command: string;
  icon: typeof Briefcase;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Pipeline', command: 'tracker', icon: Briefcase },
  { id: 'discover', label: 'Job Discovery', command: '/scrape', icon: Radar },
  { id: 'apply', label: 'Apply Studio', command: '/apply', icon: FileCheck2 },
  { id: 'interview', label: 'Interview Prep', command: '/interview', icon: MessageSquareText },
  { id: 'profile', label: 'Career Profile', command: '/setup', icon: UserCheck },
  { id: 'automation', label: 'Vercel & Cron', command: 'deploy', icon: CalendarClock },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [profile, setProfile] = useState<CareerProfile>(() => loadProfile());
  const [jobs, setJobs] = useState<JobOpportunity[]>(() => loadJobs());
  const [automation, setAutomation] = useState<DailyAutomationConfig>(() => loadAutomation());
  const [selectedJobId, setSelectedJobId] = useState<string | null>(() => loadJobs()[0]?.id ?? null);

  const [runningBatch, setRunningBatch] = useState(false);
  const [toast, setToast] = useState<{ id: number; message: string; tone: 'info' | 'error' } | null>(null);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  useEffect(() => {
    saveJobs(jobs);
  }, [jobs]);

  useEffect(() => {
    saveAutomation(automation);
  }, [automation]);

  function notify(message: string, tone: 'info' | 'error' = 'info') {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 5500);
  }

  function handleAddJob(newJob: JobOpportunity, openInApply = false) {
    setJobs((prev) => [newJob, ...prev]);
    setSelectedJobId(newJob.id);
    if (openInApply) {
      setActiveTab('apply');
    }
  }

  function handleUpdateJob(jobId: string, updater: (job: JobOpportunity) => JobOpportunity) {
    setJobs((prev) => prev.map((j) => (j.id === jobId ? updater(j) : j)));
  }

  function handleUpdateStage(jobId: string, stage: JobStage) {
    handleUpdateJob(jobId, (j) => ({ ...j, stage }));
  }

  function handleDeleteJob(jobId: string) {
    setJobs((prev) => {
      const next = prev.filter((j) => j.id !== jobId);
      if (selectedJobId === jobId) {
        setSelectedJobId(next[0]?.id ?? null);
      }
      return next;
    });
    notify('Removed job from pipeline.');
  }

  function handleSelectJobForTab(jobId: string, tab: WorkspaceTab) {
    setSelectedJobId(jobId);
    setActiveTab(tab);
  }

  async function handleRunDailyBatch() {
    if (runningBatch) return;
    setRunningBatch(true);
    try {
      const result = await runDailyAutomationNow({
        profile,
        maxDailyJobs: automation.maxDailyJobs,
        autoEvaluate: automation.autoEvaluate,
        minScoreThreshold: automation.minScoreThreshold,
      });

      const existingKeys = new Set(
        jobs.map((j) => `${j.company.toLowerCase()}::${j.title.toLowerCase()}`)
      );

      const newItems: JobOpportunity[] = [];
      for (const item of result.results) {
        const key = `${item.company.toLowerCase()}::${item.title.toLowerCase()}`;
        if (existingKeys.has(key)) continue;
        existingKeys.add(key);
        newItems.push({
          id: createId('job'),
          title: item.title,
          company: item.company,
          location: item.location,
          workMode: item.workMode,
          compensation: item.compensation,
          url: item.url,
          sourcePortal: item.sourcePortal,
          description: item.description,
          discoveredAt: result.ranAt,
          stage: item.evaluation ? 'Evaluated' : 'Discovered',
          evaluation: item.evaluation,
          notes: item.meetsThreshold
            ? `Added by daily Gemini batch (${result.query}).`
            : `Below score threshold (${automation.minScoreThreshold}%), added for manual review.`,
        });
      }

      if (newItems.length > 0) {
        setJobs((prev) => [...newItems, ...prev]);
        setSelectedJobId(newItems[0].id);
      }

      const qualifying = newItems.filter(
        (j) => (j.evaluation?.matchScore ?? 100) >= automation.minScoreThreshold
      ).length;

      const summary = `Found ${result.results.length} roles · Added ${newItems.length} new (${qualifying} >= ${automation.minScoreThreshold}% fit)`;
      setAutomation((prev) => ({
        ...prev,
        lastRunAt: result.ranAt,
        lastRunSummary: summary,
      }));
      notify(summary);
      if (newItems.length > 0 && activeTab !== 'automation') {
        setActiveTab('overview');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Daily batch run failed.', 'error');
    } finally {
      setRunningBatch(false);
    }
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 no-print">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap cursor-pointer"
          >
            Cadence
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="text-[11px] font-mono text-slate-400 shrink-0">
                  {item.command}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="text-xs font-semibold text-slate-900 truncate">{profile.fullName}</div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {profile.preferences.targetRoles[0] || profile.headline}
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-64 bg-white border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-lg font-bold tracking-tight text-slate-950">Cadence</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">{item.command}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-8 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 whitespace-nowrap hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeNav.label}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={runningBatch}
            onClick={handleRunDailyBatch}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {runningBatch ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Running Batch...
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Run Daily Batch
              </>
            )}
          </button>
        </header>

        {/* Non-blocking Toast Banner */}
        {toast && (
          <div className="px-4 sm:px-8 pt-4 no-print">
            <div
              role="status"
              className={`px-4 py-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-4 ${
                toast.tone === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="Dismiss message"
                className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              jobs={jobs}
              onSelectJobForTab={handleSelectJobForTab}
              onUpdateStage={handleUpdateStage}
              onDeleteJob={handleDeleteJob}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'discover' && (
            <DiscoverView
              profile={profile}
              existingJobs={jobs}
              onAddJob={handleAddJob}
              onNotify={notify}
            />
          )}

          {activeTab === 'apply' && (
            <ApplyStudioView
              profile={profile}
              jobs={jobs}
              selectedJobId={selectedJobId}
              onSelectJob={setSelectedJobId}
              onUpdateJob={handleUpdateJob}
              onNavigateToDiscover={() => setActiveTab('discover')}
              onNotify={notify}
            />
          )}

          {activeTab === 'interview' && (
            <InterviewView
              profile={profile}
              jobs={jobs}
              selectedJobId={selectedJobId}
              onSelectJob={setSelectedJobId}
              onUpdateJob={handleUpdateJob}
              onNavigateToDiscover={() => setActiveTab('discover')}
              onNotify={notify}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              profile={profile}
              jobs={jobs}
              automation={automation}
              onChangeProfile={setProfile}
              onImportVault={(vault) => {
                setProfile(vault.profile);
                if (Array.isArray(vault.jobs)) {
                  setJobs(vault.jobs);
                  setSelectedJobId(vault.jobs[0]?.id ?? null);
                }
                if (vault.automation) {
                  setAutomation(vault.automation);
                }
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'automation' && (
            <AutomationView
              profile={profile}
              config={automation}
              runningBatch={runningBatch}
              onChangeConfig={setAutomation}
              onRunBatchNow={handleRunDailyBatch}
              onNotify={notify}
            />
          )}
        </main>
      </div>
    </div>
  );
}
