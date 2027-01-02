-- Seed permission codes, website row, pages, sections, and initial published content.
-- Apply with: npx wrangler d1 execute aspirea-cms-db --local --config worker/wrangler.jsonc --file scripts/seed.sql
--            npx wrangler d1 execute aspirea-cms-db --remote --config worker/wrangler.jsonc --file scripts/seed.sql

INSERT OR IGNORE INTO "Permission" ("id", "code") VALUES
  ('perm-content-view', 'content.view'),
  ('perm-content-create', 'content.create'),
  ('perm-content-edit', 'content.edit'),
  ('perm-content-delete', 'content.delete'),
  ('perm-content-submit', 'content.submit'),
  ('perm-content-publish', 'content.publish'),
  ('perm-content-approve', 'content.approve'),
  ('perm-media-upload', 'media.upload'),
  ('perm-navigation-manage', 'navigation.manage'),
  ('perm-pages-manage', 'pages.manage'),
  ('perm-users-manage', 'users.manage'),
  ('perm-permissions-manage', 'permissions.manage'),
  ('perm-website-maintenance', 'website.maintenance'),
  ('perm-settings-manage', 'settings.manage'),
  ('perm-versions-rollback', 'versions.rollback'),
  ('perm-audit-view', 'audit.view'),
  ('perm-blog-view', 'blog.view'),
  ('perm-blog-create', 'blog.create'),
  ('perm-blog-edit', 'blog.edit'),
  ('perm-blog-draft', 'blog.draft'),
  ('perm-blog-delete', 'blog.delete'),
  ('perm-blog-submit', 'blog.submit'),
  ('perm-blog-approve', 'blog.approve'),
  ('perm-blog-publish', 'blog.publish'),
  ('perm-blog-categories', 'blog.categories'),
  ('perm-blog-media', 'blog.media'),
  ('perm-mod-dashboard', 'module.dashboard'),
  ('perm-mod-pages', 'module.pages'),
  ('perm-mod-section-editor', 'module.section_editor'),
  ('perm-mod-media', 'module.media'),
  ('perm-mod-blogs', 'module.blogs'),
  ('perm-mod-drafts', 'module.drafts'),
  ('perm-mod-activity', 'module.activity'),
  ('perm-mod-approvals', 'module.approvals'),
  ('perm-mod-logs', 'module.logs');

