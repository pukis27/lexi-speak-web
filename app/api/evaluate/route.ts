import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit, isAllowedOrigin } from "@/lib/security";

type CriterionName =
  | "Fluency and Coherence"
  | "Lexical Resource"
  | "Grammatical Range and Accuracy"
  | "Pronunciation";

type CriterionDetail = {
  score: number;
  description: string;
  bandExplanation: string;
  suggestion: string;
};

type EvaluationResponse = {
  fluency_coherence: {
    score: number;
    feedback: string;
  };
  lexical_resource: {
    score: number;
    feedback: string;
  };
  grammar: {
    score: number;
    feedback: string;
  };
  pronunciation: {
    score: number;
    feedback: string;
  };
  overall_band: number;
  summary: string;
};

type GeminiEvaluationResponse = {
  fluency_coherence?: { score?: unknown; feedback?: unknown };
  lexical_resource?: { score?: unknown; feedback?: unknown };
  grammar?: { score?: unknown; feedback?: unknown };
  pronunciation?: { score?: unknown; feedback?: unknown };
  overall_band?: unknown;
  summary?: unknown;
};

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

const RUBRIC: Record<CriterionName, Record<number, string>> = {
  "Fluency and Coherence": {
    9: "Seamless flow with precise cohesion",
    8: "Fluent with minor hesitation",
    7: "Generally coherent",
    6: "Some loss of coherence",
    5: "Frequent hesitation",
  },
  "Lexical Resource": {
    9: "Very wide and precise vocabulary",
    8: "Wide vocabulary",
    7: "Adequate vocabulary",
    6: "Limited vocabulary",
    5: "Very limited vocabulary",
  },
  "Grammatical Range and Accuracy": {
    9: "Consistently accurate with full range",
    8: "Mostly accurate",
    7: "Some errors",
    6: "Frequent errors",
    5: "Major errors",
  },
  Pronunciation: {
    9: "Fully clear and natural throughout",
    8: "Very clear",
    7: "Generally clear",
    6: "Sometimes unclear",
    5: "Hard to understand",
  },
};

const CRITERIA_EXPLANATIONS: Record<CriterionName, Record<number, string>> = {
  "Fluency and Coherence": {
    9: "Highly fluent and well organized; ideas connect smoothly and precisely.",
    8: "Generally fluent with only occasional hesitation; ideas are well linked.",
    7: "Able to speak at length, with some pauses/self-correction, but still coherent.",
    6: "Can continue speaking, but pauses and repetition sometimes affect flow.",
    5: "Limited fluency; frequent hesitation and repetition reduce coherence.",
  },
  "Lexical Resource": {
    9: "Very wide, precise, and flexible vocabulary across contexts.",
    8: "Wide and fairly flexible vocabulary; word choice errors are rare.",
    7: "Adequate vocabulary with some attempts at less common words, though errors remain.",
    6: "Sufficient vocabulary to explain ideas, but accuracy and precision are not consistent.",
    5: "Limited vocabulary range and noticeable word-choice errors.",
  },
  "Grammatical Range and Accuracy": {
    9: "Very varied sentence structures with almost complete accuracy.",
    8: "Wide range of structures, with minor errors that do not cause much disruption.",
    7: "Uses complex structures, but there are still some grammar mistakes.",
    6: "A mix of simple and complex sentences exists, but flexibility and accuracy are limited.",
    5: "Mostly simple sentences, with frequent grammar errors.",
  },
  Pronunciation: {
    9: "Pronunciation is very clear and natural, with almost no impact on understanding.",
    8: "Pronunciation is generally clear, with only minor occasional issues.",
    7: "Mostly understandable, though there are a few mispronunciations.",
    6: "Still understandable, but pronunciation errors are noticeable.",
    5: "Pronunciation issues appear often and begin to reduce clarity.",
  },
};

const RUBRIC_BANDS = [5, 6, 7, 8, 9] as const;

