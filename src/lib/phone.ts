// Accepts 0801 234 5678, 8012345678 or +234 801 234 5678. Returns +234XXXXXXXXXX or null.
export function normalizeNgPhone(input: string): string | null {
    const digits = input.replace(/\D/g, '');
    let national: string;
  
    if (digits.startsWith('234') && digits.length === 13) national = digits.slice(3);
    else if (digits.startsWith('0') && digits.length === 11) national = digits.slice(1);
    else if (digits.length === 10) national = digits;
    else return null;
  
    return /^[789][01]\d{8}$/.test(national) ? `+234${national}` : null;
  }