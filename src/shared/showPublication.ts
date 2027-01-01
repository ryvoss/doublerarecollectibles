type Defaults = {
  name: string;
  venue: string | null;
  location: string | null;
  boothInfo: string | null;
  publicNote: string | null;
};

export function visitDefaults(show: Defaults) {
  return {
    publicName: show.name, publicVisible: false, endDate: "",
    venue: show.venue ?? "", address: show.location ?? "",
    boothInfo: show.boothInfo ?? "", publicNote: show.publicNote ?? "",
    eventHours: "", admission: "", officialUrl: "",
  };
}

export type VisitPublication = ReturnType<typeof visitDefaults>;

export function parsePublication(input: unknown, start: Date) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Invalid customer details." };
  const fields = input as Record<string, unknown>;
  const limits = {
    publicName: 200, venue: 160, address: 400, boothInfo: 120, publicNote: 500,
    eventHours: 250, admission: 250, officialUrl: 2048,
  };
  if (typeof fields.publicVisible !== "boolean" ||
      Object.keys(fields).some(key => !Object.hasOwn(limits, key) && key !== "publicVisible" && key !== "endDate")) {
    return { error: "Invalid publication fields." };
  }
  for (const [key, limit] of Object.entries(limits)) {
    const value = fields[key];
    if (value != null && (typeof value !== "string" || value.trim().length > limit)) {
      return { error: `Invalid ${key} (maximum ${limit} characters).` };
    }
  }
  const read = (key: string) => (fields[key] as string | null)?.trim() || null;
  const publicName = read("publicName");
  if (fields.publicVisible && !publicName) return { error: "Enter a public show name before publishing." };
  const end = fields.endDate;
  let endDate: Date | null = null;
  if (end != null && end !== "") {
    if (typeof end !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(end) ||
        !Number.isFinite(Date.parse(end)) || new Date(end).toISOString().slice(0, 10) !== end ||
        end < start.toISOString().slice(0, 10)) {
      return { error: "Enter an end date on or after the start date." };
    }
    endDate = new Date(end);
  }
  const officialUrl = read("officialUrl");
  if (officialUrl) {
    const url = URL.canParse(officialUrl) ? new URL(officialUrl) : null;
    if (!url || !/^https?:\/\//i.test(officialUrl) || /[\s\\]/.test(officialUrl) || url.username || url.password) {
      return { error: "Enter a valid HTTP or HTTPS event website without credentials." };
    }
  }
  return { data: {
    publicName, publicVisible: fields.publicVisible, endDate, officialUrl,
    venue: read("venue"), address: read("address"), eventHours: read("eventHours"),
    admission: read("admission"), boothInfo: read("boothInfo"), publicNote: read("publicNote"),
  } };
}
