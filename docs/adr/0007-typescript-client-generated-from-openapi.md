# 7. TypeScript client generated from OpenAPI

Date: 2026-12-18. Status: accepted.

## Context

The page and the API are two programs in two languages, and they have to agree on the names and types of about 60 fields. When somebody renames one in C#, the page would simply get `undefined`. Neither compiler would notice.

## Decision

Every build of the API writes its own description to `shared/openapi.json`. In `web/`, `npm run client` turns that file into TypeScript types and one function per endpoint, with [ng-openapi-gen](https://github.com/cyclosproject/ng-openapi-gen). Both results are committed, and nobody edits them by hand. CI writes them again and fails when something differs.

## Alternatives

- **Types written by hand.** There are only 16. But nothing would say when one of them is out of date, and that is the whole problem.
- **Generate in every build and commit nothing.** Then the web build would need the .NET SDK, and a review would not show that the agreement between both sides has changed.
- **OpenAPI Generator** also has an Angular version, but it is a Java program.
- **openapi-typescript** makes only types. Its own client uses `fetch` directly and not Angular's `HttpClient`, so Angular's tools for testing would not work with it.

## Consequences

- A changed field shows up three times in one commit: in C#, in the description and in the client. From then on TypeScript marks every place in the page that no longer fits.
- After a change to an endpoint, two commands follow: build the API, then `npm run client`.
- The words of the enums, such as `model-swap`, come along. So from milestone 3 on, the compiler also compares them with the words of the 3D engine.
- About 800 lines in the repository are written by a program. The formatter and the linter leave them alone.
- Think again when programs of other people use the API. Then a field can no longer change in one commit on both sides.
