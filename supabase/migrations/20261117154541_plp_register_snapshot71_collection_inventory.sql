
alter table plp_migration.source_schema_versions
  add column if not exists source_kind text not null default 'repository_schema'
  check (source_kind in ('repository_schema','snapshot_inventory'));

insert into plp_migration.collections (collection_name,source_schema_sha)
values ('hermesRuntimeControl', '042a1afb576c2c4d5a5876d393ca09ff5977e6f8')
on conflict (collection_name) do nothing;

insert into plp_migration.source_schema_versions
(git_blob_sha,repository_ref,collection_count,source_kind)
values ('042a1afb576c2c4d5a5876d393ca09ff5977e6f8', 'scripts/migrations/known_snapshot_inventory_20261117.json', 71,'snapshot_inventory')
on conflict(git_blob_sha) do nothing;

insert into plp_migration.source_schema_collections
(git_blob_sha,collection_name)
values
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','adminAccess'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','adminAuditLogs'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','adminInvites'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','adminSessions'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','admins'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','analyticsCounters'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','analyticsEvents'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','announcementDeliveries'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','auditLogs'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','backupExports'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','bracketMatches'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','brackets'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','calendarEngagement'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','communityInviteAuditLogs'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','communityInviteJoinClaimAuditLogs'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','communityInviteJoinClaims'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','communityInviteSettings'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','communitySettings'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','distributionSnapshots'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesAgents'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesChatInteractions'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesEventLog'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesFeatureFlags'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesInvitationAttempts'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesInvitationOutbox'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesLearningPatterns'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesMembershipHygieneCases'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesOutboundEvents'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','hermesRuntimeControl'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','landingAssetMigrations'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','landingImageAssets'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','mabarSettings'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','matchAttendance'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','memberClaims'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','memberDatabaseAuditLogs'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','memberDatabaseRows'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','memberImports'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','merchOrderEvents'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','merchOrderItems'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','merchOrders'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','merchProductImages'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','merchProductVariants'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','merchProducts'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','merchSettings'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','notificationCampaignRecipients'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','notificationCampaigns'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','notificationDeliveries'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','pinAttempts'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','playerBadges'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','playerMatchHistory'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','playerTournamentHistory'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','players'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','profileUpdateRequests'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','profileVerificationAuditLogs'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','profiles'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','publicReviews'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','pushAnnouncements'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','pushSubscriptions'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','roomCompetitiveSelections'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','roomCompetitiveTeamGenerations'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','rooms'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','signedUsers'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','storageAuditHistory'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','teamCatalog'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','teamCatalogSettings'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','tournamentMatches'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','tournamentParticipants'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','tournamentResponses'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','tournamentStages'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','tournaments'),
('042a1afb576c2c4d5a5876d393ca09ff5977e6f8','userNotifications')
on conflict(git_blob_sha,collection_name) do nothing;

create table if not exists plp_migration.snapshot_inventory_baselines (
 git_blob_sha text primary key references plp_migration.source_schema_versions(git_blob_sha),
 expected_application_documents bigint not null check(expected_application_documents >= 0),
 expected_storage_metadata bigint not null check(expected_storage_metadata >= 0),
 reported_source_deployment text,
 deployment_identity_verified boolean not null default false,
 recorded_at timestamptz not null default now()
);
insert into plp_migration.snapshot_inventory_baselines
(git_blob_sha,expected_application_documents,expected_storage_metadata,reported_source_deployment)
values ('042a1afb576c2c4d5a5876d393ca09ff5977e6f8', 63571, 137, 'mellow-ermine-742')
on conflict(git_blob_sha) do nothing;
alter table plp_migration.snapshot_inventory_baselines enable row level security;
revoke all on all tables in schema plp_migration from public,anon,authenticated;

