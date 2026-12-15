-- 001_extensions.sql
-- The two extensions the schema needs (report §7.5). Both ship with PostgreSQL
-- 16; on a server where extensions are restricted, C09 (the slot-overlap
-- EXCLUDE) is the only rule lost.

CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- GIN trigram indexes, report §7.4
CREATE EXTENSION IF NOT EXISTS btree_gist; -- slot-overlap EXCLUDE, C09
