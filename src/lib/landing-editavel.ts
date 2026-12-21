// Textos da tela de início (landing) editáveis pela super admin, sem código.
// Guardados em app_settings (key/value). Vazio = texto aprovado atual.
export const LANDING_CAMPOS = [
  { key: "landing_frase_estados", label: "Frase do topo (todos os estados)", padrao: "Para todos os estados do Brasil", max: 80 },
  { key: "landing_titulo", label: "Título principal", padrao: "Garanta sua aprovação de primeira nas provas", max: 90 },
  { key: "landing_subtitulo", label: "Texto abaixo do título", padrao: "Kit completo para aprovação no psicotécnico e na prova teórica de habilitação, em linguagem simples e sem mensalidade. Pare de decorar e venha aprender de verdade.", max: 220 },
  { key: "landing_botao", label: "Texto do botão principal", padrao: "GARANTA SEU KIT AGORA", max: 40 },
  { key: "landing_ano", label: "Ano que aparece na tela", padrao: String(new Date().getFullYear()), max: 4 },
] as const;

export type LandingKey = (typeof LANDING_CAMPOS)[number]["key"];
export type LandingTextos = Record<LandingKey, string>;

export function landingPadrao(): LandingTextos {
  return Object.fromEntries(LANDING_CAMPOS.map((c) => [c.key, c.padrao])) as LandingTextos;
}

export function validarLanding(t: LandingTextos): string | null {
  for (const c of LANDING_CAMPOS) {
    const v = (t[c.key] ?? "").trim();
    if (!v) return `Preencha: ${c.label}.`;
    if (v.length > c.max) return `${c.label}: no máximo ${c.max} letras (tem ${v.length}).`;
  }
  if (!/^\d{4}$/.test(t.landing_ano.trim())) return "Ano: digite 4 números, ex.: 2027.";
  const ano = Number(t.landing_ano);
  if (ano < 2024 || ano > 2100) return "Ano fora do esperado (2024 a 2100).";
  return null;
}