function criterionSuggestion(criteria: CriterionName, score: number): string {
  if (criteria === "Fluency and Coherence") {
    if (score >= 7) return "Keep a steady speaking rhythm; add transitions like 'however' and 'therefore'.";
    return "Practice a 1-idea + 1-reason + 1-example structure so the flow feels smoother and has fewer pauses.";
  }
  if (criteria === "Lexical Resource") {
    if (score >= 7) return "Add a few idiomatic or less common words to make your expression more precise.";
    return "Build a topical vocabulary bank (education/media/personal) and practice paraphrasing in 2-3 ways.";
  }
  if (criteria === "Grammatical Range and Accuracy") {
    if (score >= 7) return "Vary complex sentences (although/while/which) while keeping tense and agreement accurate.";
    return "Focus on basic errors: subject-verb agreement, tense consistency, and articles/prepositions.";
  }
  if (score >= 7) return "Sharpen word stress and sentence stress so the intonation sounds more natural.";
  return "Practice shadowing for 5-10 minutes daily to improve clarity, rhythm, and key-word pronunciation.";
}

function clampBandHalf(score: number): number {
  const rounded = Math.round(score * 2) / 2;
  if (rounded >= 9) return 9;
  if (rounded <= 5) return 5;
  return rounded;
}

function nearestRubricBand(score: number): 5 | 6 | 7 | 8 | 9 {
  let best = 5 as 5 | 6 | 7 | 8 | 9;
  let diff = Number.POSITIVE_INFINITY;
  for (const band of RUBRIC_BANDS) {
    const currentDiff = Math.abs(score - band);
    if (currentDiff < diff) {
      diff = currentDiff;
      best = band;
    }
  }
  return best;
}

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z']+/g) || []).filter(Boolean);
}

function analyzeAnswers(answers: string[]) {
  const joined = answers.join(" ");
  const lowerJoined = joined.toLowerCase();
  const words = tokenize(joined);
  const totalWords = words.length;
  const uniqueWords = new Set(words).size;
  const avgWordsPerAnswer = totalWords / Math.max(1, answers.length);
  const sentences = joined
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const connectorPatterns = [
    /\bbecause\b/g,
    /\bhowever\b/g,
    /\btherefore\b/g,
    /\bfor example\b/g,
    /\bfor instance\b/g,
    /\balthough\b/g,
    /\bwhile\b/g,
    /\bon the other hand\b/g,
  ];
  const evidencePatterns = [
    /\bfor example\b/g,
    /\bfor instance\b/g,
    /\baccording to\b/g,
    /\bas seen\b/g,
    /\bduring\b/g,
    /\bdata\b/g,
    /\breport\b/g,
    /\bdebate(s)?\b/g,
    /\bcountry|countries|china|tiktok|instagram|twitter|facebook\b/g,
  ];
  const disfluencyPatterns = [
    /\bum\b/g,
    /\buh\b/g,
    /\byou know\b/g,
    /\blike\s+like\b/g,
    /\bhmm\b/g,
    /\bi don't know\b/g,
  ];

  const countMatches = (patterns: RegExp[]): number =>
    patterns.reduce((sum, re) => {
      const matches = lowerJoined.match(re);
      return sum + (matches ? matches.length : 0);
    }, 0);

  const connectorHits = countMatches(connectorPatterns);
  const evidenceHits = countMatches(evidencePatterns);
  const disfluencyHits = countMatches(disfluencyPatterns);

  const veryShortAnswers = answers.filter((a) => tokenize(a).length < 12).length;
  const repeatedWordRatio =
    totalWords > 0 ? 1 - Math.min(1, uniqueWords / Math.max(1, totalWords)) : 1;

  // Rough grammar risk signals from text transcript only.
  const grammarRiskPatterns = [
    /\b(is|are|was|were)\s+\1\b/i,
    /\bthe the\b/i,
    /\b(can|could|will|would)\s+be\s+\w+ed\s+to\b/i,
    /\b(he|she|it)\s+have\b/i,
  ];
  const grammarRiskHits = grammarRiskPatterns.reduce((sum, re) => sum + (re.test(joined) ? 1 : 0), 0);

  return {
    totalWords,
    uniqueWords,
    avgWordsPerAnswer,
    sentenceCount: sentences.length,
    connectorHits,
    evidenceHits,
    disfluencyHits,
    veryShortAnswers,
    repeatedWordRatio,
    grammarRiskHits,
    lexicalDiversity: uniqueWords / Math.max(1, totalWords),
  };
}

