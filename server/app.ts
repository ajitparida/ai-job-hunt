import crypto from 'node:crypto';
import express, { Request, Response, NextFunction } from 'express';
import { Type, ThinkingLevel } from '@google/genai';
import {
  GEMINI_MODEL,
  getGeminiClient,
  withRetry,
  extractGroundingSources,
  safeJsonParse,
  formatApiError,
} from './gemini.ts';
import { validatePublicHttpUrl } from './urlGuard.ts';
import { buildLatexResume } from './latex.ts';
import type {
  CareerProfile,
  FitEvaluation,
  InterviewPrepDossier,
  TailoredResumeData,
  ResearchSource,
} from '../src/types.ts';

const app = express();
app.use(express.json({ limit: '10mb' }));

// Security headers
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function isNonEmptyString(val: unknown, maxLen = 60000): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    model: GEMINI_MODEL,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    cronSecretConfigured: Boolean(process.env.CRON_SECRET),
    timestamp: new Date().toISOString(),
  });
});

// 1. /setup — Parse uploaded PDF or raw text resume into structured CareerProfile
app.post('/api/profile/parse', async (req: Request, res: Response) => {
  try {
    const { rawText, fileBase64, mimeType } = req.body ?? {};
    const ai = getGeminiClient();

    const allowedMimes = new Set(['application/pdf', 'text/plain', 'text/markdown']);
    const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];

    if (typeof fileBase64 === 'string' && fileBase64.length > 0) {
      if (fileBase64.length > 8_000_000) {
        res.status(400).json({ error: 'Uploaded file is too large. Maximum size is 6MB.' });
        return;
      }
      const safeMime = typeof mimeType === 'string' && allowedMimes.has(mimeType) ? mimeType : 'application/pdf';
      parts.push({
        inlineData: {
          data: fileBase64,
          mimeType: safeMime,
        },
      });
    } else if (isNonEmptyString(rawText, 60000)) {
      parts.push({ text: `Candidate Resume / Bio:\n\n${rawText.trim()}` });
    } else {
      res.status(400).json({ error: 'Provide either resume text or a PDF/text file to parse.' });
      return;
    }

    parts.push({
      text: 'Extract a complete, strictly factual Verified Career Profile from the candidate resume above. Never invent roles, metrics, or skills that are not stated in the source.',
    });

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              fullName: { type: Type.STRING },
              headline: { type: Type.STRING },
              email: { type: Type.STRING },
              phone: { type: Type.STRING },
              location: { type: Type.STRING },
              linkedinUrl: { type: Type.STRING },
              githubUrl: { type: Type.STRING },
              portfolioUrl: { type: Type.STRING },
              summary: { type: Type.STRING },
              skills: { type: Type.ARRAY, items: { type: Type.STRING } },
              experience: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    company: { type: Type.STRING },
                    role: { type: Type.STRING },
                    location: { type: Type.STRING },
                    startDate: { type: Type.STRING },
                    endDate: { type: Type.STRING },
                    highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['company', 'role', 'startDate', 'endDate', 'highlights'],
                },
              },
              projects: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    stack: { type: Type.STRING },
                    url: { type: Type.STRING },
                    impact: { type: Type.STRING },
                  },
                  required: ['name', 'stack', 'impact'],
                },
              },
              education: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    institution: { type: Type.STRING },
                    degree: { type: Type.STRING },
                    graduationYear: { type: Type.STRING },
                    details: { type: Type.STRING },
                  },
                  required: ['institution', 'degree', 'graduationYear'],
                },
              },
              suggestedTargetRoles: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['fullName', 'headline', 'summary', 'skills', 'experience', 'education'],
          },
        },
      })
    );

    const parsed = safeJsonParse<Record<string, unknown>>(response.text, 'Failed to parse career profile.');
    res.json({ profile: parsed });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// Shared helper for Gemini Google Search Job Discovery
