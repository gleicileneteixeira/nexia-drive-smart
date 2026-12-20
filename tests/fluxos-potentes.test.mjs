// Testes da lógica pura. Rodar: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONFIG_PADRAO, parseConfigGestao, normalizarDelay, podeDisparar,
  classificarAutomatico, colunaAtual, diasParadoPendente,
  disparoParadoDevido, planoMovimentoManual, podeEnviarDiario,
  metricasCampanha, ritmoAntiBan, validarTexto, primeiroTexto,
} from "../src/lib/fluxos-potentes.ts";

const MEIO_DIA_BR = new Date("2026-12-20T15:00:00Z"); // 12h Brasília
const MADRUGADA_BR = new Date("2026-12-20T06:00:00Z"); // 03h Brasília
const pessoa = (extra = {}) => ({
  id: "u1", nome: "Ana", telefone: "31999999999", accessReason: null,
  expiresAt: null, createdAt: "2026-12-20T10:00:00Z", pixPendenteDesde: null,
  comprou: false, colunaManual: null, entrouNaColunaEm: null, ...extra,
});
const tudoLigado = () => {
  const cfg = parseConfigGestao(structuredClone(CONFIG_PADRAO));
  cfg.disparoGeral = true;
  cfg.followupRecuperacaoAtivo = true;
  cfg.colunas.forEach((c) => (c.ativo = true));
  cfg.fluxos.forEach((f) => {
    f.ativo = true;
    f.aprovacao = { aprovadoPor: "ela", aprovadoEm: "2026-12-20T12:00:00Z",
      textoAprovado: primeiroTexto(f), quemAprovado: "quem está na coluna" };
  });
  return cfg;
};

test("nasce tudo desligado: geral, fluxos e colunas", () => {
  assert.equal(CONFIG_PADRAO.disparoGeral, false);
  assert.ok(CONFIG_PADRAO.fluxos.every((f) => !f.ativo && !f.aprovacao));
  assert.ok(CONFIG_PADRAO.colunas.every((c) => !c.ativo));
  const cfg = parseConfigGestao(null);
  assert.equal(cfg.disparoGeral, false);
});

test("trava: geral ligado mas coluna desligada NÃO dispara", () => {
  const cfg = tudoLigado();
  cfg.colunas.find((c) => c.id === "leads").ativo = false;
  const fluxo = cfg.fluxos[0];
  const v = podeDisparar(cfg, fluxo, primeiroTexto(fluxo), cfg.colunas[0], MEIO_DIA_BR);
  assert.equal(v.pode, false); assert.match(v.motivo, /Coluna/);
});

test("trava: geral ligado mas fluxo desligado NÃO dispara", () => {
  const cfg = tudoLigado(); cfg.fluxos[0].ativo = false;
  assert.equal(podeDisparar(cfg, cfg.fluxos[0], primeiroTexto(cfg.fluxos[0]), cfg.colunas[0], MEIO_DIA_BR).pode, false);
});

test("trava: sem aprovação inicial dela não dispara; texto mudado cai", () => {
  const cfg = tudoLigado(); cfg.fluxos[0].aprovacao = null;
  assert.match(podeDisparar(cfg, cfg.fluxos[0], primeiroTexto(cfg.fluxos[0]), cfg.colunas[0], MEIO_DIA_BR).motivo, /aprovação inicial/);
  const cfg2 = tudoLigado();
  assert.equal(podeDisparar(cfg2, cfg2.fluxos[0], "texto diferente do aprovado", cfg2.colunas[0], MEIO_DIA_BR).pode, false);
});

test("janela 08–20: madrugada bloqueia, meio-dia libera", () => {
  const cfg = tudoLigado();
  assert.equal(podeDisparar(cfg, cfg.fluxos[0], primeiroTexto(cfg.fluxos[0]), cfg.colunas[0], MADRUGADA_BR).pode, false);
  assert.equal(podeDisparar(cfg, cfg.fluxos[0], primeiroTexto(cfg.fluxos[0]), cfg.colunas[0], MEIO_DIA_BR).pode, true);
});

test("delay padrão 3s", () => {
  assert.equal(normalizarDelay(undefined), 3);
  assert.equal(normalizarDelay(null), 3);
  assert.equal(normalizarDelay(5), 5);
  assert.ok(CONFIG_PADRAO.fluxos.every((f) => f.blocos.every((b) => b.delaySegundos === 3)));
});

