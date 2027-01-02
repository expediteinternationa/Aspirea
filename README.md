# ASPIREA website

Screenshot-inspired corporate website for ASPIREA, built with Next.js App Router, React, TypeScript, Tailwind-compatible custom CSS, Zod validation, and static export.

## Run locally

```powershell
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:3000`.

Production/static validation:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

The static deployment output is generated in `out/` and can be hosted by Cloudflare Pages, nginx, or another static host.

## Research and verification notes

Research was performed on 28 December 2026. The strongest public source found is the [ASPIREA LinkedIn company profile](https://in.linkedin.com/company/aspireaindia), which states that:

- ASPIREA is in Architecture and Planning and is based in Kolkata, West Bengal.
- The profile describes ASPIREA as a brand by Interno Formulator Private Limited.
- The profile lists design, construction, turnkey, EPC, architecture, interior design, MEP, and town-planning-related capabilities.
- The profile self-reports a 2015 founding date and 11–50 employee range.
- The public profile lists a New Town/Rajarhat, Kolkata location and public employee names, but it does not provide enough role or biography detail to safely create leadership profiles.

The profile links to [aspirea.in](https://www.aspirea.in/). At the time of research, that domain displayed a Wix “ConnectYourDomain Error” page rather than an accessible official website. No authoritative public source was found for verified client relationships, awards, current project records, safety metrics, ESG metrics, leadership biographies, downloadable policy PDFs, or company videos.

## Asset inventory

- `public/logos/aspirea-logo.png` — logo supplied by the user in the chat; locally stored for the header and footer.
- `public/images/references/*.jpeg` — seven user-supplied reference screenshots, copied locally and retained as design references.
- `public/images/stock/*.jpg` — locally downloaded Unsplash images used by the live design and project/service content. They are sourced under the Unsplash License and attributed below.

## Demonstration and unavailable content

The following remain explicitly marked in the UI as demonstration, awaiting verification, or unavailable:

- project names, locations, descriptions, client associations, and portfolio records;
- statistics such as years, project counts, and square footage;
- leadership cards and biographies;
- client logo relationships and awards;
- safety performance values and downloadable safety reports;
- ethics PDFs, policy documents, and video media;
- news articles, careers, vendor registration, and external form submission;
- business email and phone details unless supplied through an authoritative company channel.

The contact form performs local Zod validation and clearly reports that no external submission service is connected. It does not claim that a message was delivered.

## Source links

- [ASPIREA LinkedIn profile](https://in.linkedin.com/company/aspireaindia)
- [ASPIREA domain linked from the profile](https://www.aspirea.in/)
- [Interno Formulator public company profile](https://www.thecompanycheck.com/company/interno-formulator-private-limited/U45202UP2021PTC157091) — secondary registry-style source, not used as a replacement for official company content.

### Image sources

- [Modern architecture exterior](https://unsplash.com/photos/modern-architecture-showcases-a-buildings-exterior-detail-6_ntOYVCQgA) — Unsplash result used for architecture and hero imagery.
- [Interior of a living room](https://unsplash.com/photos/interior-of-a-living-room-XyGvEj587Mc) — Francesca Tosolini, Unsplash.
- [Construction workers in hard hats and vests](https://unsplash.com/photos/construction-workers-in-hard-hats-and-vests-on-site--t1IFKdfQTk) — Labu, Unsplash.
- [Construction worker on a site](https://unsplash.com/photos/men-wearing-hard-hats-working-on-a-construction-site-4WE2uRVCs88) — Thomas Kinto, Unsplash.
- The downloaded solar, office, and facade images are used as generic visual references only; they do not depict ASPIREA projects or clients.