async function discoverJobsWithGemini(params: {
  query: string;
  location: string;
  workMode: string;
  portals: string[];
  limit: number;
}): Promise<{
  jobs: Array<{
    title: string;
    company: string;
    location: string;
    workMode: string;
    compensation: string;
    url: string;
    sourcePortal: string;
    description: string;
  }>;
  sources: ResearchSource[];
}> {
  const ai = getGeminiClient();
  const portalHint =
    params.portals.length > 0
      ? `Prioritize active listings on these job portals or ATS boards: ${params.portals.join(', ')}.`
      : 'Search across major ATS job boards (Greenhouse, Lever, Ashby, Workday, Wellfound, YC Work at a Startup, company career pages).';

  const count = Math.min(Math.max(params.limit || 5, 1), 8);

  // Step 1: Grounded web search with Google Search tool
  const searchResponse = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Find ${count} currently active, real job openings matching:
- Role / Keywords: ${params.query}
- Location: ${params.location || 'Any'}
- Work Mode: ${params.workMode || 'Any'}
${portalHint}

For each opening found in search results, capture:
1. Exact job title
2. Company name
3. Location and work mode (Remote/Hybrid/On-site)
4. Compensation range if publicly listed (otherwise "Not listed")
5. Source board/portal name and the direct posting URL from search results
6. Detailed summary of key responsibilities, required tech stack/skills, and qualifications.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    })
  );

  const sources = extractGroundingSources(searchResponse);
  const rawFindings = searchResponse.text ?? '';
  if (!rawFindings.trim()) {
    return { jobs: [], sources };
  }

  // Step 2: Structure findings strictly from Step 1 + grounding URLs
  const sourceCatalog = sources.map((s, i) => `[${i + 1}] ${s.title} -> ${s.uri}`).join('\n');

  const structuredResponse = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Convert the following grounded job search findings into a clean JSON list of up to ${count} distinct job opportunities.
Use ONLY real URLs present in the findings or Verified Sources list below; if a listing lacks a verified URL, set url to "" rather than inventing a link.

Verified Sources:
${sourceCatalog || 'None'}

Search Findings:
${rawFindings}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            jobs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  company: { type: Type.STRING },
                  location: { type: Type.STRING },
                  workMode: { type: Type.STRING },
                  compensation: { type: Type.STRING },
                  url: { type: Type.STRING },
                  sourcePortal: { type: Type.STRING },
                  description: { type: Type.STRING },
                },
                required: ['title', 'company', 'location', 'workMode', 'compensation', 'url', 'sourcePortal', 'description'],
              },
            },
          },
          required: ['jobs'],
        },
      },
    })
  );

  const data = safeJsonParse<{
    jobs: Array<{
      title: string;
      company: string;
      location: string;
      workMode: string;
      compensation: string;
      url: string;
      sourcePortal: string;
      description: string;
    }>;
  }>(structuredResponse.text, 'Failed to structure discovered jobs.');

  const sanitizedJobs = (data.jobs ?? []).map((job) => {
    const validUrl = job.url && (job.url.startsWith('https://') || job.url.startsWith('http://')) ? job.url : '';
    return { ...job, url: validUrl };
  });

  return { jobs: sanitizedJobs, sources };
}

