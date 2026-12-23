# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 5

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Transport & Browser Security Headers | `server.ts` | 538–565 | Server exposed `X-Powered-By: Express`, did not redirect plain `http` proxy traffic to `https`, and omitted `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Content-Security-Policy: upgrade-insecure-requests`. | High | Fixed | Disabled `x-powered-by`, added automatic `301` HTTPS redirect for `X-Forwarded-Proto: http` on non-local hosts, and set strict browser security headers (preserving AI Studio iframe preview and Firebase Auth popup login). |
| Untrusted Stored & Rendered URLs | `server.ts`, `src/utils/urlSafety.ts`, `src/components/DiscoverPage.tsx`, `src/components/SavedPage.tsx`, `src/components/VideoInspectorModal.tsx` | `server.ts:486, 1588, 1660`; `DiscoverPage.tsx:696, 851, 952, 1063`; `SavedPage.tsx:253`; `VideoInspectorModal.tsx:388, 407` | A/B thumbnail URLs, tracked channel URLs, and external links lacked strict protocol/allowlist enforcement before storage and rendering (`javascript:`, `http://`, or arbitrary external hosts could be saved or clicked). | High | Fixed | Added `sanitizeStoredImageUrl` and `sanitizeChannelInput` validation on backend routes, and added `sanitizeSafeImageUrl` + `sanitizeSafeExternalHref` client render guards allowing only verified `https:`, `mailto:`, local `/assets/`, or bounded base64 image URLs. |
| Third-Party CDN Banner Images | `src/components/ToolsPage.tsx`, `SettingsPage.tsx`, `BulkDownloaderPage.tsx`, `HistoryPage.tsx`, `ContactPage.tsx`, `DiscoverPage.tsx` | `ToolsPage.tsx:114`; `SettingsPage.tsx:70`; `BulkDownloaderPage.tsx:150`; `HistoryPage.tsx:36`; `ContactPage.tsx:16`; `DiscoverPage.tsx:70` | Six pages loaded decorative hero/backdrop images from unverified external CDN domains (`obrazum.com`, `flowshorts.app`, `quasa.io`, `seobotai.com`, `neweggimages.com`, `unsplash.com`). | Medium | Fixed | Replaced all external third-party banner and backdrop URLs with verified local workspace assets (`/assets/bgmi-air.webp` and `/src/assets/images/*`). |
| Missing Public Endpoint Rate Limiting | `server.ts` | 513–535, 574, 1912 | Public AI analysis (`POST /api/ai/analyze-image`) and contact form (`POST /api/contact`) routes had no per-IP request throttling, leaving AI quota and database writes open to automated flooding. | Medium | Fixed | Added in-memory per-IP rate limiting (`20/min` on `/api/ai/analyze-image`, `10/10min` on `/api/contact`) returning HTTP `429` when exceeded. |
| Browser Warning on Shared Links | `server.ts` + Deployment Link Usage | 542–565 | Opening or sharing non-HTTPS links triggers browser/Google "This site is not secure" warnings, and cached Safe Browsing verdicts require HTTPS + Search Console review. | High | Needs Follow-Up | Enforced automatic `http` → `https` redirect and HSTS in `server.ts`. Ensure users share the `https://` URL and check Google Search Console's Security Issues panel if Google cached an older warning on the preview URL. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts`, `src/lib/firebase-admin.ts` | Gemini API key (`GEMINI_API_KEY`) and Cloud SQL credentials are read strictly from server environment variables (`process.env`) and never sent to browser code. |
| Database Queries | `src/db/queries.ts` | Uses Drizzle ORM parameterized queries and user-ownership `WHERE` clauses (`eq(..., userId)`) on every read, update, and delete operation. |
| Access Control | `src/middleware/auth.ts`, `server.ts` | Protected user routes verify Firebase ID tokens via `requireAuth` and bind every mutation to the authenticated account (`req.authUser.uid`). |
| YouTube Fetch & Proxy Allowlists | `server.ts` | Outbound YouTube fetches and thumbnail downloads validate 11-character video IDs, `UC...` channel IDs, and strict allowlisted YouTube hosts (`i.ytimg.com`, `youtube.com`). |
| Dependency Audit | `package.json`, `bun.lock` | `bun audit` reported 0 runtime vulnerabilities and 1 moderate build-CLI advisory inside transitive dev tool `drizzle-kit > esbuild@0.18.20` (not bundled or executed at runtime; runtime bundler uses `esbuild@0.25.12`/`0.28.2`). |

