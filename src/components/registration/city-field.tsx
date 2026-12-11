"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { REGISTRATION_CITIES } from "@/lib/cities";

export function CitySelect({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (city: (typeof REGISTRATION_CITIES)[number]) => void;
}) {
  return (
    <Select
      value={value ?? ""}
      onValueChange={(v) => onChange(v as (typeof REGISTRATION_CITIES)[number])}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder="Select your city">
          {(v: string | null) => v || "Select your city"}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {REGISTRATION_CITIES.map((c) => (
          <SelectItem key={c} value={c}>
            {c}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Stands in for the college dropdown until there is something to pick. */
export function CollegePlaceholder({ city }: { city: string | undefined }) {
  return (
    <div className="rounded-lg border border-dashed border-input bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
      {city
        ? `Colleges in ${city} will be added soon — you can continue without one.`
        : "Select your city first"}
    </div>
  );
}
