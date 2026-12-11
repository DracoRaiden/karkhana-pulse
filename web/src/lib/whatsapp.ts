/**
 * Unified WhatsApp Linkage Utilities for Karkhana Pulse.
 *
 * Uses universal `https://wa.me/` deep links so every One-Tap action works
 * immediately on WhatsApp Mobile, Desktop, and WhatsApp Web without requiring
 * Meta Business API approval.
 */

export function sanitizeWhatsAppDigits(phone?: string | null): string {
  if (!phone) return "";
  return phone.replace(/[^\d]/g, "");
}

export function buildWhatsAppUrl(message: string, phoneSynthetic?: string | null): string {
  const digits = sanitizeWhatsAppDigits(phoneSynthetic);
  const encoded = encodeURIComponent(message.trim());
  if (digits.length >= 10) {
    return `https://wa.me/${digits}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export function openWhatsAppLink(message: string, phoneSynthetic?: string | null): void {
  const url = buildWhatsAppUrl(message, phoneSynthetic);
  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export function buildSupplierPriceAlertMessage(params: {
  vendorName: string;
  itemName: string;
  previousPricePkr: number;
  newPricePkr: number;
  changePct: number;
  unit: string;
}): string {
  return (
    `Assalam-o-Alaikum ${params.vendorName},\n` +
    `We just scanned today's supplier bill on Karkhana Pulse.\n` +
    `• Item: ${params.itemName}\n` +
    `• Last Rate: PKR ${params.previousPricePkr.toLocaleString()}/${params.unit}\n` +
    `• Today's Billed Rate: PKR ${params.newPricePkr.toLocaleString()}/${params.unit} (+${params.changePct.toFixed(1)}%)\n` +
    `Please confirm if this rate increase was intentional or revise to our agreed rate. Shukriya!`
  );
}
