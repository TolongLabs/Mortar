/** A renovation package a Manager sets up in Settings; packId and finishId name entries in the interior manifest. */
export interface RenovationPackage {
  id: string
  name: string
  priceRm: number
  packId: string
  finishId: string
}

/**
 * What the interior opens with. A booking whose package still exists opens Renovated with that package;
 * anything else (unsold, no package, a deleted package) opens Bare. Every package stays on offer to preview.
 */
export function interiorOffer(
  packages: RenovationPackage[],
  selectedId: string | null | undefined
): { defaultMode: 'bare' | 'renovated'; renovated: RenovationPackage | null; offered: RenovationPackage[] } {
  const renovated = (selectedId && packages.find((p) => p.id === selectedId)) || null
  return { defaultMode: renovated ? 'renovated' : 'bare', renovated, offered: packages }
}
