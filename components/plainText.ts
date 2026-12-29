/**
 * Odpowiedź czatu jako zwykły tekst do wklejenia, np. do maila: bez gwiazdek, kratek i odwrotnych apostrofów.
 * Czysta funkcja bez importów (testowana bezpośrednio w Node).
 */
export function plainText(markdown: string): string {
  return markdown
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label: string, url: string) => (label === url ? url : `${label} (${url})`))
    .replace(/^#{1,6}[ \t]+/gm, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^([ \t]*)[*+][ \t]+/gm, "$1- ")
    .replace(/`([^`\n]+)`/g, "$1")
    .trim();
}
