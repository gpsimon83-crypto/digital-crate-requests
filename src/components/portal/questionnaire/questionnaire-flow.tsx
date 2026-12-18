"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuestionInput } from "@/components/portal/questionnaire/question-input";
import {
  getVisibleQuestions,
  isAnswered,
  computeProgress,
  findFlatIndex,
  answerProblem,
  displayAnswer,
  type Answers,
  type AnswerValue,
  type Template
} from "@/lib/questionnaire-engine";

export interface QuestionnaireResponse {
  answers: Answers;
  current_question_key: string | null;
  completed_at: string | null;
}

type Phase = "loading" | "unavailable" | "error" | "opening" | "resume" | "transition" | "question" | "review" | "done";

export interface FlowLoaded {
  template: Template | null;
  response: QuestionnaireResponse | null;
  /** Answers were submitted and can't be changed (link questionnaires). */
  locked?: boolean;
}

export interface QuestionnaireFlowProps {
  load: () => Promise<FlowLoaded>;
  save: (answers: Answers, extra?: { currentQuestionKey?: string | null }) => Promise<void>;
  submit: (answers: Answers) => Promise<{ completed_at: string }>;
  /** "Save & Exit". */
  onSaveExit: () => void;
  /** Link under the opening / done screens (the client's event page in the portal). */
  backLink?: { href: string; label: string } | null;
  /** Once submitted, answers are shown read-only (no editing from the review). */
  lockAfterSubmit?: boolean;
  /** What the "All set!" screen says (default: your DJ has everything they need). */
  doneText?: string;
}

/**
 * The slide-by-slide questionnaire (opening, sections, questions, review,
 * done). Used by the client portal and by private questionnaire links;
 * only where answers load from and save to differs.
 */
