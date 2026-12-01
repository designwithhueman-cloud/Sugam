# Release notes

## 1 December 2026
- Secret-scan gate: on the ownership commit the scan flagged a made-up test value and a script committed anyway; the gate was then enforced (a commit happens only if the scan is clean), the value is now generated at run time (`fa01498`), and history was not rewritten.
