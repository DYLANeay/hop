import { afterEach, describe, expect, test } from "bun:test";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHomeReader } from "../../src/adapters/home-reader";

const temporaryDirectories: string[] = [];
afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

/** A temporary home holding these files, each with its content. */
function home(files: Record<string, string>): string {
	const directory = mkdtempSync(join(tmpdir(), "hop-home-"));
	temporaryDirectories.push(directory);
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(join(directory, path, ".."), { recursive: true });
		writeFileSync(join(directory, path), content);
	}
	return directory;
}

const isRoot = process.getuid?.() === 0;

describe("home reader", () => {
	test("lists the files with their size, sorted, relative to the home", async () => {
		const directory = home({
			".config/nvim/init.lua": "12345",
			".bashrc": "x",
			"Documents/cv.pdf": "pdf",
		});

		expect(await createHomeReader(directory).list(() => false)).toEqual({
			folders: [".config", ".config/nvim", "Documents"],
			files: [
				{ path: ".bashrc", size: 1 },
				{ path: ".config/nvim/init.lua", size: 5 },
				{ path: "Documents/cv.pdf", size: 3 },
			],
			skipped: [],
			unreadable: [],
		});
	});

	test("does not enter a skipped folder", async () => {
		const directory = home({ ".cache/a/b": "x", ".bashrc": "x" });
		const asked: string[] = [];

		const listing = await createHomeReader(directory).list((path) => {
			asked.push(path);
			return path === ".cache";
		});

		expect(asked).toEqual([".bashrc", ".cache"]);
		expect(listing.folders).toEqual([]);
		expect(listing.files).toEqual([{ path: ".bashrc", size: 1 }]);
		expect(listing.skipped).toEqual([".cache"]);
	});

	test("lists a link without following it", async () => {
		const directory = home({});
		symlinkSync("/etc", join(directory, ".etc"));

		expect((await createHomeReader(directory).list(() => false)).files).toEqual(
			[{ path: ".etc", size: 4 }],
		);
	});

	test.skipIf(isRoot)("reports a folder it cannot read", async () => {
		const directory = home({ ".locked/key": "x", ".bashrc": "x" });
		chmodSync(join(directory, ".locked"), 0o000);

		const listing = await createHomeReader(directory).list(() => false);
		chmodSync(join(directory, ".locked"), 0o755);

		expect(listing.folders).toEqual([]);
		expect(listing.files).toEqual([{ path: ".bashrc", size: 1 }]);
		expect(listing.unreadable).toEqual([".locked"]);
	});

	test.skipIf(isRoot)("reports a file it cannot read", async () => {
		const directory = home({ ".netrc": "x", ".bashrc": "x" });
		chmodSync(join(directory, ".netrc"), 0o000);

		const listing = await createHomeReader(directory).list(() => false);

		expect(listing.files).toEqual([{ path: ".bashrc", size: 1 }]);
		expect(listing.unreadable).toEqual([".netrc"]);
	});

	test("fails clearly when the home itself is missing", async () => {
		const missing = join(home({}), "missing");

		await expect(createHomeReader(missing).list(() => false)).rejects.toThrow(
			`Cannot read ${missing}`,
		);
	});
});
