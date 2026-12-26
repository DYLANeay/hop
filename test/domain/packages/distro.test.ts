import { describe, expect, test } from "bun:test";
import {
	identifyDistro,
	parseOsRelease,
} from "../../../src/domain/packages/distro";
import { readFixture } from "../../fixtures";

describe("parseOsRelease", () => {
	test("reads the id and the pretty name of Arch Linux", () => {
		expect(parseOsRelease(readFixture("os-release-arch.txt"))).toEqual({
			id: "arch",
			name: "Arch Linux",
			like: [],
		});
	});

	test("reads ID_LIKE of openSUSE Tumbleweed and keeps its comments out", () => {
		expect(parseOsRelease(readFixture("os-release-opensuse.txt"))).toEqual({
			id: "opensuse-tumbleweed",
			name: "openSUSE Tumbleweed",
			like: ["opensuse", "suse"],
		});
	});

	test("keeps a # inside a quoted value", () => {
		expect(
			parseOsRelease('PRETTY_NAME="Distro #1"\n# ID=commented\nID=real'),
		).toEqual({
			id: "real",
			name: "Distro #1",
			like: [],
		});
	});

	test("reads unquoted and single-quoted values", () => {
		expect(
			parseOsRelease("ID=void\nNAME='Void Linux'\nEMPTY=\nNOT A VALUE"),
		).toEqual({
			id: "void",
			name: "Void Linux",
			like: [],
		});
	});

	test("keeps the first value of a duplicated key", () => {
		expect(parseOsRelease("ID=fedora\nID=arch")).toEqual({
			id: "fedora",
			name: "fedora",
			like: [],
		});
	});

	test("keeps a = inside an unquoted value", () => {
		expect(parseOsRelease("ID=x\nPRETTY_NAME=A=B").name).toBe("A=B");
	});

	test("reads ID_LIKE separated by several spaces and tabs", () => {
		expect(
			parseOsRelease("ID=tumbleweed-microos\nID_LIKE= opensuse \t suse  ").like,
		).toEqual(["opensuse", "suse"]);
	});

	test("treats an empty ID like a missing ID", () => {
		expect(() => identifyDistro(parseOsRelease("ID=\nNAME=Mystery"))).toThrow(
			"Unsupported distribution: (no ID)",
		);
	});

	test("tolerates Windows line endings", () => {
		expect(
			parseOsRelease('ID=arch\r\nPRETTY_NAME="Arch Linux"\r\nID_LIKE=\r\n'),
		).toEqual({
			id: "arch",
			name: "Arch Linux",
			like: [],
		});
	});
});

describe("identifyDistro", () => {
	const KNOWN_DISTROS = [
		["os-release-arch.txt", "arch", "pacman"],
		["os-release-debian.txt", "debian", "apt"],
		["os-release-fedora.txt", "fedora", "dnf"],
		["os-release-opensuse.txt", "opensuse-tumbleweed", "zypper"],
		["os-release-alpine.txt", "alpine", "apk"],
		["os-release-void.txt", "void", "xbps"],
	] as const;

	test.each(KNOWN_DISTROS)("resolves %s", (fixture, id, packageManager) => {
		expect(identifyDistro(parseOsRelease(readFixture(fixture)))).toEqual({
			id,
			name: expect.any(String),
			packageManager,
		});
	});

	test("resolves a derivative through ID_LIKE", () => {
		const osRelease = parseOsRelease(readFixture("os-release-ubuntu.txt"));

		expect(osRelease.like).toEqual(["debian"]);
		expect(identifyDistro(osRelease).packageManager).toBe("apt");
	});

	test("resolves a derivative through the second value of ID_LIKE", () => {
		const osRelease = parseOsRelease("ID=rhel-clone\nID_LIKE=rhel fedora");

		expect(identifyDistro(osRelease).packageManager).toBe("dnf");
	});

	test("throws for a distribution it does not know", () => {
		expect(() => identifyDistro(parseOsRelease("ID=plan9"))).toThrow(
			"Unsupported distribution: plan9",
		);
	});

	test("throws when the file has no ID", () => {
		expect(() => identifyDistro(parseOsRelease(""))).toThrow(
			"Unsupported distribution: (no ID)",
		);
	});

	test("resolves an enterprise Linux by its own ID", () => {
		expect(identifyDistro(parseOsRelease("ID=rhel")).packageManager).toBe(
			"dnf",
		);
	});

	test("throws when ID_LIKE has no known distribution either", () => {
		expect(() =>
			identifyDistro(parseOsRelease("ID=plan9\nID_LIKE=plan9front")),
		).toThrow("Unsupported distribution: plan9");
	});

	test.each(["toString", "__proto__"])(
		"throws for an ID that collides with Object.prototype (%s)",
		(id) => {
			expect(() => identifyDistro(parseOsRelease(`ID=${id}`))).toThrow(
				`Unsupported distribution: ${id}`,
			);
		},
	);
});
