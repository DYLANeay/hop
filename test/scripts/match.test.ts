import { describe, expect, test } from "bun:test";
import {
	buildTable,
	parseFacts,
	type Repositories,
} from "../../scripts/mapping-table/match";
import {
	PACKAGE_MANAGERS,
	type PackageManager,
} from "../../src/domain/packages/types";

/** Builds the table of repositories given as `name site command...` lines. */
function tableOf(packages: Partial<Record<PackageManager, string[]>>) {
	const repositories = Object.fromEntries(
		PACKAGE_MANAGERS.map((manager) => [
			manager,
			parseFacts(
				(packages[manager] ?? [])
					.flatMap((line) => {
						const [name, site, ...commands] = line.split(" ");
						return [
							`site ${name} ${site === "-" ? "-" : `https://${site}`}`,
							...commands.map((command) => `command ${name} ${command}`),
						];
					})
					.join("\n"),
			),
		]),
	) as Repositories;
	return buildTable(repositories);
}

describe("buildTable", () => {
	test("links the same name with the same site", () => {
		expect(
			tableOf({ pacman: ["htop htop.dev"], apt: ["htop htop.dev/about"] }),
		).toEqual([{ pacman: "htop", apt: "htop" }]);
	});

	test("links the same name with another site when they share a command", () => {
		expect(
			tableOf({ pacman: ["jq jqlang.org jq"], apt: ["jq stedolan.net jq"] }),
		).toEqual([{ pacman: "jq", apt: "jq" }]);
	});

	test("does not trust a same name alone", () => {
		expect(
			tableOf({
				pacman: ["dragon kde.org/dragon dragon"],
				apt: ["dragon github.com/mwh/dragon dnd"],
			}),
		).toEqual([]);
	});

	test("ignores capitals in names", () => {
		expect(
			tableOf({
				pacman: ["imagemagick imagemagick.org magick"],
				dnf: ["ImageMagick imagemagick.org magick"],
			}),
		).toEqual([{ pacman: "imagemagick", dnf: "ImageMagick" }]);
	});

	test("knows how each distribution names its libraries", () => {
		const site = "github.com/python-pillow/pillow";

		expect(
			tableOf({
				pacman: [
					`python-pillow ${site}`,
					"perl-json metacpan.org/release/json",
				],
				apt: [
					`python3-pillow ${site}`,
					"libjson-perl metacpan.org/release/json",
				],
				apk: [`py3-pillow ${site}`],
			}),
		).toEqual([
			{ pacman: "perl-json", apt: "libjson-perl" },
			{ pacman: "python-pillow", apt: "python3-pillow", apk: "py3-pillow" },
		]);
	});

	test("finds another name by command and site", () => {
		expect(
			tableOf({
				pacman: ["networkmanager networkmanager.dev nmcli nmtui"],
				apt: ["network-manager networkmanager.dev nmcli nmtui"],
			}),
		).toEqual([{ pacman: "networkmanager", apt: "network-manager" }]);
	});

	test("does not take another software with the same command", () => {
		expect(
			tableOf({
				pacman: ["bitwarden-cli github.com/bitwarden/clients bw"],
				apt: ["bundlewrap bundlewrap.org bw"],
			}),
		).toEqual([]);
	});

	test("does not take another software of the same author", () => {
		expect(
			tableOf({
				pacman: ["darkhttpd unix4lyfe.org/darkhttpd darkhttpd"],
				apt: ["darkstat unix4lyfe.org/darkstat darkstat"],
			}),
		).toEqual([]);
	});

	test("accepts a name with another site when a third distribution confirms it", () => {
		expect(
			tableOf({
				pacman: ["github-cli github.com/cli/cli gh"],
				apt: ["gh cli.github.com gh"],
				dnf: ["gh github.com/cli/cli gh"],
			}),
		).toEqual([{ pacman: "github-cli", apt: "gh", dnf: "gh" }]);
	});

	test("keeps only the links that work both ways", () => {
		// Both Arch packages find network-manager, which only finds the first one back.
		expect(
			tableOf({
				pacman: [
					"networkmanager networkmanager.dev nmcli nmtui",
					"nm-extra networkmanager.dev nmtui",
				],
				apt: ["network-manager networkmanager.dev nmcli nmtui"],
			}),
		).toEqual([{ pacman: "networkmanager", apt: "network-manager" }]);
	});

	test("keeps the usual name when a distribution splits a software", () => {
		expect(
			tableOf({
				pacman: ["vim vim.org vim"],
				apt: ["vim vim.org vim", "vim-runtime vim.org vim"],
			}),
		).toEqual([{ pacman: "vim", apt: "vim" }]);
	});

	test("writes nothing when two packages are as likely", () => {
		expect(
			tableOf({
				pacman: ["pipx pipx.org pipx"],
				zypper: [
					"python313-pipx pipx.org pipx",
					"python314-pipx pipx.org pipx",
				],
			}),
		).toEqual([]);
	});

	test("leaves system packages out", () => {
		expect(
			tableOf({ pacman: ["linux kernel.org"], xbps: ["linux kernel.org"] }),
		).toEqual([]);
	});

	test("leaves out a software that a single manager has", () => {
		expect(tableOf({ pacman: ["yay github.com/Jguer/yay yay"] })).toEqual([]);
	});

	test("gives the same order whatever the order of the repositories", () => {
		const lines = ["a a.org a", "b b.org b", "c c.org c"];

		expect(tableOf({ pacman: lines, apt: lines })).toEqual(
			tableOf({ pacman: lines.toReversed(), apt: lines.toReversed() }),
		);
	});
});
