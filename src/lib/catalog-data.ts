// Curated brand lists per device type (popular brands of the last ~25 years).
// "Other" is always appended so techs can type anything. Models are NOT
// enumerated here — they autocomplete from the shop's own history plus a small
// seed below, which keeps the list current instead of stale.

export const BRANDS_BY_TYPE: Record<string, string[]> = {
  Desktop: ["Dell", "HP", "Lenovo", "ASUS", "Acer", "Apple", "MSI", "CyberPowerPC", "iBUYPOWER", "Gigabyte", "Alienware", "Custom build"],
  Laptop: ["Dell", "HP", "Lenovo", "ASUS", "Acer", "Apple", "MSI", "Microsoft", "Samsung", "Razer", "LG", "Toshiba", "Sony", "Gateway", "Framework"],
  Phone: ["Apple", "Samsung", "Google", "Motorola", "OnePlus", "LG", "Nokia", "Sony", "HTC", "BlackBerry", "Huawei"],
  Tablet: ["Apple", "Samsung", "Microsoft", "Amazon", "Lenovo", "Huawei"],
  Other: ["Apple", "Dell", "HP", "Lenovo", "ASUS", "Acer", "Samsung", "Microsoft"],
}

/** Fallback brand list for any device type not in the map above. */
export const DEFAULT_BRANDS = ["Apple", "Dell", "HP", "Lenovo", "Samsung", "ASUS", "Acer"]

export function brandsForType(type: string): string[] {
  return BRANDS_BY_TYPE[type] ?? DEFAULT_BRANDS
}

// A light seed of common models for the biggest brands, just to bootstrap the
// autocomplete before there's history. Free text is always allowed.
export const SEED_MODELS: Record<string, string[]> = {
  Apple: [
    "MacBook Air", "MacBook Pro 13\"", "MacBook Pro 14\"", "MacBook Pro 16\"", "iMac", "Mac mini", "Mac Studio",
    "iPhone 15", "iPhone 15 Pro", "iPhone 14", "iPhone 13", "iPhone 12", "iPhone SE",
    "iPad", "iPad Air", "iPad Pro", "iPad mini",
  ],
  Dell: ["XPS 13", "XPS 15", "Inspiron 15", "Latitude", "Precision", "OptiPlex", "Alienware"],
  HP: ["Pavilion", "Envy", "Spectre x360", "EliteBook", "ProBook", "Omen", "Victus"],
  Lenovo: ["ThinkPad X1 Carbon", "ThinkPad T14", "ThinkPad P16s", "IdeaPad", "Legion", "Yoga", "ThinkCentre"],
  Samsung: ["Galaxy S24", "Galaxy S23", "Galaxy S22", "Galaxy A series", "Galaxy Note", "Galaxy Tab S9", "Galaxy Tab A"],
  Google: ["Pixel 8", "Pixel 8 Pro", "Pixel 7", "Pixel 6", "Pixel 6a"],
  Microsoft: ["Surface Laptop", "Surface Pro", "Surface Go", "Surface Book"],
  ASUS: ["ZenBook", "VivoBook", "ROG Zephyrus", "TUF Gaming", "ROG Strix"],
  Acer: ["Aspire", "Swift", "Predator", "Nitro", "Chromebook"],
}

export function seedModelsForBrand(brand: string): string[] {
  return SEED_MODELS[brand] ?? []
}
