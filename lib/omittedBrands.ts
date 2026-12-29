/**
 * Marki, o których aplikacja nigdy nie pisze: ani w artykułach i postach, ani w czacie, mailach, misjach i briefingach.
 * Repozytorium jest publiczne, więc zamiast nazw trzymamy tylko skróty liczbowe pierwszych liter.
 * Nowa marka: `wordHash("pierwsze litery")` małymi literami, a w `len` ich liczba. Nazwy nie wpisujemy nigdzie w kodzie.
 * Bez importów – plik działa też w przeglądarce i w testach.
 */
const OMITTED: { len: number; hash: number; not: number[] }[] = [{ len: 6, hash: 1613333719003860, not: [656669687340239, 7762035920906804, 6173485539507002] }];

/** Skrót 53-bitowy (cyrb53): zwykłe słowo nie trafi w niego przypadkiem. */
export function wordHash(text: string): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** Czy tekst wspomina pominiętą markę (dowolna odmiana, wielkość liter, także w adresie i bez spacji). */
export function mentionsOmittedBrand(text: string): boolean {
  const t = text
    .normalize("NFKC")
    .toLowerCase()
    // Miękki łącznik i znaki zerowej szerokości w środku słowa.
    .replace(/[\u00ad\u200b-\u200d]/g, "");
  return OMITTED.some(({ len, hash, not }) => {
    for (let i = 0; i + len <= t.length; i++) {
      // `not`: dwie litery dłuższe początki zwykłych słów, które zostają.
      if (wordHash(t.slice(i, i + len)) === hash && !not.includes(wordHash(t.slice(i, i + len + 2)))) return true;
    }
    return false;
  });
}

export const OMITTED_ANSWER = "O tej marce nie piszę. Chętnie pomogę z produktami Azzura Group.";
