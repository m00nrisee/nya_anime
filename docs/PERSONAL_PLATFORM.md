# Personal platform — roadmap
- Phase 1: personal home, recommendations without AI, random choice, yearly Wrapped, monthly/activity/genre summaries. Read-only authenticated API; existing tracker and watch_log, no migrations. Time reflects episode duration, not actual wall-clock. Historic skip information is unknown. Current ratings/status, not retroactive rating history. 
- Player branch: explicitly skipped OP/ED count once toward credited time; confirmed filler/recap skips count as completed episodes and full nominal duration (unknown duration must remain unknown). Record skip metadata separately; no arbitrary seek or selecting a later episode counts. No production writes before provider is approved and persistence is verified.
- Next: catalog encyclopedia (approved metadata, spoiler protection), import/export with dry-run and deduplication, AI features without exposing personal data, opt-in public profiles and moderation. Watch parties contingent on authorized media and synchronization. 
- Production remains unchanged until reviewed and checked; these features are independent of the provider.

- Backup improvement: export watchLog and restore exact historical marks without reinserting identical timestamps. Old files remain supported; UI previews counts and warns about replacing matching tracker rows before applying. No credentials in export. External MAL/AniList/Shikimori matching not implemented yet.

- Owner decision: web only. No PWA, installable app, or native applications. Existing browser extension remains supported.
