import { getSetting } from "@/lib/settings"

export async function geocodeAddress(address: string): Promise<{ lat: number; lng: number } | null> {
  const apiKey = await getSetting("google_maps_api_key")
  if (!apiKey) return null

  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${apiKey}`
    const res = await fetch(url, { next: { revalidate: 86400 } })
    const data = await res.json()
    if (data.status === "OK" && data.results[0]) {
      const { lat, lng } = data.results[0].geometry.location
      return { lat, lng }
    }
  } catch {
    // Silently skip geocoding failures
  }
  return null
}
