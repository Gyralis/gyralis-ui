# Season 1 launch checklist

**Scoring opens January 1, 2027 at 00:00 UTC.** The first three days are late registration. Eligible claims already count during those days.

**Live scoring still needs configuration.** [Season configuration](../../config/seasons.ts) currently contains two past test Seasons and a commented example with an outdated start date. The public Season stays in the announcement state until live registration is enabled.

## Before registration opens

- [ ] Add the approved Season ID, UTC boundaries and eligible Base Loop IDs to the [Season configuration](../../config/seasons.ts). Match each ID to the [scoring registry](../../config/scoring-loops.ts). Confirm the end is exclusive at February 1, 2027, 00:00 UTC.
- [ ] Check the [Season provider](../../components/participation/season-context.tsx) against the live entry and scoring services. It currently simulates registration, refunds, standings, points and prizes. Keep preview labels visible wherever sample data remains.
- [ ] Connect the [shared Season header](../../components/participation/season-panels.tsx) to live registration status. Replace “Registration available soon” with the entry action only when it works. Publish the confirmed opening date in the Season calendar.
- [ ] Confirm the regular Loop roster and Weekend Loop schedule in the [Season Games checklist](games.md). Check the $100 guarantee in the header, entry dialog, rules and leaderboard.

## January 1 component checks

Only an explicitly selected preview scenario runs the [preview clock](../../lib/participation/season-preview.ts). Verify the live transition to late registration at midnight UTC on both a page left open and a fresh visit.

| Component                                                                                                                                 | What to update or verify                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Shared Season header](../../components/participation/season-panels.tsx)                                                                  | Replace the static “Starts” metric with the current day or end date. Show late entry until January 4. Remove withdrawal actions when scoring begins.                                                                               |
| [Explore](../../components/participation/discover-page.tsx)                                                                               | Change “Go further this upcoming Season.” to “Go further this Season.” when scoring opens. Verify full-color cards and their links to game details.                                                                                |
| [Games](games.md)                                                                                                                         | Check the five modal banners, progress and challenge rules. The artwork switches automatically.                                                                                                                                    |
| [Right-side Season card](../../components/participation/season-points.tsx)                                                                | Verify “Upcoming Jan ’27” and the countdown disappear. Check disconnected, unregistered and entered views. Confirm the entered wallet’s SP and rank agree with the Season leaderboard.                                             |
| [Latest Activity](../../components/participation/latest-activity.tsx)                                                                     | Keep wallet activity separate from scoring. A registration or a claim outside the Season must not look like earned SP.                                                                                                             |
| [Season claiming streaks](../../components/participation/loop-streaks.tsx)                                                                | Open `/loops?view=streaks`. Verify the [Loops page](<../../app/(general)/(participation)/loops/page.tsx>) passes the current Season ID. Check a new entrant starts with empty streaks and a confirmed claim updates only its Loop. |
| [Leaderboard](../../components/participation/leaderboard-sections.tsx) and [Profile](../../components/participation/profile-sections.tsx) | Compare the same entrant across both pages and the sidebar. Confirm Early Bird adds 5 SP once for a qualifying entry and leaves all-time GP unchanged.                                                                             |

## After opening

- [ ] **January 4 at 00:00 UTC** — Close late entry, keep scoring active and confirm eligible activity since January 1 is included for late entrants.
- [ ] **February 1 at 00:00 UTC** — Stop scoring, keep confirmed progress visible and show review status. Keep prize claims unavailable until approved.

Add a row here when another component needs launch work. Link a separate checklist when a component has multiple states to verify.
