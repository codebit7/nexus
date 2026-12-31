const BAR = 'rounded bg-[var(--border-subtle)]';

export default function McpConnectionsLoading() {
  return (
    <div className="flex h-full animate-pulse flex-col bg-[var(--bg-page)]" aria-busy="true">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--border-subtle)] px-4 sm:px-8">
        <div className={`h-8 w-8 ${BAR}`} />
        <div className={`h-4 w-36 ${BAR}`} />
      </div>
      <div className="mx-auto w-full max-w-[880px] space-y-5 p-4 sm:p-6 lg:space-y-6 lg:p-8">
        {[0, 1].map((card) => (
          <div key={card} className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <div className={`h-9 w-9 ${BAR}`} />
              <div className="space-y-2">
                <div className={`h-3.5 w-32 ${BAR}`} />
                <div className={`h-3 w-52 ${BAR}`} />
              </div>
            </div>
            <div className={`mt-5 h-10 ${BAR}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
