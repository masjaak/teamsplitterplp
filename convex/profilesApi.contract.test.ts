import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Captured from canonical profiles.ts before decomposition. Update only with an
// explicit reviewed API change; moving internal owners must preserve this surface.
const contract = JSON.parse(readFileSync("convex/fixtures/profiles-api-contract.json", "utf8"));
const source = readFileSync("convex/profiles.ts", "utf8");
const ast = ts.createSourceFile("profiles.ts", source, ts.ScriptTarget.Latest, true);
const printer = ts.createPrinter({ removeComments: true });
const print = (node: ts.Node) => printer.printNode(ts.EmitHint.Unspecified, node, ast);
const registrations: Record<string, { kind: string; args: string }> = {};
const exportedNames: string[] = [];
let reviewStatusValidator: string | undefined;

for (const statement of ast.statements) {
  if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
    exportedNames.push(...statement.exportClause.elements.map(element => element.name.text));
  }
  if (ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
    if (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) exportedNames.push(statement.name!.text);
    if (ts.isVariableStatement(statement)) exportedNames.push(...statement.declarationList.declarations.map(declaration => declaration.name.getText(ast)));
  }
  if (!ts.isVariableStatement(statement)) continue;
  for (const declaration of statement.declarationList.declarations) {
    const initializer = declaration.initializer;
    if (!initializer) continue;
    const name = declaration.name.getText(ast);
    if (name === "reviewStatusValidator") reviewStatusValidator = print(initializer);
    if (!ts.isCallExpression(initializer) || !["query", "mutation"].includes(initializer.expression.getText(ast))) continue;
    const definition = initializer.arguments[0];
    if (!ts.isObjectLiteralExpression(definition)) continue;
    const args = definition.properties.find(property => property.name?.getText(ast) === "args");
    if (!args || !ts.isPropertyAssignment(args)) continue;
    registrations[name] = { kind: initializer.expression.getText(ast), args: print(args.initializer) };
  }
}

describe("profile facade API compatibility", () => {
  it("retains all registered endpoint names, kinds and validators", () => {
    expect(registrations).toEqual(contract.registrations);
  });
  it("retains existing helper, DTO and enum exports", () => {
    expect(exportedNames.sort()).toEqual(contract.exports);
  });
  it("retains the referenced review status validator", () => {
    expect(reviewStatusValidator).toBe(contract.reviewStatusValidator);
  });
});
