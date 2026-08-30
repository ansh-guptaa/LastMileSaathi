import { describe, expect, it } from "vitest";
import { parseIndiaAdminCsv } from "./indiaAdmin";

const header = "state_code,state_name_english,state_name_local,state_census2011_code,district_code,district_name_english,district_name_local,district_census2011_code,subdistrict_code,subdistrict_name_english,subdistrict_name_local,subdistrict_census2011_code,last_updated";

describe("India administrative hierarchy", () => {
  it("groups uploaded CSV records into sorted cascading choices", () => {
    const states = parseIndiaAdminCsv([header,
      "22,Chhattisgarh,छत्तीसगढ़,22,387,Raipur,रायपुर,410,3331,Abhanpur,अभनपुर,03331,2024-10-07",
      "22,Chhattisgarh,छत्तीसगढ़,22,387,Raipur,रायपुर,410,3330,Aarang,आरंग,03330,2024-10-07",
      "8,Rajasthan,RAJASTHAN,08,783,\"Jaipur (Gramin)\",\"जयपुर (ग्रामीण)\",NA,7140,Aandhi,आंधी,00000,2024-10-07",
    ].join("\n"));
    expect(states.map((item) => item.name)).toEqual(["Chhattisgarh", "Rajasthan"]);
    expect(states[0].districts[0].subdistricts.map((item) => item.name)).toEqual(["Aarang", "Abhanpur"]);
    expect(states[1].districts[0].name).toBe("Jaipur (Gramin)");
  });

  it("rejects an unrelated CSV schema", () => {
    expect(() => parseIndiaAdminCsv("name,value\nA,1")).toThrow(/unsupported header/);
  });
});
