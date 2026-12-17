export interface AnimeDetail {
  aid: number;
  catalogProvider?: 'AniList' | 'Kitsu' | 'MyAnimeList' | 'Cinemeta';
  screenKind?: 'movie' | 'series';
  catalogId?: number;
  malId?: number | null;
  title: string;
  description: string;
  rating: number | null;
  ratingCount: number | null;
  pictureUrl: string | null;
  type: string | null;
  episodeCount: number | null;
  genres: string[] | null;
  season: string | null;
  isAdult: boolean;
  startDate: string | null;
  altTitles: string[] | null;
  /** Wide backdrop. Falls back to the poster on the Home hero. */
  bannerUrl?: string | null;
  /** Episode length in minutes, when AniList has it. */
  duration?: number | null;
  /** Next episode number from AniList, when the show is scheduled. */
  nextEpisode?: number | null;
  /** Unix seconds for that episode's broadcast. */
  nextAiringAt?: number | null;
}
