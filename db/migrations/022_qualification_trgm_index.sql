-- 022_qualification_trgm_index.sql
-- Add GIN trigram index on technician_qualifications(qualification) alongside
-- technician_skills(skill) (report §7.4, §7.5; D-114).

CREATE INDEX idx_technician_qualifications_trgm
    ON technician_qualifications USING gin (qualification gin_trgm_ops);
