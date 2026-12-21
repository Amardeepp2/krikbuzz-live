import { useQuery } from '@tanstack/react-query';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function fetchHealth() {
  const res = await fetch(`${API_BASE}/health`);
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

export default function App() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
  });

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <section className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#11182c] p-8 shadow-xl">
        <div className="flex items-center gap-3 mb-4">
          <span className="h-3 w-3 rounded-full bg-emerald-500" aria-hidden="true" />
          <h1 className="text-2xl font-bold tracking-tight">Krikbuzz Live</h1>
        </div>
        <p className="text-slate-300 mb-6">
          Stage 1 project foundation is ready. Full live match centre UI arrives in Stage 6.
        </p>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm">
          <div className="font-semibold text-slate-200 mb-2">Backend Health</div>
          {isLoading && <p className="text-slate-400">Checking API status...</p>}
          {isError && (
            <p className="text-amber-400">
              API server is not reachable. Start the backend and ensure PostgreSQL is configured.
            </p>
          )}
          {data && (
            <dl className="space-y-1 text-slate-300">
              <div className="flex justify-between">
                <dt>Status</dt>
                <dd className={data.ok ? 'text-emerald-400' : 'text-amber-400'}>
                  {data.data.status}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Database</dt>
                <dd>{data.data.database}</dd>
              </div>
            </dl>
          )}
        </div>
      </section>
    </main>
  );
}
