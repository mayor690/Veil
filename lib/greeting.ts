/** "Good morning", "Bonjour", "Buenos días"... in the person's own language, by the time of day on their device. */
type Part = "morning" | "afternoon" | "evening";

const GREETINGS: Record<string, Record<Part, string>> = {
  en: { morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening" },
  fr: { morning: "Bonjour", afternoon: "Bonjour", evening: "Bonsoir" },
  es: { morning: "Buenos días", afternoon: "Buenas tardes", evening: "Buenas noches" },
  pt: { morning: "Bom dia", afternoon: "Boa tarde", evening: "Boa noite" },
  de: { morning: "Guten Morgen", afternoon: "Guten Tag", evening: "Guten Abend" },
  it: { morning: "Buongiorno", afternoon: "Buon pomeriggio", evening: "Buonasera" },
  nl: { morning: "Goedemorgen", afternoon: "Goedemiddag", evening: "Goedenavond" },
  tr: { morning: "Günaydın", afternoon: "İyi günler", evening: "İyi akşamlar" },
  id: { morning: "Selamat pagi", afternoon: "Selamat siang", evening: "Selamat malam" },
  sw: { morning: "Habari za asubuhi", afternoon: "Habari za mchana", evening: "Habari za jioni" },
};

export function dayPart(date: Date): Part {
  const h = date.getHours();
  return h >= 5 && h < 12 ? "morning" : h >= 12 && h < 18 ? "afternoon" : "evening";
}

/** The greeting for this moment, in the device language when we know it (English otherwise). */
export function greeting(date = new Date(), locale?: string): string {
  const lang = (locale ?? (typeof navigator !== "undefined" ? navigator.language : "en")).toLowerCase().split("-")[0];
  return (GREETINGS[lang] ?? GREETINGS.en)[dayPart(date)];
}
