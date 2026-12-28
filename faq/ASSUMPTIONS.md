# Assumptions for demo FAQ publication

- The project has no `schema.sql`; Prisma plus checked-in SQL migrations are the canonical database schema. FAQ metadata is added through a forward-only Prisma migration.
- `demo-padang` is the local demo tenant. The importer resolves that slug to its database tenant UUID; the JSON keeps the slug so it cannot be mistaken for a production UUID.
- All restaurant facts in `documents.json` are synthetic, refer only to this demo tenant, and are marked `isDemo: true`.
- `owner-demo-1` and approval timestamps are synthetic demo approval metadata, not a real person's identity or proof of real-world policy approval.
- Hours and current menu availability remain API facts. FAQ text does not replace those live endpoints.
- The synthetic address is not a real destination. No real staff contact, certification, legal registration, or supplier verification is claimed.
- Publication is limited by an explicit local write flag and a strict database host, port, and name guard. No production database is a valid target.
- Lexical retrieval starts with a normalized overlap score of 0.30 plus the existing minimum two-token rule for broader queries; this threshold is a tunable code constant, not a database setting.
