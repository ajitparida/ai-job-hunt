import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  FileText,
  MessageSquare,
  Search,
  Trash2,
} from 'lucide-react';
import type { JobOpportunity, JobStage, WorkspaceTab } from '../types';
import { formatShortDate, safeExternalUrl } from '../lib/utils';

interface OverviewViewProps {
  jobs: JobOpportunity[];
  onSelectJobForTab: (jobId: string, tab: WorkspaceTab) => void;
  onUpdateStage: (jobId: string, stage: JobStage) => void;
  onDeleteJob: (jobId: string) => void;
  onNavigate: (tab: WorkspaceTab) => void;
}

const STAGES: JobStage[] = [
  'Discovered',
  'Evaluated',
  'Drafting',
  'Ready to Submit',
  'Applied',
  'Interview',
  'Offer',
  'Archived',
];

const FILTER_OPTIONS: Array<{ label: string; value: 'All' | 'Active' | 'Ready' | 'Applied' | 'Interview' }> = [
  { label: 'All', value: 'All' },
  { label: 'Shortlist', value: 'Active' },
  { label: 'Ready', value: 'Ready' },
  { label: 'Applied', value: 'Applied' },
  { label: 'Interviews', value: 'Interview' },
];

export function OverviewView({
  jobs,
  onSelectJobForTab,
  onUpdateStage,
  onDeleteJob,
  onNavigate,
}: OverviewViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'All' | 'Active' | 'Ready' | 'Applied' | 'Interview'>('All');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const evaluated = jobs.filter((j) => j.evaluation);
    const strongFits = evaluated.filter((j) => (j.evaluation?.matchScore ?? 0) >= 75).length;
    const ready = jobs.filter((j) => j.stage === 'Ready to Submit').length;
    const applied = jobs.filter((j) => j.stage === 'Applied' || j.stage === 'Interview' || j.stage === 'Offer').length;
    const interviews = jobs.filter((j) => j.stage === 'Interview' || j.stage === 'Offer').length;
    return { total: jobs.length, strongFits, ready, applied, interviews };
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((job) => {
      if (stageFilter === 'Active' && !['Discovered', 'Evaluated', 'Drafting'].includes(job.stage)) {
        return false;
      }
      if (stageFilter === 'Ready' && job.stage !== 'Ready to Submit') {
        return false;
      }
      if (stageFilter === 'Applied' && job.stage !== 'Applied') {
        return false;
      }
      if (stageFilter === 'Interview' && !['Interview', 'Offer'].includes(job.stage)) {
        return false;
      }
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.company.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q) ||
        job.sourcePortal.toLowerCase().includes(q)
      );
    });
  }, [jobs, searchQuery, stageFilter]);

  function scoreColor(score: number): string {
    if (score >= 80) return 'text-emerald-700';
    if (score >= 65) return 'text-amber-700';
    return 'text-rose-700';
  }

  return (
    <div className="space-y-8">
      {/* Header & Metrics Strip */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Application Pipeline
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Track discovered openings, Gemini fit evaluations, tailored packets, and active interviews.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('discover')}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Discover Jobs
            </button>
            <button
              type="button"
              onClick={() => onNavigate('automation')}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Vercel Cron Setup
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="px-6 py-4">
            <div className="text-xs font-medium text-slate-500">Tracked Roles</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {metrics.total}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {metrics.strongFits} scored 75+ fit
            </div>
          </div>
          <div className="px-6 py-4">
            <div className="text-xs font-medium text-slate-500">Ready to Submit</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-indigo-700">
              {metrics.ready}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Human-approved packets
            </div>
          </div>
          <div className="px-6 py-4">
            <div className="text-xs font-medium text-slate-500">Submitted</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {metrics.applied}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Applications logged
            </div>
          </div>
          <div className="px-6 py-4">
            <div className="text-xs font-medium text-slate-500">Interviews & Offers</div>
            <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
              {metrics.interviews}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Active loop prep
            </div>
          </div>
        </div>
      </section>

      {/* Filter Bar & Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStageFilter(opt.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  stageFilter === opt.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by role, company, or portal..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        {filteredJobs.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-base font-medium text-slate-900">
              {jobs.length === 0 ? 'No job postings tracked yet' : 'No matching roles in this view'}
            </p>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {jobs.length === 0
                ? 'Run a Gemini web discovery scan or paste a job URL to evaluate fit and generate tailored LaTeX resumes.'
                : 'Adjust your stage filter or search term to see all tracked applications.'}
            </p>
            <button
              type="button"
              onClick={() => (jobs.length === 0 ? onNavigate('discover') : (setStageFilter('All'), setSearchQuery('')))}
              className="mt-5 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors cursor-pointer"
            >
              {jobs.length === 0 ? 'Discover First Role' : 'Reset Filters'}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 pl-6 pr-4">Role & Company</th>
                  <th className="py-3 px-4">Source / Location</th>
                  <th className="py-3 px-4 text-right">Fit Score</th>
                  <th className="py-3 px-4">Stage</th>
                  <th className="py-3 px-4 text-right">Added</th>
                  <th className="py-3 pl-4 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-sm">
                {filteredJobs.map((job) => {
                  const extUrl = safeExternalUrl(job.url);
                  return (
                    <tr key={job.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 pl-6 pr-4 align-middle">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectJobForTab(job.id, 'apply')}
                            className="font-medium text-slate-900 hover:text-indigo-600 text-left transition-colors cursor-pointer"
                          >
                            {job.title}
                          </button>
                          {extUrl && (
                            <a
                              href={extUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open original posting"
                              className="text-slate-400 hover:text-slate-700 shrink-0"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span className="font-medium text-slate-700">{job.company}</span>
                          {job.compensation && job.compensation !== 'Not listed' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{job.compensation}</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle text-xs text-slate-600">
                        <div>{job.location}</div>
                        <div className="text-slate-400 mt-0.5">
                          {job.workMode} · {job.sourcePortal}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle text-right">
                        {job.evaluation ? (
                          <div>
                            <span className={`font-mono font-semibold tabular-nums ${scoreColor(job.evaluation.matchScore)}`}>
                              {job.evaluation.matchScore}%
                            </span>
                            <div className="text-xs text-slate-500 mt-0.5 whitespace-nowrap">
                              {job.evaluation.verdict}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Not scored</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-middle">
                        <select
                          aria-label={`Stage for ${job.title} at ${job.company}`}
                          value={job.stage}
                          onChange={(e) => onUpdateStage(job.id, e.target.value as JobStage)}
                          className="text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-md px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
                        >
                          {STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        {job.applicationPacket?.humanApproved && (
                          <div className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Packet approved</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-middle text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                        {formatShortDate(job.discoveredAt)}
                      </td>

                      <td className="py-3.5 pl-4 pr-6 align-middle text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectJobForTab(job.id, 'apply')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Tailor
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectJobForTab(job.id, 'interview')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Prep
                          </button>
                          {pendingDeleteId === job.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteJob(job.id);
                                setPendingDeleteId(null);
                              }}
                              onMouseLeave={() => setPendingDeleteId(null)}
                              className="px-2.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(job.id)}
                              title="Remove role"
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
