
create schema if not exists plp_domain;
revoke all on schema plp_domain from public, anon, authenticated;

create table if not exists plp_domain.profiles (
 convex_id text primary key,
 clerk_user_id text not null,
 display_name text,
 plp_username text,
 ingame_nickname text not null,
 ingame_nickname_display text,
 mobile_legend_id text not null,
 mlbb_server_id text,
 main_role text not null,
 secondary_role text,
 current_rank text not null,
 current_rank_stars double precision,
 province text,
 city_or_regency text,
 district text,
 member_status text,
 participation_status text not null,
 allow_notifications boolean not null,
 calendar_connected boolean not null,
 registration_mode text not null,
 avatar text,
 created_at_ms double precision not null,
 updated_at_ms double precision not null
);
create index if not exists idx_plp_profiles_clerk_user on plp_domain.profiles(clerk_user_id);
create index if not exists idx_plp_profiles_ingame_name on plp_domain.profiles(ingame_nickname);
create index if not exists idx_plp_profiles_member_status on plp_domain.profiles(member_status);

create table if not exists plp_domain.rooms (
 convex_id text primary key,
 room_code text not null,
 title text not null,
 status text not null,
 match_time text not null,
 registration_deadline text not null,
 max_players double precision not null,
 closed_message text not null,
 match_at text,
 registration_deadline_at text,
 timezone_label text,
 registration_state text,
 team_join_enabled boolean,
 og_image_storage_id text,
 winner_photo_landscape_storage_id text,
 winner_photo_portrait_storage_id text,
 reminder_sent_at_ms double precision,
 created_at_ms double precision not null,
 updated_at_ms double precision not null
);
create index if not exists idx_plp_rooms_code on plp_domain.rooms(room_code);
create index if not exists idx_plp_rooms_status on plp_domain.rooms(status);

create table if not exists plp_domain.players (
 convex_id text primary key,
 room_id text references plp_domain.rooms(convex_id),
 profile_id text references plp_domain.profiles(convex_id),
 clerk_user_id text,
 name text not null,
 nickname text not null,
 main_role text not null,
 secondary_role text not null,
 rank text not null,
 rank_stars double precision,
 status text not null,
 is_valid boolean not null,
 team_name text,
 assigned_role text,
 registered_team_name text,
 participation_mode text,
 created_at_ms double precision not null,
 updated_at_ms double precision not null
);
create index if not exists idx_plp_players_room on plp_domain.players(room_id);
create index if not exists idx_plp_players_clerk_user on plp_domain.players(clerk_user_id);

create table if not exists plp_domain.tournaments (
 convex_id text primary key,
 room_id text not null references plp_domain.rooms(convex_id),
 name text not null,
 participant_mode text not null,
 team_size double precision not null,
 format_preset text not null,
 status text not null,
 active_stage_id text,
 revision double precision not null,
 created_by text not null,
 updated_by text not null,
 created_at_ms double precision not null,
 updated_at_ms double precision not null,
 started_at_ms double precision,
 completed_at_ms double precision,
 champion_participant_id text,
 archived_at_ms double precision
);
create index if not exists idx_plp_tournaments_room on plp_domain.tournaments(room_id);
create index if not exists idx_plp_tournaments_status on plp_domain.tournaments(status);

create table if not exists plp_domain.tournament_stages (
 convex_id text primary key,
 tournament_id text not null references plp_domain.tournaments(convex_id),
 stage_order double precision not null,
 type text not null,
 name text not null,
 status text not null,
 config text not null,
 source_stage_id text references plp_domain.tournament_stages(convex_id),
 participant_ids jsonb,
 group_assignment_source text,
 team_roster_fingerprint text,
 applied_revision double precision,
 preview_token text,
 revision double precision not null,
 created_at_ms double precision not null,
 updated_at_ms double precision not null
);
create index if not exists idx_plp_stages_tournament on plp_domain.tournament_stages(tournament_id,stage_order);

create table if not exists plp_domain.tournament_participants (
 convex_id text primary key,
 tournament_id text not null references plp_domain.tournaments(convex_id),
 source_type text not null,
 source_player_id text references plp_domain.players(convex_id),
 source_profile_id text references plp_domain.profiles(convex_id),
 source_team_name text,
 display_name text not null,
 profile_username text,
 avatar_url text,
 identity_status text,
 name_source text,
 catalog_identity jsonb,
 roster_player_ids jsonb,
 roster_role_assignments jsonb,
 status text not null,
 seed double precision,
 participant_group text,
 qualifying_rank double precision,
 eliminated_at_ms double precision,
 created_at_ms double precision not null,
 updated_at_ms double precision not null
);
create index if not exists idx_plp_participants_tournament on plp_domain.tournament_participants(tournament_id);

create table if not exists plp_domain.tournament_matches (
 convex_id text primary key,
 tournament_id text not null references plp_domain.tournaments(convex_id),
 stage_id text not null references plp_domain.tournament_stages(convex_id),
 match_key text not null,
 match_group text,
 bracket_section text,
 round double precision not null,
 match_number double precision not null,
 participant_a_id text references plp_domain.tournament_participants(convex_id),
 participant_b_id text references plp_domain.tournament_participants(convex_id),
 score_a double precision,
 score_b double precision,
 winner_participant_id text references plp_domain.tournament_participants(convex_id),
 loser_participant_id text references plp_domain.tournament_participants(convex_id),
 status text not null,
 scheduled_at_ms double precision,
 next_match_key text,
 next_slot text,
 loser_next_match_key text,
 loser_next_slot text,
 best_of double precision not null,
 revision double precision not null,
 created_at_ms double precision not null,
 updated_at_ms double precision not null
);
create index if not exists idx_plp_matches_stage_key on plp_domain.tournament_matches(stage_id,match_key);
create index if not exists idx_plp_matches_tournament on plp_domain.tournament_matches(tournament_id);

create table if not exists plp_domain.public_reviews (
 convex_id text primary key,
 clerk_user_id text not null,
 display_name text not null,
 public_tag text,
 avatar_url text,
 role_label text not null,
 review_text text not null,
 consent_public boolean not null,
 status text not null,
 is_visible boolean,
 active boolean,
 security_flagged boolean,
 moderated_at_ms double precision,
 approved_at_ms double precision,
 created_at_ms double precision not null,
 updated_at_ms double precision not null
);
create index if not exists idx_plp_reviews_public on plp_domain.public_reviews(status,consent_public,is_visible);

create table if not exists plp_domain.landing_image_assets (
 convex_id text primary key,
 slot_key text not null,
 section_key text,
 slide_key text,
 sort_order double precision,
 label text not null,
 alt_text text not null,
 caption text,
 storage_id text,
 original_storage_id text,
 web_storage_id text,
 thumbnail_storage_id text,
 images jsonb,
 is_active boolean not null,
 updated_by text,
 created_at_ms double precision not null,
 updated_at_ms double precision not null
);
create index if not exists idx_plp_landing_assets_slot on plp_domain.landing_image_assets(slot_key);
create index if not exists idx_plp_landing_assets_section_order on plp_domain.landing_image_assets(section_key,sort_order);

alter table plp_domain.profiles enable row level security;
alter table plp_domain.rooms enable row level security;
alter table plp_domain.players enable row level security;
alter table plp_domain.tournaments enable row level security;
alter table plp_domain.tournament_stages enable row level security;
alter table plp_domain.tournament_participants enable row level security;
alter table plp_domain.tournament_matches enable row level security;
alter table plp_domain.public_reviews enable row level security;
alter table plp_domain.landing_image_assets enable row level security;
revoke all on all tables in schema plp_domain from public, anon, authenticated;