export function QuestionnaireFlow({ load, save, submit, onSaveExit, backLink = null, lockAfterSubmit = false, doneText }: QuestionnaireFlowProps) {

  const [phase, setPhase] = useState<Phase>("loading");
  const [template, setTemplate] = useState<Template | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [currentKey, setCurrentKey] = useState<string | null>(null);
  const [returnToReview, setReturnToReview] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [savedCompletedAt, setSavedCompletedAt] = useState<string | null>(null);
  const [savedCurrentKey, setSavedCurrentKey] = useState<string | null>(null);

  const [locked, setLocked] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    load()
      .then((data) => {
        setLocked(!!data.locked);
        if (!data.template) {
          setPhase("unavailable");
          return;
        }
        setTemplate(data.template);
        const response: QuestionnaireResponse | null = data.response;
        if (response) {
          setAnswers(response.answers ?? {});
          setSavedCompletedAt(response.completed_at);
          setSavedCurrentKey(response.current_question_key);
        }
        if (response?.completed_at || data.locked) {
          setPhase("done");
        } else if (response && Object.keys(response.answers ?? {}).length > 0) {
          setPhase("resume");
        } else {
          setPhase("opening");
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Something went wrong.");
        setPhase("error");
      });
    // Loads once; `load` is expected to be stable for the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flat = useMemo(() => (template ? getVisibleQuestions(template.sections, answers) : []), [template, answers]);
  const currentIndex = findFlatIndex(flat, currentKey);
  const currentFlatItem = currentIndex >= 0 ? flat[currentIndex] : null;
  const progress = computeProgress(flat, answers);

  async function persist(baseAnswers: Answers, extra?: { currentQuestionKey?: string | null }) {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    try {
      await save(baseAnswers, extra);
    } catch {
      // best-effort autosave; the next successful save (or Save & Exit) will catch up
    }
  }

  function scheduleSave(baseAnswers: Answers) {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => persist(baseAnswers), 900);
  }

  // Records an answer without navigating (multi-select toggles, text fields).
  function setAnswer(key: string, value: AnswerValue) {
    const next = { ...answers, [key]: value };
    setAnswers(next);
    setValidationError(null);
    scheduleSave(next);
  }

  // Single source of truth for moving off a question. Takes the answers
  // object explicitly (rather than reading component state) so it can be
  // called in the same tick as the answer that triggered it — component
  // state from setAnswers isn't readable until the next render, so a
  // same-tick "select and advance" would otherwise validate against the
  // answer from before the click.
  function advanceFrom(key: string, nextAnswers: Answers) {
    if (returnToReview) {
      persist(nextAnswers, { currentQuestionKey: key });
      setReturnToReview(false);
      setPhase("review");
      return;
    }
    const freshFlat = template ? getVisibleQuestions(template.sections, nextAnswers) : [];
    const idx = findFlatIndex(freshFlat, key);
    const item = idx >= 0 ? freshFlat[idx] : null;
    const nextItem = item ? freshFlat[idx + 1] : undefined;
    if (!item || !nextItem) {
      persist(nextAnswers, { currentQuestionKey: null });
      setPhase("review");
      return;
    }
    const enteringNewSection = nextItem.section.id !== item.section.id;
    persist(nextAnswers, { currentQuestionKey: nextItem.question.key });
    setCurrentKey(nextItem.question.key);
    setPhase(enteringNewSection ? "transition" : "question");
  }

  // Used by single-select tap-to-advance: records the tapped value and
  // advances atomically, off the same nextAnswers object.
  function commitAndAdvance(key: string, value: AnswerValue) {
    const next = { ...answers, [key]: value };
    setAnswers(next);
    advanceFrom(key, next);
  }

  function handleStart() {
    if (flat.length === 0) return;
    setCurrentKey(flat[0].question.key);
    setPhase("transition");
  }

  function handleResume() {
    let key: string | null = savedCurrentKey && findFlatIndex(flat, savedCurrentKey) >= 0 ? savedCurrentKey : null;
    if (!key) {
      const firstUnanswered = flat.find((f) => !isAnswered(answers, f.question.key));
      key = firstUnanswered?.question.key ?? flat[0]?.question.key ?? null;
    }
    if (!key) {
      setPhase("review");
      return;
    }
    setCurrentKey(key);
    setPhase("question");
  }

  function handleContinue() {
    if (!currentFlatItem) return;
    const q = currentFlatItem.question;
    if (q.required && !isAnswered(answers, q.key)) {
      setValidationError(q.allow_unsure ? "This one's required — pick an answer, or let us know you'll decide later." : "This one's required.");
      return;
    }
    const problem = answerProblem(q, answers[q.key]);
    if (problem) {
      setValidationError(problem);
      return;
    }
    setValidationError(null);
    advanceFrom(q.key, answers);
  }

  function handleUnsure() {
    if (!currentFlatItem) return;
    commitAndAdvance(currentFlatItem.question.key, { unsure: true });
  }

  function goBack() {
    if (currentIndex <= 0) return;
    const prevItem = flat[currentIndex - 1];
    persist(answers, { currentQuestionKey: prevItem.question.key });
    setCurrentKey(prevItem.question.key);
    setValidationError(null);
    setPhase("question");
  }

  function editFromReview(key: string) {
    if (locked) return;
    setCurrentKey(key);
    setReturnToReview(true);
    setPhase("question");
  }

  async function handleSaveExit() {
    await persist(answers, { currentQuestionKey: currentKey });
    onSaveExit();
  }

  async function handleSubmit() {
    setSubmitting(true);
    try {
      await persist(answers, { currentQuestionKey: null });
      const done = await submit(answers);
      setSavedCompletedAt(done.completed_at);
      if (lockAfterSubmit) setLocked(true);
      setPhase("done");
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  if (phase === "loading") {
    return <CenteredShell><p className="text-sm text-muted">Loading...</p></CenteredShell>;
  }

  if (phase === "error") {
    return (
      <CenteredShell>
        <p className="text-sm text-status-declined">{error}</p>
        <BackToEventLink link={backLink} />
      </CenteredShell>
    );
  }

  if (phase === "unavailable") {
    return (
      <CenteredShell>
        <p className="font-display text-2xl font-light">Questionnaire coming soon</p>
        <p className="mt-2 text-sm text-muted">There isn&rsquo;t a planning questionnaire set up for this event type yet.</p>
        <BackToEventLink link={backLink} />
      </CenteredShell>
    );
  }

  if (!template) return null;

  if (phase === "opening") {
    return (
      <CenteredShell>
        <p className="text-xs font-semibold uppercase tracking-wide text-gold">{template.title}</p>
        <h1 className="mt-3 font-display text-4xl font-light leading-tight">{template.opening_heading}</h1>
        <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">{template.opening_body}</p>
        <Button variant="cta" onClick={handleStart} className="mt-8">
          {template.opening_cta_label} <ArrowRight size={16} />
        </Button>
        <BackToEventLink link={backLink} />
      </CenteredShell>
    );
  }

  if (phase === "resume") {
    return (
      <CenteredShell>
        <p className="text-xs font-semibold uppercase tracking-wide text-gold">{template.title}</p>
        <h1 className="mt-3 font-display text-4xl font-light leading-tight">Welcome back</h1>
        <p className="mt-4 text-sm text-muted">You&rsquo;re {progress}% complete. Pick up right where you left off.</p>
        <div className="mt-4 h-1.5 w-64 overflow-hidden rounded-full bg-black/10">
          <div className="h-full w-full origin-left bg-gold transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]" style={{ transform: `scaleX(${progress / 100})` }} />
        </div>
        <Button variant="cta" onClick={handleResume} className="mt-8">
          Continue <ArrowRight size={16} />
        </Button>
        <BackToEventLink link={backLink} />
      </CenteredShell>
    );
  }

  if (phase === "transition" && currentFlatItem) {
    const section = currentFlatItem.section;
    return (
      <CenteredShell>
        <p className="text-xs font-semibold uppercase tracking-wide text-gold">{template.title}</p>
        <h1 className="mt-3 font-display text-4xl font-light leading-tight">{section.transition_heading || section.title}</h1>
        {section.transition_subheading && <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">{section.transition_subheading}</p>}
        <Button variant="cta" onClick={() => setPhase("question")} className="mt-8">
          Continue <ArrowRight size={16} />
        </Button>
      </CenteredShell>
    );
  }

  if (phase === "question" && currentFlatItem) {
    const { section, question } = currentFlatItem;
    const value = answers[question.key];
    const showingUnsure = value && "unsure" in value;

    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <TopBar template={template} progress={progress} onSaveExit={handleSaveExit} />
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-10">
          <div className="w-full max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-wide text-gold">{section.title}</p>
            <h2 className="mt-2 font-display text-3xl font-light leading-tight">{question.prompt}</h2>
            {question.subtext && <p className="mt-2 text-sm text-muted">{question.subtext}</p>}

            <div className="mt-6">
              {showingUnsure ? (
                <div className="rounded-[10px] border border-dashed border-black/20 bg-panel px-5 py-4 text-sm text-muted">
                  You&rsquo;ll decide this later.{" "}
                  <button className="text-gold hover:underline" onClick={() => setAnswer(question.key, { value: "" })}>
                    Answer now instead
                  </button>
                </div>
              ) : (
                <QuestionInput
                  question={question}
                  value={value}
                  onChange={(v) => setAnswer(question.key, v)}
                  onSelectAdvance={
                    question.question_type === "single_select" ? (v: string) => commitAndAdvance(question.key, { value: v }) : undefined
                  }
                />
              )}
            </div>

            {validationError && <p className="mt-3 text-sm text-status-declined">{validationError}</p>}

            <div className="mt-8 flex items-center justify-between">
              <button
                onClick={goBack}
                disabled={currentIndex <= 0}
                className="flex items-center gap-1.5 text-sm text-muted hover:text-foreground disabled:opacity-0"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <div className="flex items-center gap-4">
                {question.allow_unsure && !showingUnsure && (
                  <button onClick={handleUnsure} className="text-sm text-muted hover:text-foreground">
                    I&rsquo;ll decide later
                  </button>
                )}
                <Button variant="cta" onClick={handleContinue}>
                  {returnToReview ? "Save" : "Continue"} <ArrowRight size={16} />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "review") {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <TopBar template={template} progress={progress} onSaveExit={handleSaveExit} />
        <div className="mx-auto w-full max-w-2xl flex-1 px-6 py-10">
          <p className="text-xs font-semibold uppercase tracking-wide text-gold">Review</p>
          <h1 className="mt-2 font-display text-3xl font-light">Let&rsquo;s make sure we got it all</h1>
          <p className="mt-2 text-sm text-muted">{locked ? "Your answers are in. Contact us if something needs to change." : "Tap any answer to change it."}</p>

          <div className="mt-8 flex flex-col gap-8">
            {template.sections.map((section) => {
              const items = flat.filter((f) => f.section.id === section.id);
              if (items.length === 0) return null;
              return (
                <div key={section.id}>
                  <p className="mb-3 border-b border-border pb-2 text-xs font-semibold uppercase tracking-wide text-gold">{section.title}</p>
                  <div className="flex flex-col gap-3">
                    {items.map(({ question }) => (
                      <button
                        key={question.key}
                        onClick={() => editFromReview(question.key)}
                        disabled={locked}
                        className="flex items-start justify-between gap-4 rounded-[10px] border border-black/10 bg-panel px-4 py-3 text-left enabled:hover:border-gold/50 disabled:cursor-default"
                      >
                        <span className="text-sm">
                          <span className="block text-muted">{question.prompt}</span>
                          <span className="mt-0.5 block font-medium">{formatAnswer(question, answers[question.key])}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {validationError && <p className="mt-4 text-sm text-status-declined">{validationError}</p>}

          {!locked && (
            <Button variant="cta" onClick={handleSubmit} disabled={submitting} className="mt-8">
              {submitting ? "Submitting..." : "Submit"} <Check size={16} />
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (phase === "done") {
    return (
      <CenteredShell>
        <Check size={40} className="text-gold" />
        <h1 className="mt-4 font-display text-4xl font-light leading-tight">All set!</h1>
        <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">
          {doneText ?? "Thanks — your DJ has everything they need."}
          {savedCompletedAt ? ` Submitted ${new Date(savedCompletedAt).toLocaleDateString()}.` : ""}
        </p>
        <div className="mt-8 flex items-center gap-4">
          <Button variant="cta" onClick={() => setPhase("review")}>
            Review my answers
          </Button>
        </div>
        <BackToEventLink link={backLink} />
      </CenteredShell>
    );
  }

  return null;
}

function TopBar({
  template,
  progress,
  onSaveExit
}: {
  template: Template;
  progress: number;
  onSaveExit: () => void;
}) {
  return (
    <div className="border-b border-border">
      <div className="mx-auto flex max-w-2xl items-center justify-between px-6 py-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gold">{template.title}</p>
        </div>
        <button onClick={onSaveExit} className="text-xs font-medium text-muted hover:text-foreground">
          Save &amp; Exit
        </button>
      </div>
      <div className="h-1 w-full bg-black/10">
        <div className="h-full w-full origin-left bg-gold transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]" style={{ transform: `scaleX(${progress / 100})` }} />
      </div>
    </div>
  );
}

function CenteredShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-12 text-center">
      {children}
    </div>
  );
}

function BackToEventLink({ link }: { link: { href: string; label: string } | null }) {
  if (!link) return null;
  return (
    <Link href={link.href} className="mt-6 flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
      <ArrowLeft size={14} /> {link.label}
    </Link>
  );
}

function formatAnswer(question: Parameters<typeof displayAnswer>[0], value: AnswerValue | undefined): string {
  return displayAnswer(question, value, "You'll decide later");
}
