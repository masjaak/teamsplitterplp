-- Projection of 9 typed core tables; incomplete model, not live cutover.
-- Atomic and one-shot; retains original Convex IDs and original raw records.
BEGIN;
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM plp_domain.profiles)
 OR EXISTS (SELECT 1 FROM plp_domain.rooms)
 OR EXISTS (SELECT 1 FROM plp_domain.players)
 OR EXISTS (SELECT 1 FROM plp_domain.tournaments)
 OR NOT EXISTS (SELECT 1 FROM plp_migration.import_runs
   WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid AND status='imported'
     AND source_git_blob_sha='042a1afb576c2c4d5a5876d393ca09ff5977e6f8')
 THEN RAISE EXCEPTION 'Unexpected projection starting state'; END IF;
END $$;
insert into plp_domain.profiles (convex_id, clerk_user_id, display_name, plp_username, ingame_nickname, ingame_nickname_display, mobile_legend_id, mlbb_server_id, main_role, secondary_role, current_rank, current_rank_stars, province, city_or_regency, district, member_status, participation_status, allow_notifications, calendar_connected, registration_mode, avatar, created_at_ms, updated_at_ms)
select d.convex_id,
       d.payload->>'clerkUserId',
       d.payload->>'displayName',
       d.payload->>'plpUsername',
       d.payload->>'ingameNickname',
       d.payload->>'ingameNicknameDisplay',
       d.payload->>'mobileLegendId',
       d.payload->>'mlbbServerId',
       d.payload->>'mainRole',
       d.payload->>'secondaryRole',
       d.payload->>'currentRank',
       (d.payload->>'currentRankStars')::double precision,
       d.payload->>'province',
       d.payload->>'cityOrRegency',
       d.payload->>'district',
       d.payload->>'memberStatus',
       d.payload->>'participationStatus',
       (d.payload->>'allowNotifications')::boolean,
       (d.payload->>'calendarConnected')::boolean,
       d.payload->>'registrationMode',
       d.payload->>'avatar',
       (d.payload->>'createdAt')::double precision,
       (d.payload->>'updatedAt')::double precision
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='profiles'
order by d.convex_id;

insert into plp_domain.rooms (convex_id, room_code, title, status, match_time, registration_deadline, max_players, closed_message, match_at, registration_deadline_at, timezone_label, registration_state, team_join_enabled, og_image_storage_id, winner_photo_landscape_storage_id, winner_photo_portrait_storage_id, reminder_sent_at_ms, created_at_ms, updated_at_ms)
select d.convex_id,
       d.payload->>'roomCode',
       d.payload->>'title',
       d.payload->>'status',
       d.payload->>'matchTime',
       d.payload->>'registrationDeadline',
       (d.payload->>'maxPlayers')::double precision,
       d.payload->>'closedMessage',
       d.payload->>'matchAt',
       d.payload->>'registrationDeadlineAt',
       d.payload->>'timezoneLabel',
       d.payload->>'registrationState',
       (d.payload->>'teamJoinEnabled')::boolean,
       d.payload->>'ogImageStorageId',
       d.payload->>'winnerPhotoLandscapeStorageId',
       d.payload->>'winnerPhotoPortraitStorageId',
       (d.payload->>'reminderSentAt')::double precision,
       (d.payload->>'createdAt')::double precision,
       (d.payload->>'updatedAt')::double precision
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='rooms'
order by d.convex_id;

insert into plp_domain.players (convex_id, room_id, profile_id, clerk_user_id, name, nickname, main_role, secondary_role, rank, rank_stars, status, is_valid, team_name, assigned_role, registered_team_name, participation_mode, created_at_ms, updated_at_ms)
select d.convex_id,
       d.payload->>'roomId',
       d.payload->>'profileId',
       d.payload->>'clerkUserId',
       d.payload->>'name',
       d.payload->>'nickname',
       d.payload->>'mainRole',
       d.payload->>'secondaryRole',
       d.payload->>'rank',
       (d.payload->>'rankStars')::double precision,
       d.payload->>'status',
       (d.payload->>'isValid')::boolean,
       d.payload->>'teamName',
       d.payload->>'assignedRole',
       d.payload->>'registeredTeamName',
       d.payload->>'participationMode',
       (d.payload->>'createdAt')::double precision,
       (d.payload->>'updatedAt')::double precision
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='players'
order by d.convex_id;

