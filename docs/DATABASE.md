# Database

D1 is the initial SQLite database. Wrangler applies numbered SQL files and records migration history. The Drizzle schema mirrors the migration. The foundation table contains one version marker, checked by readiness. Keep migration files immutable after release and add a new migration for every schema change.

Future tenant tables should use application-generated stable IDs and explicit foreign keys, with unique memberships and composite tenant-scoped indexes. Review SQLite typing, boolean and timestamp representation, D1 batch semantics and PostgreSQL transaction equivalents before adding business schemas. Test every migration on an empty database and against a representative upgraded database.
