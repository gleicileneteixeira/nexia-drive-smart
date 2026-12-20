import { test } from "node:test";
import assert from "node:assert/strict";
import { comissaoCentavos, registrarClique, avaliarComissao, linkAfiliada, resumoPainelAfiliada, nomeCurto } from "../src/lib/afiliadas.ts";
import { processarComissao, CONFIG_AFILIADAS_PADRAO } from "../src/lib/afiliadas.server.ts";

const venda = (extra = {}) => ({
  transacaoId: "tx1", valorPagoCentavos: 2990, pagamentoConfirmado: true,
  compradora: { email: "aluna@x.com", cpf: "11111111111", telefone: "31988887777" },
  afiliada: { email: "afi@x.com", cpf: "22222222222", telefone: "31999996666", ativa: true, aprovada: true },
  chavePix: "afi@x.com", ...extra,
});

test("15% do valor realmente pago: 29,90->4,49 e 54,70->8,21", () => {
  assert.equal(comissaoCentavos(2990), 449);
  assert.equal(comissaoCentavos(5470), 821);
  assert.equal(comissaoCentavos(0), 0);
});
test("atribuição 30d: primeiro clique manda, suporte não rouba", () => {
  const t0 = new Date("2026-12-20T12:00:00Z");
  const a = registrarClique(null, "maria-abc", t0);
  assert.equal(registrarClique(a, "outra", new Date("2026-12-25T12:00:00Z")).codigo, "maria-abc");
  assert.equal(registrarClique(a, null, new Date("2026-12-25T12:00:00Z"), "suporte").codigo, "maria-abc");
  assert.equal(registrarClique(a, "outra", new Date("2027-01-25T12:00:00Z")).codigo, "outra");
});
test("travas: auto-compra, reembolso, duplicada, inativa, sem confirmação", () => {
  assert.equal(avaliarComissao(venda({ compradora: { email: "AFI@x.com" } })).status, "bloqueada_auto_compra");
  assert.equal(avaliarComissao(venda({ compradora: { cpf: "222.222.222-22" } })).status, "bloqueada_auto_compra");
  assert.equal(avaliarComissao(venda({ reembolsado: true })).status, "cancelada_reembolso");
  assert.equal(avaliarComissao(venda({ transacoesJaComissionadas: ["tx1"] })).status, "duplicada");
  assert.equal(avaliarComissao(venda({ afiliada: { ativa: false, aprovada: true } })).status, "bloqueada_inativa");
  assert.equal(avaliarComissao(venda({ pagamentoConfirmado: false })).status, "aguardando_confirmacao");
  assert.equal(avaliarComissao(venda()).status, "a_pagar");
});
test("Pix automático desligado sem aprovação: não envia", async () => {
  let chamou = false;
  const r = await processarComissao(venda(), CONFIG_AFILIADAS_PADRAO, { AFILIADAS_PIX_AUTOMATICO: "1" },
    async () => { chamou = true; return { ok: true }; });
  assert.equal(r.status, "a_pagar"); assert.equal(chamou, false);
});
test("aprovado+ligado envia 449; falha continua a_pagar", async () => {
  const cfg = { pagamentoAutomaticoAprovado: true };
  const ok = await processarComissao(venda(), cfg, { AFILIADAS_PIX_AUTOMATICO: "1" },
    async (_c, centavos) => { assert.equal(centavos, 449); return { ok: true }; });
  assert.equal(ok.status, "paga");
  const falha = await processarComissao(venda(), cfg, { AFILIADAS_PIX_AUTOMATICO: "1" },
    async () => ({ ok: false, erro: "api caiu" }));
  assert.equal(falha.status, "a_pagar");
});
test("link próprio", () => assert.equal(linkAfiliada("https://x.app/", "maria-abc"), "https://x.app/?ref=maria-abc"));

test("painel afiliada: vendas, a receber, aguardando e já pago", () => {
  const r = resumoPainelAfiliada([
    { id:"1", data:"2026-12-20", valorPagoCentavos:2990, comissaoCentavos:449, status:"a_pagar" },
    { id:"2", data:"2026-12-20", valorPagoCentavos:2990, comissaoCentavos:449, status:"paga" },
    { id:"3", data:"2026-12-20", valorPagoCentavos:5470, comissaoCentavos:821, status:"aguardando_confirmacao" },
    { id:"4", data:"2026-12-20", valorPagoCentavos:2990, comissaoCentavos:0, status:"cancelada_reembolso" },
  ]);
  assert.deepEqual(r, { vendasConfirmadas:2, aReceberCentavos:449, aguardandoConfirmacaoCentavos:821, jaPagoCentavos:449, canceladoCentavos:0 });
  assert.equal(nomeCurto("Maria Silva"), "Maria");
});

test("cancelada entra no cancelado do painel e não no a receber", () => {
  const r = resumoPainelAfiliada([
    { id:"5", data:"2026-12-20", valorPagoCentavos:2990, comissaoCentavos:0, status:"cancelada" },
  ]);
  assert.equal(r.aReceberCentavos, 0);
  assert.equal(r.vendasConfirmadas, 0);
});