insert into plp_domain.tournaments (convex_id, room_id, name, participant_mode, team_size, format_preset, status, active_stage_id, revision, created_by, updated_by, created_at_ms, updated_at_ms, started_at_ms, completed_at_ms, champion_participant_id, archived_at_ms)
select d.convex_id,
       d.payload->>'roomId',
       d.payload->>'name',
       d.payload->>'participantMode',
       (d.payload->>'teamSize')::double precision,
       d.payload->>'formatPreset',
       d.payload->>'status',
       d.payload->>'activeStageId',
       (d.payload->>'revision')::double precision,
       d.payload->>'createdBy',
       d.payload->>'updatedBy',
       (d.payload->>'createdAt')::double precision,
       (d.payload->>'updatedAt')::double precision,
       (d.payload->>'startedAt')::double precision,
       (d.payload->>'completedAt')::double precision,
       d.payload->>'championParticipantId',
       (d.payload->>'archivedAt')::double precision
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='tournaments'
order by d.convex_id;

insert into plp_domain.tournament_stages (convex_id, tournament_id, stage_order, type, name, status, config, participant_ids, group_assignment_source, team_roster_fingerprint, applied_revision, preview_token, revision, created_at_ms, updated_at_ms)
select d.convex_id,
       d.payload->>'tournamentId',
       (d.payload->>'order')::double precision,
       d.payload->>'type',
       d.payload->>'name',
       d.payload->>'status',
       d.payload->>'config',
       d.payload->'participantIds',
       d.payload->>'groupAssignmentSource',
       d.payload->>'teamRosterFingerprint',
       (d.payload->>'appliedRevision')::double precision,
       d.payload->>'previewToken',
       (d.payload->>'revision')::double precision,
       (d.payload->>'createdAt')::double precision,
       (d.payload->>'updatedAt')::double precision
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='tournamentStages'
order by d.convex_id;

insert into plp_domain.tournament_participants (convex_id, tournament_id, source_type, source_player_id, source_profile_id, source_team_name, display_name, profile_username, avatar_url, identity_status, name_source, catalog_identity, roster_player_ids, roster_role_assignments, status, seed, participant_group, qualifying_rank, eliminated_at_ms, created_at_ms, updated_at_ms)
select d.convex_id,
       d.payload->>'tournamentId',
       d.payload->>'sourceType',
       d.payload->>'sourcePlayerId',
       d.payload->>'sourceProfileId',
       d.payload->>'sourceTeamName',
       d.payload->>'displayName',
       d.payload->>'profileUsername',
       d.payload->>'avatarUrl',
       d.payload->>'identityStatus',
       d.payload->>'nameSource',
       d.payload->'catalogIdentity',
       d.payload->'rosterPlayerIds',
       d.payload->'rosterRoleAssignments',
       d.payload->>'status',
       (d.payload->>'seed')::double precision,
       d.payload->>'group',
       (d.payload->>'qualifyingRank')::double precision,
       (d.payload->>'eliminatedAt')::double precision,
       (d.payload->>'createdAt')::double precision,
       (d.payload->>'updatedAt')::double precision
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='tournamentParticipants'
order by d.convex_id;

