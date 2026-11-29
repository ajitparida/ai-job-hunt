import { useRef, useState } from 'react';
import { Download, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import type { CareerProfile, DailyAutomationConfig, JobOpportunity, WorkMode } from '../types';
import { parseResumeProfile } from '../lib/api';
import { createId, downloadTextFile } from '../lib/utils';

interface ProfileViewProps {
  profile: CareerProfile;
  jobs: JobOpportunity[];
  automation: DailyAutomationConfig;
  onChangeProfile: (next: CareerProfile) => void;
  onImportVault: (vault: {
    profile: CareerProfile;
    jobs?: JobOpportunity[];
    automation?: DailyAutomationConfig;
  }) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export function ProfileView({
  profile,
  jobs,
  automation,
  onChangeProfile,
  onImportVault,
  onNotify,
}: ProfileViewProps) {
  const [rawResumeText, setRawResumeText] = useState('');
  const [parsing, setParsing] = useState(false);
  const resumeFileInputRef = useRef<HTMLInputElement>(null);
  const vaultFileInputRef = useRef<HTMLInputElement>(null);

  function mergeParsedProfile(parsed: Partial<CareerProfile> & { suggestedTargetRoles?: string[] }) {
    const nextExp = Array.isArray(parsed.experience)
      ? parsed.experience.map((e) => ({
          id: createId('exp'),
          company: e.company || '',
          role: e.role || '',
          location: e.location || '',
          startDate: e.startDate || '',
          endDate: e.endDate || '',
          highlights: Array.isArray(e.highlights) ? e.highlights : [],
        }))
      : profile.experience;

    const nextProjects = Array.isArray(parsed.projects)
      ? parsed.projects.map((p) => ({
          id: createId('proj'),
          name: p.name || '',
          stack: p.stack || '',
          url: p.url || '',
          impact: p.impact || '',
        }))
      : profile.projects;

    const nextEdu = Array.isArray(parsed.education)
      ? parsed.education.map((ed) => ({
          id: createId('edu'),
          institution: ed.institution || '',
          degree: ed.degree || '',
          graduationYear: ed.graduationYear || '',
          details: ed.details || '',
        }))
      : profile.education;

    onChangeProfile({
      ...profile,
      fullName: parsed.fullName || profile.fullName,
      headline: parsed.headline || profile.headline,
      email: parsed.email || profile.email,
      phone: parsed.phone || profile.phone,
      location: parsed.location || profile.location,
      linkedinUrl: parsed.linkedinUrl || profile.linkedinUrl,
      githubUrl: parsed.githubUrl || profile.githubUrl,
      portfolioUrl: parsed.portfolioUrl || profile.portfolioUrl,
      summary: parsed.summary || profile.summary,
      skills: Array.isArray(parsed.skills) && parsed.skills.length > 0 ? parsed.skills : profile.skills,
      experience: nextExp,
      projects: nextProjects,
      education: nextEdu,
      preferences: {
        ...profile.preferences,
        targetRoles:
          Array.isArray(parsed.suggestedTargetRoles) && parsed.suggestedTargetRoles.length > 0
            ? parsed.suggestedTargetRoles
            : profile.preferences.targetRoles,
      },
    });
  }

  async function handleParseText() {
    if (!rawResumeText.trim()) {
      onNotify('Paste your existing resume text first.', 'error');
      return;
    }
    setParsing(true);
    try {
      const { profile: parsed } = await parseResumeProfile({ rawText: rawResumeText });
      mergeParsedProfile(parsed);
      setRawResumeText('');
      onNotify('Verified Career Profile extracted from your resume text.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Resume parsing failed.', 'error');
    } finally {
      setParsing(false);
    }
  }

  async function handleResumeFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (file.size > 6 * 1024 * 1024) {
      onNotify('File is too large. Upload a PDF or text file under 6MB.', 'error');
      return;
    }

    setParsing(true);
    try {
      if (file.type === 'application/pdf') {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        const fileBase64 = btoa(binary);
        const { profile: parsed } = await parseResumeProfile({
          fileBase64,
          mimeType: 'application/pdf',
        });
        mergeParsedProfile(parsed);
      } else {
        const text = await file.text();
        const { profile: parsed } = await parseResumeProfile({ rawText: text });
        mergeParsedProfile(parsed);
      }
      onNotify(`Parsed "${file.name}" into your Verified Career Profile using Gemini.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to parse uploaded resume.', 'error');
    } finally {
      setParsing(false);
    }
  }

  function handleExportVault() {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile,
      jobs,
      automation,
    };
    downloadTextFile('cadence-career-vault.json', JSON.stringify(payload, null, 2), 'application/json');
    onNotify('Exported full career profile and tracked applications as cadence-career-vault.json.');
  }

  async function handleImportVaultFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed?.profile || typeof parsed.profile.fullName !== 'string') {
        throw new Error('Invalid vault file structure.');
      }
      onImportVault(parsed);
      onNotify('Imported career vault successfully.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import vault JSON.', 'error');
    }
  }

  function updateField<K extends keyof CareerProfile>(key: K, value: CareerProfile[K]) {
    onChangeProfile({ ...profile, [key]: value });
  }

  function updatePref<K extends keyof CareerProfile['preferences']>(
    key: K,
    value: CareerProfile['preferences'][K]
  ) {
    onChangeProfile({
      ...profile,
      preferences: { ...profile.preferences, [key]: value },
    });
  }

  return (
    <div className="space-y-8">
      {/* Resume Import & Vault Header */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Verified Career Profile
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Single source of truth for Gemini agents. Every tailored resume and cover letter stays strictly grounded in these facts.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <input
              ref={vaultFileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportVaultFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => vaultFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Vault
            </button>
            <button
              type="button"
              onClick={handleExportVault}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Vault JSON
            </button>
          </div>
        </div>

        {/* Fast Import via PDF or Raw Text */}
        <div className="p-6 bg-slate-50/60 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Quick Setup from Existing Resume</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload a PDF/Markdown/Text resume or paste text below to auto-populate all structured sections with Gemini.
              </p>
            </div>
            <div>
              <input
                ref={resumeFileInputRef}
                type="file"
                accept="application/pdf,text/plain,text/markdown,.md,.txt,.pdf"
                onChange={handleResumeFileUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={parsing}
                onClick={() => resumeFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {parsing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                Upload PDF or TXT Resume
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <textarea
              rows={3}
              value={rawResumeText}
              onChange={(e) => setRawResumeText(e.target.value)}
              placeholder="Or paste raw resume / LinkedIn profile text here..."
              className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <button
              type="button"
              disabled={parsing || !rawResumeText.trim()}
              onClick={handleParseText}
              className="self-end sm:self-stretch px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {parsing ? 'Extracting...' : 'Extract with Gemini'}
            </button>
          </div>
        </div>
      </section>

      {/* Identity & Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Candidate Identity & Links</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                value={profile.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Location</label>
              <input
                type="text"
                value={profile.location}
                onChange={(e) => updateField('location', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Headline</label>
              <input
                type="text"
                value={profile.headline}
                onChange={(e) => updateField('headline', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email</label>
              <input
                type="email"
                value={profile.email}
                onChange={(e) => updateField('email', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phone</label>
              <input
                type="text"
                value={profile.phone}
                onChange={(e) => updateField('phone', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">LinkedIn URL</label>
              <input
                type="url"
                value={profile.linkedinUrl}
                onChange={(e) => updateField('linkedinUrl', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">GitHub / Portfolio URL</label>
              <input
                type="url"
                value={profile.githubUrl}
                onChange={(e) => updateField('githubUrl', e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Executive Summary</label>
            <textarea
              rows={4}
              value={profile.summary}
              onChange={(e) => updateField('summary', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg leading-relaxed"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Verified Skills (comma-separated)
            </label>
            <textarea
              rows={2}
              value={profile.skills.join(', ')}
              onChange={(e) =>
                updateField(
                  'skills',
                  e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Daily Search Criteria & Guardrails</h2>
          <p className="text-xs text-slate-500">
            Used by both manual Job Discovery and the automated Daily Batch runner to score fit and flag dealbreakers.
          </p>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Target Job Titles (comma-separated)
            </label>
            <input
              type="text"
              value={profile.preferences.targetRoles.join(', ')}
              onChange={(e) =>
                updatePref(
                  'targetRoles',
                  e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Preferred Work Mode</label>
              <select
                value={profile.preferences.workMode}
                onChange={(e) => updatePref('workMode', e.target.value as WorkMode)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-site">On-site</option>
                <option value="Any">Any</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Target Compensation</label>
              <input
                type="text"
                value={profile.preferences.minSalary}
                onChange={(e) => updatePref('minSalary', e.target.value)}
                placeholder="$160,000+"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Preferred Locations (comma-separated)
            </label>
            <input
              type="text"
              value={profile.preferences.locations.join(', ')}
              onChange={(e) =>
                updatePref(
                  'locations',
                  e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Preferred Job Portals / ATS Boards (comma-separated)
            </label>
            <input
              type="text"
              value={profile.preferences.targetPortals.join(', ')}
              onChange={(e) =>
                updatePref(
                  'targetPortals',
                  e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Dealbreakers (comma-separated — flagged automatically during Fit Evaluation)
            </label>
            <textarea
              rows={3}
              value={profile.preferences.dealbreakers.join(', ')}
              onChange={(e) =>
                updatePref(
                  'dealbreakers',
                  e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                )
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </section>
      </div>

      {/* Experience History */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Verified Experience History</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              One accomplishment per line. The Drafting Agent selects and sharpens these verified bullets per job.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              updateField('experience', [
                {
                  id: createId('exp'),
                  company: '',
                  role: '',
                  location: '',
                  startDate: '',
                  endDate: 'Present',
                  highlights: [''],
                },
                ...profile.experience,
              ])
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Role
          </button>
        </div>

        <div className="divide-y divide-slate-200">
          {profile.experience.map((exp, idx) => (
            <div key={exp.id} className="p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Role Title</label>
                  <input
                    type="text"
                    value={exp.role}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, role: e.target.value };
                      updateField('experience', next);
                    }}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Company</label>
                  <input
                    type="text"
                    value={exp.company}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, company: e.target.value };
                      updateField('experience', next);
                    }}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">Start</label>
                  <input
                    type="text"
                    value={exp.startDate}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, startDate: e.target.value };
                      updateField('experience', next);
                    }}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1">End</label>
                  <input
                    type="text"
                    value={exp.endDate}
                    onChange={(e) => {
                      const next = [...profile.experience];
                      next[idx] = { ...exp, endDate: e.target.value };
                      updateField('experience', next);
                    }}
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div className="md:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => updateField('experience', profile.experience.filter((item) => item.id !== exp.id))}
                    title="Delete role"
                    className="p-2 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Verified Accomplishments (one bullet per line)
                </label>
                <textarea
                  rows={4}
                  value={exp.highlights.join('\n')}
                  onChange={(e) => {
                    const next = [...profile.experience];
                    next[idx] = {
                      ...exp,
                      highlights: e.target.value.split('\n').map((line) => line.trim()).filter(Boolean),
                    };
                    updateField('experience', next);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg leading-relaxed"
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
