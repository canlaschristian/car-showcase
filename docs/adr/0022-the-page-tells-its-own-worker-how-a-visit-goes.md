# 22. The page tells its own Worker how a visit goes

Date: 2026-12-25. Status: accepted.

## Context

Nobody knew whether a visitor ever saw the hall, how long they waited for it, or what failed in their browser. A visitor whose graphics card gives up reloads the page or leaves, and tells nobody.

Three limits hold for every way to find out:

- **The page loads nothing from other companies**, and its own rules refuse it ([section 2.9 of the plan](../../PLAN.md#29-hosting-and-delivery)).
- **The database sleeps**, and each waking uses about 1% of the month's free amount. Whoever only looks at the cars wakes neither it nor the API.
- **No personal data in the logs** (rule 9 in `CLAUDE.md`), and the address of a visitor is personal data.

## Decision

- **The page sends short notes to its own Worker**, `POST /note`. The Worker writes each as one line into its log at Cloudflare, where it stays for seven days, and asks nobody else.
- **A visit is one load of the page.** It leaves at most one note of each kind:

  | Kind | When | What it says besides |
  |---|---|---|
  | `shown` | The first picture stands | The seconds until its files and the picture were there, on which page the visit began, the quality level, and whether this browser has been in the hall before |
  | `configure`, `chosen`, `saved`, `shared` | The visitor opens the configurator, changes an option by hand, saves a car, copies or sends a link | |
  | `failed` | The first failure of each of nine kinds | Which kind, and the cause in at most 160 characters |

  The Worker adds the system and the browser with its main version, both from short lists. It takes only the words and numbers that it knows, and only from this site.
- **Nothing in a line says who it was**: no cookie, no number of the visitor or the visit, no address, no page that they came from, and not the full name of the browser. When few people are there, the times let one guess which lines belong together, but not whose they are. Cloudflare's automatic line for each call would hold the address. It is off, and a test keeps it off.
- **The notes hold up nothing.** They wait for the first picture and then for an idle moment of the browser. Without a first picture a visit does not count, and only its failures are told.
- **Whoever asks not to be tracked is not counted** (`doNotTrack` or `globalPrivacyControl`). What fails is told for them too: it says nothing about a person, and a browser such as Brave asks this for everybody, so nobody would ever hear of its failures.
- **Nothing comes from `localhost`, from a browser that a program steers, or from a page that measures** (`?bench`, `?perf`).

## Alternatives

- **Cloudflare's *Web Analytics***, or another service with a script: a script of another company on every page, which knows nothing of the picture.
- **Rows in our database:** visits would keep waking it, and about 100 wakings use up the month.
- **Cloudflare's Analytics Engine**, which [keeps its data for three months](https://developers.cloudflare.com/analytics/analytics-engine/limits/). It answers only in SQL, through an address that wants a token. The log has a page for questions.
- **A number for each visit:** it would show the way of single visitors, and our questions need only the sums.

## Consequences

- **We can see** how many visits come to the hall, how long it takes to show, how many go on from there, and what fails how often ([how to read it](../runbook.md#how-visits-go-and-what-fails), and how to switch it off).
- **The numbers are hints.** Some browsers are missing, and anybody can send made-up notes. After seven days they are gone.
- **Each note is a call of the Worker**, and 100,000 a day are free. When they are used up, the start page still opens the hall, but *Save*, short links and every other address wait for the next day.
- **A new kind of note needs its place in the Worker too** (`web/worker/note.ts`). Both sides share its type, and the page's tests send every note through the Worker's check.
- **When to think again:** when seven days are too short, or when the notes take a large part of the day's calls. The Analytics Engine is the next step then.
