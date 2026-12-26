import type { Distro } from "../../domain/packages/types";

export interface DistroDetector {
	detect(): Promise<Distro>;
}
