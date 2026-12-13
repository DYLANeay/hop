import { readFileSync } from "node:fs";

/** Real command output recorded in Docker containers, see test/fixtures/README.md. */
export function readFixture(name: string): string {
	return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
}
