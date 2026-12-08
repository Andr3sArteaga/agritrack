"use client";

import { CLASE_CAMPO } from "@/components/ui/field";
import { formatearMontoInput, parsearMonto } from "@/lib/format";

export interface InputMontoProps {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  value: string;
  onValueChange: (valor: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * Campo numerico para precios y montos en Bs.
 * Permite escribir con punto o coma y al salir formatea con separador de miles y 2 decimales.
 */
export function InputMonto({
  value,
  onValueChange,
  className = CLASE_CAMPO,
  ...rest
}: InputMontoProps) {
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const sinPrefijo = e.target.value.replace(/^bs\.?\s*/i, "");
    if (/^[0-9.,\s]*$/.test(sinPrefijo)) {
      onValueChange(sinPrefijo);
    }
  }

  function handleBlur() {
    const numero = parsearMonto(value);
    if (numero !== null && numero > 0) {
      onValueChange(formatearMontoInput(numero));
    }
  }

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={handleChange}
      onBlur={handleBlur}
      className={className}
    />
  );
}
