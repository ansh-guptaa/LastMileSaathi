import type { Location } from "../../domain/types";
import type { IndiaAdminSelection } from "../../domain/indiaAdmin";
import { localApi } from "./api";

export const resolveIndiaAdminLocation = (selection: IndiaAdminSelection) =>
  localApi<Location>("/locations/resolve", { method: "POST", body: JSON.stringify(selection), timeoutMs: 15_000 });
