import { describe, expect, test } from "bun:test";
import { describeChanges } from "../../scripts/mapping-table/changes";

const table = (...lines: string[]) =>
	["pacman\tapt\tdnf", ...lines].join("\n").concat("\n");

describe("describeChanges", () => {
	test("says that no name disappears", () => {
		const before = table("jq\tjq\tjq");
		const after = table("jq\tjq\tjq", "gh\tgh\tgh");

		expect(describeChanges(before, after)).toBe(
			[
				"The mapping table, generated again from the repositories of the six managers.",
				"",
				"- Entries: 1 before, 2 after",
				"- No name disappears",
				"",
			].join("\n"),
		);
	});

	test("lists the names that disappear, by manager", () => {
		const before = table("jq\tjq\tjq", "fd\tfd-find\tfd-find", "gh\tgh\tgh");
		const after = table("jq\tjq\tjq", "fd\t\tfd-find");

		expect(describeChanges(before, after)).toContain(
			[
				"- Entries: 3 before, 2 after",
				"- 4 names disappear: hop no longer knows them, check that each package was removed or renamed",
				"  - pacman: `gh`",
				"  - apt: `fd-find`, `gh`",
				"  - dnf: `gh`",
			].join("\n"),
		);
	});

	test("a name that moves to another line is not lost", () => {
		const before = table("gh\tgh\t", "\t\tgh");
		const after = table("gh\tgh\tgh");

		expect(describeChanges(before, after)).toContain("- No name disappears");
	});

	test("a name is lost for its own manager, even when another one has it", () => {
		const before = table("\tbluez-utils\t");
		const after = table("bluez-utils\t\t");

		expect(describeChanges(before, after)).toContain("  - apt: `bluez-utils`");
	});
});
