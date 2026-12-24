const digits = (s: string) => s.replace(/\D/g, '').length;

/**
 * Masks emails, phone numbers and policy, claim or identity numbers before any text goes to Claude.
 * shortcut: names and addresses are not caught, add a name model if letters are ever sent unseen.
 */
export const redact = (text: string): string =>
  text
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
    // Identifiers that mix letters and digits, such as HG/2023/0045812 or a PAN.
    .replace(/(?<![\w/-])(?:[A-Z0-9]+[/-])*[A-Z0-9]+(?![\w/-])/gi, (m) =>
      /[a-z]/i.test(m) && !/^(?:rs|inr|usd)\d/i.test(m) && (digits(m) >= 5 || /^[A-Z]{5}\d{4}[A-Z]$/i.test(m)) ? '[number]' : m)
    // Phone, account and Aadhaar numbers. Dates and amounts have fewer digits or use commas.
    .replace(/\+?(?:\d{1,3}[ -])?\d{3,}(?:[ -]\d{3,})*/g, (m) => (digits(m) >= 9 ? '[number]' : m));