test("classificação automática Leads/Pendentes/Pagos/Sorteio", () => {
  assert.equal(classificarAutomatico(pessoa(), MEIO_DIA_BR), "leads");
  assert.equal(classificarAutomatico(pessoa({ pixPendenteDesde: "2026-12-19T10:00:00Z" }), MEIO_DIA_BR), "pendentes");
  assert.equal(classificarAutomatico(pessoa({ accessReason: "pago" }), MEIO_DIA_BR), "pagos");
  assert.equal(classificarAutomatico(pessoa({ comprou: true, pixPendenteDesde: "2026-12-19T10:00:00Z" }), MEIO_DIA_BR), "pagos");
  assert.equal(classificarAutomatico(pessoa({ accessReason: "sorteio", expiresAt: "2027-01-19T02:59:59Z" }), MEIO_DIA_BR), "sorteio");
  // sorteio vencido volta para Leads (conversão)
  assert.equal(classificarAutomatico(pessoa({ accessReason: "sorteio", expiresAt: "2026-12-01T02:59:59Z" }), MEIO_DIA_BR), "leads");
  assert.equal(diasParadoPendente(pessoa({ pixPendenteDesde: "2026-12-17T15:00:00Z" }), MEIO_DIA_BR), 3);
  const manual = colunaAtual(pessoa({ colunaManual: "pendentes" }), MEIO_DIA_BR);
  assert.deepEqual([manual.coluna, manual.automatica, manual.manual], ["pendentes", "leads", true]);
});

test("tempo parado: Lead parado 2h dispara 1ª msg; antes não; sem duplicar; comprou para", () => {
  const cfg = tudoLigado(); // leads: 120min
  const lead = pessoa({ createdAt: "2026-12-20T12:30:00Z", entrouNaColunaEm: "2026-12-20T12:30:00Z" });
  const devido = disparoParadoDevido(cfg, lead, [], MEIO_DIA_BR);
  assert.equal(devido.fluxo?.id, "followup-oferta");
  assert.equal(disparoParadoDevido(cfg, lead, [devido.chave], MEIO_DIA_BR).pode, false); // duplicar
  const recente = pessoa({ entrouNaColunaEm: "2026-12-20T14:30:00Z" });
  assert.equal(disparoParadoDevido(cfg, recente, [], MEIO_DIA_BR).pode, false); // só 30min
  assert.equal(disparoParadoDevido(cfg, pessoa({ ...lead, comprou: true }), [], MEIO_DIA_BR).pode, false);
  // moveu de coluna (manual p/ pagos): para
  assert.equal(disparoParadoDevido(cfg, pessoa({ ...lead, colunaManual: "pagos" }), [], MEIO_DIA_BR).pode, false);
  // coluna desligada mesmo com geral ligado: não
  cfg.colunas.find((c) => c.id === "leads").ativo = false;
  assert.equal(disparoParadoDevido(cfg, lead, [], MEIO_DIA_BR).pode, false);
});

test("tempo parado configurável por coluna (Pendente 60min)", () => {
  const cfg = tudoLigado();
  const pend = pessoa({ pixPendenteDesde: "2026-12-20T13:30:00Z", entrouNaColunaEm: "2026-12-20T13:30:00Z" });
  assert.equal(disparoParadoDevido(cfg, pend, [], MEIO_DIA_BR).fluxo?.id, "recuperacao-pendente");
  cfg.colunas.find((c) => c.id === "pendentes").tempoParadoMinutos = 600;
  assert.equal(disparoParadoDevido(cfg, pend, [], MEIO_DIA_BR).pode, false);
});

test("mover manual exige confirmação e respeita travas", () => {
  const cfg = tudoLigado();
  assert.equal(planoMovimentoManual(cfg, pessoa(), "pendentes", false, MEIO_DIA_BR).pode, false);
  assert.match(planoMovimentoManual(cfg, pessoa(), "pendentes", true, MEIO_DIA_BR).motivo, /aciona/);
  cfg.disparoGeral = false;
  assert.match(planoMovimentoManual(cfg, pessoa(), "pendentes", true, MEIO_DIA_BR).motivo, /NÃO dispara/);
});

test("destino 1 número diário: horário e 1x/dia", () => {
  const d = { tipo: "numero-diario", numeroDiario: "31999999999", horarioDiario: "09:00" };
  assert.equal(podeEnviarDiario(d, null, MEIO_DIA_BR).pode, true);
  assert.equal(podeEnviarDiario(d, "2026-12-20T12:05:00Z", MEIO_DIA_BR).pode, false); // já hoje
  assert.equal(podeEnviarDiario(d, null, new Date("2026-12-20T11:00:00Z")).pode, false); // 08h < 09h
  assert.equal(podeEnviarDiario({ tipo: "grupo", grupoNome: "Grupo" }, null, MEIO_DIA_BR).pode, true);
});

