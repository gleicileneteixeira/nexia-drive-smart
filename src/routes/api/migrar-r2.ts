import { createFileRoute } from "@tanstack/react-router";
import { createHash, createHmac } from "node:crypto";

// Rota TEMPORÁRIA de migração Supabase Storage (bucket `library`) -> R2.
// Copia em lotes (offset/limit) mantendo o mesmo caminho, pula o que já
// existe com o mesmo tamanho e NÃO apaga nada do Supabase.
// Remover/desativar depois da migração conferida.
//
// Autorização (fail closed): token de usuário super admin (Bearer, validado
// no Supabase Auth) OU segredo em x-migracao-secret igual a
// MIGRACAO_R2_SECRET / FOLLOWUP_CRON_SECRET / CRON_SECRET, se configurado.
// Segredos só via variáveis de ambiente do servidor.

const BUCKET = "library";
const SUPER_ADMIN_EMAIL = "gleicileneteixeira.gd@gmail.com";

function env(nome: string): string {
  return (process.env[nome] || "").trim();
}

async function autorizado(request: Request): Promise<boolean> {
  const segredo = env("MIGRACAO_R2_SECRET") || env("FOLLOWUP_CRON_SECRET") || env("CRON_SECRET");
  const header = (request.headers.get("x-migracao-secret") || "").trim();
  if (segredo && header && header === segredo) return true;
  const auth = (request.headers.get("authorization") || "").trim();
  if (!auth.startsWith("Bearer ")) return false;
  const base = (env("SUPABASE_URL") || env("VITE_SUPABASE_URL")).replace(/\/+$/, "");
  const chave = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_PUBLISHABLE_KEY") || env("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!base || !chave) return false;
  try {
    const r = await fetch(`${base}/auth/v1/user`, {
      headers: { Authorization: auth, apikey: chave },
    });
    if (!r.ok) return false;
    const u = (await r.json()) as { email?: string };
    return u.email === SUPER_ADMIN_EMAIL;
  } catch {
    return false;
  }
}

type Objeto = { caminho: string; bytes: number; tipo: string };

async function listarPasta(base: string, chave: string, prefixo: string): Promise<Objeto[]> {
  const objetos: Objeto[] = [];
  let offset = 0;
  for (;;) {
    const r = await fetch(`${base}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${chave}`,
        apikey: chave,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefix: prefixo, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!r.ok) throw new Error(`list ${prefixo || "/"}: HTTP ${r.status}`);
    const itens = (await r.json()) as Array<{ name: string; id: string | null; metadata?: { size?: number; mimetype?: string } }>;
    for (const item of itens) {
      const caminho = prefixo ? `${prefixo}/${item.name}` : item.name;
      if (item.id === null || !item.metadata) objetos.push(...(await listarPasta(base, chave, caminho)));
      else objetos.push({ caminho, bytes: item.metadata.size ?? 0, tipo: item.metadata.mimetype ?? "application/octet-stream" });
    }
    if (itens.length < 1000) break;
    offset += itens.length;
  }
  return objetos;
}

const sha256 = (d: string | Buffer) => createHash("sha256").update(d).digest("hex");
const hmac = (chave: string | Buffer, d: string) => createHmac("sha256", chave).update(d).digest();

function assinarR2(metodo: string, caminho: string, corpoHash: string) {
  const endpoint = env("R2_ENDPOINT").replace(/\/+$/, "");
  const host = new URL(endpoint).host;
  const bucket = env("R2_BUCKET") || "cnh-fora-da-caixinha";
  const agora = new Date();
  const amzDate = agora.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const data = amzDate.slice(0, 8);
  const uri = `/${bucket}/${caminho.split("/").map(encodeURIComponent).join("/")}`;
  const canonico = [
    metodo, uri, "",
    `host:${host}\nx-amz-content-sha256:${corpoHash}\nx-amz-date:${amzDate}\n`,
    "host;x-amz-content-sha256;x-amz-date", corpoHash,
  ].join("\n");
  const escopo = `${data}/auto/s3/aws4_request`;
  const paraAssinar = ["AWS4-HMAC-SHA256", amzDate, escopo, sha256(canonico)].join("\n");
  let chave = hmac(`AWS4${env("R2_SECRET_ACCESS_KEY")}`, data);
  chave = hmac(chave, "auto");
  chave = hmac(chave, "s3");
  chave = hmac(chave, "aws4_request");
  const assinatura = createHmac("sha256", chave).update(paraAssinar).digest("hex");
  return {
    url: `https://${host}${uri}`,
    headers: {
      Authorization: `AWS4-HMAC-SHA256 Credential=${env("R2_ACCESS_KEY_ID")}/${escopo}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${assinatura}`,
      "x-amz-content-sha256": corpoHash,
      "x-amz-date": amzDate,
    },
  };
}

