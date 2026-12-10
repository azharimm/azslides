# AzSlides parity baseline (P0)

Generated from `parity-out/report.json` (2026-12-10T06:33:47.140Z) by `scripts/parity-diff.py`.
Score = % pixels differing from design shot by more than 24/255 per channel (lower = closer).
Intentional deviations (PPTX-only copy, real data) still count — see docs/DEV_PLAN_PARITY.md §8.

Captured & compared: 89 · median diff 15.6% · mean 22.7% · best 5.6% · worst 60.6%

## Worst first

| Diff % | Shot                         | Note                                 |
| -----: | ---------------------------- | ------------------------------------ |
|   60.6 | templates-full-1440-dark     | resized (1440, 2435) -> (1440, 1476) |
|   57.7 | auth-created-390             | resized (844, 1938) -> (780, 2084)   |
|   57.6 | pr-lesson-1440               |                                      |
|   56.8 | ed-export-done-390           | resized (780, 6076) -> (780, 2764)   |
|   55.9 | ed-overflow-390              | resized (780, 6076) -> (780, 3754)   |
|   54.7 | auth-cancelled-390           | resized (844, 1938) -> (780, 2210)   |
|   54.1 | templates-1440-dark          |                                      |
|   53.4 | auth-390                     | resized (844, 1938) -> (780, 2214)   |
|   47.7 | ed-390                       | resized (780, 6076) -> (780, 2764)   |
|   47.6 | templates-1440               |                                      |
|   45.1 | templates-full-1440          | resized (1440, 2435) -> (1440, 1476) |
|   42.3 | templates-390                | resized (844, 5722) -> (780, 5522)   |
|   40.9 | ed-export-1440               |                                      |
|   37.9 | dash-1440-dark               |                                      |
|   35.1 | landing-390-dark             | resized (844, 9788) -> (842, 20776)  |
|   34.7 | dash-empty-390               | resized (780, 3084) -> (780, 2342)   |
|   34.3 | ed-export-progress-1440      |                                      |
|   33.9 | dash-paused-1440             |                                      |
|   33.4 | ed-ai-locked-1440            |                                      |
|   32.0 | ed-export-done-1440          |                                      |
|   31.7 | ed-overflow-1440             |                                      |
|   31.1 | landing-390                  | resized (844, 9788) -> (842, 20776)  |
|   30.5 | dash-limit-1440              |                                      |
|   29.9 | dash-390                     | resized (780, 6614) -> (780, 5908)   |
|   29.8 | ed-code-1440                 |                                      |
|   29.6 | ed-save-failed-1440          |                                      |
|   29.6 | dash-empty-1440-dark         |                                      |
|   29.0 | ed-1440-id                   |                                      |
|   28.9 | ed-1440                      |                                      |
|   28.9 | dash-delete-1440-dark        |                                      |
|   27.4 | dash-delete-1440             |                                      |
|   27.4 | dash-empty-1440              |                                      |
|   26.2 | dash-dup-1440                |                                      |
|   26.1 | ed-overflow-1440-dark        |                                      |
|   25.8 | dash-failed-1440             |                                      |
|   24.6 | dash-1440-id                 |                                      |
|   24.4 | landing-full-1440-dark       | resized (1440, 2550) -> (1440, 6577) |
|   24.3 | dash-1440                    |                                      |
|   24.2 | dash-rename-1440             |                                      |
|   19.5 | st-data-390                  | resized (780, 1850) -> (780, 2456)   |
|   19.3 | landing-full-1440            | resized (1440, 2550) -> (1440, 6577) |
|   17.2 | new-input-390                | resized (780, 5624) -> (780, 5458)   |
|   16.6 | ed-1440-dark                 |                                      |
|   15.9 | pr-presenter-1440            |                                      |
|   15.6 | onb-1-390                    | resized (780, 1688) -> (780, 1690)   |
|   15.3 | landing-outline-1440         |                                      |
|   15.2 | new-outline-1440-dark        |                                      |
|   15.1 | new-input-paused-1440        |                                      |
|   14.9 | new-input-over-1440          |                                      |
|   14.6 | ed-export-done-1440-dark     |                                      |
|   14.5 | st-provider-390              | resized (780, 2278) -> (780, 4364)   |
|   14.2 | st-provider-compat-390       | resized (780, 2450) -> (780, 4820)   |
|   13.8 | new-outline-resume-1440      |                                      |
|   13.7 | landing-1440                 |                                      |
|   13.5 | new-input-used-1440          |                                      |
|   13.2 | new-input-1440-dark          |                                      |
|   13.2 | new-outline-390              | resized (780, 4532) -> (780, 4684)   |
|   13.1 | landing-1440-id              |                                      |
|   13.1 | new-input-1440-id            |                                      |
|   13.0 | st-provider-1440-dark        |                                      |
|   12.5 | new-input-deckid-1440        |                                      |
|   12.5 | new-input-1440               |                                      |
|   12.1 | onb-3-1440-dark              |                                      |
|   11.8 | st-provider-compat-1440-dark |                                      |
|   11.6 | landing-1440-dark            |                                      |
|   11.4 | new-outline-1440             |                                      |
|   11.4 | pr-overview-1440             |                                      |
|   10.6 | st-data-1440                 |                                      |
|   10.5 | st-usage-390                 | resized (780, 1688) -> (780, 3278)   |
|   10.2 | st-provider-1440             |                                      |
|    9.3 | st-provider-compat-1440      |                                      |
|    9.0 | st-usage-1440-dark           |                                      |
|    9.0 | onb-2-1440                   |                                      |
|    9.0 | auth-cancelled-1440          |                                      |
|    8.7 | auth-created-1440            |                                      |
|    8.7 | auth-created-1440-dark       |                                      |
|    8.6 | auth-blocked-1440            |                                      |
|    8.5 | auth-error-1440-dark         |                                      |
|    8.4 | auth-error-1440              |                                      |
|    8.3 | pr-390                       |                                      |
|    7.6 | auth-1440-id                 |                                      |
|    7.6 | pr-1440                      |                                      |
|    7.5 | auth-1440-dark               |                                      |
|    7.4 | st-account-1440              |                                      |
|    7.2 | auth-1440                    |                                      |
|    7.1 | auth-redirecting-1440        |                                      |
|    6.5 | st-usage-1440                |                                      |
|    6.1 | onb-3-1440                   |                                      |
|    5.6 | onb-1-1440                   |                                      |

