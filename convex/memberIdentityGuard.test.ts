import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));

type MemberOwnedFunction = {
  file: string;
  name: string;
  kind: "query" | "mutation" | "action";
};

const MEMBER_OWNED_FUNCTIONS: MemberOwnedFunction[] = [
  { file: "profiles.ts", name: "getMyProfile", kind: "query" },
  { file: "push.ts", name: "getMySubscriptions", kind: "query" },
  { file: "push.ts", name: "getMyPushStatus", kind: "query" },
  { file: "pushActions.ts", name: "sendPushToSelf", kind: "action" },
  { file: "memberLink.ts", name: "getMyMemberLinkStatus", kind: "query" },
  { file: "attendance.ts", name: "getMyAttendance", kind: "query" },
  { file: "tournamentResponses.ts", name: "getMyResponse", kind: "query" },
  { file: "tournamentParticipation.ts", name: "getMyTournamentParticipation", kind: "query" },
  { file: "tournamentParticipation.ts", name: "listMemberPickerOptions", kind: "query" },
  { file: "player_badges.ts", name: "getMyBadges", kind: "query" },
  { file: "playerHistory.ts", name: "getPlayerHistory", kind: "query" },
  { file: "signedUsers.ts", name: "upsertCurrentUserSeen", kind: "mutation" },
  { file: "profiles.ts", name: "createProfile", kind: "mutation" },
  { file: "profiles.ts", name: "updateProfile", kind: "mutation" },
  { file: "push.ts", name: "subscribePush", kind: "mutation" },
  { file: "push.ts", name: "unsubscribePush", kind: "mutation" },
  { file: "push.ts", name: "deactivatePushSubscriptionByEndpoint", kind: "mutation" },
  { file: "memberLink.ts", name: "linkMyMemberRow", kind: "mutation" },
  { file: "memberLink.ts", name: "requestMemberClaim", kind: "mutation" },
  { file: "attendance.ts", name: "selfCheckIn", kind: "mutation" },
  { file: "tournamentResponses.ts", name: "setMyResponse", kind: "mutation" },
  { file: "tournamentResponses.ts", name: "clearMyResponse", kind: "mutation" },
  { file: "tournamentParticipation.ts", name: "joinTournamentSolo", kind: "mutation" },
  { file: "tournamentParticipation.ts", name: "joinTournamentWithParty", kind: "mutation" },
  { file: "tournamentParticipation.ts", name: "leaveTournament", kind: "mutation" },
  { file: "playerHistory.ts", name: "logCalendarEngagement", kind: "mutation" },
];

const VERIFIED_MEMBER_FUNCTIONS: MemberOwnedFunction[] = [
  { file: "attendance.ts", name: "getMyAttendance", kind: "query" },
  { file: "attendance.ts", name: "selfCheckIn", kind: "mutation" },
  { file: "tournamentResponses.ts", name: "getMyResponse", kind: "query" },
  { file: "tournamentResponses.ts", name: "setMyResponse", kind: "mutation" },
  { file: "tournamentResponses.ts", name: "clearMyResponse", kind: "mutation" },
  { file: "playerHistory.ts", name: "getPlayerHistory", kind: "query" },
  { file: "playerHistory.ts", name: "getPlayerHistoryPage", kind: "query" },
];

function readConvexFile(file: string) {
  return readFileSync(resolve(HERE, file), "utf-8");
}

