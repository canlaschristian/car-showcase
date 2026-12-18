# 6. The showroom opens from a catalogue file

Date: 2026-12-18. Status: accepted.

## Context

API and database cost nothing because they sleep when nobody needs them. After a quiet quarter of an hour the first call waits about 20 seconds for the API and up to a minute for the database ([section 2.9 of the plan](../../PLAN.md#29-hosting-and-delivery)). Nobody waits that long for a first page. The free amount also covers only about 100 wake-ups a month. Yet the cars, options and prices change only when a commit changes them.

## Decision

The page opens with one file, `catalogue/catalogue.json`. It holds the API's own answers: the showroom, every car and the credits. `web/tools/make-catalogue.mjs` saves them from a running API, and every build of the page that goes online was made and tested with it. The page calls the API only when a visitor configures a car, and from milestone 8 on also to save a car or to open a short link.

## Alternatives

- **Ask the API on every visit.** The first visitor after a quiet time waits a minute, and a hundred of them use up the month.
- **Keep the database awake.** The free amount lasts for about 40 hours a month.
- **Let Cloudflare store the answers.** After each expiry somebody waits again, and it is one more service with its own limits.
- **Build the page straight from the seed files.** Then a second program would have to turn seed rows into cars, and could do it differently. The API's answers are already tested, and the page knows their types.

## Consequences

- The list of cars appears at once, also when API and database are down.
- One file for all cars: 54 KB, 4 KB on the way to the browser.
- The file is not in git. After cloning, and after a change to the seed files, `npm run catalogue` makes it.
- The build that goes online needs a SQL Server for a moment. The job with the browser tests has one anyway, so it hands its tested build to the deploy.
- A new price needs a deploy. It does so anyway, because the seed files are in git.
- Think again when cars change without a commit, for example through an admin page.
