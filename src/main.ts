import { createBunCommandRunner } from "./adapters/bun-command-runner";
import { runCli } from "./adapters/cli";
import { MAPPING_TABLE } from "./adapters/mapping-table";
import { createOsReleaseDetector } from "./adapters/os-release-reader";
import { createPackageLister } from "./adapters/package-lister";
import { createDetectUseCase } from "./application/detect";
import { createExportUseCase } from "./application/export";
import { createMapUseCase } from "./application/map";
import { createPlanUseCase } from "./application/plan";

const runner = createBunCommandRunner();
const detector = createOsReleaseDetector(runner);
const lister = createPackageLister(runner);

process.exitCode = await runCli(process.argv.slice(2), {
	detect: createDetectUseCase(detector, lister),
	map: createMapUseCase(detector, lister, MAPPING_TABLE),
	export: createExportUseCase(detector, lister),
	plan: createPlanUseCase(detector, lister, MAPPING_TABLE),
});