function extractExportedFunction(target: MemberOwnedFunction): string {
  const facadePath = resolve(HERE, target.file);
  const facade = readFileSync(facadePath, "utf-8");
  const sourceFile = ts.createSourceFile(target.file, facade, ts.ScriptTarget.Latest, true);
  const endpoint = sourceFile.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find((declaration) => declaration.name.getText(sourceFile) === target.name);
  if (!endpoint?.initializer || !ts.isCallExpression(endpoint.initializer)) {
    throw new Error(`Missing ${target.file}:${target.name}`);
  }
  expect(endpoint.initializer.expression.getText(sourceFile)).toBe(target.kind);

  const definition = endpoint.initializer.arguments[0];
  if (!definition || !ts.isObjectLiteralExpression(definition)) {
    throw new Error(`Missing definition for ${target.file}:${target.name}`);
  }
  const handlerProperty = definition.properties.find(
    (property) => property.name?.getText(sourceFile) === "handler",
  );
  if (!handlerProperty || !ts.isPropertyAssignment(handlerProperty)) {
    throw new Error(`Missing handler for ${target.file}:${target.name}`);
  }
  if (ts.isArrowFunction(handlerProperty.initializer)) {
    return handlerProperty.initializer.getText(sourceFile);
  }
  if (!ts.isIdentifier(handlerProperty.initializer)) {
    throw new Error(`Unsupported handler reference for ${target.file}:${target.name}`);
  }

  const localHandlerName = handlerProperty.initializer.text;
  let handlerModule: string | undefined;
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
      continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    const imported = bindings.elements.find((element) => element.name.text === localHandlerName);
    if (imported) {
      handlerModule = statement.moduleSpecifier.text;
      break;
    }
  }
  if (!handlerModule) throw new Error(`Cannot resolve ${target.file}:${localHandlerName}`);

  const handlerPath = resolve(dirname(facadePath), `${handlerModule}.ts`);
  const handlerSource = readFileSync(handlerPath, "utf-8");
  const handlerFile = ts.createSourceFile(handlerPath, handlerSource, ts.ScriptTarget.Latest, true);
  const namedHandler = handlerFile.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) && statement.name?.text === localHandlerName,
  );
  if (namedHandler?.body) return namedHandler.body.getText(handlerFile);
  const handlerDeclaration = handlerFile.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find((declaration) => declaration.name.getText(handlerFile) === localHandlerName);
  if (!handlerDeclaration?.initializer || !ts.isArrowFunction(handlerDeclaration.initializer)) {
    throw new Error(`Missing handler owner ${handlerModule}:${localHandlerName}`);
  }
  return handlerDeclaration.initializer.getText(handlerFile);
}

describe("member-owned Convex functions derive identity server-side", () => {
  it("has a strict current-user auth helper with no client-id fallback", () => {
    const src = readConvexFile("authz.ts");
    const helperStart = src.indexOf("export async function requireCurrentClerkUserId");

    expect(helperStart).toBeGreaterThanOrEqual(0);

    const helperBody = src.slice(helperStart, src.indexOf("\n}", helperStart) + 2);

    // State machine guard:
    // signed_out -> Unauthorized
    // authenticated -> identity.subject
    // spoofed_args -> identity.subject, caller-supplied clerkUserId ignored
    expect(helperBody).toContain("getUserIdentity");
    expect(helperBody).toContain("identity?.subject");
    expect(helperBody).toContain("Unauthorized");
    expect(helperBody).not.toContain("clientClerkUserId");
    expect(helperBody).not.toContain("LEGACY_UNVERIFIED_CLIENT_CLERK_ID");
    expect(helperBody).not.toContain("resolveIdentityDecision");
  });

  it.each(MEMBER_OWNED_FUNCTIONS)("$file:$name requires server-derived identity", (target) => {
    const body = extractExportedFunction(target);
    const guard = VERIFIED_MEMBER_FUNCTIONS.some(
      (verified) => verified.file === target.file && verified.name === target.name,
    )
      ? target.file === "playerHistory.ts"
        ? "requireVerifiedMember(ctx, { allowMissing: true })"
        : "requireVerifiedMember(ctx)"
      : target.file === "tournamentParticipation.ts"
        ? "requireRoomEligibleMemberProfile(ctx)"
        : "requireCurrentClerkUserId(ctx)";

    expect(body).toContain(guard);
  });

  it.each(VERIFIED_MEMBER_FUNCTIONS)("$file:$name requires a verified member", (target) => {
    expect(extractExportedFunction(target)).toContain(
      target.file === "playerHistory.ts"
        ? "requireVerifiedMember(ctx, { allowMissing: true })"
        : "requireVerifiedMember(ctx)",
    );
  });
});
