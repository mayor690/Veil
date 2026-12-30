/**
 * Veil's own fee on buying and selling through Transak and Daya. It is a small share kept by the platform, between
 * 0.1% and 0.25%, and it never touches the payroll contract.
 *
 *  - Daya: the fee is sent with each request (`developer_fee`), so Daya keeps it for the merchant and reports it
 *    separately. It comes out of the amount, it is not added on top. Set `VEIL_FEE_PERCENT`.
 *  - Transak: Transak only takes a partner fee from the Partner Dashboard (Products), not from the app. Set the same
 *    number there, then set `TRANSAK_PARTNER_FEE_PERCENT` here so Veil can tell people about it.
 *
 * A value outside 0.1 to 0.25 is ignored and the fee stays off, with the reason shown in the owner panel.
 */
export const FEE_MIN = 0.1;
export const FEE_MAX = 0.25;

export type FeeSetting = { percent: number; problem?: string };

function read(name: string): FeeSetting {
  const raw = (process.env[name] ?? "").trim().replace(/%$/, "");
  if (!raw) return { percent: 0 };
  const n = Number(raw);
  if (!Number.isFinite(n)) return { percent: 0, problem: `${name} isn't a number. The fee is off until it is.` };
  if (n === 0) return { percent: 0 };
  if (n < FEE_MIN || n > FEE_MAX) return { percent: 0, problem: `${name} must be between ${FEE_MIN} and ${FEE_MAX} (a percent). The fee is off until it is.` };
  return { percent: Math.round(n * 10_000) / 10_000 };
}

/** Veil's fee on Daya bank cash outs and naira top-ups. */
export const dayaFee = () => read("VEIL_FEE_PERCENT");
/** Veil's fee as set in the Transak dashboard. Only used to tell people about it. */
export const transakFee = () => read("TRANSAK_PARTNER_FEE_PERCENT");

/** Daya wants a decimal string with at most four places, for example "0.2". */
export const feeString = (percent: number) => percent.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
