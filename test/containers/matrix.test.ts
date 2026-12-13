import { expect, test } from "bun:test";
import { join } from "node:path";
import { DISTROS } from "./distros";

/** Not a container test: runs with `bun test`, so a forgotten distribution fails without Docker. */
test("the CI matrix runs every distribution of the container tests", async () => {
	const workflow = Bun.YAML.parse(
		await Bun.file(
			join(import.meta.dir, "../../.github/workflows/ci.yml"),
		).text(),
	) as {
		jobs: { containers: { strategy: { matrix: { distro: string[] } } } };
	};

	expect(workflow.jobs.containers.strategy.matrix.distro.toSorted()).toEqual(
		Object.keys(DISTROS).toSorted(),
	);
});
