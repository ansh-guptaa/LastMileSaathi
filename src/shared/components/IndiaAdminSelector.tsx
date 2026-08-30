import { useEffect, useMemo, useState } from "react";
import { loadIndiaAdminData, type IndiaAdminSelection, type IndiaState } from "../../domain/indiaAdmin";

const optionLabel = (item: { readonly name: string; readonly localName?: string }) => {
  const local = item.localName?.trim();
  return local && local.toLocaleLowerCase() !== item.name.toLocaleLowerCase() ? `${item.name} — ${local}` : item.name;
};

export function IndiaAdminSelector({ label, value, onChange, disabled }: {
  readonly label: string;
  readonly value?: IndiaAdminSelection;
  readonly onChange: (value: IndiaAdminSelection | undefined) => void;
  readonly disabled?: boolean;
}) {
  const [states, setStates] = useState<readonly IndiaState[]>([]);
  const [error, setError] = useState<string>();
  const state = states.find((item) => item.code === value?.stateCode);
  const district = state?.districts.find((item) => item.code === value?.districtCode);

  useEffect(() => {
    let active = true;
    void loadIndiaAdminData().then((items) => { if (active) setStates(items); }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "India location data could not be loaded."); });
    return () => { active = false; };
  }, []);

  const stateOptions = useMemo(() => states, [states]);
  return <fieldset className="admin-location-picker" disabled={disabled || !states.length}>
    <legend>{label}</legend>
    {error && <p className="form-error" role="alert">{error}</p>}
    <label><span>State</span><select aria-label={`${label} state`} value={value?.stateCode ?? ""} onChange={(event) => {
      const selected = states.find((item) => item.code === event.target.value);
      onChange(selected ? { stateCode: selected.code, stateName: selected.name, districtCode: "", districtName: "", subdistrictCode: "", subdistrictName: "" } : undefined);
    }}><option value="">Select state</option>{stateOptions.map((item) => <option key={item.code} value={item.code}>{optionLabel(item)}</option>)}</select></label>
    <label><span>District</span><select aria-label={`${label} district`} value={value?.districtCode ?? ""} disabled={!state} onChange={(event) => {
      const selected = state?.districts.find((item) => item.code === event.target.value);
      onChange(state && selected ? { stateCode: state.code, stateName: state.name, districtCode: selected.code, districtName: selected.name, subdistrictCode: "", subdistrictName: "" } : value ? { ...value, districtCode: "", districtName: "", subdistrictCode: "", subdistrictName: "" } : undefined);
    }}><option value="">Select district</option>{state?.districts.map((item) => <option key={item.code} value={item.code}>{optionLabel(item)}</option>)}</select></label>
    <label><span>Subdistrict</span><select aria-label={`${label} subdistrict`} value={value?.subdistrictCode ?? ""} disabled={!district} onChange={(event) => {
      const selected = district?.subdistricts.find((item) => item.code === event.target.value);
      onChange(state && district && selected ? { stateCode: state.code, stateName: state.name, districtCode: district.code, districtName: district.name, subdistrictCode: selected.code, subdistrictName: selected.name } : value ? { ...value, subdistrictCode: "", subdistrictName: "" } : undefined);
    }}><option value="">Select subdistrict</option>{district?.subdistricts.map((item) => <option key={item.code} value={item.code}>{optionLabel(item)}</option>)}</select></label>
    {!states.length && !error && <small>Loading all Indian states, districts, and subdistricts…</small>}
  </fieldset>;
}
