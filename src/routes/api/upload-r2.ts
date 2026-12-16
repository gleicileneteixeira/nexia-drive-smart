import { createFileRoute } from "@tanstack/react-router";
import { createHash, createHmac } from "node:crypto";

// Ponte de upload do admin para o R2: o servidor (com as chaves nas
// variáveis de ambiente) gera uma URL PUT assinada de curta duração e o
// navegador envia o arquivo direto ao R2. A chave secreta nunca vai ao
// navegador. Só super admin (token validado no Supabase Auth).
// Requer CORS do bucket liberando PUT da origem da plataforma.

const SUPER_ADMIN_EMAIL = "gleicileneteixeira.gd@gmail.com";
const PASTAS = new Set(["images", "pdfs", "audios", "covers", "slides", "slides_audios", "videos"]);

function env(nome: string): string {
  return (process.env[nome] || "").trim();
}

async function autorizado(request: Request): Promise<boolean> {
  const auth = (request.headers.get("authorization") || "").trim();
  if (!auth.startsWith("Bearer ")) return false;
  const base = (env("SUPABASE_URL") || env("VITE_SUPABASE_URL")).replace(/\/+$/, "");
  const chave = env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_PUBLISHABLE_KEY") || env("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!base || !chave) return false;
  try {
    const r = await fetch(`${base}/auth/v1/user`, { headers: { Authorization: auth, apikey: chave } });
    if (!r.ok) return false;
    const u = (await r.json()) as { email?: string };
    return u.email === SUPER_ADMIN_EMAIL;
  } catch {
    return false;
  }
}

const sha256 = (d: string) => createHash("sha256").update(d).digest("hex");
const hmac = (chave: string | Buffer, d: string) => createHmac("sha256", chave).update(d).digest();

function urlAssinadaPut(caminho: string): string {
  const endpoint = env("R2_ENDPOINT").replace(/\/+$/, "");
  const host = new URL(endpoint).host;
  const bucket = env("R2_BUCKET") || "cnh-fora-da-caixinha";
  const agora = new Date();
  const amzDate = agora.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const data = amzDate.slice(0, 8);
  const escopo = `${data}/auto/s3/aws4_request`;
  const uri = `/${bucket}/${caminho.split("/").map(encodeURIComponent).join("/")}`;
  const query = new URLSearchParams({
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${env("R2_ACCESS_KEY_ID")}/${escopo}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": "600",
    "X-Amz-SignedHeaders": "host",
  });
  const canonico = ["PUT", uri, query.toString(), `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const paraAssinar = ["AWS4-HMAC-SHA256", amzDate, escopo, sha256(canonico)].join("\n");
  let chave = hmac(`AWS4${env("R2_SECRET_ACCESS_KEY")}`, data);
  chave = hmac(chave, "auto");
  chave = hmac(chave, "s3");
  chave = hmac(chave, "aws4_request");
  const assinatura = createHmac("sha256", chave).update(paraAssinar).digest("hex");
  return `https://${host}${uri}?${query.toString()}&X-Amz-Signature=${assinatura}`;
}

function json(dados: unknown, status = 200): Response {
  return new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json" } });
}

export const Route = createFileRoute("/api/upload-r2")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!(await autorizado(request))) return json({ error: "Unauthorized." }, 401);
        if (!env("R2_ENDPOINT") || !env("R2_ACCESS_KEY_ID") || !env("R2_SECRET_ACCESS_KEY")) {
          return json({ error: "R2 não configurado no servidor." }, 500);
        }
        const corpo = (await request.json().catch(() => ({}))) as { caminho?: string };
        const caminho = (corpo.caminho || "").trim();
        const pasta = caminho.split("/")[0];
        if (!PASTAS.has(pasta) || caminho.includes("..") || caminho.length > 300) {
          return json({ error: "Caminho inválido." }, 400);
        }
        const basePublica = (env("VITE_R2_PUBLIC_URL") || "https://pub-1731db1b52e84fc39536d65b347a9b0d.r2.dev").replace(/\/+$/, "");
        return json({
          ok: true,
          uploadUrl: urlAssinadaPut(caminho),
          publicUrl: `${basePublica}/${caminho.split("/").map(encodeURIComponent).join("/")}`,
          caminho,
        });
      },
    },
  },
});
