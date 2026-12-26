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

/**
 * The paths drawn inside one swimlane of the layers page: a box inside a group
 * named `packages/` is drawn as `packages/<name>`.
 */
function filesInLane(lane: string): string[] {
	const cells = [
		...page("layers").matchAll(
			/<mxCell id="([^"]+)" value="([^"&]*)[^>]*vertex="1" parent="([^"]+)"/g,
		),
	].map(([, id, value, parent]) => ({ id, value, parent }));
	const byId = new Map(cells.map((cell) => [cell.id, cell]));
	const pathOf = (cell: (typeof cells)[number]): string | undefined => {
		if (cell.parent === lane) {
			return cell.value;
		}
		const group = byId.get(cell.parent as string);
		const folder = group && pathOf(group);
		return folder === undefined ? undefined : `${folder}${cell.value}`;
	};
	return cells
		.filter((cell) => !cell.value?.endsWith("/"))
		.map(pathOf)
		.filter((path) => path !== undefined)
		.sort();
}

/** The files of a folder and of its folders, as paths inside it. */
function filesIn(dir: string): string[] {
	return readdirSync(new URL(dir, root), {
		recursive: true,
		withFileTypes: true,
	})
		.filter((entry) => entry.isFile())
		.map((entry) =>
			`${entry.parentPath}/${entry.name}`.slice(
				new URL(dir, root).pathname.length + 1,
			),
		)
		.sort();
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
	test("draws every adapter in its folder", () => {
		expect(filesInLane("layerAdapters")).toEqual(filesIn("src/adapters"));
	});

	test("draws every port in its folder", () => {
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
