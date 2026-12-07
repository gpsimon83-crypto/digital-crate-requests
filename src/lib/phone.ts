/** Every client needs a phone number we can call: at least 7 digits. */
export const PHONE_REQUIRED = "A phone number is required.";
export const PHONE_INVALID = "Please check the phone number.";

export function phoneProblem(phone: unknown): string | null {
  const s = typeof phone === "string" ? phone.trim() : "";
  if (!s) return PHONE_REQUIRED;
  if (s.length > 30 || !/^[0-9+().\-\s xX#]*$/.test(s) || s.replace(/\D/g, "").length < 7) return PHONE_INVALID;
  return null;
}
