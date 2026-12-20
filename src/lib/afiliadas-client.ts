// Captura do ?ref= na landing: guarda 30 dias no aparelho.
// Suporte (WhatsApp) nunca apaga nem troca a atribuição.
import { registrarClique, type Atribuicao } from "./afiliadas";

const CHAVE = "cnh-afiliada-ref";

export function capturarRefAfiliada(): Atribuicao | null {
  try {
    const atual = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as Atribuicao | null;
    const ref = new URLSearchParams(window.location.search).get("ref");
    const nova = registrarClique(atual, ref, new Date(), "link");
    if (nova) localStorage.setItem(CHAVE, JSON.stringify(nova));
    return nova;
  } catch { return null; }
}

export function refAfiliadaAtual(): string | null {
  try {
    const a = JSON.parse(localStorage.getItem(CHAVE) ?? "null") as Atribuicao | null;
    return a && new Date(a.expiraEm) > new Date() ? a.codigo : null;
  } catch { return null; }
}