async function existeNoR2(o: Objeto): Promise<boolean> {
  const { url, headers } = assinarR2("HEAD", o.caminho, sha256(""));
  const r = await fetch(url, { method: "HEAD", headers });
  return r.ok && Number(r.headers.get("content-length")) === o.bytes;
}

async function copiar(base: string, o: Objeto): Promise<void> {
  const origem = `${base}/storage/v1/object/public/${BUCKET}/${o.caminho.split("/").map(encodeURIComponent).join("/")}`;
  const r = await fetch(origem);
  if (!r.ok) throw new Error(`download HTTP ${r.status}`);
  const corpo = Buffer.from(await r.arrayBuffer());
  const { url, headers } = assinarR2("PUT", o.caminho, sha256(corpo));
  const up = await fetch(url, {
    method: "PUT",
    headers: { ...headers, "Content-Type": o.tipo, "Cache-Control": "public, max-age=31536000, immutable" },
    body: corpo,
  });
  if (!up.ok) throw new Error(`upload HTTP ${up.status}`);
}

function json(dados: unknown, status = 200): Response {
  return new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json" } });
}

export const Route = createFileRoute("/api/migrar-r2")({
  server: {
    handlers: {
      GET: async () => json({ ok: true, service: "migrar-r2" }),
      POST: async ({ request }) => {
        if (!(await autorizado(request))) return json({ error: "Unauthorized." }, 401);
        const base = (env("SUPABASE_URL") || env("VITE_SUPABASE_URL")).replace(/\/+$/, "");
        const chave = env("SUPABASE_SERVICE_ROLE_KEY");
        if (!base || !chave || !env("R2_ENDPOINT") || !env("R2_ACCESS_KEY_ID") || !env("R2_SECRET_ACCESS_KEY")) {
          return json({ error: "Variáveis de migração ausentes no servidor." }, 500);
        }
        let offset = 0;
        let limit = 40;
        let dryRun = false;
        try {
          const corpo = (await request.json().catch(() => ({}))) as { offset?: number; limit?: number; dryRun?: boolean };
          offset = Math.max(0, Number(corpo.offset) || 0);
          limit = Math.min(100, Math.max(1, Number(corpo.limit) || 40));
          dryRun = corpo.dryRun === true;
        } catch { /* corpo vazio = primeiro lote */ }
        try {
          const objetos = await listarPasta(base, chave, "");
          objetos.sort((a, b) => a.caminho.localeCompare(b.caminho));
          const totalBytes = objetos.reduce((s, o) => s + o.bytes, 0);
          const porPasta: Record<string, number> = {};
          for (const o of objetos) {
            const pasta = o.caminho.includes("/") ? o.caminho.split("/")[0] : "(raiz)";
            porPasta[pasta] = (porPasta[pasta] ?? 0) + 1;
          }
          if (dryRun) {
            return json({ ok: true, dryRun: true, total: objetos.length, totalMB: +(totalBytes / 1048576).toFixed(1), porPasta, amostras: objetos.slice(0, 5).map((o) => o.caminho) });
          }
          const lote = objetos.slice(offset, offset + limit);
          let copiados = 0, pulados = 0;
          const falhas: string[] = [];
          for (const o of lote) {
            try {
              if (await existeNoR2(o)) pulados += 1;
              else { await copiar(base, o); copiados += 1; }
            } catch (e) {
              falhas.push(`${o.caminho}: ${e instanceof Error ? e.message : "erro"}`);
            }
          }
          const proximo = offset + lote.length;
          console.log(`[migrar-r2] ${proximo}/${objetos.length} copiados=${copiados} pulados=${pulados} falhas=${falhas.length}`);
          return json({
            ok: falhas.length === 0,
            total: objetos.length,
            totalMB: +(totalBytes / 1048576).toFixed(1),
            porPasta,
            offset, processados: lote.length, copiados, pulados, falhas,
            proximoOffset: proximo < objetos.length ? proximo : null,
            concluido: proximo >= objetos.length,
          });
        } catch (err) {
          console.error("[migrar-r2] erro:", err instanceof Error ? err.message : err);
          return json({ error: err instanceof Error ? err.message : "Internal Server Error" }, 500);
        }
      },
    },
  },
});
