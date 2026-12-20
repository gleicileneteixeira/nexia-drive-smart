// Servidor das afiliadas — Pix automático DESLIGADO por padrão.
// Só envia se TODAS as travas abrirem:
// 1) ela aprovar ligar (config pagamentoAutomaticoAprovado=true, feito na tela)
// 2) variável AFILIADAS_PIX_AUTOMATICO=1 no servidor
// 3) comissão classificada "a_pagar" por avaliarComissao (pagamento confirmado,
//    sem auto-compra/reembolso/duplicidade)
// Destino: chave Pix em qualquer conta (CPF/e-mail/telefone/aleatória) via
// envio Pix da Efí; se a afiliada tiver conta Efí, split também é opção futura.
// Nenhum envio real acontece neste pacote local.
import { avaliarComissao, type VendaAfiliada } from "./afiliadas.ts";

export type ConfigAfiliadas = { pagamentoAutomaticoAprovado: boolean; aprovadoPor?: string; aprovadoEm?: string };
export const CONFIG_AFILIADAS_PADRAO: ConfigAfiliadas = { pagamentoAutomaticoAprovado: false };

export function podePagarAutomatico(cfg: ConfigAfiliadas, env: Record<string, string | undefined>): boolean {
  return cfg.pagamentoAutomaticoAprovado === true && env.AFILIADAS_PIX_AUTOMATICO === "1";
}

export async function processarComissao(
  venda: VendaAfiliada & { chavePix: string },
  cfg: ConfigAfiliadas,
  env: Record<string, string | undefined>,
  enviarPix: (chave: string, centavos: number, transacaoId: string) => Promise<{ ok: boolean; erro?: string }>,
): Promise<{ status: string; detalhe: string }> {
  const avaliacao = avaliarComissao(venda);
  if (avaliacao.status !== "a_pagar") return { status: avaliacao.status, detalhe: avaliacao.motivo };
  if (!podePagarAutomatico(cfg, env))
    return { status: "a_pagar", detalhe: "Automático desligado/sem aprovação: fica na fila para ela aprovar e ligar." };
  if (!venda.chavePix?.trim()) return { status: "a_pagar", detalhe: "Afiliada sem chave Pix cadastrada." };
  const r = await enviarPix(venda.chavePix.trim(), avaliacao.comissaoCentavos, venda.transacaoId);
  return r.ok
    ? { status: "paga", detalhe: "Pix enviado e confirmado." }
    : { status: "a_pagar", detalhe: `Falhou (${r.erro ?? "erro"}): continua na fila, nada marcado como pago.` };
}
