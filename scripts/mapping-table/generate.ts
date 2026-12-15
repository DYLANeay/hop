import { join } from "node:path";
import {
	type MappingEntry,
	PACKAGE_MANAGERS,
	type PackageManager,
} from "../../src/domain/types";
import { buildTable, parseFacts, type Repositories } from "./match";
import { type Source, SOURCES, UBUNTU } from "./repositories";

const OUTPUT = join(import.meta.dir, "../../src/data/generated-table.tsv");

/** Far below every real repository: fewer means that the collection went wrong. */
const FEWEST_PACKAGES = 5_000;

async function collect({ image, script }: Source) {
	const child = Bun.spawn(
		["docker", "run", "--rm", image, "sh", "-c", script],
		{
			stdout: "pipe",
			stderr: "pipe",
		},
	);
	const [output, errors, exitCode] = await Promise.all([
		child.stdout.text(),
		child.stderr.text(),
		child.exited,
	]);
	const repository = parseFacts(output);
	if (exitCode !== 0 || repository.names.size < FEWEST_PACKAGES) {
		throw new Error(
			`${image}: exit code ${exitCode}, ${repository.names.size} packages\n${errors.slice(-2000)}`,
		);
	}
	console.log(`${image}: ${repository.names.size} packages`);
	return repository;
}

const [ubuntu, ...found] = await Promise.all([
	collect(UBUNTU),
	...PACKAGE_MANAGERS.map(async (manager) => {
		const repository = await collect(SOURCES[manager]);
		if (repository.commands.size < FEWEST_PACKAGES) {
			throw new Error(
				`${SOURCES[manager].image}: only ${repository.commands.size} packages with a command`,
			);
		}
		return [manager, repository] as const;
	}),
]);
const repositories = Object.fromEntries(found) as Repositories;

const table = buildTable(repositories)
	.map(
		({ apt, ...entry }): MappingEntry =>
			apt && ubuntu.names.has(apt) ? { ...entry, apt } : entry,
	)
	.filter((entry) => Object.keys(entry).length > 1);

const line = (cells: string[]) => `${cells.join("\t").trimEnd()}\n`;
const cells = (entry: MappingEntry) =>
	PACKAGE_MANAGERS.map((manager: PackageManager) => entry[manager] ?? "");
await Bun.write(
	OUTPUT,
	[[...PACKAGE_MANAGERS], ...table.map(cells)].map(line).join(""),
);
console.log(`${table.length} entries written to ${OUTPUT}`);