function scoreByCriteria(answers: string[]): Record<CriterionName, number> {
  const stats = analyzeAnswers(answers);

  let fluency = 5;
  if (stats.avgWordsPerAnswer >= 18) fluency += 0.5;
  if (stats.avgWordsPerAnswer >= 24) fluency += 0.5;
  if (stats.avgWordsPerAnswer >= 30) fluency += 0.5;
  if (stats.connectorHits >= 2) fluency += 0.5;
  if (stats.connectorHits >= 4) fluency += 0.5;
  if (stats.connectorHits >= 6) fluency += 0.5;
  if (stats.veryShortAnswers >= Math.ceil(answers.length / 2)) fluency -= 0.5;
  if (stats.disfluencyHits >= 2) fluency -= 0.5;

  let lexical = 5;
  if (stats.lexicalDiversity >= 0.38) lexical += 0.5;
  if (stats.lexicalDiversity >= 0.45) lexical += 0.5;
  if (stats.lexicalDiversity >= 0.52) lexical += 0.5;
  if (stats.lexicalDiversity >= 0.68 && stats.totalWords >= 60) lexical += 0.5;
  if (stats.lexicalDiversity >= 0.58) lexical += 0.5;
  if (stats.evidenceHits >= 2) lexical += 0.5;
  if (stats.evidenceHits >= 4) lexical += 0.5;
  if (stats.repeatedWordRatio > 0.62) lexical -= 0.5;

  let grammar = 5;
  if (stats.avgWordsPerAnswer >= 18) grammar += 0.5;
  if (stats.avgWordsPerAnswer >= 24) grammar += 0.5;
  if (stats.avgWordsPerAnswer >= 30) grammar += 0.5;
  if (stats.connectorHits >= 2) grammar += 0.5;
  if (stats.connectorHits >= 4) grammar += 0.5;
  if (stats.evidenceHits >= 3) grammar += 0.5;
  if (stats.grammarRiskHits >= 1) grammar -= 0.5;
  if (stats.grammarRiskHits >= 2) grammar -= 0.5;

  let pronunciation = 6;
  if (stats.disfluencyHits >= 2) pronunciation -= 0.5;
  if (stats.avgWordsPerAnswer < 16) pronunciation -= 0.5;
  if (stats.connectorHits >= 2 && stats.veryShortAnswers === 0) pronunciation += 0.5;
  if (stats.connectorHits >= 4 && stats.veryShortAnswers === 0) pronunciation += 0.5;
  if (stats.avgWordsPerAnswer >= 28 && stats.disfluencyHits === 0) pronunciation += 0.5;

  return {
    "Fluency and Coherence": clampBandHalf(fluency),
    "Lexical Resource": clampBandHalf(lexical),
    "Grammatical Range and Accuracy": clampBandHalf(grammar),
    Pronunciation: clampBandHalf(pronunciation),
  };
}