// 2. /scrape — Live Job Discovery via Gemini Google Search Grounding
app.post('/api/jobs/discover', async (req: Request, res: Response) => {
  try {
    const { query, location = 'Remote', workMode = 'Any', portals = [], limit = 5 } = req.body ?? {};
    if (!isNonEmptyString(query, 300)) {
      res.status(400).json({ error: 'Enter a target role or keyword query to search.' });
      return;
    }

    const safePortals = Array.isArray(portals)
      ? portals.filter((p): p is string => typeof p === 'string' && p.trim().length > 0).slice(0, 10)
      : [];

    const result = await discoverJobsWithGemini({
      query: query.trim(),
      location: typeof location === 'string' ? location.trim().slice(0, 120) : 'Remote',
      workMode: typeof workMode === 'string' ? workMode.trim().slice(0, 40) : 'Any',
      portals: safePortals,
      limit: typeof limit === 'number' ? limit : 5,
    });

    res.json(result);
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 3. /scrape (Manual URL or Raw JD Ingest) — SSRF-guarded URL Context or raw text extraction
app.post('/api/jobs/ingest', async (req: Request, res: Response) => {
  try {
    const { url, rawText } = req.body ?? {};
    const ai = getGeminiClient();

    let validatedUrl = '';
    let extractedContext = '';

    if (typeof url === 'string' && url.trim().length > 0) {
      const check = validatePublicHttpUrl(url);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
      validatedUrl = check.url;

      const urlRead = await withRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Read the job posting at ${validatedUrl} and extract the complete job title, company name, location, work mode, salary/compensation if stated, required skills, responsibilities, and qualifications.`,
          config: {
            tools: [{ urlContext: {} }],
          },
        })
      );
      extractedContext = urlRead.text ?? '';
    }

    if (isNonEmptyString(rawText, 60000)) {
      extractedContext = extractedContext
        ? `${extractedContext}\n\nAdditional Pasted Job Description:\n${rawText.trim()}`
        : rawText.trim();
    }

    if (!extractedContext.trim()) {
      res.status(400).json({ error: 'Provide a valid public job URL or paste the job description text.' });
      return;
    }

    const structured = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Parse the following job posting into clean structured fields. Preserve all concrete requirements, technical stack details, and responsibilities in the description.\n\nSource URL: ${validatedUrl || 'Manual paste'}\n\nContent:\n${extractedContext}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              company: { type: Type.STRING },
              location: { type: Type.STRING },
              workMode: { type: Type.STRING },
              compensation: { type: Type.STRING },
              sourcePortal: { type: Type.STRING },
              description: { type: Type.STRING },
            },
            required: ['title', 'company', 'location', 'workMode', 'compensation', 'sourcePortal', 'description'],
          },
        },
      })
    );

    const parsedJob = safeJsonParse<Record<string, string>>(structured.text, 'Failed to parse job posting.');
    res.json({
      job: {
        ...parsedJob,
        url: validatedUrl,
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// Shared helper for Fit Evaluation (/apply Phase 1)
async function evaluateJobFit(
  profile: CareerProfile,
  job: { title: string; company: string; location: string; workMode: string; compensation: string; description: string }
): Promise<FitEvaluation> {
  const ai = getGeminiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Evaluate how strongly this candidate matches the target job posting.
Be realistic, honest, and grounded strictly in the Verified Career Profile below. Flag any dealbreakers from the candidate's preferences (e.g., work mode mismatch, missing must-have skills, seniority mismatch).

VERIFIED CAREER PROFILE:
${JSON.stringify(profile, null, 2)}

JOB POSTING:
Title: ${job.title}
Company: ${job.company}
Location: ${job.location} (${job.workMode})
Compensation: ${job.compensation}
Description:
${job.description}`,
      config: {
        systemInstruction:
          'You are an honest, analytical technical recruiter and career strategist evaluating job fit before any application drafting begins.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            matchScore: { type: Type.INTEGER, description: '0 to 100 realistic alignment score' },
            verdict: {
              type: Type.STRING,
              description: 'Must be exactly one of: Strong Apply, Apply with Tailoring, Stretch, Skip',
            },
            summary: { type: Type.STRING, description: '2-3 sentence candid fit assessment' },
            matchedSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            dealbreakerFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
            tailoringAngles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3-4 concrete ways to position verified experience for this role',
            },
          },
          required: [
            'matchScore',
            'verdict',
            'summary',
            'matchedSkills',
            'missingSkills',
            'dealbreakerFlags',
            'tailoringAngles',
          ],
        },
      },
    })
  );

  const parsed = safeJsonParse<Omit<FitEvaluation, 'evaluatedAt'>>(response.text, 'Failed to evaluate job fit.');
  const allowedVerdicts = new Set(['Strong Apply', 'Apply with Tailoring', 'Stretch', 'Skip']);
  const verdict = allowedVerdicts.has(parsed.verdict) ? parsed.verdict : 'Apply with Tailoring';

  return {
    ...parsed,
    matchScore: Math.max(0, Math.min(100, Math.round(parsed.matchScore))),
    verdict: verdict as FitEvaluation['verdict'],
    evaluatedAt: new Date().toISOString(),
  };
}

