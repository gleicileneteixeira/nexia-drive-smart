/**
 * Bolinha rica do Feed (página inicial = todas as categorias).
 * Rosa com volume: gradiente, brilho, sombra, celular com play,
 * coração e faíscas douradas — combinando com Psico/Teórico/Prático.
 * Sem ícone fininho/chapado.
 */
import { useId } from "react";

export function FeedBolinha({ size, className }: { size?: number; className?: string }) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg
      width={size}
      height={size}
      className={className}
      viewBox="0 0 120 120"
      role="img"
      aria-label="Feed — todas as categorias"
      style={{ filter: "drop-shadow(0 6px 14px rgba(190,24,93,.45))" }}
    >
      <defs>
        <linearGradient id={`${u}feedBubble`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fda4c8" />
          <stop offset="55%" stopColor="#ec4899" />
          <stop offset="100%" stopColor="#be185d" />
        </linearGradient>
        <linearGradient id={`${u}feedScreen`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff1f6" />
          <stop offset="100%" stopColor="#fbcfe8" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="54" fill={`url(#${u}feedBubble)`} stroke="#fff" strokeWidth="4" />
      <circle cx="60" cy="60" r="47" fill="none" stroke="#ffffff" strokeOpacity=".55" strokeWidth="2" />
      <ellipse cx="42" cy="26" rx="24" ry="10" fill="#ffffff" opacity=".45" />
      {/* celular */}
      <rect x="42" y="28" width="38" height="64" rx="10" fill="#fff" stroke="#831843" strokeWidth="4" />
      <rect x="47" y="36" width="28" height="48" rx="7" fill={`url(#${u}feedScreen)`} />
      <circle cx="70" cy="46" r="10" fill="#f472b6" opacity=".75" />
      <ellipse cx="53" cy="76" rx="11" ry="8" fill="#f9a8d4" opacity=".9" />
      <rect x="53" y="31" width="16" height="4" rx="2" fill="#831843" />
      {/* play */}
      <circle cx="61" cy="60" r="15" fill="#fff" stroke="#ec4899" strokeWidth="3" />
      <path d="M56 51 L56 69 L72 60 Z" fill="#db2777" />
      <rect x="50" y="80" width="22" height="4" rx="2" fill="#f9a8d4" />
      <rect x="50" y="80" width="13" height="4" rx="2" fill="#be185d" />
      {/* coração */}
      <circle cx="94" cy="28" r="17" fill="#ec4899" stroke="#fff" strokeWidth="4" />
      <path
        d="M94 38 C86 31 83 26 86.5 21.5 C89.5 18 94 20 94 24 C94 20 98.5 18 101.5 21.5 C105 26 102 31 94 38 Z"
        fill="#fff"
      />
      {/* faíscas */}
      <path d="M18 34 L21 42 L29 45 L21 48 L18 56 L15 48 L7 45 L15 42 Z" fill="#fbbf24" />
      <path d="M102 82 L104.5 88 L110 90.5 L104.5 93 L102 99 L99.5 93 L94 90.5 L99.5 88 Z" fill="#fbbf24" />
      <path d="M28 88 L30 93 L35 95 L30 97 L28 102 L26 97 L21 95 L26 93 Z" fill="#fff" />
    </svg>
  );
}
