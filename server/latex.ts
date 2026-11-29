import type { CareerProfile, TailoredResumeData } from '../src/types.ts';

function escapeLatex(text: string): string {
  return (text || '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/\$/g, '\\$')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

export function buildLatexResume(
  profile: CareerProfile,
  resume: TailoredResumeData,
  targetRole: string,
  targetCompany: string
): string {
  const contactItems = [
    profile.location && escapeLatex(profile.location),
    profile.email && `\\href{mailto:${profile.email}}{${escapeLatex(profile.email)}}`,
    profile.phone && escapeLatex(profile.phone),
    profile.linkedinUrl && `\\href{${profile.linkedinUrl}}{LinkedIn}`,
    profile.githubUrl && `\\href{${profile.githubUrl}}{GitHub}`,
    profile.portfolioUrl && `\\href{${profile.portfolioUrl}}{Portfolio}`,
  ].filter(Boolean);

  const experienceBlock = resume.experience
    .map((exp) => {
      const bullets = exp.bullets
        .map((b) => `    \\item ${escapeLatex(b)}`)
        .join('\n');
      return `\\textbf{${escapeLatex(exp.role)}} \\hfill ${escapeLatex(exp.dates)} \\\\
\\textit{${escapeLatex(exp.company)}} \\hfill \\textit{${escapeLatex(exp.location)}}
\\begin{itemize}[leftmargin=1.2em, itemsep=2pt, topsep=3pt]
${bullets}
\\end{itemize}
\\vspace{4pt}`;
    })
    .join('\n\n');

  const projectsBlock = resume.projects.length
    ? `\\section*{Selected Projects}
${resume.projects
  .map(
    (proj) =>
      `\\textbf{${escapeLatex(proj.name)}} \\textit{(${escapeLatex(proj.stack)})} --- ${escapeLatex(proj.impact)}\\\\[3pt]`
  )
  .join('\n')}`
    : '';

  const educationBlock = resume.education.length
    ? `\\section*{Education}
${resume.education
  .map(
    (edu) =>
      `\\textbf{${escapeLatex(edu.institution)}} \\hfill ${escapeLatex(edu.year)} \\\\
${escapeLatex(edu.degree)}\\\\[3pt]`
  )
  .join('\n')}`
    : '';

  return `% Tailored Resume for ${escapeLatex(targetRole)} at ${escapeLatex(targetCompany)}
% Compiled with pdflatex or xelatex (ATS-friendly single-column layout)
\\documentclass[10.5pt,letterpaper]{article}
\\usepackage[margin=0.6in]{geometry}
\\usepackage[hidelinks]{hyperref}
\\usepackage{enumitem}
\\usepackage{titlesec}
\\usepackage{parskip}
\\pagenumbering{gobble}

\\titleformat{\\section*}
  {\\large\\bfseries\\scshape}{}{0em}{}[\\titlerule]
\\titlespacing*{\\section*}{0pt}{10pt}{5pt}

\\begin{document}

\\begin{center}
  {\\LARGE\\bfseries ${escapeLatex(profile.fullName)}}\\\\[4pt]
  {\\small ${contactItems.join(' \\textbar\\ ')}}
\\end{center}

\\section*{Professional Summary}
${escapeLatex(resume.summary)}

\\section*{Technical Skills}
${escapeLatex(resume.coreSkills.join(', '))}

\\section*{Experience}
${experienceBlock}

${projectsBlock}

${educationBlock}

\\end{document}
`;
}
