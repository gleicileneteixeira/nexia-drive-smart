// Administração de conteúdo do Feed (super admin): formulário de postar/editar
// que antes vivia no Super Admin. Mesmos campos e uploads de antes — mudou
// só o lugar: agora abre pelo botão Postar dentro do Feed e pela grade de
// postados (Editar). Helpers de upload também servem ao editor de questões.
import { useEffect, useRef, useState, type RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CRONOGRAMA_BOOK_KEY, fetchPdfModos, salvarPdfModo, type LibraryItem, type LibraryItemType, type PdfModo } from "@/lib/library";
import { MATERIAIS_ESTUDO, MATERIAL_ESTUDO_LABELS, materialEstudoDeValor } from "@/data/questions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Upload, Volume2 } from "lucide-react";

/**
 * Campo de arquivo à prova de "o sistema não reconhece":
 * - input nativo SEMPRE visível (dá pra clicar e escolher);
 * - arrastar e soltar também funciona;
 * - mostra o arquivo escolhido com nome e tamanho (e botão "trocar");
 * - o pai pode ler o arquivo pelo ref, mesmo se o estado se perder.
 */
export function FileDrop({
  label,
  hint,
  accept,
  file,
  inputRef,
  onPick,
}: {
  label: string;
  hint?: string;
  accept?: string;
  file: File | null;
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (f: File | null) => void;
}) {
  const [over, setOver] = useState(false);
  // ícone do chip conforme o tipo de arquivo esperado no campo
  const emoji = accept?.startsWith("image") ? "🖼️" : accept?.startsWith("audio") ? "🎧" : "📄";

  function pick(f: File | null) {
    if (!f && inputRef.current) inputRef.current.value = "";
    onPick(f);
  }

  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer?.files?.[0] ?? null;
          if (f) pick(f);
        }}
        className={`rounded-xl border-2 border-dashed p-3 transition-colors ${
          over ? "border-primary bg-primary/10" : "border-border/40 bg-background/30"
        }`}
      >
        <Input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
        />
        <p className="text-[11px] text-muted-foreground mt-2">
          {hint ?? "Clique em “Escolher arquivo” ou arraste o arquivo até aqui."}
        </p>
      </div>
      {file && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-600">
          <span className="truncate flex-1 min-w-0">
            {emoji} {file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)
          </span>
          <button
            type="button"
            className="underline shrink-0 hover:text-emerald-700"
            onClick={() => pick(null)}
          >
            trocar
          </button>
        </div>
      )}
    </div>
  );
}


/** Qualquer formato de link do YouTube (watch, youtu.be, shorts, embed, live) → ID. */
function youtubeIdDe(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return m ? m[1] : null;
}

/** ID do vídeo no Vimeo (vimeo.com/123 ou vimeo.com/video/123). */
function vimeoIdDe(url: string): string | null {
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return m ? m[1] : null;
}

function ehUrlTikTok(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "tiktok.com" || host.endsWith(".tiktok.com");
  } catch {
    return false;
  }
}

/**
 * Capa automática de um link de vídeo.
 * YouTube: direto da miniatura oficial (i.ytimg.com). Vimeo e TikTok: consultam
 * o endpoint oEmbed oficial.
 * Retorna null quando não é um link de vídeo reconhecido.
 */
