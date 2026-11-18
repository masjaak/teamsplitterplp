-- READ-ONLY PLP source parity: pinned Convex 2026-11-17 production snapshot.
-- Numeric JSONB formatting may differ (1 versus 1.0), so compare semantic
-- jsonb_hash_extended digests, never naive payload::text checksums.
-- No secrets or personal records in this evidence file.
WITH expected(collection_name,source_count,semantic_digest) AS (
 VALUES ('adminAccess', 5, '3125318f51084a1c1b25efc0dbd44fe4'),
('adminAuditLogs', 14, 'e6064cf4a935cd06314f692a97085a6c'),
('adminInvites', 6, 'a751fc8d1f871af1b7324f6d78784e0f'),
('admins', 8, '48f75493d2070c30326267fb5ae7c607'),
('adminSessions', 238, 'd8e864eb2107788dc0d33b712295240d'),
('analyticsCounters', 1, 'e3c6efdb6b538d431880a8a300f0bb60'),
('analyticsEvents', 15742, '9216f8857f83d6abf8b3dc03f7fe2ea5'),
('auditLogs', 402, '49787c611d6668d7f661bbf8882cb14c'),
('backupExports', 5, 'd5138a80dd3c5f047e5719d019897c40'),
('bracketMatches', 30, 'c78e63ce7d7df376ad90e7dd0682d2e1'),
('brackets', 1, '77e7d8f7f11ebedf428e19402ca6a63c'),
('calendarEngagement', 93, '705c2c41da42d71749f99f654eccd49e'),
('communityInviteAuditLogs', 805, '18135efd8f4edb2d21e2f32fda86b7b7'),
('communityInviteJoinClaimAuditLogs', 41, '319afce831557bd903de5a49636482f0'),
('communityInviteJoinClaims', 29, '5f64db3a4e4c1a3675804619c860abdd'),
('communityInviteSettings', 1, 'b9347ae309f78d2fe2e1349171cf5e46'),
('communitySettings', 1, '8a801e761d3ca417f7cabccac849f952'),
('distributionSnapshots', 18, '46c6503bf72ab21c885d413c0a63a336'),
('hermesAgents', 1, '734bed49c02f0d773dba1e0d260e6f62'),
('hermesChatInteractions', 20, '59ada793c0c995eed55c4818bf5d7d5d'),
('hermesEventLog', 31399, '9f06c148c268eada2efd088b4d44f10b'),
('hermesFeatureFlags', 2, '8b204cd9b5f2956bbecee0bc0020c9d3'),
('hermesInvitationAttempts', 31, 'e55b1e5c06f53af2466dc05b27987e50'),
('hermesInvitationOutbox', 30, '158cb80e007c0177ff682e437f632866'),
('hermesLearningPatterns', 3, '69c7ff1c29ed0678110ae2119fbc3a5d'),
('hermesMembershipHygieneCases', 230, 'a198627e8fff75a2308d38c36017a480'),
('hermesOutboundEvents', 591, '4d29dda878361c618b56fb605b4f8c93'),
('hermesRuntimeControl', 2, '7d416678f7be1da283d67b8ef6e36a44'),
('landingAssetMigrations', 1, '3664fa2bcb8233296950252dff4877be'),
('landingImageAssets', 7, '244eaf0876a816d2a16c48b0f24e1a3e'),
('mabarSettings', 1, 'd365ff089e32fd39c2f3787daf07bb7c'),
('memberClaims', 3, 'a265ee1d3485b4e40a47bf7aac78e400'),
('memberDatabaseAuditLogs', 49, '0137ddcfcafd9a4bdb62db233aba05c1'),
('memberDatabaseRows', 582, 'b93c9b4cbd0646209502b6a94c812897'),
('memberImports', 2, 'bdbb172a1224d85afaf19e992a9b8543'),
('merchProductImages', 9, 'f8ef3db19ca8b5f1d1a4ceb29034c5a3'),
('merchProducts', 1, 'f30de9471d614bd4eddcdad199c91b52'),
('merchSettings', 1, '25e9d242ac5b191f0a621fd3e02a222f'),
('notificationCampaignRecipients', 3375, 'a51321d5de2233678e3b3136f45bf3b1'),
('notificationCampaigns', 172, '6a07df1b51c6c81ad7a10ecedd3b065a'),
('pinAttempts', 679, 'bb027206d212bdec9e3edcba9a93fa52'),
('playerBadges', 7, 'a60f29e67e0abff542d5a8ab7de9ca74'),
('players', 412, '287f527cf48643c0e10bd748d5a52c50'),
('profiles', 873, '1150670b487d1e0ed7e538eca987c59f'),
('profileUpdateRequests', 473, 'b821e0b6433f81e1c27857ea68af0e12'),
('profileVerificationAuditLogs', 2284, '826b6bbf67097cdcaf76bf89ca674be1'),
('publicReviews', 75, '036fd4a61a459e5fdbf0d8c6a9486c92'),
('pushAnnouncements', 3, 'abec42f899e17726cc3687279dc4c605'),
('pushSubscriptions', 494, 'b94cb79b8a380b6043d8a76c50e230fd'),
('roomCompetitiveSelections', 278, '006f16450d2ab7d2b3190ac89e14cbd0'),
('roomCompetitiveTeamGenerations', 28, 'db58254d9ef956321e06fb60078813c9'),
('rooms', 8, '03a0db877412f91a17a64c293c9bb8f1'),
('signedUsers', 995, '22a78293970d776289b4f346d49bfab8'),
('storageAuditHistory', 28, '220575b48632a3f13660b418048095df'),
('teamCatalog', 40, '0b7444d43610ec5807f99319033c824c'),
('teamCatalogSettings', 1, '39a90c5289b37506cd8788cc4c3258b3'),
('tournamentMatches', 2638, 'd30bbc2f35d8748f8d151ca0c84762a9'),
('tournamentParticipants', 256, '6b7669dad1ba3b5b12b42b9f41cb5caa'),
('tournaments', 12, 'e7cb32e2f29af44b0e513157d61695a9'),
('tournamentStages', 22, '0b126cfb3b63a1016353d8cbe20901be'),
('userNotifications', 13, '068130b669e93a59d382b53b73d83b8e')
),
actual AS (
 SELECT collection_name,count(*)::int AS source_count,
 md5(string_agg(md5(convex_id||':'||jsonb_hash_extended(payload,20261118)::text),''
 ORDER BY convex_id)) AS semantic_digest
 FROM plp_migration.documents
 WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
 GROUP BY collection_name
),
diff AS (
 SELECT count(*)::int AS bad_collections
 FROM expected e FULL JOIN actual a USING(collection_name)
 WHERE e.collection_name IS NULL OR a.collection_name IS NULL
 OR e.source_count IS DISTINCT FROM a.source_count
 OR e.semantic_digest IS DISTINCT FROM a.semantic_digest
)
SELECT
 (SELECT count(*) FROM actual)::int AS populated_collections,
 (SELECT count(*) FROM plp_migration.collections WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid)::int AS declared_collections,
 (SELECT coalesce(sum(source_count),0) FROM actual)::int AS documents,
 (SELECT bad_collections FROM diff) AS mismatched_collection_digests,
 (SELECT count(*) FROM plp_migration.reconciliation WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid AND status='matched' AND source_document_count=imported_document_count)::int AS reconciled_collections,
 (SELECT count(*) FROM plp_migration.media_objects WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid AND status='verified' AND r2_bucket='plp-media-prod' AND sha256 ~ '^[a-f0-9]{64}$')::int AS verified_r2_metadata,
 (SELECT sum(byte_count) FROM plp_migration.media_objects WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid)::bigint AS media_bytes,
 (SELECT status FROM plp_migration.import_runs WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid) AS import_status;
