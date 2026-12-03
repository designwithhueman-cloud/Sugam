// Plain-language fixes for the passive library checks a scan runs (SEC-015, SEC-016, SEC-020). Text only: Avara never edits a site or touches a key. `fix` is for the person's AI builder;
// `yourself` is what only the owner can do. No fix ever contains a real key, a masked preview or an address from the scan.
export const PASSIVE_FIXES: Record<string, { fix: string; yourself: string }> = {
  'SEC-015': {
    fix: 'Remove every secret key from the frontend code and from any file the page publishes, source maps included. Keep secrets only on the server, using environment variables. Do not change anything else.',
    yourself: 'Replace (rotate) each exposed key in that provider’s dashboard, then look at the provider’s logs for use you did not make. The old keys are compromised, so removing them from the code is not enough.',
  },
  'SEC-016': {
    fix: 'Do not call a paid API from the browser. Move the call into a server function that reads the key from stored secrets and checks who is calling, then call that function from the page. Do not change anything else.',
    yourself: 'If a real key was sent, rotate it at the provider, redeploy, and confirm the new key no longer appears in the browser’s network requests.',
  },
  'SEC-020': {
    fix: 'Make the plain http:// address redirect to https:// with a permanent redirect, and renew or fix the certificate so browsers accept it. Do not change anything else.',
    yourself: 'Renew the certificate with your host or certificate provider. Only you can do this.',
  },
};
