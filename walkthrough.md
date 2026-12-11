# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Minor Booking Bypass & Unlogged Parent Consent | `src/server/routes/publicRoutes.ts` | 4564 | Guests could omit `is_minor`, and `Parent/Guardian` minor bookings could bypass minor guardian consent logging or omit explicit boolean minor status. | High | Fixed | Required explicit `is_minor` boolean when booking outside a minor profile, blocked minor accounts from submitting `Parent/Guardian` or `is_minor: false`, and recorded `counselling_minor_guardian_consent` whenever `isMinor` is true regardless of client role. |
| Post-Registration Minor Status Tampering | `src/server/routes/publicRoutes.ts` | 5284 | Client profile updates needed strict blocking so an under-18 user could not send `age_bracket`, `is_minor`, or `guardian_*` fields to self-reclassify as an adult. | High | Fixed | Rejected any `PUT /api/public/student/profile` request containing `age_bracket`, `is_minor`, or `guardian_*` fields with HTTP `403`. |
| Unaudited Guardian Verification & Withdrawal Side-Effects | `src/server/routes/counsellorRoutes.ts` | 335 | Confirming minor bookings accepted a bare boolean `guardian_verified` without recording a structured verification method, and withdrawing `minor_guardian_consent` was not wired to pause active minor sessions. | High | Fixed | Enforced an allowlisted `guardian_verification_method` + optional notes with `GUARDIAN_VERIFIED` / `GUARDIAN_VERIFICATION_CLEARED` history logging, and enabled `minor_guardian_consent` withdrawal (`granted: false` only) in `src/server/routes/authRoutes.ts` (line 1222) which resets active minor bookings to `Pending` with `guardian_verified = 0`. |
| Unauthenticated Privacy Request Spoofing | `src/server/routes/publicRoutes.ts` | 5496 | Signed-in accounts could supply another person's email, duplicate open requests were allowed, and unauthenticated `Consent Withdrawal` submissions could write to `privacy_consents` and be completed without identity verification. | High | Fixed | Locked signed-in requests to the session email (`403` on mismatch), blocked duplicate open requests (`409`), stopped unauthenticated `Consent Withdrawal` writes to `privacy_consents`, and required `identity_verified: true` plus `>=10`-character notes in `src/server/routes/adminRoutes.ts` (line 6848) before marking unverified requests `Completed`. |
| Cookie-Authenticated Cross-Site Request Forgery | `src/server/security.ts` | 802 | Pure cookie-authenticated mutations lacking both `Origin`/`Referer` and a custom header could be processed if no origin header was attached by the client. | Medium | Fixed | Required cookie-authenticated state-changing requests (without Bearer auth) to provide either an allowed `Origin`/`Referer` or the custom `X-Requested-With` header sent by `apiFetch`/`authFetch`, returning `403` otherwise. |
| Private Uploaded Document Exposure | `server.ts` | 289 | Any file placed in `/uploads` could be fetched directly without checking whether it belonged to a public asset category or a restricted school document. | High | Fixed | Enforced authentication and school-scoped authorization on `/uploads` for non-public document categories, plus added `GET /api/admin/uploads/:id/file` in `src/server/routes/adminRoutes.ts` (line 4373) with `Cache-Control: private, no-store` and strict headers. |
| Unthrottled Privacy Endpoints & Short Reference Codes | `src/server/routes/publicRoutes.ts` | 5477 | Privacy request and data-export endpoints needed tighter dedicated rate limiting and higher-entropy reference codes. | Low | Fixed | Applied `privacyLimiter` (10 requests per 15 minutes) to `/api/public/privacy-requests` and `/api/auth/export-data`, and increased random entropy (`crypto.randomBytes(4)`) for booking, ticket, and privacy reference codes. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Server Secrets & Fail-Closed Admin Bootstrap | `src/server/security.ts` | `BOOTSTRAP_ADMIN_TOKEN`, `MFA_ENCRYPTION_KEY`, and `SESSION_SECRET` remain server-only; admin bootstrap and MFA setup fail closed (`503`) if server secrets are absent. |
| Parameterized Database Queries | `src/server/db.ts` | All SQLite queries use `better-sqlite3` prepared statements with bound parameters, and migration `v28` tracks safeguarding/verification columns cleanly. |
| Teacher School Isolation | `src/server/routes/adminRoutes.ts` | Teachers without an assigned school fail closed (`403`) and assigned teachers are restricted to their own `preferred_school_id` / `school_id` across candidates, CSV exports, and private uploads. |
| Confidential Session & Safeguarding Notes | `src/server/routes/counsellorRoutes.ts` | `private_notes` and `safeguarding_notes` are omitted from public booking lookup, student state, admin oversight endpoints, and Act 843 data exports. |
| Static Workspace & Backup Protection | `server.ts` | Express middleware blocks access to `/data`, `/.env`, `/.git`, `/backups`, and server source files (including encoded and traversal variants) before Vite or static handlers. |

