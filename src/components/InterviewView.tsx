import { useState } from 'react';
import { ArrowUpRight, Loader2, RefreshCw } from 'lucide-react';
import type { CareerProfile, JobOpportunity } from '../types';
import { generateInterviewPrep } from '../lib/api';
import { formatDateTime, safeExternalUrl } from '../lib/utils';

interface InterviewViewProps {
  profile: CareerProfile;
  jobs: JobOpportunity[];
  selectedJobId: string | null;
  onSelectJob: (jobId: string) => void;
  onUpdateJob: (jobId: string, updater: (job: JobOpportunity) => JobOpportunity) => void;
  onNavigateToDiscover: () => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export function InterviewView({
  profile,
  jobs,
  selectedJobId,
  onSelectJob,
  onUpdateJob,
  onNavigateToDiscover,
  onNotify,
}: InterviewViewProps) {
  const activeJob = jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null;
  const [loading, setLoading] = useState(false);

  async function handleGeneratePrep() {
    if (!activeJob) return;
    setLoading(true);
    try {
      const { interviewPrep } = await generateInterviewPrep(profile, activeJob);
      onUpdateJob(activeJob.id, (j) => ({
        ...j,
        interviewPrep,
      }));
      onNotify(`Interview prep dossier generated for ${activeJob.company}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to generate interview prep.', 'error');
    } finally {
      setLoading(false);
    }
  }

  if (!activeJob) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center">
        <h2 className="text-base font-semibold text-slate-900">No tracked roles for Interview Prep</h2>
        <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
          Add or import a job opportunity to generate grounded company briefs, technical talking points, and STAR prompts.
        </p>
        <button
          type="button"
          onClick={onNavigateToDiscover}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors cursor-pointer"
        >
          Discover Jobs
        </button>
      </section>
    );
  }

  const dossier = activeJob.interviewPrep;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-900">Applications</h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">{jobs.length}</span>
        </div>
        <div className="divide-y divide-slate-200/80 max-h-[680px] overflow-y-auto">
          {jobs.map((job) => {
            const selected = job.id === activeJob.id;
            return (
              <button
                key={job.id}
                type="button"
                onClick={() => onSelectJob(job.id)}
                className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                  selected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-medium text-slate-900 leading-snug">{job.title}</div>
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                  <span className="truncate">{job.company}</span>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0">{job.interviewPrep ? 'Dossier ready' : job.stage}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      <div className="xl:col-span-9 space-y-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                Interview Prep — {activeJob.company}
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                {activeJob.title} · {activeJob.location}
                {dossier?.generatedAt && ` · Updated ${formatDateTime(dossier.generatedAt)}`}
              </p>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={handleGeneratePrep}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Researching Company...
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  {dossier ? 'Refresh Dossier' : 'Generate Interview Dossier'}
                </>
              )}
            </button>
          </div>

          {!dossier ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-900">
                Build a tailored briefing before your call
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Gemini researches {activeJob.company} with Google Search grounding and maps technical and STAR behavioral questions directly to your verified experience.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {/* Company Brief */}
              <div className="p-6 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900">Company & Role Briefing</h2>
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {dossier.companyBrief}
                </p>
                {dossier.researchSources.length > 0 && (
                  <div className="pt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    {dossier.researchSources.map((src) => {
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
                )}
              </div>

              {/* Technical Questions */}
              <div className="p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">Technical & Domain Questions</h2>
                <div className="divide-y divide-slate-200/80">
                  {dossier.technicalQuestions.map((tq, idx) => (
                    <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-2">
                      <h3 className="text-sm font-medium text-slate-900">
                        {String(idx + 1).padStart(2, '0')}. {tq.question}
                      </h3>
                      <p className="text-xs text-slate-500">{tq.whyAsked}</p>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                        {tq.talkingPoints.map((pt, pi) => (
                          <li key={pi}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>

              {/* Behavioral STAR Prompts */}
              <div className="p-6 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">Behavioral STAR Prompts</h2>
                <div className="divide-y divide-slate-200/80">
                  {dossier.behavioralPrompts.map((bp, idx) => (
                    <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="text-xs font-medium text-indigo-700">{bp.competency}</div>
                      <h3 className="text-sm font-medium text-slate-900">{bp.question}</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">{bp.starOutline}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Questions to Ask */}
              <div className="p-6 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900">Strategic Questions to Ask the Team</h2>
                <ul className="list-disc pl-4 space-y-1.5 text-sm text-slate-700">
                  {dossier.questionsToAsk.map((q, idx) => (
                    <li key={idx}>{q}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>

        {/* Persistent Interview Notes */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900">Personal Interview Notes</h2>
          <p className="text-xs text-slate-500">
            Log recruiter names, panel feedback, compensation bands, and follow-up actions for {activeJob.company}.
          </p>
          <textarea
            rows={4}
            value={activeJob.notes}
            onChange={(e) => {
              const notes = e.target.value;
              onUpdateJob(activeJob.id, (j) => ({ ...j, notes }));
            }}
            placeholder="Record call takeaways, interviewers, and next steps..."
            className="w-full p-3.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </section>
      </div>
    </div>
  );
}
