/**
 * Copia um texto e diz a verdade: só retorna true se copiou mesmo.
 * Tenta a área de transferência moderna e, se o navegador barrar,
 * o método antigo com campo temporário.
 */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = texto;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, texto.length);
    let copiou = false;
    try {
      copiou = document.execCommand("copy");
    } catch {
      copiou = false;
    }
    document.body.removeChild(ta);
    return copiou;
  }
}

/**
 * Gera o link e já deixa copiado num clique só.
 *
 * O detalhe que quebrava: gerar o link leva um tempinho (vai ao
 * servidor) e alguns navegadores só aceitam copiar logo depois do
 * clique. Por isso a cópia começa no clique, esperando o link
 * ficar pronto, em vez de tentar copiar só depois que ele chega.
 * Se mesmo assim o navegador barrar, retorna copiado=false para a
 * tela mostrar o link e a pessoa copiar na mão — nunca finge que
 * copiou.
 */
export async function gerarECopiarLink(
  gerar: () => Promise<string>,
): Promise<{ link: string; copiado: boolean }> {
  const linkPromise = gerar();

  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": linkPromise.then(
            (link) => new Blob([link], { type: "text/plain" }),
          ),
        }),
      ]);
      return { link: await linkPromise, copiado: true };
    } catch {
      // Cai para a tentativa comum abaixo, com o mesmo link gerado.
    }
  }

  const link = await linkPromise;
  return { link, copiado: await copiarTexto(link) };
}
