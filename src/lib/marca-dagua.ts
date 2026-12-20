/**
 * Marca d'água do material baixado/impresso (pedido dela em 2026-12-20):
 * imagem e PDF só saem com nome + e-mail da aluna + marca/logo
 * "CNH Fora da Caixinha" — baixar E imprimir usam a MESMA cópia marcada.
 * Se a marca não puder ser aplicada, NÃO entrega o original: erro visível.
 * A visualização na tela continua limpa.
 */
import { supabase } from "@/integrations/supabase/client";

export interface IdentidadeAluna {
  nome: string;
  email: string;
  codigo: string;
}

const MARCA = "CNH FORA DA CAIXINHA";
// Logo oficial servida pela própria plataforma; se não carregar, a marca
// em texto continua indo (nunca sai sem identificação).
const LOGO_URLS = [
  "https://pub-1731db1b52e84fc39536d65b347a9b0d.r2.dev/images/logo/logo.png",
  "/favicon.svg",
];

export async function identidadeAluna(): Promise<IdentidadeAluna> {
  const { data } = await supabase.auth.getUser();
  const user = data?.user;
  if (!user) throw new Error("Entre na sua conta para baixar o material.");
  let nome = "";
  try {
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("id", user.id)
      .maybeSingle();
    nome = (profile?.display_name || "").trim();
  } catch {
    /* sem perfil: identifica pelo e-mail */
  }
  const email = user.email || "";
  if (!nome) nome = email.split("@")[0] || "Aluna";
  return { nome, email, codigo: user.id.replace(/-/g, "").slice(0, 10).toUpperCase() };
}

function dispararDownload(blob: Blob, nomeArquivo: string) {
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
}

async function carregarLogo(): Promise<HTMLImageElement | null> {
  for (const url of LOGO_URLS) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous"; // sem CORS, falha e vai só o texto (não suja o canvas)
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      if (img.naturalWidth > 0) return img;
    } catch {
      /* tenta a próxima */
    }
  }
  return null;
}

/** Gera a cópia da imagem com marca d'água (diagonal repetida + rodapé). */
export async function gerarImagemComMarca(src: string): Promise<Blob> {
  const id = await identidadeAluna();
  const resp = await fetch(src);
  if (!resp.ok) throw new Error(`Não consegui ler a imagem (HTTP ${resp.status}).`);
  const original = await resp.blob();
  const bitmap = await createImageBitmap(original);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não consegui preparar a cópia com marca d'água.");
  ctx.drawImage(bitmap, 0, 0);

  const W = canvas.width;
  const H = canvas.height;
  const linhas = [MARCA, id.nome, id.email].filter(Boolean);
  const fonte = Math.max(18, Math.min(44, W / 26));

  // Diagonal repetida, clarinha: identifica sem impedir a leitura.
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate((-28 * Math.PI) / 180);
  ctx.textAlign = "center";
  const passoX = Math.max(420, W * 0.62);
  const passoY = Math.max(300, H * 0.42);
  for (let y = -H; y <= H; y += passoY) {
    for (let x = -W; x <= W; x += passoX) {
      linhas.forEach((linha, i) => {
        const tam = i === 0 ? fonte * 0.82 : fonte;
        ctx.font = `700 ${tam}px sans-serif`;
        ctx.fillStyle = i === 0 ? "rgba(190,24,93,0.13)" : "rgba(70,70,70,0.17)";
        ctx.fillText(linha, x, y + i * (fonte + 8));
      });
    }
  }
  ctx.restore();

  // Rodapé legível: logo (se carregar) + marca + nome/e-mail/código.
  const alturaRodape = Math.max(44, Math.min(84, H * 0.07));
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.fillRect(0, H - alturaRodape, W, alturaRodape);
  ctx.fillStyle = "rgba(190,24,93,0.9)";
  ctx.fillRect(0, H - alturaRodape, W, Math.max(3, alturaRodape * 0.06));
  const logo = await carregarLogo();
  let textoX = 18;
  if (logo) {
    const lado = alturaRodape * 0.78;
    ctx.drawImage(logo, 12, H - alturaRodape + (alturaRodape - lado) / 2, lado, lado);
    textoX = 12 + lado + 12;
  }
  const tamRodape = Math.max(15, Math.min(30, alturaRodape * 0.34));
  ctx.textAlign = "left";
  ctx.fillStyle = "#831843";
  ctx.font = `800 ${tamRodape}px sans-serif`;
  ctx.fillText(MARCA, textoX, H - alturaRodape / 2 - tamRodape * 0.12);
  ctx.font = `600 ${tamRodape * 0.82}px sans-serif`;
  ctx.fillStyle = "#44403c";
  ctx.fillText(
    `${id.nome} • ${id.email} • Inscrito ${id.codigo}`,
    textoX,
    H - alturaRodape / 2 + tamRodape * 0.95,
  );

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Não consegui gerar a cópia marcada."))),
      "image/png",
    ),
  );
}

