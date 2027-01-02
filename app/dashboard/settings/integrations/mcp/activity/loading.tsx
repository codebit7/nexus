const BAR = 'rounded bg-[var(--border-subtle)]';

export default function McpActivityLoading() {
  return (
    <div className="flex h-full animate-pulse flex-col bg-[var(--bg-page)]" aria-busy="true">
      <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className={`h-7 w-28 ${BAR}`} />
        <div className={`mt-2 h-4 w-72 ${BAR}`} />
        <div className="mt-6 flex gap-2 border-b border-[var(--border-subtle)] pb-5">
          {[72, 96, 88, 84].map((width) => <div key={width} className={`h-9 ${BAR}`} style={{ width }} />)}
        </div>
        <div className="mt-5 border-b border-[var(--border-subtle)] pb-3">
          <div className={`h-3 w-24 ${BAR}`} />
        </div>
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="grid min-h-12 grid-cols-[88px_1fr_1.4fr_1fr_92px] items-center gap-3 border-b border-[var(--border-subtle)]">
            <div className={`h-3 w-12 ${BAR}`} />
            <div className={`h-3 w-24 ${BAR}`} />
            <div className={`h-3 w-36 ${BAR}`} />
            <div className={`h-3 w-28 ${BAR}`} />
            <div className={`h-3 w-14 justify-self-end ${BAR}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