test("campanha sem inventar: vazio = conversão null", () => {
  const vazio = metricasCampanha([]);
  assert.deepEqual([vazio.temDados, vazio.conversao, vazio.receberam], [false, null, 0]);
  const m = metricasCampanha([
    { tipo: "clique" }, { tipo: "clique" }, { tipo: "qualificado" },
    { tipo: "recebido" }, { tipo: "recebido" }, { tipo: "followup" }, { tipo: "recuperacao" },
    { tipo: "respondido" }, { tipo: "comprado" }, { tipo: "parou" },
  ]);
  assert.deepEqual([m.cliques, m.receberam, m.responderam, m.compraram, m.pararam, m.conversao], [2, 4, 1, 1, 1, 25]);
});

test("sem promessa de aprovação", () => {
  assert.equal(validarTexto("Aprovação garantida para você!").pode, false);
  assert.equal(validarTexto("Estude com questões comentadas e chegue preparada.").pode, true);
});

test("fluxos-modelo: follow-up 15min/1h15, sorteio 30, boas-vindas compra", () => {
  const f = CONFIG_PADRAO.fluxos.find((x) => x.id === "followup-oferta");
  assert.equal(f.pararAoComprar, true);
  assert.ok(f.blocos.some((b) => b.esperaMinutos === 15));
  assert.ok(f.blocos.some((b) => /1h15/.test(b.titulo)));
  assert.ok(CONFIG_PADRAO.fluxos.some((x) => x.id === "sorteio-30"));
  assert.ok(CONFIG_PADRAO.fluxos.some((x) => x.id === "compra-boas-vindas"));
});

test("backfill 15 dias na 1ª rodada, depois contínuo; dedupe pessoa+fluxo+marco", async () => {
  const { elegivelBackfill, chaveDisparo } = await import("../src/lib/fluxos-potentes.ts");
  const cfg = tudoLigado();
  const velha = pessoa({ createdAt: "2026-11-20T12:00:00Z", entrouNaColunaEm: "2026-11-20T12:00:00Z" });
  const recente15 = pessoa({ createdAt: "2026-12-10T12:00:00Z", entrouNaColunaEm: "2026-12-10T12:00:00Z" });
  assert.equal(elegivelBackfill(cfg, velha, MEIO_DIA_BR).pode, false); // 30 dias: fora
  assert.equal(elegivelBackfill(cfg, recente15, MEIO_DIA_BR).pode, true); // 10 dias: dentro
  assert.equal(disparoParadoDevido(cfg, velha, [], MEIO_DIA_BR).pode, false);
  cfg.primeiraRodadaFeita = true; cfg.ativadoEm = "2026-12-20T14:00:00Z";
  // fila alternada: atrasado dentro dos 15 dias continua até sair da fila
  assert.equal(elegivelBackfill(cfg, recente15, MEIO_DIA_BR).pode, true);
  // sem alternância, vale o contínuo antigo: entrou antes não pega
  cfg.filaAlternada = false;
  assert.equal(elegivelBackfill(cfg, recente15, MEIO_DIA_BR).pode, false);
  const nova = pessoa({ createdAt: "2026-12-20T14:05:00Z", entrouNaColunaEm: "2026-12-20T14:05:00Z" });
  assert.equal(elegivelBackfill(cfg, nova, MEIO_DIA_BR).pode, true);
  assert.equal(chaveDisparo("u1", "followup-oferta", "15min"), "u1:followup-oferta:15min");
});

test("cadência recuperação dia0,1,3,7 depois para; comprou/respondeu para na hora", async () => {
  const { marcoRecuperacaoDevido } = await import("../src/lib/fluxos-potentes.ts");
  const pend = (desde, extra = {}) => pessoa({ pixPendenteDesde: desde, entrouNaColunaEm: desde, ...extra });
  assert.equal(marcoRecuperacaoDevido(pend("2026-12-20T14:00:00Z"), [], MEIO_DIA_BR).marco, "dia0");
  assert.equal(marcoRecuperacaoDevido(pend("2026-12-19T14:00:00Z"), ["dia0"], MEIO_DIA_BR).marco, "dia1");
  assert.equal(marcoRecuperacaoDevido(pend("2026-12-17T14:00:00Z"), ["dia0", "dia1"], MEIO_DIA_BR).marco, "dia3");
  assert.equal(marcoRecuperacaoDevido(pend("2026-12-13T14:00:00Z"), ["dia0", "dia1", "dia3"], MEIO_DIA_BR).marco, "dia7");
  // depois do dia7 enviado: para para sempre
  assert.equal(marcoRecuperacaoDevido(pend("2026-12-01T14:00:00Z"), ["dia0", "dia1", "dia3", "dia7"], MEIO_DIA_BR).pode, false);
  // backfill há 10 dias sem nada: só dia7, nunca os 4 juntos
  assert.equal(marcoRecuperacaoDevido(pend("2026-12-10T14:00:00Z"), [], MEIO_DIA_BR).marco, "dia7");
  // comprou ou respondeu: para imediatamente, mesmo com marco devido
  assert.equal(marcoRecuperacaoDevido(pend("2026-12-19T14:00:00Z", { comprou: true }), [], MEIO_DIA_BR).pode, false);
  assert.equal(marcoRecuperacaoDevido(pend("2026-12-19T14:00:00Z", { respondeuEm: "2026-12-20T14:00:00Z" }), [], MEIO_DIA_BR).pode, false);
});