async function capaAutomaticaDeVideo(url: string): Promise<string | null> {
  const limpa = url.trim();
  const yt = youtubeIdDe(limpa);
  if (yt) return `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`;
  if (ehUrlTikTok(limpa)) {
    try {
      const r = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(limpa)}`);
      if (r.ok) {
        const j: unknown = await r.json();
        if (
          typeof j === "object" &&
          j !== null &&
          "thumbnail_url" in j &&
          typeof j.thumbnail_url === "string"
        ) {
          return j.thumbnail_url;
        }
      }
    } catch {
      // The upload or external-cover URL remains available when oEmbed is blocked.
    }
    return null;
  }
  const vm = vimeoIdDe(limpa);
  if (vm) {
    try {
      const r = await fetch(
        `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${vm}`)}`
      );
      if (r.ok) {
        const j = await r.json();
        if (j?.thumbnail_url) return j.thumbnail_url as string;
      }
    } catch {
      // CORS/rede fora: cai no fallback abaixo
    }
    return `https://vumbnail.com/${vm}.jpg`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Upload de arquivos no bucket `library` (módulo, para uso de QUALQUER formulário:
// ItemForm [PDF/capa] e QuestionForm [imagem da questão]).
// ---------------------------------------------------------------------------

const isAuthStorageError = (m: string | undefined) => {
  const s = (m ?? "").toLowerCase();
  return (
    s.includes("jwt") ||
    s.includes("jws") ||
    s.includes("session") ||
    s.includes("expired") ||
    s.includes("unauthorized") ||
    s.includes("row-level security")
  );
};

/**
 * Caminho alternativo: envia o arquivo com fetch puro usando o token da sessão.
 * Serve para contornar falhas do SDK e, principalmente, para capturar o status
 * e o corpo EXATOS que o servidor devolveu (é isso que aparece no erro).
 */
async function uploadDirect(file: File, path: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return { ok: false, detail: "nenhuma sessão ativa no navegador" };

    const base = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
    const key =
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      "";
    if (!base || !key) return { ok: false, detail: "VITE_SUPABASE_URL/ANON_KEY ausentes no build" };

    const fd = new FormData();
    fd.append("file", file, file.name);

    const r = await fetch(`${base}/storage/v1/object/library/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: key,
        "x-upsert": "false",
      },
      body: fd,
    });
    const body = await r.text();
    return { ok: r.ok, detail: `HTTP ${r.status}${body ? ` — ${body.slice(0, 300)}` : ""}` };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Base do arquivo (sem extensão) escolhida no formulário:
 * - vazia       -> preserva o nome descritivo do arquivo enviado (slug);
 * - "A-6"       -> só o código da placa: vira `placa-{slug-do-arquivo}-A-6`;
 * - texto livre -> slug do texto digitado pelo admin.
 * O padrão casa com o catálogo src/data/placas-catalog-named.json
 * (`placa-{nome-da-placa}-{código}.png`), o que permite achar a imagem
 * depois tanto pelo nome quanto pelo código.
 */
const CODIGO_PLACA_RE = /^[A-Za-z]{1,4}-\d{1,2}[a-zA-Z]?$/;

function slugDeNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

export function nomeBaseParaBucket(file: File, digitado?: string): string {
  const proprio = slugDeNome(file.name.replace(/\.[^.]+$/, "")) || "arquivo";
  const valor = (digitado ?? "").trim();
  if (!valor) return proprio;
  if (CODIGO_PLACA_RE.test(valor)) {
    const base = proprio.replace(/^placa-/, "");
    if (base.toLowerCase().endsWith(`-${valor.toLowerCase()}`)) return `placa-${base}`;
    return `placa-${base}-${valor}`;
  }
  return slugDeNome(valor) || proprio;
}

/** Caminho `library/...` de uma URL pública deste bucket (null se não for daqui). */
export function caminhoDaUrlPublica(url: string): string | null {
  const m = url.match(/\/storage\/v1\/object\/public\/library\/(.+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}

/**
 * Registra a imagem enviada em src/data/placas-catalog-named.json (via server
 * function) para o catálogo ficar sempre atualizado. Falha silenciosa quando o
 * painel roda fora da máquina do repositório (produção) — no dev local o arquivo
 * é atualizado a cada upload.
 */
async function catalogarImagemEnviada(d: {
  path: string;
  publicUrl: string;
  bytes: number;
  nomeOriginal: string;
  definidoPeloUsuario: boolean;
}): Promise<void> {
  try {
    const { registrarImagemNoCatalogo } = await import("@/lib/placas-catalog.server");
    await registrarImagemNoCatalogo({
      data: {
        file: d.path.replace(/^images\//, ""),
        publicUrl: d.publicUrl,
        bytes: d.bytes,
        nomeOriginal: d.nomeOriginal,
        origem: d.definidoPeloUsuario ? "painel-nome-definido" : "painel-nome-do-arquivo",
      },
    });
  } catch {
    /* sem repositório local no servidor de produção: catálogo só sincroniza no dev */
  }
}

/**
 * Envia um arquivo para `library/<folder>/<nome descritivo>.<ext>` e devolve o
 * CAMINHO no bucket. O nome vem de `fileName` (se o formulário definiu um) ou
 * preserva o nome original do arquivo — nada mais de `{timestamp}-{random}`.
 * 3 camadas: SDK -> renova sessão e tenta de novo -> fetch direto com status/corpo.
 */
async function enviarParaBucket(file: File, folder: string, fileName?: string): Promise<{ path: string; r2: boolean }> {
  const ext = (file.name.split(".").pop() || "bin").replace(/[^\w.-]/g, "").slice(0, 10) || "bin";
  const base = nomeBaseParaBucket(file, fileName);
  let path = `${folder}/${base}.${ext}`;

  // Upload novo vai direto para o R2 (URL assinada pelo servidor, chave
  // nunca no navegador). Se a ponte falhar, cai para o Supabase abaixo.
  try {
    const { data: sessao } = await supabase.auth.getSession();
    const token = sessao.session?.access_token;
    if (token) {
      const r = await fetch("/api/upload-r2", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ caminho: path }),
      });
      if (r.ok) {
        const dados = (await r.json()) as { uploadUrl?: string };
        if (dados.uploadUrl) {
          const up = await fetch(dados.uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": file.type || "application/octet-stream" },
            body: file,
          });
          if (up.ok) return { path, r2: true };
        }
      }
    }
  } catch {
    /* sem ponte R2: segue para o Supabase */
  }

  // 1) tentativa oficial do SDK
  const attempt = () =>
    supabase.storage.from("library").upload(path, file, { cacheControl: "3600", upsert: false });

  let { error } = await attempt();

  // 1b) já existe um arquivo com esse nome descritivo? Sufixo único em vez de
  // sobrescrever — o nome base continua legível na busca.
  if (error && /already exists|duplicate/i.test(error.message)) {
    path = `${folder}/${base}-${Date.now().toString(36)}.${ext}`;
    ({ error } = await attempt());
  }

  // 2) erro de autenticação? renova a sessão e tenta de novo
  if (error && isAuthStorageError(error.message)) {
    const { error: re } = await supabase.auth.refreshSession();
    if (!re) error = (await attempt()).error;
  }

  // 3) ainda falhou? tenta o envio direto (captura status/corpo do servidor)
  if (error) {
    const direct = await uploadDirect(file, path);
    if (direct.ok) return { path, r2: false };
    if (isAuthStorageError(error.message) || isAuthStorageError(direct.detail)) {
      throw new Error(
        `O servidor recusou o upload por autenticação. Saia e entre de novo no painel. Detalhe: ${direct.detail}`
      );
    }
    throw new Error(`Falha no upload de ${folder}: ${direct.detail}`);
  }

  return { path, r2: false };
}

/**
 * Envia um arquivo para `library/<folder>/...` e devolve a URL pública.
 * Imagens (folder `images`) também entram no catálogo placas-catalog-named.json.
 */
export async function uploadToBucket(
  file: File,
  folder: string,
  opts?: { fileName?: string }
): Promise<string> {
  const { path, r2 } = await enviarParaBucket(file, folder, opts?.fileName);
  const r2Base = (import.meta.env?.VITE_R2_PUBLIC_URL || "").trim().replace(/\/+$/, "");
  const { data } = supabase.storage.from("library").getPublicUrl(path);
  const publicUrl = r2 && r2Base
    ? `${r2Base}/${path.split("/").map(encodeURIComponent).join("/")}`
    : data.publicUrl;
  if (folder === "images") {
    void catalogarImagemEnviada({
      path,
      publicUrl,
      bytes: file.size,
      nomeOriginal: file.name.replace(/\.[^.]+$/, ""),
      definidoPeloUsuario: !!opts?.fileName?.trim(),
    });
  }
  return publicUrl;
}

/** Hashtags do post moram na descrição (sem coluna nova no banco). */
const HASHTAGS_SUGERIDAS = ["#conteudo-completo", "#macetes", "#prova-teorica", "#psicotecnico", "#pratico", "#placas", "#regulamentacao", "#parada-obrigatoria", "#legislacao", "#infracoes", "#direcao-defensiva", "#primeiros-socorros", "#mecanica"];
function extrairHashtags(texto: string): string[] {
  return [...new Set(texto.match(/#[\p{L}\p{N}][\p{L}\p{N}_-]*/gu) ?? [])];
}
function normalizarHashtags(entrada: string): string[] {
  return [...new Set(entrada.split(/[\s,;]+/).map((t) => t.trim().toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^#+/, "").replace(/[^a-z0-9_-]/g, ""))
    .filter(Boolean).map((t) => `#${t}`))];
}
/** Descrição final = texto sem hashtags antigas + hashtags do campo, no fim. */
function descricaoComHashtags(descricao: string, hashtags: string): string {
  const texto = descricao.replace(/#[\p{L}\p{N}][\p{L}\p{N}_-]*/gu, "").replace(/[ \t]+\n/g, "\n").trim();
  const tags = normalizarHashtags(hashtags).join(" ");
  return [texto, tags].filter(Boolean).join("\n\n");
}

export type FeedPadraoHeranca = { moduleType?: string; topic?: string; hashtags?: string };
export function FeedItemForm({ editing, onDone, padrao }: { editing: LibraryItem | null; onDone: () => void; padrao?: FeedPadraoHeranca }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [topic, setTopic] = useState(padrao?.topic ?? "");
  const [hashtags, setHashtags] = useState(padrao?.hashtags ?? "");
  const [topicSuggestions, setTopicSuggestions] = useState<string[]>([
    ...MATERIAIS_ESTUDO.map((m) => m.label),
    "Resumão",
    "Placas",
  ]);

  // Sugestões de tópico: os que já existem nos posts + os exemplos.
  useEffect(() => {
    supabase
      .from("library_items")
      .select("topic, description")
      .not("topic", "is", null)
      .then(({ data }) => {
        const existentes = [...new Set((data ?? []).map((r) => r.topic).filter(Boolean))] as string[];
        const tagsExistentes = [...new Set((data ?? []).flatMap((r) => extrairHashtags(r.description ?? "")))];
        if (tagsExistentes.length) setHashtagSuggestions((prev) => [...new Set([...tagsExistentes, ...prev])]);
        if (existentes.length) {
          setTopicSuggestions((prev) => [...new Set([...existentes, ...prev])]);
        }
      });
  }, []);
  const [hashtagSuggestions, setHashtagSuggestions] = useState<string[]>(HASHTAGS_SUGERIDAS);
  const [itemType, setItemType] = useState<LibraryItemType>("pdf");
  const [url, setUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [isPaid, setIsPaid] = useState(false);
  const [priceCents, setPriceCents] = useState("");
  const [published, setPublished] = useState(true);
  const [moduleType, setModuleType] = useState<"teorico" | "psicotecnico" | "direcao" | "toxicologico" | "tutorial">((padrao?.moduleType as "teorico" | "psicotecnico" | "direcao" | "toxicologico") || "teorico");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  // Refs do input: se o estado se perder por qualquer motivo (re-render, HMR,
  // rascunho restaurado), o envio ainda encontra o arquivo escolhido no DOM.
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // ---- Capa automática de vídeo (YouTube / Vimeo / TikTok) ----
  // O admin não precisa subir imagem: a capa vem da própria miniatura do vídeo,
  // mas um switch permite trocar por arquivo ou por link de imagem.
  const [capaAuto, setCapaAuto] = useState<string | null>(null);
  const [capaAutoAtiva, setCapaAutoAtiva] = useState(true);

  // ---- Classificação do arquivo escolhido (evita o "campo errado") ----
  const ehPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
  const ehImagem = (f: File) =>
    f.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(f.name);
  const ehAudio = (f: File) =>
    f.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(f.name);

  function avisoTamanho(f: File) {
    if (f.size > 30 * 1024 * 1024) {
      return ` Arquivo grande (${(f.size / 1024 / 1024).toFixed(1)} MB) — o envio pode demorar um pouco, aguarde o aviso verde.`;
    }
    return "";
  }

  /** Arquivo solto/escolhido no campo PRINCIPAL (PDF, imagem ou áudio). */
  function onMainPick(f: File | null) {
    if (!f) {
      setPdfFile(null);
      setBanner(null);
      return;
    }
    const esperado =
      itemType === "pdf" ? ehPdf(f) : itemType === "image" ? ehImagem(f) : ehAudio(f);
    if (!esperado) {
      // Limpa o input: senão o arquivo rejeitado continuaria no DOM e seria
      // enviado na hora do submit (o envio também lê input.files).
      if (pdfInputRef.current) pdfInputRef.current.value = "";
      setPdfFile(null);
      setBanner({
        kind: "err",
        msg:
          itemType === "pdf"
            ? ehImagem(f)
              ? `"${f.name}" é uma imagem, não um PDF. Se quiser usá-la como capa, solte-a no campo "Capa (imagem)" mais abaixo. Para publicar o conteúdo, escolha um arquivo .pdf aqui em cima.`
              : `"${f.name}" não é um PDF (nem imagem). Escolha um arquivo .pdf, ou use a dobra "usar um link (URL) do PDF" logo abaixo do campo.`
            : `"${f.name}" não combina com o tipo "${itemType}". Escolha o arquivo correto.`,
      });
      return;
    }
    setPdfFile(f);
    setBanner({
      kind: "busy",
      msg: `Arquivo selecionado: ${f.name} (${(f.size / 1024 / 1024).toFixed(2)} MB) — clique em "Postar".${avisoTamanho(f)}`,
    });
  }

  /** Arquivo solto/escolhido no campo CAPA — se não for imagem, manda pro campo certo. */
  function onCoverPick(f: File | null) {
    if (!f) {
      setCoverFile(null);
      return;
    }
    if (!ehImagem(f)) {
      // Erro clássico: PDF (ou áudio) solto na capa. Mova sozinho pro campo principal.
      setCoverFile(null);
      if (coverInputRef.current) coverInputRef.current.value = "";
      const vaiParaPdf = itemType === "pdf" && ehPdf(f);
      const vaiParaAudio = itemType === "audio" && ehAudio(f);
      if (vaiParaPdf || vaiParaAudio) {
        setPdfFile(f);
        setBanner({
          kind: "busy",
          msg: `Atenção: "${f.name}" ${
            vaiParaPdf ? "é um PDF" : "não é uma imagem"
          } e não serve de capa — MOVI para o campo "${
            vaiParaPdf ? "Arquivo PDF" : "Arquivo de Áudio"
          }" lá em cima. Confira o chip verde e clique em "Postar".`,
        });
        return;
      }
      setBanner({
        kind: "err",
        msg: `"${f.name}" não é uma imagem, então não pode ser capa. Para usar este arquivo, selecione o tipo de item correspondente no campo "Tipo".`,
      });
      return;
    }
    setCoverFile(f);
    setBanner({ kind: "busy", msg: `Capa selecionada: ${f.name} (${(f.size / 1024 / 1024).toFixed(2)} MB).` });
    setCapaAutoAtiva(false); // escolha manual desliga a automática
  }

  // Descobre a capa automática sempre que a URL do item muda (só para vídeo/link).
  useEffect(() => {
    if (itemType !== "video" && itemType !== "link") {
      setCapaAuto(null);
      return;
    }
    setCapaAuto(null);
    const alvo = url.trim();
    if (!alvo) {
      return;
    }
    // debounce: evita uma consulta a cada tecla digitada
    let active = true;
    const t = setTimeout(() => {
      capaAutomaticaDeVideo(alvo).then((c) => {
        if (active) setCapaAuto(c);
      });
    }, 450);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [url, itemType]);

  // Item já existente: a automática só assume se for exatamente a capa já salva.
  // Nunca sobrescreve uma capa que o admin escolheu antes.
  useEffect(() => {
    if (!editing) return;
    setCapaAutoAtiva(
      !editing.cover_url || (!!capaAuto && editing.cover_url === capaAuto)
    );
  }, [editing, capaAuto]);

  const [saving, setSaving] = useState(false);
  // Feedback VISÍVEL dentro do form: progresso, sucesso ou o erro exato do servidor.
  // (o Toaster sozinho não bastava — quem está no painel precisa ver o passo a passo)
  const [banner, setBanner] = useState<{ kind: "busy" | "ok" | "err"; msg: string } | null>(null);
  const [slides, setSlides] = useState<{ id: string; file: File | null; image_url: string; text: string; audioFile?: File | null; audio_url?: string }[]>([
    { id: Math.random().toString(), file: null, image_url: "", text: "", audioFile: null, audio_url: "" },
  ]);
  const [narrated, setNarrated] = useState(false);
  // Marcado = este PDF é O livrinho do cronograma (botão Ouvir do painel)
  const [isCronogramaBook, setIsCronogramaBook] = useState(false);
  const [pdfModo, setPdfModo] = useState<PdfModo>("livrinho");

  // Carregar rascunho do localStorage ao montar
  useEffect(() => {
    if (!editing && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("nexia:admin:draft_library_item");
        if (raw) {
          const draft = JSON.parse(raw);
          if (draft.title) setTitle(draft.title);
          if (draft.description) setDescription(draft.description);
          if (draft.topic && !padrao?.topic) setTopic(draft.topic);
          if (draft.hashtags && !padrao?.hashtags) setHashtags(draft.hashtags);
          if (draft.itemType) setItemType(draft.itemType);
          if (draft.url) setUrl(draft.url);
          if (draft.coverUrl) setCoverUrl(draft.coverUrl);
          if (draft.isPaid !== undefined) setIsPaid(draft.isPaid);
          if (draft.priceCents) setPriceCents(draft.priceCents);
          if (draft.published !== undefined) setPublished(draft.published);
          if (draft.moduleType && !padrao?.moduleType) setModuleType(draft.moduleType);
          if (draft.narrated !== undefined) setNarrated(draft.narrated);
          if (draft.slides) {
            setSlides(draft.slides.map((s: any) => ({ ...s, id: s.id || Math.random().toString(), file: null, audioFile: null })));
          }
        }
      } catch (err) {
        console.error("Failed to load draft from localStorage", err);
      }
    }
  }, [editing]);

  // Salvar rascunho no localStorage a cada alteração
  useEffect(() => {
    if (!editing && typeof window !== "undefined") {
      const draft = {
        title,
        description,
        topic,
        hashtags,
        itemType,
        url,
        coverUrl,
        isPaid,
        priceCents,
        published,
        moduleType,
        narrated,
        slides: slides.map((s) => ({ id: s.id, image_url: s.image_url, text: s.text, audio_url: s.audio_url })),
      };
      localStorage.setItem("nexia:admin:draft_library_item", JSON.stringify(draft));
    }
  }, [editing, title, description, topic, hashtags, itemType, url, coverUrl, isPaid, priceCents, published, moduleType, narrated, slides]);

  useEffect(() => {
    if (editing) {
      setTitle(editing.title);
      setDescription((editing.description ?? "").replace(/#[\p{L}\p{N}][\p{L}\p{N}_-]*/gu, "").trim());
      setHashtags(extrairHashtags(editing.description ?? "").join(" "));
      setTopic(editing.topic ?? "");
      setItemType(editing.item_type);
      setUrl(editing.url);
      setCoverUrl(editing.cover_url ?? "");
      setIsPaid(editing.is_paid);
      setPriceCents(editing.price_cents ? String(editing.price_cents) : "");
      setPublished(editing.published);
      setModuleType((editing.module_type as "teorico" | "psicotecnico" | "direcao") || "teorico");
      setNarrated(editing.narrated ?? false);
      // Marca o checkbox se este item é o vinculado atualmente
      setIsCronogramaBook(false);
      supabase
        .from("app_settings")
        .select("value")
        .eq("key", CRONOGRAMA_BOOK_KEY)
        .maybeSingle()
        .then(({ data }) => {
          if (data?.value === editing.id) setIsCronogramaBook(true);
        });
      fetchPdfModos().then((m) => setPdfModo(m[editing.id] ?? "livrinho")).catch(() => {});
      if (editing.item_type === "carousel" && Array.isArray(editing.slides)) {
        setSlides(
          editing.slides.map((s: any) => ({
            id: Math.random().toString(),
            file: null,
            image_url: s.image_url ?? "",
            text: s.text ?? "",
            audioFile: null,
            audio_url: s.audio_url ?? "",
          }))
        );
      } else {
        setSlides([{ id: Math.random().toString(), file: null, image_url: "", text: "", audioFile: null, audio_url: "" }]);
      }
    } else {
      setIsCronogramaBook(false);
    }
  }, [editing]);

  function reset() {
    setTitle(""); setDescription(""); setTopic(""); setHashtags(""); setItemType("pdf"); setUrl("");
    setCoverUrl(""); setIsPaid(false); setPriceCents(""); setPublished(true);
    setCapaAutoAtiva(true);
    setPdfFile(null); setCoverFile(null); setModuleType("teorico");
    setSlides([{ id: Math.random().toString(), file: null, image_url: "", text: "", audioFile: null, audio_url: "" }]);
    setNarrated(false);
    setIsCronogramaBook(false); setPdfModo("livrinho");
    if (typeof window !== "undefined") {
      localStorage.removeItem("nexia:admin:draft_library_item");
    }
  }

  // Valida a sessão com o servidor. Antes de derrubar o login, tenta RENOVAR
  // a sessão uma vez — assim um erro pontual de rede não desloga o painel.
  async function ensureValidSession(): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) return;

    const { data: { user: renewed }, error: re } = await supabase.auth.refreshSession();
    if (renewed && !re) return;

    await supabase.auth.signOut();
    throw new Error(
      "Sua sessão expirou. Entre novamente no painel com o e-mail do administrador e refaça o envio."
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Arquivo escolhido: estado OU o input real (o DOM nunca "esquece" o arquivo,
    // então mesmo se o estado zerar por re-render o envio continua encontrando o PDF).
    const chosenFile: File | null = pdfFile ?? pdfInputRef.current?.files?.[0] ?? null;
    if (chosenFile !== pdfFile) setPdfFile(chosenFile);
    const chosenCover: File | null = coverFile ?? coverInputRef.current?.files?.[0] ?? null;

    // Validação VISÍVEL antes de qualquer requisição
    if (!title.trim()) {
      setBanner({ kind: "err", msg: "Digite o título do item antes de salvar." });
      return;
    }
    if (moduleType === "teorico" && !materialEstudoDeValor(topic)) {
      setBanner({ kind: "err", msg: "Escolha o material deste post teórico (um dos 9) antes de salvar." });
      return;
    }
    if (!editing) {
      if ((itemType === "pdf" || itemType === "image" || itemType === "audio") && !chosenFile && !url.trim()) {
        setBanner({
          kind: "err",
          msg:
            itemType === "pdf"
              ? "Escolha o arquivo PDF (clique em “Escolher arquivo” — o nome deve aparecer logo abaixo — ou cole a URL) antes de salvar."
              : itemType === "image"
                ? "Escolha a imagem antes de salvar."
                : "Escolha o arquivo de áudio antes de salvar.",
        });
        return;
      }
      if ((itemType === "heyzine" || itemType === "link") && !url.trim()) {
        setBanner({ kind: "err", msg: "Cole a URL antes de salvar." });
        return;
      }
    }

    setSaving(true);
    setBanner({ kind: "busy", msg: "Verificando sua sessão…" });
    try {
      await ensureValidSession();
      let finalUrl = url;
      let finalCover = coverUrl;
      let finalSlides: any = null;

      if ((itemType === "pdf" || itemType === "image" || itemType === "audio" || itemType === "video") && chosenFile) {
        const pasta = itemType === "pdf" ? "pdfs" : itemType === "image" ? "images" : itemType === "video" ? "videos" : "audios";
        setBanner({
          kind: "busy",
          msg: `Enviando o arquivo ${chosenFile.name} (${(chosenFile.size / 1024 / 1024).toFixed(1)} MB)…`,
        });
        finalUrl = await uploadToBucket(chosenFile, pasta);
      }
      if (itemType === "carousel") {
        const uploadedSlides = [];
        for (let i = 0; i < slides.length; i++) {
          const slide = slides[i];
          setBanner({ kind: "busy", msg: `Enviando slide ${i + 1} de ${slides.length}…` });
          let imageUrl = slide.image_url;
          if (slide.file) {
            imageUrl = await uploadToBucket(slide.file, "slides");
          }
          if (!imageUrl) {
            throw new Error("Cada slide do carrossel precisa de uma imagem.");
          }

          let audioUrl = slide.audio_url ?? "";
          if (slide.audioFile) {
            audioUrl = await uploadToBucket(slide.audioFile, "slides_audios");
          }

          uploadedSlides.push({ image_url: imageUrl, text: slide.text, audio_url: audioUrl });
        }
        if (uploadedSlides.length === 0) {
          throw new Error("Adicione pelo menos um slide no carrossel.");
        }
        finalSlides = uploadedSlides;
        finalUrl = uploadedSlides[0].image_url;
      }
      if (chosenCover) {
        setBanner({ kind: "busy", msg: "Enviando a capa…" });
        finalCover = await uploadToBucket(chosenCover, "covers");
      } else if (capaAutoAtiva && capaAuto) {
        // Usa a miniatura hospedada pelo provedor, sem consumir o bucket da biblioteca.
        finalCover = capaAuto;
      }

      if (!finalUrl) throw new Error("Informe a URL ou faça upload do arquivo");

      const payload = {
        title,
        description: descricaoComHashtags(description, hashtags) || null,
        topic: topic.trim() || null,
        item_type: itemType,
        url: finalUrl,
        cover_url: finalCover || null,
        is_paid: isPaid,
        price_cents: isPaid && priceCents ? parseInt(priceCents, 10) : null,
        published,
        module_type: moduleType,
        slides: finalSlides,
        narrated,
      };

      let savedId: string | null = editing ? editing.id : null;
      setBanner({ kind: "busy", msg: "Postando…" });
      const tentarSalvar = async (p: Record<string, unknown>) => {
        if (editing) {
          const { error } = await supabase.from("library_items").update(p).eq("id", editing.id);
          return { error, id: editing.id as string | null };
        }
        const { data: { user } } = await supabase.auth.getUser();
        const { data: ins, error } = await supabase
          .from("library_items")
          .insert({ ...p, created_by: user?.id })
          .select("id")
          .single();
        return { error, id: (ins?.id as string | undefined) ?? null };
      };
      let salvo = await tentarSalvar(payload);
      // Antes da atualização do banco, a coluna topic não existe: salva sem
      // o tópico em vez de perder o post.
      if (salvo.error && /topic/i.test(salvo.error.message)) {
        const { topic: _ignorado, ...semTopico } = payload;
        salvo = await tentarSalvar(semTopico);
        if (!salvo.error) {
          toast.warning("Post salvo — o tópico só grava depois da atualização do banco.");
        }
      }
      if (salvo.error) throw salvo.error;
      savedId = salvo.id;
      toast.success(editing ? "Atualizado" : "Postado");
      // VÍNCULO ÚNICO do livrinho do cronograma (só vale p/ PDF): upsert por
      // chave sobrescreve o anterior — sempre há no máximo um vinculado.
      if (itemType === "pdf" && savedId) {
        if (isCronogramaBook) {
          const { error: linkErr } = await supabase
            .from("app_settings")
            .upsert({ key: CRONOGRAMA_BOOK_KEY, value: savedId }, { onConflict: "key" });
          if (linkErr) throw linkErr;
          toast.success("📖 Vinculado como livrinho do cronograma");
        } else {
          const { data: cur } = await supabase
            .from("app_settings")
            .select("value")
            .eq("key", CRONOGRAMA_BOOK_KEY)
            .maybeSingle();
          if (cur?.value === savedId) {
            await supabase.from("app_settings").delete().eq("key", CRONOGRAMA_BOOK_KEY);
          }
        }
        qc.invalidateQueries({ queryKey: ["admin", "cronograma-book"] });
        await salvarPdfModo(savedId, pdfModo);
        qc.invalidateQueries({ queryKey: ["pdf-modos"] });
      }

      const resumo =
        `${editing ? "✅ Item atualizado" : "✅ Item salvo"}: "${title}"` +
        ` — ${published ? "PUBLICADO" : "RASCUNHO (não publicado)"}` +
        (finalUrl ? ` — ${finalUrl}` : "");
      setBanner({ kind: "ok", msg: resumo });
      toast.success(editing ? "Item atualizado" : "Postado no feed");

      reset();
      onDone();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro desconhecido ao salvar o item";
      setBanner({ kind: "err", msg: `❌ ${msg}` });
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  // noValidate: a bolha nativa do navegador ("Preencha este campo") passava
  // despercebida e o form simplesmente "não fazia nada". A validação é nossa,
  // com aviso em destaque dentro do formulário.
  return (
    <form onSubmit={onSubmit} noValidate className="glass rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display font-bold">{editing ? "Editar item" : "Adicionar item"}</h2>
        {editing && (
          <Button type="button" variant="ghost" size="sm" onClick={() => { reset(); onDone(); }}>
            Cancelar edição
          </Button>
        )}
      </div>

      {/* Feedback sempre visível: progresso, sucesso ou erro exato */}
      {banner && (
        <div
          role={banner.kind === "err" ? "alert" : "status"}
          aria-live="polite"
          className={
            banner.kind === "err"
              ? "rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive break-words"
              : banner.kind === "ok"
                ? "rounded-xl border border-emerald-500/50 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-600 break-words"
                : "rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-sm font-medium text-foreground flex items-center gap-2"
          }
        >
          {banner.kind === "busy" && <Loader2 className="h-4 w-4 animate-spin shrink-0" />}
          <span className="min-w-0 break-words">{banner.msg}</span>
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        <div>
          <Label>Título *</Label>
          <Input
            required
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              // limpa o aviso antigo assim que a pessoa começa um novo item
              if (banner && banner.kind !== "busy") setBanner(null);
            }}
          />
        </div>
        <div>
          <Label>Tipo *</Label>
          <Select value={itemType} onValueChange={(v) => setItemType(v as LibraryItemType)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pdf">Livrinho (PDF — vira página)</SelectItem>
              <SelectItem value="heyzine">Embed Heyzine (link de flipbook)</SelectItem>
              <SelectItem value="video">Vídeo (arquivo direto ou YouTube/Vimeo/TikTok)</SelectItem>
              <SelectItem value="image">Imagem (foto/ilustração)</SelectItem>
              <SelectItem value="link">Link externo (site)</SelectItem>
              <SelectItem value="carousel">Carrossel de Imagens</SelectItem>
              <SelectItem value="audio">Áudio (MP3 — player embutido)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Categoria *</Label>
          <Select value={moduleType} onValueChange={(v) => setModuleType(v as "teorico" | "psicotecnico" | "direcao" | "toxicologico" | "tutorial")}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="teorico">Teórico</SelectItem>
              <SelectItem value="psicotecnico">Psicotécnico</SelectItem>
              <SelectItem value="direcao">Prático (direção)</SelectItem>
              <SelectItem value="toxicologico">Toxicológico</SelectItem>
              <SelectItem value="tutorial">Tutorial</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div>
        <Label>Descrição</Label>
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        <p className="text-xs text-muted-foreground mt-1">
          É a legenda do post. Use #hashtags (ex.: #cadeirinha) — a busca do feed acha por elas.
        </p>
      </div>

      <div>
        {moduleType === "teorico" ? (
          <>
            <Label>Material *</Label>
            <Select
              value={materialEstudoDeValor(topic) ?? ""}
              onValueChange={(v) => setTopic(MATERIAL_ESTUDO_LABELS[v as MaterialEstudoId])}
            >
              <SelectTrigger><SelectValue placeholder="Escolha o material" /></SelectTrigger>
              <SelectContent>
                {MATERIAIS_ESTUDO.map((m) => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground mt-1">
              Ao postar, já conta neste material e vira filtro no Feed. Psicotécnico, prático, toxicológico e placas seguem nas categorias/hashtags próprias, sem misturar.
            </p>
          </>
        ) : (
          <>
            <Label>Tópico</Label>
            <Input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Ex.: Resumão, Placas…"
              list="library-topics"
            />
            <datalist id="library-topics">
              {topicSuggestions.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </>
        )}
      </div>

      {/* Campo Conteúdo completo: ligado = post entra na bolinha
          "Todos" do Feed (conteúdos completos da categoria: resumão,
          livrinho/manual com todos os conteúdos juntos — correção dela,
          2026-12-21). Grava #conteudo-completo junto das hashtags, sem
          apagar categoria nem material. Desligado tira só essa hashtag.
          Resumão e manual/livrinho do primeiro condutor já entram no
          Todos pelo título, mesmo sem ligar aqui. */}
      <div>
        <Label>Conteúdo completo</Label>
        <button type="button" aria-pressed={normalizarHashtags(hashtags).includes("#conteudo-completo")}
          onClick={() => {
            const tags = normalizarHashtags(hashtags);
            setHashtags(tags.includes("#conteudo-completo")
              ? tags.filter((t) => t !== "#conteudo-completo").join(" ")
              : ["#conteudo-completo", ...tags].join(" "));
          }}
          className={`mt-1 w-full h-11 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer border transition-colors ${normalizarHashtags(hashtags).includes("#conteudo-completo") ? "bg-primary text-primary-foreground border-primary" : "bg-background/60 border-border/40 hover:border-primary/60"}`}>
          ✨ É conteúdo completo {normalizarHashtags(hashtags).includes("#conteudo-completo") ? "· ligado" : "· desligado"}
        </button>
        <p className="text-xs text-muted-foreground mt-1">
          Ligado, o post aparece na bolinha <b>Todos</b> do Feed — só material com todos os
          conteúdos juntos (resumão, livrinho/manual completo), na categoria dele.
        </p>
      </div>

      {/* Campo Macetes: ligado = post entra no filtro 🪄 Macetes do
          Feed (grava #macetes junto das hashtags, sem apagar categoria
          nem material). Desligado tira só o #macetes. */}
      <div>
        <Label>Macetes</Label>
        <button type="button" aria-pressed={normalizarHashtags(hashtags).includes("#macetes")}
          onClick={() => {
            const tags = normalizarHashtags(hashtags);
            setHashtags(tags.includes("#macetes")
              ? tags.filter((t) => t !== "#macetes").join(" ")
              : ["#macetes", ...tags].join(" "));
          }}
          className={`mt-1 w-full h-11 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer border transition-colors ${normalizarHashtags(hashtags).includes("#macetes") ? "bg-primary text-primary-foreground border-primary" : "bg-background/60 border-border/40 hover:border-primary/60"}`}>
          🪄 É macete {normalizarHashtags(hashtags).includes("#macetes") ? "· ligado" : "· desligado"}
        </button>
        <p className="text-xs text-muted-foreground mt-1">
          Ligado, o post aparece no filtro Macetes da categoria dele (e no Macetes da página inicial).
        </p>
      </div>

      <div>
        <Label>Hashtags</Label>
        <Input
          value={hashtags}
          onChange={(e) => setHashtags(e.target.value)}
          placeholder="#prova-teorica #placas #parada-obrigatoria"
          list="library-hashtags"
        />
        <datalist id="library-hashtags">
          {hashtagSuggestions.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {hashtagSuggestions.slice(0, 11).map((t) => {
            const ativa = normalizarHashtags(hashtags).includes(t);
            return (
              <button key={t} type="button"
                onClick={() => setHashtags(ativa
                  ? normalizarHashtags(hashtags).filter((x) => x !== t).join(" ")
                  : [...normalizarHashtags(hashtags), t].join(" "))}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border cursor-pointer ${ativa ? "bg-primary text-primary-foreground border-primary" : "text-primary border-primary/30 bg-primary/5"}`}>
                {t}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          Coloque em tudo que postar. A aluna acha o post buscando a hashtag ou a palavra
          (ex.: pesquisar “placa pare” encontra #placas #parada-obrigatoria), sem acento.
        </p>
      </div>

      {itemType === "pdf" && (
        <div>
          <FileDrop
            label={`Arquivo PDF ${editing ? "(opcional — manter atual se vazio)" : "*"}`}
            hint="Clique em “Escolher arquivo” para abrir o seletor, ou arraste o PDF até aqui. O arquivo escolhido aparece logo abaixo com nome e tamanho."
            accept="application/pdf,.pdf"
            file={pdfFile}
            inputRef={pdfInputRef}
            onPick={onMainPick}
          />
          {editing && url && <p className="text-xs text-muted-foreground mt-1">Atual: {url.split("/").pop()}</p>}
          <details className="mt-2">
            <summary className="text-[11px] text-muted-foreground cursor-pointer hover:text-foreground">
              Não tenho o arquivo agora — usar um link (URL) do PDF
            </summary>
            <Input
              className="mt-2"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://.../arquivo.pdf"
            />
          </details>
          <div className="flex items-start gap-2 mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
            <Switch checked={isCronogramaBook} onCheckedChange={setIsCronogramaBook} id="cronobook" />
            <div>
              <Label htmlFor="cronobook">📖 Livrinho do cronograma (botão Ouvir)</Label>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Só um por vez — marcar este desvincula o anterior automaticamente.
              </p>
            </div>
          </div>
          <div className="mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
            <Label>📖 Como o aluno abre este PDF</Label>
            <div className="flex gap-2 mt-2">
              <button type="button" onClick={() => setPdfModo("livrinho")}
                className={`px-4 py-1.5 rounded-full text-sm font-semibold ${pdfModo === "livrinho" ? "gradient-primary text-primary-foreground" : "glass text-muted-foreground"}`}>
                Livrinho (virar páginas)
              </button>
              <button type="button" onClick={() => setPdfModo("normal")}
                className={`px-4 py-1.5 rounded-full text-sm font-semibold ${pdfModo === "normal" ? "gradient-primary text-primary-foreground" : "glass text-muted-foreground"}`}>
                PDF normal
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1.5">Livrinho abre dentro da plataforma, sem sair para site de fora. O aluno pode trocar na tela.</p>
          </div>
        </div>
      )}

      {itemType === "video" && (
        <div>
          <FileDrop
            label="Arquivo de vídeo (vai direto para o R2)"
            hint="Clique em “Escolher arquivo” ou arraste o vídeo (MP4/WebM/MOV). Ou cole um link do YouTube/Vimeo/TikTok abaixo."
            accept="video/*,.mp4,.webm,.mov,.m4v"
            file={pdfFile}
            inputRef={pdfInputRef}
            onPick={onMainPick}
          />
          <Label className="mt-3 block">Ou URL do vídeo (YouTube/Vimeo/TikTok)</Label>
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
        </div>
      )}

      {(itemType === "heyzine" || itemType === "link") && (
        <div>
          <Label>URL {itemType === "heyzine" ? "(ex: https://heyzine.com/flip-book/xxx.html)" : "(site externo)"} *</Label>
          <Input required={!editing} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
        </div>
      )}

      {itemType === "image" && (
        <div>
          <FileDrop
            label={`Arquivo de Imagem (opcional se usar uma URL)`}
            hint="Clique em “Escolher arquivo” ou arraste a imagem. Também é possível usar uma imagem hospedada fora do Nexia."
            accept="image/*"
            file={pdfFile}
            inputRef={pdfInputRef}
            onPick={onMainPick}
          />
          {editing && url && <p className="text-xs text-muted-foreground mt-1">Atual: {url}</p>}
          <div className="mt-3">
            <Label>URL externa da imagem (opcional)</Label>
            <Input
              type="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (e.target.value) {
                  setPdfFile(null);
                  if (pdfInputRef.current) pdfInputRef.current.value = "";
                }
              }}
              placeholder="https://seu-hospedador.com/imagem.jpg"
            />
            <p className="text-[11px] text-muted-foreground mt-1">
              A imagem fica hospedada no serviço indicado e não ocupa o armazenamento do Nexia.
            </p>
          </div>
        </div>
      )}

      {itemType === "audio" && (
        <div>
          <FileDrop
            label={`Arquivo de Áudio (MP3/WAV/M4A) ${editing ? "(opcional — manter atual se vazio)" : "*"}`}
            hint="Clique em “Escolher arquivo” ou arraste o áudio até aqui."
            accept="audio/*"
            file={pdfFile}
            inputRef={pdfInputRef}
            onPick={onMainPick}
          />
          {editing && url && <p className="text-xs text-muted-foreground mt-1">Atual: {url.split("/").pop()}</p>}
          <p className="text-[11px] text-muted-foreground mt-1">
            O aluno ouve com o player embutido na página do item, sem sair do app.
          </p>
        </div>
      )}

      {itemType === "carousel" && (
        <div className="space-y-4 border border-border/20 rounded-2xl p-4 bg-background/20">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">Slides do Carrossel</h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setSlides([
                  ...slides,
                  { id: Math.random().toString(), file: null, image_url: "", text: "" },
                ])
              }
            >
              + Adicionar Slide
            </Button>
          </div>

          {slides.map((slide, idx) => (
            <div key={slide.id} className="p-3 bg-background/40 border border-border/10 rounded-xl space-y-3 relative">
              <div className="flex items-center justify-between text-xs text-muted-foreground font-semibold">
                <span>Slide #{idx + 1}</span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 p-0 flex items-center justify-center"
                    disabled={idx === 0}
                    onClick={() => {
                      const copy = [...slides];
                      const temp = copy[idx];
                      copy[idx] = copy[idx - 1];
                      copy[idx - 1] = temp;
                      setSlides(copy);
                    }}
                  >
                    ↑
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 p-0 flex items-center justify-center"
                    disabled={idx === slides.length - 1}
                    onClick={() => {
                      const copy = [...slides];
                      const temp = copy[idx];
                      copy[idx] = copy[idx + 1];
                      copy[idx + 1] = temp;
                      setSlides(copy);
                    }}
                  >
                    ↓
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 p-0 flex items-center justify-center text-destructive hover:text-destructive"
                    disabled={slides.length === 1}
                    onClick={() => {
                      setSlides(slides.filter((s) => s.id !== slide.id));
                    }}
                  >
                    X
                  </Button>
                </div>
              </div>

              <div className="grid md:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs">
                    Arquivo de imagem do slide (opcional se usar URL)
                  </Label>
                  <Input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      const copy = [...slides];
                      copy[idx].file = file;
                      setSlides(copy);
                    }}
                  />
                  <Label className="text-xs mt-2 block">URL externa da imagem (opcional)</Label>
                  <Input
                    type="url"
                    value={slide.image_url}
                    onChange={(e) => {
                      const copy = [...slides];
                      copy[idx].image_url = e.target.value;
                      if (e.target.value) copy[idx].file = null;
                      setSlides(copy);
                    }}
                    placeholder="https://seu-hospedador.com/slide.jpg"
                  />
                  {slide.image_url && !slide.file && (
                    <div className="mt-1 flex items-center gap-2">
                      <img src={slide.image_url} className="h-10 w-10 object-cover rounded" />
                      <span className="text-[10px] text-muted-foreground truncate max-w-[200px]">
                        Imagem do slide
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <Label className="text-xs">Áudio Narração (Opcional)</Label>
                  <Input
                    type="file"
                    accept="audio/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null;
                      const copy = [...slides];
                      copy[idx].audioFile = file;
                      setSlides(copy);
                    }}
                  />
                  {slide.audio_url && !slide.audioFile && (
                    <div className="mt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const a = new Audio(slide.audio_url);
                          a.play().catch(() => {});
                        }}
                        className="text-[10px] text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        🔊 Ouvir áudio salvo
                      </button>
                    </div>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <Label className="text-xs">Texto de Narração / Legenda</Label>
                    {slide.text && (
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof window !== "undefined") {
                            window.speechSynthesis.cancel();
                            const u = new SpeechSynthesisUtterance(slide.text);
                            u.lang = "pt-BR";
                            u.rate = 1.05;
                            window.speechSynthesis.speak(u);
                          }
                        }}
                        className="text-xs text-primary hover:text-primary-glow flex items-center gap-1 cursor-pointer"
                        title="Ouvir teste de voz"
                      >
                        <Volume2 className="h-3.5 w-3.5" /> Ouvir teste
                      </button>
                    )}
                  </div>
                  <Textarea
                    rows={1}
                    placeholder="Digite o texto que será narrado..."
                    value={slide.text}
                    onChange={(e) => {
                      const copy = [...slides];
                      copy[idx].text = e.target.value;
                      setSlides(copy);
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-3">
        {/* Capa automática do vídeo — ligada por padrão */}
        {capaAuto && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">🖼️ Capa automática do vídeo</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  É a própria imagem do vídeo, buscada sozinha. Desligue o switch para usar outra capa.
                </p>
              </div>
              <Switch
                checked={capaAutoAtiva}
                onCheckedChange={(v) => {
                  setCapaAutoAtiva(v);
                  if (v) {
                    setCoverFile(null);
                    if (coverInputRef.current) coverInputRef.current.value = "";
                  }
                }}
              />
            </div>
            {capaAutoAtiva && (
              <div className="relative aspect-video rounded-lg overflow-hidden border border-border/40 bg-background/60">
                <img
                  src={capaAuto}
                  alt="Capa automática do vídeo"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    const el = e.currentTarget;
                    el.style.display = "none";
                    const fb = el.parentElement?.querySelector("[data-capa-fb]") as HTMLElement | null;
                    if (fb) fb.style.display = "flex";
                  }}
                />
                <span
                  data-capa-fb
                  style={{ display: "none" }}
                  className="absolute inset-0 items-center justify-center p-3 text-center text-[11px] text-muted-foreground"
                >
                  Não deu para carregar a capa automática. Desligue o switch acima e escolha uma imagem.
                </span>
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white">
                  capa automática
                </span>
              </div>
            )}
          </div>
        )}

        <FileDrop
          label={capaAuto ? "Capa personalizada (opcional)" : "Capa (imagem — opcional)"}
          hint={
            capaAuto && capaAutoAtiva
              ? "A capa automática está ligada — escolha um arquivo só se quiser trocar (isso desliga a automática)."
              : "Imagem de capa do item. Se o objetivo é subir o PDF, use o campo “Arquivo PDF” lá em cima."
          }
          accept="image/*"
          file={coverFile}
          inputRef={coverInputRef}
          onPick={onCoverPick}
        />
        {coverUrl && !coverFile && !capaAutoAtiva && (
          <p className="text-xs text-muted-foreground mt-1">Capa atual definida.</p>
        )}

        <details className="mt-1">
          <summary className="text-[11px] text-muted-foreground cursor-pointer hover:text-foreground">
            Usar capa por link de imagem (hospedada fora do Nexia)
          </summary>
          <Input
            type="url"
            className="mt-2"
            value={coverUrl}
            onChange={(e) => {
              setCoverUrl(e.target.value);
              if (e.target.value) {
                setCapaAutoAtiva(false);
                setCoverFile(null);
                if (coverInputRef.current) coverInputRef.current.value = "";
              }
            }}
            placeholder="https://seu-hospedador.com/capa.jpg"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            A URL é salva diretamente; a imagem não é enviada nem ocupa espaço no armazenamento do Nexia.
          </p>
        </details>

        {/* Captura de frame só quando NÃO há capa automática e a URL é de arquivo de vídeo. */}
        {itemType === "video" && url && !capaAuto && !ehUrlTikTok(url) && (
          <div className="mt-3 space-y-2">
            <p className="text-xs text-muted-foreground">
              Se a URL for de um arquivo de vídeo direto, selecione um frame como capa.
              Para redes sociais, use o upload ou uma URL de imagem.
            </p>
            {(
              <>
                <div className="relative rounded-lg overflow-hidden border border-border/40">
                  <video
                    src={url}
                    controls
                    className="w-full h-auto max-h-48"
                    onLoadedMetadata={(e) => {
                      const video = e.currentTarget;
                      video.currentTime = 1;
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const video = document.querySelector('video[src="' + url + '"]') as HTMLVideoElement;
                    if (video) {
                      const canvas = document.createElement('canvas');
                      canvas.width = video.videoWidth;
                      canvas.height = video.videoHeight;
                      const ctx = canvas.getContext('2d');
                      if (ctx) {
                        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                        canvas.toBlob((blob) => {
                          if (blob) {
                            const file = new File([blob], 'frame-capa.jpg', { type: 'image/jpeg' });
                            setCoverFile(file);
                            setCoverUrl(URL.createObjectURL(blob));
                          }
                        }, 'image/jpeg', 0.9);
                      }
                    }
                  }}
                  className="w-full"
                >
                  📷 Capturar frame atual como capa
                </Button>
              </>
            )}
          </div>
        )}
        {itemType === "video" && url && !capaAuto && ehUrlTikTok(url) && (
          <p className="text-xs text-muted-foreground">
            Não foi possível obter a miniatura automaticamente. Você ainda pode escolher uma
            foto acima ou informar uma URL de capa hospedada fora do Nexia.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 items-end">
        <div className="flex items-center gap-2">
          <Switch checked={isPaid} onCheckedChange={setIsPaid} id="paid" />
          <Label htmlFor="paid">Conteúdo pago</Label>
        </div>
        {isPaid && (
          <div>
            <Label>Preço (centavos)</Label>
            <Input type="number" value={priceCents} onChange={(e) => setPriceCents(e.target.value)} placeholder="ex: 1990 = R$ 19,90" />
          </div>
        )}
        <div className="flex items-center gap-2">
          <Switch checked={published} onCheckedChange={setPublished} id="pub" />
          <Label htmlFor="pub">Publicado</Label>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={narrated} onCheckedChange={setNarrated} id="narrated" />
          <Label htmlFor="narrated">Narrado por voz</Label>
        </div>
      </div>

      {/* Resumo do que será enviado — sempre visível acima do botão */}
      {(pdfFile || coverFile || (capaAuto && capaAutoAtiva)) && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 space-y-0.5">
          <p className="font-medium">✅ Pronto para enviar:</p>
          {pdfFile && (
            <p className="truncate">
              📄 {pdfFile.name} ({(pdfFile.size / 1024 / 1024).toFixed(2)} MB)
            </p>
          )}
          {coverFile && (
            <p className="truncate">
              🖼️ Capa: {coverFile.name} ({(coverFile.size / 1024 / 1024).toFixed(2)} MB)
            </p>
          )}
          {!coverFile && capaAuto && capaAutoAtiva && (
            <p className="truncate">🖼️ Capa automática do vídeo (buscada sozinha)</p>
          )}
        </div>
      )}

      <Button type="submit" disabled={saving} className="w-full">
        {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
        {saving
          ? "Enviando…"
          : editing
            ? "Salvar alterações"
            : banner?.kind === "ok"
              ? "Postar outro"
              : "Postar"}
      </Button>
    </form>
  );
}

