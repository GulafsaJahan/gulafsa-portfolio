import { cvData } from "../data/cvData.js";

const chunks = [
  {
    id: "personal",
    title: "Personal Profile & Contact",
    keywords: [
      "name",
      "who",
      "about",
      "yourself",
      "contact",
      "email",
      "phone",
      "location",
      "noida",
      "summary",
      "experience",
      "years",
      "hire",
    ],
    content: `Name: ${cvData.personal.name}
Role: ${cvData.personal.role}
Location: ${cvData.personal.location}
Email: ${cvData.personal.email}
Phone: ${cvData.personal.phone}
Summary: ${cvData.personal.summary}`,
  },
  {
    id: "skills",
    title: "Technical Skills",
    keywords: [
      "skill",
      "skills",
      "tech",
      "technology",
      "technologies",
      "stack",
      "frontend",
      "backend",
      "database",
      "react",
      "node",
      "mongodb",
      "postgresql",
      "leaflet",
      "websocket",
      "docker",
      "aws",
      "tailwind",
      "redux",
      "rtk",
    ],
    content: cvData.skills
      .map((cat) => `${cat.category}: ${cat.items.join(", ")}`)
      .join("\n"),
  },
  ...cvData.experience.map((exp, idx) => ({
    id: `experience-${idx}`,
    title: `Work Experience: ${exp.role} at ${exp.company}`,
    keywords: [
      "experience",
      "work",
      "job",
      "company",
      "career",
      exp.company.toLowerCase(),
      exp.role.toLowerCase(),
      ...exp.technologies.map((t) => t.toLowerCase()),
    ],
    content: `${exp.role} at ${exp.company}, ${exp.location} (${exp.period})
Highlights:
${exp.highlights.map((h) => `- ${h}`).join("\n")}
Technologies: ${exp.technologies.join(", ")}`,
  })),
  ...cvData.projects.map((proj, idx) => ({
    id: `project-${idx}`,
    title: `Project: ${proj.title}`,
    keywords: [
      "project",
      "projects",
      proj.title.toLowerCase(),
      proj.subtitle.toLowerCase(),
      proj.category.toLowerCase(),
      ...proj.techStack.map((t) => t.toLowerCase()),
    ],
    content: `Project: ${proj.title} (${proj.subtitle})
Category: ${proj.category}
Key Contributions:
${proj.highlights.map((h) => `- ${h}`).join("\n")}
Tech Stack: ${proj.techStack.join(", ")}`,
  })),
  {
    id: "education",
    title: "Education & Certifications",
    keywords: [
      "education",
      "degree",
      "college",
      "university",
      "bca",
      "diploma",
      "school",
      "certification",
      "certifications",
      "ducat",
      "mern",
    ],
    content: `Education:
${cvData.education.map((e) => `- ${e.degree} — ${e.institution}`).join("\n")}

Certifications:
${cvData.certifications
  .map((c) => `- ${c.title} (${c.issuer}${c.year ? `, ${c.year}` : ""})`)
  .join("\n")}`,
  },
];

export function retrieveRelevantContext(query) {
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);

  const scored = chunks.map((chunk) => {
    let score = 0;
    for (const token of tokens) {
      if (chunk.keywords.some((kw) => kw.includes(token))) score += 3;
      if (chunk.content.toLowerCase().includes(token)) score += 1;
    }
    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const selected = new Map();
  const personal = chunks.find((c) => c.id === "personal");
  if (personal) selected.set(personal.id, personal);

  for (const item of scored.slice(0, 5)) {
    selected.set(item.chunk.id, item.chunk);
  }

  return Array.from(selected.values())
    .map((c) => `### ${c.title}\n${c.content}`)
    .join("\n\n");
}
