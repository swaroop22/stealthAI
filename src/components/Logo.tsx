import { useId } from "react";

/** The StealthAI mark: an S for the name and a dot for live listening. Keep public/favicon.svg and build/icon.svg in step. */
export function Logo({ size = 32 }: { size?: number }) {
  const gradient = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22c55e" />
          <stop offset="1" stopColor="#0b6b3a" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${gradient})`} />
      <path d="M33 15H27a8.5 8.5 0 0 0 0 17h10a8.5 8.5 0 0 1 0 17H19" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
      <circle cx="45" cy="15" r="4.5" fill="#d9f99d" />
    </svg>
  );
}