insert into plp_domain.tournament_matches (convex_id, tournament_id, stage_id, match_key, match_group, bracket_section, round, match_number, participant_a_id, participant_b_id, score_a, score_b, winner_participant_id, loser_participant_id, status, scheduled_at_ms, next_match_key, next_slot, loser_next_match_key, loser_next_slot, best_of, revision, created_at_ms, updated_at_ms)
select d.convex_id,
       d.payload->>'tournamentId',
       d.payload->>'stageId',
       d.payload->>'matchKey',
       d.payload->>'group',
       d.payload->>'bracketSection',
       (d.payload->>'round')::double precision,
       (d.payload->>'matchNumber')::double precision,
       d.payload->>'participantAId',
       d.payload->>'participantBId',
       (d.payload->>'scoreA')::double precision,
       (d.payload->>'scoreB')::double precision,
       d.payload->>'winnerParticipantId',
       d.payload->>'loserParticipantId',
       d.payload->>'status',
       (d.payload->>'scheduledAt')::double precision,
       d.payload->>'nextMatchKey',
       d.payload->>'nextSlot',
       d.payload->>'loserNextMatchKey',
       d.payload->>'loserNextSlot',
       (d.payload->>'bestOf')::double precision,
       (d.payload->>'revision')::double precision,
       (d.payload->>'createdAt')::double precision,
       (d.payload->>'updatedAt')::double precision
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='tournamentMatches'
order by d.convex_id;

insert into plp_domain.public_reviews (convex_id, clerk_user_id, display_name, public_tag, avatar_url, role_label, review_text, consent_public, status, is_visible, active, security_flagged, moderated_at_ms, approved_at_ms, created_at_ms, updated_at_ms)
select d.convex_id,
       d.payload->>'clerkUserId',
       d.payload->>'displayName',
       d.payload->>'publicTag',
       d.payload->>'avatarUrl',
       d.payload->>'roleLabel',
       d.payload->>'reviewText',
       (d.payload->>'consentPublic')::boolean,
       d.payload->>'status',
       (d.payload->>'isVisible')::boolean,
       (d.payload->>'active')::boolean,
       (d.payload->>'securityFlagged')::boolean,
       (d.payload->>'moderatedAt')::double precision,
       (d.payload->>'approvedAt')::double precision,
       (d.payload->>'createdAt')::double precision,
       (d.payload->>'updatedAt')::double precision
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='publicReviews'
order by d.convex_id;

insert into plp_domain.landing_image_assets (convex_id, slot_key, section_key, slide_key, sort_order, label, alt_text, caption, storage_id, original_storage_id, web_storage_id, thumbnail_storage_id, images, is_active, updated_by, created_at_ms, updated_at_ms)
select d.convex_id,
       d.payload->>'slotKey',
       d.payload->>'sectionKey',
       d.payload->>'slideKey',
       (d.payload->>'sortOrder')::double precision,
       d.payload->>'label',
       d.payload->>'altText',
       d.payload->>'caption',
       d.payload->>'storageId',
       d.payload->>'originalStorageId',
       d.payload->>'webStorageId',
       d.payload->>'thumbnailStorageId',
       d.payload->'images',
       (d.payload->>'isActive')::boolean,
       d.payload->>'updatedBy',
       (d.payload->>'createdAt')::double precision,
       (d.payload->>'updatedAt')::double precision
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='landingImageAssets'
order by d.convex_id;

update plp_domain.tournament_stages s
set source_stage_id=d.payload->>'sourceStageId'
from plp_migration.documents d
where d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid and d.collection_name='tournamentStages'
 and d.convex_id=s.convex_id and d.payload->>'sourceStageId' is not null;

DO $$
DECLARE rec record; bad bigint;
BEGIN
 FOR rec IN SELECT * FROM (VALUES
 ('profiles','profiles',873),
 ('rooms','rooms',8),
 ('players','players',412),
 ('tournaments','tournaments',12),
 ('tournamentStages','tournament_stages',22),
 ('tournamentParticipants','tournament_participants',256),
 ('tournamentMatches','tournament_matches',2638),
 ('publicReviews','public_reviews',75),
 ('landingImageAssets','landing_image_assets',7)
 ) AS t(source_table,target_table,expected_count)
 LOOP
  EXECUTE format('select count(*) from plp_domain.%I',rec.target_table) into bad;
  IF bad <> rec.expected_count THEN
   RAISE EXCEPTION 'Domain projection count mismatch on %: got %, expected %',rec.target_table,bad,rec.expected_count;
  END IF;
 END LOOP;
END $$;
COMMIT;
