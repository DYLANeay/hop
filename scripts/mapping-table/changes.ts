import { parseTable } from "../../src/domain/packages/mapping";
import { PACKAGE_MANAGERS } from "../../src/domain/packages/types";

/** Body of the refresh pull request: the names that a new table no longer has, by manager. */
export function describeChanges(before: string, after: string): string {
	const [old, current] = [parseTable(before), parseTable(after)];
	const lost = PACKAGE_MANAGERS.flatMap((manager) => {
		const kept = new Set(current.map((entry) => entry[manager]));
		const gone = [...new Set(old.map((entry) => entry[manager]))].filter(
			(name) => name !== undefined && !kept.has(name),
		);
		return gone.length ? [{ manager, gone }] : [];
	});
	const count = lost.reduce((total, { gone }) => total + gone.length, 0);

	return [
		"The mapping table, generated again from the repositories of the six managers.",
		"",
		`- Entries: ${old.length} before, ${current.length} after`,
		count
			? `- ${count} names disappear: hop no longer knows them, check that each package was removed or renamed`
			: "- No name disappears",
		...lost.map(
			({ manager, gone }) =>
				`  - ${manager}: ${gone.map((name) => `\`${name}\``).join(", ")}`,
		),
		"",
	].join("\n");
}

if (import.meta.main) {
	const [before, after] = Bun.argv.slice(2);
	if (!before || !after) {
		throw new Error("usage: bun changes.ts <table before> <table after>");
	}
	process.stdout.write(
		describeChanges(
			await Bun.file(before).text(),
			await Bun.file(after).text(),
		),
	);
}