function scoreAnswers(answers: string[]): {
  detail: Record<CriterionName, CriterionDetail>;
  notes: string[];
  bandScore: number;
  analytics: {
    totalWords: number;
    lexicalDiversity: number;
    avgWordsPerAnswer: number;
    connectorHits: number;
    evidenceHits: number;
    grammarRiskHits: number;
    disfluencyHits: number;
  };
} {
  const criteriaScores = scoreByCriteria(answers);
  const stats = analyzeAnswers(answers);
  const detail = {} as Record<CriterionName, CriterionDetail>;

  (Object.keys(RUBRIC) as CriterionName[]).forEach((criteria) => {
    const score = criteriaScores[criteria];
    const rubricBand = nearestRubricBand(score);
    detail[criteria] = {
      score,
      description: RUBRIC[criteria][rubricBand],
      bandExplanation:
        CRITERIA_EXPLANATIONS[criteria][rubricBand] || "Detailed explanation is not available for this band yet.",
      suggestion: criterionSuggestion(criteria, Math.round(score)),
    };
  });

  const rawOverall =
    (detail["Fluency and Coherence"].score +
      detail["Lexical Resource"].score +
      detail["Grammatical Range and Accuracy"].score +
      detail.Pronunciation.score) /
    4;

  let bandScore = Math.round(rawOverall * 2) / 2;

  // Strict IELTS guardrails: weak grammar/coherence should cap overall score.
  if (detail["Grammatical Range and Accuracy"].score <= 5 || detail["Fluency and Coherence"].score <= 5) {
    bandScore = Math.min(bandScore, 6);
  }
  if (detail["Lexical Resource"].score <= 5) {
    bandScore = Math.min(bandScore, 6.5);
  }

  if (detail["Fluency and Coherence"].score >= 8.5 && detail["Grammatical Range and Accuracy"].score >= 8.5) {
    bandScore = Math.max(bandScore, 8.5);
  }

  if (
    detail["Fluency and Coherence"].score >= 9 &&
    detail["Lexical Resource"].score >= 8.5 &&
    detail["Grammatical Range and Accuracy"].score >= 8.5
  ) {
    bandScore = 9;
  }

  const notes = (Object.keys(detail) as CriterionName[]).map(
    (criteria) => `${criteria}: ${detail[criteria].suggestion}`
  );

  return {
    detail,
    notes,
    bandScore,
    analytics: {
      totalWords: stats.totalWords,
      lexicalDiversity: Number(stats.lexicalDiversity.toFixed(3)),
      avgWordsPerAnswer: Number(stats.avgWordsPerAnswer.toFixed(1)),
      connectorHits: stats.connectorHits,
      evidenceHits: stats.evidenceHits,
      grammarRiskHits: stats.grammarRiskHits,
      disfluencyHits: stats.disfluencyHits,
    },
  };
}

function summaryFromScores(detail: Record<CriterionName, CriterionDetail>, bandScore: number): string {
  const ranked = (Object.entries(detail) as Array<[CriterionName, CriterionDetail]>).sort(
    (left, right) => left[1].score - right[1].score
  );

  const weakest = ranked[0];
  const strongest = ranked[ranked.length - 1];
  const weaknessNote = weakest[1].score <= 6.5 ? `Your biggest issue is ${weakest[0].toLowerCase()} because ${weakest[1].suggestion || weakest[1].description}` : `Your scores are fairly balanced, but ${weakest[0].toLowerCase()} still needs more control.`;
  const strengthNote = strongest[1].score >= 7.5 ? `${strongest[0]} is your strongest area.` : `None of the criteria is strong enough to offset the weaker parts.`;

  return `Overall band ${bandScore.toFixed(1)}. ${weaknessNote} ${strengthNote}`;
}

function resolveGeminiApiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  return key || null;
}

function resolveGeminiModel(): string {
  return (process.env.GEMINI_MODEL || "gemini-1.5-flash").trim() || "gemini-1.5-flash";
}

function joinCandidateResponse(answers: string[]): string {
  return answers
    .map((answer, index) => `Candidate response ${index + 1}: ${String(answer).trim()}`)
    .join("\n\n");
}

function clampScore(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const rounded = Math.round(numeric * 2) / 2;
  return Math.max(0, Math.min(9, rounded));
}

function cleanText(value: unknown): string {
  return String(value ?? "").trim();
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1);
  }

  return trimmed;
}

function normalizeGeminiResponse(payload: GeminiEvaluationResponse): EvaluationResponse | null {
  const fluency = payload.fluency_coherence;
  const lexical = payload.lexical_resource;
  const grammar = payload.grammar;
  const pronunciation = payload.pronunciation;
  const overall = clampScore(payload.overall_band);

  if (!fluency || !lexical || !grammar || !pronunciation || !overall) {
    return null;
  }

  return {
    fluency_coherence: {
      score: clampScore(fluency.score),
      feedback: cleanText(fluency.feedback),
    },
    lexical_resource: {
      score: clampScore(lexical.score),
      feedback: cleanText(lexical.feedback),
    },
    grammar: {
      score: clampScore(grammar.score),
      feedback: cleanText(grammar.feedback),
    },
    pronunciation: {
      score: clampScore(pronunciation.score),
      feedback: cleanText(pronunciation.feedback),
    },
    overall_band: overall,
    summary: cleanText(payload.summary),
  };
}

