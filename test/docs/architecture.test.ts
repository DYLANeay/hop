import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

const drawio = readFileSync(
	new URL("../../docs/architecture/architecture.drawio", import.meta.url),
	"utf8",
);

/** File names drawn inside one swimlane of the layers page. */
function filesInLane(lane: string): string[] {
	const page = drawio.match(
		/<diagram [^>]*name="layers">([\s\S]*?)<\/diagram>/,
	);
	const cells =
		page?.[1]?.matchAll(/<mxCell [^>]*value="([^"&]+)[^>]*>/g) ?? [];
	return [...cells]
		.filter(
			([cell]) =>
				cell.includes(`parent="${lane}"`) && cell.includes('vertex="1"'),
		)
		.map(([, value]) => value as string)
		.sort();
}

function filesIn(dir: string): string[] {
	return readdirSync(new URL(`../../src/${dir}`, import.meta.url)).sort();
}

describe("architecture diagram, layers page", () => {
	test("draws every adapter", () => {
		expect(filesInLane("layerAdapters")).toEqual(filesIn("adapters"));
	});

	test("draws every port", () => {
		expect(filesInLane("layerPorts")).toEqual(filesIn("ports"));
	});
});
