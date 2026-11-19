
create schema if not exists plp_migration;
revoke all on schema plp_migration from public, anon, authenticated;

create table if not exists plp_migration.collections (
  collection_name text primary key,
  source_schema_sha text not null,
  registered_at timestamptz not null default now(),
  constraint collection_identifier check (collection_name ~ '^[A-Za-z][A-Za-z0-9_]*$')
);

insert into plp_migration.collections (collection_name, source_schema_sha)
values ('rooms', '5da043c4eca607b36608ce2829956f326bd94337'),
('players', '5da043c4eca607b36608ce2829956f326bd94337'),
('roomCompetitiveSelections', '5da043c4eca607b36608ce2829956f326bd94337'),
('roomCompetitiveTeamGenerations', '5da043c4eca607b36608ce2829956f326bd94337'),
('tournaments', '5da043c4eca607b36608ce2829956f326bd94337'),
('tournamentStages', '5da043c4eca607b36608ce2829956f326bd94337'),
('tournamentParticipants', '5da043c4eca607b36608ce2829956f326bd94337'),
('tournamentMatches', '5da043c4eca607b36608ce2829956f326bd94337'),
('mabarSettings', '5da043c4eca607b36608ce2829956f326bd94337'),
('brackets', '5da043c4eca607b36608ce2829956f326bd94337'),
('bracketMatches', '5da043c4eca607b36608ce2829956f326bd94337'),
('auditLogs', '5da043c4eca607b36608ce2829956f326bd94337'),
('distributionSnapshots', '5da043c4eca607b36608ce2829956f326bd94337'),
('playerBadges', '5da043c4eca607b36608ce2829956f326bd94337'),
('teamCatalogSettings', '5da043c4eca607b36608ce2829956f326bd94337'),
('teamCatalog', '5da043c4eca607b36608ce2829956f326bd94337'),
('adminSessions', '5da043c4eca607b36608ce2829956f326bd94337'),
('admins', '5da043c4eca607b36608ce2829956f326bd94337'),
('adminAccess', '5da043c4eca607b36608ce2829956f326bd94337'),
('adminInvites', '5da043c4eca607b36608ce2829956f326bd94337'),
('adminAuditLogs', '5da043c4eca607b36608ce2829956f326bd94337'),
('pinAttempts', '5da043c4eca607b36608ce2829956f326bd94337'),
('hermesAgents', '5da043c4eca607b36608ce2829956f326bd94337'),
('hermesFeatureFlags', '5da043c4eca607b36608ce2829956f326bd94337'),
('hermesEventLog', '5da043c4eca607b36608ce2829956f326bd94337'),
('hermesOutboundEvents', '5da043c4eca607b36608ce2829956f326bd94337'),
('hermesChatInteractions', '5da043c4eca607b36608ce2829956f326bd94337'),
('hermesLearningPatterns', '5da043c4eca607b36608ce2829956f326bd94337'),
('profiles', '5da043c4eca607b36608ce2829956f326bd94337'),
('profileVerificationAuditLogs', '5da043c4eca607b36608ce2829956f326bd94337'),
('profileUpdateRequests', '5da043c4eca607b36608ce2829956f326bd94337'),
('publicReviews', '5da043c4eca607b36608ce2829956f326bd94337'),
('landingImageAssets', '5da043c4eca607b36608ce2829956f326bd94337'),
('landingAssetMigrations', '5da043c4eca607b36608ce2829956f326bd94337'),
('storageAuditHistory', '5da043c4eca607b36608ce2829956f326bd94337'),
('analyticsEvents', '5da043c4eca607b36608ce2829956f326bd94337'),
('analyticsCounters', '5da043c4eca607b36608ce2829956f326bd94337'),
('signedUsers', '5da043c4eca607b36608ce2829956f326bd94337'),
('communitySettings', '5da043c4eca607b36608ce2829956f326bd94337'),
('tournamentResponses', '5da043c4eca607b36608ce2829956f326bd94337'),
('pushSubscriptions', '5da043c4eca607b36608ce2829956f326bd94337'),
('userNotifications', '5da043c4eca607b36608ce2829956f326bd94337'),
('notificationDeliveries', '5da043c4eca607b36608ce2829956f326bd94337'),
('notificationCampaigns', '5da043c4eca607b36608ce2829956f326bd94337'),
('notificationCampaignRecipients', '5da043c4eca607b36608ce2829956f326bd94337'),
('communityInviteJoinClaims', '5da043c4eca607b36608ce2829956f326bd94337'),
('communityInviteJoinClaimAuditLogs', '5da043c4eca607b36608ce2829956f326bd94337'),
('communityInviteSettings', '5da043c4eca607b36608ce2829956f326bd94337'),
('communityInviteAuditLogs', '5da043c4eca607b36608ce2829956f326bd94337'),
('pushAnnouncements', '5da043c4eca607b36608ce2829956f326bd94337'),
('announcementDeliveries', '5da043c4eca607b36608ce2829956f326bd94337'),
('matchAttendance', '5da043c4eca607b36608ce2829956f326bd94337'),
('calendarEngagement', '5da043c4eca607b36608ce2829956f326bd94337'),
('memberImports', '5da043c4eca607b36608ce2829956f326bd94337'),
('memberDatabaseRows', '5da043c4eca607b36608ce2829956f326bd94337'),
('memberClaims', '5da043c4eca607b36608ce2829956f326bd94337'),
('memberDatabaseAuditLogs', '5da043c4eca607b36608ce2829956f326bd94337'),
('backupExports', '5da043c4eca607b36608ce2829956f326bd94337'),
('playerTournamentHistory', '5da043c4eca607b36608ce2829956f326bd94337'),
('playerMatchHistory', '5da043c4eca607b36608ce2829956f326bd94337'),
('merchProducts', '5da043c4eca607b36608ce2829956f326bd94337'),
('merchProductImages', '5da043c4eca607b36608ce2829956f326bd94337'),
('merchProductVariants', '5da043c4eca607b36608ce2829956f326bd94337'),
('merchSettings', '5da043c4eca607b36608ce2829956f326bd94337'),
('merchOrders', '5da043c4eca607b36608ce2829956f326bd94337'),
('merchOrderItems', '5da043c4eca607b36608ce2829956f326bd94337'),
('merchOrderEvents', '5da043c4eca607b36608ce2829956f326bd94337')
on conflict (collection_name) do nothing;

