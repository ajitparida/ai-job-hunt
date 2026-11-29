import type { CareerProfile, DailyAutomationConfig, JobOpportunity } from '../types';

const PROFILE_KEY = 'cadence_career_profile_v1';
const JOBS_KEY = 'cadence_jobs_v1';
const AUTOMATION_KEY = 'cadence_automation_v1';

export const DEFAULT_PROFILE: CareerProfile = {
  fullName: 'Alex Rivera',
  headline: 'Senior Full-Stack Engineer — TypeScript, React, Distributed Systems',
  email: 'alex.rivera@example.com',
  phone: '+1 (415) 555-0194',
  location: 'San Francisco, CA',
  linkedinUrl: 'https://linkedin.com/in/alexrivera-dev',
  githubUrl: 'https://github.com/alexrivera-dev',
  portfolioUrl: 'https://alexrivera.dev',
  summary:
    'Full-stack software engineer with 7+ years building high-throughput web applications, TypeScript APIs, and data-intensive developer tools. Led architecture migrations reducing p95 latency by 48% and shipped self-serve enterprise workflows supporting 120k+ monthly active users.',
  skills: [
    'TypeScript',
    'React',
    'Next.js',
    'Node.js',
    'PostgreSQL',
    'GraphQL',
    'Redis',
    'AWS',
    'Docker',
    'Tailwind CSS',
    'System Design',
    'CI/CD',
  ],
  experience: [
    {
      id: 'exp-1',
      company: 'Meridian Cloud Systems',
      role: 'Senior Full-Stack Engineer',
      location: 'San Francisco, CA (Hybrid)',
      startDate: 'Mar 2022',
      endDate: 'Present',
      highlights: [
        'Architected a multi-tenant workflow automation engine in TypeScript and PostgreSQL handling 1.4M daily webhook executions at 99.96% uptime.',
        'Redesigned the real-time analytics dashboard in React 19, cutting initial bundle size by 41% and reducing p95 query render latency from 820ms to 290ms.',
        'Mentored 4 mid-level engineers across API contract design, automated Playwright testing, and incident response runbooks.',
      ],
    },
    {
      id: 'exp-2',
      company: 'Northstar Financial Tech',
      role: 'Software Engineer II',
      location: 'Remote',
      startDate: 'Jun 2019',
      endDate: 'Feb 2022',
      highlights: [
        'Built reconciliation pipelines in Node.js and Redis processing $18M+ in daily ledger transactions with zero duplicate settlement events.',
        'Delivered self-serve onboarding and role-based access control that lifted B2B trial-to-paid conversion by 19% within two quarters.',
        'Automated deployment previews and schema migration checks in GitHub Actions, cutting release rollback frequency by 65%.',
      ],
    },
  ],
  projects: [
    {
      id: 'proj-1',
      name: 'EdgeQueue',
      stack: 'TypeScript, Serverless Functions, PostgreSQL',
      url: 'https://github.com/alexrivera-dev/edgequeue',
      impact: 'Open-source lightweight job scheduler for serverless deployments with dead-letter retries and idempotency keys (850+ GitHub stars).',
    },
  ],
  education: [
    {
      id: 'edu-1',
      institution: 'University of California, Davis',
      degree: 'B.S. in Computer Science',
      graduationYear: '2019',
      details: 'Focus in Distributed Systems & Databases',
    },
  ],
  preferences: {
    targetRoles: ['Senior Full-Stack Engineer', 'Staff Frontend Engineer', 'Product Engineer'],
    locations: ['Remote (US)', 'San Francisco, CA'],
    workMode: 'Remote',
    minSalary: '$180,000+',
    dealbreakers: ['Unpaid take-home over 4 hours', '5 days on-site required', 'Crypto/gambling'],
    targetPortals: ['Greenhouse', 'Ashby', 'Lever', 'YC Work at a Startup'],
  },
};

export const DEFAULT_AUTOMATION: DailyAutomationConfig = {
  enabled: true,
  cronExpression: '0 8 * * *',
  timezone: 'UTC',
  maxDailyJobs: 4,
  autoEvaluate: true,
  minScoreThreshold: 72,
};

export const STARTER_JOBS: JobOpportunity[] = [
  {
    id: 'job-starter-1',
    title: 'Senior Product Engineer (Full-Stack)',
    company: 'Linear',
    location: 'Remote (US / Europe)',
    workMode: 'Remote',
    compensation: '$190,000 – $230,000 + Equity',
    url: 'https://linear.app/careers',
    sourcePortal: 'Ashby',
    description:
      'We are looking for a Senior Product Engineer to build fast, resilient, craft-driven workflows across our TypeScript, React, and GraphQL stack. You will own end-to-end features from schema design and local-first sync engines to crisp UI interactions. Requirements: 5+ years of production TypeScript & React experience, strong SQL/PostgreSQL fundamentals, passion for performance budgets (<100ms interactions), and experience collaborating directly with design and customers.',
    discoveredAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
    stage: 'Discovered',
    notes: 'Sample role loaded so you can test Gemini Fit Evaluation and the Multi-Agent Resume Pipeline right away.',
  },
];

export function loadProfile(): CareerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<CareerProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      preferences: {
        ...DEFAULT_PROFILE.preferences,
        ...(parsed.preferences ?? {}),
      },
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile: CareerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota issues silently
  }
}

export function loadJobs(): JobOpportunity[] {
  try {
    const raw = localStorage.getItem(JOBS_KEY);
    if (!raw) return STARTER_JOBS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as JobOpportunity[]) : STARTER_JOBS;
  } catch {
    return STARTER_JOBS;
  }
}

export function saveJobs(jobs: JobOpportunity[]): void {
  try {
    localStorage.setItem(JOBS_KEY, JSON.stringify(jobs));
  } catch {
    // Ignore storage quota issues silently
  }
}

export function loadAutomation(): DailyAutomationConfig {
  try {
    const raw = localStorage.getItem(AUTOMATION_KEY);
    if (!raw) return DEFAULT_AUTOMATION;
    return { ...DEFAULT_AUTOMATION, ...(JSON.parse(raw) as Partial<DailyAutomationConfig>) };
  } catch {
    return DEFAULT_AUTOMATION;
  }
}

export function saveAutomation(config: DailyAutomationConfig): void {
  try {
    localStorage.setItem(AUTOMATION_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues silently
  }
}
