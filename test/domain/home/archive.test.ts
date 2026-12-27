import { describe, expect, test } from "bun:test";
import {
	type ArchiveEntry,
	checkArchive,
} from "../../../src/domain/home/archive";

const SNAPSHOT: ArchiveEntry = { path: "hop.json", type: "file", target: "" };

function file(path: string): ArchiveEntry {
	return { path, type: "file", target: "" };
}

function link(path: string, target: string): ArchiveEntry {
	return { path, type: "link", target };
}

describe("checkArchive", () => {
	test("accepts what hop pack writes, links to anywhere included", () => {
		expect(() =>
			checkArchive([
				SNAPSHOT,
				{ path: "home/.ssh/", type: "folder", target: "" },
				file("home/.ssh/config"),
				file("home/.bashrc"),
				link("home/.config/nvim", "/home/old/dotfiles/nvim"),
				link("home/.profile", "../etc/profile"),
				{ path: "home/.bash_login", type: "hardlink", target: "home/.bashrc" },
				{
					path: "home/.bash_profile",
					type: "hardlink",
					target: "home/.profile",
				},
			]),
		).not.toThrow();
	});

	test("refuses an archive without hop.json", () => {
		expect(() => checkArchive([file("home/.bashrc")])).toThrow(
			"Invalid archive: it holds no hop.json",
		);
	});

	test("refuses a member outside home/", () => {
		expect(() => checkArchive([SNAPSHOT, file("etc/passwd")])).toThrow(
			"Invalid archive: etc/passwd is outside home/",
		);
	});

	test.each([
		["/etc/passwd", "Unsafe archive: /etc/passwd is absolute"],
		["/home/.bashrc", "Unsafe archive: /home/.bashrc is absolute"],
		[
			"home/../etc/passwd",
			"Unsafe archive: home/../etc/passwd goes up with ..",
		],
		["home/a/../../x", "Unsafe archive: home/a/../../x goes up with .."],
	])("refuses %s", (path, message) => {
		expect(() => checkArchive([SNAPSHOT, file(path)])).toThrow(message);
	});

	test("refuses a member inside a link of the archive, wherever the link is", () => {
		expect(() =>
			checkArchive([
				SNAPSHOT,
				file("home/.ssh/authorized_keys"),
				link("home/.ssh", "/root/.ssh"),
			]),
		).toThrow(
			"Unsafe archive: home/.ssh/authorized_keys is inside the link home/.ssh",
		);
	});

	test.each([
		["something that is not before it", [], "/etc/shadow"],
		["hop.json", [], "hop.json"],
		[
			"a folder",
			[{ path: "home/.config/", type: "folder" as const, target: "" }],
			"home/.config",
		],
	])("refuses a hard link to %s", (_, before, target) => {
		expect(() =>
			checkArchive([
				SNAPSHOT,
				...before,
				{ path: "home/.bashrc", type: "hardlink", target },
			]),
		).toThrow(
			`Unsafe archive: home/.bashrc is a hard link to ${target}, which is not a file or a link of home/ before it`,
		);
	});

	test("refuses devices and fifos", () => {
		expect(() =>
			checkArchive([
				SNAPSHOT,
				{ path: "home/fifo", type: "other", target: "" },
			]),
		).toThrow("Unsafe archive: home/fifo is not a file, a folder or a link");
	});
});
