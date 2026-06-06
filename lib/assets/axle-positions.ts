// Sinh danh sách vị trí lốp từ "cấu hình trục" của xe.
// Cấu hình lưu jsonb trên asset_groups.axle_config (mẫu) hoặc assets.axle_config_override (ghi đè).
// Cấu trúc: { axles: [{ no: 1, steer: true, dual: false }, ...], spares?: 1 }

export type AxleSpec = {
  no: number;
  steer?: boolean;
  dual?: boolean; // true = bánh đôi mỗi bên (ngoài + trong)
};

export type AxleConfig = {
  axles: AxleSpec[];
  spares?: number;
};

export type TirePosition = {
  code: string; // vd "1T", "2Pn", "2Pt", "SC1"
  label: string; // vd "Trục 1 trái", "Trục 2 phải ngoài", "Sơ-cua 1"
  axleNo: number | null;
  side: "T" | "P" | null; // Trái / Phải
  inner: boolean | null; // true = trong, false = ngoài, null = bánh đơn / sơ-cua
};

function isAxleConfig(value: unknown): value is AxleConfig {
  return Boolean(value) && Array.isArray((value as AxleConfig).axles);
}

/** Trả về null nếu chưa có cấu hình trục hợp lệ. */
export function parseAxleConfig(raw: unknown): AxleConfig | null {
  if (!raw) return null;
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return isAxleConfig(value) ? (value as AxleConfig) : null;
}

/** Cấu hình hiệu lực: ưu tiên override của xe, rồi tới mẫu của nhóm. */
export function effectiveAxleConfig(assetOverride: unknown, groupConfig: unknown): AxleConfig | null {
  return parseAxleConfig(assetOverride) ?? parseAxleConfig(groupConfig);
}

export function generateTirePositions(config: AxleConfig | null): TirePosition[] {
  if (!config) return [];
  const positions: TirePosition[] = [];
  const axles = [...config.axles].sort((a, b) => a.no - b.no);

  for (const axle of axles) {
    const sides: Array<{ key: "T" | "P"; label: string }> = [
      { key: "T", label: "trái" },
      { key: "P", label: "phải" },
    ];
    for (const side of sides) {
      if (axle.dual) {
        positions.push({
          code: `${axle.no}${side.key}n`,
          label: `Trục ${axle.no} ${side.label} ngoài`,
          axleNo: axle.no,
          side: side.key,
          inner: false,
        });
        positions.push({
          code: `${axle.no}${side.key}t`,
          label: `Trục ${axle.no} ${side.label} trong`,
          axleNo: axle.no,
          side: side.key,
          inner: true,
        });
      } else {
        positions.push({
          code: `${axle.no}${side.key}`,
          label: `Trục ${axle.no} ${side.label}`,
          axleNo: axle.no,
          side: side.key,
          inner: null,
        });
      }
    }
  }

  const spares = Math.max(0, Math.floor(config.spares ?? 0));
  for (let i = 1; i <= spares; i += 1) {
    positions.push({
      code: spares === 1 ? "SC" : `SC${i}`,
      label: spares === 1 ? "Sơ-cua" : `Sơ-cua ${i}`,
      axleNo: null,
      side: null,
      inner: null,
    });
  }

  return positions;
}