## Blocked (24) — state not reachable in local dev env

| Shot                        | Reason                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| new-input-key-1440          | needs an active BYOK key (no valid provider key in dev env)                                       |
| new-outline-gen-1440        | transient AI job state; needs a valid AI provider key to run outline generation                   |
| new-gen-1440                | transient AI job state; needs a valid AI provider key to run slide generation                     |
| new-gen-1440-dark           | transient AI job state; needs a valid AI provider key to run slide generation                     |
| new-gen-390                 | transient AI job state; needs a valid AI provider key to run slide generation                     |
| new-gen-preview-1440        | transient AI job state; needs a valid AI provider key to run slide generation                     |
| new-fail-1440               | generation did not reach the fail state within 20s (no AI key / no queue worker in local dev)     |
| new-fail-1440-dark          | generation did not reach the fail state within 20s (no AI key / no queue worker in local dev)     |
| new-done-1440               | post-generation done screen requires a completed AI generation (no valid provider key in dev env) |
| ed-ai-working-1440          | needs active BYOK key + running revise job (no valid provider key in dev env)                     |
| ed-ai-compare-1440          | needs a completed BYOK revise job (no valid provider key in dev env)                              |
| ed-ai-compare-1440-dark     | needs a completed BYOK revise job (no valid provider key in dev env)                              |
| ed-export-error-1440        | PPTX generation runs client-side; no network failure path to force an error state in dev harness  |
| st-provider-testing-1440    | needs a BYOK key test in flight (no valid provider key in dev env)                                |
| st-provider-ready-1440      | needs an active BYOK key validated by a real provider (no valid provider key in dev env)          |
| st-provider-ready-1440-dark | needs an active BYOK key validated by a real provider (no valid provider key in dev env)          |
| st-provider-ready-390       | needs an active BYOK key validated by a real provider (no valid provider key in dev env)          |
| st-err-rejected-1440        | needs a BYOK key test against a real provider (no valid provider key in dev env)                  |
| st-err-billing-1440         | needs a BYOK key test against a real provider (no valid provider key in dev env)                  |
| st-err-model-1440           | needs a BYOK key test against a real provider (no valid provider key in dev env)                  |
| st-err-rate-1440            | needs a BYOK key test against a real provider (no valid provider key in dev env)                  |
| st-err-timeout-1440         | needs a BYOK key test against a real provider (no valid provider key in dev env)                  |
| st-expired-1440             | needs an expired BYOK session state (no valid provider key in dev env)                            |
| st-forget-1440              | forget-key modal requires an active BYOK key (none in dev env)                                    |
