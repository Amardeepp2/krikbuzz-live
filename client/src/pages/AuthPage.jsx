import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Eye, EyeOff, LogIn, UserPlus } from 'lucide-react';
import { authApi } from '../services/endpoints.js';
import { useAuthStore } from '../store/authStore.js';
import { useToastStore } from '../store/toastStore.js';
import { DEFAULT_MATCH_ID } from '../services/config.js';

export function AuthPage({ mode = 'login' }) {
  const isSignup = mode === 'signup';
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const pushToast = useToastStore((s) => s.push);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');

  const mutation = useMutation({
    mutationFn: () =>
      isSignup
        ? authApi.signup({ name: name.trim(), email: email.trim(), password })
        : authApi.login({ email: email.trim(), password }),
    onSuccess: (data) => {
      setAuth({ token: data.token, user: data.user });
      pushToast({
        tone: 'success',
        title: isSignup ? 'Account created' : 'Welcome back',
        message: `Signed in as ${data.user.name}.`,
      });
      navigate(data.user.role === 'admin' ? '/admin' : `/match/${DEFAULT_MATCH_ID}`);
    },
    onError: (err) => {
      setLocalError(err.message);
    },
  });

  function handleSubmit(e) {
    e.preventDefault();
    setLocalError('');
    if (isSignup && name.trim().length < 2) {
      setLocalError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!email.trim().includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (isSignup && password.length < 8) {
      setLocalError('Password must be at least 8 characters.');
      return;
    }
    if (!password) {
      setLocalError('Password is required.');
      return;
    }
    mutation.mutate();
  }

  return (
    <div className="mx-auto max-w-md py-6 sm:py-12">
      <div className="rounded-2xl border border-[#1e2a47] bg-[#0e1526] p-6 sm:p-8 shadow-xl">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-extrabold text-white">
            {isSignup ? 'Join Krikbuzz Live' : 'Welcome Back'}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {isSignup
              ? 'Create a free fan account to predict overs and chat live.'
              : 'Sign in to track your predictions, rank, and chat history.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {isSignup && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Display Name
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav"
                className="w-full rounded-lg border border-[#243255] bg-[#0a1020] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
              className="w-full rounded-lg border border-[#243255] bg-[#0a1020] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
                className="w-full rounded-lg border border-[#243255] bg-[#0a1020] px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute inset-y-0 right-2 flex items-center px-1.5 text-slate-400 hover:text-white"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {localError && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
            >
              {localError}
            </div>
          )}

          <button
            type="submit"
            disabled={mutation.isPending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition"
          >
            {isSignup ? <UserPlus className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
            {mutation.isPending
              ? isSignup
                ? 'Creating account...'
                : 'Signing in...'
              : isSignup
                ? 'Create Account'
                : 'Sign In'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-400">
          {isSignup ? (
            <>
              Already have an account?{' '}
              <Link to="/login" className="font-semibold text-blue-400 hover:underline">
                Log in
              </Link>
            </>
          ) : (
            <>
              New to Krikbuzz Live?{' '}
              <Link to="/signup" className="font-semibold text-blue-400 hover:underline">
                Sign up free
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