INSERT OR IGNORE INTO "Website" ("id", "name", "domain", "createdAt") VALUES
  ('site-aspirea', 'ASPIREA', 'aspirea.in', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "WebsiteSetting" ("websiteId", "maintenanceMode", "maintenanceMessage", "approvalRequired", "theme", "updatedAt") VALUES
  ('site-aspirea', 0, 'We are updating our website.', 1, '{}', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "AccountDisableSetting" ("websiteId", "defaultDisableDays", "updatedAt") VALUES
  ('site-aspirea', 5, CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "BlogCategory" ("id", "name", "slug", "description") VALUES
  ('cat-architecture', 'Architecture & Design', 'architecture-design', 'Design thinking, planning, and interiors.'),
  ('cat-construction', 'Construction & EPC', 'construction-epc', 'Engineering, procurement, and turnkey delivery.'),
  ('cat-sustainability', 'Sustainability', 'sustainability', 'ESG, green buildings, and circular site practices.'),
  ('cat-company', 'Company News', 'company-news', 'Updates and milestones from ASPIREA.');

INSERT OR IGNORE INTO "NavigationItem" ("id", "websiteId", "label", "href", "sortOrder", "visible") VALUES
  ('nav-home', 'site-aspirea', 'Home', '/', 1, 1),
  ('nav-projects', 'site-aspirea', 'Projects', '/projects', 2, 1),
  ('nav-news-room', 'site-aspirea', 'News Room', '/news-room', 3, 1),
  ('nav-careers', 'site-aspirea', 'Careers', '/careers', 4, 1),
  ('nav-vendor-partner', 'site-aspirea', 'Vendor Partner', '/vendor-partner', 5, 1),
  ('nav-contact', 'site-aspirea', 'Contact Us', '/contact', 6, 1);

-- ============================================================
-- System user for seeded CMS content
-- ============================================================
INSERT OR IGNORE INTO "User" ("id", "name", "email", "passwordHash", "active", "role", "createdAt", "updatedAt") VALUES
  ('user-system', 'ASPIREA System', 'system@aspirea.in', 'pbkdf2_sha256$100000$system$system', 1, 'ADMIN', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- ============================================================
-- Pages
-- ============================================================
INSERT OR IGNORE INTO "Page" ("id", "websiteId", "slug", "title", "visible", "seo") VALUES
  ('page-home', 'site-aspirea', 'home', 'Home', 1, '{}'),
  ('page-about-us', 'site-aspirea', 'corporate/about-us', 'About Us', 1, '{}'),
  ('page-ethics', 'site-aspirea', 'corporate/ethics', 'Ethics', 1, '{}'),
  ('page-sustainability', 'site-aspirea', 'corporate/sustainability', 'Sustainability', 1, '{}'),
  ('page-safety-performance', 'site-aspirea', 'corporate/safety-performance', 'Safety Performance', 1, '{}'),
  ('page-awards', 'site-aspirea', 'corporate/awards', 'Clients, Awards & Recognition', 1, '{}'),
  ('page-csr', 'site-aspirea', 'corporate/csr', 'CSR Activities', 1, '{}'),
  ('page-services', 'site-aspirea', 'services', 'Services', 1, '{}'),
  ('page-projects', 'site-aspirea', 'projects', 'Projects', 1, '{}'),
  ('page-contact', 'site-aspirea', 'contact', 'Contact', 1, '{}'),
  ('page-careers', 'site-aspirea', 'careers', 'Careers', 1, '{}'),
  ('page-news-room', 'site-aspirea', 'news-room', 'News Room', 1, '{}'),
  ('page-vendor-partner', 'site-aspirea', 'vendor-partner', 'Vendor Partner', 1, '{}');

-- ============================================================
-- Sections for Home page
-- ============================================================
INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-home-hero', 'page-home', 'hero', 'hero', 1, 1),
  ('sec-home-about', 'page-home', 'about', 'story', 2, 1),
  ('sec-home-sectors', 'page-home', 'sectors', 'values', 3, 1),
  ('sec-home-clients', 'page-home', 'clients', 'clients', 4, 1),
  ('sec-home-callout', 'page-home', 'callout', 'callout', 5, 1);

-- ============================================================
-- Sections for About Us page
-- ============================================================
INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-about-hero', 'page-about-us', 'hero', 'hero', 1, 1),
  ('sec-about-story', 'page-about-us', 'story', 'story', 2, 1),
  ('sec-about-journey', 'page-about-us', 'journey', 'journey', 3, 1),
  ('sec-about-mission', 'page-about-us', 'mission', 'mission', 4, 1),
  ('sec-about-vision', 'page-about-us', 'vision', 'vision', 5, 1),
  ('sec-about-values', 'page-about-us', 'values', 'values', 6, 1),
  ('sec-about-leaders', 'page-about-us', 'leaders', 'leaders', 7, 1),
  ('sec-about-callout', 'page-about-us', 'callout', 'callout', 8, 1);

-- ============================================================
-- Sections for Sustainability page
-- ============================================================
INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-sus-hero', 'page-sustainability', 'hero', 'hero', 1, 1),
  ('sec-sus-commitment', 'page-sustainability', 'commitment', 'story', 2, 1),
  ('sec-sus-esg', 'page-sustainability', 'esg', 'values', 3, 1),
  ('sec-sus-pillars', 'page-sustainability', 'pillars', 'values', 4, 1),
  ('sec-sus-activities', 'page-sustainability', 'activities', 'activities', 5, 1),
  ('sec-sus-callout', 'page-sustainability', 'callout', 'callout', 6, 1);

-- ============================================================
-- Sections for Safety Performance page
-- ============================================================
INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-safety-hero', 'page-safety-performance', 'hero', 'hero', 1, 1),
  ('sec-safety-dashboard', 'page-safety-performance', 'safety-dashboard', 'safety-dashboard', 2, 1),
  ('sec-safety-indicators', 'page-safety-performance', 'leading-lagging', 'leading-lagging', 3, 1),
  ('sec-safety-transparency', 'page-safety-performance', 'transparency', 'story', 4, 1),
  ('sec-safety-reports', 'page-safety-performance', 'safety-reports', 'safety-reports', 5, 1),
  ('sec-safety-callout', 'page-safety-performance', 'callout', 'callout', 6, 1);

-- ============================================================
-- Sections for Ethics page
-- ============================================================
INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-ethics-hero', 'page-ethics', 'hero', 'hero', 1, 1),
  ('sec-ethics-md', 'page-ethics', 'md-message', 'md-message', 2, 1),
  ('sec-ethics-conduct', 'page-ethics', 'code-of-conduct', 'code-of-conduct', 3, 1),
  ('sec-ethics-policies', 'page-ethics', 'core-policies', 'core-policies', 4, 1),
  ('sec-ethics-guidelines', 'page-ethics', 'operational-guidelines', 'operational-guidelines', 5, 1),
  ('sec-ethics-helpline', 'page-ethics', 'helpline', 'helpline', 6, 1),
  ('sec-ethics-callout', 'page-ethics', 'callout', 'callout', 7, 1);

-- ============================================================
-- Sections for Awards page
-- ============================================================
INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-awards-hero', 'page-awards', 'hero', 'hero', 1, 1),
  ('sec-awards-clients', 'page-awards', 'clients', 'clients', 2, 1),
  ('sec-awards-awards', 'page-awards', 'awards', 'awards', 3, 1),
  ('sec-awards-callout', 'page-awards', 'callout', 'callout', 4, 1);

-- ============================================================
-- Sections for CSR, Services, Projects, Contact, Careers, News Room, Vendor Partner
-- ============================================================
INSERT OR IGNORE INTO "Section" ("id", "pageId", "sectionKey", "sectionType", "sortOrder", "visible") VALUES
  ('sec-csr-hero', 'page-csr', 'hero', 'hero', 1, 1),
  ('sec-csr-focus', 'page-csr', 'focus', 'values', 2, 1),
  ('sec-csr-callout', 'page-csr', 'callout', 'callout', 3, 1),
  ('sec-services-hero', 'page-services', 'hero', 'hero', 1, 1),
  ('sec-services-callout', 'page-services', 'callout', 'callout', 2, 1),
  ('sec-projects-hero', 'page-projects', 'hero', 'hero', 1, 1),
  ('sec-projects-list', 'page-projects', 'projectList', 'projects', 2, 1),
  ('sec-projects-callout', 'page-projects', 'callout', 'callout', 3, 1),
  ('sec-contact-hero', 'page-contact', 'hero', 'hero', 1, 1),
  ('sec-careers-hero', 'page-careers', 'hero', 'hero', 1, 1),
  ('sec-careers-culture', 'page-careers', 'culture', 'values', 2, 1),
  ('sec-careers-callout', 'page-careers', 'callout', 'callout', 3, 1),
  ('sec-newsroom-hero', 'page-news-room', 'hero', 'hero', 1, 1),
  ('sec-newsroom-callout', 'page-news-room', 'callout', 'callout', 2, 1),
  ('sec-vendor-hero', 'page-vendor-partner', 'hero', 'hero', 1, 1),
  ('sec-vendor-benefits', 'page-vendor-partner', 'benefits', 'values', 2, 1),
  ('sec-vendor-callout', 'page-vendor-partner', 'callout', 'callout', 3, 1);

-- ============================================================
-- Published content versions + live sections for Home
-- ============================================================
INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  ('cv-home-hero', 'sec-home-hero', 1, '{"eyebrow":"Integrated design & construction","title":"Spaces that inspire.<br /><span>Structures that endure.</span>","body":"Integrated design, interiors, construction and EPC solutions that bring ideas to life — from concept to completion.","image":"/images/home-hero.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-home-about', 'sec-home-about', 1, '{"eyebrow":"About Aspirea","title":"Integrated expertise.<br />End-to-end delivery.","body":"Aspirea is an integrated design and construction company delivering considered spaces and dependable infrastructure. We combine creative design, technical expertise, disciplined execution and project management to deliver spaces that are functional, inspiring and built to last.","image":"/images/about-interior.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-home-sectors', 'sec-home-sectors', 1, '{"items":[{"icon":"residential","title":"Residential","body":"Villas · Bungalows\nHomes · Apartments"},{"icon":"corporate","title":"Corporate","body":"Offices · Workplaces\nCampus spaces"},{"icon":"commercial","title":"Commercial","body":"Retail · Hospitality\nMixed-use"},{"icon":"industrial","title":"Industrial","body":"Plants · Warehouses\nUtilities centres"},{"icon":"institutional","title":"Institutional","body":"Schools · Colleges\nTraining centres"}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-home-clients', 'sec-home-clients', 1, '{"clients":[{"name":"Tata Steel","logoUrl":"/logos/clients/tata-steel.svg","websiteUrl":null},{"name":"Metalsa","logoUrl":"/logos/clients/metalsa.svg","websiteUrl":null},{"name":"Sika","logoUrl":"/logos/clients/sika.svg","websiteUrl":null},{"name":"Jaguar Land Rover","logoUrl":"/logos/clients/jaguar-land-rover.svg","websiteUrl":null},{"name":"Aditya Birla Group","logoUrl":"/logos/clients/aditya-birla.svg","websiteUrl":null},{"name":"Wipro","logoUrl":"/logos/clients/wipro.svg","websiteUrl":null},{"name":"Infosys","logoUrl":"/logos/clients/infosys.svg","websiteUrl":null}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-home-callout', 'sec-home-callout', 1, '{"eyebrow":"Have a project in mind?","title":"Let’s create something<br />meaningful together.","body":"Whether you’re planning a new home, transforming a workspace or developing infrastructure, our team is ready to collaborate with you.","actionLabel":"Request a consultation","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-home-hero', 'cv-home-hero', CURRENT_TIMESTAMP),
  ('sec-home-about', 'cv-home-about', CURRENT_TIMESTAMP),
  ('sec-home-sectors', 'cv-home-sectors', CURRENT_TIMESTAMP),
  ('sec-home-clients', 'cv-home-clients', CURRENT_TIMESTAMP),
  ('sec-home-callout', 'cv-home-callout', CURRENT_TIMESTAMP);

-- ============================================================
-- Published content versions + live sections for About Us
-- ============================================================
INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  ('cv-about-hero', 'sec-about-hero', 1, '{"eyebrow":"About us","title":"Design. Build. <span>Transform.</span>","body":"A design and construction company delivering integrated spaces that are functional, sustainable and built to last.","image":"/images/about/about-hero.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-about-story', 'sec-about-story', 1, '{"eyebrow":"Our story","title":"A decade of building inspired spaces.","body":"Aspirea began with a simple belief — that well-designed, well-executed spaces can transform the way people live, work and grow.\n\nFrom a design studio to an integrated EPC company, our journey has been shaped by a genuine love for design, a commitment to quality and the trust of our clients across sectors.","image":"/images/about/journey-2015.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-about-journey', 'sec-about-journey', 1, '{"items":[{"year":"2015","label":"The Beginning","body":"Studio Prismatic established, focusing on architecture and interior design.","image":"/images/about/journey-2015.jpg"},{"year":"2018","label":"Expanding Capabilities","body":"Diversified into construction and project execution with a wider service portfolio.","image":"/images/about/journey-2018.jpg"},{"year":"2021","label":"EPC Delivery","body":"Strengthened our end-to-end EPC capabilities to deliver larger and more complex projects.","image":"/images/about/journey-2021.jpg"},{"year":"2024","label":"Scaling Impact","body":"Delivered multi-sector projects across industrial, commercial and institutional segments.","image":"/images/about/journey-2024.jpg"},{"year":"2026+","label":"Building Ahead","body":"Continuing to grow that focus on innovation, sustainability and long-term value creation.","image":"/images/about/journey-2026.jpg"}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-about-mission', 'sec-about-mission', 1, '{"title":"Our Mission","body":"To deliver integrated design and construction solutions that create high-performing, sustainable and inspiring spaces for businesses and communities.","image":"/images/about/mission-bg.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-about-vision', 'sec-about-vision', 1, '{"title":"Our Vision","body":"To be a trusted, future-ready leader in design and construction, known for quality, innovation and the ability to build spaces that endure.","image":"/images/about/vision-bg.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-about-values', 'sec-about-values', 1, '{"items":[{"icon":"◆","title":"Integrity","body":"We do what’s right, always."},{"icon":"★","title":"Excellence","body":"We strive for higher standards in design, execution and delivery."},{"icon":"♧","title":"Collaboration","body":"We build together — with our clients, partners and teams."},{"icon":"❊","title":"Sustainability","body":"We create responsibly, future-ready spaces."},{"icon":"◉","title":"People First","body":"We value our people, clients and communities."}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-about-leaders', 'sec-about-leaders', 1, '{"items":[{"name":"Soumit Kumar Dey","role":"Managing Director & Founder","bio":"An architect and IIM Ranchi alumnus, Soumit brings a unique blend of design sensibility and business leadership. With more than ten years of experience in branding and cutting design and construction ventures, he drives Aspirea’s strategy, growth and Project excellence.","image":"/images/about/leader-soumit.jpg","linkedin":true},{"name":"Ananya Bey","role":"Director – Design","bio":"Leads design strategy and creative direction across projects.","image":"/images/about/leader-ananya.jpg"},{"name":"Rohit Agarwal","role":"Director – Projects","bio":"Oversees project execution, delivery and operational excellence.","image":"/images/about/leader-rohit.jpg"},{"name":"Sandeep Bose","role":"Director – Business & Partnerships","bio":"Drives business development, key accounts and strategic partnerships.","image":"/images/about/leader-sandeep.jpg"}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-about-callout', 'sec-about-callout', 1, '{"eyebrow":"Work with us","title":"Let’s build spaces that create lasting value.","body":"Partner with Aspirea for integrated, reliable and future-ready design and construction solutions.","actionLabel":"Start a conversation","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-about-hero', 'cv-about-hero', CURRENT_TIMESTAMP),
  ('sec-about-story', 'cv-about-story', CURRENT_TIMESTAMP),
  ('sec-about-journey', 'cv-about-journey', CURRENT_TIMESTAMP),
  ('sec-about-mission', 'cv-about-mission', CURRENT_TIMESTAMP),
  ('sec-about-vision', 'cv-about-vision', CURRENT_TIMESTAMP),
  ('sec-about-values', 'cv-about-values', CURRENT_TIMESTAMP),
  ('sec-about-leaders', 'cv-about-leaders', CURRENT_TIMESTAMP),
  ('sec-about-callout', 'cv-about-callout', CURRENT_TIMESTAMP);

-- ============================================================
-- Published content versions + live sections for Sustainability
-- ============================================================
INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  ('cv-sus-hero', 'sec-sus-hero', 1, '{"eyebrow":"Sustainability at ASPIREA","title":"Building a resilient future through <span>responsible operations.</span>","body":"We design, build and operate spaces that are resource-efficient, people-centric and environmentally responsible — creating long-term value for businesses, communities and the planet.","image":"/images/stock/solar-panels.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-sus-commitment', 'sec-sus-commitment', 1, '{"eyebrow":"Our commitment","title":"To ESG & Sustainability","body":"At Aspirea, sustainability is integral to how we design, build and operate. We are committed to embedding Environmental, Social and Governance (ESG) principles across our projects, processes and partnerships to create healthier spaces, stronger communities and a lower environmental footprint.","image":"/images/sustainability/green-building.webp"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-sus-esg', 'sec-sus-esg', 1, '{"items":[{"icon":"♧","title":"Environmental","body":"Resource efficiency, low-carbon and circular practices."},{"icon":"♟","title":"Social","body":"Safe workplaces, inclusive growth and community value."},{"icon":"◈","title":"Governance","body":"Ethical, transparent and responsible business conduct."}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-sus-pillars', 'sec-sus-pillars', 1, '{"items":[{"icon":"♻","title":"Waste to Wealth","body":"Minimising waste, maximising reuse and recycling through circular practices."},{"icon":"◌","title":"Water Management","body":"Conserving, reusing and efficiently managing water across projects."},{"icon":"☼","title":"Renewable Energy & Innovation","body":"Adopting clean energy solutions and low-impact building technologies."},{"icon":"♧","title":"Social Impact and People","body":"Creating safer workplaces and enabling inclusive, long-term growth."}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-sus-activities', 'sec-sus-activities', 1, '{"items":[{"icon":"♧","title":"Green & Resource-Efficient Building Design","image":"/images/stock/interior-living.jpg"},{"icon":"☼","title":"On-Site Renewable Energy Integration","image":"/images/stock/solar-panels.jpg"},{"icon":"◌","title":"Rainwater Harvesting & Water Reuse","image":"/images/sustainability/green-building.webp"},{"icon":"♟","title":"Community Greening Initiatives","image":"/images/careers/engineering-team.webp"}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-sus-callout', 'sec-sus-callout', 1, '{"eyebrow":"Towards a sustainable tomorrow","title":"Partner with us for high-performance, sustainable and future-ready spaces.","body":"From low-impact materials to responsible site practices, sustainability is designed into every stage of delivery.","actionLabel":"Build sustainably","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-sus-hero', 'cv-sus-hero', CURRENT_TIMESTAMP),
  ('sec-sus-commitment', 'cv-sus-commitment', CURRENT_TIMESTAMP),
  ('sec-sus-esg', 'cv-sus-esg', CURRENT_TIMESTAMP),
  ('sec-sus-pillars', 'cv-sus-pillars', CURRENT_TIMESTAMP),
  ('sec-sus-activities', 'cv-sus-activities', CURRENT_TIMESTAMP),
  ('sec-sus-callout', 'cv-sus-callout', CURRENT_TIMESTAMP);

-- ============================================================
-- Published content versions + live sections for Safety Performance
-- ============================================================
INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  ('cv-safety-hero', 'sec-safety-hero', 1, '{"eyebrow":"Aspirea safety performance","title":"We measure prevention.<br />We monitor performance.<br /><span>We protect lives.</span>","body":"Our commitment to safety goes beyond compliance. This dashboard is a transparent framework awaiting verified company EHS records.","image":"/images/safety/hero-ppe.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-safety-dashboard', 'sec-safety-dashboard', 1, '{"periods":["FY 2026–27","FY 2025–26","FY 2024–25"],"defaultPeriod":"FY 2026–27","leadingTabLabel":"01 Leading Indicators","laggingTabLabel":"02 Lagging Indicators","leadingHeading":"01 / Leading Indicators","leadingSubheading":"Measuring proactive actions that prevent incidents.","laggingHeading":"02 / Lagging Indicators","laggingSubheading":"Measuring safety outcomes and performance.","leadingMetrics":[{"icon":"graduation-cap","title":"Safety Training Hours","caption":"Hours delivered","values":{"FY 2026–27":"—"}},{"icon":"clipboard-check","title":"Safety Inspections","caption":"Inspections completed","values":{"FY 2026–27":"—"}},{"icon":"warning-triangle","title":"Hazards & Near Misses","caption":"Reports received","values":{"FY 2026–27":"—"}},{"icon":"hard-hat","title":"PPE Compliance","caption":"Verified compliance","values":{"FY 2026–27":"—"}},{"icon":"people-group","title":"Safety Induction","caption":"Workforce coverage","values":{"FY 2026–27":"—"}},{"icon":"gear","title":"Corrective Actions","caption":"Actions closed","values":{"FY 2026–27":"—"}}],"laggingMetrics":[{"icon":"first-aid-kit","title":"TRIR","caption":"Total Recordable Incident Rate","values":{"FY 2026–27":"—"}},{"icon":"medical-doc","title":"LTIFR","caption":"Lost Time Injury Frequency Rate","values":{"FY 2026–27":"—"}},{"icon":"calendar-one","title":"Severity Rate","caption":"Lost workdays per million hours","values":{"FY 2026–27":"—"}},{"icon":"worker-helmet","title":"Recordable Incidents","caption":"Total cases","values":{"FY 2026–27":"—"}},{"icon":"bandage","title":"Lost Time Injuries","caption":"Total cases","values":{"FY 2026–27":"—"}},{"icon":"calendar-x","title":"Lost Workdays","caption":"Total days","values":{"FY 2026–27":"—"}}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-safety-indicators', 'sec-safety-indicators', 1, '{"heading":"Two Dimensions. One Safety Commitment.","subheading":"Our safety approach combines proactive prevention with transparent performance monitoring to drive a safer and healthier workplace.","items":[{"icon":"shield-check","title":"Prevention","body":"Training, inspections, hazard identification and preventive actions.","image":"/images/safety/prevention.jpg"},{"icon":"bar-chart","title":"Performance","body":"Incident records, injury frequency, lost workdays and outcomes.","image":"/images/safety/performance.jpg"}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-safety-transparency', 'sec-safety-transparency', 1, '{"eyebrow":"04. Transparency & accountability","title":"Zero harm is our aspiration. Safety is our everyday responsibility.","body":"Our safety framework is built on transparent reporting, shared responsibility and a culture where every worker has the authority to stop work that is not safe. Verified company figures will be published here once official EHS records are supplied.","image":"/images/safety/transparency.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-safety-reports', 'sec-safety-reports', 1, '{"heading":"05. Download Our Safety Reports","subheading":"Access our key safety documents to understand our commitment, practices and performance.","items":[{"title":"Annual Safety Performance Report","body":"Annual EHS performance and key indicators.","image":"/images/safety/report-annual.jpg","pdfUrl":"/reports/annual-safety-performance-report.pdf"},{"title":"Construction Safety Report","body":"Site safety performance, incidents and corrective actions across active sites.","image":"/images/safety/report-construction.jpg","pdfUrl":"/reports/construction-safety-report.pdf"},{"title":"Environmental Safety Report","body":"Environmental compliance, waste management and workplace safety practices.","image":"/images/safety/report-environmental.jpg","pdfUrl":"/reports/environmental-safety-report.pdf"}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-safety-callout', 'sec-safety-callout', 1, '{"eyebrow":"Safety first, always","title":"Let’s build a zero-harm culture together.","body":"Speak to our team about our safety framework, reporting standards and on-site practices.","actionLabel":"Contact us","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-safety-hero', 'cv-safety-hero', CURRENT_TIMESTAMP),
  ('sec-safety-dashboard', 'cv-safety-dashboard', CURRENT_TIMESTAMP),
  ('sec-safety-indicators', 'cv-safety-indicators', CURRENT_TIMESTAMP),
  ('sec-safety-transparency', 'cv-safety-transparency', CURRENT_TIMESTAMP),
  ('sec-safety-reports', 'cv-safety-reports', CURRENT_TIMESTAMP),
  ('sec-safety-callout', 'cv-safety-callout', CURRENT_TIMESTAMP);

-- ============================================================
-- Published content versions + live sections for Ethics
-- ============================================================
INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  ('cv-ethics-hero', 'sec-ethics-hero', 1, '{"eyebrow":"Ethics at ASPIREA","title":"A Culture of <span>Integrity, Responsibility and Trust.</span>","body":"We are committed to the highest standards of ethical conduct in everything we do.","image":"/images/ethics/ethics-hero.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-ethics-md', 'sec-ethics-md', 1, '{"eyebrow":"MD Message","title":"Building with Integrity","body":"At Aspirea, ethics is the foundation of our business. We believe that lasting value is created through honesty, transparency, fairness and respect — for our people, partners, clients and the communities we work in.\n\nOur Code of Conduct and related policies guide our decisions and actions, helping us build a responsible, inclusive and trusted organisation.","quoteText":"“We are committed to conducting our business with the highest standards of integrity, compliance and professional ethics.”","signature":"Soumit Kumar Dey","role":"Managing Director & Founder","image":"/images/ethics/md-soumit.jpg","video":null}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-ethics-policies', 'sec-ethics-policies', 1, '{"eyebrow":"Our policy","heading":"Our Core Policies","subheading":"Key policies that define our commitment to a safe, fair, transparent and corruption-free workplace.","policies":[{"title":"Policy on Prevention of Sexual Harassment (POSH)","body":"A safe, respectful and inclusive workplace for all.","icon":"posh","pdfUrl":"/reports/ethics/posh-policy.pdf"},{"title":"Anti Bribery & Corruption Policy","body":"Zero tolerance towards bribery and any form of corruption.","icon":"bribery","pdfUrl":"/reports/ethics/anti-bribery-policy.pdf"},{"title":"Whistle Blower Policy","body":"A secure and confidential channel to report concerns in good faith.","icon":"whistleblower","pdfUrl":"/reports/ethics/whistle-blower-policy.pdf"}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-ethics-guidelines', 'sec-ethics-guidelines', 1, '{"eyebrow":"Our guidelines","heading":"Operational Guidelines","subheading":"Practical guidelines that support compliance, transparency and ethical decision-making across our operations.","policies":[{"title":"Anti Money Laundering (AML)","body":"Controls and practices to prevent money laundering and related financial risks.","icon":"aml","pdfUrl":"/reports/ethics/aml-guidelines.pdf"},{"title":"Gift Policy Guidelines","body":"A clear framework on giving and receiving gifts, hospitality and other benefits.","icon":"gift","pdfUrl":"/reports/ethics/gift-policy-guidelines.pdf"}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-ethics-conduct', 'sec-ethics-conduct', 1, '{"eyebrow":"Code of conduct booklet","title":"Aspirea Code of Conduct","body":"Our commitment to ethical, lawful and responsible business practices.","videoTitle":"Aspirea Code of Conduct","videoSubtitle":"Our Principles in Action","videoPoster":"/images/ethics/ethics-hero.jpg","videoUrl":"/videos/code-of-conduct.mp4","bookletTitle":"Aspirea Code of Conduct Booklet","bookletBody":"Our commitment to ethical, lawful and responsible business practices.","pdfUrl":"/reports/ethics/code-of-conduct-booklet.pdf","buttonLabel":"Download Booklet (PDF)"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-ethics-helpline', 'sec-ethics-helpline', 1, '{"eyebrow":"Ethics Helpline","title":"Report a Concern","body":"A confidential and secure channel to report ethical concerns, policy violations or misconduct.","phoneLabel":"Ethics Helpline","phone":"+91 1800 309 7770","email":"ethics@aspirea.in","image":"/images/ethics/ethics-hero.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-ethics-callout', 'sec-ethics-callout', 1, '{"eyebrow":"Build Responsibly","title":"Ethics drives sustainable growth.","body":"Together, we build a transparent, respectful and future-ready organisation.","actionLabel":"Learn more about our ethics","actionHref":"/contact","image":"/images/ethics/ethics-hero.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-ethics-hero', 'cv-ethics-hero', CURRENT_TIMESTAMP),
  ('sec-ethics-md', 'cv-ethics-md', CURRENT_TIMESTAMP),
  ('sec-ethics-conduct', 'cv-ethics-conduct', CURRENT_TIMESTAMP),
  ('sec-ethics-policies', 'cv-ethics-policies', CURRENT_TIMESTAMP),
  ('sec-ethics-guidelines', 'cv-ethics-guidelines', CURRENT_TIMESTAMP),
  ('sec-ethics-helpline', 'cv-ethics-helpline', CURRENT_TIMESTAMP),
  ('sec-ethics-callout', 'cv-ethics-callout', CURRENT_TIMESTAMP);

-- ============================================================
-- Published content versions + live sections for Awards
-- ============================================================
INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  ('cv-awards-hero', 'sec-awards-hero', 1, '{"eyebrow":"Clients, Awards & Recognition","title":"Clients. <span>Partners.</span> Recognition.","body":"Proudly serving India’s leading organisations and building a legacy of trust, quality and design excellence.","image":"/images/awards/trophy-1.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-awards-clients', 'sec-awards-clients', 1, '{"clients":[{"name":"Tata Steel","logoUrl":"/logos/clients/tata-steel.svg","websiteUrl":null},{"name":"Metalsa","logoUrl":"/logos/clients/metalsa.svg","websiteUrl":null},{"name":"Sika","logoUrl":"/logos/clients/sika.svg","websiteUrl":null},{"name":"Jaguar Land Rover","logoUrl":"/logos/clients/jaguar-land-rover.svg","websiteUrl":null},{"name":"Aditya Birla Group","logoUrl":"/logos/clients/aditya-birla.svg","websiteUrl":null},{"name":"Wipro","logoUrl":"/logos/clients/wipro.svg","websiteUrl":null},{"name":"Infosys","logoUrl":"/logos/clients/infosys.svg","websiteUrl":null}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-awards-awards', 'sec-awards-awards', 1, '{"awards":[{"image":"/images/awards/trophy-1.jpg","title":"Best Interior Design Firm — Residential","org":"Times Property Awards","year":"2024"},{"image":"/images/awards/trophy-2.jpg","title":"Excellence in Construction — Commercial","org":"Economic Times Awards","year":"2023"},{"image":"/images/awards/trophy-3.jpg","title":"Emerging EPC Company of the Year","org":"Indian Infrastructure Awards","year":"2022"},{"image":"/images/awards/trophy-2.jpg","title":"Design Innovation — Workspace","org":"Architecture + Design Awards","year":"2021"}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-awards-callout', 'sec-awards-callout', 1, '{"eyebrow":"A trusted partner","title":"A trusted partner for your next project.","body":"Start a conversation about your next design and construction project.","actionLabel":"Start a conversation","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-awards-hero', 'cv-awards-hero', CURRENT_TIMESTAMP),
  ('sec-awards-clients', 'cv-awards-clients', CURRENT_TIMESTAMP),
  ('sec-awards-awards', 'cv-awards-awards', CURRENT_TIMESTAMP),
  ('sec-awards-callout', 'cv-awards-callout', CURRENT_TIMESTAMP);

-- ============================================================
-- Published content versions + live sections for CSR, Services, Projects, Contact, Careers, News Room, Vendor Partner
-- ============================================================
INSERT OR IGNORE INTO "ContentVersion" ("id", "sectionId", "number", "content", "state", "authorId", "createdAt") VALUES
  ('cv-csr-hero', 'sec-csr-hero', 1, '{"eyebrow":"CSR activities","title":"Building beyond <span>the project.</span>","body":"We believe responsible building extends beyond the site — to the people and communities around it.","image":"/images/stock/solar-panels.jpg"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-csr-focus', 'sec-csr-focus', 1, '{"items":[{"icon":"♧","title":"Community spaces","body":"Supporting the places where people learn, gather and grow."},{"icon":"☼","title":"Skills and opportunity","body":"Sharing practical knowledge with the next generation of makers."},{"icon":"◌","title":"Environment first","body":"Choosing responsible materials and practices on every site."}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-csr-callout', 'sec-csr-callout', 1, '{"eyebrow":"Partner with us","title":"Let’s build something that lasts.","body":"If your organisation shares our approach to responsible development, we would like to hear from you.","actionLabel":"Contact us","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-services-hero', 'sec-services-hero', 1, '{"eyebrow":"Products & services","title":"Comprehensive solutions, <span>under one roof.</span>","body":"From first sketch to final handover, our integrated services bring clarity, craft, and control to complex projects.","image":"/images/services/service-overview.webp"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-services-callout', 'sec-services-callout', 1, '{"eyebrow":"Have a project in mind?","title":"Let’s create something<br />meaningful together.","body":"Whether you are building new, transforming an existing space or planning infrastructure, our team is ready to collaborate.","actionLabel":"Let’s talk","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-projects-hero', 'sec-projects-hero', 1, '{"eyebrow":"Our projects","title":"From vision <span>to reality.</span>","body":"Explore a selection of projects across sectors. Client associations and project records require verification.","image":"/images/projects/project-portfolio.webp"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-projects-list', 'sec-projects-list', 1, '{"items":[{"slug":"private-residence","name":"Private Residence","location":"Kolkata","scope":"Design & Build","category":"Residential","image":"/images/project-details/private-residence.webp","description":"A calm contemporary home where architecture and landscape meet."},{"slug":"metalsa-india","name":"Metalsa India","location":"Jamshedpur","scope":"Workplace interiors","category":"Corporate","image":"/images/project-details/workplace-interior.webp","description":"A considered workplace interior for a high-performance organization."},{"slug":"manufacturing-facility","name":"Manufacturing Facility","location":"Angul","scope":"Construction & EPC","category":"Industrial","image":"/images/project-details/manufacturing-facility.webp","description":"A robust, efficient facility planned for operational clarity and safety."},{"slug":"hotel-banquet","name":"Hotel & Banquet","location":"Ranchi","scope":"Interiors","category":"Commercial","image":"/images/project-details/hospitality-interior.webp","description":"Guest-first hospitality interiors with a strong sense of arrival."},{"slug":"bd-model-school","name":"BD Model School","location":"Suri","scope":"Campus construction","category":"Institutional","image":"/images/project-details/learning-environment.webp","description":"A bright, welcoming environment designed for a growing community."},{"slug":"tata-steel-plant","name":"Tata Steel Plant","location":"Jamshedpur","scope":"Industrial EPC","category":"Industrial","image":"/images/project-details/industrial-facility.webp","description":"Purpose-built facilities designed around people, process, and long-term resilience."}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-projects-callout', 'sec-projects-callout', 1, '{"eyebrow":"Have a project in mind?","title":"Let’s create something<br />meaningful together.","body":"Tell us what you are planning and we will help shape a clear, buildable brief.","actionLabel":"Start a project","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-contact-hero', 'sec-contact-hero', 1, '{"eyebrow":"Contact us","title":"Let’s make <span>something meaningful.</span>","body":"Tell us what you are building, transforming, or planning. We will respond through the connected channel once configured.","image":"/images/contact/corporate-workspace.webp"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-careers-hero', 'sec-careers-hero', 1, '{"eyebrow":"Careers","title":"Build work <span>that matters.</span>","body":"Join a team that brings design thinking, technical rigour, and care to the built environment.","image":"/images/careers/engineering-team.webp"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-careers-culture', 'sec-careers-culture', 1, '{"items":[{"icon":"✎","title":"Learn together","body":"Work across disciplines and keep developing your craft."},{"icon":"✓","title":"Own the outcome","body":"Take responsibility for the details that make a difference."},{"icon":"↗","title":"Grow with purpose","body":"Build a career around work that improves everyday spaces."}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-careers-callout', 'sec-careers-callout', 1, '{"eyebrow":"Build work that matters","title":"Ready to join the team?","body":"Tell us what you do best and we will keep your profile for upcoming roles.","actionLabel":"Share your profile","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-newsroom-hero', 'sec-newsroom-hero', 1, '{"eyebrow":"News room","title":"Ideas, updates, and <span>points of view.</span>","body":"The Aspirea blog — stories from our projects plus the latest posts pulled from the company’s external blog.","image":"/images/news/company-activity.webp"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-newsroom-callout', 'sec-newsroom-callout', 1, '{"eyebrow":"Stay connected","title":"Let’s talk about what’s next.","body":"For press enquiries, project stories or updates, reach out to our team.","actionLabel":"Contact us","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-vendor-hero', 'sec-vendor-hero', 1, '{"eyebrow":"Vendor partner","title":"Let’s build <span>better together.</span>","body":"We work with capable partners who share our focus on quality, safety, and dependable delivery.","image":"/images/vendor/business-partnership.webp"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-vendor-benefits', 'sec-vendor-benefits', 1, '{"items":[{"icon":"▤","title":"Transparent scope","body":"Clear requirements and a structured onboarding process."},{"icon":"⚙","title":"Quality focused","body":"Shared standards for workmanship, safety, and documentation."},{"icon":"♧","title":"Long-term thinking","body":"Relationships built on reliability and mutual growth."}]}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP),
  ('cv-vendor-callout', 'sec-vendor-callout', 1, '{"eyebrow":"Partner with us","title":"Reliable partners, dependable delivery.","body":"If your organisation shares our standards for quality and safety, we would like to hear from you.","actionLabel":"Contact procurement","actionHref":"/contact"}', 'PUBLISHED', 'user-system', CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO "LiveSection" ("sectionId", "versionId", "updatedAt") VALUES
  ('sec-csr-hero', 'cv-csr-hero', CURRENT_TIMESTAMP),
  ('sec-csr-focus', 'cv-csr-focus', CURRENT_TIMESTAMP),
  ('sec-csr-callout', 'cv-csr-callout', CURRENT_TIMESTAMP),
  ('sec-services-hero', 'cv-services-hero', CURRENT_TIMESTAMP),
  ('sec-services-callout', 'cv-services-callout', CURRENT_TIMESTAMP),
  ('sec-projects-hero', 'cv-projects-hero', CURRENT_TIMESTAMP),
  ('sec-projects-list', 'cv-projects-list', CURRENT_TIMESTAMP),
  ('sec-projects-callout', 'cv-projects-callout', CURRENT_TIMESTAMP),
  ('sec-contact-hero', 'cv-contact-hero', CURRENT_TIMESTAMP),
  ('sec-careers-hero', 'cv-careers-hero', CURRENT_TIMESTAMP),
  ('sec-careers-culture', 'cv-careers-culture', CURRENT_TIMESTAMP),
  ('sec-careers-callout', 'cv-careers-callout', CURRENT_TIMESTAMP),
  ('sec-newsroom-hero', 'cv-newsroom-hero', CURRENT_TIMESTAMP),
  ('sec-newsroom-callout', 'cv-newsroom-callout', CURRENT_TIMESTAMP),
  ('sec-vendor-hero', 'cv-vendor-hero', CURRENT_TIMESTAMP),
  ('sec-vendor-benefits', 'cv-vendor-benefits', CURRENT_TIMESTAMP),
  ('sec-vendor-callout', 'cv-vendor-callout', CURRENT_TIMESTAMP);
