import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { MessageSquare, Send, ShieldAlert, Clock } from 'lucide-react';
import { matchApi } from '../services/endpoints.js';
import { useAuthStore } from '../store/authStore.js';
import { formatTime } from '../utils/format.js';
import { EmptyState, ErrorState } from './StateCards.jsx';
import { ListSkeleton } from './Skeleton.jsx';

export function ChatPanel({ matchId, messages, isLoading, isError, error, onRetry, onNewMessage }) {
  const { user, token } = useAuthStore();
  const [text, setText] = useState('');
  const [inlineFeedback, setInlineFeedback] = useState(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const mutation = useMutation({
    mutationFn: (msg) => matchApi.postChat(matchId, msg),
    onSuccess: (res) => {
      setText('');
      setInlineFeedback(null);
      if (res?.message) {
        onNewMessage?.(res.message);
      }
    },
    onError: (err) => {
      if (err.status === 422) {
        setInlineFeedback({
          tone: 'moderation',
          message: err.message || 'Message blocked by moderation policy.',
        });
      } else if (err.status === 429) {
        setInlineFeedback({
          tone: 'ratelimit',
          message: err.message || 'Slow down — maximum 5 messages per 10 seconds.',
        });
      } else {
        setInlineFeedback({
          tone: 'error',
          message: err.message,
        });
      }
    },
  });

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || mutation.isPending) return;
    mutation.mutate(trimmed);
  }

  return (
    <div className="flex flex-col h-[420px]">
      <div className="flex-1 overflow-y-auto kb-scroll pr-1 space-y-2.5">
        {isLoading && <ListSkeleton rows={4} />}
        {isError && <ErrorState message={error?.message} onRetry={onRetry} />}
        {!isLoading && !isError && messages.length === 0 && (
          <EmptyState
            icon={MessageSquare}
            title="Start the fan chat"
            description="Share your reaction to the match. Keep it fun and respectful."
          />
        )}
        {!isLoading && !isError && messages.map((msg) => {
          const isMe = user && msg.userId === user.id;
          return (
            <div
              key={msg.id}
              className={`rounded-xl border px-3 py-2 text-xs ${
                isMe
                  ? 'border-blue-500/40 bg-blue-500/15 ml-6'
                  : 'border-[#1e2a47] bg-[#0a1020] mr-6'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <span className="font-semibold text-blue-200 truncate">
                  {msg.userName}
                  {isMe && <span className="ml-1 text-[10px] text-slate-400">(You)</span>}
                </span>
                <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                  {formatTime(msg.createdAt)}
                </span>
              </div>
              <p className="text-slate-100 break-words leading-relaxed">{msg.text}</p>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {inlineFeedback && (
        <div
          role="alert"
          className={`mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
            inlineFeedback.tone === 'moderation'
              ? 'border-red-500/40 bg-red-500/10 text-red-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          {inlineFeedback.tone === 'moderation' ? (
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <Clock className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{inlineFeedback.message}</span>
        </div>
      )}

      {token ? (
        <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
          <label htmlFor="fan-chat-input" className="sr-only">
            Chat message
          </label>
          <input
            id="fan-chat-input"
            type="text"
            value={text}
            maxLength={500}
            onChange={(e) => {
              setText(e.target.value);
              if (inlineFeedback) setInlineFeedback(null);
            }}
            placeholder="Say something about the match..."
            className="flex-1 min-w-0 rounded-lg border border-[#243255] bg-[#0a1020] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={!text.trim() || mutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition shrink-0"
            aria-label="Send message"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{mutation.isPending ? 'Sending...' : 'Send'}</span>
          </button>
        </form>
      ) : (
        <div className="mt-3 rounded-lg border border-[#1e2a47] bg-[#0a1020] p-3 text-center text-xs text-slate-400">
          <Link to="/login" className="font-semibold text-blue-400 hover:underline">
            Log in
          </Link>{' '}
          to join the live fan chat.
        </div>
      )}
    </div>
  );
}
