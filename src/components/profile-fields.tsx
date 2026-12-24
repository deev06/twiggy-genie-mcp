"use client";

import type { Account } from "./client";

const ALLERGENS = [["peanut", "Peanut"], ["tree_nut", "Tree nuts"], ["dairy", "Dairy"], ["egg", "Egg"], ["gluten", "Gluten"], ["soy", "Soy"], ["shellfish", "Shellfish"], ["fish", "Fish"]] as const;
const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];

export function ProfileFields({ profile }: { profile?: Account["profile"] }) {
  return (
    <>
      <label>Diet
        <select name="diet" defaultValue={profile?.diet ?? "veg"}>
          <option value="veg">Vegetarian</option>
          <option value="jain">Jain</option>
          <option value="eggetarian">Eggetarian</option>
          <option value="nonveg">Everything, including meat</option>
        </select>
      </label>
      <fieldset>
        <legend>Allergies</legend>
        <div className="checks">
          {ALLERGENS.map(([value, label]) => (
            <label key={value}><input type="checkbox" name="allergens" value={value} defaultChecked={profile?.allergens.includes(value)} />{label}</label>
          ))}
        </div>
      </fieldset>
      <div className="two">
        <label>City
          <select name="city" defaultValue={profile?.city ?? "Bengaluru"}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label>Budget per order (₹)<input name="budget" type="number" min={50} max={100000} defaultValue={profile?.budget ?? ""} placeholder="No limit" /></label>
      </div>
      <label>Delivery address<input name="address" required maxLength={200} defaultValue={profile?.address} placeholder="Flat, building, street" autoComplete="street-address" /></label>
    </>
  );
}

export function readProfile(form: FormData) {
  return {
    diet: form.get("diet"), allergens: form.getAll("allergens"), city: form.get("city"), address: form.get("address"),
    budget: form.get("budget") ? Number(form.get("budget")) : null,
  };
}