---

## PoC Verification

### Unvalidated URL Injection in A/B Tests and Channel Watchlist

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Protocol / Arbitrary Host in Stored & Rendered Links |
| Impact | High |
| Affected File | `server.ts:486, 1588, 1660` & `src/components/DiscoverPage.tsx:696, 851` |
| Test Scenario | `POST /api/ab-tests` with `variantAUrl: "javascript:alert(1)"` or `"http://untrusted-host.example/img.png"`, and rendering untrusted `channelUrl` (`"javascript:alert(document.cookie)"`). |

#### How It Was Fixed
Added `sanitizeStoredImageUrl` on `server.ts` for A/B test payloads, `sanitizeChannelInput` fallback validation on `POST /api/channels`, and `sanitizeSafeImageUrl` + `sanitizeSafeExternalHref` on frontend image and anchor attributes.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated request hits `POST /api/ab-tests` (`server.ts:1641`) with `variantAUrl: "javascript:alert(1)"`. | Input enters handler |
| 2 | Reaches `sanitizeStoredImageUrl(rawVariantAUrl)` (`server.ts:1660`, defined at `server.ts:486`). Prefix checks (`/assets/`, `/api/thumbnail/download?`, `data:image/...;base64,...`) fail; `new URL(...)` sees protocol `javascript:` instead of `https:` with `i.ytimg.com`/`img.youtube.com`. | Returns `null` |
| 3 | Handler rejects the request at `server.ts:1663` with HTTP `400` and never inserts into PostgreSQL. | **Handled Safely** |
| 4 | Any legacy or client-side URL rendered in `DiscoverPage.tsx:696`, `SavedPage.tsx:253`, or `VideoInspectorModal.tsx:388` passes through `sanitizeSafeExternalHref`, which returns `'https://www.youtube.com'` for any non-`https:` / non-`mailto:` string. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither executable link schemes (`javascript:`, `data:text/html`) nor plain `http://` third-party image hosts can be persisted via A/B tests/channels or rendered into browser `href`/`src` attributes.

---

### Plain HTTP Downgrade & Missing Transport Security Headers

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing HTTPS Enforcement & Browser Hardening Headers |
| Impact | High |
| Affected File | `server.ts:538–565` |
| Test Scenario | `GET /` sent with `X-Forwarded-Proto: http` and public `Host` header, followed by `GET /` with `X-Forwarded-Proto: https`. |

#### How It Was Fixed
Added reverse-proxy aware HTTPS redirect middleware (`app.set('trust proxy', 1)`), removed `X-Powered-By`, and added `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Content-Security-Policy: upgrade-insecure-requests`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Plain HTTP proxy request arrives at global middleware (`server.ts:542`) with `X-Forwarded-Proto: http`. | Middleware inspects headers |
| 2 | `server.ts:549` verifies non-local host and `GET`/`HEAD` method, then responds with `301` redirect to `https://<host><originalUrl>`. | Redirected to HTTPS |
| 3 | Subsequent HTTPS request (`server.ts:554–562`) receives `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`, `Content-Security-Policy: upgrade-insecure-requests`, and `X-Content-Type-Options: nosniff` without `X-Powered-By`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Visitors arriving over `http://` on a hosted domain are automatically upgraded to `https://` with HSTS and strict browser security headers active.

---

### Unthrottled Public AI & Contact Endpoints

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Request Rate Limiting |
| Impact | Medium |
| Affected File | `server.ts:513–535, 574, 1912` |
| Test Scenario | Burst of >20 requests within 60 seconds to `POST /api/ai/analyze-image` or >10 requests within 10 minutes to `POST /api/contact`. |

#### How It Was Fixed
Attached reusable per-IP `createRateLimiter` middleware instances (`aiRateLimiter` and `contactRateLimiter`) directly before the Gemini AI and contact form handlers.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Repeated requests hit `POST /api/ai/analyze-image` (`server.ts:574`) or `POST /api/contact` (`server.ts:1912`). | Rate limiter inspects `req.ip` |
| 2 | When `existing.count >= maxRequests` within the active window (`server.ts:524`), Express immediately returns HTTP `429`. | Request stopped before DB/AI call |
| 3 | Valid requests stay unaffected while automated bursts are blocked. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Automated floods to unauthenticated AI and contact endpoints are throttled with HTTP `429`.
