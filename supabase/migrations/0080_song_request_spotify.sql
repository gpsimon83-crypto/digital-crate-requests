-- Song requests picked from Spotify search keep the track ID and cover art,
-- so the DJ reviewing a student's request sees exactly which version was picked.
alter table song_requests add column if not exists spotify_track_id text;
alter table song_requests add column if not exists album_art_url text;
create index if not exists song_requests_spotify_track_idx on song_requests (event_id, spotify_track_id);