create table if not exists plp_migration.import_runs (
  run_id uuid primary key default gen_random_uuid(),
  source_deployment text not null,
  source_environment text not null check (source_environment in ('development','production')),
  export_timestamp timestamptz,
  export_sha256 text check (export_sha256 is null or export_sha256 ~ '^[a-f0-9]{64}$'),
  source_schema_sha text not null,
  status text not null default 'prepared'
    check (status in ('prepared','importing','imported','reconciled','failed','abandoned')),
  notes text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists plp_migration.documents (
  run_id uuid not null references plp_migration.import_runs(run_id) on delete restrict,
  collection_name text not null references plp_migration.collections(collection_name),
  convex_id text not null,
  creation_time_ms double precision,
  payload jsonb not null,
  imported_at timestamptz not null default now(),
  primary key (run_id, collection_name, convex_id),
  constraint valid_payload check (jsonb_typeof(payload) = 'object'),
  constraint original_convex_id_matches check (not (payload ? '_id') or payload->>'_id' = convex_id),
  constraint nonnegative_creation_time check (creation_time_ms is null or creation_time_ms >= 0)
);

create index if not exists idx_convex_documents_original_id
on plp_migration.documents(collection_name, convex_id);

create table if not exists plp_migration.id_map (
  run_id uuid not null,
  collection_name text not null,
  convex_id text not null,
  target_table text not null,
  target_id text not null,
  verified_at timestamptz,
  primary key (run_id, collection_name, convex_id),
  foreign key (run_id, collection_name, convex_id)
    references plp_migration.documents(run_id, collection_name, convex_id) on delete restrict
);

create table if not exists plp_migration.media_objects (
  run_id uuid not null references plp_migration.import_runs(run_id) on delete restrict,
  convex_storage_id text not null,
  r2_bucket text check (r2_bucket in ('plp-media-dev','plp-media-prod')),
  r2_object_key text,
  mime_type text,
  byte_count bigint check (byte_count is null or byte_count >= 0),
  sha256 text check (sha256 is null or sha256 ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending'
    check (status in ('pending','copied','verified','unavailable','failed')),
  error_detail text,
  updated_at timestamptz not null default now(),
  primary key (run_id, convex_storage_id),
  constraint media_object_pair check (
    (r2_bucket is null and r2_object_key is null)
    or (r2_bucket is not null and r2_object_key is not null))
);

create table if not exists plp_migration.reconciliation (
  run_id uuid not null references plp_migration.import_runs(run_id) on delete restrict,
  collection_name text not null references plp_migration.collections(collection_name),
  source_document_count bigint check (source_document_count is null or source_document_count >= 0),
  imported_document_count bigint check (imported_document_count is null or imported_document_count >= 0),
  transformed_document_count bigint check (transformed_document_count is null or transformed_document_count >= 0),
  status text not null default 'unverified'
    check (status in ('unverified','matched','mismatch','blocked')),
  verified_at timestamptz,
  primary key (run_id, collection_name)
);

alter table plp_migration.collections enable row level security;
alter table plp_migration.import_runs enable row level security;
alter table plp_migration.documents enable row level security;
alter table plp_migration.id_map enable row level security;
alter table plp_migration.media_objects enable row level security;
alter table plp_migration.reconciliation enable row level security;
revoke all on all tables in schema plp_migration from public, anon, authenticated;

