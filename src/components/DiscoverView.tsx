import { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Globe,
  Link2,
  Loader2,
  Plus,
  Search,
} from 'lucide-react';
import type { CareerProfile, JobOpportunity, ResearchSource } from '../types';
import { discoverJobs, evaluateFit, ingestJob, type DiscoveredJobRaw } from '../lib/api';
import { createId, safeExternalUrl } from '../lib/utils';

interface DiscoverViewProps {
  profile: CareerProfile;
  existingJobs: JobOpportunity[];
  onAddJob: (job: JobOpportunity, openInApply?: boolean) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

const PORTAL_PRESETS = [
  'Greenhouse',
  'Ashby',
  'Lever',
  'YC Work at a Startup',
  'Wellfound',
  'LinkedIn',
  'Built In',
];

export function DiscoverView({
  profile,
  existingJobs,
  onAddJob,
  onNotify,
}: DiscoverViewProps) {
  const [mode, setMode] = useState<'search' | 'ingest'>('search');

  // Search state
  const [query, setQuery] = useState(profile.preferences.targetRoles[0] || profile.headline || 'Senior Full-Stack Engineer');
  const [location, setLocation] = useState(profile.preferences.locations[0] || 'Remote');
  const [workMode, setWorkMode] = useState<string>(profile.preferences.workMode || 'Remote');
  const [selectedPortals, setSelectedPortals] = useState<string[]>(
    profile.preferences.targetPortals.length > 0 ? profile.preferences.targetPortals : ['Greenhouse', 'Ashby', 'Lever']
  );
  const [limit, setLimit] = useState(5);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<DiscoveredJobRaw[]>([]);
  const [sources, setSources] = useState<ResearchSource[]>([]);
  const [evaluatingIndex, setEvaluatingIndex] = useState<number | null>(null);
  const [addedKeys, setAddedKeys] = useState<Record<string, boolean>>({});

  // Manual ingest state
  const [jobUrl, setJobUrl] = useState('');
  const [rawDescription, setRawDescription] = useState('');
  const [ingesting, setIngesting] = useState(false);

  function togglePortal(portal: string) {
    setSelectedPortals((prev) =>
      prev.includes(portal) ? prev.filter((p) => p !== portal) : [...prev, portal]
    );
  }

  function isAlreadyTracked(job: DiscoveredJobRaw): boolean {
    const key = `${job.company.toLowerCase()}::${job.title.toLowerCase()}`;
    if (addedKeys[key]) return true;
    return existingJobs.some(
      (existing) =>
        existing.company.toLowerCase() === job.company.toLowerCase() &&
        existing.title.toLowerCase() === job.title.toLowerCase()
    );
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const data = await discoverJobs({
        query: query.trim(),
        location: location.trim(),
        workMode,
        portals: selectedPortals,
        limit,
      });
      setResults(data.jobs);
      setSources(data.sources);
      if (data.jobs.length === 0) {
        onNotify('No active listings returned for this query. Try broader keywords or fewer portal filters.');
      } else {
        onNotify(`Discovered ${data.jobs.length} live job postings via Gemini Google Search grounding.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Job discovery failed.', 'error');
    } finally {
      setSearching(false);
    }
  }

  function handleAddDiscovered(raw: DiscoveredJobRaw) {
    const key = `${raw.company.toLowerCase()}::${raw.title.toLowerCase()}`;
    const newJob: JobOpportunity = {
      id: createId('job'),
      ...raw,
      discoveredAt: new Date().toISOString(),
      stage: 'Discovered',
      notes: '',
    };
    onAddJob(newJob, false);
    setAddedKeys((prev) => ({ ...prev, [key]: true }));
    onNotify(`Added "${raw.title}" at ${raw.company} to pipeline.`);
  }

  async function handleAddAndEvaluate(raw: DiscoveredJobRaw, idx: number) {
    setEvaluatingIndex(idx);
    try {
      const { evaluation } = await evaluateFit(profile, raw);
      const key = `${raw.company.toLowerCase()}::${raw.title.toLowerCase()}`;
      const newJob: JobOpportunity = {
        id: createId('job'),
        ...raw,
        discoveredAt: new Date().toISOString(),
        stage: 'Evaluated',
        evaluation,
        notes: '',
      };
      setAddedKeys((prev) => ({ ...prev, [key]: true }));
      onAddJob(newJob, true);
      onNotify(`Evaluated at ${evaluation.matchScore}% (${evaluation.verdict}) and opened in Application Studio.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Evaluation failed.', 'error');
    } finally {
      setEvaluatingIndex(null);
    }
  }

  async function handleManualIngest(e: React.FormEvent) {
    e.preventDefault();
    if (!jobUrl.trim() && !rawDescription.trim()) {
      onNotify('Enter a public job posting URL or paste the job description.', 'error');
      return;
    }
    setIngesting(true);
    try {
      const { job } = await ingestJob({
        url: jobUrl.trim() || undefined,
        rawText: rawDescription.trim() || undefined,
      });
      const newJob: JobOpportunity = {
        id: createId('job'),
        ...job,
        discoveredAt: new Date().toISOString(),
        stage: 'Discovered',
        notes: '',
      };
      onAddJob(newJob, true);
      setJobUrl('');
      setRawDescription('');
      onNotify(`Imported "${job.title}" at ${job.company} and opened in Application Studio.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to parse job posting.', 'error');
    } finally {
      setIngesting(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Job Discovery & Ingestion
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Discover live openings with Gemini Search grounding or import any job posting URL directly.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setMode('search')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'search' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Search Job Boards
            </button>
            <button
              type="button"
              onClick={() => setMode('ingest')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'ingest' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Import URL or Text
            </button>
          </div>
        </div>

        {mode === 'search' ? (
          <form onSubmit={handleSearch} className="p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Target Role & Keywords
                </label>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g. Senior Full-Stack Engineer TypeScript"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Location
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Remote, New York, London..."
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Work Mode
                </label>
                <select
                  value={workMode}
                  onChange={(e) => setWorkMode(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  <option value="Any">Any</option>
                  <option value="Remote">Remote</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="On-site">On-site</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Max Listings
                </label>
                <select
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  {[3, 5, 8].map((n) => (
                    <option key={n} value={n}>
                      {n} roles
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-slate-500 mr-1.5">Portals:</span>
                {PORTAL_PRESETS.map((portal) => {
                  const active = selectedPortals.includes(portal);
                  return (
                    <button
                      key={portal}
                      type="button"
                      onClick={() => togglePortal(portal)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {portal}
                    </button>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={searching}
                className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {searching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Searching Web...
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    Search Live Openings
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleManualIngest} className="p-6 space-y-5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Public Job Posting URL (optional if pasting text below)
              </label>
              <div className="relative">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={jobUrl}
                  onChange={(e) => setJobUrl(e.target.value)}
                  placeholder="https://boards.greenhouse.io/company/jobs/123456"
                  className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Uses Gemini URL Context with server-side host validation to extract posting details cleanly.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Job Description Text (optional fallback for login-gated boards)
              </label>
              <textarea
                rows={7}
                value={rawDescription}
                onChange={(e) => setRawDescription(e.target.value)}
                placeholder="Paste the full job title, company, responsibilities, and requirements..."
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={ingesting}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {ingesting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Parsing Job...
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    Parse & Open in Studio
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Search Results */}
      {mode === 'search' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Discovered Openings
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {results.length} results
            </span>
          </div>

          {searching ? (
            <div className="divide-y divide-slate-200/80">
              {[0, 1, 2].map((i) => (
                <div key={i} className="p-6 animate-pulse space-y-2.5">
                  <div className="h-4 w-64 bg-slate-200 rounded" />
                  <div className="h-3 w-48 bg-slate-100 rounded" />
                  <div className="h-3 w-full max-w-2xl bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Globe className="w-7 h-7 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-900 mt-3">
                Ready to scan live job boards with Gemini
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Click "Search Live Openings" above to query active job listings via Google Search grounding and shortlist matches directly into your tracker.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/80">
              {results.map((job, idx) => {
                const tracked = isAlreadyTracked(job);
                const extUrl = safeExternalUrl(job.url);
                const isEvaluating = evaluatingIndex === idx;
                return (
                  <div key={`${job.company}-${job.title}-${idx}`} className="p-6 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
                    <div className="space-y-2 max-w-3xl">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-semibold text-slate-900">
                          {job.title}
                        </h3>
                        {extUrl && (
                          <a
                            href={extUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline whitespace-nowrap"
                          >
                            View posting
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="font-medium text-slate-800">{job.company}</span>
                        <span aria-hidden="true">·</span>
                        <span>{job.location}</span>
                        <span aria-hidden="true">·</span>
                        <span>{job.workMode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{job.sourcePortal}</span>
                        {job.compensation && job.compensation !== 'Not listed' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-slate-700">{job.compensation}</span>
                          </>
                        )}
                      </div>

                      <p className="text-sm text-slate-600 leading-relaxed">
                        {job.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {tracked ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 px-3 py-2">
                          <Check className="w-4 h-4" />
                          In Pipeline
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleAddDiscovered(job)}
                            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Add to Pipeline
                          </button>
                          <button
                            type="button"
                            disabled={evaluatingIndex !== null}
                            onClick={() => handleAddAndEvaluate(job, idx)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {isEvaluating ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Scoring...
                              </>
                            ) : (
                              'Add & Evaluate Fit'
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {sources.length > 0 && (
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200">
              <div className="text-xs font-medium text-slate-500 mb-2">
                Grounded Search Sources
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                {sources.map((src) => {
                  const href = safeExternalUrl(src.uri);
                  if (!href) return null;
                  return (
                    <a
                      key={src.uri}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 hover:underline inline-flex items-center gap-1 max-w-xs truncate"
                    >
                      <span className="truncate">{src.title}</span>
                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
