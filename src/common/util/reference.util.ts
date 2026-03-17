export function generateReference(prefix: string): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `${prefix}-${timestamp}-${random}`;
  // e.g. FND-1721234567890-AB3XZ
  //      CVT-1721234567890-QR7YP  (for conversions later)
  //      TRD-1721234567890-MN2KL  (for trades later)
}
