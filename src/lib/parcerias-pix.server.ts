// Envio Pix (cash-out) via Efí para repasse de parceria.
// SÓ é chamado com as duas travas abertas: aprovação dela na tela
// (app_settings parcerias_config) + variável PARCERIAS_PIX_AUTOMATICO=1
// no servidor. Nasce DESLIGADO. idEnvio determinístico por repasse:
// repetir a chamada não manda Pix duas vezes.
import fs from "fs";
import https from "https";
import path from "path";

function certificado(): Buffer | undefined {
  const conteudo = process.env.EFI_CERT_BASE64 || process.env.EFI_CERTIFICATE_CONTENT;
  if (conteudo) {
    try { return Buffer.from(conteudo, "base64"); } catch { return undefined; }
  }
  const p = process.env.EFI_CERTIFICATE_PATH;
  if (p) {
    const abs = path.isAbsolute(p) ? p : path.resolve(process.cwd(), p);
    if (fs.existsSync(abs)) return fs.readFileSync(abs);
  }
  return undefined;
}

function ehPfx(): boolean {
  const tipo = process.env.EFI_CERTIFICATE_TYPE?.toLowerCase();
  if (tipo === "p12" || tipo === "pfx") return true;
  if (tipo === "pem") return false;
  const p = process.env.EFI_CERTIFICATE_PATH || "";
  if (p.endsWith(".p12") || p.endsWith(".pfx")) return true;
  return !!(process.env.EFI_CERT_BASE64 || process.env.EFI_CERTIFICATE_CONTENT);
}

function requisicao(opts: {
  method: string; hostname: string; path: string;
  headers: Record<string, string>; body?: string; cert: Buffer;
}): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const reqOptions: https.RequestOptions = {
      method: opts.method, hostname: opts.hostname, path: opts.path, headers: opts.headers,
      rejectUnauthorized: false,
    };
    if (ehPfx()) {
      reqOptions.pfx = opts.cert;
      reqOptions.passphrase = process.env.EFI_CERTIFICATE_PASSWORD || "";
    } else {
      reqOptions.cert = opts.cert;
      reqOptions.key = opts.cert;
    }
    const req = https.request(reqOptions, (res) => {
      let data = "";
      res.on("data", (c) => { data += c; });
      res.on("end", () => resolve({ status: res.statusCode || 500, body: data }));
    });
    req.on("error", reject);
    req.setTimeout(20000, () => req.destroy(new Error("Timeout ao enviar Pix na Efí (20s).")));
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

export async function enviarPixEfi(args: {
  idEnvio: string; chaveDestino: string; valorCentavos: number; descricao: string;
}): Promise<{ ok: boolean; status?: string; erro?: string }> {
  const sandbox = process.env.EFI_SANDBOX === "true";
  const hostname = sandbox ? "pix-h.api.efipay.com.br" : "pix.api.efipay.com.br";
  const clientId = process.env.EFI_CLIENT_ID || "";
  const clientSecret = process.env.EFI_CLIENT_SECRET || "";
  const chavePagador = process.env.EFI_KEY || "";
  const cert = certificado();
  if (!cert || !clientId || !clientSecret || !chavePagador)
    return { ok: false, erro: "Credenciais Efí ausentes no servidor (certificado/chaves)." };
  if (!(args.valorCentavos > 0)) return { ok: false, erro: "Valor do repasse inválido." };

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const tokenResp = await requisicao({
    method: "POST", hostname, path: "/oauth/token", cert,
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
    body: JSON.stringify({ grant_type: "client_credentials" }),
  });
  if (tokenResp.status !== 200)
    return { ok: false, erro: `Autenticação Efí falhou: status ${tokenResp.status}` };
  const token = JSON.parse(tokenResp.body).access_token as string;

  const resp = await requisicao({
    method: "PUT", hostname, cert,
    path: `/v3/gn/pix/${encodeURIComponent(args.idEnvio)}`,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      valor: (args.valorCentavos / 100).toFixed(2),
      pagador: { chave: chavePagador },
      favorecido: { chave: args.chaveDestino },
      infoPagador: args.descricao.slice(0, 140),
    }),
  });
  let corpo: any = {};
  try { corpo = JSON.parse(resp.body); } catch { /* corpo não-JSON vira erro abaixo */ }
  if (resp.status >= 200 && resp.status < 300 && corpo?.status === "REALIZADO")
    return { ok: true, status: corpo.status };
  if (resp.status >= 200 && resp.status < 300)
    return { ok: false, status: corpo?.status ?? "EM_PROCESSAMENTO", erro: `Efí aceitou mas ainda não realizou (${corpo?.status ?? resp.status}).` };
  return { ok: false, erro: `Efí recusou o envio: status ${resp.status} ${corpo?.mensagem ?? corpo?.nome ?? ""}`.trim() };
}

/**
 * Consulta um Pix já enviado pelo idEnvio (GET /v2/gn/pix/enviados/id-envio/:idEnvio).
 * Só REALIZADO prova pagamento; qualquer outro status continua a pagar.
 */
export async function consultarPixEfi(idEnvio: string): Promise<{
  ok: boolean; realizado: boolean; status?: string; erro?: string;
}> {
  const sandbox = process.env.EFI_SANDBOX === "true";
  const hostname = sandbox ? "pix-h.api.efipay.com.br" : "pix.api.efipay.com.br";
  const clientId = process.env.EFI_CLIENT_ID || "";
  const clientSecret = process.env.EFI_CLIENT_SECRET || "";
  const cert = certificado();
  if (!cert || !clientId || !clientSecret)
    return { ok: false, realizado: false, erro: "Credenciais Efí ausentes no servidor (certificado/chaves)." };
  try {
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const tokenResp = await requisicao({
      method: "POST", hostname, path: "/oauth/token", cert,
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({ grant_type: "client_credentials" }),
    });
    if (tokenResp.status !== 200)
      return { ok: false, realizado: false, erro: `Autenticação Efí falhou: status ${tokenResp.status}` };
    const token = JSON.parse(tokenResp.body).access_token as string;
    const resp = await requisicao({
      method: "GET", hostname, cert,
      path: `/v2/gn/pix/enviados/id-envio/${encodeURIComponent(idEnvio)}`,
      headers: { Authorization: `Bearer ${token}` },
    });
    let corpo: any = {};
    try { corpo = JSON.parse(resp.body); } catch { /* erro abaixo */ }
    const status = corpo?.status ?? corpo?.pix?.status;
    if (resp.status >= 200 && resp.status < 300 && status)
      return { ok: true, realizado: status === "REALIZADO", status };
    if (resp.status === 404)
      return { ok: false, realizado: false, status: "NAO_ENCONTRADO", erro: "Efí não encontrou envio com este id (pode nunca ter sido enviado)." };
    return { ok: false, realizado: false, erro: `Consulta Efí falhou: status ${resp.status} ${corpo?.mensagem ?? corpo?.nome ?? ""}`.trim() };
  } catch (e) {
    return { ok: false, realizado: false, erro: e instanceof Error ? e.message : "Falha ao consultar a Efí." };
  }
}
