import { afterEach } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/**
 * Gives new folders, each holding the given files with their content. Every folder is
 * removed after each test of the file that calls this.
 */
export function temporaryFolders(): (files?: Record<string, string>) => string {
	const created: string[] = [];
	afterEach(() => {
		for (const folder of created.splice(0)) {
			rmSync(folder, { recursive: true, force: true });
		}
	});
	return (files = {}) => {
		const folder = mkdtempSync(join(tmpdir(), "hop-test-"));
		created.push(folder);
		for (const [path, content] of Object.entries(files)) {
			mkdirSync(dirname(join(folder, path)), { recursive: true });
			writeFileSync(join(folder, path), content);
		}
		return folder;
	};
}
