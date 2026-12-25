"use client";

import type { Account } from "./client";

const ALLERGENS = [["peanut", "Peanut"], ["tree_nut", "Tree nuts"], ["dairy", "Dairy"], ["egg", "Egg"], ["gluten", "Gluten"], ["soy", "Soy"], ["shellfish", "Shellfish"], ["fish", "Fish"]] as const;
const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];

const DIETS = [["veg", "Vegetarian", "veg"], ["jain", "Jain", "veg"], ["eggetarian", "Eggetarian", "egg"], ["nonveg", "Everything", "nonveg"]] as const;

export function ProfileFields({ profile }: { profile?: Account["profile"] }) {
  const diet = profile?.diet ?? "veg";
  const city = profile?.city ?? "Bengaluru";
  return (
    <>
      <fieldset className="pills">
        <legend>What do you eat?</legend>
        <div>
          {DIETS.map(([value, label, mark]) => (
            <label key={value}><input type="radio" name="diet" value={value} defaultChecked={diet === value} /><span className={`mark mark-${mark}`} aria-hidden="true" />{label}</label>
          ))}
        </div>
      </fieldset>
      <fieldset className="pills allergy">
        <legend>Allergies <small>Genie will never add these</small></legend>
        <div>
          {ALLERGENS.map(([value, label]) => (
            <label key={value}><input type="checkbox" name="allergens" value={value} defaultChecked={profile?.allergens.includes(value)} />{label}</label>
          ))}
        </div>
      </fieldset>
      <fieldset className="pills">
        <legend>City</legend>
        <div>
          {CITIES.map((c) => <label key={c}><input type="radio" name="city" value={c} defaultChecked={city === c} />{c}</label>)}
        </div>
      </fieldset>
      <div className="two">
        <label>Budget per order (₹)<input name="budget" type="number" min={50} max={100000} defaultValue={profile?.budget ?? ""} placeholder="No limit" /></label>
        <label>Delivery address<input name="address" required maxLength={200} defaultValue={profile?.address} placeholder="Flat, building, street" autoComplete="street-address" /></label>
      </div>
    </>
  );
}

export function readProfile(form: FormData) {
  return {
    diet: form.get("diet"), allergens: form.getAll("allergens"), city: form.get("city"), address: form.get("address"),
    budget: form.get("budget") ? Number(form.get("budget")) : null,
  };
}
