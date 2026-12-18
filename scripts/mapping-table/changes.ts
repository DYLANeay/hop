/** Names of each column of a table, by the manager in its header. */
function namesByManager(table: string): Map<string, Set<string>> {
	const [header = "", ...lines] = table.trimEnd().split("\n");
	const columns = header.split("\t").map((manager) => ({
		manager,
		names: new Set<string>(),
	}));
	for (const line of lines) {
		line.split("\t").forEach((name, column) => {
			if (name) columns[column]?.names.add(name);
		});
	}
	return new Map(columns.map(({ manager, names }) => [manager, names]));
}

/** Body of the refresh pull request: the names that a new table no longer has, by manager. */
export function describeChanges(before: string, after: string): string {
	const kept = namesByManager(after);
	const lost = [...namesByManager(before)].flatMap(([manager, names]) => {
		const gone = [...names].filter((name) => !kept.get(manager)?.has(name));
		return gone.length ? [{ manager, gone }] : [];
	});
	const count = lost.reduce((total, { gone }) => total + gone.length, 0);
	const entries = (table: string) => table.trimEnd().split("\n").length - 1;

	return [
		"The mapping table, generated again from the repositories of the six managers.",
		"",
		`- Entries: ${entries(before)} before, ${entries(after)} after`,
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
