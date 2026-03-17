export const FX_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour in ms

// All pairs we support — always NGN as one side per requirements
export const SUPPORTED_PAIRS = [
  { base: 'NGN', quote: 'USD' },
  { base: 'NGN', quote: 'EUR' },
  { base: 'NGN', quote: 'GBP' },
  { base: 'USD', quote: 'NGN' },
  { base: 'EUR', quote: 'NGN' },
  { base: 'GBP', quote: 'NGN' },
] as const;

export const FX_API_ERRORS: Record<string, string> = {
  'unsupported-code': 'Currency code is not supported by the FX provider',
  'malformed-request': 'Malformed request sent to FX provider',
  'invalid-key': 'FX API key is invalid',
  'inactive-account': 'FX provider account is inactive',
  'quota-reached': 'FX API quota has been reached for today',
};
