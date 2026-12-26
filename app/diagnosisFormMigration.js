// Old saved answers remain editable after simplifying the questionnaire.
export const AGE_AND_EXTERIOR_REASON = "古くなった・外装の劣化";
export const SIMPLE_STYLE = "シンプル・ノーマル系";
export const FUEL_PREFERENCE = "燃費が良い";
export const COMFORT_PREFERENCE = "乗り心地・静粛性";
export const IMPRESSION_OPTIONS = [
  "気にしない。実用性や経済性を優先する。",
  "多少気になるが、実用性とのバランスを大切にする。",
  "気になる。見栄えや周囲からの印象も重視する。",
];
const OLD_POWER_TYPE = "普通車 EV・HV";
const unique = (values) => Array.from(new Set(values));
const array = (value) => Array.isArray(value) ? value : [];

export function migrateDiagnosisForm(form) {
  const oldWantedTypes = array(form.desiredBodyTypes);
  const oldAvoidTypes = array(form.avoidBodyTypes);
  const wantedPower = oldWantedTypes.includes(OLD_POWER_TYPE);
  const avoidPower = oldAvoidTypes.includes(OLD_POWER_TYPE);
  const remainingTypes = oldWantedTypes.filter((type) => type !== OLD_POWER_TYPE);
  return {
    ...form,
    ownedCars: array(form.ownedCars).map(({bodyType, ...car}) => car),
    replacementReasons: unique(array(form.replacementReasons).map((reason) =>
      ["古くなった", "塗装や外装の劣化"].includes(reason) ? AGE_AND_EXTERIOR_REASON : reason)),
    desiredBodyTypes: wantedPower && remainingTypes.length === 0 ? ["特にこだわらない"] : remainingTypes,
    desiredConditions: unique([
      ...array(form.desiredConditions).map((label) =>
        ["ノーマル系", "シンプル"].includes(label) ? SIMPLE_STYLE :
        ["低燃費・HV", "低燃費ハイブリッド", "燃費が良い"].includes(label) ? FUEL_PREFERENCE :
        ["乗り心地が良い", "静粛性が高い"].includes(label) ? COMFORT_PREFERENCE : label),
      ...(wantedPower ? [FUEL_PREFERENCE] : []),
    ]),
    impressionPriority: IMPRESSION_OPTIONS.includes(form.impressionPriority) ? form.impressionPriority : "",
    // Removed body-type choices must not silently filter a fresh diagnosis.
    avoidBodyTypes: [],
    avoidConditions: unique([
      ...array(form.avoidConditions),
      ...(avoidPower ? ["ハイブリッド・EV"] : []),
    ]),
  };
}

export function ownedCarsComplete(cars) {
  return Array.isArray(cars) && cars.length > 0 &&
    cars.every((car) => typeof car.model === "string" && car.model.trim().length > 0);
}
