import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Real command output recorded in Docker containers, see test/fixtures/README.md. */
export function readFixture(name: string): string {
	return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}

/** The path of a fixture, for the files that hop reads itself. */
export function fixturePath(name: string): string {
	return fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
}
