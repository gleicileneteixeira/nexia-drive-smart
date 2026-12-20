/**
 * Ícones ricos do menu inferior (bolinhas) — CNH Fora da Caixinha.
 * Semirrealista rosa: gradiente, brilho, sombra e detalhe (telhado/janela
 * acesa, giros do cérebro, telinha com coração) — nada de ícone fininho.
 * Mesma assinatura do LucideIcon (className). Integrado na barra surpresa (2026-12-20).
 */
import { useId, type SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function useUid() {
  return useId().replace(/[^a-zA-Z0-9]/g, "");
}

function Sparkle({ x, y, r, fill = "#fde047" }: { x: number; y: number; r: number; fill?: string }) {
  const p = `${x},${y - r} ${x + r * 0.32},${y - r * 0.32} ${x + r},${y} ${x + r * 0.32},${y + r * 0.32} ${x},${y + r} ${x - r * 0.32},${y + r * 0.32} ${x - r},${y} ${x - r * 0.32},${y - r * 0.32}`;
  return <polygon points={p} fill={fill} />;
}

function Heart({ x, y, s, fill = "#fff" }: { x: number; y: number; s: number; fill?: string }) {
  return (
    <path
      d={`M${x} ${y + s} C${x - s * 1.5} ${y} ${x - s * 0.9} ${y - s} ${x} ${y - s * 0.35} C${x + s * 0.9} ${y - s} ${x + s * 1.5} ${y} ${x} ${y + s}Z`}
      fill={fill}
    />
  );
}

/** Início — casinha rosa com telhado, janela acesa, porta com coração e arbustos. */
export function IconeInicio(props: IconProps) {
  const u = useUid();
  return (
    <svg viewBox="0 0 96 96" aria-hidden {...props}>
      <defs>
        <linearGradient id={`${u}roof`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f472b6" /><stop offset="1" stopColor="#be185d" />
        </linearGradient>
        <linearGradient id={`${u}body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff1f6" /><stop offset="1" stopColor="#f9a8d4" />
        </linearGradient>
        <linearGradient id={`${u}door`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#db2777" /><stop offset="1" stopColor="#831843" />
        </linearGradient>
        <radialGradient id={`${u}win`} cx="0.5" cy="0.4" r="0.8">
          <stop offset="0" stopColor="#fef9c3" /><stop offset="1" stopColor="#f59e0b" />
        </radialGradient>
      </defs>
      <ellipse cx="48" cy="88" rx="30" ry="5" fill="#831843" opacity="0.18" />
      <circle cx="16" cy="79" r="11" fill="#db2777" /><circle cx="27" cy="83" r="9" fill="#ec4899" />
      <circle cx="80" cy="79" r="11" fill="#db2777" /><circle cx="69" cy="83" r="9" fill="#ec4899" />
      <circle cx="15" cy="76" r="2" fill="#fde047" /><circle cx="81" cy="76" r="2" fill="#fde047" />
      <rect x="64" y="17" width="10" height="20" rx="3" fill="#db2777" />
      <rect x="62" y="14" width="14" height="6" rx="3" fill="#be185d" />
      <rect x="21" y="41" width="54" height="45" rx="6" fill={`url(#${u}body)`} />
      <polygon points="9,47 48,14 87,47 75,47 48,25 21,47" fill={`url(#${u}roof)`} />
      <polyline points="9,47 48,14 87,47" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="48" cy="40" r="7.5" fill="#fff" />
      <circle cx="48" cy="40" r="5.5" fill={`url(#${u}win)`} />
      <path d="M48 35v10M43 40h10" stroke="#fff" strokeWidth="1.6" />
      <rect x="27" y="54" width="11" height="12" rx="3" fill="#fff" />
      <rect x="29" y="56" width="7" height="8" rx="2" fill={`url(#${u}win)`} />
      <rect x="58" y="54" width="11" height="12" rx="3" fill="#fff" />
      <rect x="60" y="56" width="7" height="8" rx="2" fill={`url(#${u}win)`} />
      <path d="M40 86V65a8 8 0 0 1 16 0v21Z" fill={`url(#${u}door)`} />
      <Heart x={48} y={68} s={4} />
      <circle cx="53" cy="76" r="1.8" fill="#fde047" />
      <ellipse cx="35" cy="52" rx="13" ry="6" fill="#fff" opacity="0.35" />
      <Sparkle x={14} y={24} r={5} /><Sparkle x={84} y={30} r={4} fill="#fff" />
    </svg>
  );
}

/** Treino (psicotécnico) — cérebro rosa detalhado com raio dourado brilhando. */
export function IconeTreino(props: IconProps) {
  const u = useUid();
  const lobes: Array<[number, number, number]> = [
    [30, 38, 18], [66, 38, 18], [26, 60, 17], [70, 60, 17],
    [48, 27, 20], [48, 68, 18], [39, 48, 19], [57, 48, 19],
  ];
  return (
    <svg viewBox="0 0 96 96" aria-hidden {...props}>
      <defs>
        <linearGradient id={`${u}brain`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fce7f3" /><stop offset="1" stopColor="#ec4899" />
        </linearGradient>
        <linearGradient id={`${u}bolt`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fef08a" /><stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <ellipse cx="48" cy="87" rx="29" ry="5" fill="#831843" opacity="0.18" />
      {lobes.map(([cx, cy, r], i) => (
        <circle key={`o${i}`} cx={cx} cy={cy} r={r + 2} fill="#9d174d" />
      ))}
      {lobes.map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill={`url(#${u}brain)`} />
      ))}
      <g fill="none" stroke="#be185d" strokeOpacity="0.55" strokeWidth="2.6" strokeLinecap="round">
        <path d="M22 34a9 9 0 0 1 12-6" /><path d="M74 34a9 9 0 0 0-12-6" />
        <path d="M20 58a9 9 0 0 0 11 7" /><path d="M76 58a9 9 0 0 1-11 7" />
        <path d="M36 22a8 8 0 0 1 10-3" /><path d="M60 22a8 8 0 0 0-10-3" />
      </g>
      <g fill="none" stroke="#fff" strokeOpacity="0.65" strokeWidth="1.8" strokeLinecap="round">
        <path d="M25 38a7 7 0 0 1 8-4" /><path d="M71 38a7 7 0 0 0-8-4" />
        <path d="M24 62a7 7 0 0 0 8 5" /><path d="M72 62a7 7 0 0 1-8 5" />
      </g>
      <line x1="48" y1="12" x2="48" y2="82" stroke="#be185d" strokeOpacity="0.3" strokeWidth="2" />
      <polygon
        points="54,17 35,53 45,53 39,80 65,42 52,42"
        fill={`url(#${u}bolt)`} stroke="#fff" strokeWidth="3" strokeLinejoin="round"
      />
      <ellipse cx="33" cy="30" rx="14" ry="7" fill="#fff" opacity="0.4" />
      <Sparkle x={13} y={18} r={5} /><Sparkle x={85} y={22} r={4} fill="#fff" />
      <Sparkle x={86} y={66} r={3.5} />
    </svg>
  );
}

/** Feed — celular rosa com vídeo, play, barrinha e coração flutuando. */
export function IconeFeed(props: IconProps) {
  const u = useUid();
  return (
    <svg viewBox="0 0 96 96" aria-hidden {...props}>
      <defs>
        <linearGradient id={`${u}frame`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#db2777" /><stop offset="1" stopColor="#831843" />
        </linearGradient>
        <linearGradient id={`${u}screen`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fdf2f8" /><stop offset="1" stopColor="#f9a8d4" />
        </linearGradient>
        <linearGradient id={`${u}play`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ec4899" /><stop offset="1" stopColor="#be185d" />
        </linearGradient>
        <clipPath id={`${u}clip`}><rect x="30" y="11" width="36" height="74" rx="8" /></clipPath>
      </defs>
      <ellipse cx="48" cy="90" rx="24" ry="5" fill="#831843" opacity="0.18" />
      <rect x="68" y="30" width="4" height="14" rx="2" fill="#be185d" />
      <rect x="25" y="36" width="4" height="12" rx="2" fill="#be185d" />
      <rect x="27" y="7" width="42" height="82" rx="11" fill={`url(#${u}frame)`} />
      <rect x="30" y="11" width="36" height="74" rx="8" fill={`url(#${u}screen)`} />
      <g clipPath={`url(#${u}clip)`}>
        <circle cx="59" cy="25" r="5" fill="#fde047" />
        <ellipse cx="40" cy="52" rx="17" ry="13" fill="#f472b6" opacity="0.8" />
        <ellipse cx="60" cy="56" rx="16" ry="12" fill="#db2777" opacity="0.8" />
        <ellipse cx="41" cy="24" rx="11" ry="18" fill="#fff" opacity="0.35" />
      </g>
      <rect x="41" y="14" width="14" height="4" rx="2" fill="#831843" />
      <circle cx="48" cy="45" r="12" fill="#fff" />
      <polygon points="44,38 44,52 56,45" fill={`url(#${u}play)`} />
      <rect x="35" y="70" width="26" height="3.5" rx="1.75" fill="#fff" opacity="0.85" />
      <rect x="35" y="70" width="15" height="3.5" rx="1.75" fill="#be185d" />
      <circle cx="50" cy="71.75" r="3" fill="#fff" stroke="#be185d" strokeWidth="1.4" />
      <rect x="35" y="77" width="19" height="3" rx="1.5" fill="#be185d" opacity="0.55" />
      <rect x="35" y="81.5" width="12" height="2.6" rx="1.3" fill="#be185d" opacity="0.4" />
      <circle cx="74" cy="23" r="11" fill={`url(#${u}play)`} />
      <Heart x={74} y={24} s={5.5} />
      <Sparkle x={17} y={24} r={5} /><Sparkle x={82} y={52} r={4} />
      <Sparkle x={15} y={66} r={3.5} fill="#fff" />
    </svg>
  );
}

/** Teórico — livro rosa aberto com marcador dourado. */
export function IconeTeorico(props: IconProps) {
  const u = useUid();
  return (
    <svg viewBox="0 0 96 96" aria-hidden {...props}>
      <defs><linearGradient id={`${u}cov`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f472b6"/><stop offset="1" stopColor="#be185d"/></linearGradient></defs>
      <ellipse cx="48" cy="88" rx="30" ry="5" fill="#831843" opacity="0.18"/>
      <path d="M48 24C40 16 28 14 16 17v58c12-3 24-1 32 7 8-8 20-10 32-7V17c-12-3-24-1-32 7Z" fill={`url(#${u}cov)`}/>
      <path d="M48 29C41 22 31 20 21 22v48c10-2 20 0 27 6 7-6 17-8 27-6V22c-10-2-20 0-27 7Z" fill="#fff1f6"/>
      <path d="M48 29v47" stroke="#f9a8d4" strokeWidth="3"/>
      <g stroke="#db2777" strokeOpacity=".55" strokeWidth="3" strokeLinecap="round"><path d="M27 32c5-1 10 0 15 3M27 42c5-1 10 0 15 3M27 52c5-1 10 0 15 3M54 35c5-3 10-4 15-3M54 45c5-3 10-4 15-3M54 55c5-3 10-4 15-3"/></g>
      <path d="M66 17v22l-6-5-6 5V15c4 0 8 1 12 2Z" fill="#f59e0b"/>
      <ellipse cx="32" cy="24" rx="13" ry="5" fill="#fff" opacity=".35"/>
      <Sparkle x={14} y={14} r={5}/><Sparkle x={85} y={20} r={4} fill="#fff"/>
    </svg>
  );
}

/** Prático / Simulador — volante rosa com centro dourado. */
export function IconeVolante(props: IconProps) {
  const u = useUid();
  return (
    <svg viewBox="0 0 96 96" aria-hidden {...props}>
      <defs><radialGradient id={`${u}rim`} cx=".35" cy=".3" r=".9"><stop offset="0" stopColor="#f9a8d4"/><stop offset=".55" stopColor="#ec4899"/><stop offset="1" stopColor="#831843"/></radialGradient></defs>
      <ellipse cx="48" cy="90" rx="28" ry="5" fill="#831843" opacity="0.18"/>
      <circle cx="48" cy="48" r="38" fill="none" stroke={`url(#${u}rim)`} strokeWidth="11"/>
      <circle cx="48" cy="48" r="38" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2" strokeDasharray="60 180" strokeLinecap="round" transform="rotate(-120 48 48)"/>
      <path d="M48 48 16 38M48 48l32-10M48 48v34" stroke="#be185d" strokeWidth="9" strokeLinecap="round"/>
      <circle cx="48" cy="48" r="14" fill="#fff"/><circle cx="48" cy="48" r="10" fill="#f59e0b"/>
      <Heart x={48} y={49} s={5}/>
      <Sparkle x={84} y={16} r={5}/><Sparkle x={13} y={22} r={4} fill="#fff"/>
    </svg>
  );
}

/** Placas — placa de regulamentação rosa/vermelha no poste, para estudar. */
export function IconePlacas(props: IconProps) {
  const u = useUid();
  return (
    <svg viewBox="0 0 96 96" aria-hidden {...props}>
      <defs><linearGradient id={`${u}post`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#f9a8d4"/><stop offset="1" stopColor="#9d174d"/></linearGradient></defs>
      <ellipse cx="48" cy="90" rx="24" ry="5" fill="#831843" opacity="0.18"/>
      <rect x="44" y="46" width="8" height="42" rx="3" fill={`url(#${u}post)`}/>
      <circle cx="48" cy="34" r="30" fill="#dc2626"/>
      <circle cx="48" cy="34" r="23" fill="#fff"/>
      <path d="M32 50 64 18" stroke="#dc2626" strokeWidth="9" strokeLinecap="round"/>
      <ellipse cx="37" cy="17" rx="13" ry="5" fill="#fff" opacity=".55" transform="rotate(-18 37 17)"/>
      <circle cx="48" cy="62" r="3" fill="#fde047"/>
      <Sparkle x={84} y={14} r={5}/><Sparkle x={13} y={20} r={4} fill="#fff"/>
    </svg>
  );
}

/** Cronograma — calendário rosa com dias marcados. */
export function IconeCronograma(props: IconProps) {
  const u = useUid();
  return (
    <svg viewBox="0 0 96 96" aria-hidden {...props}>
      <defs><linearGradient id={`${u}cal`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fdf2f8"/><stop offset="1" stopColor="#fbcfe8"/></linearGradient></defs>
      <ellipse cx="48" cy="90" rx="29" ry="5" fill="#831843" opacity="0.18"/>
      <rect x="14" y="18" width="68" height="66" rx="10" fill={`url(#${u}cal)`} stroke="#be185d" strokeWidth="3"/>
      <path d="M14 28a10 10 0 0 1 10-10h48a10 10 0 0 1 10 10v12H14Z" fill="#db2777"/>
      <rect x="28" y="10" width="7" height="18" rx="3.5" fill="#831843"/><rect x="61" y="10" width="7" height="18" rx="3.5" fill="#831843"/>
      <g fill="#f472b6"><circle cx="28" cy="54" r="4"/><circle cx="42" cy="54" r="4"/><circle cx="56" cy="54" r="4"/><circle cx="70" cy="54" r="4"/><circle cx="28" cy="68" r="4"/><circle cx="56" cy="68" r="4"/><circle cx="70" cy="68" r="4"/></g>
      <circle cx="42" cy="68" r="8" fill="#f59e0b"/><path d="m38 68 3 3 5-6" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/>
      <ellipse cx="32" cy="24" rx="14" ry="4" fill="#fff" opacity=".4"/>
      <Sparkle x={86} y={16} r={5}/>
    </svg>
  );
}

/** Toxicológico — frasquinho de exame rosa com gota dourada. */
export function IconeToxicologico(props: IconProps) {
  const u = useUid();
  return (
    <svg viewBox="0 0 96 96" aria-hidden {...props}>
      <defs><linearGradient id={`${u}liq`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f9a8d4"/><stop offset="1" stopColor="#db2777"/></linearGradient></defs>
      <ellipse cx="48" cy="90" rx="25" ry="5" fill="#831843" opacity="0.18"/>
      <path d="M40 14h16v18l14 22a20 20 0 0 1-17 31H43a20 20 0 0 1-17-31l14-22Z" fill="#fff1f6" stroke="#be185d" strokeWidth="3"/>
      <path d="M33 58h30l7 11a14 14 0 0 1-12 21H38a14 14 0 0 1-12-21Z" fill={`url(#${u}liq)`}/>
      <rect x="36" y="8" width="24" height="9" rx="4" fill="#831843"/>
      <circle cx="42" cy="72" r="4" fill="#fff" opacity=".8"/><circle cx="56" cy="80" r="3" fill="#fff" opacity=".7"/><circle cx="52" cy="66" r="2.4" fill="#fde047"/>
      <path d="M48 34c5 7 8 11 8 15a8 8 0 1 1-16 0c0-4 3-8 8-15Z" fill="#f59e0b"/>
      <ellipse cx="39" cy="48" rx="5" ry="13" fill="#fff" opacity=".45"/>
      <Sparkle x={82} y={20} r={5}/><Sparkle x={15} y={28} r={4} fill="#fff"/>
    </svg>
  );
}
