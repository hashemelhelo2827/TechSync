-- 004_technicians.sql
-- Technician subtype and its two multivalued attributes (report §3.12 rows 4,
-- 6, 7; §5 items 6, 11, 12; §7.3; §7.4; D-031).
--
-- `company_id` is the company the technician works for and `pending_company_id`
-- is the company they named at sign-up while it decides (D-031). Both are
-- nullable: null `company_id` means freelance, and the application reads
-- freelance as exactly that (report §5 item 6). Neither is set by the technician
-- alone: accepting a request is the company's action (Company functionality C2).

CREATE TABLE technicians (
    user_id              bigint NOT NULL,
    years_of_experience  integer NOT NULL DEFAULT 0,
    is_active            boolean NOT NULL DEFAULT true,
    company_id           bigint,
    pending_company_id   bigint,
    rating_cache         numeric(3, 2),

    CONSTRAINT pk_technicians PRIMARY KEY (user_id),

    CONSTRAINT fk_technicians_user FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    -- A company that disappears leaves its technicians freelance, which the
    -- model already allows (report §7.3). The same holds for a pending request.
    CONSTRAINT fk_technicians_company FOREIGN KEY (company_id) REFERENCES companies (user_id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_technicians_pending_company FOREIGN KEY (pending_company_id) REFERENCES companies (user_id)
        ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE technician_skills (
    technician_id bigint NOT NULL,
    skill         text   NOT NULL,

    CONSTRAINT pk_technician_skills PRIMARY KEY (technician_id, skill),

    CONSTRAINT fk_technician_skills_technician FOREIGN KEY (technician_id) REFERENCES technicians (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE technician_qualifications (
    technician_id bigint NOT NULL,
    qualification text NOT NULL,

    CONSTRAINT pk_technician_qualifications PRIMARY KEY (technician_id, qualification),

    CONSTRAINT fk_technician_qualifications_technician FOREIGN KEY (technician_id) REFERENCES technicians (user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

-- report §7.4: near-spelling skill search, so `skell` still finds
-- `skill (electrical)`.
CREATE INDEX idx_technician_skills_skill_trgm
    ON technician_skills USING gin (skill gin_trgm_ops);
