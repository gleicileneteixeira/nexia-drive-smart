import { useEffect, useState } from "react";

// "Ver como Usuária": só esconde os controles de admin na tela da super
// admin para ela testar como aluna, sem sair da conta. Não vira outra
// conta, não altera dado nenhum e o servidor continua protegendo tudo
// pela conta real. Mora na aba (sessionStorage): fechar a aba volta Admin.
const KEY = "cnh:ver-como";
const EVENTO = "cnh:ver-como:change";

export type VerComo = "admin" | "usuaria";

export function lerVerComo(): VerComo {
  try {
    return sessionStorage.getItem(KEY) === "usuaria" ? "usuaria" : "admin";
  } catch {
    return "admin";
  }
}

export function definirVerComo(modo: VerComo) {
  try {
    if (modo === "usuaria") sessionStorage.setItem(KEY, "usuaria");
    else sessionStorage.removeItem(KEY);
  } catch { /* sem storage, segue Admin */ }
  window.dispatchEvent(new Event(EVENTO));
}

/** true só para a super admin real que ligou "Ver como Usuária". */
export function useVerComoUsuaria(isSuperReal: boolean): boolean {
  const [modo, setModo] = useState<VerComo>(() => lerVerComo());
  useEffect(() => {
    const on = () => setModo(lerVerComo());
    window.addEventListener(EVENTO, on);
    return () => window.removeEventListener(EVENTO, on);
  }, []);
  return isSuperReal && modo === "usuaria";
}
