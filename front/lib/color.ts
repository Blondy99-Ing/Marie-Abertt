/** Contraste WCAG d'une couleur « #rrggbb » avec le blanc. */
export function contrastWithWhite(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

/** La couleur choisie, assombrie juste assez pour porter du texte blanc (ou s'écrire sur fond blanc) : 4,5 pour 1. */
export function readable(hex: string): string {
  let color = hex;
  while (/^#[0-9a-f]{6}$/i.test(color) && contrastWithWhite(color) < 4.5) {
    color = "#" + [1, 3, 5].map((i) => Math.floor(parseInt(color.slice(i, i + 2), 16) * 0.95).toString(16).padStart(2, "0")).join("");
  }
  return color;
}