## PoC Verification

### 1. Minor Account Bypassing Guardian Consent via Adult Role or Profile Self-Edit

#### Summary
| Field | Value |
|---|---|
| Issue Type | Minor Safeguarding & Role Bypass |
| Impact | High |
| Affected File | `src/server/routes/publicRoutes.ts:4564`, `src/server/routes/publicRoutes.ts:5284` |
| Test Scenario | Under-18 student account sends `POST /api/public/bookings` with `client_role: "Parent/Guardian"` (or `PUT /api/public/student/profile` with `age_bracket: "18_plus", is_minor: false`). |

#### How It Was Fixed
Server-side profile checks force under-18 accounts into the minor safeguarding workflow and reject contradictory roles or post-registration age/guardian field edits.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request reaches `POST /api/public/bookings` or `PUT /api/public/student/profile` with an authenticated minor session token. | Handler inspects authenticated user and `student_profiles`. |
| 2 | `publicRoutes.ts:4564` detects `profileMinor && (clientRole === 'Parent/Guardian' \|\| b.is_minor === false)`; `publicRoutes.ts:5289` detects forbidden `age_bracket`/`is_minor`/`guardian_*` keys. | Validation guard triggered. |
| 3 | Handler immediately returns HTTP `400` (booking spoof) or HTTP `403` (profile edit) without mutating database state. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Under-18 accounts cannot self-reclassify as adults or submit unverified adult counselling bookings.

---

### 2. Unauthenticated Privacy Consent Withdrawal & Completion Without Identity Verification

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthenticated Data Subject Rights Spoofing |
| Impact | High |
| Affected File | `src/server/routes/publicRoutes.ts:5496`, `src/server/routes/adminRoutes.ts:6848` |
| Test Scenario | Unauthenticated caller submits `POST /api/public/privacy-requests` with `request_type: "Consent Withdrawal"`, followed by an admin attempting `PATCH /api/admin/privacy/requests/:id` with `status: "Completed"` and no `identity_verified: true`. |

#### How It Was Fixed
Unauthenticated privacy requests are flagged `identity_verified = 0`, cannot write immediately to `privacy_consents`, and cannot be marked `Completed` until an administrator verifies identity out-of-band with documented notes (`>= 10` characters).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `Consent Withdrawal` reaches `publicRoutes.ts:5538`. | `identityVerified` set to `0`; `privacy_consents` insert at line `5572` is skipped. |
| 2 | Admin `PATCH /api/admin/privacy/requests/:id` reaches `adminRoutes.ts:6848` without `identity_verified: true`. | Validation check fails and returns HTTP `400`. |
| 3 | Once admin supplies `identity_verified: true` and `>= 10`-char `resolution_notes`, line `6891` logs `PRIVACY_REQUEST_IDENTITY_VERIFIED` and records the withdrawal in `privacy_consents`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Third parties cannot forge consent withdrawals or close unverified privacy requests without documented out-of-band verification.