function buildGeminiPrompt(answers: string[]): string {
  const transcript = joinCandidateResponse(answers);

  return [
    "You are a certified IELTS Speaking examiner.",
    "Evaluate the candidate's response using official IELTS band descriptors (Band 0-9).",
    "Be strict and objective. Do NOT be lenient.",
    "Score the following criteria:",
    "1. Fluency and Coherence",
    "2. Lexical Resource (Vocabulary)",
    "3. Grammatical Range and Accuracy",
    "4. Pronunciation",
    "Instructions:",
    "- Use official IELTS scoring standards",
    "- Give realistic band scores (can be decimals like 6.5, 7.0)",
    "- Identify specific mistakes",
    "- Explain feedback clearly and simply (as if explaining to a student)",
    "- Point out grammar mistakes and suggest corrections",
    "- Comment on fluency (pauses, repetition, hesitation)",
    "- Comment on vocabulary (simple, varied, advanced, etc.)",
    "- Pronunciation should be judged conservatively from the spoken response; if only text is available, estimate it from fluency and clarity cues and do not overstate it",
    "Return ONLY valid JSON with this exact format:",
    '{',
    '  "fluency_coherence": { "score": 0, "feedback": "" },',
    '  "lexical_resource": { "score": 0, "feedback": "" },',
    '  "grammar": { "score": 0, "feedback": "" },',
    '  "pronunciation": { "score": 0, "feedback": "" },',
    '  "overall_band": 0,',
    '  "summary": ""',
    '}',
    "Candidate Response:",
    `"""${transcript}"""`,
  ].join("\n");
}

async function evaluateWithGemini(answers: string[]): Promise<EvaluationResponse | null> {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) return null;

  const model = resolveGeminiModel();
  const response = await fetch(`${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: buildGeminiPrompt(answers) }],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        topP: 0.8,
        maxOutputTokens: 1024,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini evaluation failed (${response.status}): ${errText}`);
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const raw = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("\n") || "";
  const jsonText = extractJsonText(raw);
  if (!jsonText) return null;

  try {
    const parsed = JSON.parse(jsonText) as GeminiEvaluationResponse;
    return normalizeGeminiResponse(parsed);
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ message: "Origin not allowed" }, { status: 403 });
  }

  const rateLimit = enforceRateLimit(request, "evaluate", { max: 30, windowMs: 60_000 });
  if (!rateLimit.ok) {
    return NextResponse.json(
      { message: "Too many requests. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
    );
  }

  try {
    const body = await request.json();
    const answers = Array.isArray(body?.answers) ? body.answers.map(String) : [];

    if (!answers.length) {
      return NextResponse.json({ message: "answers cannot be empty" }, { status: 400 });
    }

    const geminiResponse = await evaluateWithGemini(answers).catch(() => null);
    const response = geminiResponse || (() => {
      const scored = scoreAnswers(answers);
      return {
        fluency_coherence: {
          score: scored.detail["Fluency and Coherence"].score,
          feedback: scored.detail["Fluency and Coherence"].suggestion,
        },
        lexical_resource: {
          score: scored.detail["Lexical Resource"].score,
          feedback: scored.detail["Lexical Resource"].suggestion,
        },
        grammar: {
          score: scored.detail["Grammatical Range and Accuracy"].score,
          feedback: scored.detail["Grammatical Range and Accuracy"].suggestion,
        },
        pronunciation: {
          score: scored.detail.Pronunciation.score,
          feedback: scored.detail.Pronunciation.suggestion,
        },
        overall_band: scored.bandScore,
        summary: summaryFromScores(scored.detail, scored.bandScore),
      } satisfies EvaluationResponse;
    })();

    return NextResponse.json(response);
  } catch {
    return NextResponse.json({ message: "Invalid request body" }, { status: 400 });
  }
}
