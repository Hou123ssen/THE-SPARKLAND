import { useRef } from "react";
import IntlTelInput from "@intl-tel-input/react/with-utils";
import "intl-tel-input/styles";

export default function PhoneCountrySelector({ value, onChange, onCountryChange, onValidityChange }) {
  const inputRef = useRef(null);
  const changeNumber = (number) => onChange(number);
  const changeCountry = (iso2) => onCountryChange?.(iso2);
  return <div className="sparkland-phone w-full"><IntlTelInput ref={inputRef} value={value} initialCountry="ma" separateDialCode={true} usePreciseValidation={true} loadUtils={() => import("intl-tel-input/utils")} onChangeNumber={changeNumber} onChangeCountry={changeCountry} onChangeValidity={onValidityChange} inputProps={{ id: "customer_phone", name: "customer_phone", autoComplete: "tel", "aria-label": "Téléphone avec indicatif international" }} /></div>;
}
