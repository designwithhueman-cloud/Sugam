# Release notes

## 1 December 2026
- Secret-scan gate: on the ownership commit the scan flagged a made-up test value and a script committed anyway; the gate was then enforced (a commit happens only if the scan is clean), the value is now generated at run time (`fa01498`), and history was not rewritten.
- Replay guard: the Step 1 probe page found that a request fired at page load could reach a server while a guarded browser was closing (journey finding, and possibly any run that closed right after a load). Fixed in `scanner/network-guard.ts`: a guarded browser waits for refusals in flight and goes offline before closing. The worker was stopped from finding it until the fix.
