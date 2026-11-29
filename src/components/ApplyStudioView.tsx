import { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Loader2,
  Play,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { CareerProfile, JobOpportunity, JobStage } from '../types';
import { evaluateFit, runApplicationPipeline } from '../lib/api';
import { downloadTextFile, formatDateTime, safeExternalUrl, slugify } from '../lib/utils';

interface ApplyStudioViewProps {
  profile: CareerProfile;
  jobs: JobOpportunity[];
  selectedJobId: string | null;
  onSelectJob: (jobId: string) => void;
  onUpdateJob: (jobId: string, updater: (job: JobOpportunity) => JobOpportunity) => void;
  onNavigateToDiscover: () => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

type PacketTab = 'resume' | 'cover' | 'latex' | 'audit';

export function ApplyStudioView({
  profile,
  jobs,
  selectedJobId,
  onSelectJob,
  onUpdateJob,
  onNavigateToDiscover,
  onNotify,
}: ApplyStudioViewProps) {
  const activeJob = jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null;

  const [evaluating, setEvaluating] = useState(false);
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [pipelinePhase, setPipelinePhase] = useState<string>('');
  const [customInstructions, setCustomInstructions] = useState('');
  const [packetTab, setPacketTab] = useState<PacketTab>('resume');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function handleEvaluate() {
    if (!activeJob) return;
    setEvaluating(true);
    try {
      const { evaluation } = await evaluateFit(profile, activeJob);
      onUpdateJob(activeJob.id, (j) => ({
        ...j,
        evaluation,
        stage: j.stage === 'Discovered' ? 'Evaluated' : j.stage,
      }));
      onNotify(`Fit evaluation complete: ${evaluation.matchScore}% (${evaluation.verdict}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Fit evaluation failed.', 'error');
    } finally {
      setEvaluating(false);
    }
  }

  async function handleRunPipeline() {
    if (!activeJob) return;
    setRunningPipeline(true);
    setPipelinePhase('Running Drafting Agent, Company Research Reviewer, and ATS Revision Loop...');
    try {
      const { applicationPacket } = await runApplicationPipeline(profile, activeJob, customInstructions);
      onUpdateJob(activeJob.id, (j) => ({
        ...j,
        applicationPacket,
        stage: j.stage === 'Discovered' || j.stage === 'Evaluated' ? 'Drafting' : j.stage,
      }));
      setPacketTab('resume');
      onNotify(
        `Multi-agent packet compiled for ${activeJob.company}. ATS score: ${applicationPacket.reviewerReport.atsScore}%. Review before approving.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Multi-agent pipeline failed.', 'error');
    } finally {
      setRunningPipeline(false);
      setPipelinePhase('');
    }
  }

  function handleApproveAndMarkStage(targetStage: JobStage) {
    if (!activeJob || !activeJob.applicationPacket) return;
    onUpdateJob(activeJob.id, (j) => ({
      ...j,
      stage: targetStage,
      applicationPacket: j.applicationPacket
        ? { ...j.applicationPacket, humanApproved: true }
        : undefined,
    }));
    onNotify(
      targetStage === 'Applied'
        ? `Marked ${activeJob.company} as Applied.`
        : `Approved application packet and moved ${activeJob.company} to Ready to Submit.`
    );
  }

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('Unable to copy to clipboard.', 'error');
    }
  }

  if (!activeJob) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl px-6 py-16 text-center">
        <h2 className="text-base font-semibold text-slate-900">No job selected for Application Studio</h2>
        <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
          Discover or import a job posting first to run Gemini fit evaluation and the multi-agent resume pipeline.
        </p>
        <button
          type="button"
          onClick={onNavigateToDiscover}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors cursor-pointer"
        >
          Go to Job Discovery
        </button>
      </section>
    );
  }

  const extUrl = safeExternalUrl(activeJob.url);
  const packet = activeJob.applicationPacket;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Queue Selector */}
      <aside className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-900">Role Queue</h2>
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
                <div className="flex items-start justify-between gap-2">
                  <span className={`text-sm font-medium leading-snug ${selected ? 'text-indigo-950' : 'text-slate-900'}`}>
                    {job.title}
                  </span>
                  {job.evaluation && (
                    <span className="text-xs font-mono font-semibold tabular-nums text-slate-700 shrink-0">
                      {job.evaluation.matchScore}%
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5 truncate">
                  <span className="truncate">{job.company}</span>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0">{job.stage}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Studio Area */}
      <div className="xl:col-span-9 space-y-6">
        {/* Role Header + Pipeline Actions */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                  {activeJob.title}
                </h1>
                {extUrl && (
                  <a
                    href={extUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline whitespace-nowrap"
                  >
                    Original posting
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium text-slate-800">{activeJob.company}</span>
                <span aria-hidden="true">·</span>
                <span>{activeJob.location}</span>
                <span aria-hidden="true">·</span>
                <span>{activeJob.workMode}</span>
                <span aria-hidden="true">·</span>
                <span>{activeJob.sourcePortal}</span>
                {activeJob.compensation && activeJob.compensation !== 'Not listed' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-700">{activeJob.compensation}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={evaluating || runningPipeline}
                onClick={handleEvaluate}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {evaluating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Evaluating...
                  </>
                ) : activeJob.evaluation ? (
                  'Re-evaluate Fit'
                ) : (
                  '01. Evaluate Fit'
                )}
              </button>
              <button
                type="button"
                disabled={runningPipeline || evaluating}
                onClick={handleRunPipeline}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {runningPipeline ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Running 3 Agents...
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    {packet ? 'Regenerate Packet' : '02. Run Multi-Agent Pipeline'}
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="px-6 py-4 bg-slate-50/60 border-b border-slate-200">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Optional Tailoring Direction (projects to emphasize, tone, or specific angle)
            </label>
            <input
              type="text"
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="e.g. Emphasize distributed workflow engine reliability and direct design collaboration"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {pipelinePhase && (
            <div className="px-6 py-3.5 bg-indigo-50/60 border-b border-indigo-100 flex items-center gap-3 text-xs text-indigo-900">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600 shrink-0" />
              <span>{pipelinePhase}</span>
            </div>
          )}

          {/* Phase 1: Fit Evaluation Summary */}
          {activeJob.evaluation && (
            <div className="p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
                <div className="flex items-baseline gap-3">
                  <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {activeJob.evaluation.matchScore}%
                  </span>
                  <span
                    className={`text-sm font-semibold ${
                      activeJob.evaluation.verdict === 'Strong Apply'
                        ? 'text-emerald-700'
                        : activeJob.evaluation.verdict === 'Skip'
                        ? 'text-rose-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {activeJob.evaluation.verdict}
                  </span>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  Evaluated {formatDateTime(activeJob.evaluation.evaluatedAt)}
                </span>
              </div>

              <p className="text-sm text-slate-700 leading-relaxed">
                {activeJob.evaluation.summary}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200/80 text-sm">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2">Matched Skills</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {activeJob.evaluation.matchedSkills.length > 0
                      ? activeJob.evaluation.matchedSkills.join(' · ')
                      : 'None identified'}
                  </p>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2">Skill Gaps to Address</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {activeJob.evaluation.missingSkills.length > 0
                      ? activeJob.evaluation.missingSkills.join(' · ')
                      : 'No major gaps flagged'}
                  </p>
                </div>
              </div>

              {activeJob.evaluation.dealbreakerFlags.length > 0 && (
                <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Preference Flags: </span>
                    {activeJob.evaluation.dealbreakerFlags.join(' · ')}
                  </div>
                </div>
              )}

              {activeJob.evaluation.tailoringAngles.length > 0 && (
                <div className="pt-4 border-t border-slate-200/80">
                  <h3 className="text-xs font-semibold text-slate-900 mb-2">Recommended Tailoring Angles</h3>
                  <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                    {activeJob.evaluation.tailoringAngles.map((angle, i) => (
                      <li key={i}>{angle}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Phase 2: Compiled Multi-Agent Application Packet */}
        {packet ? (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {/* Packet Sub-Nav + Export Controls */}
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4 no-print">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'resume', label: 'Resume (PDF)' },
                    { id: 'cover', label: 'Cover Letter' },
                    { id: 'latex', label: 'LaTeX (.tex)' },
                    { id: 'audit', label: `Reviewer & ATS (${packet.reviewerReport.atsScore}%)` },
                  ] as Array<{ id: PacketTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPacketTab(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      packetTab === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `${slugify(profile.fullName)}-${slugify(activeJob.company)}-cv.tex`,
                      packet.latexSource,
                      'application/x-tex'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .tex
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPacketTab('resume');
                    setTimeout(() => window.print(), 80);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
              </div>
            </div>

            {/* Tab Content */}
            {packetTab === 'resume' && (
              <div className="p-8 sm:p-10 bg-white print-sheet max-w-4xl mx-auto">
                <header className="pb-4 border-b border-slate-900">
                  <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                    {profile.fullName}
                  </h2>
                  <p className="text-sm text-slate-700 mt-0.5">{profile.headline}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                    {profile.location && <span>{profile.location}</span>}
                    {profile.email && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{profile.email}</span>
                      </>
                    )}
                    {profile.phone && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{profile.phone}</span>
                      </>
                    )}
                    {profile.linkedinUrl && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{profile.linkedinUrl.replace(/^https?:\/\//, '')}</span>
                      </>
                    )}
                    {profile.githubUrl && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{profile.githubUrl.replace(/^https?:\/\//, '')}</span>
                      </>
                    )}
                  </div>
                </header>

                <div className="mt-5 space-y-5 text-sm text-slate-800">
                  <div>
                    <h3 className="text-xs font-bold tracking-wide text-slate-900 border-b border-slate-200 pb-1 mb-2">
                      Professional Summary
                    </h3>
                    <p className="leading-relaxed text-slate-700">{packet.tailoredResume.summary}</p>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold tracking-wide text-slate-900 border-b border-slate-200 pb-1 mb-2">
                      Core Skills
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      {packet.tailoredResume.coreSkills.join(' · ')}
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold tracking-wide text-slate-900 border-b border-slate-200 pb-1 mb-3">
                      Experience
                    </h3>
                    <div className="space-y-4">
                      {packet.tailoredResume.experience.map((exp, idx) => (
                        <div key={idx}>
                          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                            <div>
                              <span className="font-semibold text-slate-950">{exp.role}</span>
                              <span className="text-slate-500"> — {exp.company}</span>
                            </div>
                            <span className="text-xs font-mono tabular-nums text-slate-500">
                              {exp.dates} · {exp.location}
                            </span>
                          </div>
                          <ul className="mt-1.5 space-y-1 list-disc pl-4 text-xs leading-relaxed text-slate-700">
                            {exp.bullets.map((bullet, bi) => (
                              <li key={bi}>{bullet}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>

                  {packet.tailoredResume.projects.length > 0 && (
                    <div>
                      <h3 className="text-xs font-bold tracking-wide text-slate-900 border-b border-slate-200 pb-1 mb-2.5">
                        Selected Projects
                      </h3>
                      <div className="space-y-2 text-xs leading-relaxed text-slate-700">
                        {packet.tailoredResume.projects.map((proj, idx) => (
                          <div key={idx}>
                            <span className="font-semibold text-slate-950">{proj.name}</span>
                            <span className="text-slate-500"> ({proj.stack}) — </span>
                            <span>{proj.impact}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {packet.tailoredResume.education.length > 0 && (
                    <div>
                      <h3 className="text-xs font-bold tracking-wide text-slate-900 border-b border-slate-200 pb-1 mb-2">
                        Education
                      </h3>
                      <div className="space-y-1.5 text-xs text-slate-700">
                        {packet.tailoredResume.education.map((edu, idx) => (
                          <div key={idx} className="flex items-baseline justify-between gap-4">
                            <div>
                              <span className="font-semibold text-slate-950">{edu.institution}</span>
                              <span className="text-slate-600"> — {edu.degree}</span>
                            </div>
                            <span className="font-mono tabular-nums text-slate-500 shrink-0">{edu.year}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {packetTab === 'cover' && (
              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Tailored Cover Letter — {activeJob.company}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy('cover', packet.coverLetter)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedKey === 'cover' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'cover' ? 'Copied' : 'Copy Text'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadTextFile(
                          `${slugify(profile.fullName)}-${slugify(activeJob.company)}-cover-letter.txt`,
                          packet.coverLetter
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .txt
                    </button>
                  </div>
                </div>
                <textarea
                  rows={14}
                  value={packet.coverLetter}
                  onChange={(e) => {
                    const nextText = e.target.value;
                    onUpdateJob(activeJob.id, (j) =>
                      j.applicationPacket
                        ? { ...j, applicationPacket: { ...j.applicationPacket, coverLetter: nextText } }
                        : j
                    );
                  }}
                  className="w-full p-4 text-sm leading-relaxed text-slate-800 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            )}

            {packetTab === 'latex' && (
              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Compilable LaTeX Source</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Ready for pdflatex, xelatex, Overleaf, or local Tectonic builds.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('latex', packet.latexSource)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedKey === 'latex' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'latex' ? 'Copied' : 'Copy LaTeX'}
                  </button>
                </div>
                <pre className="p-4 bg-slate-950 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed max-h-[520px]">
                  <code>{packet.latexSource}</code>
                </pre>
              </div>
            )}

            {packetTab === 'audit' && (
              <div className="p-6 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-6 border-b border-slate-200">
                  <div>
                    <div className="text-xs font-medium text-slate-500">ATS Compatibility</div>
                    <div className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
                      {packet.reviewerReport.atsScore}%
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{packet.reviewerReport.atsNotes}</p>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1.5">Matched ATS Keywords</div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {packet.reviewerReport.atsKeywordsMatched.join(' · ') || 'None extracted'}
                    </p>
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1.5">Unmatched JD Terms</div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {packet.reviewerReport.atsKeywordsMissing.join(' · ') || 'All priority keywords covered'}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Reviewer Agent Company Research
                  </h3>
                  <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">
                    {packet.reviewerReport.companyResearchSummary}
                  </p>
                  {packet.reviewerReport.researchSources.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      {packet.reviewerReport.researchSources.map((src) => {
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

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5 border-t border-slate-200">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-2">
                      Critiques Raised on Initial Draft
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-4">
                      {packet.reviewerReport.critiques.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-2">
                      Revisions Applied in Final Packet
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {packet.reviewerReport.revisionsApplied.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {/* Human-in-the-Loop Verification Gate */}
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
              <div className="flex items-start gap-2.5">
                {packet.humanApproved ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                )}
                <div className="text-xs text-slate-700">
                  <span className="font-semibold text-slate-900">Human-in-the-Loop Gate: </span>
                  {packet.humanApproved
                    ? 'Verified and approved for submission.'
                    : 'Inspect every claim in the resume and cover letter before approving submission.'}
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleApproveAndMarkStage('Ready to Submit')}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Approve Packet
                </button>
                <button
                  type="button"
                  onClick={() => handleApproveAndMarkStage('Applied')}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Mark as Applied
                </button>
              </div>
            </div>
          </section>
        ) : (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 no-print">
            <h2 className="text-sm font-semibold text-slate-900">Job Description</h2>
            <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
              {activeJob.description}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
