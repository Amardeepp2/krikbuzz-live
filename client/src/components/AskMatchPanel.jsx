import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Bot, Send, Sparkles, Database, ShieldCheck } from 'lucide-react';
import { matchApi } from '../services/endpoints.js';

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current score?',
  'Which bowler has taken the most wickets?',
  'What is the current run rate?',
  'How many runs were scored in the previous over?',
];

function SourceBadge({ source }) {
  if (source === 'llm_verified') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-violet-300">
        <Sparkles className="h-3 w-3" aria-hidden="true" />
        AI Verified
      </span>
    );
  }
  if (source === 'refusal') {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-300">
        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
        No verified data
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300">
      <Database className="h-3 w-3" aria-hidden="true" />
      DB Facts
    </span>
  );
}

export function AskMatchPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);

  const mutation = useMutation({
    mutationFn: (q) => matchApi.askMatch(matchId, q),
    onSuccess: (res, q) => {
      setHistory((prev) => [
        ...prev,
        { id: `${Date.now()}-q`, role: 'user', text: q },
        { id: `${Date.now()}-a`, role: 'assistant', text: res.answer, source: res.source },
      ]);
      setQuestion('');
    },
    onError: (err, q) => {
      setHistory((prev) => [
        ...prev,
        { id: `${Date.now()}-q`, role: 'user', text: q },
        { id: `${Date.now()}-e`, role: 'error', text: err.message },
      ]);
    },
  });

  function submitQuestion(q) {
    const trimmed = q.trim();
    if (!trimmed || mutation.isPending) return;
    mutation.mutate(trimmed);
  }

  return (
    <div className="flex flex-col h-[420px]">
      <div className="flex-1 overflow-y-auto kb-scroll pr-1 space-y-3">
        {history.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#243255] bg-[#0b1120]/60 p-4 space-y-3">
            <div className="flex items-center gap-2 text-blue-300">
              <Bot className="h-5 w-5" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-white">Ask the Match</h3>
            </div>
            <p className="text-xs text-slate-400">
              Answers are strictly grounded in live PostgreSQL match statistics. Unsupported or speculative questions are refused.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submitQuestion(q)}
                  className="rounded-full border border-[#243255] bg-[#0e1526] px-2.5 py-1 text-[11px] text-slate-200 hover:border-blue-500/60 hover:text-white transition text-left"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          history.map((item) => {
            if (item.role === 'user') {
              return (
                <div
                  key={item.id}
                  className="ml-8 rounded-xl border border-blue-500/40 bg-blue-500/15 px-3 py-2 text-xs text-white"
                >
                  {item.text}
                </div>
              );
            }
            if (item.role === 'error') {
              return (
                <div
                  key={item.id}
                  role="alert"
                  className="mr-8 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                >
                  {item.text}
                </div>
              );
            }
            return (
              <div
                key={item.id}
                className="mr-8 rounded-xl border border-[#1e2a47] bg-[#0a1020] px-3 py-2.5 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-300">Match Assistant</span>
                  <SourceBadge source={item.source} />
                </div>
                <p className="text-slate-100 leading-relaxed">{item.text}</p>
              </div>
            );
          })
        )}

        {mutation.isPending && (
          <div className="mr-8 rounded-xl border border-[#1e2a47] bg-[#0a1020] px-3 py-2 text-xs text-slate-400">
            Checking verified match stats...
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="mt-3 flex gap-2"
      >
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-match-input"
          type="text"
          value={question}
          maxLength={300}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, top scorer, run rate..."
          className="flex-1 min-w-0 rounded-lg border border-[#243255] bg-[#0a1020] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-blue-500"
        />
        <button
          type="submit"
          disabled={!question.trim() || mutation.isPending}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition shrink-0"
          aria-label="Ask question"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}