---

### 3. Cookie-Authenticated Cross-Site Mutation Without Origin or Custom Header

#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Site Request Forgery (CSRF) on Cookie Session |
| Impact | Medium |
| Affected File | `src/server/security.ts:802` |
| Test Scenario | Browser sends `PUT /api/auth/consents` authenticated solely with `Cookie: shs_session=...` and omitting `Origin`, `Referer`, and `X-Requested-With`. |

#### How It Was Fixed
`createCsrfOriginMiddleware` rejects pure cookie-authenticated state-changing requests unless they carry a verified allowed `Origin`/`Referer` or the custom `X-Requested-With` header.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `createCsrfOriginMiddleware` at `src/server/security.ts:751`. | Detects `shs_session` cookie without `Authorization: Bearer`. |
| 2 | Evaluates `Origin`/`Referer` allowlist and `x-requested-with` at line `802`. | Neither is present or allowed. |
| 3 | Middleware rejects the mutation with HTTP `403`; identical request with `X-Requested-With: EduTrustApp` succeeds (`200`). | **Handled Safely** |

#### Conclusion
**Fix Verified** - Cross-site cookie mutations lacking allowed origin or custom header metadata are blocked with HTTP `403`.

---

### 4. Unauthenticated or Cross-School Access to Private Uploaded Documents

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing File Access Control / Horizontal School Boundary Bypass |
| Impact | High |
| Affected File | `server.ts:289`, `src/server/routes/adminRoutes.ts:4373` |
| Test Scenario | Unauthenticated user and Teacher B (School B) request a `General Document` uploaded by Teacher A (School A) via both `/uploads/:stored_name` and `/api/admin/uploads/:id/file`. |

#### How It Was Fixed
Both `/uploads` middleware and `/api/admin/uploads/:id/file` verify uploaded document category and user school scope before serving files, leaving only designated public asset categories publicly reachable.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request for private `General Document` hits `/uploads` (`server.ts:289`) or `/api/admin/uploads/:id/file` (`adminRoutes.ts:4373`). | Looks up `category` and `school_id` in `uploaded_documents`. |
| 2 | Unauthenticated request fails session check (`401`); Teacher B fails `doc.school_id !== req.user.assigned_school_id` (`403`). | Cross-school / anonymous download blocked. |
| 3 | Teacher A (same school) and Administrator receive the file (`200`) with `Cache-Control: private, no-store`; `Institution Logo` remains public (`200`). | **Handled Safely** |

#### Conclusion
**Fix Verified** - Private school documents are protected across both static and API download paths while public institution assets continue serving normally.

---

### 5. Phase 3 Operational Readiness: Payment Webhook Lifecycle, E2E Suite & Build-Tool Dependency Remediation

- **Payment Webhook Lifecycle (`src/server/db.ts` v29, `server.ts`, `src/server/routes/adminRoutes.ts`)**: Verified signature-enforced Paystack/Flutterwave webhook state transitions (`Pending` → `Verified` / `Failed` / `Cancelled` / `Refunded`), duplicate replay idempotency, automatic sandbox/test flagging (`domain === 'test'` and test keys), and exclusion of test and refunded transactions from genuine revenue KPIs and CSV exports.
- **CLI Super Admin Provisioning (`src/server/cli/createAdmin.ts`)**: Replaced per-prompt `readline` instances with a shared buffered non-TTY line reader so automated/piped first-time provisioning completes cleanly while failing closed once an administrator exists.
- **Dependency Advisory Remediation (`package.json`)**: Scoped package overrides (`@capacitor/cli` → `tar@^8.1.7`, `workbox-build` → `glob@^14.0.7`) eliminated all 26 build-tool advisories (`21 high, 5 moderate` → `0 vulnerabilities` across 670 packages in `bun audit`) while preserving Capacitor `8.6.3` (`gh.com.edutrust.app`) and passing `npm run build` and `npx cap sync`.

