// Prévia da oferta — SÓ super admin (botão no AdminOferta24h, aba
// só aparece para super admin). 3 telas como a aluna vê, nada cobra.
// Sem oferta 4: grupo vai dentro do pedido da oferta 3.
import { useState } from "react";
import { IMAGENS_COMBO } from "@/lib/combo-imagens";
import { LISTA_KIT } from "@/lib/oferta-24h";

const TELAS = ["1 Cadastro", "2 Oferta 24h", "3 Pedido"] as const;
const fmt = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

export function PreviaOferta() {
  const [aberta, setAberta] = useState(false);
  const [tela, setTela] = useState(0);
  const [material, setMaterial] = useState(true);
  const [grupo, setGrupo] = useState(true);
  if (!aberta) return (
    <button className="rounded-lg border px-3 py-1 text-sm font-semibold" onClick={() => setAberta(true)}>
      Prévia da oferta</button>
  );
  const total = 29.9 + (material ? 14.9 : 0) + (grupo ? 9.9 : 0);
  return (
    <div className="fixed inset-0 z-[70] bg-black/70 overflow-auto p-4">
      <div className="mx-auto max-w-md rounded-2xl bg-background p-4 space-y-3 text-sm">
        <div className="flex items-center justify-between">
          <b>Prévia da oferta — como a aluna vê (nada cobra)</b>
          <button onClick={() => setAberta(false)} aria-label="Fechar">✕</button>
        </div>
        <div className="flex gap-1 flex-wrap">
          {TELAS.map((t, i) => (
            <button key={t} onClick={() => setTela(i)}
              className={`rounded-full border px-2 py-1 text-xs ${i === tela ? "bg-primary text-primary-foreground" : ""}`}>{t}</button>
          ))}
        </div>
        {tela === 0 && (<>
          <img src={IMAGENS_COMBO.simuladoCelulares} alt="Simulado no celular" className="rounded-xl w-full" />
          <p className="text-right"><b className="text-primary">Ir para minha conta →</b></p>
          <p><b>Cadastro:</b> nome, CPF, WhatsApp (com aviso), estado, situação profissional,
            etapa atual (módulos da CNH / psicotécnico / prova teórica), e-mail e senha —
            cada campo com <b>?</b> explicando.</p>
          <p className="text-center">Já tem conta? <b className="text-primary">Acessar minha conta</b></p>
        </>)}
        {tela === 1 && (<>
          <img src={IMAGENS_COMBO.kitCaixinha} alt="Kit CNH Fora da Caixinha" className="rounded-xl w-full" />
          <p><b>Kit CNH Fora da Caixinha COMPLETO</b> — só nas primeiras 24h ⏳</p>
          <ul className="space-y-1">{LISTA_KIT.map((i) => <li key={i}>✅ {i}</li>)}</ul>
          <p><s>R$ 89,90</s> <b className="text-2xl text-primary">R$ 29,90</b></p>
        </>)}
        {tela === 2 && (<>
          <p className="font-bold tracking-widest text-xs opacity-70">SEU PEDIDO</p>
          <div className="flex gap-3 items-center border-b pb-2">
            <img src={IMAGENS_COMBO.kitCaixinha} alt="" className="w-[72px] h-[72px] object-cover rounded-xl" />
            <span className="flex-1"><b>Simulado DETRAN</b><br /><small>Acesso ao simulado completo</small></span>
            <span><s>R$ 89,90</s><br /><b className="text-primary">R$ 29,90</b></span>
          </div>
          <label className="flex gap-3 items-center rounded-xl border-2 border-dashed border-primary p-3">
            <input type="checkbox" checked={material} onChange={(e) => setMaterial(e.target.checked)} className="w-6 h-6 accent-pink-600" />
            <img src={IMAGENS_COMBO.simuladoCelulares} alt="" className="w-[72px] h-[72px] object-cover rounded-xl" />
            <span><b>Kit de materiais de apoio</b><br />Resumos, macetes, dicas e jogos.<br /><s>R$ 29,90</s> <b className="text-primary">+ R$ 14,90</b></span>
          </label>
          <label className="flex gap-3 items-center rounded-xl border-2 border-dashed border-primary p-3">
            <input type="checkbox" checked={grupo} onChange={(e) => setGrupo(e.target.checked)} className="w-6 h-6 accent-pink-600" />
            <img src={IMAGENS_COMBO.grupoEstudos} alt="" className="w-[72px] h-[72px] object-cover rounded-xl" />
            <span><b>Grupo de estudos</b> — não estude sozinha!<br /><s>R$ 19,90</s> <b className="text-primary">+ R$ 9,90</b></span>
          </label>
          <p>Cupom da live: <input className="border rounded px-2 py-1 uppercase" placeholder="Aplique ainda mais desconto" /></p>
          <p className="text-lg">Total no Pix: <b>{fmt(total)}</b></p>
          <p className="text-xs opacity-70">Depois do pagamento: Complete seu cadastro para continuar.</p>
        </>)}
      </div>
    </div>
  );
}
