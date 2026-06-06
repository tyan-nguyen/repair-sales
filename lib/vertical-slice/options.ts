export type Option = {
  label: string;
  value: string;
};

export type SelectRow = Record<string, string | null>;

export function rowOptions(rows: SelectRow[], idKey: string, labelKeys: string[]) {
  return rows.map((row) => ({
    label: labelKeys.map((key) => row[key]).filter(Boolean).join(" - "),
    value: String(row[idKey]),
  }));
}

export function formatQty(value: unknown) {
  const numberValue = Number(value ?? 0);
  return numberValue.toLocaleString("vi-VN", {
    maximumFractionDigits: 4,
    minimumFractionDigits: 0,
  });
}

export function formatMoney(value: unknown) {
  const numberValue = Number(value ?? 0);
  return numberValue.toLocaleString("vi-VN", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
}

