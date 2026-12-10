export interface LearningPreferences {
  experienceLevel?: string | null;
  focusAreas?: string[];
  interviewTimeline?: string | null;
  targetRole?: string | null;
}

const problems = [
  { problemId: "url-shortener", title: "Design a URL shortener" },
  { problemId: "pastebin", title: "Design Pastebin" },
  { problemId: "rate-limiter", title: "Design a rate limiter" },
];

export const getPracticeSuggestions = (preferences?: LearningPreferences | null) => {
  const focus = preferences?.focusAreas ?? [];
  const storageFirst = focus.includes("Data modeling") || focus.includes("APIs");
  const reliabilityFirst = preferences?.experienceLevel !== "Beginner" &&
    (focus.includes("Reliability") || preferences?.experienceLevel === "Staff+");
  return {
    title: storageFirst ? "Backend foundations" : reliabilityFirst ? "Reliability practice" : "Core system design",
    lessons: reliabilityFirst ? [problems[2], problems[0], problems[1]]
      : storageFirst ? [problems[1], problems[0], problems[2]] : problems,
  };
};
