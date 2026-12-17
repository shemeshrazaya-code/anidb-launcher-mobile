# Entertainment Hub roadmap

## v0.8.0 preview — current scope

- Shared catalog switch for Anime, Movies, TV Shows, and opt-in adult anime.
- Separate search and discovery views, genre filters, favorites, recent titles and manually recorded viewing progress.
- Catalog-scoped search sources and the existing shielded browser.
- Cinemeta movie and television metadata alongside AniList, Kitsu and optional Jikan anime metadata.

## Next milestones

- Bring chronological release and episode schedules, deduplication and diverse recommendations to movie and television discovery.
- Add a preferred source for each catalog and remember the last successful choice; keep a manual source picker available.
- Extend manually recorded progress to individual seasons and episodes. Automatic playback tracking depends on source integration.
- Improve fullscreen playback and landscape navigation.
- Add watchlists and completed-title filters.
- Test remote and focus navigation for Android TV.

## APK delivery

The v0.8.0 source branch is ready for testing. Use the Android release build instructions in Preview.md. The original preview signing key is unavailable. Any replacement signing key will require either a fresh installation or a separate test application ID. Do not overwrite the existing signed v0.6.0 release with a differently signed APK. Back up source configuration before uninstalling.

These next milestones are proposed work; they are not included in the current preview.

## Side-by-side Android install
Entertainment Hub uses **com.anonymous.anidblaunchermobile.hub** and its own signing certificate. It does not overwrite the old Anime DB preview. Share/export your old source list and import it via Settings. History and favorites remain in the old app.
