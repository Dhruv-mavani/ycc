// Cities offered on event registration forms. Only Surat has colleges so far
// (colleges.city in the database); the rest show "Colleges will be added soon"
// and register under the catch-all "Individual" college.
export const REGISTRATION_CITIES = [
  "Surat",
  "Tapi",
  "Rajkot",
  "Baroda",
  "Ahmedabad",
  "Bardoli",
  "Navsari",
  "Valsad",
  "Vapi",
  "Mandvi",
] as const;

export type RegistrationCity = (typeof REGISTRATION_CITIES)[number];

export interface CityCollege {
  id: string;
  name: string;
  initials: string;
  city: string | null;
}

const isIndividual = (c: CityCollege) => c.name.trim().toLowerCase() === "individual";

/** The catch-all "no college" row. It belongs to every city. */
export function individualCollegeId(colleges: CityCollege[]): string {
  return colleges.find(isIndividual)?.id ?? "";
}

export function collegesInCity(colleges: CityCollege[], city: string | undefined): CityCollege[] {
  return colleges.filter((c) => !isIndividual(c) && c.city === city);
}
