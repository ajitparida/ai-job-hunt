import type {
  ApplicationPacket,
  CareerProfile,
  FitEvaluation,
  InterviewPrepDossier,
  JobOpportunity,
  ResearchSource,
} from '../types';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export interface HealthStatus {
  ok: boolean;
  model: string;
  geminiConfigured: boolean;
  cronSecretConfigured: boolean;
  timestamp: string;
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Unable to reach backend server.');
  return res.json();
}

export async function parseResumeProfile(payload: {
  rawText?: string;
  fileBase64?: string;
  mimeType?: string;
}): Promise<{ profile: Partial<CareerProfile> & { suggestedTargetRoles?: string[] } }> {
  return postJson('/api/profile/parse', payload);
}

export interface DiscoveredJobRaw {
  title: string;
  company: string;
  location: string;
  workMode: string;
  compensation: string;
  url: string;
  sourcePortal: string;
  description: string;
}

export async function discoverJobs(payload: {
  query: string;
  location: string;
  workMode: string;
  portals: string[];
  limit: number;
}): Promise<{ jobs: DiscoveredJobRaw[]; sources: ResearchSource[] }> {
  return postJson('/api/jobs/discover', payload);
}

export async function ingestJob(payload: {
  url?: string;
  rawText?: string;
}): Promise<{ job: DiscoveredJobRaw }> {
  return postJson('/api/jobs/ingest', payload);
}

export async function evaluateFit(
  profile: CareerProfile,
  job: Pick<JobOpportunity, 'title' | 'company' | 'location' | 'workMode' | 'compensation' | 'description'>
): Promise<{ evaluation: FitEvaluation }> {
  return postJson('/api/apply/evaluate', { profile, job });
}

export async function runApplicationPipeline(
  profile: CareerProfile,
  job: Pick<JobOpportunity, 'title' | 'company' | 'location' | 'workMode' | 'compensation' | 'description'>,
  customInstructions?: string
): Promise<{ applicationPacket: ApplicationPacket }> {
  return postJson('/api/apply/pipeline', { profile, job, customInstructions });
}

export async function generateInterviewPrep(
  profile: CareerProfile,
  job: Pick<JobOpportunity, 'title' | 'company' | 'location' | 'description'>
): Promise<{ interviewPrep: InterviewPrepDossier }> {
  return postJson('/api/interview/prep', { profile, job });
}

export async function runDailyAutomationNow(payload: {
  profile: CareerProfile;
  maxDailyJobs: number;
  autoEvaluate: boolean;
  minScoreThreshold: number;
}): Promise<{
  ranAt: string;
  query: string;
  location: string;
  results: Array<DiscoveredJobRaw & { evaluation?: FitEvaluation; meetsThreshold: boolean }>;
  sources: ResearchSource[];
}> {
  return postJson('/api/cron/run-now', payload);
}
