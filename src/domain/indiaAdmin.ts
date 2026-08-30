export interface IndiaSubdistrict {
  readonly code: string;
  readonly name: string;
  readonly localName?: string;
}

export interface IndiaDistrict {
  readonly code: string;
  readonly name: string;
  readonly localName?: string;
  readonly subdistricts: readonly IndiaSubdistrict[];
}

export interface IndiaState {
  readonly code: string;
  readonly name: string;
  readonly localName?: string;
  readonly districts: readonly IndiaDistrict[];
}

export interface IndiaAdminSelection {
  readonly stateCode: string;
  readonly stateName: string;
  readonly districtCode: string;
  readonly districtName: string;
  readonly subdistrictCode: string;
  readonly subdistrictName: string;
}

const cells = (line: string) => {
  const values: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') { value += '"'; index += 1; }
      else quoted = !quoted;
    } else if (character === "," && !quoted) {
      values.push(value.trim()); value = "";
    } else value += character;
  }
  values.push(value.trim());
  return values;
};

/** Parses the Local Government Directory extract uploaded with the app. */
export function parseIndiaAdminCsv(raw: string): readonly IndiaState[] {
  const rows = raw.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const header = cells(rows.shift() ?? "");
  const column = new Map(header.map((name, index) => [name, index]));
  const required = ["state_code", "state_name_english", "district_code", "district_name_english", "subdistrict_code", "subdistrict_name_english"];
  if (required.some((name) => !column.has(name))) throw new Error("The India administrative CSV has an unsupported header.");

  type MutableDistrict = { code: string; name: string; localName?: string; subdistricts: Map<string, IndiaSubdistrict> };
  type MutableState = { code: string; name: string; localName?: string; districts: Map<string, MutableDistrict> };
  const states = new Map<string, MutableState>();
  const read = (row: readonly string[], name: string) => row[column.get(name)!]?.trim() ?? "";
  for (const line of rows) {
    const row = cells(line);
    const stateCode = read(row, "state_code");
    const stateName = read(row, "state_name_english");
    const districtCode = read(row, "district_code");
    const districtName = read(row, "district_name_english");
    const subdistrictCode = read(row, "subdistrict_code");
    const subdistrictName = read(row, "subdistrict_name_english");
    if (!stateCode || !stateName || !districtCode || !districtName || !subdistrictCode || !subdistrictName) continue;
    const state = states.get(stateCode) ?? { code: stateCode, name: stateName, localName: read(row, "state_name_local") || undefined, districts: new Map() };
    states.set(stateCode, state);
    const district = state.districts.get(districtCode) ?? { code: districtCode, name: districtName, localName: read(row, "district_name_local") || undefined, subdistricts: new Map() };
    state.districts.set(districtCode, district);
    district.subdistricts.set(subdistrictCode, { code: subdistrictCode, name: subdistrictName, localName: read(row, "subdistrict_name_local") || undefined });
  }
  const compare = (first: { name: string }, second: { name: string }) => first.name.localeCompare(second.name, "en-IN");
  return [...states.values()].map((state) => ({
    code: state.code,
    name: state.name,
    ...(state.localName ? { localName: state.localName } : {}),
    districts: [...state.districts.values()].map((district) => ({
      code: district.code,
      name: district.name,
      ...(district.localName ? { localName: district.localName } : {}),
      subdistricts: [...district.subdistricts.values()].sort(compare),
    })).sort(compare),
  })).sort(compare);
}

let adminDataPromise: Promise<readonly IndiaState[]> | undefined;
export function loadIndiaAdminData() {
  adminDataPromise ??= fetch("/data/india-state-district-subdistrict.csv")
    .then((response) => { if (!response.ok) throw new Error("India location data could not be loaded."); return response.text(); })
    .then(parseIndiaAdminCsv);
  return adminDataPromise;
}
