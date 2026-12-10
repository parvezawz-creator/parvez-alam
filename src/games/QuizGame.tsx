import { useEffect, useRef, useState } from 'react';
import { Brain, CheckCircle2, Play, XCircle } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext.tsx';
import { useSmoothCountdownBar } from '../lib/frameLoop.ts';
import { soundFx } from '../lib/sound.ts';
import type { QuizQuestionPublic, SignedReceipt } from '../shared/types.ts';

export function QuizGame({ entryFee }: { entryFee: number }) {
  const { user, deductEntryCoins, apiFetch, applyServerReceipt, showToast } = usePlatform();

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<QuizQuestionPublic[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [timeLeft, setTimeLeft] = useState(12);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [feedback, setFeedback] = useState<{ correct: boolean; correctIndex: number; chosen: number } | null>(null);
  const [finished, setFinished] = useState(false);

  const timerBarRef = useRef<HTMLDivElement | null>(null);
  useSmoothCountdownBar(timerBarRef, timeLeft, 12, Boolean(sessionId && !finished && !feedback), `${sessionId}-${qIndex}`);

  const startQuiz = async () => {
    if (!user) {
      showToast('Sign in with Google to start Quiz Blitz.', 'error');
      return;
    }
    const ok = await deductEntryCoins(entryFee, 'quiz', 'game_entry', 'Quiz Blitz 5-Question Battle');
    if (!ok) return;
    try {
      const data = await apiFetch<{ sessionId: string; questions: QuizQuestionPublic[] }>('/api/quiz/start', {
        method: 'POST',
        body: JSON.stringify({ entryFee }),
      });
      setSessionId(data.sessionId);
      setQuestions(data.questions);
      setQIndex(0);
      setTimeLeft(12);
      setScore(0);
      setStreak(0);
      setFeedback(null);
      setFinished(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start quiz', 'error');
    }
  };

  const submitAnswer = async (choiceIndex: number) => {
    if (!sessionId || !questions[qIndex] || feedback) return;
    try {
      const res = await apiFetch<{
        ok: boolean;
        correct: boolean;
        correctIndex: number;
        score: number;
        streak: number;
        finished: boolean;
        receipt?: SignedReceipt;
      }>('/api/quiz/answer', {
        method: 'POST',
        body: JSON.stringify({
          sessionId,
          questionId: questions[qIndex].id,
          choiceIndex,
        }),
      });
      if (res.correct) soundFx.playCoin();
      else soundFx.playLose();

      setScore(res.score);
      setStreak(res.streak);
      setFeedback({ correct: res.correct, correctIndex: res.correctIndex, chosen: choiceIndex });

      setTimeout(() => {
        if (res.finished) {
          setFinished(true);
          if (res.receipt) {
            void applyServerReceipt(res.receipt, 'practice', 'QUIZ_BLITZ');
          }
        } else {
          setQIndex((idx) => idx + 1);
          setTimeLeft(12);
          setFeedback(null);
        }
      }, 280);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Quiz error', 'error');
    }
  };

  useEffect(() => {
    if (!sessionId || finished || feedback) return;
    const t = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          void submitAnswer(-1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [sessionId, finished, feedback, qIndex]);

  const current = questions[qIndex];

  return (
    <div className="mx-auto max-w-2xl rounded-xl border border-emerald-900/60 bg-[#091c13] p-6">
      {!sessionId || finished ? (
        <div className="space-y-4 text-center">
          <Brain className="mx-auto h-10 w-10 text-emerald-400" />
          <h3 className="font-display text-2xl font-bold text-white">
            {finished ? `Quiz Complete · ${score} Points` : 'Quiz Blitz Arena'}
          </h3>
          <p className="text-sm text-slate-300">
            {finished
              ? 'Server verified all answers and issued your reward receipt.'
              : 'Answer 5 server-verified trivia questions against a 12s clock. Score 3+ correct to win virtual coins.'}
          </p>
          <button
            type="button"
            onClick={startQuiz}
            className="gpu-smooth inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 transition-transform duration-150 hover:bg-emerald-400 active:scale-95"
          >
            <Play className="h-4 w-4" /> {finished ? `Play Again (${entryFee} Coins)` : `Start Quiz (${entryFee} Coins)`}
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="space-y-2.5 border-b border-emerald-900/60 pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-emerald-400">
                Question {qIndex + 1}/{questions.length} · {current.category}
              </span>
              <div className="flex items-center gap-4 font-mono tabular-nums">
                <span className="text-amber-300">Streak: {streak}x</span>
                <span className="text-emerald-400">Score: {score}</span>
                <span className={timeLeft <= 4 ? 'text-rose-400' : 'text-slate-200'}>{timeLeft}s</span>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                ref={timerBarRef}
                className={`gpu-bar h-full w-full ${timeLeft <= 4 ? 'bg-rose-500' : 'bg-emerald-400'}`}
              />
            </div>
          </div>

          <h4 className="font-display text-xl font-semibold text-white">{current.prompt}</h4>

          <div className="grid gap-3">
            {current.options.map((opt, idx) => {
              let cls = 'border-emerald-800/60 bg-[#06150e] text-slate-100 hover:border-emerald-400';
              if (feedback) {
                if (idx === feedback.correctIndex) cls = 'border-emerald-400 bg-emerald-500/20 text-emerald-200';
                else if (idx === feedback.chosen) cls = 'border-rose-400 bg-rose-500/20 text-rose-200';
              }
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={Boolean(feedback)}
                  onClick={() => submitAnswer(idx)}
                  className={`gpu-smooth flex items-center justify-between rounded-lg border px-4 py-3 text-left text-sm font-medium transition-all duration-150 active:scale-[0.99] ${cls}`}
                >
                  <span>{opt}</span>
                  {feedback && idx === feedback.correctIndex && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                  {feedback && idx === feedback.chosen && !feedback.correct && <XCircle className="h-4 w-4 text-rose-400" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