// 4. /apply Phase 1 — Fit Evaluation
app.post('/api/apply/evaluate', async (req: Request, res: Response) => {
  try {
    const { profile, job } = req.body ?? {};
    if (!profile || !job || !isNonEmptyString(job.description, 60000)) {
      res.status(400).json({ error: 'Career profile and job description are required for evaluation.' });
      return;
    }

    const evaluation = await evaluateJobFit(profile as CareerProfile, job);
    res.json({ evaluation });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 5. /apply Phase 2 — Multi-Agent Drafting, Company Research Reviewer, Revision & LaTeX Compilation
app.post('/api/apply/pipeline', async (req: Request, res: Response) => {
  try {
    const { profile, job, customInstructions = '' } = req.body ?? {};
    if (!profile || !job || !isNonEmptyString(job.description, 60000)) {
      res.status(400).json({ error: 'Career profile and job description are required to run the pipeline.' });
      return;
    }

    const typedProfile = profile as CareerProfile;
    const ai = getGeminiClient();

    // Agent 1: Drafting Agent — creates initial tailored CV & Cover Letter strictly from verified facts
    const draftResponse = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `You are Agent 1 (Drafting Agent) in the Cadence multi-agent job application pipeline.
Draft a tailored resume and cover letter for the target role using ONLY verified facts from the candidate's Career Profile.
STRICT INTEGRITY RULE: Never invent employers, job titles, degrees, dates, metrics, or skills that do not appear in the Career Profile. Reframe, prioritize, and align truthful accomplishments to the job's language.

VERIFIED CAREER PROFILE:
${JSON.stringify(typedProfile, null, 2)}

TARGET JOB:
Title: ${job.title}
Company: ${job.company}
Location: ${job.location}
Description:
${job.description}

EXTRA CANDIDATE NOTES:
${typeof customInstructions === 'string' ? customInstructions.slice(0, 2000) : 'None'}

Produce a complete initial draft containing:
1. Tailored Professional Summary (2-3 crisp lines)
2. Reordered Core Skills matching the job's priority stack
3. Tailored Experience bullets (concise action + mechanism + verified outcome)
4. Selected Projects relevant to this role
5. A natural, specific Cover Letter (220-320 words, zero generic filler or clichés).`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        },
      })
    );
    const initialDraft = draftResponse.text ?? '';

    // Agent 2: Reviewer Agent (with Google Search Grounding) — researches target company & critiques draft
    const reviewerResponse = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `You are Agent 2 (Company Research & Critique Reviewer) in the Cadence multi-agent pipeline.
1. Search the web for "${job.company}" to understand its current products, business model, recent news, engineering or team culture, and core domain challenges.
2. Critically review Agent 1's draft below against BOTH the job description and your live company research.
3. Identify:
   - Missing ATS keywords from the job description that the candidate truthfully possesses in their Verified Career Profile
   - Any weak, generic, or overly verbose phrasing in the resume bullets or cover letter
   - Specific company context hooks that will make the cover letter sound deeply researched rather than templated
   - Any factual drift from the Verified Career Profile (flag immediately).

TARGET JOB: ${job.title} at ${job.company}
JOB DESCRIPTION:
${job.description}

CANDIDATE VERIFIED SKILLS: ${typedProfile.skills.join(', ')}

AGENT 1 INITIAL DRAFT:
${initialDraft}`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      })
    );

    const researchSources = extractGroundingSources(reviewerResponse);
    const reviewerCritique = reviewerResponse.text ?? '';

    // Agent 3: Revision & ATS Compilation Agent — applies critiques and outputs strict structured packet
    const finalResponse = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `You are Agent 3 (Final Revision & ATS Inspector).
Apply Agent 2's company research and critiques to revise Agent 1's draft into a final, publication-ready application package.
NEVER fabricate facts outside the Verified Career Profile. Keep resume bullets punchy (1-2 lines max, 3-5 bullets per role) and cover letter authentic and natural (220-320 words, plain paragraphs without placeholder brackets like [Date]).

VERIFIED CAREER PROFILE:
${JSON.stringify(typedProfile, null, 2)}

TARGET JOB: ${job.title} at ${job.company}

AGENT 1 DRAFT:
${initialDraft}

AGENT 2 COMPANY RESEARCH & CRITIQUE:
${reviewerCritique}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              tailoredResume: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  coreSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
                  experience: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        company: { type: Type.STRING },
                        role: { type: Type.STRING },
                        location: { type: Type.STRING },
                        dates: { type: Type.STRING },
                        bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                      },
                      required: ['company', 'role', 'location', 'dates', 'bullets'],
                    },
                  },
                  projects: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        name: { type: Type.STRING },
                        stack: { type: Type.STRING },
                        impact: { type: Type.STRING },
                      },
                      required: ['name', 'stack', 'impact'],
                    },
                  },
                  education: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        institution: { type: Type.STRING },
                        degree: { type: Type.STRING },
                        year: { type: Type.STRING },
                      },
                      required: ['institution', 'degree', 'year'],
                    },
                  },
                },
                required: ['summary', 'coreSkills', 'experience', 'projects', 'education'],
              },
              coverLetter: { type: Type.STRING },
              reviewerReport: {
                type: Type.OBJECT,
                properties: {
                  companyResearchSummary: { type: Type.STRING },
                  critiques: { type: Type.ARRAY, items: { type: Type.STRING } },
                  revisionsApplied: { type: Type.ARRAY, items: { type: Type.STRING } },
                  atsScore: { type: Type.INTEGER, description: '0-100 ATS keyword & structure compatibility score' },
                  atsKeywordsMatched: { type: Type.ARRAY, items: { type: Type.STRING } },
                  atsKeywordsMissing: { type: Type.ARRAY, items: { type: Type.STRING } },
                  atsNotes: { type: Type.STRING },
                },
                required: [
                  'companyResearchSummary',
                  'critiques',
                  'revisionsApplied',
                  'atsScore',
                  'atsKeywordsMatched',
                  'atsKeywordsMissing',
                  'atsNotes',
                ],
              },
            },
            required: ['tailoredResume', 'coverLetter', 'reviewerReport'],
          },
        },
      })
    );

    const parsed = safeJsonParse<{
      tailoredResume: TailoredResumeData;
      coverLetter: string;
      reviewerReport: {
        companyResearchSummary: string;
        critiques: string[];
        revisionsApplied: string[];
        atsScore: number;
        atsKeywordsMatched: string[];
        atsKeywordsMissing: string[];
        atsNotes: string;
      };
    }>(finalResponse.text, 'Failed to synthesize final application packet.');

    const latexSource = buildLatexResume(typedProfile, parsed.tailoredResume, job.title, job.company);

    res.json({
      applicationPacket: {
        tailoredResume: parsed.tailoredResume,
        latexSource,
        coverLetter: parsed.coverLetter,
        reviewerReport: {
          ...parsed.reviewerReport,
          atsScore: Math.max(0, Math.min(100, Math.round(parsed.reviewerReport.atsScore))),
          researchSources,
        },
        generatedAt: new Date().toISOString(),
        humanApproved: false,
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 6. /interview — Targeted Interview Prep Dossier with Google Search Company Grounding
app.post('/api/interview/prep', async (req: Request, res: Response) => {
  try {
    const { profile, job } = req.body ?? {};
    if (!profile || !job || !isNonEmptyString(job.company, 300)) {
      res.status(400).json({ error: 'Career profile and job details are required for interview prep.' });
      return;
    }

    const ai = getGeminiClient();

    // Step 1: Grounded company & interview research
    const research = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Research "${job.company}" for a candidate preparing to interview for "${job.title}".
Gather:
1. Core products, recent launches, and strategic priorities
2. Known engineering/product culture, tech stack, and interview loop themes
3. Key competitive dynamics or challenges relevant to this role.`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      })
    );

    const researchSources = extractGroundingSources(research);

    // Step 2: Structured interview dossier grounded in research + submitted resume
    const structured = await withRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Build a focused, actionable Interview Prep Dossier for ${job.title} at ${job.company}.
