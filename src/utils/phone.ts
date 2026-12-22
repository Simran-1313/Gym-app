/**
 * Indian mobile validation, mirroring backend `src/utils/phone.js` and clasendra-admin `src/lib/phone.ts`.
 *
 * Kept in sync deliberately: the client catches typos before a round-trip, the
 * server still re-validates because a client check is not a guarantee.
 */

/** Indian mobile numbers are 10 digits starting 6, 7, 8 or 9. */
const INDIAN_MOBILE = /^[6-9]\d{9}$/;

/** Reduce any accepted format to its 10 national digits, or null if invalid. */
export function toNationalDigits(input: string): string | null {
  if (typeof input !== "string") return null;

  const digits = input.replace(/\D/g, "");
  if (!digits) return null;

  let national = digits;
  if (national.length === 12 && national.startsWith("91")) {
    national = national.slice(2);
  } else if (national.length === 11 && national.startsWith("0")) {
    national = national.slice(1);
  }

  return INDIAN_MOBILE.test(national) ? national : null;
}

export function isIndianMobile(input: string): boolean {
  return toNationalDigits(input) !== null;
}

/** Canonical E.164 (+919876543210), or null when invalid. */
export function toE164(input: string): string | null {
  const national = toNationalDigits(input);
  return national ? `+91${national}` : null;
}

/**
 * Readable form of a stored number: "+919876543210" → "+91 98765 43210".
 * Falls back to the raw value so legacy/non-Indian numbers still render.
 */
export function formatIndianMobileDisplay(input: string | null | undefined): string {
  if (!input) return "—";
  const national = toNationalDigits(input);
  if (!national) return input;
  return `+91 ${national.slice(0, 5)} ${national.slice(5)}`;
}

/** Display grouping as the admin types: "98765 43210". */
export function formatIndianMobileInput(input: string): string {
  const digits = input.replace(/\D/g, "");

  // Past 10 digits, a leading 91 or 0 is a country/trunk prefix the field
  // already shows, so drop it. This also covers typing "+91…" key by key,
  // which passes through 11 digits on its way to 12.
  let national = digits;
  if (national.length > 10 && national.startsWith("91")) national = national.slice(2);
  else if (national.length > 10 && national.startsWith("0")) national = national.slice(1);

  national = national.slice(0, 10);
  if (national.length <= 5) return national;
  return `${national.slice(0, 5)} ${national.slice(5)}`;
}
