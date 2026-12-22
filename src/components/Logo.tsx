import { motion } from "framer-motion";

export function Logo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const dims = size === "sm" ? "h-8" : size === "lg" ? "h-12" : "h-10";
  const text = size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-xl";

  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <motion.div
        initial={{ rotate: -10, scale: 0.8 }}
        animate={{ rotate: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 200, damping: 12 }}
        className={`${dims} aspect-square rounded-xl gradient-primary flex items-center justify-center shadow-glow`}
      >
        <img src="/icons/icon.svg" alt="" aria-hidden="true" className="h-full w-full object-contain" />
      </motion.div>
      <div className="hidden sm:flex flex-col leading-tight">
        <span className={`font-display font-bold whitespace-nowrap ${text}`}>
          Minha Primeira <span className="gradient-text">Habilitação</span>
        </span>
        <span className="hidden xl:block text-[10px] uppercase tracking-widest text-muted-foreground whitespace-nowrap">
          CNH Fora da Caixinha
        </span>
      </div>
    </div>
  );
}