Tie technical talking points and STAR behavioral prompts directly to the candidate's real past experience.

COMPANY RESEARCH:
${research.text ?? ''}

JOB DESCRIPTION:
${job.description ?? ''}

CANDIDATE PROFILE:
${JSON.stringify(profile, null, 2)}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              companyBrief: { type: Type.STRING },
              technicalQuestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    whyAsked: { type: Type.STRING },
                    talkingPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['question', 'whyAsked', 'talkingPoints'],
                },
              },
              behavioralPrompts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    competency: { type: Type.STRING },
                    question: { type: Type.STRING },
                    starOutline: { type: Type.STRING },
                  },
                  required: ['competency', 'question', 'starOutline'],
                },
              },
              questionsToAsk: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['companyBrief', 'technicalQuestions', 'behavioralPrompts', 'questionsToAsk'],
          },
        },
      })
    );

    const parsed = safeJsonParse<Omit<InterviewPrepDossier, 'researchSources' | 'generatedAt'>>(
      structured.text,
      'Failed to generate interview prep dossier.'
    );

    res.json({
      interviewPrep: {
        ...parsed,
        researchSources,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 7. Vercel Cron Endpoint (/api/cron/daily-digest) — Secured via CRON_SECRET bearer header
app.get('/api/cron/daily-digest', async (req: Request, res: Response) => {
  try {
    const expectedSecret = process.env.CRON_SECRET?.trim();
    const isDeployed = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
    if (isDeployed && !expectedSecret) {
      res.status(503).json({ error: 'CRON_SECRET must be configured in Vercel Environment Variables.' });
      return;
    }
    if (expectedSecret) {
      const authHeader = req.headers.authorization ?? '';
      const expectedHeader = `Bearer ${expectedSecret}`;
      if (!safeTimingEqual(authHeader, expectedHeader)) {
        res.status(401).json({ error: 'Unauthorized cron invocation.' });
        return;
      }
    }

    const query = process.env.DAILY_JOB_QUERY || 'Senior Software Engineer';
    const location = process.env.DAILY_JOB_LOCATION || 'Remote';

    const discovered = await discoverJobsWithGemini({
      query,
      location,
      workMode: 'Any',
      portals: ['Greenhouse', 'Lever', 'Ashby', 'YC Work at a Startup'],
      limit: 5,
    });

    res.json({
      ok: true,
      ranAt: new Date().toISOString(),
      query,
      location,
      discoveredCount: discovered.jobs.length,
      jobs: discovered.jobs,
      sources: discovered.sources,
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

// 8. Interactive Daily Automation Run Now (from UI — discovers + optionally auto-evaluates against profile)
app.post('/api/cron/run-now', async (req: Request, res: Response) => {
  try {
    const { profile, maxDailyJobs = 4, autoEvaluate = true, minScoreThreshold = 70 } = req.body ?? {};
    if (!profile) {
      res.status(400).json({ error: 'Career profile is required to run the daily job automation.' });
      return;
    }

    const typedProfile = profile as CareerProfile;
    const primaryQuery =
      typedProfile.preferences?.targetRoles?.filter(Boolean).slice(0, 2).join(' OR ') ||
      typedProfile.headline ||
      'Software Engineer';
    const primaryLocation = typedProfile.preferences?.locations?.[0] || typedProfile.location || 'Remote';

    const discovered = await discoverJobsWithGemini({
      query: primaryQuery,
      location: primaryLocation,
      workMode: typedProfile.preferences?.workMode || 'Any',
      portals: typedProfile.preferences?.targetPortals || [],
      limit: Math.min(Math.max(Number(maxDailyJobs) || 4, 1), 6),
    });

    const evaluatedResults = [];
    for (const job of discovered.jobs) {
      let evaluation: FitEvaluation | undefined;
      if (autoEvaluate) {
        try {
          evaluation = await evaluateJobFit(typedProfile, job);
        } catch {
          evaluation = undefined;
        }
      }
      evaluatedResults.push({
        ...job,
        evaluation,
        meetsThreshold: evaluation ? evaluation.matchScore >= minScoreThreshold : true,
      });
    }

    res.json({
      ranAt: new Date().toISOString(),
      query: primaryQuery,
      location: primaryLocation,
      results: evaluatedResults,
      sources: discovered.sources,
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    res.status(status).json({ error: message });
  }
});

export default app;
