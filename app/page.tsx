"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { InfoIcon } from "lucide-react";
import { Button as MovingBorderButton } from "@/components/ui/moving-border";
import { LampContainer } from "@/components/ui/lamp";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

type AppStage = "onboarding" | "level-test" | "dashboard" | "practice";
type BubbleRole = "ai" | "user" | "system";
type UserLevel = "beginner" | "intermediate" | "advanced";
type TestType = "writing" | "speaking";

type Bubble = {
  id: string;
  role: BubbleRole;
  text: string;
};

type EvaluateResult = {
  fluency_coherence: { score: number; feedback: string };
  lexical_resource: { score: number; feedback: string };
  grammar: { score: number; feedback: string };
  pronunciation: { score: number; feedback: string };
  overall_band: number;
  summary: string;
};

type RecordingInsight = {
  overallPercent: number;
  message: string;
  cards: Array<{ title: string; percent: number; feedback: string }>;
};

const TARGET_TURNS = 10;

const TOPICS = [
  "work and study",
  "technology in education",
  "travel experiences",
  "environment and cities",
];

function makeId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function countWords(text: string): number {
  return (text.match(/[A-Za-z0-9'-]+/g) || []).length;
}

function normalizeScore(raw: unknown, fallback = 6): number {
  const n = Number(raw);
  if (Number.isNaN(n)) return fallback;
  return Math.max(0, Math.min(9, n));
}

function normalizeEvaluate(payload: unknown): EvaluateResult {
  const p = (payload || {}) as Record<string, unknown>;
  const fluency = (p.fluency_coherence || {}) as Record<string, unknown>;
  const lexical = (p.lexical_resource || {}) as Record<string, unknown>;
  const grammar = (p.grammar || {}) as Record<string, unknown>;
  const pronunciation = (p.pronunciation || {}) as Record<string, unknown>;

  return {
    fluency_coherence: {
      score: normalizeScore(fluency.score, 6),
      feedback: String(fluency.feedback || "Improve coherence with clearer transitions."),
    },
    lexical_resource: {
      score: normalizeScore(lexical.score, 6),
      feedback: String(lexical.feedback || "Use more precise and varied vocabulary."),
    },
    grammar: {
      score: normalizeScore(grammar.score, 6),
      feedback: String(grammar.feedback || "Use a wider range of structures accurately."),
    },
    pronunciation: {
      score: normalizeScore(pronunciation.score, 6),
      feedback: String(pronunciation.feedback || "Improve stress and sentence rhythm."),
    },
    overall_band: normalizeScore(p.overall_band, 6),
    summary: String(p.summary || "Keep practicing to raise your speaking band."),
  };
}

export default function Home() {
  const [stage, setStage] = useState<AppStage>("onboarding");
  const [name, setName] = useState("Davina");
  const [nameDraft, setNameDraft] = useState("Davina");
  const [nativeLanguage, setNativeLanguage] = useState<string>("Indonesian");
  const [practiceInEnglish, setPracticeInEnglish] = useState<boolean | null>(null);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [motivation, setMotivation] = useState<string>("For travel");
  const [onboardingStep, setOnboardingStep] = useState(1);
  const [userLevel, setUserLevel] = useState<UserLevel>("intermediate");
  const [testType, setTestType] = useState<TestType>("writing");
  const [testContent, setTestContent] = useState("");
  const [testPrompt, setTestPrompt] = useState("");
  const [testResponse, setTestResponse] = useState("");
  const [levelTestBubbles, setLevelTestBubbles] = useState<Bubble[]>([]);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [goalMinutes, setGoalMinutes] = useState(15);
  const [analysisTab, setAnalysisTab] = useState<"report" | "recording">("report");
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState("");
  const [questions, setQuestions] = useState<string[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [chatBubbles, setChatBubbles] = useState<Bubble[]>([]);
  const [answers, setAnswers] = useState<string[]>([]);
  const [latestRecordingTranscript, setLatestRecordingTranscript] = useState("");
  const [latestRecordingDuration, setLatestRecordingDuration] = useState<number | null>(null);
  const [latestRecordingInsight, setLatestRecordingInsight] = useState<RecordingInsight | null>(null);
  const [result, setResult] = useState<EvaluateResult | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordStartRef = useRef(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const speechSynthesisRef = useRef<SpeechSynthesisUtterance | null>(null);

  const progressPercent = useMemo(() => {
    if (!questions.length) return 0;
    return Math.min(100, ((questionIndex + 1) / Math.max(1, questions.length)) * 100);
  }, [questionIndex, questions.length]);

  const recordingScorePercent = useMemo(() => {
    if (!result) return 0;
    return Math.round((result.overall_band / 9) * 100);
  }, [result]);

  const gaugeAngle = useMemo(() => {
    if (!result) return 0;
    return Math.min(180, recordingScorePercent * 1.8);
  }, [recordingScorePercent, result]);

  const analysisCards = useMemo(() => {
    if (!result) return [] as Array<{ title: string; percent: number; feedback: string }>;

    return [
      { title: "Grammar", percent: Math.round((result.grammar.score / 9) * 100), feedback: result.grammar.feedback },
      { title: "Fluency", percent: Math.round((result.fluency_coherence.score / 9) * 100), feedback: result.fluency_coherence.feedback },
      { title: "Vocabulary", percent: Math.round((result.lexical_resource.score / 9) * 100), feedback: result.lexical_resource.feedback },
      { title: "Pronunciation", percent: Math.round((result.pronunciation.score / 9) * 100), feedback: result.pronunciation.feedback },
    ];
  }, [result]);

  const currentQuestion = questions[questionIndex] || "";

  const speakText = (text: string) => {
    if (isMuted) return;
    if (!("speechSynthesis" in window)) {
      console.warn("Speech Synthesis not supported");
      return;
    }

    window.speechSynthesis.cancel();
    setIsSpeaking(true);

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 1;
    utterance.lang = onboardingLocale === "es" ? "es-ES" : "en-US";

    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    speechSynthesisRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  };

  const stopSpeaking = () => {
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  };

  const onboardingLocale = useMemo(() => {
    if (nativeLanguage === "Spanish") {
      if (onboardingStep >= 3 && practiceInEnglish === true) return "en";
      return "es";
    }

    return "en";
  }, [nativeLanguage, onboardingStep, practiceInEnglish]);

  const tOnboarding = useMemo(() => {
    const en = {
      greet: "Hi, I'm Lexa 👋 I'm here to help you practice speaking English.",
      nativeQ: "What is your native language?",
      modeQ: "Would you like to practice in your native language or English?",
      nameQ: "You can call me Lexa. What's your name?",
      phoneQ: "What's your phone number?",
      motivationQ: "Why are you learning English?",
      done: "You're all set! Let's start your speaking journey 🚀",
      keepNative: `Keep ${nativeLanguage}`,
      switchEnglish: "Switch to English",
    };

    const es = {
      greet: "Hola, soy Lexa 👋 Estoy aqui para ayudarte a practicar ingles.",
      nativeQ: "Cual es tu idioma nativo?",
      modeQ: "Te gustaria practicar en tu idioma nativo o en ingles?",
      nameQ: "Puedes llamarme Lexa. Como te llamas?",
      phoneQ: "Cual es tu numero de telefono?",
      motivationQ: "Por que estas aprendiendo ingles?",
      done: "Listo! Empecemos tu viaje para hablar ingles 🚀",
      keepNative: `Mantener ${nativeLanguage}`,
      switchEnglish: "Cambiar a ingles",
    };

    return onboardingLocale === "es" ? es : en;
  }, [nativeLanguage, onboardingLocale]);

  const buildRecordingInsight = (transcript: string, durationSeconds: number): RecordingInsight => {
    const words = Math.max(1, countWords(transcript));
    const uniqueWords = new Set(transcript.toLowerCase().match(/[a-z0-9'-]+/g) || []).size;
    const sentenceCount = Math.max(1, (transcript.match(/[.!?]/g) || []).length);
    const wordsPerMinute = Math.round((words / Math.max(1, durationSeconds)) * 60);
    const lexicalDensity = uniqueWords / words;

    const fluency = Math.max(45, Math.min(95, Math.round(100 - Math.abs(125 - wordsPerMinute) * 0.9)));
    const grammar = Math.max(40, Math.min(95, Math.round(50 + sentenceCount * 8 + (transcript.includes("because") ? 8 : 0))));
    const vocabulary = Math.max(42, Math.min(95, Math.round(45 + lexicalDensity * 55)));
    const pronunciation = Math.max(48, Math.min(95, Math.round(55 + (words > 40 ? 15 : words > 20 ? 10 : 5))));
    const overallPercent = Math.round((fluency + grammar + vocabulary + pronunciation) / 4);
    const percentile = Math.max(60, Math.min(99, Math.round(70 + overallPercent * 0.28)));

    return {
      overallPercent,
      message: `Awesome! You performed better than ${percentile}% people!`,
      cards: [
        { title: "Grammar", percent: grammar, feedback: "Good going! Keep sentence structures varied." },
        { title: "Fluency", percent: fluency, feedback: "Flow is improving. Keep your pace steady." },
        { title: "Vocabulary", percent: vocabulary, feedback: "Use more topic-specific words for higher band." },
        { title: "Pronunciation", percent: pronunciation, feedback: "Clear enough. Stress key words more naturally." },
      ],
    };
  };

  const onboardingConversation = useMemo(() => {
    const rows: Array<{ role: BubbleRole; text: string }> = [];

    rows.push({ role: "ai", text: tOnboarding.greet });
    rows.push({ role: "ai", text: tOnboarding.nativeQ });

    if (onboardingStep >= 2) {
      rows.push({ role: "user", text: nativeLanguage || "Indonesian" });
      rows.push({ role: "ai", text: tOnboarding.modeQ });
    }

    if (onboardingStep >= 3) {
      rows.push({ role: "user", text: practiceInEnglish ? tOnboarding.switchEnglish : tOnboarding.keepNative });
      rows.push({ role: "ai", text: tOnboarding.nameQ });
    }

    if (onboardingStep >= 4) {
      rows.push({ role: "user", text: nameDraft.trim() || "Davina" });
      rows.push({ role: "ai", text: tOnboarding.phoneQ });
    }

    if (onboardingStep >= 5) {
      rows.push({ role: "user", text: phoneDraft.trim() || "-" });
      rows.push({ role: "ai", text: tOnboarding.motivationQ });
    }

    if (onboardingStep >= 6) {
      rows.push({ role: "user", text: motivation });
      rows.push({ role: "ai", text: tOnboarding.done });
    }

    return rows;
  }, [motivation, nameDraft, nativeLanguage, onboardingStep, phoneDraft, practiceInEnglish, tOnboarding]);

  const latestAiMessage = useMemo(() => {
    for (let index = onboardingConversation.length - 1; index >= 0; index -= 1) {
      const item = onboardingConversation[index];
      if (item?.role === "ai") return item.text;
    }
    return "";
  }, [onboardingConversation]);

  useEffect(() => {
    if (stage !== "onboarding" || isMuted) return;

    const message = latestAiMessage;
    if (!message.trim() || !("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.volume = 1;
    utterance.lang = "en-US";
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    setIsSpeaking(true);
    speechSynthesisRef.current = utterance;
    window.speechSynthesis.speak(utterance);

    return () => {
      window.speechSynthesis.cancel();
    };
  }, [isMuted, latestAiMessage, stage]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chatBubbles, result]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!error) return;

    const timeoutId = window.setTimeout(() => {
      setError("");
    }, 3200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [error]);

  const errorToast = error ? (
    <div style={{ position: "fixed", right: "20px", bottom: "20px", zIndex: 1000, width: "min(92vw, 420px)" }}>
      <Alert variant="destructive" className="border-red-300 bg-white/95 shadow-lg backdrop-blur-sm">
        <InfoIcon className="size-4" />
        <AlertTitle>Lengkapi dulu ya</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    </div>
  ) : null;

  const appendBubble = (role: BubbleRole, text: string) => {
    setChatBubbles((prev) => [...prev, { id: makeId(), role, text }]);
  };

  const appendLevelTestBubble = (role: BubbleRole, text: string) => {
    setLevelTestBubbles((prev) => [...prev, { id: makeId(), role, text }]);
  };

  const buildLevelPrompt = (level: UserLevel, learnerName: string) => {
    if (level === "beginner") {
      return {
        type: "writing" as TestType,
        intro: `Great ${learnerName}! We will start with a beginner writing task.`,
        prompt: "Write 4-6 simple sentences about your daily routine. Use present simple tense.",
        helper: "Type your response below:",
      };
    }

    if (level === "advanced") {
      return {
        type: "speaking" as TestType,
        intro: `Excellent ${learnerName}! Let's do an advanced speaking challenge.`,
        prompt: "Discuss how technology changes daily routines, then compare one benefit and one drawback with a real example.",
        helper: "Press Record and deliver a structured answer:",
      };
    }

    return {
      type: "speaking" as TestType,
      intro: `Great ${learnerName}! Let's assess your level with an intermediate speaking test.`,
      prompt: "Tell me about your daily routine. What do you do in the morning, afternoon, and evening?",
      helper: "Press Record and speak your answer:",
    };
  };

  const startLevelTest = async () => {
    setLevelTestBubbles([]);
    setTestResponse("");
    setTestPrompt("");
    setLatestRecordingTranscript("");
    setLatestRecordingDuration(null);
    setError("");

    appendLevelTestBubble("ai", "Choose your current difficulty level first.");
    appendLevelTestBubble("system", "Beginner, Intermediate, or Advanced?");
  };

  const handleLevelSelection = (level: UserLevel) => {
    setUserLevel(level);
    const nextName = nameDraft.trim() || name;
    const config = buildLevelPrompt(level, nextName);
    setTestType(config.type);
    setTestPrompt(config.prompt);
    setTestResponse("");
    setLatestRecordingTranscript("");
    setLatestRecordingDuration(null);
    setError("");

    setLevelTestBubbles([
      { id: makeId(), role: "user", text: level[0].toUpperCase() + level.slice(1) },
      { id: makeId(), role: "ai", text: config.intro },
      { id: makeId(), role: "ai", text: config.prompt },
      { id: makeId(), role: "system", text: config.helper },
    ]);
  };

  const submitLevelTestResponse = async (response: string) => {
    if (!response.trim()) {
      setError("Please provide an answer before continuing.");
      return;
    }

    setTestResponse(response);
    appendLevelTestBubble("user", response);
    appendLevelTestBubble("system", "Assessing your level...");

    // Simulate assessment
    setTimeout(() => {
      const wordCount = response.split(/\s+/).length;
      
      if (testType === "writing") {
        appendLevelTestBubble("ai", `Excellent! I can see you have a good grasp of English. You're ready to start your personalized practice.`);
        appendLevelTestBubble("system", "You're all set! Let's start your speaking journey 🚀");
      } else {
        appendLevelTestBubble("ai", `Great job! Your fluency seems solid. You're ready for our practice sessions.`);
        appendLevelTestBubble("system", "You're all set! Let's start your speaking journey 🚀");
      }

      setTimeout(() => {
        setStage("dashboard");
      }, 1500);
    }, 2000);
  };

  const startSession = async () => {
    setLoadingQuestions(true);
    setError("");

    try {
      const topic = TOPICS[Math.floor(Math.random() * TOPICS.length)] || "daily life";
      const response = await fetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "custom_topic", customTopic: topic, count: TARGET_TURNS }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(payload?.message || "Failed to generate questions"));

      const generated = Array.isArray(payload?.questions) ? payload.questions.map(String).filter(Boolean) : [];
      const fallback = Array.from({ length: TARGET_TURNS }).map(
        (_, index) => `Question ${index + 1}: What is your opinion about ${topic}?`
      );

      const nextQuestions = generated.length ? generated : fallback;
      setQuestions(nextQuestions);
      setQuestionIndex(0);
      setAnswers([]);
      setResult(null);
      setLatestRecordingInsight(null);
      setAnalysisTab("report");
      setLatestRecordingTranscript("");
      setLatestRecordingDuration(null);
      setChatBubbles([{ id: makeId(), role: "ai", text: nextQuestions[0] }]);
      setStage("practice");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start practice");
    } finally {
      setLoadingQuestions(false);
    }
  };

  const transcribeAudio = async (audioBlob: Blob, durationSeconds: number): Promise<string> => {
    const formData = new FormData();
    formData.append("audio", new File([audioBlob], "answer.webm", { type: audioBlob.type || "audio/webm" }));
    formData.append("language", "en");
    formData.append("durationSeconds", String(durationSeconds));

    const response = await fetch("/api/transcribe", { method: "POST", body: formData });
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(String(payload?.message || "Transcription failed"));
    }

    return String(payload?.polishedTranscript || payload?.transcript || "").trim();
  };

  const evaluateSession = async (finalAnswers: string[]) => {
    setEvaluating(true);
    try {
      const response = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: finalAnswers }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(payload?.message || "Evaluation failed"));

      const normalized = normalizeEvaluate(payload);
      setResult(normalized);
      setAnalysisTab("report");
      appendBubble("system", `Session finished. IELTS band ${normalized.overall_band.toFixed(1)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to evaluate session");
    } finally {
      setEvaluating(false);
    }
  };

  const handlePracticeTranscript = async (transcript: string) => {
    appendBubble("user", transcript);

    const nextAnswers = [...answers, transcript];
    setAnswers(nextAnswers);

    const nextIndex = questionIndex + 1;

    if (nextIndex >= TARGET_TURNS) {
      appendBubble("ai", "You have completed 10 activities. Showing your IELTS result now.");
      await evaluateSession(nextAnswers);
      return;
    }

    try {
      const followRes = await fetch("/api/followup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "validate",
          question: currentQuestion,
          answer: transcript,
          expectedComponents: ["claim", "reason", "example", "rebuttal", "qualifier"],
        }),
      });

      const followPayload = await followRes.json().catch(() => ({}));
      if (!followRes.ok) throw new Error(String(followPayload?.message || "Followup failed"));

      if (Boolean(followPayload?.isMastered)) {
        appendBubble("ai", "Great work. Toulmin structure is complete, showing your IELTS result now.");
        await evaluateSession(nextAnswers);
        return;
      }

      const guidedQuestion = String(followPayload?.challenge || followPayload?.feedback || "").trim();
      const nextQuestion = guidedQuestion || questions[nextIndex] || "Can you explain your point with one concrete example?";
      setQuestionIndex(nextIndex);
      appendBubble("ai", nextQuestion);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate followup");
      const fallbackQuestion = questions[nextIndex] || "Can you explain your point with one concrete example?";
      setQuestionIndex(nextIndex);
      appendBubble("ai", fallbackQuestion);
    }
  };

  const startRecording = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        const duration = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });

        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;

        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }

        setRecording(false);
        setRecordSeconds(0);

        if (blob.size === 0) {
          setError("Audio is empty. Please record again.");
          return;
        }

        setTranscribing(true);
        try {
          const transcript = await transcribeAudio(blob, duration);
          if (!transcript) {
            setError("The audio is not clear enough.");
            return;
          }

          setLatestRecordingTranscript(transcript);
          setLatestRecordingDuration(duration);
          setLatestRecordingInsight(buildRecordingInsight(transcript, duration));
          setAnalysisTab("recording");
          await handlePracticeTranscript(transcript);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Transcription failed");
        } finally {
          setTranscribing(false);
        }
      };

      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      recordStartRef.current = Date.now();
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setError("Microphone is unavailable or permission was denied.");
    }
  };

  const stopRecording = () => {
    if (!recorderRef.current || recorderRef.current.state === "inactive") return;
    recorderRef.current.stop();
  };

  const resetPractice = () => {
    setQuestions([]);
    setQuestionIndex(0);
    setAnswers([]);
    setChatBubbles([]);
    setResult(null);
    setLatestRecordingInsight(null);
    setLatestRecordingTranscript("");
    setLatestRecordingDuration(null);
    setStage("dashboard");
  };

  if (stage === "onboarding") {
    return (
      <LampContainer>
        <main className="page-shell">
          <section className="onboarding-shell" style={{ maxWidth: "100%", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", padding: "0 20px" }}>
            <div className="onboarding-topbar" style={{ width: "100%", maxWidth: "1200px" }}>
              <div className="topbar-brand">
                <div className="brand-dot">L</div>
                <span>Lexa</span>
              </div>
              <div className="topbar-step">STEP {onboardingStep} OF 6</div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", margin: "0.75rem 0 1.5rem", width: "100%", maxWidth: "1200px" }}>
              <div className="topbar-step-line" style={{ width: `${Math.max(22, (onboardingStep / 6) * 100)}%` }} />
            </div>

            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "1.25rem", width: "100%", maxWidth: "1200px" }}>
              <div style={{ textAlign: "center", width: "100%" }}>
                <p className="kicker">Let's get started!</p>
                <h1>Let's Learn Together</h1>
                <p>Your personal speaking companion is ready.</p>
              </div>

              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.75rem" }}>
                <button
                  type="button"
                  onClick={() => {
                    setIsMuted(false);
                    speakText(latestAiMessage);
                  }}
                  style={{
                    width: "120px",
                    height: "120px",
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #f5ecec 0%, #f0dada 100%)",
                    border: "4px solid #c94f57",
                    display: "grid",
                    placeItems: "center",
                    fontSize: "3rem",
                    position: "relative",
                    boxShadow: "0 10px 22px rgba(174, 63, 69, 0.12)",
                    cursor: "pointer",
                    transform: isSpeaking ? "scale(1.04)" : "scale(1)",
                    transition: "transform 0.2s ease",
                  }}
                >
                  👩‍🦱
                  <div style={{
                    position: "absolute",
                    bottom: "10px",
                    right: "14px",
                    width: "14px",
                    height: "14px",
                    borderRadius: "50%",
                    background: "#7ee2c1",
                    border: "2px solid white",
                  }} />
                </button>

                <div style={{ display: "flex", gap: "0.4rem", height: "10px" }}>
                  <span style={{ width: "8px", height: "8px", borderRadius: "999px", background: "#f0cdd1", animation: "pulse 1.3s infinite" }} />
                  <span style={{ width: "8px", height: "8px", borderRadius: "999px", background: "#e1b4b9", animation: "pulse 1.3s 0.15s infinite" }} />
                  <span style={{ width: "8px", height: "8px", borderRadius: "999px", background: "#f0cdd1", animation: "pulse 1.3s 0.3s infinite" }} />
                </div>
              </div>

              <div className="chat-thread onboarding-thread" style={{ width: "100%", maxWidth: "760px", display: "flex", flexDirection: "column", gap: "0.7rem", margin: "1rem 0", padding: "1rem" }}>
                {onboardingConversation.map((item, index) => (
                  <div
                    key={`${item.role}-${index}`}
                    style={{ display: "flex", justifyContent: item.role === "user" ? "flex-end" : "flex-start" }}
                  >
                    <div
                      className={`bubble ${item.role}`}
                      style={{
                        maxWidth: "600px",
                        textAlign: "left",
                        background: item.role === "user" ? "#ae3f45" : undefined,
                        color: item.role === "user" ? "#fff" : undefined,
                        border: item.role === "user" ? "1px solid #ae3f45" : undefined,
                      }}
                    >
                      {item.text}
                    </div>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>

              {onboardingStep === 1 ? (
                <div style={{ width: "100%", maxWidth: "600px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "0.9rem" }}>
                  {["Indonesian", "Spanish", "English", "Other"].map((choice) => {
                    const active = nativeLanguage === choice;
                    return (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => {
                          setNativeLanguage(choice);
                          if (error) setError("");
                        }}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          width: "100%",
                          padding: "1rem 1.1rem",
                          borderRadius: "14px",
                          border: active ? "2px solid #ae3f45" : "1px solid #edc8c8",
                          background: active ? "#fff6f6" : "rgba(255,255,255,0.72)",
                          color: "#2f1d24",
                          fontWeight: 600,
                          textAlign: "left",
                          boxShadow: active ? "0 10px 24px rgba(174, 63, 69, 0.10)" : "none",
                        }}
                      >
                        <span>{choice}</span>
                        <span style={{ width: "20px", height: "20px", borderRadius: "999px", border: "1px solid #d9b8bb", display: "grid", placeItems: "center", color: active ? "#ae3f45" : "#b08f95" }}>
                          {active ? "●" : "○"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {onboardingStep === 2 ? (
                <div style={{ width: "100%", maxWidth: "600px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "0.9rem" }}>
                  {[
                    { label: tOnboarding.keepNative, value: false },
                    { label: tOnboarding.switchEnglish, value: true },
                  ].map((option) => {
                    const active = practiceInEnglish === option.value;
                    return (
                      <button
                        key={option.label}
                        type="button"
                        onClick={() => {
                          setPracticeInEnglish(option.value);
                          if (error) setError("");
                        }}
                        style={{
                          padding: "1rem 1.1rem",
                          borderRadius: "14px",
                          border: active ? "2px solid #ae3f45" : "1px solid #edc8c8",
                          background: active ? "#fff6f6" : "rgba(255,255,255,0.72)",
                          color: "#2f1d24",
                          fontWeight: 600,
                          textAlign: "center",
                          cursor: "pointer",
                          boxShadow: active ? "0 10px 24px rgba(174, 63, 69, 0.10)" : "none",
                        }}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {onboardingStep === 3 ? (
                <div style={{ width: "100%", maxWidth: "600px", display: "flex", gap: "0.9rem" }}>
                  <input
                    className="text-input"
                    placeholder="Your name"
                    value={nameDraft}
                    onChange={(event) => {
                      setNameDraft(event.target.value);
                      if (error) setError("");
                    }}
                    style={{ flex: 1 }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        if (!nameDraft.trim()) {
                          setError("Isi nama terlebih dahulu.");
                          return;
                        }
                        setName(nameDraft.trim() || "Davina");
                        setOnboardingStep(4);
                      }
                    }}
                  />
                </div>
              ) : null}

              {onboardingStep === 4 ? (
                <div style={{ width: "100%", maxWidth: "600px", display: "flex", gap: "0.9rem" }}>
                  <input
                    className="text-input"
                    placeholder="+62 123 4567 890"
                    type="tel"
                    value={phoneDraft}
                    onChange={(event) => {
                      setPhoneDraft(event.target.value);
                      if (error) setError("");
                    }}
                    style={{ flex: 1 }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        if (!phoneDraft.trim()) {
                          setError("Isi nomor telepon terlebih dahulu.");
                          return;
                        }
                        setPhoneNumber(phoneDraft.trim());
                        setOnboardingStep(5);
                      }
                    }}
                  />
                </div>
              ) : null}

              {onboardingStep === 5 ? (
                <div style={{ width: "100%", maxWidth: "600px", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "0.9rem" }}>
                  {["For study", "For work", "For travel", "Just for fun"].map((choice) => {
                    const active = motivation === choice;
                    return (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => {
                          setMotivation(choice);
                          if (error) setError("");
                        }}
                        style={{
                          padding: "1rem 1.1rem",
                          borderRadius: "14px",
                          border: active ? "2px solid #ae3f45" : "1px solid #edc8c8",
                          background: active ? "#fff6f6" : "rgba(255,255,255,0.72)",
                          color: "#2f1d24",
                          fontWeight: 600,
                          textAlign: "center",
                          cursor: "pointer",
                          boxShadow: active ? "0 10px 24px rgba(174, 63, 69, 0.10)" : "none",
                        }}
                      >
                        {choice}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              <div style={{ width: "100%", maxWidth: "600px", display: "flex", alignItems: "center", justifyContent: "center", gap: "1rem", marginTop: "1.5rem", marginBottom: "3rem" }}>
                <MovingBorderButton
                  type="button"
                  className="pill primary big"
                  onClick={() => {
                    if (onboardingStep === 1) {
                      if (!nativeLanguage.trim()) {
                        setError("Pilih bahasa ibu terlebih dahulu.");
                        return;
                      }
                      setOnboardingStep(2);
                      setError("");
                      return;
                    }

                    if (onboardingStep === 2) {
                      if (practiceInEnglish === null) {
                        setError("Pilih bahasa latihan terlebih dahulu.");
                        return;
                      }
                      setOnboardingStep(3);
                      setError("");
                      return;
                    }

                    if (onboardingStep === 3) {
                      if (!nameDraft.trim()) {
                        setError("Isi nama terlebih dahulu.");
                        return;
                      }
                      setName(nameDraft.trim() || "Davina");
                      setOnboardingStep(4);
                      setError("");
                      return;
                    }

                    if (onboardingStep === 4) {
                      if (!phoneDraft.trim()) {
                        setError("Isi nomor telepon terlebih dahulu.");
                        return;
                      }
                      setPhoneNumber(phoneDraft.trim());
                      setOnboardingStep(5);
                      setError("");
                      return;
                    }

                    if (onboardingStep === 5) {
                      if (!motivation.trim()) {
                        setError("Pilih alasan belajar terlebih dahulu.");
                        return;
                      }
                      setOnboardingStep(6);
                      setError("");
                      return;
                    }

                    setName(nameDraft.trim() || "Davina");
                    setError("");
                    startLevelTest();
                    setStage("level-test");
                  }}
                >
                  Continue
                </MovingBorderButton>

                <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                  <button type="button" className="text-btn" onClick={() => setStage("dashboard")}>Skip</button>
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => {
                      setIsMuted((prev) => {
                        const nextMuted = !prev;
                        if (nextMuted) stopSpeaking();
                        return nextMuted;
                      });
                    }}
                  >
                    {isMuted ? "Mute 🔇" : "Mute 🔊"}
                  </button>
                </div>
              </div>

              <style>{`
                @keyframes pulse {
                  0%, 100% { opacity: 0.45; transform: scale(0.95); }
                  50% { opacity: 1; transform: scale(1); }
                }
              `}</style>
            </div>
          </section>
        </main>
        {errorToast}
      </LampContainer>
    );
  }

  if (stage === "level-test") {
    return (
      <LampContainer>
        <main className="page-shell">
          <section className="onboarding-shell" style={{ maxWidth: "100%", width: "100%", display: "flex", flexDirection: "column", alignItems: "center", padding: "0 20px" }}>
            <div className="onboarding-topbar" style={{ width: "100%", maxWidth: "1200px" }}>
              <div className="topbar-brand">
                <div className="brand-dot">L</div>
                <span>Lexa</span>
              </div>
              <div className="topbar-step">LEVEL ASSESSMENT</div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "1.25rem", width: "100%", maxWidth: "1200px" }}>
              <div style={{ textAlign: "center", width: "100%" }}>
                <p className="kicker">Assessment Time</p>
                <h1>Quick Placement Test</h1>
                <p>This helps us personalize your learning path.</p>
              </div>

              <div style={{ width: "100%", maxWidth: "600px", display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "0.7rem" }}>
                {(["beginner", "intermediate", "advanced"] as UserLevel[]).map((levelOption) => {
                  const active = userLevel === levelOption;
                  return (
                    <button
                      key={levelOption}
                      type="button"
                      onClick={() => handleLevelSelection(levelOption)}
                      style={{
                        borderRadius: "999px",
                        padding: "0.65rem 0.8rem",
                        fontWeight: 700,
                        letterSpacing: "0.02em",
                        textTransform: "capitalize",
                        border: active ? "2px solid #ae3f45" : "1px solid #edc8c8",
                        background: active ? "#fff4f4" : "rgba(255,255,255,0.75)",
                        color: active ? "#7f2c33" : "#5c3f46",
                        cursor: "pointer",
                      }}
                    >
                      {levelOption}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.75rem" }}>
                <div style={{
                  width: "120px",
                  height: "120px",
                  borderRadius: "50%",
                  background: "linear-gradient(135deg, #f5ecec 0%, #f0dada 100%)",
                  border: "4px solid #c94f57",
                  display: "grid",
                  placeItems: "center",
                  fontSize: "3rem",
                  position: "relative",
                  boxShadow: "0 10px 22px rgba(174, 63, 69, 0.12)",
                }}>
                  👩‍🦱
                  <div style={{
                    position: "absolute",
                    bottom: "10px",
                    right: "14px",
                    width: "14px",
                    height: "14px",
                    borderRadius: "50%",
                    background: "#7ee2c1",
                    border: "2px solid white",
                  }} />
                </div>

                <div style={{ display: "flex", gap: "0.4rem", height: "10px" }}>
                  <span style={{ width: "8px", height: "8px", borderRadius: "999px", background: "#f0cdd1", animation: "pulse 1.3s infinite" }} />
                  <span style={{ width: "8px", height: "8px", borderRadius: "999px", background: "#e1b4b9", animation: "pulse 1.3s 0.15s infinite" }} />
                  <span style={{ width: "8px", height: "8px", borderRadius: "999px", background: "#f0cdd1", animation: "pulse 1.3s 0.3s infinite" }} />
                </div>
              </div>

              <div className="chat-thread onboarding-thread" style={{ width: "100%", maxWidth: "600px", maxHeight: "320px", overflowY: "auto", margin: "1rem 0" }}>
                {levelTestBubbles.map((bubble) => (
                  <div key={bubble.id} style={{ display: "flex", alignItems: "flex-end", gap: "0.6rem", justifyContent: "center", marginBottom: "0.8rem" }}>
                    <div className={`bubble ${bubble.role}`} style={{ maxWidth: "500px", textAlign: "center" }}>
                      {bubble.text}
                    </div>
                    {bubble.role === "ai" && (
                      <button
                        type="button"
                        onClick={() => speakText(bubble.text)}
                        disabled={isSpeaking}
                        style={{
                          background: "none",
                          border: "none",
                          fontSize: "1rem",
                          cursor: isSpeaking ? "not-allowed" : "pointer",
                          opacity: isSpeaking ? 0.6 : 1,
                          transition: "opacity 0.2s",
                        }}
                      >
                        🔊
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {!testPrompt ? (
                <div style={{ width: "100%", maxWidth: "600px", borderRadius: "14px", border: "1px dashed #d7b5b8", background: "rgba(255,255,255,0.55)", padding: "1rem", textAlign: "center", color: "#7a5b62" }}>
                  Pilih level dulu untuk mulai test.
                </div>
              ) : testType === "writing" ? (
                <div style={{ width: "100%", maxWidth: "600px", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                  <textarea
                    placeholder="Write your response here..."
                    value={testResponse}
                    onChange={(event) => setTestResponse(event.target.value)}
                    style={{
                      width: "100%",
                      minHeight: "140px",
                      padding: "1rem",
                      borderRadius: "12px",
                      border: "1px solid #edc8c8",
                      fontFamily: "inherit",
                      fontSize: "1rem",
                      resize: "vertical",
                    }}
                  />
                  <span style={{ fontSize: "0.875rem", color: "#999" }}>{testResponse.length} characters</span>
                </div>
              ) : (
                <div style={{ width: "100%", maxWidth: "600px", textAlign: "center", padding: "1.5rem", borderRadius: "12px", background: "#f9f3f3" }}>
                  <p style={{ marginBottom: "1rem", fontWeight: 600 }}>Ready to record your answer? {recording && `${recordSeconds}s`}</p>
                  <button
                    type="button"
                    className={`profile-${recording ? "primary" : "secondary"}-btn`}
                    onClick={recording ? stopRecording : startRecording}
                    style={{
                      minWidth: "200px",
                      padding: "1rem 1.5rem",
                      fontSize: "1rem",
                      fontWeight: 600,
                    }}
                  >
                    {recording ? `Stop Recording (${recordSeconds}s)` : transcribing ? "Transcribing..." : "Record Your Answer"}
                  </button>
                  {latestRecordingTranscript && (
                    <div style={{ marginTop: "1rem", textAlign: "left", padding: "1rem", background: "white", borderRadius: "8px" }}>
                      <strong>Transcript:</strong>
                      <p>{latestRecordingTranscript}</p>
                    </div>
                  )}
                </div>
              )}

              <div style={{ width: "100%", maxWidth: "600px", display: "flex", alignItems: "center", justifyContent: "center", gap: "1rem", marginTop: "1rem" }}>
                <MovingBorderButton
                  type="button"
                  className="pill primary big"
                  onClick={() => {
                    if (!testPrompt) {
                      setError("Pilih level kesulitan terlebih dahulu.");
                      return;
                    }

                    if (testType === "writing") {
                      submitLevelTestResponse(testResponse);
                    } else {
                      if (latestRecordingTranscript) {
                        submitLevelTestResponse(latestRecordingTranscript);
                      } else {
                        setError("Please record your answer first.");
                      }
                    }
                  }}
                >
                  Submit Answer
                </MovingBorderButton>
              </div>

              <style>{`
                @keyframes pulse {
                  0%, 100% { opacity: 0.45; transform: scale(0.95); }
                  50% { opacity: 1; transform: scale(1); }
                }
              `}</style>
            </div>
          </section>
        </main>
        {errorToast}
      </LampContainer>
    );
  }

  if (stage === "dashboard") {
    return (
      <LampContainer>
        <main className="page-shell dashboard-bg">
          <section className="ritual-shell">
            <header className="ritual-header">
              <div>
                <p className="ritual-kicker">Welcome back</p>
                <h1>Hello, {name} 👋</h1>
              </div>
              <MovingBorderButton type="button" className="pill primary big" onClick={startSession} disabled={loadingQuestions}>
                {loadingQuestions ? "Preparing..." : "Start Practice"}
              </MovingBorderButton>
            </header>

            <section className="ritual-top-grid">
              <article className="ritual-goal-card">
                <p className="card-kicker">Quick Actions</p>
                <h3>Daily Speaking Goal</h3>
                <div className="goal-main-line">
                  <strong>{goalMinutes}</strong>
                  <span>minutes</span>
                </div>
                <p>of your daily goal planned today</p>
                <div className="goal-progress-track">
                  <div className="goal-progress-fill" style={{ width: "75%" }} />
                </div>
                <div className="goal-progress-meta">
                  <span>75% Complete</span>
                  <span>Ready to practice</span>
                </div>
              </article>

              <article className="ritual-proficiency-card">
                <p className="card-kicker">Latest performance</p>
                <h3>Personal speaking setup</h3>
                <p>Native language: {nativeLanguage}. Use quick practice sessions to build fluency.</p>
                <button type="button" className="profile-secondary-btn">View History</button>
              </article>
            </section>

            <section className="ritual-lessons">
              <div className="ritual-lessons-head">
                <h2>Recommended for You</h2>
                <button type="button" className="text-btn">Open Progress</button>
              </div>

              <div className="ritual-lesson-grid">
                <article className="lesson-card">
                  <div className="lesson-thumb warm" />
                  <h4>Speaking Drill: Work & Study</h4>
                  <p>Focus on clear transitions and one concrete example.</p>
                  <div className="lesson-meta">
                    <span>8 min</span>
                    <span>+120 XP</span>
                  </div>
                </article>

                <article className="lesson-card">
                  <div className="lesson-thumb cool" />
                  <h4>Vocabulary: Complex Transitions</h4>
                  <p>Practice connectors to improve coherence and band response.</p>
                  <div className="lesson-meta">
                    <span>12 min</span>
                    <span>+45 XP</span>
                  </div>
                </article>

                <article className="lesson-card accent">
                  <div className="lesson-icon">◎</div>
                  <h4>AI Coach Session</h4>
                  <p>Jump into a custom scenario and get instant IELTS feedback.</p>
                  <button type="button" className="profile-secondary-btn" onClick={startSession}>Start Now</button>
                </article>
              </div>
            </section>

          </section>
        </main>
        {errorToast}
      </LampContainer>
    );
  }

  return (
    <LampContainer>
      <main className="page-shell dashboard-bg">
        <section className="practice-shell">
          <header className="practice-head">
            <div>
              <p className="kicker">Practice mode</p>
              <h1>IELTS Speaking Chat</h1>
            </div>
            <button type="button" className="text-btn" onClick={resetPractice}>
              Back to dashboard
            </button>
          </header>

          <div className="practice-layout">
            <section className="practice-panel chat-panel">
              <div className="progress-row">
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
                </div>
                <span>{questionIndex + 1}/{Math.max(questions.length, TARGET_TURNS)}</span>
              </div>

              <div className="chat-thread practice-thread">
                {chatBubbles.map((bubble) => (
                  <div key={bubble.id} className={`bubble ${bubble.role}`}>
                    {bubble.text}
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>

              <div className="practice-controls">
                <button type="button" className="profile-primary-btn" onClick={recording ? stopRecording : startRecording}>
                  {recording ? `Stop (${recordSeconds}s)` : transcribing ? "Transcribing..." : "Record Answer"}
                </button>
                <button type="button" className="profile-secondary-btn" onClick={() => setAnalysisTab(analysisTab === "report" ? "recording" : "report") }>
                  {analysisTab === "report" ? "View Recording" : "View Report"}
                </button>
              </div>

              {latestRecordingTranscript ? (
                <div className="recording-note">
                  <strong>Latest transcript</strong>
                  <p>{latestRecordingTranscript}</p>
                  {latestRecordingDuration ? <span>{latestRecordingDuration}s</span> : null}
                </div>
              ) : null}

            </section>

            <aside className="practice-panel analysis-panel">
              {analysisTab === "report" ? (
                result ? (
                  <>
                    <div className="band-card">
                      <p>IELTS Band</p>
                      <strong>{result.overall_band.toFixed(1)}</strong>
                      <small>{result.summary}</small>
                    </div>

                    <div className="analysis-grid">
                      {analysisCards.map((card) => (
                        <div key={card.title} className="analysis-card">
                          <div className="analysis-card-head">
                            <h4>{card.title}</h4>
                            <span>{card.percent}%</span>
                          </div>
                          <div className="mini-track"><div className="mini-fill" style={{ width: `${card.percent}%` }} /></div>
                          <p>{card.feedback}</p>
                        </div>
                      ))}
                    </div>

                    <button type="button" className="profile-secondary-btn" onClick={resetPractice}>Start Again</button>
                  </>
                ) : (
                  <div className="empty-state">
                    <p>Record answers to see your IELTS report here.</p>
                  </div>
                )
              ) : (
                latestRecordingInsight ? (
                  <>
                    <div className="band-card" style={{ background: "linear-gradient(180deg, #081420 0%, #111827 100%)", color: "#e7f8ff" }}>
                      <p>Recording Analysis</p>
                      <strong>{latestRecordingInsight.overallPercent}%</strong>
                      <small style={{ color: "#6ee7b7" }}>{latestRecordingInsight.message}</small>
                    </div>

                    <div className="analysis-grid">
                      {latestRecordingInsight.cards.map((card) => (
                        <div key={card.title} className="analysis-card">
                          <div className="analysis-card-head">
                            <h4>{card.title}</h4>
                            <span>{card.percent}%</span>
                          </div>
                          <div className="mini-track"><div className="mini-fill" style={{ width: `${card.percent}%` }} /></div>
                          <p>{card.feedback}</p>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="empty-state">
                    <p>Recording details will appear here after you answer.</p>
                    <div className="gauge" style={{ transform: `rotate(${gaugeAngle}deg)` }} />
                  </div>
                )
              )}
            </aside>
          </div>
        </section>
      </main>
      {errorToast}
    </LampContainer>
  );
}