function nomeImagemMarcada(titulo: string) {
  const base =
    titulo
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "imagem-feed";
  return `${base}.png`;
}

export async function baixarImagemComMarca(src: string, titulo: string): Promise<void> {
  const blob = await gerarImagemComMarca(src);
  dispararDownload(blob, nomeImagemMarcada(titulo));
}

/** Imprime a MESMA cópia marcada — nunca o original. */
export async function imprimirImagemComMarca(src: string, titulo: string): Promise<void> {
  // Abre a janela já no clique (senão o navegador bloqueia como pop-up).
  const janela = window.open("", "_blank");
  if (!janela) {
    throw new Error("O navegador bloqueou a janela de impressão. Toque em Baixar e imprima o arquivo.");
  }
  let blob: Blob;
  try {
    blob = await gerarImagemComMarca(src);
  } catch (e) {
    janela.close();
    throw e;
  }
  const objectUrl = URL.createObjectURL(blob);
  const tituloSeguro = titulo.replace(/[<>&"]/g, "");
  janela.document.write(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">` +
      `<title>${tituloSeguro}</title>` +
      `<style>@page{margin:10mm}body{margin:0;text-align:center;font-family:sans-serif}` +
      `h1{font-size:16px}img{max-width:100%;max-height:92vh;object-fit:contain}</style></head>` +
      `<body><h1>${tituloSeguro}</h1><img src="${objectUrl}" alt="${tituloSeguro}" ` +
      `onload="setTimeout(function(){window.print()},150)"></body></html>`,
  );
  janela.document.close();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

/** Helvetica (WinAnsi) não aceita alguns símbolos; troca por equivalentes. */
function textoSeguro(s: string): string {
  return s.replace(/[^\x20-\x7E\xA0-\xFF]/g, "").trim();
}

/** Cópia do PDF com marca em todas as páginas. Falhou = erro, sem original. */
export async function aplicarMarcaPdf(original: Blob): Promise<Blob> {
  const id = await identidadeAluna();
  const { PDFDocument, StandardFonts, rgb, degrees } = await import("pdf-lib");
  const bytes = new Uint8Array(await original.arrayBuffer());
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const fonte = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fonteNormal = await pdf.embedFont(StandardFonts.Helvetica);

  // Logo no rodapé de cada página, quando a plataforma serve o arquivo.
  let logoPdf: Awaited<ReturnType<typeof pdf.embedPng>> | null = null;
  for (const url of LOGO_URLS) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) continue;
      const logoBytes = new Uint8Array(await resp.arrayBuffer());
      logoPdf = url.endsWith(".png")
        ? await pdf.embedPng(logoBytes)
        : await pdf.embedJpg(logoBytes);
      break;
    } catch {
      /* marca em texto continua */
    }
  }

  const linhas = [MARCA, textoSeguro(id.nome), textoSeguro(id.email), `Inscrito: ${id.codigo}`].filter(Boolean);
  const cinza = rgb(0.45, 0.45, 0.45);
  const rosa = rgb(0.75, 0.09, 0.37);

  for (const pagina of pdf.getPages()) {
    const { width, height } = pagina.getSize();
    const tamanho = Math.max(13, Math.min(20, width / 32));
    linhas.forEach((linha, i) => {
      const tam = i === 0 ? tamanho * 0.82 : tamanho;
      pagina.drawText(linha, {
        x: width / 2 - fonte.widthOfTextAtSize(linha, tam) / 2,
        y: height / 2 + (linhas.length / 2 - i) * (tamanho + 7),
        size: tam,
        font: fonte,
        color: i === 0 ? rosa : cinza,
        opacity: i === 0 ? 0.1 : 0.16,
        rotate: degrees(-28),
      });
    });
    const rodape = textoSeguro(`${MARCA} • ${id.nome} • ${id.email} • Inscrito ${id.codigo}`);
    const tamRodape = 7.5;
    if (logoPdf) {
      const lado = 22;
      pagina.drawImage(logoPdf, { x: 18, y: 12, width: lado, height: lado, opacity: 0.85 });
    }
    pagina.drawText(rodape, {
      x: Math.max(48, width / 2 - fonteNormal.widthOfTextAtSize(rodape, tamRodape) / 2),
      y: 18,
      size: tamRodape,
      font: fonteNormal,
      color: cinza,
      opacity: 0.6,
    });
  }
  const saida = await pdf.save();
  return new Blob([saida as BlobPart], { type: "application/pdf" });
}

export async function baixarPdfComMarca(url: string, nomeArquivo: string): Promise<void> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Não consegui ler o PDF (HTTP ${resp.status}).`);
  const original = await resp.blob();
  if (original.size === 0) throw new Error("O PDF veio vazio.");
  const marcado = await aplicarMarcaPdf(original);
  dispararDownload(marcado, nomeArquivo);
}
