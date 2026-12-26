import { describe, expect, test } from "bun:test";
import {
	leftOutReason,
	type PackOptions,
	relativeToHome,
	summarizePack,
} from "../../../src/domain/home/home";

const DEFAULT: PackOptions = { documents: false, secrets: false, exclude: [] };
const EVERYTHING: PackOptions = {
	documents: true,
	secrets: true,
	exclude: [],
};

describe("leftOutReason", () => {
	test.each([
		".bashrc",
		".config",
		".config/nvim/init.lua",
		".local/share/fonts/a.ttf",
		".cachet",
		".ssh",
		".ssh/id_ed25519.pub",
		".ssh/config",
		".ssh/known_hosts",
		".ssh/known_hosts.old",
		".ssh/authorized_keys",
		".gnupg/pubring.kbx",
	])("takes %s", (path) => {
		expect(leftOutReason(path, DEFAULT)).toBeUndefined();
	});

	test.each([
		".cache",
		".cache/fontconfig",
		".local/share/Trash",
		".local/share/Steam/steamapps",
		".var",
		"snap",
		".npm",
		".bun/install/cache",
		".config/discord/Cache",
		".config/Code/Code Cache",
		".config/BraveSoftware/Brave-Browser/Default/GPUCache",
	])("leaves %s out, the programs rebuild it", (path) => {
		expect(leftOutReason(path, EVERYTHING)).toBe("rebuilt");
	});

	test.each(["Documents", "Images", "projects", "notes.txt"])(
		"leaves %s out without --documents",
		(path) => {
			expect(leftOutReason(path, DEFAULT)).toBe("documents");
			expect(leftOutReason(path, EVERYTHING)).toBeUndefined();
		},
	);

	test.each([
		".ssh/id_ed25519",
		".ssh/id_rsa",
		".ssh/github",
		".ssh/keys.d",
		".gnupg/private-keys-v1.d",
		".gnupg/private-keys-v1.d/ABC.key",
		".gnupg/secring.gpg",
	])("leaves %s out without --secrets", (path) => {
		expect(leftOutReason(path, DEFAULT)).toBe("secrets");
		expect(leftOutReason(path, EVERYTHING)).toBeUndefined();
	});
});

test.each([".config/a\nb", ".config/c\\d", "Documents\\x"])(
	"leaves %p out, tar cannot take its name",
	(path) => {
		expect(leftOutReason(path, EVERYTHING)).toBe("name");
	},
);

describe("leftOutReason with --exclude", () => {
	const options = { ...EVERYTHING, exclude: [".hermes", ".config/nvim"] };

	test.each([".hermes", ".hermes/models/a.bin", ".config/nvim"])(
		"leaves %s out",
		(path) => {
			expect(leftOutReason(path, options)).toBe("excluded");
		},
	);

	test.each([".hermesx", ".config", ".config/nvim-old"])("takes %s", (path) => {
		expect(leftOutReason(path, options)).toBeUndefined();
	});

	test("says excluded before the other reasons", () => {
		expect(leftOutReason(".cache", { ...DEFAULT, exclude: [".cache"] })).toBe(
			"excluded",
		);
	});
});

describe("relativeToHome", () => {
	test.each([
		[".hermes", ".hermes"],
		["./.config/nvim/", ".config/nvim"],
		[".config/../.hermes", ".hermes"],
		["/home/ada/.hermes", ".hermes"],
		["/home/ada//Documents/", "Documents"],
	])("reads %s as %s", (path, relative) => {
		expect(relativeToHome("/home/ada", path)).toBe(relative);
		expect(relativeToHome("/home/ada/", path)).toBe(relative);
	});

	test.each([
		"/etc",
		"/home/adam/x",
		"/home",
		"..",
		"../bob/x",
		".",
		"/home/ada",
	])("refuses %s, which is not inside ~", (path) => {
		expect(() => relativeToHome("/home/ada", path)).toThrow(
			`Cannot exclude ${path}: it is not inside /home/ada`,
		);
	});
});

describe("summarizePack", () => {
	test("takes the folders first, then the files", () => {
		const list = summarizePack(
			{
				folders: [".config", ".config/nvim"],
				files: [
					{ path: ".bashrc", size: 1 },
					{ path: ".config/nvim/init.lua", size: 1 },
				],
				skipped: [],
				unreadable: [],
			},
			DEFAULT,
		);

		expect(list.members).toEqual([
			".config",
			".config/nvim",
			".bashrc",
			".config/nvim/init.lua",
		]);
	});

	test("totals the files and groups their sizes, biggest first", () => {
		const list = summarizePack(
			{
				folders: [],
				files: [
					{ path: ".bashrc", size: 10 },
					{ path: ".config/nvim/init.lua", size: 300 },
					{ path: ".config/nvim/lua/plugins.lua", size: 200 },
					{ path: ".config/fish/config.fish", size: 10 },
					{ path: ".local/share/fonts/a.ttf", size: 1000 },
					{ path: ".local/bin/tool", size: 50 },
					{ path: ".config/user-dirs.dirs", size: 5 },
				],
				skipped: [],
				unreadable: [],
			},
			DEFAULT,
		);

		expect(list.files).toBe(7);
		expect(list.size).toBe(1575);
		expect(list.groups).toEqual([
			{ path: ".local/share/fonts", size: 1000 },
			{ path: ".config/nvim", size: 500 },
			{ path: ".local", size: 50 },
			{ path: ".bashrc", size: 10 },
			{ path: ".config/fish", size: 10 },
			{ path: ".config/user-dirs.dirs", size: 5 },
		]);
	});

	test("says why each skipped path stays out, and keeps the unreadable ones", () => {
		const list = summarizePack(
			{
				folders: [],
				files: [],
				skipped: [".cache", ".ssh/id_ed25519", "Documents"],
				unreadable: [".locked"],
			},
			DEFAULT,
		);

		expect(list).toEqual({
			members: [],
			files: 0,
			size: 0,
			groups: [],
			leftOut: [
				{ path: ".cache", reason: "rebuilt" },
				{ path: ".ssh/id_ed25519", reason: "secrets" },
				{ path: "Documents", reason: "documents" },
			],
			unreadable: [".locked"],
		});
	});
});
