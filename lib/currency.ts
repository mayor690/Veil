/** Display currencies. Money in Veil is USDC (1 USDC ≈ 1 USD). These only change how amounts are shown. */
export type Currency = { code: string; name: string; flag: string };

export const CURRENCIES: Currency[] = [
  { code: "USD", name: "US dollar", flag: "🇺🇸" },
  { code: "EUR", name: "Euro", flag: "🇪🇺" },
  { code: "GBP", name: "British pound", flag: "🇬🇧" },
  { code: "NGN", name: "Nigerian naira", flag: "🇳🇬" },
  { code: "GHS", name: "Ghanaian cedi", flag: "🇬🇭" },
  { code: "KES", name: "Kenyan shilling", flag: "🇰🇪" },
  { code: "ZAR", name: "South African rand", flag: "🇿🇦" },
  { code: "EGP", name: "Egyptian pound", flag: "🇪🇬" },
  { code: "UGX", name: "Ugandan shilling", flag: "🇺🇬" },
  { code: "MAD", name: "Moroccan dirham", flag: "🇲🇦" },
  { code: "XOF", name: "West African CFA franc", flag: "🇸🇳" },
  { code: "ETB", name: "Ethiopian birr", flag: "🇪🇹" },
  { code: "ZMW", name: "Zambian kwacha", flag: "🇿🇲" },
  { code: "BRL", name: "Brazilian real", flag: "🇧🇷" },
  { code: "MXN", name: "Mexican peso", flag: "🇲🇽" },
  { code: "ARS", name: "Argentine peso", flag: "🇦🇷" },
  { code: "COP", name: "Colombian peso", flag: "🇨🇴" },
  { code: "CLP", name: "Chilean peso", flag: "🇨🇱" },
  { code: "PEN", name: "Peruvian sol", flag: "🇵🇪" },
  { code: "CAD", name: "Canadian dollar", flag: "🇨🇦" },
  { code: "CNY", name: "Chinese yuan", flag: "🇨🇳" },
  { code: "JPY", name: "Japanese yen", flag: "🇯🇵" },
  { code: "INR", name: "Indian rupee", flag: "🇮🇳" },
  { code: "KRW", name: "South Korean won", flag: "🇰🇷" },
  { code: "IDR", name: "Indonesian rupiah", flag: "🇮🇩" },
  { code: "PHP", name: "Philippine peso", flag: "🇵🇭" },
  { code: "VND", name: "Vietnamese dong", flag: "🇻🇳" },
  { code: "THB", name: "Thai baht", flag: "🇹🇭" },
  { code: "SGD", name: "Singapore dollar", flag: "🇸🇬" },
  { code: "HKD", name: "Hong Kong dollar", flag: "🇭🇰" },
  { code: "TWD", name: "New Taiwan dollar", flag: "🇹🇼" },
  { code: "MYR", name: "Malaysian ringgit", flag: "🇲🇾" },
  { code: "PKR", name: "Pakistani rupee", flag: "🇵🇰" },
  { code: "BDT", name: "Bangladeshi taka", flag: "🇧🇩" },
  { code: "LKR", name: "Sri Lankan rupee", flag: "🇱🇰" },
  { code: "AED", name: "UAE dirham", flag: "🇦🇪" },
  { code: "SAR", name: "Saudi riyal", flag: "🇸🇦" },
  { code: "ILS", name: "Israeli shekel", flag: "🇮🇱" },
  { code: "TRY", name: "Turkish lira", flag: "🇹🇷" },
  { code: "UAH", name: "Ukrainian hryvnia", flag: "🇺🇦" },
  { code: "CHF", name: "Swiss franc", flag: "🇨🇭" },
  { code: "SEK", name: "Swedish krona", flag: "🇸🇪" },
  { code: "NOK", name: "Norwegian krone", flag: "🇳🇴" },
  { code: "DKK", name: "Danish krone", flag: "🇩🇰" },
  { code: "PLN", name: "Polish zloty", flag: "🇵🇱" },
  { code: "CZK", name: "Czech koruna", flag: "🇨🇿" },
  { code: "HUF", name: "Hungarian forint", flag: "🇭🇺" },
  { code: "AUD", name: "Australian dollar", flag: "🇦🇺" },
  { code: "NZD", name: "New Zealand dollar", flag: "🇳🇿" },
];

export type RateSource = "Chainlink" | "ECB" | "CoinGecko";
export type RateMap = Record<string, { rate: number; source: RateSource }>;
export type RatesPayload = { base: "USD"; updatedAt: number; rates: RateMap };

export const currencyOf = (code: string) => CURRENCIES.find((c) => c.code === code) ?? CURRENCIES[0];

/**
 * The symbol people expect to see for each currency. Where several currencies share "$" or "kr",
 * a short prefix keeps them apart. Currencies without a widely used symbol keep their code.
 */
export const SYMBOLS: Record<string, string> = {
  USD: "$", EUR: "€", GBP: "£", NGN: "₦", GHS: "GH₵", KES: "KSh", ZAR: "R", EGP: "E£", UGX: "USh", MAD: "DH", XOF: "F CFA",
  ETB: "Br", ZMW: "ZK", BRL: "R$", MXN: "MX$", ARS: "AR$", COP: "COL$", CLP: "CLP$", PEN: "S/", CAD: "CA$", CNY: "CN¥",
  JPY: "¥", INR: "₹", KRW: "₩", IDR: "Rp", PHP: "₱", VND: "₫", THB: "฿", SGD: "S$", HKD: "HK$", TWD: "NT$", MYR: "RM",
  PKR: "Rs", BDT: "৳", LKR: "Rs", AED: "AED", SAR: "SAR", ILS: "₪", TRY: "₺", UAH: "₴", CHF: "CHF", SEK: "kr", NOK: "kr",
  DKK: "kr", PLN: "zł", CZK: "Kč", HUF: "Ft", AUD: "A$", NZD: "NZ$",
};
export const symbolOf = (code: string) => SYMBOLS[code] ?? code;