test("ritmo anti-ban: lote 2/rodada, teto 30/dia, pausa 60s", () => {
  const cfg = parseConfigGestao({});
  assert.equal(cfg.limitePorRodada, 2);
  assert.equal(cfg.limitePorDia, 30);
  assert.equal(cfg.intervaloSegundos, 60);
  assert.equal(ritmoAntiBan(cfg, 0, 0).pode, true);
  assert.equal(ritmoAntiBan(cfg, 2, 2).pode, false);
  assert.equal(ritmoAntiBan(cfg, 0, 30).pode, false);
  const exagerado = parseConfigGestao({ limitePorRodada: 500, limitePorDia: 5000, intervaloSegundos: 0 });
  assert.equal(exagerado.limitePorRodada, 2); // teto anti-ban
  assert.equal(exagerado.limitePorDia, 30); // teto anti-ban
  assert.equal(exagerado.intervaloSegundos, 60); // pausa mínima 1min
});

test("rodízio: só ativos, principal protegido, teto por número", async () => {
  const { escolherRemetente, parseRemetentes } = await import("../src/lib/fluxos-potentes.ts");
  const cfg = parseConfigGestao({ protegerPrincipal: true, ultimoRemetenteId: "b", remetentes: [
    { id: "p", nome: "Principal", numero: "5531999990001", principal: true, ativo: true, limitePorDia: 30 },
    { id: "a", nome: "Live 2", numero: "5531999990002", ativo: true, limitePorDia: 10 },
    { id: "b", nome: "Recuperação", numero: "5531999990003", ativo: true, limitePorDia: 10 },
    { id: "c", nome: "Reserva", numero: "5531999990004", ativo: false, limitePorDia: 10 },
  ]});
  // principal protegido e reserva desligada nunca; empate vai p/ próximo do último (a)
  assert.equal(escolherRemetente(cfg, {}).id, "a");
  // quem menos mandou hoje ganha
  assert.equal(escolherRemetente(cfg, { a: 5, b: 1 }).id, "b");
  // teto por número: a cheio, vai b; os dois cheios, pausa (sem queimar ninguém)
  assert.equal(escolherRemetente(cfg, { a: 10, b: 3 }).id, "b");
  assert.equal(escolherRemetente(cfg, { a: 10, b: 10 }).pode, false);
  // nenhum ativo fora o principal protegido: pausa com motivo claro
  const soPrincipal = parseConfigGestao({ remetentes: [
    { id: "p", nome: "Principal", numero: "5531999990001", principal: true, ativo: true, limitePorDia: 30 }]});
  assert.match(escolherRemetente(soPrincipal, {}).motivo, /principal protegido/);
  // parse: duplicado fora, limite travado, nasce desligado sem ativo explícito
  const parsed = parseRemetentes([
    { numero: "(31) 99999-0002", limitePorDia: 500 },
    { numero: "31999990002" }, { numero: "123" }]);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].limitePorDia, 30);
  assert.equal(parsed[0].ativo, false);
});

test("dica recuperação: média x celular gravíssima + fechamento dela", () => {
  const r = CONFIG_PADRAO.fluxos.find((f) => f.id === "recuperacao-pendente");
  const dia0 = r.blocos.find((b) => b.titulo.startsWith("Dia 0")).texto;
  assert.match(dia0, /braço para fora, chinelo e dirigir com uma mão só são infração média/);
  assert.match(dia0, /celular na mão é gravíssima/);
  assert.match(dia0, /simples, divertido e fora da caixinha/);
});

