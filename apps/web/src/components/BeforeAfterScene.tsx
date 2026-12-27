/** La idea de Cotar en un dibujo: el deslizador arregla la casa. Movimiento en index.css. */
export function BeforeAfterScene({ className = '' }: { className?: string }) {
  return (
    <div className={`scene relative overflow-hidden rounded-3xl ${className}`} aria-hidden="true">
      <svg viewBox="0 0 320 180" className="block w-full">
        <rect width="320" height="180" className="fill-before" />
        <path d="M0 150h320v30H0z" className="fill-ink/20" />
        <g className="fill-none stroke-ink stroke-3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M104 150V86l56-44 56 44v64z" className="fill-canvas/50" />
          <path d="M92 95l36-28m14-11 18-14 68 53" />
          <path d="M146 150v-36h28v36M120 98h16v16h-16zM184 98h16v16h-16z" />
          <path d="m120 98 16 16M199 126l-8 8 6 6-7 10M112 122l7 6-4 7" className="stroke-2" />
          <path d="M236 150c2-14-4-18-6-22m6 22c2-8 8-10 10-16M78 150c0-9-6-12-9-14" className="stroke-2" />
        </g>
      </svg>
      <div className="scene-after absolute inset-0">
        <svg viewBox="0 0 320 180" className="block w-full">
          <rect width="320" height="180" className="fill-brand" />
          <circle cx="268" cy="42" r="17" className="fill-selected" />
          <path d="M0 150h320v30H0z" className="fill-ink/25" />
          <g className="stroke-ink stroke-3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M104 150V86l56-44 56 44v64z" className="fill-surface" />
            <path d="M92 95l68-53 68 53" className="fill-none" />
            <path d="M146 150v-36h28v36z" className="fill-before" />
            <path d="M120 98h16v16h-16zM184 98h16v16h-16z" className="fill-selected" />
            <path d="M238 150v-16M76 150v-14" className="fill-none" />
            <circle cx="238" cy="122" r="13" className="fill-canvas" /><circle cx="76" cy="127" r="10" className="fill-canvas" />
          </g>
        </svg>
      </div>
      <span className="scene-line absolute inset-y-0 w-1 -translate-x-1/2 bg-surface">
        <span className="absolute top-1/2 left-1/2 size-8 -translate-1/2 rounded-full border-4 border-surface bg-selected shadow-md" />
      </span>
    </div>
  );
}
