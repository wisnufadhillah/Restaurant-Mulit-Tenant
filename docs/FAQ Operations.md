# FAQ operations

## Runtime and deployment boundary

FAQ search is served by the NestJS API at `GET /api/v1/internal/tenants/{slug}/knowledge`; the API verifies the Agno service token, signed chat context, active chat session, and tenant slug before querying. The runtime source is `agno-v2`, the only executable Agno gateway in this checkout; the API development launcher and `/turn` contract target it. The PRD now records the same runtime. Production API-to-assistant calls require `ASSISTANT_ORIGIN` to be a configured HTTPS origin and `ASSISTANT_GATEWAY_TOKEN`; keep the assistant on private service networking and allow ingress only from the API. Local development may use loopback HTTP.

Customer chat tenant selection comes from the public restaurant slug supplied by the restaurant page. The API checks that the tenant is active and binds the issued session to that tenant in the database. The browser uses an HttpOnly cookie scoped by restaurant slug; changing the slug only selects that slug's cookie, while every API operation derives tenant scope from the stored session token. A slug is a public routing key, never proof of access to a different session or private record. The generic demo website still explicitly passes `demo-padang`; tenant-specific chat entry is `/r/{tenantSlug}/chat`.

Retrieval uses a PostgreSQL GIN full-text index on FAQ chunk text, scopes the active published revision and tenant in SQL, and returns up to three excerpts. Candidates must match at least two content terms (one for a one-term question) and exceed rank `0.1`. Re-run the local golden set after changing retrieval rules; do not tune by weakening fallback cases to force a hit.

Production search always excludes documents marked `is_demo`, even if `KNOWLEDGE_INCLUDE_DEMO=true`. Set `NODE_ENV=production`; use `KNOWLEDGE_INCLUDE_DEMO=false` in production configuration. Synthetic content is excluded by default in every environment; enable `KNOWLEDGE_INCLUDE_DEMO=true` only for an explicitly local demo. Never copy `faq/documents.json` or `owner-demo-*` approval data into production. No real restaurant facts or owner approval are present in this repository. Before customer rollout, the restaurant owner must enter and verify its own facts and approve each exact revision through the authenticated owner workflow below; keep the FAQ unpublished until then. If a fact cannot be confirmed, omit it and let chat use the safe fallback.

## Owner workflow

Use the tenant's existing owner login and open **FAQ chatbot** from the Owner Dashboard. Staff roles cannot open the section or pass API authorization. Follow [FAQ Owner Onboarding](FAQ%20Owner%20Onboarding.md) to enter facts, inspect revision text, record an approval note, publish, roll back, or unpublish. The dashboard uses same-origin BFF routes; it never sends a staff token to the browser JavaScript or trusts a tenant ID supplied by the form.

The owner API also supports paginated `GET /api/v1/staff/tenants/{slug}/knowledge/documents?page=1` and owner-scoped `GET /api/v1/staff/tenants/{slug}/knowledge/documents/{documentId}` for revision history. All reads are uncached. All writes require the staff session cookie, configured exact `STAFF_ORIGIN`, same-origin JSON, and owner role. Tenant scope is derived from that authenticated session; a slug for another tenant returns unauthorized. Content limits are 1–100 chunks, 200 characters for title, and 2,000 characters per chunk. Categories: `account`, `delivery`, `facilities`, `location`, `menu`, `payment`, `policy`.

1. Create a document or immutable next revision:

```http
POST /api/v1/staff/tenants/{slug}/knowledge/documents
Content-Type: application/json

{"documentId":null,"category":"facilities","title":"Parkir","chunks":[{"position":0,"text":"Fakta yang sudah diverifikasi pemilik restoran."}]}
```

For a new revision, send the existing UUID in `documentId`; its category must stay the same. The current active revision remains available while the new revision is a draft.

2. Approve the exact content hash as owner. Provide a human-review reference, not a demo placeholder:

```http
POST /api/v1/staff/tenants/{slug}/knowledge/documents/{documentId}/revisions/{revision}/approve
Content-Type: application/json

{"reference":"Owner review 2026-12-25"}
```

3. Publish the approved revision:

```http
POST /api/v1/staff/tenants/{slug}/knowledge/documents/{documentId}/revisions/{revision}/publish
Content-Type: application/json

{}
```

The active pointer changes transactionally. `rollback` uses the same route suffix with `/rollback` and only accepts a revision whose stored approval still matches its content. `DELETE /api/v1/staff/tenants/{slug}/knowledge/documents/{documentId}` unpublishes the document. Draft, approval, publish, rollback, and unpublish actions are recorded in tenant-scoped operational audit.

## Environment and release checks

Configure database URL, staff origin, internal service token/context secret, HTTPS assistant origin/gateway token, and API host through the deployment secret manager. Do not put credentials in source control or browser variables. `ASSISTANT_ORIGIN` must be the service's exact HTTPS origin with no path, query, or fragment. Configure network policy so only the API can reach the assistant; TLS plus the service token are both required. The API rejects HTTP assistant origins in production.

For the supplied Docker staging topology, provide an assistant certificate with SAN `assistant`, its private key, and the issuing CA as mounted secret files. The API trusts that CA and calls `https://assistant:8443`; the assistant no longer shares the API network namespace. Payment is disabled by default in staging. Review [the staging runbook](../infra/staging/README.md) before creating the operator's private secret files.

Before release, apply reviewed Prisma migrations with a least-privilege application role, build API and assistant artifacts, run API unit and PostgreSQL integration suites, then validate two real test tenants: published content is visible only to its tenant; drafts, unapproved revisions, and demo documents are absent; switching the active revision and rollback are reflected in chat; unknown questions return the documented fallback. Run production smoke tests only against a non-production deployment with owner-approved real content. This repository's bundled corpus is synthetic demo data and is not a production FAQ corpus.

## Troubleshooting

- Empty knowledge result: verify tenant is active, document is not demo, `active_revision` points to a published revision, and chunks match that revision.
- Publish conflict: create a new revision after editing; approve that exact revision and retry. Approved content is immutable.
- HTTP 401/403 on owner routes: log in to the same tenant as owner and send the configured Origin; staff role cannot approve or publish.
- HTTP 503 from chat: check API/database/assistant reachability and service credentials without printing secret values. In production, check the HTTPS assistant origin and private network policy.
- Fallback on a known topic: check tenant, published revision, chunk wording, and retrieval threshold; do not add guessed facts to hide a retrieval miss.