test("fila alternada: 1 atrasado 15dias + 1 do dia, a cada 30min, 08–20", async () => {
  const { origemFilaPessoa, proximaOrigemFila, escolherCandidatoFila, podeEnviarFilaAgora } =
    await import("../src/lib/fluxos-potentes.ts");
  const cfg = parseConfigGestao({});
  assert.equal(cfg.filaAlternada, true);
  assert.equal(cfg.intervaloFilaMinutos, 30);
  assert.equal(cfg.ultimoTipoFila, null);
  // intervalo nunca abaixo de 30 (anti-ban), mesmo configurando menos
  assert.equal(parseConfigGestao({ intervaloFilaMinutos: 5 }).intervaloFilaMinutos, 30);

  const hoje = pessoa({ id: "hoje1", createdAt: "2026-12-20T13:00:00Z", entrouNaColunaEm: "2026-12-20T13:00:00Z" });
  const atrasado = pessoa({ id: "atr1", createdAt: "2026-12-10T13:00:00Z", entrouNaColunaEm: "2026-12-10T13:00:00Z" });
  const velho = pessoa({ id: "velho", createdAt: "2026-11-20T13:00:00Z", entrouNaColunaEm: "2026-11-20T13:00:00Z" });
  assert.equal(origemFilaPessoa(cfg, hoje, MEIO_DIA_BR), "hoje");
  assert.equal(origemFilaPessoa(cfg, atrasado, MEIO_DIA_BR), "atrasado");
  assert.equal(origemFilaPessoa(cfg, velho, MEIO_DIA_BR), null); // fora dos 15 dias

  const cand = (p, origem, referenciaEm) => ({ pessoa: p, origem, referenciaEm });
  const fila = [
    cand(hoje, "hoje", "2026-12-20T13:00:00Z"),
    cand(atrasado, "atrasado", "2026-12-10T13:00:00Z"),
    cand(pessoa({ id: "atr2" }), "atrasado", "2026-12-15T13:00:00Z"),
    cand(pessoa({ id: "hoje2" }), "hoje", "2026-12-20T14:00:00Z"),
  ];
  // começa pelo atrasado mais antigo, depois hoje, depois atrasado…
  assert.equal(proximaOrigemFila(null), "atrasado");
  assert.equal(escolherCandidatoFila(fila, null).pessoa.id, "atr1");
  assert.equal(escolherCandidatoFila(fila, "atrasado").pessoa.id, "hoje1");
  assert.equal(escolherCandidatoFila(fila, "hoje").pessoa.id, "atr1");
  // lado da vez vazio: o outro anda, fila não trava
  assert.equal(escolherCandidatoFila([fila[0]], "hoje").pessoa.id, "hoje1");
  assert.equal(escolherCandidatoFila([fila[1]], "atrasado").pessoa.id, "atr1");
  assert.equal(escolherCandidatoFila([], null), null);

  // 1 a cada 30min desde o último CONFIRMADO; janela 08–20
  assert.equal(podeEnviarFilaAgora(cfg, null, MEIO_DIA_BR).pode, true);
  assert.equal(podeEnviarFilaAgora(cfg, "2026-12-20T14:45:00Z", MEIO_DIA_BR).pode, false); // 15min
  assert.equal(podeEnviarFilaAgora(cfg, "2026-12-20T14:30:00Z", MEIO_DIA_BR).pode, true); // 30min
  assert.match(podeEnviarFilaAgora(cfg, "2026-12-20T14:45:00Z", MEIO_DIA_BR).motivo, /30min/);
  assert.equal(podeEnviarFilaAgora(cfg, null, MADRUGADA_BR).pode, false); // fora da janela
  // 19h30 Brasília ainda pode; 20h não
  assert.equal(podeEnviarFilaAgora(cfg, null, new Date("2026-12-20T22:30:00Z")).pode, true);
  assert.equal(podeEnviarFilaAgora(cfg, null, new Date("2026-12-20T23:00:00Z")).pode, false);
});

test("emergência: nasce desligado, para só follow-up/recuperação", () => {
  assert.equal(CONFIG_PADRAO.followupRecuperacaoAtivo, false);
  assert.equal(parseConfigGestao(null).followupRecuperacaoAtivo, false);
  const cfg = tudoLigado();
  cfg.followupRecuperacaoAtivo = false;
  for (const id of ["followup-oferta", "recuperacao-pendente"]) {
    const f = cfg.fluxos.find((x) => x.id === id);
    assert.equal(podeDisparar(cfg, f, primeiroTexto(f), null, MEIO_DIA_BR).pode, false, id);
  }
  const compra = cfg.fluxos.find((x) => x.id === "compra-boas-vindas");
  assert.equal(podeDisparar(cfg, compra, primeiroTexto(compra), null, MEIO_DIA_BR).pode, true);
});
