# To test later (noted 3 December 2026)

Pushed to `origin/dashboard-redesign` on 3 December without a clean full-suite run on the final code. Each of the 108 test runs has passed on it, but neither full run was uninterrupted (see `docs/project-summary.md` section 9). Do these before treating the branch as launch-ready:

1. **One clean full run on the final commit.** Mac awake and plugged in, nothing else running, `:3100` and the worker stopped so the docker test can use port 18080: `caffeinate -dims sh /tmp/full-suite.sh` (typecheck, build, worker image rebuild, `node scripts/test-all.mjs --reseed`). It must be 108 of 108. Watch `release-monitoring` (failed once with `worker_busy` under load) and rerun any test that was mid-run during a sleep.
2. **The manual walk-through** in `docs/project-summary.md` section 14 (anonymous scan, Free, leaked key, ownership proof, removed proof, journeys, wording).
3. **Kill switches:** prove `AUTO_SECURITY_ACTIVE=off` and `AUTO_SECURITY_OBSERVE=off` by hand (procedure in `docs/passive-checks.md`).
4. **A real proved site:** count the requests one scan makes with the ownership checks on, so cost and cap claims are honest (only the library read has been measured on a real site, about 80 requests).
5. **Journeys on real sites**, especially ones with a YouTube embed (the Waa call is still not allowed).
6. **Delete `.data/backups/pglite-before-0023-0024`** only after you are happy 0023 and 0024 ran cleanly on real data.

Not pushed: branch `code-checks` (UX-022), `rules-draft`, and the older worktrees.
