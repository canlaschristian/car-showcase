# What could come next

Nobody has started any of these. The most value for the least work comes first. An idea that comes up while somebody works on something else goes into this list, not into that work.

1. **A page to edit the catalogue**, behind a sign-in (ASP.NET Core Identity). Cars, options and prices are rows already. After each change the catalogue file has to be made anew.
2. **A picture to download** of the car as it stands there, drawn once at a fixed size.
3. **Accounts**, for a visitor's cars and short links on every device: an owner on `Builds`, which may be empty. On the same device the browser keeps them already.
4. **Compare two builds:** figures and prices first, two cars in one hall later.
5. **Doors, bonnet, a camera inside:** name the parts `Part_…`, and add the views as rows.
6. **Day and night. A car in your own street (AR):** that needs an export of the configured car.
7. **Cars that drive in** during the opening.
8. **A copy of each saved build at Cloudflare**, so that a short link opens at once while the database sleeps. It needs a rule for a car that has been taken down.

## Not known yet

- **Nobody has watched a visitor use the site, or listened to it with a real screen reader.** [How both go](testing.md#what-only-a-person-can-find-out). The tests check roles, names and the order of the focus, not how it sounds.
- **No laptop has been measured.**
- **No phone has been measured since the light and the panel changed** on 26 December 2026, and nobody has looked at them on a real iPhone. The numbers of the iPhone 14 are from two days before. They probably still hold, because on a desktop the graphics card needs no more time than before ([frames](performance.md#frames)). [How to measure on a phone](testing.md#measuring).
- **Three of twenty flights** from car to car flash four times in a second on a large screen, one more than the rule for flashing light allows ([numbers](performance.md#flashes)). *Glide* in *Settings*, or less motion in the system, turns the flights off.

## To tidy up

Files that no page asks for any more, but that one which was open during the last deploy still may. They can go one release later:

- the five pictures that lie directly in `web/public/stills/`, one for each car
