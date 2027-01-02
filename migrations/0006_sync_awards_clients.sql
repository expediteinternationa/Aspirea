-- Synchronize Clients, Awards & Recognition page (`sec-awards-clients`) with Home Our Clients logos (`sec-home-clients`).
INSERT OR IGNORE INTO ContentVersion (id, sectionId, number, content, state, authorId, createdAt)
VALUES (
  'cv-awards-clients-v2',
  'sec-awards-clients',
  COALESCE((SELECT MAX(number) + 1 FROM ContentVersion WHERE sectionId = 'sec-awards-clients'), 2),
  '{"clients":[{"name":"Tata Steel","logoUrl":"/logos/clients/tata-steel.svg","websiteUrl":null},{"name":"Metalsa","logoUrl":"/logos/clients/metalsa.svg","websiteUrl":null},{"name":"Sika","logoUrl":"/logos/clients/sika.svg","websiteUrl":null},{"name":"Jaguar Land Rover","logoUrl":"/logos/clients/jaguar-land-rover.svg","websiteUrl":null},{"name":"Aditya Birla Group","logoUrl":"/logos/clients/aditya-birla.svg","websiteUrl":null},{"name":"Wipro","logoUrl":"/logos/clients/wipro.svg","websiteUrl":null},{"name":"Infosys","logoUrl":"/logos/clients/infosys.svg","websiteUrl":null}]}',
  'PUBLISHED',
  'user-system',
  CURRENT_TIMESTAMP
);

UPDATE LiveSection
SET versionId = 'cv-awards-clients-v2', updatedAt = CURRENT_TIMESTAMP
WHERE sectionId = 'sec-awards-clients';
