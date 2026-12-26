import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';

/** Every file of code in a folder. */
export const inside = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? inside(`${folder}/${entry.name}`) : /\.tsx?$/.test(entry.name) ? [`${folder}/${entry.name}`] : []);

/** What a person can read in a file: the texts between tags and between quotes, not the code around them. */
export function shown(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS), found: { text: string; line: number }[] = [];
  const visit = (node: ts.Node) => {
    // Imports, queries to the database and the messages of the console are not on the screen, and «Registro» puts its own words to the codes of the audit.
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTaggedTemplateExpression(node) || (ts.isCallExpression(node) && /^(console\.|writeSecurityAuditLog$)/.test(node.expression.getText()))) return;
    const between = ts.isJsxText(node), quoted = ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
    const text = between || quoted ? node.text.replace(/\s+/g, ' ') : '';
    // A code word like «paused» or «stock» has no spaces and no capital letter.
    if (text.trim() && (between || /\s|^[A-ZÁÉÍÓÚÑ¿¡]/.test(text))) found.push({ text, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1 });
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The texts of some files that carry a word, each with its place. */
export const saying = (files: string[], words: RegExp) => files.flatMap((file) => shown(file).filter(({ text }) => words.test(` ${text}`)).map(({ text, line }) => `${file}:${line} ${text.trim()}`));
