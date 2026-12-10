/** The same as public/icon.svg. The name is always next to it, so it is only decoration. */
export function Logo({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 64 64" className={className}>
      <rect width="64" height="64" rx="14" fill="#7A2E1F" />
      <circle cx="32" cy="18" r="3.2" fill="#FBF5EE" />
      <path d="M13 42a19 19 0 0 1 38 0z" fill="#FBF5EE" />
      <rect x="9" y="44" width="46" height="5" rx="2.5" fill="#FBF5EE" />
    </svg>
  );
}
