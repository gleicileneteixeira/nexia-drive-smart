import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ChevronDown, ChevronUp, Loader2, Pencil, Play, Trash2, Video } from "lucide-react";
import { addVideoTutorial, deleteVideoTutorial, fetchVideoTutorials, updateVideoTutorial, type VideoTutorial } from "@/lib/video-tutorials";

// Vídeos tutoriais da tela inicial: administração mora no Feed (super
// admin), não mais no Super Admin. Mesma tabela/funções de antes:
// adicionar, editar, excluir, reordenar e escolher o módulo.
export function VideoTutorialsPanel() {
  const qc = useQueryClient();
  const [videos, setVideos] = useState<VideoTutorial[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<VideoTutorial | null>(null);
  const [showForm, setShowForm] = useState(false);
  
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [module, setModule] = useState<"hub" | "psicotecnico" | "teorico" | "direcao">("hub");

  useEffect(() => {
    loadVideos();
  }, []);

  async function loadVideos() {
    setLoading(true);
    const data = await fetchVideoTutorials();
    setVideos(data.sort((a, b) => a.sort_order - b.sort_order));
    setLoading(false);
  }

  function resetForm() {
    setTitle("");
    setDescription("");
    setUrl("");
    setThumbnailUrl("");
    setModule("hub");
    setEditing(null);
    setShowForm(false);
  }

  function startEdit(video: VideoTutorial) {
    setEditing(video);
    setTitle(video.title);
    setDescription(video.description);
    setUrl(video.url);
    setThumbnailUrl(video.thumbnail_url);
    setModule(video.module);
    setShowForm(true);
  }

  async function handleSave() {
    if (!title || !url) {
      toast.error("Título e URL são obrigatórios");
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await updateVideoTutorial(editing.id, {
          title,
          description,
          url,
          thumbnail_url: thumbnailUrl,
          module,
        });
        toast.success("Vídeo atualizado!");
      } else {
        await addVideoTutorial({
          title,
          description,
          url,
          thumbnail_url: thumbnailUrl,
          module,
          sort_order: videos.length,
        });
        toast.success("Vídeo adicionado!");
      }
      resetForm();
      await loadVideos();
      qc.invalidateQueries({ queryKey: ["video-tutorials"] });
    } catch (error) {
      toast.error("Erro ao salvar vídeo");
    }
    setSaving(false);
  }

  async function handleDelete(id: string) {
    if (!confirm("Apagar este vídeo?")) return;
    
    try {
      await deleteVideoTutorial(id);
      toast.success("Vídeo apagado!");
      await loadVideos();
      qc.invalidateQueries({ queryKey: ["video-tutorials"] });
    } catch (error) {
      toast.error("Erro ao apagar vídeo");
    }
  }

  async function handleMove(id: string, direction: "up" | "down") {
    const index = videos.findIndex((v) => v.id === id);
    if (index === -1) return;
    
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= videos.length) return;
    
    const newVideos = [...videos];
    [newVideos[index], newVideos[newIndex]] = [newVideos[newIndex], newVideos[index]];
    
    const orderedIds = newVideos.map((v) => v.id);
    const { reorderVideoTutorials } = await import("@/lib/video-tutorials");
    await reorderVideoTutorials(orderedIds);
    setVideos(newVideos);
  }

  const moduleLabels = {
    hub: "Início",
    psicotecnico: "Psicotécnico",
    teorico: "Teórico",
    direcao: "Prático",
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-display font-bold flex items-center gap-2">
            <Video className="h-5 w-5 text-primary" />
            Vídeos da tela inicial
          </h2>
          <p className="text-sm text-muted-foreground">
            Gerencie aqui, no Feed, os vídeos que aparecem no Início, Psicotécnico, Teórico e Prático. Nada foi apagado.
          </p>
        </div>
        <Button 
          onClick={() => setShowForm(true)}
          className="gradient-primary"
        >
          <Video className="h-4 w-4 mr-2" /> Adicionar Vídeo
        </Button>
      </div>

      {/* Form Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar Vídeo" : "Adicionar Vídeo"}</DialogTitle>
            <DialogDescription>
              Adicione um vídeo do YouTube ou outra plataforma
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Título *</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Como funciona o sistema"
              />
            </div>
            
            <div className="space-y-2">
              <Label>Descrição</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Breve descrição do vídeo"
                rows={2}
              />
            </div>
            
            <div className="space-y-2">
              <Label>URL do Vídeo *</Label>
              <Input
                value={url}
                onChange={(e) => {
                  const newUrl = e.target.value;
                  setUrl(newUrl);
                  // Auto-fetch thumbnail for YouTube URLs
                  const ytMatch = newUrl.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
                  if (ytMatch && !thumbnailUrl) {
                    setThumbnailUrl(`https://img.youtube.com/vi/${ytMatch[1]}/maxresdefault.jpg`);
                  }
                }}
                placeholder="https://www.youtube.com/watch?v=... ou https://www.tiktok.com/..."
              />
              <p className="text-xs text-muted-foreground">
                YouTube (busca capa automática), TikTok, Instagram, Facebook ou qualquer URL de vídeo.
              </p>
            </div>
            
            <div className="space-y-2">
              <Label>URL da Thumbnail (opcional)</Label>
              <Input
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="Buscada automaticamente do YouTube"
              />
              {thumbnailUrl && (
                <div className="mt-2 rounded-lg overflow-hidden border border-border/40 w-full h-24">
                  <img src={thumbnailUrl} alt="Prévia da capa" className="w-full h-full object-cover" />
                </div>
              )}
            </div>
            
            <div className="space-y-2">
              <Label>Módulo</Label>
              <Select value={module} onValueChange={(v) => setModule(v as any)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="hub">Início</SelectItem>
                  <SelectItem value="psicotecnico">Psicotécnico</SelectItem>
                  <SelectItem value="teorico">Teórico</SelectItem>
                  <SelectItem value="direcao">Prático</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          
          <DialogFooter>
            <Button variant="outline" onClick={resetForm}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {editing ? "Salvar" : "Adicionar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Videos List */}
      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : videos.length === 0 ? (
        <div className="glass rounded-2xl p-8 text-center">
          <Video className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">
            Nenhum vídeo cadastrado. Clique em "Adicionar Vídeo" para começar.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {videos.map((video, index) => (
            <div
              key={video.id}
              className="glass rounded-xl p-4 flex items-center gap-4"
            >
              <div className="w-32 h-20 rounded-lg overflow-hidden bg-background/50 shrink-0">
                {video.thumbnail_url ? (
                  <img 
                    src={video.thumbnail_url} 
                    alt={video.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Play className="h-8 w-8 text-muted-foreground" />
                  </div>
                )}
              </div>
              
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold truncate">{video.title}</h3>
                <p className="text-xs text-muted-foreground truncate">
                  {video.description || "Sem descrição"}
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant="outline" className="text-xs">
                    {moduleLabels[video.module]}
                  </Badge>
                </div>
              </div>
              
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleMove(video.id, "up")}
                  disabled={index === 0}
                >
                  <ChevronUp className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleMove(video.id, "down")}
                  disabled={index === videos.length - 1}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => startEdit(video)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(video.id)}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

