import { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  Loader2,
  Play,
  Terminal,
} from 'lucide-react';
import type { CareerProfile, DailyAutomationConfig } from '../types';
import { downloadTextFile, formatDateTime } from '../lib/utils';

interface AutomationViewProps {
  profile: CareerProfile;
  config: DailyAutomationConfig;
  runningBatch: boolean;
  onChangeConfig: (next: DailyAutomationConfig) => void;
  onRunBatchNow: () => Promise<void>;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

const CRON_PRESETS = [
  { label: 'Daily 8:00 AM UTC', value: '0 8 * * *' },
  { label: 'Weekdays 8:00 AM UTC', value: '0 8 * * 1-5' },
  { label: 'Daily 1:00 PM UTC (9 AM ET)', value: '0 13 * * *' },
  { label: 'Twice Daily (8 AM & 6 PM UTC)', value: '0 8,18 * * *' },
];

export function AutomationView({
  profile,
  config,
  runningBatch,
  onChangeConfig,
  onRunBatchNow,
  onNotify,
}: AutomationViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const vercelJsonPreview = useMemo(() => {
    return JSON.stringify(
      {
        $schema: 'https://openapi.vercel.sh/vercel.json',
        version: 2,
        buildCommand: 'npm run build',
        outputDirectory: 'dist',
        functions: {
          'api/index.ts': {
            maxDuration: 60,
          },
        },
        rewrites: [
          { source: '/api/(.*)', destination: '/api/index.ts' },
          { source: '/(.*)', destination: '/index.html' },
        ],
        crons: [
          {
            path: '/api/cron/daily-digest',
            schedule: config.cronExpression || '0 8 * * *',
          },
        ],
      },
      null,
      2
    );
  }, [config.cronExpression]);

  const envChecklist = useMemo(() => {
    const primaryQuery = profile.preferences.targetRoles[0] || profile.headline || 'Senior Software Engineer';
    const primaryLoc = profile.preferences.locations[0] || 'Remote';
    return [
      {
        key: 'GEMINI_API_KEY',
        purpose: 'Server-side Gemini 4 Hydrogen API key (Google Search grounding + multi-agent pipeline).',
        example: 'Set in Vercel Project Settings -> Environment Variables',
      },
      {
        key: 'CRON_SECRET',
        purpose: 'Random 32+ char bearer token Vercel automatically sends to authorize /api/cron/daily-digest.',
        example: 'openssl rand -hex 32',
      },
      {
        key: 'DAILY_JOB_QUERY',
        purpose: 'Default search query executed on each scheduled Vercel Cron run.',
        example: primaryQuery,
      },
      {
        key: 'DAILY_JOB_LOCATION',
        purpose: 'Location filter used by the daily scheduled Gemini discovery run.',
        example: primaryLoc,
      },
    ];
  }, [profile]);

  async function handleCopy(key: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('Unable to copy to clipboard.', 'error');
    }
  }

  return (
    <div className="space-y-8">
      {/* Live Daily Batch Runner */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Daily Automation & Vercel Deployment
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Test your daily Gemini discovery + fit-scoring batch right now, then deploy directly to Vercel with native Cron jobs.
            </p>
          </div>
          <button
            type="button"
            disabled={runningBatch}
            onClick={onRunBatchNow}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {runningBatch ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Running Daily Batch...
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                Run Daily Batch Now
              </>
            )}
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Vercel Cron Schedule (UTC)
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {CRON_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => onChangeConfig({ ...config, cronExpression: preset.value })}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    config.cronExpression === preset.value
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={config.cronExpression}
              onChange={(e) => onChangeConfig({ ...config, cronExpression: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Max Roles per Run
            </label>
            <select
              value={config.maxDailyJobs}
              onChange={(e) => onChangeConfig({ ...config, maxDailyJobs: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white"
            >
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} roles / run
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Min Fit Score
            </label>
            <input
              type="number"
              min={0}
              max={100}
              value={config.minScoreThreshold}
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  minScoreThreshold: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
            />
          </div>

          <div className="md:col-span-2 flex flex-col justify-end">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer py-2">
              <input
                type="checkbox"
                checked={config.autoEvaluate}
                onChange={(e) => onChangeConfig({ ...config, autoEvaluate: e.target.checked })}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Auto-score with Gemini
            </label>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>
              Last interactive run:{' '}
              <span className="font-mono tabular-nums text-slate-900">
                {formatDateTime(config.lastRunAt)}
              </span>
            </span>
          </div>
          {config.lastRunSummary && (
            <span className="text-slate-700 font-medium">{config.lastRunSummary}</span>
          )}
        </div>
      </section>

      {/* Vercel Architecture & Blueprint */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Deployment Steps & Env Vars */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Vercel Production Deployment Checklist
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              This repository already includes the Vercel Serverless bridge (api/index.ts), Express Gemini routes (server/app.ts), and Cron configuration (vercel.json).
            </p>
          </div>

          <div className="divide-y divide-slate-200">
            <div className="p-6 space-y-3">
              <h3 className="text-xs font-semibold text-slate-900">01. Push Repository & Import in Vercel</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Export or push this project to GitHub, then click "Add New Project" in Vercel and select the repository. Vercel automatically detects Vite + the Express serverless handler in <code className="font-mono text-slate-800">api/index.ts</code>.
              </p>
              <div className="p-3 bg-slate-950 text-slate-100 rounded-lg text-xs font-mono flex items-center justify-between gap-3">
                <span className="truncate">npx vercel --prod</span>
                <button
                  type="button"
                  onClick={() => handleCopy('cli', 'npx vercel --prod')}
                  className="text-slate-300 hover:text-white shrink-0 cursor-pointer"
                  title="Copy CLI command"
                >
                  {copiedKey === 'cli' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="p-6 space-y-3">
              <h3 className="text-xs font-semibold text-slate-900">02. Configure Vercel Environment Variables</h3>
              <div className="divide-y divide-slate-100 text-xs">
                {envChecklist.map((item) => (
                  <div key={item.key} className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                    <div>
                      <span className="font-mono font-semibold text-slate-900">{item.key}</span>
                      <p className="text-slate-500 mt-0.5">{item.purpose}</p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-600 shrink-0">
                      {item.example}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-6 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-900">03. Verify Daily Cron Endpoint</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                After deploying, open Vercel Dashboard → Settings → Cron Jobs to confirm <code className="font-mono text-slate-800">/api/cron/daily-digest</code> is scheduled. Vercel sends <code className="font-mono text-slate-800">Authorization: Bearer $CRON_SECRET</code> automatically on every daily run.
              </p>
              <div className="flex items-center gap-2 text-xs text-slate-500 pt-1">
                <Terminal className="w-3.5 h-3.5 shrink-0" />
                <span>Model configured: <code className="font-mono text-slate-800">gemini-4-hydrogen</code> via <code className="font-mono text-slate-800">@google/genai</code> (replaces Claude Code CLI).</span>
              </div>
            </div>
          </div>
        </section>

        {/* Live vercel.json Preview */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">vercel.json</h2>
              <p className="text-xs text-slate-500 mt-0.5">Synced with your schedule selection</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('vercel', vercelJsonPreview)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                {copiedKey === 'vercel' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'vercel' ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => downloadTextFile('vercel.json', vercelJsonPreview, 'application/json')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>
          <pre className="p-5 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
            <code>{vercelJsonPreview}</code>
          </pre>
        </section>
      </div>
    </div>
  );
}
