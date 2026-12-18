import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const drawio = readFileSync(
	new URL("docs/architecture/architecture.drawio", root),
	"utf8",
);

function page(name: string): string {
	return (
		drawio.match(
			new RegExp(`<diagram [^>]*name="${name}">([\\s\\S]*?)</diagram>`),
		)?.[1] ?? ""
	);
}

/** File names drawn inside one swimlane of the layers page. */
function filesInLane(lane: string): string[] {
	const cells = page("layers").matchAll(/<mxCell [^>]*value="([^"&]+)[^>]*>/g);
	return [...cells]
		.filter(
			([cell]) =>
				cell.includes(`parent="${lane}"`) && cell.includes('vertex="1"'),
		)
		.map(([, value]) => value as string)
		.sort();
}

function filesIn(dir: string): string[] {
	return readdirSync(new URL(dir, root)).sort();
}

/** Functions, interfaces and types that the files of a folder export. */
function exportsOf(dir: string): string[] {
	return filesIn(dir)
		.flatMap((file) => [
			...readFileSync(new URL(`${dir}/${file}`, root), "utf8").matchAll(
				/^export (?:async )?(?:function|interface|type) (\w+)/gm,
			),
		])
		.map(([, name]) => name as string);
}

describe("architecture diagram, layers page", () => {
	test("draws every adapter", () => {
		expect(filesInLane("layerAdapters")).toEqual(filesIn("src/adapters"));
	});

	test("draws every port", () => {
		expect(filesInLane("layerPorts")).toEqual(filesIn("src/ports"));
	});

	test("draws every data file", () => {
		expect(filesInLane("layerData")).toEqual(filesIn("src/data"));
	});

	test("draws every script", () => {
		expect(filesInLane("layerScripts")).toEqual(
			filesIn("scripts/mapping-table"),
		);
	});
});

describe("architecture diagram, class page", () => {
	test("draws every export of the domain, the ports and the application", () => {
		const drawn = [...page("class").matchAll(/<mxCell id="class-(\w+)"/g)].map(
			([, name]) => name,
		);
		const exported = ["src/domain", "src/ports", "src/application"].flatMap(
			exportsOf,
		);

		expect(drawn.sort()).toEqual(exported.sort());
	});
});
