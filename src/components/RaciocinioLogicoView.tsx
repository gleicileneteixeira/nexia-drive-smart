import { useEffect } from "react";
import { ArrowLeft, Volume2, VolumeX } from "lucide-react";
import { useSpeech } from "@/routes/psicotecnico";
import { RaciocinioMIGQuiz } from "@/components/RaciocinioMIGQuiz";
import { MIG_OFFICIAL } from "@/data/raciocinioLogicoMIG";
import { useAuth } from "@/hooks/use-auth";
import { SUPER_ADMIN_EMAIL } from "@/lib/library";
import { useVerComoUsuaria } from "@/lib/ver-como";

// Psicotécnico: só MIG (pedido dela 2026-12-22). Básico/Treino saiu da
// tela — entra direto na Prova Oficial MIG, sem escolha de nível.
export function RaciocinioLogicoView({ onBack }: { onBack: () => void }) {
  const speech = useSpeech();
  useEffect(() => () => speech.stop(), [speech]);
  const { user } = useAuth();
  const isSuperReal = user?.email === SUPER_ADMIN_EMAIL;
  const isSuper = isSuperReal && !useVerComoUsuaria(isSuperReal);

  const voltar = () => {
    speech.stop();
    try {
      sessionStorage.removeItem("mig_view_level");
      localStorage.removeItem("mig_session_treino");
      localStorage.removeItem("mig_session_prova");
    } catch { /* ignore */ }
    onBack();
  };

  return (
    <div className="mx-auto w-full max-w-none px-1">
      <RaciocinioMIGQuiz
        headerStart={
          <button
            onClick={voltar}
            title="Voltar"
            aria-label="Voltar"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full glass bg-background/70 backdrop-blur hover:bg-accent/30 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        }
        headerEnd={
          <button
            onClick={() => speech.setEnabled((v) => !v)}
            aria-pressed={speech.enabled}
            title={speech.enabled ? "Áudio ligado — tocar para fechar" : "Áudio fechado — tocar para abrir"}
            aria-label={speech.enabled ? "Áudio ligado — tocar para fechar" : "Áudio fechado — tocar para abrir"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full glass bg-background/70 backdrop-blur hover:bg-accent/30 transition-colors"
          >
            {speech.enabled ? <Volume2 className="h-4 w-4 text-primary" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}
          </button>
        }
        isAdminPreview={isSuper}
        mode="prova"
        questions={MIG_OFFICIAL}
        timeLimit={300}
        onFinish={() => {}}
        onHub={voltar}
      />
    </div>
  );
}
