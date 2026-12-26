// Old saved answers remain editable after simplifying the questionnaire.
export const AGE_AND_EXTERIOR_REASON = "古くなった・外装の劣化";
export const SIMPLE_STYLE = "シンプル・ノーマル系";
export const LOW_FUEL_PREFERENCE = "低燃費・HV";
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
        ["ノーマル系", "シンプル"].includes(label) ? SIMPLE_STYLE : label),
      ...(wantedPower ? [LOW_FUEL_PREFERENCE] : []),
    ]),
    avoidBodyTypes: oldAvoidTypes.filter((type) => type !== OLD_POWER_TYPE),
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
