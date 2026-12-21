# Season Games launch checks

[Season 1 checklist](README.md) · [Games page](../../components/participation/games-page.tsx) · [Cards and details](../../components/participation/season-game-card.tsx) · [Game definitions](../../lib/participation/season-games.ts)

## January 1 artwork change

The cards and modal banners follow `canScore(phase)`. The modal applies the filter only to the decorative banner image. No manual CSS change is needed at launch.

| Window in UTC    | Preview phase               | Banner     |
| ---------------- | --------------------------- | ---------- |
| Before January 1 | `announced`, `registration` | Muted      |
| January 1–3      | `late`                      | Full color |
| January 4–31     | `live`                      | Full color |
| From February 1  | `review`, `prizes`          | Muted      |

- [ ] Leave a modal open across the start of scoring. Verify the banner returns to full color without closing the dialog or moving focus. Remove the dated TODO in [Games](../../components/participation/games-page.tsx) after verification.
- [ ] Open each game from Explore and Games on desktop and mobile. Check the title, reward, Challenge, How to and progress remain readable in every phase. Verify Escape returns focus to the originating game card when opened from Games.
- [ ] Confirm preview controls and sample activity are separate from live registration and scoring.

## Game-specific checks

- [ ] **Half Season In** — One or more eligible regular Loop claims in the same period fill one pill. Confirm +15 SP once on the 15th distinct period.
- [ ] **All Season Long** — Check all 31 periods. A missed period ends eligibility for this bonus. Weekend claims do not fill attendance pills.
- [ ] **The Rule of 3** — Replace the example roster with the published regular Season Loops. Verify three qualifying claims per Loop earn +9 SP once.
- [ ] **Weekend Ritual** — Confirm whether January 2–3 is excluded. The preview starts January 9 and shows four weekends, while the description says every weekend. Match the timeline and registration windows to the dedicated Loop.
- [ ] **Claim Race** — Set `claimRace.loopId` to the verified All Gardens Communities Loop ID when published. Confirm that 1Hive Gardens claims leave progress unchanged. The preview reserves +10 SP for the first ten qualifying finishers. Keep awards pending until winner ordering, ties and late-entry handling are approved.

## Automated checks

Run `node_modules/.bin/vitest run components/participation/season-game-card.test.tsx lib/participation/season-games.test.ts` to check the modal markup and Season boundaries. The visual checks above remain separate.
