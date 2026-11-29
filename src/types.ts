export type WorkMode = 'Remote' | 'Hybrid' | 'On-site' | 'Any';

export type JobStage =
  | 'Discovered'
  | 'Evaluated'
  | 'Drafting'
  | 'Ready to Submit'
  | 'Applied'
  | 'Interview'
  | 'Offer'
  | 'Archived';

export interface ExperienceItem {
  id: string;
  company: string;
  role: string;
  location: string;
  startDate: string;
  endDate: string;
  highlights: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  stack: string;
  url?: string;
  impact: string;
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  graduationYear: string;
  details?: string;
}

export interface SearchPreferences {
  targetRoles: string[];
  locations: string[];
  workMode: WorkMode;
  minSalary: string;
  dealbreakers: string[];
  targetPortals: string[];
}

export interface CareerProfile {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  summary: string;
  skills: string[];
  experience: ExperienceItem[];
  projects: ProjectItem[];
  education: EducationItem[];
  preferences: SearchPreferences;
}

export interface FitEvaluation {
  matchScore: number;
  verdict: 'Strong Apply' | 'Apply with Tailoring' | 'Stretch' | 'Skip';
  summary: string;
  matchedSkills: string[];
  missingSkills: string[];
  dealbreakerFlags: string[];
  tailoringAngles: string[];
  evaluatedAt: string;
}

export interface TailoredResumeData {
  summary: string;
  coreSkills: string[];
  experience: Array<{
    company: string;
    role: string;
    location: string;
    dates: string;
    bullets: string[];
  }>;
  projects: Array<{
    name: string;
    stack: string;
    impact: string;
  }>;
  education: Array<{
    institution: string;
    degree: string;
    year: string;
  }>;
}

export interface ResearchSource {
  title: string;
  uri: string;
}

export interface ReviewerReport {
  companyResearchSummary: string;
  researchSources: ResearchSource[];
  critiques: string[];
  revisionsApplied: string[];
  atsScore: number;
  atsKeywordsMatched: string[];
  atsKeywordsMissing: string[];
  atsNotes: string;
}

export interface ApplicationPacket {
  tailoredResume: TailoredResumeData;
  latexSource: string;
  coverLetter: string;
  reviewerReport: ReviewerReport;
  generatedAt: string;
  humanApproved: boolean;
}

export interface InterviewPrepDossier {
  companyBrief: string;
  researchSources: ResearchSource[];
  technicalQuestions: Array<{
    question: string;
    whyAsked: string;
    talkingPoints: string[];
  }>;
  behavioralPrompts: Array<{
    competency: string;
    question: string;
    starOutline: string;
  }>;
  questionsToAsk: string[];
  generatedAt: string;
}

export interface JobOpportunity {
  id: string;
  title: string;
  company: string;
  location: string;
  workMode: string;
  compensation: string;
  url: string;
  sourcePortal: string;
  description: string;
  discoveredAt: string;
  stage: JobStage;
  evaluation?: FitEvaluation;
  applicationPacket?: ApplicationPacket;
  interviewPrep?: InterviewPrepDossier;
  notes: string;
}

export interface DailyAutomationConfig {
  enabled: boolean;
  cronExpression: string;
  timezone: string;
  maxDailyJobs: number;
  autoEvaluate: boolean;
  minScoreThreshold: number;
  lastRunAt?: string;
  lastRunSummary?: string;
}

export type WorkspaceTab =
  | 'overview'
  | 'discover'
  | 'apply'
  | 'interview'
  | 'profile'
  | 'automation';
