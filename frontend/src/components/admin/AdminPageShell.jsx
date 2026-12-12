export default function AdminPageShell({ children, accent = '#ef4444' }) {
  return (
    <div className="relative min-h-full" style={{ '--accent': accent }}>
      {/* Ambient background glows */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-32 -right-32 h-96 w-96 rounded-full blur-3xl opacity-[0.07]" style={{ background: accent }} />
        <div className="absolute top-1/3 left-10 h-72 w-72 rounded-full blur-3xl opacity-[0.04]" style={{ background: '#3b82f6' }} />
        <div className="absolute bottom-10 right-1/4 h-64 w-64 rounded-full blur-3xl opacity-[0.04]" style={{ background: '#8b5cf6' }} />
        {/* Dot-grid overlay */}
        <div
          className="absolute inset-0 opacity-[0.025]"
          style={{
            backgroundImage: 'radial-gradient(circle, #94a3b8 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
      </div>
      {/* Entrance animation wrapper */}
      <div
        className="animate-fadein px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto"
        style={{
          animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'none'
            : 'fadein 0.3s ease-out both',
        }}
      >
        {children}
      </div>
    </div>
  );
}
