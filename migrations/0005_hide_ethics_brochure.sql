-- Retire legacy Ethics brochure card (replaced by Code of Conduct booklet + PDF policy links + Helpdesk).
UPDATE Section
SET visible = 0
WHERE id = 'sec-ethics-brochure';
