-- Apply once after reviewing existing columns; preserves existing employee rows.
ALTER TABLE org_employee
    ADD COLUMN phone VARCHAR(32) NULL,
    ADD COLUMN email VARCHAR(254) NULL;
